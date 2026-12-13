'use strict';

const RIDE_SETTINGS_KEY = 'PEVcast-riding-options-v1';
let rideSettings = loadRideSettings();
let rideImage = null;
let rideImageFailed = false;
let rideDialogReturnFocus = null;
let rideUpdateTimer = null;
const RIDE_VEHICLES = [
  {value:'euc', label:'EUC', src:'icons/ride-EUC.png'},
  {value:'onewheel', label:'Onewheel', src:'icons/ride-onewheel-rider.png'},
  {value:'scooter', label:'Scooter', src:'icons/ride-scooter-rider.png'},
  {value:'skateboard', label:'Skateboard', src:'icons/ride-skateboard-rider.png'},
  {value:'hiking', label:'Hiking', src:'icons/ride-hiking-icon.png'},
  {value:'jogging', label:'Jogging', src:'icons/ride-jogging-icon.png'},
  {value:'bicycle', label:'Bicycle', src:'icons/ride-bicycle-icon.png'},
  {value:'motorcycle', label:'Motorcycle', src:'icons/ride-motorcycle-icon.png'}
];

function rideVehicleSource(value){
  return RIDE_VEHICLES.find(vehicle=>vehicle.value === value)?.src || RIDE_VEHICLES[0].src;
}

function loadRideSettings(){
  const defaults = RideCore.defaultSettings();
  try{
    const raw = localStorage.getItem(RIDE_SETTINGS_KEY);
    if(!raw) return defaults;
    const parsed = JSON.parse(raw);
    const saved = {...parsed, vehicle:parsed.vehicle || defaults.vehicle};
    if(!Object.prototype.hasOwnProperty.call(saved, 'schedule')){
      saved.schedule = Object.fromEntries(RideCore.DAYS.map((day, index)=>[
        day, {...(index < 5 ? saved.weekday : saved.weekend), enabled:true}
      ]));
      delete saved.weekday;
      delete saved.weekend;
    }
    const error = RideCore.validateSettings(saved);
    if(error){ console.warn('Invalid saved riding options:', error); return defaults; }
    return saved;
  }catch(error){
    console.warn('Unable to read riding options:', error);
    return defaults;
  }
}

function saveRideSettings(settings){
  localStorage.setItem(RIDE_SETTINGS_KEY, JSON.stringify(settings));
  rideSettings = settings;
}

function refreshRideWindows(){
  if(!rideSettings.enabled || !currentDataset || !chart || pastDays > 0) return;
  const result = RideCore.calculate(currentDataset, rideSettings);
  chart.$rideResult = result;
  updateRideLegend(currentDataset, result, chart.$rideStartIndex, chart.$rideStartIndex + chart.data.labels.length - 1);
  chart.update('none');
}

function syncRideUpdates(){
  if(rideSettings.enabled && rideUpdateTimer === null) rideUpdateTimer = setInterval(refreshRideWindows, 60000);
  if(!rideSettings.enabled && rideUpdateTimer !== null){
    clearInterval(rideUpdateTimer);
    rideUpdateTimer = null;
  }
}

function syncRideModeButton(){
  const source = rideVehicleSource(rideSettings.vehicle);
  const menuImage = document.querySelector('#mRideOptions img');
  if(menuImage) menuImage.src = source;
  const button = document.getElementById('rideModeToggle');
  if(!button) return;
  button.setAttribute('aria-pressed', String(rideSettings.enabled));
  button.title = `Ideal Ride mode: ${rideSettings.enabled ? 'On' : 'Off'}`;
  const image = button.querySelector('img');
  if(image) image.src = source;
}

function applyRideModeChange(){
  syncRideUpdates();
  syncRideModeButton();
  if(currentDataset) buildChart(currentDataset);
  else updateRideLegend(null, null);
}

function initRideModeToggle(){
  const button = document.getElementById('rideModeToggle');
  if(!button) return;
  syncRideModeButton();
  button.addEventListener('click', ()=>{
    try{
      saveRideSettings({...rideSettings, enabled:!rideSettings.enabled});
    }catch(error){
      console.error('Unable to save Ideal Ride mode:', error);
      void showAlertDialog('Unable to save the Ideal Ride setting.');
      return;
    }
    applyRideModeChange();
  });
}

