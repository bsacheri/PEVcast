'use strict';

const RIDE_SETTINGS_KEY = 'PEVcast-riding-options-v1';
let rideSettings = loadRideSettings();
let rideImage = null;
let rideImageFailed = false;
let rideDialogReturnFocus = null;
let rideUpdateTimer = null;

function loadRideSettings(){
  const defaults = RideCore.defaultSettings();
  try{
    const raw = localStorage.getItem(RIDE_SETTINGS_KEY);
    if(!raw) return defaults;
    const saved = JSON.parse(raw);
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

document.addEventListener('visibilitychange', ()=>{
  if(document.visibilityState === 'visible') refreshRideWindows();
});

function ensureRideImage(){
  if(rideImage || rideImageFailed) return;
  rideImage = new Image();
  rideImage.onload = ()=>{ if(chart && rideSettings.enabled) chart.update('none'); };
  rideImage.onerror = ()=>{
    rideImageFailed = true;
    console.error('Unable to load the riding-window rider image.');
    if(currentDataset && rideSettings.enabled) updateRideLegend(currentDataset, chart?.$rideResult, chart?.$rideStartIndex, chart?.$rideStartIndex + chart?.data?.labels?.length - 1);
  };
  rideImage.src = 'icons/ride-rider.png';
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
  const key = document.createElement('span');
  key.innerHTML = '<span class="ride-key ride-key-ideal" aria-hidden="true"></span> Ideal (I) <span class="ride-key ride-key-good" aria-hidden="true"></span> Good (G).';
  legend.appendChild(key);
  const description = document.createElement('span');
  description.textContent = ' Forecast estimates only; roads may be wet, snowy or icy.';
  legend.appendChild(description);
  if(result?.warning || rideImageFailed){
    const warning = document.createElement('span');
    warning.className = 'ride-warning';
    warning.textContent = ` ${result?.warning || ''}${rideImageFailed ? ' Rider image unavailable.' : ''}`;
    legend.appendChild(warning);
  }
  const visibleWindows = result?.periods.filter(window=>window.endIndex >= startIndex && window.startIndex <= endIndex) || [];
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
  return `<label for="${id}">${label}<input id="${id}" type="number" ${step} value="${rideNumber(value)}" ${options}></label>`;
}
function rideTimeSelect(id, value, allow24){
  return `<select id="${id}">${Array.from({length:allow24 ? 25 : 24}, (_, hour)=>`<option value="${hour}"${hour===value?' selected':''}>${hour===24?'12 AM (end of day)':`${hour%12 || 12} ${hour<12?'AM':'PM'}`}</option>`).join('')}</select>`;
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
        <div class="ride-dialog-heading"><h2 id="rideOptionsTitle">Riding Options</h2><button id="rideClose" type="button" aria-label="Close riding options">×</button></div>
        <label class="ride-switch"><input id="rideEnabled" type="checkbox" ${rideSettings.enabled?'checked':''}> Show riding windows</label>
        <p id="rideError" class="ride-error" role="alert"></p>
      </header>
      <div class="ride-panel-scroll">
        <section id="ridePanelConditions" data-ride-panel="conditions" aria-labelledby="rideTabConditions">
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
          <p>Temperature limits are inclusive; precipitation and wind limits are exclusive. Good conditions must include ideal conditions.</p>
        </section>
        <section id="ridePanelSchedule" data-ride-panel="schedule" aria-labelledby="rideTabSchedule" hidden>
          <h3>Weekdays</h3><div class="ride-fields">
            <label for="rideWeekdayStart">Start ${rideTimeSelect('rideWeekdayStart', rideSettings.weekday.start, false)}</label>
            <label for="rideWeekdayEnd">End ${rideTimeSelect('rideWeekdayEnd', rideSettings.weekday.end, true)}</label>
          </div>
          <h3>Weekends</h3><div class="ride-fields">
            <label for="rideWeekendStart">Start ${rideTimeSelect('rideWeekendStart', rideSettings.weekend.start, false)}</label>
            <label for="rideWeekendEnd">End ${rideTimeSelect('rideWeekendEnd', rideSettings.weekend.end, true)}</label>
          </div>
          <div class="ride-fields">${rideField('rideMinimumHours', 'Minimum period (hours)', rideSettings.minimumHours, 'min="1" max="24" step="1"')}</div>
          <p>Times use the forecast location. End times are exclusive; overnight schedules are not supported. The minimum applies to consecutive qualifying hours even when the rating changes between Good and Ideal; an hour that meets neither breaks the period.</p>
        </section>
        <section id="ridePanelDrying" data-ride-panel="drying" aria-labelledby="rideTabDrying" hidden>
          <h3>Estimated road drying</h3><div class="ride-fields">
            ${rideField('rideDryingHours', 'Dry hours required after rain', rideSettings.dryingHours, 'min="1" max="24" step="1"')}
          </div>
          <p>Rainy hours are excluded. After any rain, this many dry hours must pass before a riding period begins. Missing rain history is not assumed dry.</p>
          <p>Snowy hours are excluded, but snow or ice may remain afterward. Forecasts cannot guarantee that roads are dry or safe.</p>
          <button id="rideDebug" type="button">Debug</button>
          <p id="rideDebugStatus" role="status" aria-live="polite"></p>
        </section>
      </div>
      <footer class="ride-dialog-toolbar">
        <nav class="ride-tabs" aria-label="Riding options sections">
          <button id="rideTabConditions" type="button" data-ride-tab="conditions" aria-current="page">Conditions</button>
          <button id="rideTabSchedule" type="button" data-ride-tab="schedule">Schedule</button>
          <button id="rideTabDrying" type="button" data-ride-tab="drying">Road Drying</button>
        </nav>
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
      weekday:{start:numeric('rideWeekdayStart'), end:numeric('rideWeekdayEnd')},
      weekend:{start:numeric('rideWeekendStart'), end:numeric('rideWeekendEnd')},
      minimumHours:numeric('rideMinimumHours'),
      dryingHours:numeric('rideDryingHours')
    };
  }
  function showPanel(name){
    dialog.querySelectorAll('[data-ride-panel]').forEach(panel=>{ panel.hidden = panel.dataset.ridePanel !== name; });
    dialog.querySelectorAll('[data-ride-tab]').forEach(tab=>{
      if(tab.dataset.rideTab === name) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    dialog.querySelector('.ride-panel-scroll').scrollTop = 0;
  }
  dialog.querySelectorAll('[data-ride-tab]').forEach(tab=>tab.addEventListener('click', ()=>showPanel(tab.dataset.rideTab)));
  dialog.querySelector('#rideEnabled').addEventListener('change', event=>{
    try{
      saveRideSettings({...rideSettings, enabled:event.target.checked});
    }catch(error){
      console.error('Unable to save riding display setting:', error);
      event.target.checked = rideSettings.enabled;
      errorEl.textContent = 'Unable to save the riding display setting.';
      return;
    }
    syncRideUpdates();
    if(currentDataset) buildChart(currentDataset);
    else updateRideLegend(null, null);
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
      format:'riding-options-debug-v1',
      displayUnits:{temperature:UNITS_METRIC ? '°C' : '°F', wind:UNITS_METRIC ? 'km/h' : 'mph'},
      storageUnits:{temperature:'°F', wind:'mph'},
      scheduleTimeZone:currentDataset?.timezone ?? null,
      settings
    };
    try{
      await navigator.clipboard.writeText(JSON.stringify(debugInfo, null, 2));
      status.textContent = 'Riding settings copied as JSON.';
    }catch(error){
      console.error('Unable to copy riding options debug info:', error);
      status.textContent = 'Unable to copy settings. Check clipboard permission and try again.';
    }
  });
  dialog.addEventListener('click', event=>{ if(event.target === dialog) closeRideDialog(); });
  dialog.addEventListener('keydown', event=>{
    if(event.key === 'Escape'){ event.preventDefault(); closeRideDialog(); return; }
    if(event.key !== 'Tab') return;
    const controls = [...dialog.querySelectorAll('button, input, select')].filter(el=>!el.closest('[hidden]') && !el.disabled);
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
        else related = input('rideGoodWind');
      }else if(error.includes('weekday schedule')) related = input('rideWeekdayEnd');
      else if(error.includes('weekend schedule')) related = input('rideWeekendEnd');
      else if(error.includes('Minimum duration')) related = input('rideMinimumHours');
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
    closeRideDialog();
    if(currentDataset) buildChart(currentDataset);
  });
  dialog.querySelector('#rideEnabled').focus();
}
