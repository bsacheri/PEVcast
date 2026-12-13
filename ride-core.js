(function(root) {
  'use strict';

  const HOUR = 60 * 60 * 1000;
  const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  const defaults = {
    enabled: false,
    ideal: { minTemp: 60, maxTemp: 90, maxProbability: 10, maxWind: 10 },
    good: { minTemp: 55, maxTemp: 95, maxProbability: 30, maxWind: 11 },
    schedule: Object.fromEntries(DAYS.map((day, index) => [day, { enabled: true, start: index < 5 ? 16 : 12, end: 23 }])),
    minimumHours: 2,
    dryingHours: 1,
    vehicle: 'euc'
  };

  function defaultSettings() {
    return JSON.parse(JSON.stringify(defaults));
  }

  function validateSettings(settings) {
    if (!settings || typeof settings.enabled !== 'boolean') return 'Invalid riding settings.';
    for (const name of ['ideal', 'good']) {
      const rule = settings[name];
      if (!rule || !Number.isFinite(rule.minTemp) || !Number.isFinite(rule.maxTemp) ||
          rule.minTemp > rule.maxTemp) return `Check the ${name} temperature range.`;
      if (!Number.isFinite(rule.maxProbability) || rule.maxProbability < 0 || rule.maxProbability > 100)
        return `The ${name} precipitation limit must be between 0 and 100%.`;
      if (!Number.isFinite(rule.maxWind) || rule.maxWind <= 0)
        return `The ${name} wind limit must be greater than zero.`;
    }
    if (settings.good.minTemp > settings.ideal.minTemp || settings.good.maxTemp < settings.ideal.maxTemp ||
        settings.good.maxProbability < settings.ideal.maxProbability || settings.good.maxWind < settings.ideal.maxWind)
      return 'Good conditions must include all ideal conditions.';
    for (const name of DAYS) {
      const schedule = settings.schedule?.[name];
      if (!schedule || typeof schedule.enabled !== 'boolean' || !Number.isInteger(schedule.start) ||
          !Number.isInteger(schedule.end) || schedule.start < 0 || schedule.start > 23 ||
          schedule.end < 0 || schedule.end > 24 || (schedule.enabled && schedule.start >= schedule.end))
        return `Check the ${name} schedule; its end must be after its start on the same day.`;
    }
    if (!Number.isInteger(settings.minimumHours) || settings.minimumHours < 0 || settings.minimumHours > 24)
      return 'Minimum duration must be a whole number from 0 to 24 hours.';
    if (!Number.isInteger(settings.dryingHours) || settings.dryingHours < 0 || settings.dryingHours > 24)
      return 'Drying time must be a whole number from 0 to 24 hours.';
    if (settings.vehicle !== undefined && !['euc', 'onewheel', 'scooter', 'skateboard', 'hiking', 'jogging', 'bicycle', 'motorcycle'].includes(settings.vehicle))
      return 'Choose a supported riding vehicle.';
    return null;
  }

  function makeZoneFormatter(timeZone) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    });
  }

  function zoneParts(formatter, epoch) {
    const parts = {};
    for (const part of formatter.formatToParts(new Date(epoch))) {
      if (part.type !== 'literal') parts[part.type] = part.value;
    }
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  }

  function wallEpochs(label, formatter) {
    if (typeof label !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(label)) return [];
    const wall = Date.parse(`${label}:00Z`);
    if (!Number.isFinite(wall)) return [];
    const offsets = new Set();
    for (const probe of [wall - 36 * HOUR, wall, wall + 36 * HOUR]) {
      const rendered = zoneParts(formatter, probe);
      offsets.add(Date.parse(`${rendered}:00Z`) - probe);
    }
    return [...offsets].map(offset => wall - offset)
      .filter(epoch => zoneParts(formatter, epoch) === label)
      .sort((a, b) => a - b);
  }

  function resolveHours(hourly, timeZone) {
    let formatter;
    try {
      if (!timeZone) return null;
      formatter = makeZoneFormatter(timeZone);
      formatter.format(new Date(0));
    } catch (error) {
      console.warn('Riding windows: invalid forecast timezone.', error);
      return null;
    }
    let previous = null;
    return hourly.map(hour => {
      let epoch = Number.isFinite(hour.epochMs) ? hour.epochMs : null;
      if (epoch === null) {
        const candidates = wallEpochs(hour.time, formatter);
        epoch = previous === null
          ? (candidates.length === 1 ? candidates[0] : null)
          : (candidates.find(candidate => candidate > previous) ?? null);
      }
      if (epoch !== null) previous = epoch;
      return epoch;
    });
  }

  function validAmount(value) {
    return Number.isFinite(value) && value >= 0;
  }

  function intervalWeather(hourly, epochs, index, preceding) {
    const sourceIndex = preceding ? index + 1 : index;
    if (sourceIndex >= hourly.length || epochs[index] === null ||
        (preceding && epochs[sourceIndex] !== epochs[index] + HOUR)) return null;
    const source = hourly[sourceIndex];
    return {
      rain: source.rideRainMm,
      snow: source.rideSnowMm,
      probability: source.precipProb
    };
  }

  function qualifies(hour, probability, rule) {
    return Number.isFinite(hour.temperatureF) && hour.temperatureF >= rule.minTemp &&
      hour.temperatureF <= rule.maxTemp && Number.isFinite(hour.windMph) &&
      hour.windMph >= 0 && hour.windMph < rule.maxWind &&
      Number.isFinite(probability) && probability >= 0 && probability <= 100 &&
      probability < rule.maxProbability;
  }

  function calculate(dataset, settings, now = Date.now()) {
    const error = validateSettings(settings);
    if (error) return { windows: [], days: {}, warning: error };
    const hourly = dataset?.hourly || [];
    if (!hourly.length) return { windows: [], days: {}, warning: 'No hourly forecast is available.' };
    const epochs = resolveHours(hourly, dataset.timezone);
    if (!epochs) return { windows: [], days: {}, warning: 'Forecast location timezone is unavailable; riding windows cannot be determined.' };
    const windows = [];
    const periods = [];
    const days = {};
    let run = null;
    let period = null;
    let dryHours = 0;
    let historyUncertain = true;
    let previousEpoch = null;
    let unknownWeather = false;
    const forecastIssues = [];
    let lastCompleteForecastIndex = -1;
    hourly.forEach((hour, index) => {
      const weather = intervalWeather(hourly, epochs, index, dataset.ridePrecipConvention === 'preceding');
      if (epochs[index] !== null && Number.isFinite(hour.temperatureF) && Number.isFinite(hour.windMph) && hour.windMph >= 0 &&
          Number.isFinite(weather?.probability) && weather.probability >= 0 && weather.probability <= 100 &&
          validAmount(weather?.rain) && validAmount(weather?.snow)) lastCompleteForecastIndex = index;
    });
    function finish() {
      if (run && period) period.segments.push(run);
      if (period && period.end - period.start >= settings.minimumHours * HOUR) {
        period.kind = period.segments.some(segment => segment.kind === 'ideal') ? 'ideal' : 'good';
        periods.push(period);
        windows.push(...period.segments);
        if (period.kind === 'ideal' || !days[period.date]) days[period.date] = period.kind;
      }
      run = null;
      period = null;
    }
    for (let i = 0; i < hourly.length; i++) {
      const hour = hourly[i];
      const epoch = epochs[i];
      if (epoch === null || (previousEpoch !== null && epoch !== previousEpoch + HOUR)) {
        dryHours = 0;
        historyUncertain = true;
        finish();
      }
      if (epoch === null) {
        if (i <= lastCompleteForecastIndex) forecastIssues.push({time:hour.time || 'unknown time', fields:['forecast time']});
        previousEpoch = null;
        unknownWeather = true;
        continue;
      }
      const weather = intervalWeather(hourly, epochs, i, dataset.ridePrecipConvention === 'preceding');
      const rainKnown = weather && validAmount(weather.rain);
      const snowKnown = weather && validAmount(weather.snow);
      const local = typeof hour.time === 'string' ? hour.time : '';
      const date = local.slice(0, 10);
      const localHour = Number(local.slice(11, 13));
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      const schedule = settings.schedule[DAYS[(weekday + 6) % 7]];
      const inSchedule = schedule?.enabled && localHour >= schedule.start && localHour < schedule.end;
      const issueFields = [];
      if (!rainKnown) issueFields.push('riding rain');
      if (!snowKnown) issueFields.push('riding snow');
      if (!Number.isFinite(hour.temperatureF)) issueFields.push('temperature');
      if (!Number.isFinite(hour.windMph) || hour.windMph < 0) issueFields.push('wind');
      if (!Number.isFinite(weather?.probability) || weather.probability < 0 || weather.probability > 100)
        issueFields.push('precipitation probability');
      if (historyUncertain && dryHours < settings.dryingHours) issueFields.push('road-drying history');
      if (epoch + HOUR > now && inSchedule && issueFields.length && i <= lastCompleteForecastIndex){
        unknownWeather = true;
        forecastIssues.push({time:hour.time || 'unknown time', fields:issueFields});
      }
      let kind = null;
      if (epoch + HOUR > now && Number.isInteger(localHour) && Number.isFinite(weekday) &&
          inSchedule && rainKnown && weather.rain === 0 &&
          snowKnown && weather.snow === 0 && dryHours >= settings.dryingHours) {
        if (qualifies(hour, weather.probability, settings.ideal)) kind = 'ideal';
        else if (qualifies(hour, weather.probability, settings.good)) kind = 'good';
      }
      const start = Math.max(epoch, now);
      if (kind) {
        if (period && period.date === date && period.end === epoch) {
          if (run && run.kind === kind && run.end === epoch) {
            run.end = epoch + HOUR;
            run.endIndex = i;
          } else {
            if (run) period.segments.push(run);
            run = { kind, date, start, end: epoch + HOUR, startIndex: i, endIndex: i, startFraction: (start - epoch) / HOUR };
          }
          period.end = epoch + HOUR;
          period.endIndex = i;
        } else {
          finish();
          period = { date, start, end: epoch + HOUR, startIndex: i, endIndex: i, startFraction: (start - epoch) / HOUR, segments: [] };
          run = { kind, date, start, end: epoch + HOUR, startIndex: i, endIndex: i, startFraction: (start - epoch) / HOUR };
        }
      } else {
        finish();
      }
      if(!rainKnown){
        dryHours = 0;
        historyUncertain = true;
      }else if(weather.rain > 0){
        dryHours = 0;
        historyUncertain = false;
      }else if(dryHours < settings.dryingHours && (!snowKnown || weather.snow > 0)){
        dryHours = 0;
        if(!snowKnown) historyUncertain = true;
      }else{
        dryHours++;
        if(dryHours >= settings.dryingHours) historyUncertain = false;
      }
      previousEpoch = epoch;
    }
    finish();
    const warning = forecastIssues.length ? 'Some required forecast data is unavailable or invalid; affected hours are not classified.' +
      (forecastIssues.length ? ` Affected hours: ${forecastIssues.slice(0, 8).map(issue=>`${issue.time} (${issue.fields.join(', ')})`).join('; ')}${forecastIssues.length > 8 ? `; and ${forecastIssues.length - 8} more.` : ''}` : '') : null;
    return {
      windows,
      periods,
      days,
      warning,
      forecastIssues
    };
  }

  const api = { DAYS, defaultSettings, validateSettings, calculate, resolveHours, HOUR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RideCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