document.addEventListener('visibilitychange', ()=>{
  if(document.visibilityState === 'visible') refreshRideWindows();
});

function ensureRideImage(){
  const source = rideVehicleSource(rideSettings.vehicle);
  if(rideImage?.src.endsWith(source)) return;
  rideImageFailed = false;
  rideImage = new Image();
  rideImage.onload = ()=>{ if(chart && rideSettings.enabled) chart.update('none'); };
  rideImage.onerror = ()=>{
    rideImageFailed = true;
    console.error('Unable to load the riding-window rider image.');
    if(currentDataset && rideSettings.enabled) updateRideLegend(currentDataset, chart?.$rideResult, chart?.$rideStartIndex, chart?.$rideStartIndex + chart?.data?.labels?.length - 1);
  };
  rideImage.src = source;
}

function rideWindowPixel(scale, index, fraction){
  return scale.getPixelForValue(index) + fraction * (scale.getPixelForValue(index + 1) - scale.getPixelForValue(index));
}

const rideWindowsPlugin = {
  id:'rideWindows',
  beforeDatasetsDraw(instance){
    const result = instance.$rideResult;
    const area = instance.chartArea;
    const x = instance.scales.x;
    if(!result || !area || !x) return;
    const ctx = instance.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.left, area.top, area.right-area.left, area.bottom-area.top);
    ctx.clip();
    for(const window of result.windows){
      const start = rideWindowPixel(x, window.startIndex - instance.$rideStartIndex, window.startFraction);
      const end = rideWindowPixel(x, window.endIndex - instance.$rideStartIndex, 1);
      ctx.fillStyle = window.kind === 'ideal' ? 'rgba(34,197,94,0.22)' : 'rgba(251,191,36,0.22)';
      ctx.fillRect(start, area.top, end-start, area.bottom-area.top);
    }
    ctx.restore();
  },
  afterDatasetsDraw(instance){
    const result = instance.$rideResult;
    const area = instance.chartArea;
    const x = instance.scales.x;
    if(!result || !area || !x) return;
    const ctx = instance.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.left, area.top, area.right-area.left, area.bottom-area.top);
    ctx.clip();
    let lastImageRight = -Infinity;
    for(const window of result.periods){
      const start = rideWindowPixel(x, window.startIndex - instance.$rideStartIndex, window.startFraction);
      const end = rideWindowPixel(x, window.endIndex - instance.$rideStartIndex, 1);
      const width = end-start;
      const center = (start+end)/2;
      const iconHeight = Math.min(34, area.bottom-area.top-8);
      const iconWidth = iconHeight * (rideImage?.naturalWidth || 1) / (rideImage?.naturalHeight || 1);
      if(width >= iconWidth + 8 && center-iconWidth/2 >= lastImageRight + 4 &&
          center >= area.left && center <= area.right && rideImage?.complete && rideImage.naturalWidth){
        ctx.shadowColor = 'rgba(0,0,0,0.95)';
        ctx.shadowBlur = 4;
        ctx.drawImage(rideImage, center-iconWidth/2, area.top + 24, iconWidth, iconHeight);
        ctx.shadowBlur = 0;
        lastImageRight = center+iconWidth/2;
      }
    }
    const labels = instance.data.labels || [];
    for(const [date, kind] of Object.entries(result.days)){
      const indices = [];
      labels.forEach((label, index)=>{ if(String(label).startsWith(date)) indices.push(index); });
      if(!indices.length) continue;
      const center = (x.getPixelForValue(indices[0]) + x.getPixelForValue(indices[indices.length-1])) / 2;
      if(center < area.left || center > area.right) continue;
      ctx.fillStyle = kind === 'ideal' ? '#15803d' : '#a16207';
      ctx.fillRect(center-8, area.top+3, 16, 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(kind === 'ideal' ? 'I' : 'G', center, area.top+11);
    }
    ctx.restore();
  }
};

function updateRideLegend(dataset, result, startIndex = 0, endIndex = Infinity){
  const legend = document.getElementById('rideLegend');
  if(!legend) return;
  const wasExpanded = legend.querySelector('details')?.open === true;
  legend.replaceChildren();
  legend.classList.toggle('hidden', !rideSettings.enabled);
  if(!rideSettings.enabled) return;
  const visibleWindows = result?.periods.filter(window=>window.endIndex >= startIndex && window.startIndex <= endIndex) || [];
  if(visibleWindows.length){
    const key = document.createElement('span');
    key.innerHTML = '<span class="ride-key ride-key-ideal" aria-hidden="true"></span> Ideal (I) <span class="ride-key ride-key-good" aria-hidden="true"></span> Good (G).';
    legend.appendChild(key);
  }
  if(result?.warning || rideImageFailed){
    const warning = document.createElement('span');
    warning.className = 'ride-warning';
    warning.textContent = ` ${result?.warning || ''}${rideImageFailed ? ' Rider image unavailable.' : ''}`;
    legend.appendChild(warning);
  }
  if(visibleWindows.length){
    const list = document.createElement('details');
    list.open = wasExpanded;
    const summary = document.createElement('summary');
    summary.textContent = `${visibleWindows.length} qualifying riding ${visibleWindows.length === 1 ? 'period' : 'periods'} in this range`;
    list.appendChild(summary);
    const ul = document.createElement('ul');
    const format = new Intl.DateTimeFormat(undefined, {timeZone:dataset.timezone, weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit'});
    for(const window of visibleWindows){
      const li = document.createElement('li');
      const kinds = new Set(window.segments.map(segment=>segment.kind));
      const periodLabel = kinds.size > 1 ? 'Ideal + Good' : kinds.has('ideal') ? 'Ideal' : 'Good';
      const temperatures = dataset.hourly.slice(window.startIndex, window.endIndex + 1)
        .map(hour=>hour.temperatureF).filter(Number.isFinite);
      let temperatureRange = 'temperature unavailable';
      if(temperatures.length){
        temperatureRange = `${Math.round(displayTemp(Math.min(...temperatures)))}–${Math.round(displayTemp(Math.max(...temperatures)))}${tempUnit()}`;
      }else{
        console.warn('Riding period has no available temperatures:', window);
      }
      const totalMinutes = Math.floor((window.end - window.start) / 60000);
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;
      const duration = [hours ? `${hours}h` : '', minutes ? `${minutes}m` : ''].filter(Boolean).join(' ') || '0m';
      li.textContent = `${periodLabel}: ${format.format(new Date(window.start))} – ${format.format(new Date(window.end))}; ${duration}; ${temperatureRange}; rating: ${result.days[window.date]}.`;
      ul.appendChild(li);
    }
    list.appendChild(ul);
    legend.appendChild(list);
  }else if(!result?.warning){
    const none = document.createElement('span');
    none.textContent = ' No qualifying future periods in this range.';
    legend.appendChild(none);
  }
}

function rideNumber(value){ return String(Math.round(value * 1000) / 1000); }
function rideField(id, label, value, options = ''){
  const step = options.includes('step=') ? '' : 'step="any"';
  return `<div class="ride-field"><label for="${id}">${label}</label><div class="ride-number-control"><input id="${id}" type="number" ${step} value="${rideNumber(value)}" ${options}><button type="button" class="ride-stepper" data-ride-step="1" data-ride-input="${id}" aria-label="Increase ${label}">+</button><button type="button" class="ride-stepper" data-ride-step="-1" data-ride-input="${id}" aria-label="Decrease ${label}">-</button></div></div>`;
}
function rideTimeSelect(id, value, allow24){
  return `<select id="${id}">${Array.from({length:allow24 ? 25 : 24}, (_, hour)=>`<option value="${hour}"${hour===value?' selected':''}>${hour===24?'12 AM (end of day)':`${hour%12 || 12} ${hour<12?'AM':'PM'}`}</option>`).join('')}</select>`;
}
function rideTimeLabel(hour){
  return hour === 24 ? '12 AM' : `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
}
function rideSummary(settings){
  const temperature = value => `${Math.round(UNITS_METRIC ? (value - 32) * 5 / 9 : value)}${tempUnit()}`;
  const wind = value => `${Math.round(UNITS_METRIC ? value * 1.60934 : value)} ${windUnit()}`;
  const groups = [];
  for(const day of RideCore.DAYS){
    const schedule = settings.schedule[day];
    if(!schedule.enabled) continue;
    let group = groups.find(item=>item.start === schedule.start && item.end === schedule.end);
    if(!group){ group = {start:schedule.start, end:schedule.end, days:[]}; groups.push(group); }
    group.days.push(day[0].toUpperCase()+day.slice(1));
  }
  const scheduleText = groups.length
    ? groups.map(group=>`${group.days.join(', ')} between ${rideTimeLabel(group.start)} and ${rideTimeLabel(group.end)}`).join('; ')
    : 'no days enabled';
  const summary = [
    `Ideal conditions are temperatures between ${temperature(settings.ideal.minTemp)} and ${temperature(settings.ideal.maxTemp)} with less than ${rideNumber(settings.ideal.maxProbability)}% chance of precipitation and wind below ${wind(settings.ideal.maxWind)}.`,
    `Good conditions are temperatures between ${temperature(settings.good.minTemp)} and ${temperature(settings.good.maxTemp)} with less than ${rideNumber(settings.good.maxProbability)}% chance of precipitation and wind below ${wind(settings.good.maxWind)}.`,
    `This is for a period of at least ${rideNumber(settings.minimumHours)} hours: ${scheduleText}.`
  ];
  if(settings.dryingHours > 0) summary.push(`(Roads are considered dry ${rideNumber(settings.dryingHours)} ${settings.dryingHours === 1 ? 'hour' : 'hours'} after rain.)`);
  return summary.join(' ');
}
function rideDebugForecast(){
  const hourly = currentDataset?.hourly || [];
  const index = Number.isInteger(lastClickedIndex) && lastClickedIndex >= 0 && lastClickedIndex < hourly.length
    ? lastClickedIndex : hourly.findIndex(hour=>hour.time === lastClickedTime);
  if(index < 0) return {selectedTime:null, selectedIndex:null, hours:[]};
  const hours = hourly.slice(Math.max(0, index - 4), index + 5).map((hour, offset)=>({
    time:hour.time,
    offsetHours:offset + Math.max(0, index - 4) - index,
    temperatureF:hour.temperatureF ?? null,
    apparentF:hour.apparentF ?? null,
    precipitationIn:hour.precipIn ?? null,
    rainIn:hour.rainIn ?? null,
    snowIn:hour.snowIn ?? null,
    precipitationProbability:hour.precipProb ?? null,
    windMph:hour.windMph ?? null,
    windDirection:hour.windDir ?? null,
    ridingRainMm:hour.rideRainMm ?? null,
    ridingSnowMm:hour.rideSnowMm ?? null
  }));
  return {selectedTime:hourly[index].time, selectedIndex:index, hours};
}
function rideDebugTimeLabel(time){
  if(typeof time !== 'string') return 'the selected chart time';
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(time);
  if(!match) return 'the selected chart time';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  const weekday = date.toLocaleDateString('en-US', {weekday:'long', timeZone:'UTC'});
  let hour = Number(match[4]);
  const minute = Number(match[5]);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12 || 12;
  return `${weekday} at ${hour}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${suffix}`;
}
function showRideDebugToast(message){
  const toast = document.createElement('div');
  toast.className = 'ride-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.textContent = message;
  document.body.appendChild(toast);
  window.setTimeout(()=>toast.remove(), 4500);
}

function closeRideDialog(){
  const dialog = document.getElementById('rideOptionsDialog');
  if(!dialog) return;
  window.visualViewport?.removeEventListener('resize', updateRideDialogViewport);
  window.visualViewport?.removeEventListener('scroll', updateRideDialogViewport);
  dialog.remove();
  if(rideDialogReturnFocus?.isConnected) rideDialogReturnFocus.focus();
}

function updateRideDialogViewport(){
  const dialog = document.getElementById('rideOptionsDialog');
  const viewport = window.visualViewport;
  if(dialog && viewport){
    dialog.style.height = `${viewport.height}px`;
    dialog.style.top = `${viewport.offsetTop}px`;
  }
}

function showRideOptionsDialog(returnFocus = document.activeElement){
  if(document.getElementById('rideOptionsDialog')) return;
  rideDialogReturnFocus = returnFocus;
  const dialog = document.createElement('div');
  dialog.id = 'rideOptionsDialog';
  dialog.className = 'ride-dialog-backdrop';
  dialog.innerHTML = `
    <form class="ride-dialog" role="dialog" aria-modal="true" aria-labelledby="rideOptionsTitle" novalidate>
      <header class="ride-dialog-header">
        <div class="ride-dialog-heading"><h2 id="rideOptionsTitle">Riding Options</h2><label class="ride-switch"><input id="rideEnabled" type="checkbox" ${rideSettings.enabled?'checked':''}> Show riding windows</label><button id="rideClose" type="button" aria-label="Close riding options">×</button></div>
        <p id="rideError" class="ride-error" role="alert"></p>
        <div class="ride-tabs" role="tablist" aria-label="Riding options sections">
          <button id="rideTabConditions" type="button" role="tab" data-ride-tab="conditions" aria-controls="ridePanelConditions" aria-selected="true">Conditions</button>
          <button id="rideTabSchedule" type="button" role="tab" data-ride-tab="schedule" aria-controls="ridePanelSchedule" aria-selected="false" tabindex="-1">Schedule</button>
          <button id="rideTabDrying" type="button" role="tab" data-ride-tab="drying" aria-controls="ridePanelDrying" aria-selected="false" tabindex="-1">Other</button>
        </div>
      </header>
      <div class="ride-panel-scroll">
        <section id="ridePanelConditions" role="tabpanel" data-ride-panel="conditions" aria-labelledby="rideTabConditions">
          <h3>Ideal conditions</h3><div class="ride-fields">
            ${rideField('rideIdealMin', `Minimum temperature (${tempUnit()})`, displayTemp(rideSettings.ideal.minTemp))}
            ${rideField('rideIdealMax', `Maximum temperature (${tempUnit()})`, displayTemp(rideSettings.ideal.maxTemp))}
            ${rideField('rideIdealRain', 'Precipitation chance below (%)', rideSettings.ideal.maxProbability, 'min="0" max="100"')}
            ${rideField('rideIdealWind', `Wind below (${windUnit()})`, displayWind(rideSettings.ideal.maxWind), 'min="0"')}
          </div>
          <h3>Good conditions</h3><div class="ride-fields">
            ${rideField('rideGoodMin', `Minimum temperature (${tempUnit()})`, displayTemp(rideSettings.good.minTemp))}
            ${rideField('rideGoodMax', `Maximum temperature (${tempUnit()})`, displayTemp(rideSettings.good.maxTemp))}
            ${rideField('rideGoodRain', 'Precipitation chance below (%)', rideSettings.good.maxProbability, 'min="0" max="100"')}
            ${rideField('rideGoodWind', `Wind below (${windUnit()})`, displayWind(rideSettings.good.maxWind), 'min="0"')}
          </div>
          <p id="rideSummary" class="ride-summary"></p>
          <p>Temperature limits are inclusive; precipitation and wind limits are exclusive. Good conditions must include ideal conditions.</p>
        </section>
        <section id="ridePanelSchedule" role="tabpanel" data-ride-panel="schedule" aria-labelledby="rideTabSchedule" hidden>
          <div class="ride-schedule-grid">
            <h3>Schedule</h3><span>Start</span><span>End</span>
            ${RideCore.DAYS.map(day=>{
              const label = day[0].toUpperCase()+day.slice(1);
              const schedule = rideSettings.schedule[day];
              return `<label><input id="ride-${day}-enabled" type="checkbox"${schedule.enabled?' checked':''}> ${label}</label>${rideTimeSelect(`ride-${day}-start`, schedule.start, false)}${rideTimeSelect(`ride-${day}-end`, schedule.end, true)}`;
            }).join('')}
          </div>
          <div class="ride-schedule-minimum">${rideField('rideMinimumHours', 'Minimum period (hours)', rideSettings.minimumHours, 'min="0" max="24" step="1"')}</div>
          <p>Times use the forecast location. End times are exclusive; overnight schedules are not supported. The minimum applies to consecutive qualifying hours even when the rating changes between Good and Ideal; an hour that meets neither breaks the period.</p>
        </section>
        <section id="ridePanelDrying" role="tabpanel" data-ride-panel="drying" aria-labelledby="rideTabDrying" hidden>
          <fieldset class="ride-vehicle-picker"><legend>Riding icon</legend><div class="ride-vehicle-options">
            ${RIDE_VEHICLES.map(vehicle=>`<label><input type="radio" name="rideVehicle" value="${vehicle.value}"${(rideSettings.vehicle || 'euc') === vehicle.value ? ' checked' : ''}><img src="${vehicle.src}" alt=""><span>${vehicle.label}</span></label>`).join('')}
          </div></fieldset>
          <h3>Estimated road drying</h3><div class="ride-fields">
            ${rideField('rideDryingHours', 'Dry hours required after rain', rideSettings.dryingHours, 'min="0" max="24" step="1"')}
          </div>
          <p>Rainy hours are excluded. After any rain, this many dry hours must pass before a riding period begins. Missing rain history is not assumed dry.</p>
          <p>Snowy hours are excluded, but snow or ice may remain afterward. Forecasts cannot guarantee that roads are dry or safe.</p>
          <button id="rideDebug" type="button">Debug</button>
          <p id="rideDebugStatus" role="status" aria-live="polite"></p>
        </section>
      </div>
      <footer class="ride-dialog-toolbar">
        <div class="ride-actions"><button id="rideCancel" type="button">Cancel</button><button id="rideSave" type="submit">Save</button></div>
      </footer>
    </form>`;
  document.body.appendChild(dialog);
  updateRideDialogViewport();
  window.visualViewport?.addEventListener('resize', updateRideDialogViewport);
  window.visualViewport?.addEventListener('scroll', updateRideDialogViewport);
  const form = dialog.querySelector('form');
  const errorEl = dialog.querySelector('#rideError');
  const originalValues = {};
  dialog.querySelectorAll('input[type="number"]').forEach(input=>{ originalValues[input.id] = input.value; });
  const input = id=>dialog.querySelector(`#${id}`);
  const numeric = id=>input(id).value.trim() === '' ? NaN : Number(input(id).value);
  const temperature = (id, original)=>input(id).value === originalValues[id] ? original : (UNITS_METRIC ? numeric(id)*9/5+32 : numeric(id));
  const wind = (id, original)=>input(id).value === originalValues[id] ? original : (UNITS_METRIC ? numeric(id)/1.60934 : numeric(id));
  function readRideFormSettings(){
    return {
      enabled:rideSettings.enabled,
      ideal:{minTemp:temperature('rideIdealMin', rideSettings.ideal.minTemp), maxTemp:temperature('rideIdealMax', rideSettings.ideal.maxTemp), maxProbability:numeric('rideIdealRain'), maxWind:wind('rideIdealWind', rideSettings.ideal.maxWind)},
      good:{minTemp:temperature('rideGoodMin', rideSettings.good.minTemp), maxTemp:temperature('rideGoodMax', rideSettings.good.maxTemp), maxProbability:numeric('rideGoodRain'), maxWind:wind('rideGoodWind', rideSettings.good.maxWind)},
      vehicle:dialog.querySelector('input[name="rideVehicle"]:checked')?.value || 'euc',
      schedule:Object.fromEntries(RideCore.DAYS.map(day=>[day,{
        enabled:input(`ride-${day}-enabled`).checked,
        start:numeric(`ride-${day}-start`),
        end:numeric(`ride-${day}-end`)
      }])),
      minimumHours:numeric('rideMinimumHours'),
      dryingHours:numeric('rideDryingHours')
    };
  }
  function updateRideSummary(){
    const settings = readRideFormSettings();
    if([settings.ideal.minTemp, settings.ideal.maxTemp, settings.ideal.maxProbability, settings.ideal.maxWind,
      settings.good.minTemp, settings.good.maxTemp, settings.good.maxProbability, settings.good.maxWind,
      ...Object.values(settings.schedule).flatMap(schedule=>[schedule.start, schedule.end]),
      settings.minimumHours, settings.dryingHours].every(Number.isFinite)){
      dialog.querySelector('#rideSummary').textContent = rideSummary(settings);
    }
    RideCore.DAYS.forEach(day=>{
      const label = day[0].toUpperCase()+day.slice(1);
      const enabled = input(`ride-${day}-enabled`);
      const start = input(`ride-${day}-start`);
      const end = input(`ride-${day}-end`);
      start.setAttribute('aria-label', `${label} start`);
      end.setAttribute('aria-label', `${label} end`);
      const sync = ()=>{ start.disabled = end.disabled = !enabled.checked; };
      enabled.addEventListener('change', sync);
      sync();
    });
  }
  dialog.querySelectorAll('.ride-stepper').forEach(button=>button.addEventListener('click', ()=>{
    const field = input(button.dataset.rideInput);
    const current = Number(field.value);
    const next = (Number.isFinite(current) ? current : 0) + Number(button.dataset.rideStep);
    const min = field.min === '' ? -Infinity : Number(field.min);
    const max = field.max === '' ? Infinity : Number(field.max);
    field.value = rideNumber(Math.min(max, Math.max(min, next)));
    field.dispatchEvent(new Event('input', {bubbles:true}));
    field.focus();
  }));
  dialog.addEventListener('input', updateRideSummary);
  dialog.addEventListener('change', updateRideSummary);
  updateRideSummary();
  function showPanel(name){
    dialog.querySelectorAll('[data-ride-panel]').forEach(panel=>{ panel.hidden = panel.dataset.ridePanel !== name; });
    dialog.querySelectorAll('[data-ride-tab]').forEach(tab=>{
      const selected = tab.dataset.rideTab === name;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    dialog.querySelector('.ride-panel-scroll').scrollTop = 0;
  }
  dialog.querySelectorAll('[data-ride-tab]').forEach(tab=>tab.addEventListener('click', ()=>showPanel(tab.dataset.rideTab)));
  dialog.querySelector('.ride-tabs').addEventListener('keydown', event=>{
    const tabs = [...dialog.querySelectorAll('[data-ride-tab]')];
    const index = tabs.indexOf(document.activeElement);
    if(index < 0) return;
    let next;
    if(event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if(event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
    else if(event.key === 'Home') next = 0;
    else if(event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    showPanel(tabs[next].dataset.rideTab);
    tabs[next].focus();
  });
  dialog.querySelector('#rideEnabled').addEventListener('change', event=>{
    try{
      saveRideSettings({...rideSettings, enabled:event.target.checked});
    }catch(error){
      console.error('Unable to save riding display setting:', error);
      event.target.checked = rideSettings.enabled;
      errorEl.textContent = 'Unable to save the riding display setting.';
      return;
    }
    applyRideModeChange();
  });
  dialog.querySelector('#rideClose').addEventListener('click', closeRideDialog);
  dialog.querySelector('#rideCancel').addEventListener('click', closeRideDialog);
  dialog.querySelector('#rideDebug').addEventListener('click', async()=>{
    const status = dialog.querySelector('#rideDebugStatus');
    status.textContent = '';
    const settings = readRideFormSettings();
    const validationError = RideCore.validateSettings(settings);
    if(validationError){
      status.textContent = `Fix invalid settings before copying: ${validationError}`;
      return;
    }
    const debugInfo = {
      application:'PEVcast',
      format:'riding-options-debug-v2',
      displayUnits:{temperature:UNITS_METRIC ? '°C' : '°F', wind:UNITS_METRIC ? 'km/h' : 'mph'},
      storageUnits:{temperature:'°F', wind:'mph'},
      scheduleTimeZone:currentDataset?.timezone ?? null,
      settings,
      forecastAroundSelectedTime:rideDebugForecast()
    };
    try{
      await navigator.clipboard.writeText(JSON.stringify(debugInfo, null, 2));
      status.textContent = 'Riding settings copied as JSON.';
      showRideDebugToast(`Current Options and Forecast around ${rideDebugTimeLabel(debugInfo.forecastAroundSelectedTime.selectedTime)} copied to clipboard.`);
    }catch(error){
      console.error('Unable to copy riding options debug info:', error);
      status.textContent = 'Unable to copy settings. Check clipboard permission and try again.';
    }
  });
  dialog.addEventListener('click', event=>{ if(event.target === dialog) closeRideDialog(); });
  dialog.addEventListener('keydown', event=>{
    if(event.key === 'Escape'){ event.preventDefault(); closeRideDialog(); return; }
    if(event.key !== 'Tab') return;
    const controls = [...dialog.querySelectorAll('button, input, select')].filter(el=>!el.closest('[hidden]') && !el.disabled && el.tabIndex >= 0);
    if(!controls.length) return;
    if(event.shiftKey && document.activeElement === controls[0]){ event.preventDefault(); controls[controls.length-1].focus(); }
    else if(!event.shiftKey && document.activeElement === controls[controls.length-1]){ event.preventDefault(); controls[0].focus(); }
  });
  form.addEventListener('submit', event=>{
    event.preventDefault();
    const next = readRideFormSettings();
    const error = RideCore.validateSettings(next);
    if(error){
      const panel = /drying/i.test(error) ? 'drying' : /schedule|duration/i.test(error) ? 'schedule' : 'conditions';
      showPanel(panel);
      errorEl.textContent = error;
      const firstInvalid = [...dialog.querySelectorAll(`[data-ride-panel="${panel}"] input, [data-ride-panel="${panel}"] select`)].find(el=>!el.checkValidity() || el.value === '');
      let related = null;
      if(error.startsWith('Good conditions')){
        if(next.good.minTemp > next.ideal.minTemp) related = input('rideGoodMin');
        else if(next.good.maxTemp < next.ideal.maxTemp) related = input('rideGoodMax');
        else if(next.good.maxProbability < next.ideal.maxProbability) related = input('rideGoodRain');
        else if(next.good.maxWind < next.ideal.maxWind) related = input('rideGoodWind');
      }else if(RideCore.DAYS.some(day=>error.includes(`${day} schedule`))){
        const day = RideCore.DAYS.find(day=>error.includes(`${day} schedule`));
        related = input(`ride-${day}-end`);
      }else if(error.includes('Minimum duration')) related = input('rideMinimumHours');
      else if(error.includes('Drying time')) related = input('rideDryingHours');
      else if(error.includes('ideal temperature')) related = input('rideIdealMax');
      else if(error.includes('good temperature')) related = input('rideGoodMax');
      else if(error.includes('ideal precipitation')) related = input('rideIdealRain');
      else if(error.includes('good precipitation')) related = input('rideGoodRain');
      else if(error.includes('ideal wind')) related = input('rideIdealWind');
      else if(error.includes('good wind')) related = input('rideGoodWind');
      (firstInvalid || related || dialog.querySelector(`[data-ride-panel="${panel}"] input, [data-ride-panel="${panel}"] select`))?.focus();
      return;
    }
    try{
      saveRideSettings(next);
    }catch(error){
      console.error('Unable to save riding options:', error);
      errorEl.textContent = 'Unable to save riding options.';
      return;
    }
    syncRideModeButton();
    closeRideDialog();
    if(currentDataset) buildChart(currentDataset);
  });
  dialog.querySelector('#rideEnabled').focus();
}
