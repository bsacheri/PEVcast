// app.js @version 7.12.98
// Consolidated, verified build restoring ALL agreed features:
// - Menu: stays open for interactions; closes on outside click and Weather Data only.
// - Header Snow Ratio removed (#snowRatio and related labels), menu Snow Ratio present (Auto/8/10/12/15) and authoritative via getSnowRatio().
// - Gradient: modes (plugin/dom/axis-overlay/custom-scale/separate-canvas/off), width presets (38/64/96/128), left reserve (0/40/80/120).
// - Past 4h overlay; Midnight line (dark=rgba(255,255,255,0.5); light=#000).
// - Sunrise/Sunset lines + day/night shading restored (addDayNightBoxesAligned).
// - Test Mode resolver tolerant of window/globalThis/bare TEST_MODE_DATA and TEST_MODE_DATA_AVAILABLE; test_data.json fallback; no popup if any dataset.
// - Weather Data modal (columns=hours, rows=metrics) for mapping QA.
// - GPS dark-mode contrast; right-header reserved space; hour ticks; chart data labels for day min/max.
// - Visible version markers: UI label and console stamp; optional Test Mode footer chip with version.

(function(){ try{ window.APP_VERSION='7.12.98'; console.info('[WeatherApp] app.js', window.APP_VERSION); }catch(e){} })();
const CODE_UPDATED = '12/13/2026 1:56 AM';
function formatFooterUpdatedDate(value){ const d=new Date(value.replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$1-$2')); if(Number.isNaN(d.getTime())) return value; return d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})+' '+value.split(' ').slice(1).join(' '); }
(function(){ const _lu=document.getElementById('lastUpdated'); if(_lu) _lu.textContent='Updated '+formatFooterUpdatedDate(CODE_UPDATED); })();

function generateCodeUpdateTimestamp(){ const now=new Date(); const mon=String(now.getMonth()+1).padStart(2,'0'); const day=String(now.getDate()).padStart(2,'0'); const yr=now.getFullYear(); let h=now.getHours(); const m=String(now.getMinutes()).padStart(2,'0'); const ap=h>=12?'PM':'AM'; h=h%12; if(h===0) h=12; return `${mon}/${day}/${yr} ${h}:${m} ${ap}`; }

let chart;
let SHOW_SUNRISE_SUNSET = false; // Toggle sunrise/sunset lines on chart
let isDark = localStorage.getItem('PEVcast-dark-mode') !== null ? JSON.parse(localStorage.getItem('PEVcast-dark-mode')) : false;
let TEST_MODE_ENABLED = false;
let currentDataset = null;
let currentLocationLat = null; // Current location latitude for radar
let currentLocationLon = null; // Current location longitude for radar
let currentCityName = ''; // Current city for reloading with past_days
let pastDays = 0; // Past days to include (0-92); 0=forecast only, 3/7/14=with history
const PAST_DAYS_CYCLE = [0, 3, 7, 14]; // Cycle through these values on shift-click

// Range modes: 24h → 72h → 168h → Max → 24h
const RANGE_STATES = [24, 72, 168, 'max'];
let rangeIndex = 0; // start at 24h
const MIN_TEMP_THRESHOLD_FOR_SNOW = 33; // Hide snow data when min temp exceeds this
const MAX_WIND_DISPLAY = 40; // Maximum wind speed (mph) displayed at top of chart
const MIN_VISIBLE_HOURS = 12; // Never zoom tighter than 12 visible hours
const MOBILE_TOOLTIP_HIDE_DELAY_MS = 1500;

let snowRatioMode = 'Auto'; // 'Auto' | '8' | '10' | '12' | '15'
let LAYOUT_MODE = 'fit';    // 'fit' | 'scroll'
let LAYOUT_SCROLL_SCALE = 1.0; // Width scale multiplier for scroll mode (0.1 - 1.2)
let SELECTED_VISIBLE_HOURS = null; // User-selected visible-hours stop; preserved across layout recalculation
let lastClickedIndex = null; // Last clicked chart data index for scroll-centering
let lastClickedTime = null; // Last clicked chart time for Weather Data column selection
let mobileTooltipTimer = null;
const CHART_HEIGHT_STORAGE_KEY = 'PEVcast-chart-height-mode';
const CHART_HEIGHT_MODES = ['Short', 'Medium', 'Tall'];
let CHART_HEIGHT_MODE = CHART_HEIGHT_MODES.includes(localStorage.getItem(CHART_HEIGHT_STORAGE_KEY)) ? localStorage.getItem(CHART_HEIGHT_STORAGE_KEY) : 'Tall';
const FEELS_LIKE_LINE_STORAGE_KEY = 'PEVcast-feels-like-line';
let APPARENT_OVERLAY_ENABLED = localStorage.getItem(FEELS_LIKE_LINE_STORAGE_KEY) !== null ? JSON.parse(localStorage.getItem(FEELS_LIKE_LINE_STORAGE_KEY)) : false;
const WIND_SPEED_LINE_STORAGE_KEY = 'PEVcast-wind-speed-line';
let WIND_SPEED_LINE_ENABLED = localStorage.getItem(WIND_SPEED_LINE_STORAGE_KEY) !== null ? JSON.parse(localStorage.getItem(WIND_SPEED_LINE_STORAGE_KEY)) : true;
const HOURLY_TEMP_LABELS_STORAGE_KEY = 'PEVcast-hourly-temp-labels';
let HOURLY_TEMP_LABELS_ENABLED = localStorage.getItem(HOURLY_TEMP_LABELS_STORAGE_KEY) !== null ? JSON.parse(localStorage.getItem(HOURLY_TEMP_LABELS_STORAGE_KEY)) : false;
const AIR_QUALITY_INDEX_STORAGE_KEY = 'PEVcast-air-quality-index';
let AIR_QUALITY_INDEX_ENABLED = localStorage.getItem(AIR_QUALITY_INDEX_STORAGE_KEY) !== null ? JSON.parse(localStorage.getItem(AIR_QUALITY_INDEX_STORAGE_KEY)) : false;
const UNITS_STORAGE_KEY = 'PEVcast-units';
let UNITS_METRIC = localStorage.getItem(UNITS_STORAGE_KEY) === 'metric';
function displayTemp(f)  { return UNITS_METRIC ? (f - 32) * 5/9 : f; }
function tempUnit()      { return UNITS_METRIC ? '°C' : '°F'; }
function displayWind(mph){ return UNITS_METRIC ? mph * 1.60934 : mph; }
function windUnit()      { return UNITS_METRIC ? 'kph' : 'mph'; }
// Open-Meteo weather model selection. "best_match" is Open-Meteo's auto-blended default.
const WEATHER_MODEL_STORAGE_KEY = 'PEVcast-weather-model';
const WEATHER_MODEL_OPTIONS = [
  { value: 'best_match', label: 'Auto (Best Match)' },
  { value: 'gfs_seamless', label: 'GFS (NOAA, US)' },
  { value: 'ecmwf_ifs025', label: 'ECMWF IFS (Global)' },
  { value: 'icon_seamless', label: 'ICON (DWD, Europe)' },
  { value: 'openweathermap', label: 'OpenWeatherMap' }
];
const WEATHER_MODEL_COMPARISON_OPTIONS = WEATHER_MODEL_OPTIONS.filter(option => !['best_match', 'openweathermap'].includes(option.value));
let WEATHER_MODEL = WEATHER_MODEL_OPTIONS.some(o => o.value === localStorage.getItem(WEATHER_MODEL_STORAGE_KEY))
  ? localStorage.getItem(WEATHER_MODEL_STORAGE_KEY) : 'best_match';
function getWeatherModelLabel(){
  return WEATHER_MODEL_OPTIONS.find(option=>option.value===WEATHER_MODEL)?.label || WEATHER_MODEL;
}
const AIRNOW_TIMEOUT_MS = 4500;
const AIRNOW_STALE_MS = 3 * 60 * 60 * 1000;
let WIND_DISPLAY_MODE = WIND_SPEED_LINE_ENABLED ? 'line' : 'off'; // 'off' | 'line' | 'barbs' | 'overlay' | 'arrows'
const REVERSE_GEOCODE_CACHE_STORAGE_KEY = 'PEVcast-reverse-geocode-cache-v1';
const DEFAULT_UI_SETTINGS_KEY = 'PEVcast-default-ui-v1';
let PENDING_DEFAULT_VISIBLE_STOP = null;

// Gradient render modes
// 'plugin' | 'dom' | 'axis-overlay' | 'custom-scale' | 'separate-canvas' | 'off'
let GRADIENT_MODE = 'custom-scale';
let GRADIENT_WIDTH = 34; // px, user selectable
let GRADIENT_EXTRA_LEFT = 40; // px extra left padding

function isMobileScreen(){ return window.matchMedia?.('(max-width: 640px)')?.matches || false; }
function getGradientWidth(){ return GRADIENT_WIDTH * (isMobileScreen() ? 0.8 : 1); }

const TEST_DATA_URL = './test_data.json';

const QUICK_SELECT_CITIES = {
  "Yakutat, AK": { lat: 59.546, lon: -139.727 },
  "St. John's, NL": { lat: 47.5615, lon: -52.7126 },
  "Seattle, WA": { lat: 47.6062, lon: -122.3321 },
  "Syracuse, NY": { lat: 43.0481, lon: -76.1474 },
  "Erie, PA": { lat: 42.1292, lon: -80.0851 },
  "Moon Township, PA": { lat: 40.5162, lon: -80.221 },
  "Columbus, OH": { lat: 39.9612, lon: -82.9988 },
  "Pittsburgh, PA": { lat: 40.4406, lon: -79.9959 },
  "Washington, DC": { lat: 38.9072, lon: -77.0369 },
  "New York City, NY": { lat: 40.7128, lon: -74.006 },
  "Boston, MA": { lat: 42.3601, lon: -71.0589 },
  "Portland, OR": { lat: 45.5152, lon: -122.6784 },
  "Phoenix, AZ": { lat: 33.4484, lon: -112.074 },
  "Tucson, AZ": { lat: 32.2226, lon: -110.9747 },
  "Hilo, HI": { lat: 19.7297, lon: -155.09 },
  "Denver, CO": { lat: 39.7392, lon: -104.9903 },
  "Houston, TX": { lat: 29.7604, lon: -95.3698 },
  "New Orleans, LA": { lat: 29.9511, lon: -90.2623 },
  "Cleveland, OH": { lat: 41.4993, lon: -81.6954 },
  "Orlando, FL": { lat: 28.5421, lon: -81.3774 },
  "Toronto, ON": { lat: 43.6532, lon: -79.3832 }
};

const LOCATIONS_STORAGE_KEY = 'PEVcast-locations-v1';
const DEFAULT_LOCATION_STORAGE_KEY = 'PEVcast-default-location-v1';
const RECENT_SEARCHES_STORAGE_KEY = 'PEVcast-recent-searches-v1';

function $(id){ return document.getElementById(id); }
let activeGpsRequest = null;
function getCurrentLocationSnapshot(){
  if(!currentDataset || currentLocationLat==null || currentLocationLon==null) return null;
  return {
    dataset: currentDataset,
    cityName: currentCityName || $('cityTitle')?.textContent || 'Current Location',
    lat: currentLocationLat,
    lon: currentLocationLon,
    rangeIndex,
    pastDays,
    lastClickedIndex,
    lastClickedTime
  };
}
function restoreLocationSnapshot(snapshot){
  if(!snapshot?.dataset) return false;
  currentDataset=snapshot.dataset;
  currentCityName=snapshot.cityName;
  currentLocationLat=snapshot.lat;
  currentLocationLon=snapshot.lon;
  rangeIndex=snapshot.rangeIndex;
  pastDays=snapshot.pastDays;
  lastClickedIndex=snapshot.lastClickedIndex;
  lastClickedTime=snapshot.lastClickedTime;
  setCityTitle(snapshot.cityName);
  const host=$("statusLine");
  const sv=host ? host.querySelector('.summary-value') : null;
  if(sv) sv.textContent="Click a point on the chart...";
  buildChart(snapshot.dataset);
  updateRangeButtonLabel();
  return true;
}
function createGpsCancelError(){ const err=new Error('GPS lookup canceled.'); err.name='AbortError'; err.canceled=true; return err; }
function isGpsCancelError(error){ return !!(error?.canceled || error?.name==='AbortError'); }
function cancelActiveGpsRequest(){
  if(!activeGpsRequest || activeGpsRequest.canceled) return;
  activeGpsRequest.canceled=true;
  hideLocationLoading();
  restoreLocationSnapshot(activeGpsRequest.previousLocation);
}
function showLocationLoading(message='Resolving GPS location...', options={}){ const overlay=$("locationLoadingOverlay"); const msg=$("locationLoadingMessage"); const cancel=$("locationLoadingCancel"); if(msg) msg.textContent=message; if(cancel){ cancel.hidden = options.cancelable===false; cancel.onclick = options.cancelable===false ? null : cancelActiveGpsRequest; } if(overlay){ overlay.classList.remove('hidden'); overlay.setAttribute('aria-hidden','false'); } }
function hideLocationLoading(){ const overlay=$("locationLoadingOverlay"); if(overlay){ overlay.classList.add('hidden'); overlay.setAttribute('aria-hidden','true'); } }
function clearQuickSelectSelection(){ const qs=$("quickSelect"); if(qs) qs.value=''; }
function isGpsTimeoutError(error){ return error?.code===3 || error?.name==='TimeoutError' || /timeout|timed out/i.test(String(error?.message||'')); }
function setCityTitle(name){ const el=$("cityTitle"); if(!el) return; el.textContent = name; const lat=currentLocationLat, lon=currentLocationLon; if(lat!=null && lon!=null){ el.title=`${lat.toFixed(4)}, ${lon.toFixed(4)}`; el.style.cursor='help'; } else { el.title=''; el.style.cursor=''; } }

function initCityTitleTooltip(){
  const el=$("cityTitle");
  if(!el || el.dataset.tooltipWired) return;
  el.dataset.tooltipWired = '1';
  let popup = document.getElementById('coordsPopup');
  if(!popup){ popup=document.createElement('div'); popup.id='coordsPopup'; popup.className='coords-popup hidden'; document.body.appendChild(popup); }
  let pressTimer=null, hideTimer=null;
  function showPopup(){
    const lat=currentLocationLat, lon=currentLocationLon;
    if(lat==null||lon==null) return;
    popup.textContent=`${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    clearTimeout(hideTimer);
    // Position below the city title using fixed coords
    const r=el.getBoundingClientRect();
    popup.style.top=(r.bottom+6)+'px';
    popup.style.left=r.left+'px';
    popup.classList.remove('hidden');
    hideTimer=setTimeout(hidePopup, 2500);
  }
  function hidePopup(){ popup.classList.add('hidden'); clearTimeout(hideTimer); }
  el.addEventListener('touchstart',()=>{ clearTimeout(pressTimer); pressTimer=setTimeout(showPopup, 500); },{passive:true});
  el.addEventListener('touchend',()=>{ clearTimeout(pressTimer); },{passive:true});
  el.addEventListener('touchmove',()=>{ clearTimeout(pressTimer); },{passive:true});
  document.addEventListener('touchstart',(e)=>{ if(!popup.classList.contains('hidden')&&e.target!==el&&!popup.contains(e.target)) hidePopup(); },{passive:true});
}

// ---------- Saved Locations ----------
function createLocationId(){ return `loc-${Date.now()}-${Math.random().toString(36).slice(2,8)}`; }
function normalizeLocation(loc){
  if(!loc) return null;
  const name=String(loc.name||'').trim();
  const lat=Number(loc.lat);
  const lon=Number(loc.lon);
  if(!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { id: String(loc.id||createLocationId()), name, lat, lon };
}
function getSeedLocations(){
  return Object.entries(QUICK_SELECT_CITIES)
    .sort((a,b)=>a[1].lon-b[1].lon)
    .map(([name, coords])=>normalizeLocation({ id:`seed-${name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}`, name, lat:coords.lat, lon:coords.lon }))
    .filter(Boolean);
}
function readStoredJson(key){
  try{ const raw=localStorage.getItem(key); return raw ? JSON.parse(raw) : null; }catch{ return null; }
}
function writeStoredJson(key, value){ localStorage.setItem(key, JSON.stringify(value)); }
function readRecentSearches(){ const s=readStoredJson(RECENT_SEARCHES_STORAGE_KEY); return Array.isArray(s)?s:[]; }
function writeRecentSearch(loc){ const r=readRecentSearches().filter(x=>x.name!==loc.name); r.unshift({name:loc.name,lat:loc.lat,lon:loc.lon}); writeStoredJson(RECENT_SEARCHES_STORAGE_KEY,r.slice(0,3)); }
function readSavedLocations(){
  const raw=readStoredJson(LOCATIONS_STORAGE_KEY);
  const list=Array.isArray(raw) ? raw.map(normalizeLocation).filter(Boolean) : [];
  if(list.length) return list;
  const seeded=getSeedLocations();
  writeSavedLocations(seeded);
  return seeded;
}
function writeSavedLocations(locations){ writeStoredJson(LOCATIONS_STORAGE_KEY, (locations||[]).map(normalizeLocation).filter(Boolean)); }
function readDefaultLocation(){
  const raw=readStoredJson(DEFAULT_LOCATION_STORAGE_KEY);
  if(!raw || typeof raw!=='object') return null;
  if(raw.mode==='gps') return { mode:'gps', name:raw.name||'', lat:Number(raw.lat), lon:Number(raw.lon), savedAt:raw.savedAt||null };
  if(raw.mode==='saved') return { mode:'saved', locationId:raw.locationId||null, name:raw.name||'', lat:Number(raw.lat), lon:Number(raw.lon), savedAt:raw.savedAt||null };
  return null;
}
function writeDefaultLocation(value){ writeStoredJson(DEFAULT_LOCATION_STORAGE_KEY, value); }
function clearDefaultLocation(){ localStorage.removeItem(DEFAULT_LOCATION_STORAGE_KEY); }
function findSavedLocationById(id){ return readSavedLocations().find(loc=>loc.id===id) || null; }
function coordsAreNear(a,b){ if(!a||!b) return false; return Math.abs(Number(a.lat)-Number(b.lat))<=0.02 && Math.abs(Number(a.lon)-Number(b.lon))<=0.02; }
function findDuplicateLocation(loc, locations=readSavedLocations()){
  const name=(loc?.name||'').trim().toLowerCase();
  return locations.find(saved=>saved.name.trim().toLowerCase()===name || coordsAreNear(saved, loc)) || null;
}
function currentLocationRecord(){
  if(currentLocationLat==null || currentLocationLon==null) return null;
  return normalizeLocation({ name: currentCityName || $('cityTitle')?.textContent || 'Current Location', lat: currentLocationLat, lon: currentLocationLon });
}
function syncGpsDefaultCheckbox(){
  const box=$('mGpsDefault');
  if(box) box.checked = readDefaultLocation()?.mode === 'gps';
}
async function saveCurrentLocationAsDefault(){
  const loc=currentLocationRecord();
  if(!loc){ await showAlertDialog('No current location is loaded yet.'); return; }
  const match=findDuplicateLocation(loc);
  writeDefaultLocation({ mode:'saved', locationId:match?.id||null, name:loc.name, lat:loc.lat, lon:loc.lon, savedAt:new Date().toISOString() });
  syncGpsDefaultCheckbox();
  await showAlertDialog(`${loc.name} saved as default.`);
}
function readDefaultUISettings(){ return readStoredJson(DEFAULT_UI_SETTINGS_KEY) || null; }
function writeDefaultUISettings(obj){ writeStoredJson(DEFAULT_UI_SETTINGS_KEY, obj); }
function saveVisibleRangeAsDefault(){
  const slider=$('mainScrollScale');
  let stopIndex = null;
  if(slider && slider.value!=null){
    stopIndex = Number.isFinite(parseFloat(slider.value)) ? parseInt(slider.value,10) : null;
  } else {
    // Fallback: compute nearest stop index from current layout scale
    const total = chart?.data?.labels?.length || 24;
    const visible = snapVisibleHours(LAYOUT_SCROLL_SCALE?getVisibleHoursForScale(LAYOUT_SCROLL_SCALE, document.getElementById('chartScroll')?.clientWidth||0,56):24, total);
    stopIndex = getVisibleHoursStopIndex(visible, total);
  }
  const settings = { rangeIndex: rangeIndex, visibleStopIndex: Number.isFinite(stopIndex)?stopIndex:null, savedAt: new Date().toISOString() };
  writeDefaultUISettings(settings);
}
function applyDefaultUISettings(){
  const settings = readDefaultUISettings();
  if(!settings) return;
  if(typeof settings.rangeIndex==='number' && settings.rangeIndex>=0 && settings.rangeIndex<RANGE_STATES.length){ rangeIndex = settings.rangeIndex; }
  // apply visible hours: store pending stop index to be applied after chart layout
  const slider=$('mainScrollScale');
  const total = slider ? parseInt(slider.dataset.visibleHoursTotal||'',10) || chart?.data?.labels?.length || 24 : chart?.data?.labels?.length || 24;
  // Back-compat: if old setting used visibleHours, convert to stop index
  let savedStop = null;
  if(typeof settings.visibleStopIndex === 'number') savedStop = settings.visibleStopIndex;
  else if(Number.isFinite(settings.visibleHours)) savedStop = getVisibleHoursStopIndex(settings.visibleHours, total);
  if(Number.isFinite(savedStop)){
    PENDING_DEFAULT_VISIBLE_STOP = Math.max(0, Math.floor(savedStop));
  }
}
function saveGpsDefault(enabled){
  if(enabled) writeDefaultLocation({ mode:'gps', savedAt:new Date().toISOString() });
  else if(readDefaultLocation()?.mode==='gps') clearDefaultLocation();
  syncGpsDefaultCheckbox();
}
async function saveCurrentLocationToQuickList(){
  const loc=currentLocationRecord();
  if(!loc){ await showAlertDialog('No current location is loaded yet.'); return; }
  const locations=readSavedLocations();
  const duplicate=findDuplicateLocation(loc, locations);
  if(duplicate){
    const action=await showChoiceDialog(`"${duplicate.name}" already looks like this location.`, {
      title:'Location already saved',
      choices:[
        {label:'Update existing', value:'U'},
        {label:'Add anyway', value:'A'},
        {label:'Cancel', value:'C'}
      ]
    });
    if(action==='C' || action==null) return;
    if(action==='U'){
      const updated=locations.map(item=>item.id===duplicate.id ? {...item, name:loc.name, lat:loc.lat, lon:loc.lon} : item);
      writeSavedLocations(updated);
      populateQuickSelectSorted();
      await showAlertDialog(`${loc.name} updated in Quick List.`);
      return;
    }
    if(action!=='A') return;
  }
  locations.push({...loc, id:createLocationId()});
  writeSavedLocations(locations);
  populateQuickSelectSorted();
  await showAlertDialog(`${loc.name} saved to Quick List.`);
}
function requestDeviceLocation(){
  return new Promise((resolve, reject)=>{
    if(!navigator.geolocation){ reject(new Error('Geolocation not supported by this browser.')); return; }
    navigator.geolocation.getCurrentPosition(resolve, reject, {enableHighAccuracy:true, timeout:30000, maximumAge:300000});
  });
}
async function loadGpsLocation(saveAsDefault=false){
  const request={ canceled:false, previousLocation:getCurrentLocationSnapshot() };
  activeGpsRequest=request;
  try{
    const pos=await requestDeviceLocation();
    if(request.canceled) throw createGpsCancelError();
    const {latitude:lat, longitude:lon}=pos.coords||{};
    if(!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('GPS did not return valid coordinates.');
    if(request.canceled) throw createGpsCancelError();
    const location=await loadCoordinatesLocation(lat, lon, saveAsDefault);
    if(request.canceled){ restoreLocationSnapshot(request.previousLocation); throw createGpsCancelError(); }
    clearQuickSelectSelection();
    return location;
  } finally {
    if(activeGpsRequest===request) activeGpsRequest=null;
  }
}
async function loadCoordinatesLocation(lat, lon, saveAsDefault=false){
  lat=Number(lat); lon=Number(lon);
  if(!isValidCoordinate(lat, lon)) throw new Error('Coordinates must be valid latitude and longitude values.');
  const resolved=await reverseGeocode(lat, lon);
  const name=resolved||`My Location (${lat.toFixed(3)}, ${lon.toFixed(3)})`;
  if(saveAsDefault) writeDefaultLocation({ mode:'gps', name, lat, lon, savedAt:new Date().toISOString() });
  await loadCityByName(name, {lat, lon});
  return {name, lat, lon};
}
function parseCoordinateSearch(query){
  const text=String(query||'').trim();
  const match=text.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s+(-?\d+(?:\.\d+)?)\s*$/);
  if(!match) return null;
  const lat=Number(match[1]), lon=Number(match[2]);
  return isValidCoordinate(lat, lon) ? {lat, lon} : null;
}

// ---------- Test Mode data resolution ----------
async function tryLoadFixture(){
  try{
    const res = await fetch(TEST_DATA_URL, {cache:'no-store'});
    if(!res.ok) return null;
    const j = await res.json();
    if (j && j.hourly && j.daily && j.hourly.time && j.daily.time){
      return buildDataFromLive(j);
    }
    if (j && Array.isArray(j.hourly) && Array.isArray(j.daily)){
      return normalizeLegacyDatasetToMm(j);
    }
    return null;
  }catch(e){ return null; }
}

function pickFromBag(bag, cityName){
  if (!bag || typeof bag !== 'object') return null;
  if (bag[cityName]) return bag[cityName];
  const keys = Object.keys(bag);
  if (keys.length === 0) return null;
  if (keys.length === 1) return bag[keys[0]];
  const lc = cityName.toLowerCase();
  const k = keys.find(x => x.toLowerCase() === lc)
        || keys.find(x => x.toLowerCase().startsWith(lc.split(',')[0]));
  return bag[k] || bag[keys[0]];
}

function resolveLegacyTestData(cityName){
  try{
    const bagWin = (typeof window!== 'undefined') ? (window.TEST_MODE_DATA || null) : null;
    const bagGlob = (typeof globalThis!== 'undefined' && typeof globalThis.TEST_MODE_DATA !== 'undefined') ? globalThis.TEST_MODE_DATA : null;
    const bag = bagWin || bagGlob;
    const availFlag = (typeof window!=='undefined' && window.TEST_MODE_DATA_AVAILABLE) ? true : false;
    if (!bag && !availFlag) return null;
    const candidate = bag || (typeof TEST_MODE_DATA !== 'undefined' ? TEST_MODE_DATA : null);
    if (!candidate) return null;
    return pickFromBag(candidate, cityName);
  }catch{ return null; }
}

function normalizeLegacyDatasetToMm(dataset){
  if(!dataset || !Array.isArray(dataset.hourly) || !Array.isArray(dataset.daily)) return dataset;
  return {
    ...dataset,
    hourly: dataset.hourly.map(h => ({
      ...h,
      precipIn: h?.precipIn != null ? h.precipIn * 25.4 : h?.precipIn,
      rainIn: h?.rainIn != null ? h.rainIn * 25.4 : h?.rainIn,
      snowIn: h?.snowIn != null ? h.snowIn * 25.4 : h?.snowIn
    })),
    daily: dataset.daily.map(d => ({
      ...d,
      totalPrecipIn: d?.totalPrecipIn != null ? d.totalPrecipIn * 25.4 : d?.totalPrecipIn,
      totalSnowIn: d?.totalSnowIn != null ? d.totalSnowIn * 25.4 : d?.totalSnowIn
    }))
  };
}

async function loadWeatherData(cityName, lat, lon, pastDaysParam=0){
  if (TEST_MODE_ENABLED){
    const bagData = resolveLegacyTestData(cityName); if (bagData) return normalizeLegacyDatasetToMm(bagData);
    const fix = await tryLoadFixture(); if (fix) return fix;
    if (typeof window !== 'undefined' && window.TEST_DATA && window.TEST_DATA.hourly && window.TEST_DATA.daily){
      return normalizeLegacyDatasetToMm(window.TEST_DATA);
    }
    throw new Error('Test Mode: No TEST_MODE_DATA / test_data.json / TEST_DATA found.');
  }
  const apiData = await fetchForecastLive(lat, lon, pastDaysParam);
  let airQualityData = null;
  if(AIR_QUALITY_INDEX_ENABLED){
    try{ airQualityData = await fetchAirQualityLive(lat, lon, pastDaysParam); }
    catch(e){ console.warn('Air quality fetch failed:', e); }
  }
  return buildDataFromLive(apiData, airQualityData);
}

function getOpenWeatherMapApiKey(){
  return String(window.PEVCAST_CONFIG?.OPENWEATHERMAP_API_KEY || window.OPENWEATHERMAP_API_KEY || '').trim();
}

function formatOpenWeatherTime(unixSeconds, timezoneOffsetSeconds, timezone){
  if(timezone && Number.isFinite(Number(unixSeconds))){
    try{
      const parts = new Intl.DateTimeFormat('en-CA', {timeZone:timezone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}).formatToParts(new Date(Number(unixSeconds) * 1000));
      const value = Object.fromEntries(parts.map(part=>[part.type, part.value]));
      return `${value.year}-${value.month}-${value.day}T${value.hour}:${value.minute}`;
    }catch(error){ console.warn('Invalid OpenWeatherMap timezone:', error); }
  }
  const date = new Date((Number(unixSeconds) + Number(timezoneOffsetSeconds || 0)) * 1000);
  if(Number.isNaN(date.getTime())) return null;
  return date.toISOString().substring(0, 16);
}

function getOpenWeatherRideAmount(hour, field){
  if(!Object.prototype.hasOwnProperty.call(hour, field)) return 0;
  const amount = hour[field]?.['1h'];
  return amount == null ? null : Number(amount);
}

function buildDataFromOpenWeatherMap(apiData){
  const offset = Number(apiData.timezone_offset || 0);
  const hourly = (apiData.hourly || []).map(hour => {
    const rainMm = Number(hour.rain?.['1h'] ?? hour.rain?.['3h'] ?? 0);
    const snowMm = Number(hour.snow?.['1h'] ?? hour.snow?.['3h'] ?? 0);
    return {
      time: formatOpenWeatherTime(hour.dt, offset, apiData.timezone),
      epochMs: Number(hour.dt) * 1000,
      temperatureC: hour.temp == null ? null : Number(hour.temp),
      apparentC: hour.feels_like == null ? null : Number(hour.feels_like),
      precipitationMm: rainMm + snowMm,
      rainMm,
      snowMm,
      windMph: hour.wind_speed == null ? null : Number(hour.wind_speed) * 2.236936,
      windDirection: Number(hour.wind_deg),
      precipitationProbability: hour.pop != null ? Number(hour.pop) * 100 : null,
      rideRainMm: getOpenWeatherRideAmount(hour, 'rain'),
      rideSnowMm: getOpenWeatherRideAmount(hour, 'snow')
    };
  });
  const daily = (apiData.daily || []).map(day => ({
    date: formatOpenWeatherTime(day.dt, offset, apiData.timezone)?.substring(0, 10),
    highC: Number(day.temp?.max),
    lowC: Number(day.temp?.min),
    precipitationMm: Number(day.rain || 0) + Number(day.snow || 0),
    snowMm: Number(day.snow || 0),
    sunrise: formatOpenWeatherTime(day.sunrise, offset, apiData.timezone),
    sunset: formatOpenWeatherTime(day.sunset, offset, apiData.timezone)
  }));
  return {
    hourly: {
      time: hourly.map(hour => hour.time),
      temperature_2m: hourly.map(hour => hour.temperatureC),
      apparent_temperature: hourly.map(hour => hour.apparentC),
      precipitation: hourly.map(hour => hour.precipitationMm),
      rain: hourly.map(hour => hour.rainMm),
      snowfall: hourly.map(hour => hour.snowMm),
      wind_speed_10m: hourly.map(hour => hour.windMph),
      wind_direction_10m: hourly.map(hour => hour.windDirection),
      precipitation_probability: hourly.map(hour => hour.precipitationProbability),
      ride_rain_mm: hourly.map(hour => hour.rideRainMm),
      ride_snow_mm: hourly.map(hour => hour.rideSnowMm),
      epoch_ms: hourly.map(hour => hour.epochMs)
    },
    daily: {
      time: daily.map(day => day.date),
      temperature_2m_max: daily.map(day => day.highC),
      temperature_2m_min: daily.map(day => day.lowC),
      precipitation_sum: daily.map(day => day.precipitationMm),
      snowfall_sum: daily.map(day => day.snowMm),
      sunrise: daily.map(day => day.sunrise),
      sunset: daily.map(day => day.sunset)
    },
    timezone: apiData.timezone,
    ridePrecipConvention: 'current',
    _fetchedAt: apiData._fetchedAt,
    generationtime_ms: null
  };
}

// ---------- Open-Meteo live fetch ----------
async function geocodeCity(query, signal){
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=en&format=json`;
  const res = await fetch(url, signal ? {signal} : undefined); if (!res.ok) throw new Error('Geocoding failed');
  const data = await res.json(); return data.results || [];
}

// ---------- Location Search Dialog ----------
const LOCATION_SEARCH_ALIASES = {
  dc: {
    query: 'Washington, District of Columbia',
    candidate: { name:'Washington', admin1:'District of Columbia', country:'United States', latitude:38.9072, longitude:-77.0369 }
  }
};
let locationSearchTimer = null;
let locationSearchAbortController = null;
let locationSearchRequestId = 0;
let locationSearchCandidates = [];
let locationSearchActiveIndex = -1;
let locationSearchReturnFocus = null;

function getLocationSearchKey(value){
  return String(value||'').trim().toLocaleLowerCase().replace(/[.,]/g,'').replace(/\s+/g,' ');
}
function normalizeLocationSearchQuery(value){
  const raw = String(value||'').trim().replace(/\s+/g,' ');
  return LOCATION_SEARCH_ALIASES[getLocationSearchKey(raw)]?.query || raw;
}
function getLocationSearchLabel(primary, result, contextParts){
  const isUnitedStates = String(result?.country_code || '').toLocaleLowerCase() === 'us'
    || String(result?.country || '').toLocaleLowerCase() === 'united states';
  if(isUnitedStates && result?.admin1) return [primary, String(result.admin1).trim()].filter(Boolean).join(', ');
  return [primary, ...contextParts].join(', ');
}
function makeLocationSearchCandidate(result, options={}){
  const primary = String(options.primary || result?.name || result?.admin1 || result?.country || 'Unknown location').trim();
  const contextParts = [options.secondary, result?.admin2, result?.admin1, result?.country]
    .map(value=>String(value||'').trim())
    .filter(Boolean)
    .filter((value, index, list)=>list.findIndex(item=>item.toLocaleLowerCase()===value.toLocaleLowerCase())===index)
    .filter(value=>value.toLocaleLowerCase()!==primary.toLocaleLowerCase());
  const latitude = Number(options.latitude ?? result?.latitude);
  const longitude = Number(options.longitude ?? result?.longitude);
  return {
    ...result,
    primary,
    secondary: contextParts.join(', '),
    label: getLocationSearchLabel(primary, result, contextParts),
    latitude,
    longitude,
    isCoordinate: !!options.isCoordinate,
    isSaved: !!options.isSaved
  };
}
function getLocationSearchScore(query, candidate){
  const q = getLocationSearchKey(query);
  const name = getLocationSearchKey(candidate.primary);
  const context = getLocationSearchKey(candidate.secondary);
  if(q==='dc' && name==='washington' && context.includes('district of columbia')) return 1200;
  if(name===q) return 1000;
  if(name.startsWith(q)) return 850;
  if(name.includes(q)) return 700;
  if(context.includes(q)) return 500;
  const tokens = q.split(' ').filter(Boolean);
  return tokens.length && tokens.every(token=>`${name} ${context}`.includes(token)) ? 400 : 0;
}
function dedupeLocationSearchCandidates(candidates){
  const seen = new Set();
  return candidates.filter(candidate=>{
    if(!Number.isFinite(candidate.latitude) || !Number.isFinite(candidate.longitude)) return false;
    const key = `${candidate.latitude.toFixed(4)},${candidate.longitude.toFixed(4)}`;
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function getSavedLocationSearchCandidates(){
  return readSavedLocations().slice(0,8).map(loc=>makeLocationSearchCandidate({}, {
    primary:loc.name,
    secondary:'Saved location',
    latitude:loc.lat,
    longitude:loc.lon,
    isSaved:true
  }));
}
function getLocationSearchAliasCandidate(query){
  const alias = LOCATION_SEARCH_ALIASES[getLocationSearchKey(query)];
  return alias ? makeLocationSearchCandidate(alias.candidate) : null;
}
function renderLocationSearchSuggestions(candidates, statusText){
  const list = $('locationSearchList');
  const input = $('locationSearchInput');
  const status = $('locationSearchStatus');
  if(!list || !input || !status) return;
  locationSearchCandidates = dedupeLocationSearchCandidates(candidates).slice(0,8);
  locationSearchActiveIndex = locationSearchCandidates.length ? 0 : -1;
  list.innerHTML='';
  locationSearchCandidates.forEach((candidate, index)=>{
    const li=document.createElement('li');
    const button=document.createElement('button');
    button.type='button';
    button.className='location-search-option';
    button.id=`location-search-option-${index}`;
    button.setAttribute('role','option');
    button.dataset.index=String(index);
    const primary=document.createElement('span'); primary.className='location-search-option-primary'; primary.textContent=candidate.primary;
    const secondary=document.createElement('span'); secondary.className='location-search-option-secondary'; secondary.textContent=candidate.secondary || 'Location';
    button.append(primary, secondary);
    button.addEventListener('click', ()=>selectLocationSearchCandidate(candidate));
    li.appendChild(button); list.appendChild(li);
  });
  status.textContent=statusText || (locationSearchCandidates.length ? 'Select a location.' : 'No matches found.');
  input.setAttribute('aria-expanded', locationSearchCandidates.length ? 'true' : 'false');
  updateLocationSearchActiveOption();
}
function updateLocationSearchActiveOption(){
  const buttons=document.querySelectorAll('#locationSearchList .location-search-option');
  buttons.forEach((button,index)=>{
    const active=index===locationSearchActiveIndex;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const input=$('locationSearchInput');
  if(input && locationSearchActiveIndex>=0) input.setAttribute('aria-activedescendant', `location-search-option-${locationSearchActiveIndex}`);
  else if(input) input.removeAttribute('aria-activedescendant');
}
async function runLocationSearch(query, requestId=++locationSearchRequestId){
  const rawQuery=String(query||'').trim();
  if(!rawQuery){ renderLocationSearchSuggestions(getSavedLocationSearchCandidates(), 'Recent and saved locations.'); return; }
  const coords=parseCoordinateSearch(rawQuery);
  if(coords){
    renderLocationSearchSuggestions([makeLocationSearchCandidate({}, {primary:`${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`, secondary:'Use coordinates', latitude:coords.lat, longitude:coords.lon, isCoordinate:true})], 'Coordinate location.');
    return;
  }
  if(rawQuery.length<2){ renderLocationSearchSuggestions([], 'Type at least 2 characters.'); return; }
  if(locationSearchAbortController) locationSearchAbortController.abort();
  locationSearchAbortController=new AbortController();
  const aliasCandidate=getLocationSearchAliasCandidate(rawQuery);
  if(aliasCandidate) renderLocationSearchSuggestions([aliasCandidate], 'Searching for matching locations…');
  else renderLocationSearchSuggestions([], 'Searching…');
  try{
    const results=await geocodeCity(normalizeLocationSearchQuery(rawQuery), locationSearchAbortController.signal);
    if(requestId!==locationSearchRequestId) return;
    const candidates=(aliasCandidate ? [aliasCandidate] : []).concat(results.map(result=>makeLocationSearchCandidate(result)));
    candidates.sort((a,b)=>getLocationSearchScore(rawQuery,b)-getLocationSearchScore(rawQuery,a));
    renderLocationSearchSuggestions(candidates, candidates.length ? 'Select a location.' : 'No matches found.');
  }catch(error){
    if(error?.name==='AbortError' || requestId!==locationSearchRequestId) return;
    renderLocationSearchSuggestions(aliasCandidate ? [aliasCandidate] : [], aliasCandidate ? 'Select a location.' : 'Search is unavailable. Try again.');
    console.warn('[LocationSearch] Search failed:', error);
  }
}
function scheduleLocationSearch(){
  const input=$('locationSearchInput'); if(!input) return;
  if(locationSearchTimer) clearTimeout(locationSearchTimer);
  locationSearchRequestId++;
  if(locationSearchAbortController) locationSearchAbortController.abort();
  const query=input.value;
  if(!query.trim()){ runLocationSearch(''); return; }
  locationSearchTimer=setTimeout(()=>runLocationSearch(query), 250);
}
function updateLocationSearchViewport(){
  const modal=$('locationSearchModal'); if(!modal) return;
  const viewportHeight=window.visualViewport?.height || window.innerHeight;
  modal.style.setProperty('--location-search-viewport-height', `${Math.round(viewportHeight)}px`);
}
function openLocationSearchDialog(){
  const modal=$('locationSearchModal'), input=$('locationSearchInput');
  if(!modal || !input) return;
  locationSearchReturnFocus=document.activeElement;
  modal.classList.remove('hidden');
  document.body.classList.add('location-search-open');
  updateLocationSearchViewport();
  input.value='';
  const clear=$('locationSearchClearBtn'); if(clear) clear.hidden=true;
  renderLocationSearchSuggestions(getSavedLocationSearchCandidates(), 'Recent and saved locations.');
  setTimeout(()=>{ input.focus(); input.select(); }, 0);
}
function closeLocationSearchDialog(){
  const modal=$('locationSearchModal'); if(!modal) return;
  if(locationSearchTimer) clearTimeout(locationSearchTimer);
  if(locationSearchAbortController) locationSearchAbortController.abort();
  locationSearchTimer=null; locationSearchAbortController=null; locationSearchRequestId++;
  modal.classList.add('hidden');
  document.body.classList.remove('location-search-open');
  const returnFocus=locationSearchReturnFocus; locationSearchReturnFocus=null;
  if(returnFocus && typeof returnFocus.focus==='function') returnFocus.focus();
}
async function selectLocationSearchCandidate(candidate){
  if(!candidate) return;
  closeLocationSearchDialog();
  showLocationLoading('Loading forecast…');
  try{
    if(candidate.isCoordinate) await loadCoordinatesLocation(candidate.latitude, candidate.longitude, false);
    else{ await loadCityByName(candidate.label, {lat:candidate.latitude, lon:candidate.longitude}); writeRecentSearch({name:candidate.label,lat:candidate.latitude,lon:candidate.longitude}); populateQuickSelectSorted(); }
    const qs=$('quickSelect'); if(qs) qs.value='';
  }finally{
    hideLocationLoading();
  }
}
function handleLocationSearchKeydown(event){
  if(event.key==='Escape'){ event.preventDefault(); closeLocationSearchDialog(); return; }
  if(event.key==='ArrowDown' && locationSearchCandidates.length){ event.preventDefault(); locationSearchActiveIndex=(locationSearchActiveIndex+1)%locationSearchCandidates.length; updateLocationSearchActiveOption(); return; }
  if(event.key==='ArrowUp' && locationSearchCandidates.length){ event.preventDefault(); locationSearchActiveIndex=(locationSearchActiveIndex-1+locationSearchCandidates.length)%locationSearchCandidates.length; updateLocationSearchActiveOption(); return; }
  if(event.key==='Enter'){
    event.preventDefault();
    if(locationSearchCandidates[locationSearchActiveIndex]) selectLocationSearchCandidate(locationSearchCandidates[locationSearchActiveIndex]);
    else runLocationSearch($('locationSearchInput')?.value||'');
  }
}
function initLocationSearch(){
  const modal=$('locationSearchModal'), input=$('locationSearchInput');
  if(!modal || !input) return;
  $('locationSearchBtn')?.addEventListener('click', openLocationSearchDialog);
  $('locationSearchCloseBtn')?.addEventListener('click', closeLocationSearchDialog);
  $('locationSearchCancelBtn')?.addEventListener('click', closeLocationSearchDialog);
  $('locationSearchClearBtn')?.addEventListener('click', ()=>{ input.value=''; input.focus(); runLocationSearch(''); });
  input.addEventListener('input', ()=>{
    const clear=$('locationSearchClearBtn'); if(clear) clear.hidden=!input.value;
    locationSearchCandidates=[];
    locationSearchActiveIndex=-1;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
    const list=$('locationSearchList'); if(list) list.innerHTML='';
    scheduleLocationSearch();
  });
  input.addEventListener('keydown', handleLocationSearchKeydown);
  $('locationSearchForm')?.addEventListener('submit', event=>{ event.preventDefault(); handleLocationSearchKeydown({key:'Enter', preventDefault:()=>{}}); });
  modal.querySelector('.modal-backdrop')?.addEventListener('click', closeLocationSearchDialog);
  window.visualViewport?.addEventListener('resize', updateLocationSearchViewport);
  window.visualViewport?.addEventListener('scroll', updateLocationSearchViewport);
}
async function fetchForecastLive(lat, lon, pastDaysParam=0, model=WEATHER_MODEL){
  if(model === 'openweathermap'){
    if(pastDaysParam > 0) throw new Error('OpenWeatherMap does not provide past-day history in this app. Select another forecast source for historical views.');
    const apiKey = getOpenWeatherMapApiKey();
    if(!apiKey || apiKey === 'paste_openweathermap_api_key_here') throw new Error('OpenWeatherMap API key is not configured. Add OPENWEATHERMAP_API_KEY to config.js.');
    const params = new URLSearchParams({ lat: String(lat), lon: String(lon), appid: apiKey, units: 'metric', exclude: 'minutely,alerts' });
    const res = await fetch(`https://api.openweathermap.org/data/3.0/onecall?${params}`);
    if(!res.ok) throw new Error(`OpenWeatherMap fetch failed: HTTP ${res.status}`);
    const data = await res.json();
    data._fetchedAt = res.headers.get('date') || new Date().toISOString();
    return buildDataFromOpenWeatherMap(data);
  }
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
    + `&hourly=temperature_2m,apparent_temperature,precipitation,rain,showers,snowfall,wind_speed_10m,wind_direction_10m,precipitation_probability`
    + `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,sunrise,sunset`
    + `&timezone=auto&forecast_days=16&wind_speed_unit=mph&precipitation_unit=mm`
    + (pastDaysParam > 0 ? `&past_days=${pastDaysParam}` : '&past_hours=4')
    + (model && model !== 'best_match' ? `&models=${encodeURIComponent(model)}` : '');
  const res = await fetch(url); if (!res.ok) throw new Error('Forecast fetch failed'); const fetchedAt = res.headers.get('date') || new Date().toISOString();
  const data = await res.json(); data._fetchedAt = fetchedAt; return data;
}

// Fetch several models side-by-side for near-term storm cross-checking (Compare Models dialog).
async function fetchModelComparisonLive(lat, lon){
  const modelsParam = WEATHER_MODEL_COMPARISON_OPTIONS.map(m => m.value).join(',');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
    + `&hourly=temperature_2m,precipitation,precipitation_probability`
    + `&timezone=auto&forecast_days=3&past_hours=1&wind_speed_unit=mph&precipitation_unit=mm`
    + `&models=${modelsParam}`;
  const res = await fetch(url); if (!res.ok) throw new Error('Model comparison fetch failed');
  return res.json();
}

function getAirNowApiKey(){
  return String(window.PEVCAST_CONFIG?.AIRNOW_API_KEY || window.AIRNOW_API_KEY || '').trim();
}

function fetchWithTimeout(url, timeoutMs){
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal }).finally(()=>clearTimeout(timer));
}

function formatLocalHourKey(date){
  const d = date instanceof Date ? date : new Date(date);
  if(Number.isNaN(d.getTime())) return null;
  const mon=String(d.getMonth()+1).padStart(2,'0');
  const day=String(d.getDate()).padStart(2,'0');
  const hour=String(d.getHours()).padStart(2,'0');
  return `${d.getFullYear()}-${mon}-${day}T${hour}`;
}

function parseAirNowObservedTime(row){
  const dateObserved = row?.DateObserved || row?.dateObserved;
  const hourObserved = row?.HourObserved ?? row?.hourObserved;
  const localTimeZone = row?.LocalTimeZone || row?.localTimeZone || 'UTC';
  if(dateObserved && hourObserved != null){
    const d = String(dateObserved).includes('T') ? String(dateObserved).substring(0,10) : String(dateObserved);
    const h = String(hourObserved).padStart(2,'0');
    const tz = localTimeZone === 'UTC' ? 'Z' : '';
    const parsed = new Date(`${d}T${h}:00:00${tz}`);
    if(!Number.isNaN(parsed.getTime())) return parsed;
  }
  if(dateObserved){
    const parsed = new Date(dateObserved);
    if(!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

function normalizeAirNowRows(rows){
  if(!Array.isArray(rows) || !rows.length) throw new Error('AirNow returned no nearby monitoring data.');
  const numericRows = rows.map(row=>({ row, aqi:Number(row?.AQI ?? row?.aqi) })).filter(item=>Number.isFinite(item.aqi));
  if(!numericRows.length) throw new Error('AirNow response did not include numeric AQI.');
  numericRows.sort((a,b)=>b.aqi-a.aqi);
  const best = numericRows[0];
  const observedAt = parseAirNowObservedTime(best.row);
  if(!observedAt) throw new Error('AirNow response did not include a valid observation time.');
  if(Date.now() - observedAt.getTime() > AIRNOW_STALE_MS) throw new Error('AirNow observation is stale.');
  return {
    value: best.aqi,
    observedAt: observedAt.toISOString(),
    observedHourKey: formatLocalHourKey(observedAt),
    reportingArea: best.row.ReportingArea || best.row.reportingArea || '',
    parameterName: best.row.ParameterName || best.row.parameterName || ''
  };
}

async function fetchAirNowAqi(lat, lon){
  const apiKey = getAirNowApiKey();
  if(!apiKey) throw new Error('AirNow API key is not configured.');
  const params = new URLSearchParams({
    format: 'application/json',
    latitude: String(lat),
    longitude: String(lon),
    distance: '25',
    API_KEY: apiKey
  });
  const url = `https://www.airnowapi.org/aq/observation/latLong/current/?${params.toString()}`;
  const res = await fetchWithTimeout(url, AIRNOW_TIMEOUT_MS);
  if(!res.ok) throw new Error(`AirNow fetch failed: HTTP ${res.status}`);
  const text = await res.text();
  if(/^\s*</.test(text)) throw new Error('AirNow returned an XML/error response.');
  let data;
  try{ data = JSON.parse(text); }catch{ throw new Error('AirNow returned invalid JSON.'); }
  return normalizeAirNowRows(data);
}

async function fetchOpenMeteoAqi(lat, lon, pastDaysParam=0){
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}`
    + `&hourly=us_aqi&timezone=auto&forecast_days=7`
    + (pastDaysParam > 0 ? `&past_days=${Math.min(pastDaysParam, 7)}` : '&past_hours=4');
  const res = await fetch(url); if (!res.ok) throw new Error('Air quality fetch failed');
  const data = await res.json();
  return { openMeteo: data, airNow: null, fallbackReason: null };
}

async function fetchAirQualityLive(lat, lon, pastDaysParam=0){
  let airNow = null;
  let fallbackReason = null;
  try{ airNow = await fetchAirNowAqi(lat, lon); }
  catch(e){ fallbackReason = e?.message || 'AirNow unavailable.'; console.warn('AirNow AQI unavailable; falling back to Open-Meteo:', e); }
  const fallback = await fetchOpenMeteoAqi(lat, lon, pastDaysParam);
  return { openMeteo: fallback.openMeteo, airNow, fallbackReason };
}

function buildDataFromLive(apiData, airQualityData=null){
  const hourly = apiData.hourly; const daily = apiData.daily;
  const aqiByTime = {};
  const aqiSourceByTime = {};
  try{
    const aqHourly = airQualityData?.openMeteo?.hourly || airQualityData?.hourly;
    if(aqHourly?.time && aqHourly?.us_aqi){
      aqHourly.time.forEach((t, i)=>{
        const value = aqHourly.us_aqi[i] ?? null;
        aqiByTime[t] = value;
        if(value != null) aqiSourceByTime[t] = 'OpenMeteo';
      });
    }
  }catch{}
  try{
    const airNow = airQualityData?.airNow;
    if(airNow?.observedAt && airNow.value != null){
      const observedHour = airNow.observedHourKey || formatLocalHourKey(airNow.observedAt);
      const match = hourly.time.find(t=>String(t).substring(0,13)===observedHour);
      if(match){
        aqiByTime[match] = airNow.value;
        aqiSourceByTime[match] = 'AirNow';
      }
    }
  }catch{}
  const hourlyArr = hourly.time.map((t, i) => {
    const tempC = hourly.temperature_2m[i];
    const tempF = tempC != null ? tempC * 9/5 + 32 : null;
    const apparentF = (typeof hourly.apparent_temperature !== 'undefined' && hourly.apparent_temperature[i] != null)
      ? (hourly.apparent_temperature[i] * 9/5 + 32) : null;
    const precipIn = hourly.precipitation[i];
    const rainIn = hourly.rain[i];
    const snowIn = hourly.snowfall[i];
    const windMph = hourly.wind_speed_10m[i];
    const windDir = hourly.wind_direction_10m[i];
    const precipProb = hourly.precipitation_probability ? hourly.precipitation_probability[i] : null;
    const rideRainMm = hourly.ride_rain_mm ? hourly.ride_rain_mm[i] :
      (Number.isFinite(rainIn) && Number.isFinite(hourly.showers?.[i]) ? rainIn + hourly.showers[i] : null);
    const rideSnowMm = hourly.ride_snow_mm ? hourly.ride_snow_mm[i] : snowIn;
    const airQualityIndex = aqiByTime[t] ?? null;
    const DataSource = airQualityIndex != null ? (aqiSourceByTime[t] || null) : null;
    const precipType = snowIn > 0 ? 'snow' : (rainIn > 0 ? 'rain' : 'none');
    return { time: t, epochMs: hourly.epoch_ms?.[i] ?? null, temperatureF: tempF, apparentF, precipIn, rainIn, snowIn, precipType, windMph, windDir, precipProb, rideRainMm, rideSnowMm, airQualityIndex, DataSource };
  });
  const dailyArr = daily.time.map((d, i) => ({
    date: d,
    highTempF: daily.temperature_2m_max[i] * 9/5 + 32,
    lowTempF:  daily.temperature_2m_min[i] * 9/5 + 32,
    totalPrecipIn: daily.precipitation_sum[i],
    totalSnowIn:   daily.snowfall_sum[i],
    sunrise: daily.sunrise[i], sunset: daily.sunset[i]
  }));
  // Trim trailing hours where the API returned no temperature data (null coerces to 32°F without this)
  while (hourlyArr.length > 0 && hourlyArr[hourlyArr.length - 1].temperatureF == null) {
    hourlyArr.pop();
  }
  const aqiSources = [...new Set(hourlyArr.map(h=>h.DataSource).filter(Boolean))];
  return { hourly: hourlyArr, daily: dailyArr, timezone: apiData.timezone || null, ridePrecipConvention: apiData.ridePrecipConvention || 'preceding', fetchedAt: apiData._fetchedAt || null, generationtimeMs: apiData.generationtime_ms ?? null, aqiMeta:{ sources:aqiSources, airNow:airQualityData?.airNow||null, fallbackReason:airQualityData?.fallbackReason||null } };
}

// ---------- Utility: Snow Ratio ----------
function getSnowRatio(tempF){
  if (snowRatioMode && snowRatioMode !== 'Auto'){
    const fixed = parseInt(snowRatioMode, 10);
    if (!Number.isNaN(fixed) && fixed > 0) return fixed;
  }
  // Auto: temperature-based heuristic
  if (tempF >= 31) return 8;
  if (tempF >= 26) return 10;
  if (tempF >= 20) return 12;
  return 15;
}

function getAqiHazardColor(value){
  const v=Number(value);
  if(!Number.isFinite(v)) return isDark ? '#9ca3af' : '#6b7280';
  if(v<=50) return '#22c55e';
  if(v<=100) return '#eab308';
  if(v<=150) return '#f97316';
  if(v<=200) return '#ef4444';
  if(v<=300) return '#8b5cf6';
  return '#7f1d1d';
}

function getAqiTextColor(value){
  const v=Number(value);
  if(!Number.isFinite(v)) return '';
  return v<=150 ? '#111827' : '#ffffff';
}

// ---------- Plugins ----------
(function registerPlugins(){
  try{
    if (window['chartjs-plugin-annotation']) { Chart.register(window['chartjs-plugin-annotation']); }
    else if (window.ChartAnnotation) { Chart.register(window.ChartAnnotation); }
  }catch(e){ console.warn('Annotation plugin registration failed:', e); }
  try{
    if (window.ChartDataLabels) { Chart.register(window.ChartDataLabels); }
  }catch(e){ console.warn('ChartDataLabels registration failed:', e); }
})();

// Hour tick marks plugin
const hourTicksPlugin = { id: 'hourTicksPlugin', afterDatasetsDraw(c, args, opts){ if(!opts||!opts.enabled) return; const skipForBar=opts.skipForBar||[]; const {ctx, chartArea, scales:{x,yTemp}}=c; if(!x||!yTemp||!chartArea) return; ctx.save(); ctx.strokeStyle = isDark?'rgba(156,163,175,0.6)':'rgba(107,114,128,0.55)'; ctx.lineWidth=1; const bottom=chartArea.bottom, top=bottom-6; const labels=c.data.labels||[]; for(let i=0;i<labels.length;i++){ if((skipForBar[i]??0)>0.0005) continue; const cx=x.getPixelForValue(labels[i]); if(cx<chartArea.left||cx>chartArea.right) continue; ctx.beginPath(); ctx.moveTo(cx,top); ctx.lineTo(cx,bottom); ctx.stroke(); } ctx.restore(); } };
Chart.register(hourTicksPlugin);

// Past 4h hatching plugin
const pastHoursHatchingPlugin = { id: 'pastHoursHatching', afterDatasetsDraw(chart){ const {ctx, chartArea, scales:{x,yTemp}} = chart; if(!x || !yTemp || !chartArea) return; const labels = chart.data.labels || []; if(labels.length === 0) return; const currentIdx = findCurrentOrPreviousHourIndex(labels); if(currentIdx <= 0) return; const pastStartIdx = Math.max(0, currentIdx - 4); if(pastStartIdx >= currentIdx) return; const xStart = Math.max(chartArea.left, x.getPixelForValue(pastStartIdx)); const xEnd = Math.min(chartArea.right, x.getPixelForValue(currentIdx)); if(xEnd <= xStart) return; const top = chartArea.top, bottom = chartArea.bottom; ctx.save(); ctx.beginPath(); ctx.rect(xStart, top, xEnd - xStart, bottom - top); ctx.clip(); ctx.globalAlpha = 0.12; ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.6)'; ctx.lineWidth = 2; const spacing = 8; const hatchWidth = xEnd - xStart; for(let offset = -hatchWidth - spacing; offset <= hatchWidth + spacing; offset += spacing){ ctx.beginPath(); ctx.moveTo(xStart + offset, top); ctx.lineTo(xEnd + offset, bottom); ctx.stroke(); } ctx.restore(); } };
Chart.register(pastHoursHatchingPlugin);

// Day labels plugin (top X axis)
function shouldShowDateInDayLabel(dateStr){
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const labelDate = new Date(dateStr + 'T00:00:00');
  const labelStart = new Date(labelDate.getFullYear(), labelDate.getMonth(), labelDate.getDate()).getTime();
  const dayOffset = Math.round((labelStart - todayStart) / 86400000);
  return dayOffset < 0 || dayOffset > 5;
}
const dayLabelsPlugin = {
  id:'dayLabels',
  afterDatasetsDraw(chart){
    const {ctx, chartArea, scales:{x}} = chart;
    if(!x || !chartArea) return;
    const labels = chart.data.labels || [];
    if(!labels.length) return;
    const dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const dayBoundaries = {};
    for(let i=0;i<labels.length;i++){
      const date = labels[i].substring(0,10);
      if(!(date in dayBoundaries)) dayBoundaries[date] = {firstIdx:i};
      dayBoundaries[date].lastIdx = i;
    }
    ctx.save();
    ctx.font = 'bold 11px system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = isDark ? '#d1d5db' : '#374151';
    const markers = Object.entries(dayBoundaries).map(([dateStr, {firstIdx, lastIdx}])=>{
      const date = new Date(dateStr + 'T00:00:00');
      const dayName = dayNames[date.getDay()];
      const label = shouldShowDateInDayLabel(dateStr) ? `${dayName} ${date.getMonth()+1}/${date.getDate()}` : dayName;
      const center = (x.getPixelForValue(firstIdx - 0.5) + x.getPixelForValue(lastIdx + 0.5)) / 2;
      const width = ctx.measureText(label).width;
      const position = Math.max(chartArea.left + width/2, Math.min(chartArea.right - width/2, center));
      return {label, center, position, width};
    }).filter(marker=>marker.center >= chartArea.left && marker.center <= chartArea.right);
    const last = markers[markers.length-1];
    let right = -Infinity;
    markers.forEach((marker, index)=>{
      const left = marker.position - marker.width/2;
      const end = marker.position + marker.width/2;
      if(left < right + 4 || (index < markers.length-1 && end + 4 > last.position - last.width/2)) return;
      ctx.fillText(marker.label, marker.position, chartArea.top - 4);
      right = end;
    });
    ctx.restore();
  }
};
Chart.register(dayLabelsPlugin);

// Wind display plugins - 4 different visualization modes
// Wind background overlay - colors chart background by wind speed when no precip bars
const windBackgroundPlugin = { id: 'windBackground', afterDatasetsDraw(chart){ if(WIND_DISPLAY_MODE !== 'overlay') return; const {ctx, chartArea, scales:{x, yTemp}} = chart; if(!x || !yTemp || !chartArea) return; const labels = chart.data.labels || []; const wind = chart.data.windData || []; if(!wind.length) return; const accumData = chart.data.datasets.find(ds => ds.label === 'Accumulation')?.data || []; ctx.save(); for(let i = 0; i < labels.length; i++){ const w = wind[i]; if(w == null || w === 0) continue; const accum = accumData[i]; if(accum && accum > 0.001) continue; const px = x.getPixelForValue(i - 0.5); const pw = x.getPixelForValue(i + 0.5) - px; if(px + pw < chartArea.left || px > chartArea.right) continue; let color = 'rgba(0,0,0,0)'; if(w >= 20) color = isDark ? 'rgba(239,68,68,0.15)' : 'rgba(239,68,68,0.08)'; else if(w >= 12) color = isDark ? 'rgba(249,115,22,0.12)' : 'rgba(249,115,22,0.06)'; ctx.fillStyle = color; ctx.fillRect(px, chartArea.top, pw, chartArea.bottom - chartArea.top); } ctx.restore(); } };

// Wind Barbs plugin
const windBarbsPlugin = { id: 'windBarbs', afterDatasetsDraw(chart){ if(WIND_DISPLAY_MODE !== 'barbs') return; const {ctx, chartArea, scales:{x, yTemp}} = chart; if(!x || !yTemp || !chartArea) return; const labels = chart.data.labels || []; const wind = chart.data.windData || []; if(!wind.length) return; const baseY = chartArea.top + (chartArea.bottom - chartArea.top) * 0.10; ctx.save(); ctx.font = 'bold 9px Arial'; for(let i = 0; i < labels.length; i++){ const w = wind[i]; if(w == null) continue; const windMph = Array.isArray(w) ? w[0] : w; const dirDeg = chart.data.windDir?.[i] ?? 0; const px = x.getPixelForValue(i); if(px < chartArea.left || px > chartArea.right) continue; const barbLen = Math.min(windMph / 2.5, 8); ctx.save(); ctx.translate(px, baseY); ctx.rotate((dirDeg + 180) * Math.PI / 180); let strokeColor = '#22d3ee'; if(windMph >= 20) strokeColor = '#ef4444'; else if(windMph >= 12) strokeColor = '#f59e0b'; else if(windMph >= 7) strokeColor = '#eab308'; ctx.strokeStyle = strokeColor; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -barbLen); ctx.lineTo(0, barbLen); if(windMph >= 10){ ctx.moveTo(0, -barbLen); ctx.lineTo(2, -barbLen + 2); } if(windMph >= 20){ ctx.moveTo(0, -barbLen + 3); ctx.lineTo(2, -barbLen + 5); } ctx.stroke(); ctx.restore(); ctx.fillStyle = strokeColor; ctx.fillText(displayWind(windMph).toFixed(0), px, baseY + 12); } ctx.restore(); } };

// Wind Arrows plugin
const windArrowsPlugin = { id: 'windArrows', afterDatasetsDraw(chart){ if(WIND_DISPLAY_MODE !== 'arrows') return; const {ctx, chartArea, scales:{x, yTemp}} = chart; if(!x || !yTemp || !chartArea) return; const labels = chart.data.labels || []; const wind = chart.data.windData || []; if(!wind.length) return; const directions = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']; const baseY = chartArea.top + (chartArea.bottom - chartArea.top) * 0.10; ctx.save(); ctx.font = 'bold 14px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; for(let i = 0; i < labels.length; i++){ const w = wind[i]; if(w == null) continue; const px = x.getPixelForValue(i); if(px < chartArea.left || px > chartArea.right) continue; const windMph = Array.isArray(w) ? w[0] : w; const dirDeg = (chart.data.windDir?.[i] ?? 0) / 45; const dirIdx = Math.round(dirDeg) % 8; const arrow = directions[dirIdx]; let arrowColor = '#22d3ee'; if(windMph >= 20) arrowColor = '#ef4444'; else if(windMph >= 12) arrowColor = '#f59e0b'; else if(windMph >= 7) arrowColor = '#eab308'; ctx.fillStyle = arrowColor; ctx.globalAlpha = 1.0; ctx.fillText(arrow, px, baseY); ctx.font = 'bold 9px Arial'; ctx.fillText(displayWind(windMph).toFixed(0), px, baseY + 12); } ctx.restore(); } };

// Wind Speed Color Overlay
const windOverlayData = { mode: 'overlay', mphThresholds: [{threshold: 12, color: 'rgba(234, 179, 8, 0.08)'}, {threshold: 20, color: 'rgba(249, 115, 22, 0.12)'}, {threshold: 999, color: 'rgba(239, 68, 68, 0.15)'}] };

// Wind Speed Line Labels Plugin
const windSpeedLabelsPlugin = { id: 'windSpeedLabels', afterDatasetsDraw(chart){ if(WIND_DISPLAY_MODE !== 'line') return; const {ctx, chartArea, scales:{x, yAccum}} = chart; if(!x || !yAccum || !chartArea) return; const labels = chart.data.labels || []; const wind = chart.data.windData || []; if(!wind.length) return; const labelDates = labels.map(t=>t.substring(0,10)); const labelDatesList = labelDates; const indicesByDay={}; for(let i=0;i<labels.length;i++){ const d=labelDatesList[i]; (indicesByDay[d] ||= []).push(i); } const firstMinMaxWindByDay={}; for(const [d,idxs] of Object.entries(indicesByDay)){ if(!idxs||!idxs.length) continue; let minV=Infinity, maxV=-Infinity; for(const i of idxs){ const v=wind[i]; if(v!=null && (minV===Infinity || v<minV)) minV=v; if(v!=null && (maxV===-Infinity || v>maxV)) maxV=v; } if(minV===Infinity) continue; let minIdx=null, maxIdx=null; for(const i of idxs){ const v=wind[i]; if(minIdx===null && v===minV) minIdx=i; if(maxIdx===null && v===maxV) maxIdx=i; if(minIdx!==null && maxIdx!==null) break; } firstMinMaxWindByDay[d]={minIdx,maxIdx}; } const windShown=[]; for(let i=0;i<labels.length;i++){ const d=labelDatesList[i]; const fm=firstMinMaxWindByDay[d]; if(!fm) continue; if(i!==fm.minIdx && i!==fm.maxIdx) continue; if(wind[i]==null) continue; windShown.push({i, px:x.getPixelForValue(i)}); } windShown.sort((a,b)=>a.px-b.px); const suppressedWind=new Set(); for(let k=0;k+1<windShown.length;k++){ if(windShown[k+1].px-windShown[k].px<32) suppressedWind.add(windShown[k].i); } ctx.save(); ctx.font = 'bold 9px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = isDark ? '#e5e7eb' : '#111827'; for(let i = 0; i < labels.length; i++){ const d = labelDatesList[i]; const fm = firstMinMaxWindByDay[d]; if(!fm) continue; const isMin = i===fm.minIdx; const isMax = i===fm.maxIdx; if(!isMin && !isMax) continue; const w = wind[i]; if(w == null) continue; if(suppressedWind.has(i)) continue; const px = x.getPixelForValue(i); if(px < chartArea.left || px > chartArea.right) continue; const py = yAccum.getPixelForValue((w / MAX_WIND_DISPLAY * (yAccum.max - yAccum.min)) + yAccum.min); const offsetY = isMin ? 12 : -12; ctx.fillText(`${displayWind(w).toFixed(1)} ${windUnit()}`, px, py + offsetY); } ctx.restore(); } };

Chart.register(windBarbsPlugin, windArrowsPlugin, windBackgroundPlugin, windSpeedLabelsPlugin);

// Temperature color bar plugin (uses global width and extra reserve)
const TempColorBarPlugin = {
  id:'tempColorBar',
  anchors:[{t:-4,c:'#000000'},{t:5,c:'#3a3a3a'},{t:14,c:'#2b2f83'},{t:23,c:'#0033cc'},{t:32,c:'#005eff'},{t:41,c:'#3f7fff'},{t:50,c:'#8cc6ff'},{t:59,c:'#4fd9e6'},{t:68,c:'#2e8b57'},{t:77,c:'#9acd32'},{t:86,c:'#ffd400'},{t:95,c:'#ff7f00'},{t:104,c:'#ff2b2b'}],
  lerp(aHex,bHex,t){ const a=parseInt(aHex.slice(1),16), b=parseInt(bHex.slice(1),16); const ar=(a>>16)&255, ag=(a>>8)&255, ab=a&255; const br=(b>>16)&255, bg=(b>>8)&255, bb=b&255; const r=Math.round(ar+(br-ar)*t), g=Math.round(ag+(bg-ag)*t), bl=Math.round(ab+(bb-ab)*t); const h=v=>v.toString(16).padStart(2,'0'); return `#${h(r)}${h(g)}${h(bl)}`; },
  colorAtTemp(t){ const A=this.anchors; if(t<=A[0].t) return A[0].c; if(t>=A[A.length-1].t) return A[A.length-1].c; for(let i=0;i<A.length-1;i++){ const a=A[i], b=A[i+1]; if(t>=a.t && t<=b.t){ const p=(t-a.t)/((b.t-a.t)||1); return this.lerp(a.c,b.c,p);} } return A[0].c; },
  afterFit(chart, scale){ if(GRADIENT_MODE!=='plugin') return; if(scale.id==='yTemp'){ scale.width += (getGradientWidth() + 8 + GRADIENT_EXTRA_LEFT); } },
  beforeDraw(chart,args){ const y=chart.scales.yTemp, area=chart.chartArea; if(!y||!area) return; const ctx=chart.ctx; const top=area.top, bottom=area.bottom; const lo=y.min, hi=y.max; const range=(hi-lo)||1; const anchors=[{t:lo,c:this.colorAtTemp(lo)},...this.anchors.filter(a=>a.t>lo&&a.t<hi),{t:hi,c:this.colorAtTemp(hi)}].sort((a,b)=>a.t-b.t); const grad=ctx.createLinearGradient(0,top,0,bottom); anchors.forEach(a=>{ const p=1-((a.t-lo)/range); grad.addColorStop(Math.min(1,Math.max(0,p)), a.c); });
    if(GRADIENT_MODE==='plugin'){ const w=getGradientWidth(); const gap=8; const xRight=y.left-gap; const xLeft=xRight-w; ctx.save(); ctx.fillStyle=grad; ctx.fillRect(xLeft, top, w, bottom-top); ctx.restore(); }
    else if(GRADIENT_MODE==='axis-overlay'){ const w=(y.width||GRADIENT_WIDTH) * (isMobileScreen() ? 0.5 : 1); const xLeft=y.left-w; ctx.save(); ctx.globalAlpha = 0.95; ctx.fillStyle=grad; ctx.fillRect(xLeft, top, w, bottom-top); ctx.restore(); }
    else if(GRADIENT_MODE==='custom-scale'){ /* handled in afterDraw */ }
    else if(GRADIENT_MODE==='separate-canvas'){ /* drawn by SeparateColorBar */ }
    else { /* 'dom' or 'off' */ }
  },
  afterDraw(chart,args){ if(GRADIENT_MODE!=='custom-scale') return; try{ StickyYAxisOverlay.render(chart); }catch{} }
};
Chart.register(TempColorBarPlugin);

// DOM color bar (absolute overlay)
const DomColorBar = {
  id: 'DomColorBar', el: null,
  ensure(){ if(this.el && document.body.contains(this.el)) return this.el; const host=document.querySelector('.chart-container'); if(!host) return null; let cv=document.getElementById('tempColorBarCanvas'); if(!cv){ cv=document.createElement('canvas'); cv.id='tempColorBarCanvas'; cv.style.position='absolute'; cv.style.pointerEvents='none'; cv.style.zIndex='2'; host.appendChild(cv); } this.el=cv; return cv; },
  render(chart){ if(GRADIENT_MODE!=='dom') return this.hide(); const y=chart.scales.yTemp, area=chart.chartArea; const cv=this.ensure(); if(!cv||!y||!area) return; const top=area.top; const bottom=area.bottom; const h=bottom-top; const w=getGradientWidth(); const gap=8; const xRight=y.left-gap; const xLeft=xRight-w; const dpr=window.devicePixelRatio||1; cv.style.left=`${xLeft}px`; cv.style.top=`${top}px`; cv.style.width=`${w}px`; cv.style.height=`${h}px`; cv.width=Math.max(1,Math.floor(w*dpr)); cv.height=Math.max(1,Math.floor(h*dpr)); const ctx=cv.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); const lo=y.min, hi=y.max; const range=(hi-lo)||1; const stops=[{t:lo,c:TempColorBarPlugin.colorAtTemp(lo)}, ...TempColorBarPlugin.anchors.filter(a=>a.t>lo&&a.t<hi), {t:hi,c:TempColorBarPlugin.colorAtTemp(hi)}].sort((a,b)=>a.t-b.t); const grad=ctx.createLinearGradient(0,0,0,h); stops.forEach(s=>{ const p=1-((s.t-lo)/range); grad.addColorStop(Math.min(1,Math.max(0,p)), s.c); }); ctx.fillStyle=grad; ctx.fillRect(0,0,w,h); cv.style.display='block'; },
  hide(){ if(this.el){ this.el.style.display='none'; } }
};

// Separate canvas color bar — independent fixed canvas on the page to guarantee space
const SeparateColorBar = {
  id:'SeparateColorBar', el:null,
  ensure(){ if(this.el && document.body.contains(this.el)) return this.el; let cv=document.getElementById('tempColorBarSeparate'); if(!cv){ cv=document.createElement('canvas'); cv.id='tempColorBarSeparate'; cv.style.position='fixed'; cv.style.pointerEvents='none'; cv.style.zIndex='2'; document.body.appendChild(cv); } this.el=cv; return cv; },
  render(chart){ if(GRADIENT_MODE!=='separate-canvas') return this.hide(); const y=chart.scales.yTemp, area=chart.chartArea; const cv=this.ensure(); if(!cv||!y||!area) return; const rect=chart.canvas.getBoundingClientRect(); const top=area.top+rect.top; const bottom=area.bottom+rect.top; const h=bottom-top; const w=getGradientWidth(); const gap=8; const xRight=(rect.left + y.left) - gap; const xLeft=xRight - w; const dpr=window.devicePixelRatio||1; cv.style.left=`${Math.round(xLeft)}px`; cv.style.top=`${Math.round(top)}px`; cv.style.width=`${w}px`; cv.style.height=`${h}px`; cv.width=Math.max(1,Math.floor(w*dpr)); cv.height=Math.max(1,Math.floor(h*dpr)); const ctx=cv.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); const lo=y.min, hi=y.max; const range=(hi-lo)||1; const stops=[{t:lo,c:TempColorBarPlugin.colorAtTemp(lo)}, ...TempColorBarPlugin.anchors.filter(a=>a.t>lo&&a.t<hi), {t:hi,c:TempColorBarPlugin.colorAtTemp(hi)}].sort((a,b)=>a.t-b.t); const grad=ctx.createLinearGradient(0,0,0,h); stops.forEach(s=>{ const p=1-((s.t-lo)/range); grad.addColorStop(Math.min(1,Math.max(0,p)), s.c); }); ctx.fillStyle=grad; ctx.fillRect(0,0,w,h); cv.style.display='block'; },
  hide(){ if(this.el){ this.el.style.display='none'; } }
};

const StickyYAxisOverlay = {
  leftHost:null, rightHost:null, leftCanvas:null, rightCanvas:null,
  ensure(){
    const host=document.querySelector('.chart-container');
    if(!host) return false;
    if(!this.leftHost || !host.contains(this.leftHost)){
      this.leftHost=document.getElementById('stickyYAxisLeft') || document.createElement('div');
      this.leftHost.id='stickyYAxisLeft';
      this.leftHost.className='sticky-y-axis sticky-y-axis-left';
      this.leftHost.setAttribute('aria-hidden','true');
      this.leftCanvas=document.getElementById('stickyYAxisLeftCanvas') || document.createElement('canvas');
      this.leftCanvas.id='stickyYAxisLeftCanvas';
      if(!this.leftCanvas.parentElement) this.leftHost.appendChild(this.leftCanvas);
      if(!this.leftHost.parentElement) host.appendChild(this.leftHost);
    }
    if(!this.rightHost || !host.contains(this.rightHost)){
      this.rightHost=document.getElementById('stickyYAxisRight') || document.createElement('div');
      this.rightHost.id='stickyYAxisRight';
      this.rightHost.className='sticky-y-axis sticky-y-axis-right';
      this.rightHost.setAttribute('aria-hidden','true');
      this.rightCanvas=document.getElementById('stickyYAxisRightCanvas') || document.createElement('canvas');
      this.rightCanvas.id='stickyYAxisRightCanvas';
      if(!this.rightCanvas.parentElement) this.rightHost.appendChild(this.rightCanvas);
      if(!this.rightHost.parentElement) host.appendChild(this.rightHost);
    }
    return true;
  },
  sizeCanvas(canvas, host, dpr){
    const rect=host.getBoundingClientRect();
    canvas.style.width=`${rect.width}px`;
    canvas.style.height=`${rect.height}px`;
    canvas.width=Math.max(1, Math.round(rect.width*dpr));
    canvas.height=Math.max(1, Math.round(rect.height*dpr));
    const ctx=canvas.getContext('2d');
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,rect.width,rect.height);
    return {ctx,width:rect.width,height:rect.height};
  },
  render(chartInstance){
    if(!chartInstance?.chartArea || !this.ensure()) return;
    const yTemp=chartInstance.scales?.yTemp;
    const yAccum=chartInstance.scales?.yAccum;
    if(!yTemp || !yAccum) return;
    const container=document.querySelector('.chart-container');
    const canvasRect=chartInstance.canvas.getBoundingClientRect();
    const containerRect=container.getBoundingClientRect();
    const top=canvasRect.top-containerRect.top+chartInstance.chartArea.top;
    const bottom=canvasRect.top-containerRect.top+chartInstance.chartArea.bottom;
    const h=Math.max(1,bottom-top);
    const dpr=window.devicePixelRatio||1;
    const left=this.sizeCanvas(this.leftCanvas, this.leftHost, dpr);
    const right=this.sizeCanvas(this.rightCanvas, this.rightHost, dpr);
    this.drawTemperatureAxis(left.ctx, left.width, top, h, yTemp);
    this.drawAccumulationAxis(right.ctx, right.width, top, h, yAccum);
  },
  drawTemperatureAxis(ctx, width, top, h, scale){
    const gradientWidth=getGradientWidth();
    const gap=8;
    const xGrad=Math.max(0, width-gradientWidth);
    const xLabel=xGrad+gradientWidth-4;
    const lo=scale.min, hi=scale.max;
    const range=(hi-lo)||1;
    const stops=[{t:lo,c:TempColorBarPlugin.colorAtTemp(lo)}, ...TempColorBarPlugin.anchors.filter(a=>a.t>lo&&a.t<hi), {t:hi,c:TempColorBarPlugin.colorAtTemp(hi)}].sort((a,b)=>a.t-b.t);
    const grad=ctx.createLinearGradient(0,top,0,top+h);
    stops.forEach(s=>{ const p=1-((s.t-lo)/range); grad.addColorStop(Math.min(1,Math.max(0,p)), s.c); });
    ctx.save();
    ctx.fillStyle=grad;
    ctx.fillRect(xGrad, top, gradientWidth, h);
    ctx.font='12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textAlign='right';
    ctx.textBaseline='middle';
    ctx.lineWidth=3;
    ctx.strokeStyle='rgba(17,24,39,0.72)';
    ctx.fillStyle='#ffffff';
    for(const tick of (scale.ticks||[])){
      const py=scale.getPixelForValue(tick.value);
      if(py>=scale.top && py<=scale.bottom){
        const label=`${Math.round(displayTemp(tick.value))}°`;
        const y=top+(py-scale.top);
        ctx.strokeText(label, xLabel, y);
        ctx.fillText(label, xLabel, y);
      }
    }
    ctx.restore();
  },
  drawAccumulationAxis(ctx, width, top, h, scale){
    ctx.save();
    ctx.font='12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textAlign='right';
    ctx.textBaseline='middle';
    ctx.fillStyle=isDark?'#93c5fd':'#1d4ed8';
    for(const tick of (scale.ticks||[])){
      const value=Number(tick.value);
      if(!Number.isInteger(value)) continue;
      const py=scale.getPixelForValue(value);
      if(py>=scale.top && py<=scale.bottom) ctx.fillText(`${value} mm`, width-2, top+(py-scale.top));
    }
    ctx.restore();
  },
  hide(){
    if(this.leftHost) this.leftHost.style.display='none';
    if(this.rightHost) this.rightHost.style.display='none';
  }
};

// ---------- UI helpers ----------
function pad2(n){ return String(n).padStart(2,'0'); }
function formatClock(iso){ const d=new Date(iso); if(Number.isNaN(d.getTime())) return 'n/a'; let h=d.getHours(); const m=d.getMinutes(); const ap=h>=12?'PM':'AM'; h=h%12; if(h===0) h=12; return `${h}:${pad2(m)} ${ap}`; }
function formatTooltipTime(iso){ const d=new Date(iso); const dow=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]; const mon=d.getMonth()+1; const day=d.getDate(); let h=d.getHours(); const m=d.getMinutes(); const ap=h>=12?'PM':'AM'; h=h%12; if(h===0) h=12; return `${dow} ${mon}/${day} ${h}:${pad2(m)} ${ap}`; }
function formatPointFooter(iso){ const d=new Date(iso); const dow=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]; const mon=d.getMonth()+1; const day=d.getDate(); let h=d.getHours(); const ap=h>=12?'PM':'AM'; h=h%12; if(h===0) h=12; return `${dow} ${mon}/${day} ${h} ${ap}`; }
function formatXAxisHour(iso){ const d=new Date(iso); const h24=d.getHours(); if(h24===0) return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]; if(h24===12) return 'Noon'; let h=h24; const ap=h>=12?'PM':'AM'; h=h%12; if(h===0) h=12; return `${h} ${ap}`; }
function formatRangeDebugTime(iso){ const d=new Date(iso); const mon=d.getMonth()+1; const day=d.getDate(); let h=d.getHours(); const ap=h>=12?'PM':'AM'; h=h%12; if(h===0) h=12; return `${mon}/${day} ${h}${ap}`; }
function getVisibleHoursBaseStops(){ const rangeState = RANGE_STATES[rangeIndex]; if(rangeState===24) return [12]; if(rangeState===72) return [12,24,36,60]; if(rangeState===168) return [24,36,60,84,108]; return [24,60,84,108,204]; }
function getVisibleHoursStops(totalHours){ const maxHours = Math.max(1, Math.round(totalHours || 0)); const baseStops = getVisibleHoursBaseStops().filter(h=>h<=maxHours); const stops = baseStops.length ? baseStops : [Math.min(MIN_VISIBLE_HOURS, maxHours)]; if(stops[stops.length-1]!==maxHours) stops.push(maxHours); return [...new Set(stops)].sort((a,b)=>a-b); }
function getVisibleHoursBounds(totalHours){ const maxHours = Math.max(1, Math.round(totalHours || 0)); const stops = getVisibleHoursStops(maxHours); const minHours = Math.min(stops[0] || MIN_VISIBLE_HOURS, maxHours); return { minHours, maxHours }; }
function clampVisibleHours(targetHours, totalHours){ const { minHours, maxHours } = getVisibleHoursBounds(totalHours); const parsed = Number.isFinite(targetHours) ? targetHours : maxHours; return Math.max(minHours, Math.min(maxHours, Math.round(parsed))); }
function snapVisibleHours(targetHours, totalHours){ const clamped = clampVisibleHours(targetHours, totalHours); const stops = getVisibleHoursStops(totalHours); let best = stops[0], bestDist = Infinity; for(const stop of stops){ const d = Math.abs(clamped - stop); if(d < bestDist){ best = stop; bestDist = d; } } return best; }
function getVisibleHoursStopIndex(hours, totalHours){ const target = snapVisibleHours(hours, totalHours); const stops = getVisibleHoursStops(totalHours); return Math.max(0, stops.findIndex(stop=>stop===target)); }
function getVisibleHoursFromStopIndex(index, totalHours){ const stops = getVisibleHoursStops(totalHours); const i = Math.max(0, Math.min(stops.length-1, Math.round(Number.isFinite(index) ? index : stops.length-1))); return stops[i] ?? Math.max(1, Math.round(totalHours || 0)); }
function setVisibleHoursSliderValue(slider, hours, totalHours){ if(slider) slider.value=String(getVisibleHoursStopIndex(hours, totalHours)); }
function formatVisibleHoursLabel(hours, maxHours){ if(hours>=maxHours) return 'All'; if(hours>60) return `${Math.floor(hours/24)}d`; return `${hours}h`; }
function updateVisibleHoursDisplay(valueSpan, hours, maxHours){ if(valueSpan) valueSpan.textContent = formatVisibleHoursLabel(hours, maxHours); }
function renderVisibleHoursTicks(totalHours){ const ticks=$("mainScrollScaleTicks"); if(!ticks) return; const maxHours=Math.max(1, Math.round(totalHours || 0)); const stops=getVisibleHoursStops(totalHours); const denom=Math.max(1, stops.length-1); ticks.textContent=''; stops.forEach((stop, index)=>{ const tick=document.createElement('span'); tick.textContent=formatVisibleHoursLabel(stop, maxHours); tick.style.left=`${(index/denom)*100}%`; ticks.appendChild(tick); }); }
function getVisibleHoursForScale(scale, scrollerWidth, pxPerHour){ if(!scale || !scrollerWidth || !pxPerHour) return 0; return scrollerWidth / (pxPerHour * scale); }
function getScaleForVisibleHours(visibleHours, scrollerWidth, pxPerHour){ if(!visibleHours || !scrollerWidth || !pxPerHour) return 1; return scrollerWidth / (pxPerHour * visibleHours); }
function getXAxisMaxTicks(labelCount){ const canvas=$("weatherChart"); const scroller=$("chartScroll"); const container=document.querySelector('.chart-container'); const viewportWidth=scroller?.clientWidth || container?.clientWidth || window.innerWidth; const scrollWidth=parseFloat(canvas?.style?.width) || Number(canvas?.getAttribute?.('width')) || canvas?.getBoundingClientRect?.().width || viewportWidth; const width=(LAYOUT_MODE==='scroll') ? scrollWidth : viewportWidth; return Math.max(6, Math.min(labelCount, Math.floor(width/48))); }
function getChartHeightForMode(availableHeight){
  const avail=Math.max(240, Number(availableHeight)||240);
  const mobile=isMobileScreen();
  if(CHART_HEIGHT_MODE==='Short') return Math.min(avail, mobile ? 240 : 300);
  if(CHART_HEIGHT_MODE==='Medium') return Math.min(avail, mobile ? 300 : 420);
  return Math.max(avail, mobile ? 380 : 560);
}
function getAvailableChartHeight(){
  const header=document.querySelector('.app-header');
  const footer=document.querySelector('.app-footer');
  const sumBoxes=document.querySelectorAll('.summary-box');
  const testBanner=$("testModeBanner");
  let used=(header?.offsetHeight||0)+(footer?.offsetHeight||0)+(testBanner?.offsetHeight||0)+32;
  sumBoxes.forEach(el=> used+=(el?.offsetHeight||0)+8);
  return Math.max(240, window.innerHeight-used);
}
function applyChartContainerHeight(){
  const container=document.querySelector('.chart-container');
  if(!container) return;
  container.style.height=getChartHeightForMode(getAvailableChartHeight())+'px';
}
function labelTimeMs(label){ const ms=new Date(label).getTime(); return Number.isNaN(ms) ? null : ms; }
function findCurrentOrPreviousHourIndex(labels, now=Date.now()){ if(!labels||!labels.length) return 0; let previousIdx=-1; for(let i=0;i<labels.length;i++){ const ms=labelTimeMs(labels[i]); if(ms==null) continue; if(ms<=now) previousIdx=i; else break; } if(previousIdx>=0) return previousIdx; return 0; }
function getCurrentTimePosition(labels, now=Date.now()){ if(!labels||!labels.length) return null; const times=labels.map(labelTimeMs); for(let i=0;i<times.length;i++){ const ms=times[i]; if(ms==null) continue; if(now===ms) return i; if(now<ms){ if(i===0) return null; const prev=times[i-1]; if(prev==null || ms<=prev) return i-1; return (i-1)+((now-prev)/(ms-prev)); } } return null; }
function findNowIndex(labels){ return findCurrentOrPreviousHourIndex(labels); }

function updateSunTimesForNow(daily, fullLabels, nowIdxFull, fetchedAt){ try{ const el=$("sunTimes"); if(!el||!daily||!daily.length||!fullLabels||nowIdxFull==null) return; const dayKey=fullLabels[nowIdxFull].substring(0,10); const rec=daily.find(d=>d.date===dayKey) || daily[0]; const fetchedText = fetchedAt ? formatClock(fetchedAt) : "n/a"; el.textContent=`Forecast Retrieved: ${fetchedText} | Sunrise: ${formatClock(rec?.sunrise)} | Sunset: ${formatClock(rec?.sunset)}`; }catch(e){ console.warn("updateSunTimesForNow failed", e); } }

function calcDayAccum(hourly, idx){ const d=hourly[idx].time.substring(0,10); let sumLiquid=0, sumEstSnow=0; for(let i=0;i<=idx;i++){ if(hourly[i].time.substring(0,10)!==d) continue; const h=hourly[i]; sumLiquid += h.precipIn||0; const likely=(h.precipType==='snow')||(h.temperatureF<=32); if(likely){ const ratio=getSnowRatio(h.temperatureF); sumEstSnow += (h.precipIn||0)*ratio; } } return {liquid:sumLiquid, estSnow:sumEstSnow}; }

function isTouchTooltipMode(){ return window.matchMedia?.('(hover: none), (pointer: coarse)')?.matches || false; }
function scheduleMobileTooltipHide(chartInstance){
  if(!isTouchTooltipMode() || !chartInstance?.tooltip) return;
  clearTimeout(mobileTooltipTimer);
  mobileTooltipTimer = setTimeout(()=>{
    try{
      chartInstance.tooltip.setActiveElements([], {x: 0, y: 0});
      chartInstance.update('none');
    }catch(e){ console.warn('Unable to hide mobile tooltip', e); }
  }, MOBILE_TOOLTIP_HIDE_DELAY_MS);
}

function applyLayout(labels){ const container=document.querySelector('.chart-container'); const scroller=$("chartScroll"); const canvas=$("weatherChart"); applyChartContainerHeight(); const leftAxisWidth=getGradientWidth(); const rightAxisWidth=34; container.style.setProperty('--sticky-left-axis-width', `${leftAxisWidth}px`); container.style.setProperty('--sticky-right-axis-width', `${rightAxisWidth}px`); canvas.style.height='100%'; const hours=labels.length, pxPerHour=56; const fitScale=parseFloat(Math.min(1.0, Math.max(0.0, scroller.clientWidth/(Math.max(hours,1)*pxPerHour))).toFixed(4)); const slider=$("mainScrollScale"); const valueSpan=$("mainScrollScaleValue"); const { maxHours } = getVisibleHoursBounds(hours); const visibleHourStops = getVisibleHoursStops(hours); const fitVisibleHours = snapVisibleHours(getVisibleHoursForScale(fitScale, scroller.clientWidth, pxPerHour), hours); if(slider){ slider.min='0'; slider.max=String(Math.max(0, visibleHourStops.length-1)); slider.step='1'; slider.dataset.visibleHoursTotal=String(hours); renderVisibleHoursTicks(hours); }
  if(LAYOUT_MODE==='fit'){
    LAYOUT_SCROLL_SCALE=fitScale;
    SELECTED_VISIBLE_HOURS=maxHours;
    setVisibleHoursSliderValue(slider, fitVisibleHours, hours);
    updateVisibleHoursDisplay(valueSpan, fitVisibleHours, maxHours);
    scroller.style.overflowX='hidden'; canvas.style.width=''; canvas.removeAttribute('width');
  } else {
    const currentVisibleHours = SELECTED_VISIBLE_HOURS == null
      ? snapVisibleHours(getVisibleHoursForScale(LAYOUT_SCROLL_SCALE, scroller.clientWidth, pxPerHour), hours)
      : snapVisibleHours(SELECTED_VISIBLE_HOURS, hours);
    const atFit = currentVisibleHours >= maxHours;
    if(atFit){
      LAYOUT_SCROLL_SCALE=fitScale;
      SELECTED_VISIBLE_HOURS=maxHours;
      setVisibleHoursSliderValue(slider, fitVisibleHours, hours);
      updateVisibleHoursDisplay(valueSpan, fitVisibleHours, maxHours);
      scroller.style.overflowX='hidden'; canvas.style.width=''; canvas.removeAttribute('width');
    } else {
      const clampedVisibleHours = snapVisibleHours(currentVisibleHours, hours);
      SELECTED_VISIBLE_HOURS=clampedVisibleHours;
      const targetScale = Math.max(fitScale, getScaleForVisibleHours(clampedVisibleHours, scroller.clientWidth, pxPerHour));
      LAYOUT_SCROLL_SCALE=targetScale;
      const w=Math.max(scroller.clientWidth, hours*pxPerHour*LAYOUT_SCROLL_SCALE);
      scroller.style.overflowX=(w<=scroller.clientWidth+1)?'hidden':'auto'; canvas.style.width=w+'px'; canvas.setAttribute('width', w);
      setVisibleHoursSliderValue(slider, clampedVisibleHours, hours);
      updateVisibleHoursDisplay(valueSpan, clampedVisibleHours, maxHours);
  }
  } }

function resizeChartForCurrentLayout(){
  if(!chart) return;
  if(LAYOUT_MODE!=='scroll'){
    chart.resize();
    return;
  }
  const canvas=$("weatherChart");
  const scroller=$("chartScroll");
  const width=Math.round(parseFloat(canvas?.style?.width) || canvas?.clientWidth || scroller?.clientWidth || 1);
  const height=Math.round(canvas?.clientHeight || scroller?.clientHeight || 1);
  chart.resize(width, height);
}

// ---------- Build Chart ----------
function buildChart(dataset){
  currentDataset = dataset; const ctx=$("weatherChart").getContext('2d'); if(chart) chart.destroy();
  clearTimeout(mobileTooltipTimer);
  const fullHourly = dataset.hourly||[]; const fullLabels = fullHourly.map(h=>h.time);
  const forecastEpochs = dataset.timezone ? RideCore.resolveHours(fullHourly, dataset.timezone) : null;
  const currentTime = Date.now();
  let nowIdxFull = findNowIndex(fullLabels);
  if(forecastEpochs?.some(Number.isFinite)){
    let index = -1;
    for(let i=0;i<forecastEpochs.length;i++){ if(Number.isFinite(forecastEpochs[i]) && forecastEpochs[i]<=currentTime) index=i; }
    nowIdxFull = index >= 0 ? index : 0;
  }
  updateSunTimesForNow(dataset.daily||[], fullLabels, nowIdxFull, dataset.fetchedAt);

  let startIdx, endIdx;
  const rangeState = RANGE_STATES[rangeIndex];
  const rangeWarning = $('forecastRangeWarning');
  if(rangeWarning){
    const availableHours = Math.max(0, fullLabels.length - nowIdxFull);
    const limited = pastDays === 0 && rangeState === 'max' && availableHours < 14*24;
    rangeWarning.hidden = !limited;
    if(limited){
      const available = availableHours >= 24 ? `${Math.floor(availableHours/24)} days` : `${availableHours} hours`;
      const source = TEST_MODE_ENABLED ? 'Test Mode' : getWeatherModelLabel();
      const suggestion = !TEST_MODE_ENABLED && WEATHER_MODEL !== 'best_match' ? ' Select Auto (Best Match) in the menu for a longer forecast.' : '';
      rangeWarning.textContent = `${source} has ${available} of hourly forecast available.${suggestion}`;
    }else rangeWarning.textContent = '';
  }
  if(pastDays > 0){
    // When viewing past data, show from start up to NOW (don't show future forecast)
    startIdx = 0;
    endIdx = nowIdxFull;
  } else {
    // Normal mode: center around "now"
    const fwd = (rangeState==='max') ? (fullLabels.length - nowIdxFull) : rangeState;
    startIdx = Math.max(0, nowIdxFull - 4);
    endIdx   = Math.min(fullLabels.length - 1, nowIdxFull + fwd - 1);
  }
  
  const hourly = fullHourly.slice(startIdx, endIdx+1);
  const labels = hourly.map(h=>h.time);
  const temps  = hourly.map(h=>h.temperatureF);
  const apTemps= hourly.map(h=>h.apparentF ?? null);
  const precip = hourly.map(h=>h.precipIn);
  const snow   = hourly.map(h=>h.snowIn);
  const rain   = hourly.map(h=>h.rainIn);
  const prob   = hourly.map(h=>h.precipProb ?? null);
  const wind   = hourly.map(h=>h.windMph ?? null);
  const windDir= hourly.map(h=>h.windDir ?? 0);
  const aqi    = hourly.map(h=>h.airQualityIndex ?? null);
  const nowIdxVisible = nowIdxFull - startIdx;
  const currentEpoch = forecastEpochs?.[nowIdxFull];
  const nowPositionVisible = Number.isFinite(currentEpoch) && currentTime >= currentEpoch && currentTime < currentEpoch + RideCore.HOUR
    ? nowIdxVisible + (currentTime-currentEpoch)/RideCore.HOUR : getCurrentTimePosition(labels);
  const rideResult = rideSettings.enabled && pastDays === 0 ? RideCore.calculate(dataset, rideSettings, currentTime) : null;
  syncRideUpdates();
  if(rideSettings.enabled) ensureRideImage();
  updateRideLegend(dataset, pastDays > 0 ? {windows:[], days:{}, warning:'Riding windows show future forecasts only.'} : rideResult, startIdx, endIdx);

  applyLayout(labels);

  // If there is a pending default visible stop saved earlier, apply it now
  try{
    if(PENDING_DEFAULT_VISIBLE_STOP !== null){
      const slider = $('mainScrollScale');
      const total = slider ? parseInt(slider.dataset.visibleHoursTotal||'',10) || labels.length : labels.length;
      const stopIndex = Math.max(0, Math.min((slider?.max?parseInt(slider.max,10):Math.max(0,PENDING_DEFAULT_VISIBLE_STOP)), PENDING_DEFAULT_VISIBLE_STOP));
      if(slider){
        slider.value = String(stopIndex);
        const desired = getVisibleHoursFromStopIndex(stopIndex, total);
        SELECTED_VISIBLE_HOURS = desired;
        updateVisibleHoursDisplay($('mainScrollScaleValue'), desired, getVisibleHoursBounds(total).maxHours);
        const scroller = document.getElementById('chartScroll');
        if(scroller){
          LAYOUT_SCROLL_SCALE = getScaleForVisibleHours(desired, scroller.clientWidth, 56);
          if(desired>=getVisibleHoursBounds(total).maxHours) LAYOUT_MODE='fit'; else LAYOUT_MODE='scroll';
          updateLayoutButtonLabel();
          applyLayout(labels);
          slider.value = String(stopIndex);
          updateVisibleHoursDisplay($('mainScrollScaleValue'), desired, getVisibleHoursBounds(total).maxHours);
        }
      }
      PENDING_DEFAULT_VISIBLE_STOP = null;
    }
  }catch(e){ console.warn('Failed to apply pending visible stop', e); }

  const tempValues = temps.filter(x=>x!=null);
  const axisTempValues = APPARENT_OVERLAY_ENABLED ? tempValues.concat(apTemps.filter(x=>x!=null)) : tempValues;
  const minT = tempValues.length ? Math.min(...tempValues) : 32;
  const maxT = tempValues.length ? Math.max(...tempValues) : 32;
  const axisMinT = axisTempValues.length ? Math.min(...axisTempValues) : minT;
  const axisMaxT = axisTempValues.length ? Math.max(...axisTempValues) : maxT;
  const yMin=Math.floor(axisMinT-5); let yMax=Math.ceil(axisMaxT+5); if(axisMaxT<35) yMax=35;
  const aqiValues = aqi.filter(v=>v!=null && Number.isFinite(Number(v))).map(Number);
  const aqiMin = aqiValues.length ? Math.min(...aqiValues) : null;
  const aqiMax = aqiValues.length ? Math.max(...aqiValues) : null;
  const aqiRange = aqiMin!=null && aqiMax!=null ? Math.max(1, aqiMax - aqiMin) : 1;
  const scaledAqi = aqi.map(v=>{
    if(v==null || !Number.isFinite(Number(v)) || aqiMin==null || aqiMax==null) return null;
    const chartBottom = yMin + (yMax - yMin) * 0.14;
    const chartTop = yMax - (yMax - yMin) * 0.14;
    return chartBottom + ((Number(v) - aqiMin) / aqiRange) * (chartTop - chartBottom);
  });

  // Accumulation bar scaling in mm: snap to rounded metric ranges.
  let maxPrecip = Math.max(...precip, 0.1);
  let accumMax = 15;
  if (maxPrecip <= 2) accumMax = 2;
  else if (maxPrecip <= 5) accumMax = 5;
  else if (maxPrecip <= 10) accumMax = 10;
  const accumTickStep = accumMax <= 5 ? 1 : (accumMax <= 10 ? 2 : 3);
  const nonZeroPrecipHours = precip.filter(v => (v || 0) > 0.0127).length;

  // Render point details in the status line. Shows a richer layout and respects
  // the user's preference: only show snow accumulation details when there is
  // measurable snow or the lowest temperature on the page is below 34°F.
  function renderPointDetails(index){
    try{
      const host = $("statusLine");
      const svEl = host ? host.querySelector('.summary-value') : null;
      if(!svEl) return;
      if(!Array.isArray(hourly) || !hourly.length) { svEl.textContent = 'No data'; return; }
      const i = Math.max(0, Math.min(hourly.length-1, Number.isFinite(index)?index:0));
      const h = hourly[i];
      const day = calcDayAccum(hourly, i);
      const totalSnow = snow.reduce((a,b)=>a+(Number(b)||0),0);
      const showSnowSection = (totalSnow > 0.0) || (minT < 34);
      const estHour = (h.temperatureF <= 32) ? ((h.precipIn||0) * getSnowRatio(h.temperatureF)) : 0;
      const windSpd = h.windMph != null ? displayWind(h.windMph).toFixed(1) : 'N/A';
      const windDir = h.windDir ?? 'N/A';
      const timeLabel = formatTooltipTime(h.time);
      const tempLabel = h.temperatureF != null ? `${displayTemp(h.temperatureF).toFixed(1)}${tempUnit()}` : 'N/A';
      const feels = (h.apparentF!=null) ? `${displayTemp(h.apparentF).toFixed(1)}${tempUnit()}` : 'N/A';
      const precipLabel = `${(h.precipIn||0).toFixed(1)} mm`;
      const chance = h.precipProb != null ? `${h.precipProb}%` : 'N/A';
      const aqiLabel = h.airQualityIndex != null ? `${Math.round(h.airQualityIndex)}${h.DataSource ? ` (${h.DataSource})` : ''}` : 'N/A';
      let html = `<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        <div style="font-weight:800;font-size:1.02rem;min-width:160px">${timeLabel}</div>
        <div style="display:flex;flex-direction:column;gap:4px">
          <div style="font-size:1.25rem;font-weight:900">${tempLabel} <span style="font-size:0.9rem;font-weight:600;margin-left:8px">Feels: ${feels}</span></div>
          <div style="font-size:0.95rem;color:${isDark? '#d1d5db':'#374151'}">Precip: ${precipLabel} · Chance: ${chance} · Wind: ${windSpd} ${windUnit()} @ ${windDir}\u00B0 · AQI: ${aqiLabel}</div>
          <div style="font-size:0.92rem;color:${isDark? '#d1d5db':'#374151'}">Day Accum (Liquid): ${day.liquid.toFixed(1)} mm${showSnowSection? ` · Day Accum (Snow est): ${day.estSnow.toFixed(1)} mm`: ''}</div>
        </div>
      </div>`;
      if(showSnowSection){ html += `<div style="margin-top:6px;font-size:0.9rem;color:${isDark? '#d1d5db':'#374151'}">Snow this hour: ${ (h.snowIn||0).toFixed(1) } mm · Estimated this hour: ${estHour.toFixed(1)} mm</div>`; }
      svEl.innerHTML = html;
    }catch(e){ console.warn('renderPointDetails failed', e); }
  }

  // Original scaling: liquid and snow both use same scale, no reduction for liquid
  const scaledPrecip = precip.map((v)=> v);
  const scaledWind = wind.map(w => w ? Math.min(w / MAX_WIND_DISPLAY * accumMax, accumMax) : null);
  let barColors = hourly.map(h=> (h.temperatureF>32 ? 'rgb(96, 165, 250)' : 'rgb(216, 139, 254)'));

  // Wind overlay - change bar color based on wind speed
  if(WIND_DISPLAY_MODE === 'overlay'){
    barColors = hourly.map((h,i)=>{ const w = wind[i]; if(w == null) return (h.temperatureF>32 ? '#10b981' : '#60a5fa'); const baseColor = h.temperatureF>32 ? '#aef3aa' : '#a5d4ff'; if(w >= 20) return isDark ? '#fe7867' : '#ff5555'; if(w >= 12) return isDark ? '#faa54a' : '#ff9500'; return baseColor; });
  }

  const tr=$("totalRain"), ts=$("totalSnow"), es=$("estSnow"), wr=$("windRange");
  if(tr) tr.textContent=`${rain.reduce((a,b)=>a+b,0).toFixed(1)} mm`;
  const hidesnow = yMin > MIN_TEMP_THRESHOLD_FOR_SNOW;
  if(ts){ ts.textContent=`${snow.reduce((a,b)=>a+b,0).toFixed(1)} mm`; ts.parentElement.style.display = hidesnow ? 'none' : 'block'; }
  if(es){ es.textContent=`${hourly.reduce((s,h)=>{ const likely=(h.precipType==='snow')||(h.temperatureF<=32); if(!likely) return s; const ratio=getSnowRatio(h.temperatureF); return s+(h.precipIn||0)*ratio; },0).toFixed(1)} mm`; es.parentElement.style.display = hidesnow ? 'none' : 'block'; }
  
  // Calculate daily wind high/low
  if(wr){
    let minWind = Infinity, maxWind = -Infinity;
    for(const h of hourly){
      const w = h.windMph ?? null;
      if(w != null){
        if(w < minWind) minWind = w;
        if(w > maxWind) maxWind = w;
      }
    }
    if(minWind === Infinity) wr.textContent = `— ${windUnit().toUpperCase()}`;
    else wr.textContent = `${displayWind(minWind).toFixed(1)}–${displayWind(maxWind).toFixed(1)} ${windUnit().toUpperCase()}`;
  }

  // Day min/max label selection per day
  const labelDates = labels.map(t=>t.substring(0,10)); const indicesByDay={}; for(let i=0;i<labels.length;i++){ const d=labelDates[i]; (indicesByDay[d] ||= []).push(i); }
  const firstMinMaxIndexByDay={}; for(const [d,idxs] of Object.entries(indicesByDay)){ if(!idxs||!idxs.length) continue; let minV=Infinity, maxV=-Infinity; for(const i of idxs){ const v=temps[i]; if(v<minV) minV=v; if(v>maxV) maxV=v; } let minIdx=null, maxIdx=null; for(const i of idxs){ const v=temps[i]; if(minIdx===null && v===minV) minIdx=i; if(maxIdx===null && v===maxV) maxIdx=i; if(minIdx!==null && maxIdx!==null) break; } firstMinMaxIndexByDay[d]={minIdx,maxIdx}; }

  // Suppress temp labels that would draw over the next label to the right
  const suppressedTempLabelIndices = new Set();
  { const cw=($('chartScroll')?.clientWidth||800); const ppx=cw/Math.max(1,labels.length); const mg=ppx>0?Math.ceil(26/ppx):3; const sl=[]; for(const fm of Object.values(firstMinMaxIndexByDay)){ if(fm.minIdx!=null) sl.push(fm.minIdx); if(fm.maxIdx!=null) sl.push(fm.maxIdx); } sl.sort((a,b)=>a-b); for(let k=0;k+1<sl.length;k++){ if(sl[k+1]-sl[k]<mg) suppressedTempLabelIndices.add(sl[k]); } }

  // Wind speed min/max by day
  const firstMinMaxWindByDay={}; for(const [d,idxs] of Object.entries(indicesByDay)){ if(!idxs||!idxs.length) continue; let minV=Infinity, maxV=-Infinity; for(const i of idxs){ const v=wind[i]; if(v!=null && (minV===Infinity || v<minV)) minV=v; if(v!=null && (maxV===-Infinity || v>maxV)) maxV=v; } if(minV===Infinity) continue; let minIdx=null, maxIdx=null; for(const i of idxs){ const v=wind[i]; if(minIdx===null && v===minV) minIdx=i; if(maxIdx===null && v===maxV) maxIdx=i; if(minIdx!==null && maxIdx!==null) break; } firstMinMaxWindByDay[d]={minIdx,maxIdx}; }

  // AQI min/max by day
  const firstMinMaxAqiByDay={}; for(const [d,idxs] of Object.entries(indicesByDay)){ if(!idxs||!idxs.length) continue; let minV=Infinity, maxV=-Infinity; for(const i of idxs){ const v=aqi[i]; if(v!=null && (minV===Infinity || v<minV)) minV=v; if(v!=null && (maxV===-Infinity || v>maxV)) maxV=v; } if(minV===Infinity) continue; let minIdx=null, maxIdx=null; for(const i of idxs){ const v=aqi[i]; if(minIdx===null && v===minV) minIdx=i; if(maxIdx===null && v===maxV) maxIdx=i; if(minIdx!==null && maxIdx!==null) break; } firstMinMaxAqiByDay[d]={minIdx,maxIdx}; }

  const annotations={};
  // Day/Night shading and sunrise/sunset lines
  try{ if (dataset.daily && dataset.daily.length>0 && typeof addDayNightBoxesAligned==='function'){ addDayNightBoxesAligned(labels, dataset.daily, annotations, yMin, yMax, SHOW_SUNRISE_SUNSET); } }catch{}

  // Midnight lines — theme-aware: black (light), rgba(255,255,255,0.5) (dark)
  try{ for (let i=0;i<labels.length;i++){ const d=new Date(labels[i]); if (d.getHours()===0 && d.getMinutes()===0){ const edge=i-0.5; const color = isDark ? 'rgba(255,255,255,0.5)' : '#000000'; annotations[`midnight-${i}`]={ type:'line', xScaleID:'x', yScaleID:'yTemp', xMin:edge, xMax:edge, borderColor:color, borderWidth:1.5, borderDash:[] }; } } }catch{}

  // Freezing & zero lines
  annotations['freezing-line']={ type:'line', xScaleID:'x', yScaleID:'yTemp', yMin:32, yMax:32, borderColor:'rgba(96,165,250,0.75)', borderWidth:2 };
  if (yMin<=0 && 0<=yMax){ annotations['zero-line']={ type:'line', xScaleID:'x', yScaleID:'yTemp', yMin:0, yMax:0, borderColor:'rgba(96,165,250,0.85)', borderWidth:7, borderDash:[6,4] }; }

  // Now line
  if(nowPositionVisible!=null && nowPositionVisible>=0 && nowPositionVisible<=labels.length-1){ const c=isDark?'rgba(234,179,8,0.95)':'rgba(217,119,6,0.95)'; annotations['now-line']={ type:'line', xScaleID:'x', yScaleID:'yTemp', xMin:nowPositionVisible, xMax:nowPositionVisible, borderColor:c, borderWidth:1.5 };
  }

  const approxMaxTicks=getXAxisMaxTicks(labels.length);
  const responsiveMode=(LAYOUT_MODE==='fit');

  const hideChartYAxis = (GRADIENT_MODE==='custom-scale');

  const precipChanceFill = (context) => {
    const area = context.chart.chartArea;
    if (!area) return 'rgba(147,197,253,0.78)';
    const gradient = context.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
    gradient.addColorStop(0, 'rgba(147,197,253,0.94)');
    gradient.addColorStop(0.55, 'rgba(96,165,250,0.80)');
    gradient.addColorStop(1, 'rgba(59,130,246,0.10)');
    return gradient;
  };

  const baseDatasets = [
    { type:'bar', label:'Accumulation', data:scaledPrecip, yAxisID:'yAccum', backgroundColor:barColors, borderColor:barColors.map(()=>"#111827"), borderWidth:1, categoryPercentage:1.0, barPercentage:1.0, hidden: false, order: 10 },
    { type:'line', label:'Temperature', data:temps, yAxisID:'yTemp', borderColor:'#eab308', backgroundColor:'rgba(234,179,8,0.20)', tension:0.3, pointRadius:2, pointHoverRadius:3, order: 1,
      datalabels:{ display:(c)=>{ const i=c.dataIndex; if(HOURLY_TEMP_LABELS_ENABLED){ const visHrs=(SELECTED_VISIBLE_HOURS||0)>0?SELECTED_VISIBLE_HOURS:24; if(visHrs<=24) return true; const scroller=$('chartScroll'); const pxPerHr=(scroller&&(SELECTED_VISIBLE_HOURS||0)>0)?scroller.clientWidth/(SELECTED_VISIBLE_HOURS||24):0; if(pxPerHr>=28) return 'auto'; } const d=labelDates[i]; const fm=firstMinMaxIndexByDay[d]; if(!fm) return false; return (i===fm.minIdx || i===fm.maxIdx) && !suppressedTempLabelIndices.has(i); }, formatter:(v)=>`${Math.round(displayTemp(v))}\u00B0`, align:(c)=>{ const i=c.dataIndex; if(HOURLY_TEMP_LABELS_ENABLED){ const visHrs=(SELECTED_VISIBLE_HOURS||0)>0?SELECTED_VISIBLE_HOURS:24; if(visHrs<=24) return 'top'; const scroller=$('chartScroll'); const pxPerHr=(scroller&&(SELECTED_VISIBLE_HOURS||0)>0)?scroller.clientWidth/(SELECTED_VISIBLE_HOURS||24):0; if(pxPerHr>=28) return 'top'; } const fm=firstMinMaxIndexByDay[labelDates[i]]; return (!fm)?'top':(i===fm.minIdx?'bottom':'top'); }, offset:4, color: isDark ? '#e5e7eb' : '#111827', backgroundColor:'rgba(0,0,0,0)', borderWidth:0, clamp:true }
    },
    { type:'line', label:'Feels Like', data:apTemps, yAxisID:'yTemp', borderColor:'#f472b6', backgroundColor:'rgba(244,114,182,0.18)', tension:0.3, pointRadius:1.5, pointHoverRadius:2.5, hidden: !APPARENT_OVERLAY_ENABLED, order: 2 },
    { type:'line', label:'Chance of Precip', data:prob, yAxisID:'yProb', borderColor:'#3b82f6', backgroundColor:precipChanceFill, fill:true, tension:0.3, pointRadius:1.5, pointHoverRadius:2.5, order: 3 }
  ];
  
  // Add wind speed line if in line mode (uses same scale as precipitation)
  if(WIND_DISPLAY_MODE === 'line'){
    baseDatasets.push({ type:'line', label:'Wind Speed', data:scaledWind, yAxisID:'yAccum', borderColor:'#22d3ee', backgroundColor:'rgba(34,211,238,0.15)', tension:0.3, pointRadius:1, pointHoverRadius:2, hidden:false, borderDash:[4,3], order: 4 });
  }

  if(AIR_QUALITY_INDEX_ENABLED && aqiValues.length){
    baseDatasets.push({ type:'line', label:'Air Quality Index', data:scaledAqi, yAxisID:'yTemp', borderColor:(c)=>getAqiHazardColor(aqi[c.dataIndex]), segment:{ borderColor:(c)=>getAqiHazardColor(aqi[c.p1DataIndex] ?? aqi[c.p0DataIndex]) }, backgroundColor:'rgba(107,114,128,0.12)', tension:0.3, pointRadius:0, pointHoverRadius:3, hidden:false, borderWidth:2.5, order: 5,
      datalabels:{ display:(c)=>{ const i=c.dataIndex; const d=labelDates[i]; const fm=firstMinMaxAqiByDay[d]; if(!fm) return false; return i===fm.minIdx || i===fm.maxIdx; }, formatter:(v,c)=>{ const raw=aqi[c.dataIndex]; return raw==null ? '' : `${Math.round(raw)} AQI`; }, align:(c)=>{ const i=c.dataIndex; const fm=firstMinMaxAqiByDay[labelDates[i]]; return (!fm)?'top':(i===fm.minIdx?'bottom':'top'); }, offset:4, color:(c)=>getAqiHazardColor(aqi[c.dataIndex]), backgroundColor:isDark?'rgba(17,24,39,0.72)':'rgba(249,250,251,0.78)', borderRadius:3, padding:{top:1,bottom:1,left:3,right:3}, clamp:true }
    });
  }

  chart = new Chart(ctx, {
    type: "bar",
    data: { labels, datasets: baseDatasets, windDir: windDir, windData: wind },
    options: {
      responsive: responsiveMode,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      layout: {
        padding: {
          left:
            GRADIENT_MODE === "plugin"
              ? GRADIENT_EXTRA_LEFT
              : 0,
          top: rangeState !== 24 ? 18 : 19,
        },
      },
      onClick: (evt) => {
        const a = chart.chartArea;
        if (!a) return;
        const pos = Chart.helpers.getRelativePosition(
          evt && evt.native ? evt.native : evt,
          chart,
        );
        if (
          !(
            pos.x >= a.left &&
            pos.x <= a.right &&
            pos.y >= a.top &&
            pos.y <= a.bottom
          )
        )
          return;
        const sx = chart.scales.x;
        const idx = sx.getValueForPixel(pos.x);
        const i = Math.max(
          0,
          Math.min(
            labels.length - 1,
            typeof idx === "number" ? Math.round(idx) : 0,
          ),
        );
        const h = hourly[i];
        const day = calcDayAccum(hourly, i);
        lastClickedIndex = i;
        lastClickedTime = labels[i];
        renderPointDetails(i);
        setCursorAnnotation(chart, labels[i]);
        chart.update();
        scheduleMobileTooltipHide(chart);
      },
      plugins: {
        legend: { display: false },
        annotation: { annotations },
        datalabels: { display: false },
        hourTicksPlugin: { enabled: true, skipForBar: scaledPrecip },
        tooltip: {
          displayColors: false,
          callbacks: {
            title: (items) =>
              items.length ? formatTooltipTime(items[0].label) : "",
            label: (ctx) => {
              const i = ctx.dataIndex;
              const h = hourly[i];
              if (
                ctx.dataset.yAxisID === "yTemp" &&
                ctx.dataset.label === "Temperature"
              )
                return `Temp: ${Math.round(displayTemp(h.temperatureF))}\u00B0`;
              if (
                ctx.dataset.yAxisID === "yTemp" &&
                ctx.dataset.label === "Feels Like"
              )
                return h.apparentF != null
                  ? `Feels Like: ${Math.round(displayTemp(h.apparentF))}\u00B0`
                  : "Feels Like: N/A";
              if (ctx.dataset.yAxisID === "yProb")
                return `Chance: ${h.precipProb ?? "N/A"}%`;
              if (ctx.dataset.label === "Air Quality Index")
                return h.airQualityIndex != null ? `AQI: ${Math.round(h.airQualityIndex)}` : "AQI: N/A";
              if (
                ctx.dataset.yAxisID === "yAccum" &&
                ctx.dataset.label === "Accumulation"
              )
                return `Accum: ${h.precipIn.toFixed(1)} mm`;
              if (
                ctx.dataset.yAxisID === "yAccum" &&
                ctx.dataset.label === "Wind Speed"
              )
                return "";
              return "";
            },
            footer: (items) => {
              if (!items || !items.length) return "";
              const i = items[0].dataIndex;
              const h = hourly[i];
              const windSpd = h.windMph != null ? displayWind(h.windMph).toFixed(1) : "N/A";
              const windDir = h.windDir ?? "N/A";
              return [`Wind: ${windSpd} ${windUnit()}`];
            },
          },
        },
      },
      scales: {
        x: {
          ticks: {
            color: isDark ? "#e5e7eb" : "#111827",
            callback: (val, idx) => formatXAxisHour(labels[idx]),
            autoSkip: true,
            autoSkipPadding: 2,
            maxRotation: 0,
            minRotation: 0,
            maxTicksLimit: approxMaxTicks,
          },
          grid: { display: false },
        },
        yTemp: {
          position: "left",
          display: !hideChartYAxis,
          min: yMin,
          max: yMax,
          ticks: {
            color: isDark ? "#e5e7eb" : "#111827",
            callback: (v) => `${Math.round(displayTemp(v))}°`,
          },
          grid: {
            color: isDark ? "rgba(55,65,81,0.5)" : "rgba(209,213,219,0.7)",
          },
          title: {
            display: !hideChartYAxis,
            text: UNITS_METRIC ? "Temperature (C)" : "Temperature (F)",
            color: isDark ? "#e5e7eb" : "#111827",
          },
        },
        yAccum: {
          position: "right",
          min: 0,
          max: accumMax,
          display: false,
          ticks: {
            display: true,
            color: isDark ? "#93c5fd" : "#1d4ed8",
            stepSize: accumTickStep,
            precision: 0,
            callback: (v) => Number.isInteger(v) ? `${v} mm` : '',
          },
          grid: { drawOnChartArea: false },
          title: {
            display: false,
            text: "Accumulation (mm)",
            color: isDark ? "#93c5fd" : "#1d4ed8",
          },
        },
        yProb: {
          max: 100,
          display: true,
          grid: { drawOnChartArea: false },
          ticks: { display: false },
        },
      },
    },
    plugins: [
      ChartDataLabels,
      hourTicksPlugin,
      TempColorBarPlugin,
      rideWindowsPlugin,
      pastHoursHatchingPlugin,
      ...(rangeState !== 24 ? [dayLabelsPlugin] : []),
      ...(WIND_DISPLAY_MODE === "barbs" ? [windBarbsPlugin] : []),
      ...(WIND_DISPLAY_MODE === "arrows" ? [windArrowsPlugin] : []),
      ...(WIND_DISPLAY_MODE === "overlay" ? [windBackgroundPlugin] : []),
    ],
  });
  chart.$rideResult = rideResult;
  chart.$rideStartIndex = startIdx;
  if(rideResult) chart.update('none');

  // Render external gradients
  try{ DomColorBar.render(chart); }catch{}
  try{ SeparateColorBar.render(chart); }catch{}
  try{ StickyYAxisOverlay.render(chart); }catch{}

  // Initialize Point details: prefer previously clicked point, otherwise use "now" position
  try{
    if(lastClickedIndex !== null && lastClickedIndex < labels.length){ renderPointDetails(lastClickedIndex); }
    else if(typeof nowIdxVisible === 'number' && nowIdxVisible >= 0 && nowIdxVisible < labels.length){ renderPointDetails(nowIdxVisible); }
    else { renderPointDetails(0); }
  }catch(e){ /* ignore */ }

  // Hover straight line helper
  chart.canvas.addEventListener('mousemove', (evt)=>{ const e=(evt&&evt.native)?evt.native:evt; const pos=Chart.helpers.getRelativePosition(e, chart); const a=chart.chartArea; if(!a || !(pos.x>=a.left&&pos.x<=a.right&&pos.y>=a.top&&pos.y<=a.bottom)){ clearHoverAnnotation(chart); chart.update('none'); return; } const sx=chart.scales.x; const idx = sx.getValueForPixel(pos.x); const i = Math.max(0, Math.min(labels.length-1, typeof idx==='number'? Math.round(idx): 0)); setHoverAnnotation(chart, labels[i]); chart.update('none'); scheduleMobileTooltipHide(chart); });
  chart.canvas.addEventListener('mouseleave', ()=>{ clearHoverAnnotation(chart); chart.update('none'); });

  // Re-apply cursor line and re-center scroll if a point was previously selected
  if(lastClickedIndex !== null && lastClickedIndex < labels.length){
    setCursorAnnotation(chart, labels[lastClickedIndex]);
    chart.update('none');
    try{ StickyYAxisOverlay.render(chart); }catch{}
    scrollToClickedPoint();
  }
}

// Hover / Click annotations helpers
function setCursorAnnotation(chart, xValue){ const anns = (chart.options.plugins.annotation.annotations ||= {}); anns['cursor-line'] = { type:'line', xScaleID:'x', yScaleID:'yTemp', xMin: xValue, xMax: xValue, borderColor:'rgba(234,179,8,0.90)', borderWidth: 2.5, borderDash:[4,3] }; }
function setHoverAnnotation(chart, xValue){ const anns = (chart.options.plugins.annotation.annotations ||= {}); anns['hover-line'] = { type:'line', xScaleID:'x', yScaleID:'yTemp', xMin: xValue, xMax: xValue, borderColor:'rgba(229,231,235,0.5)', borderWidth:1.5 }; }
function clearHoverAnnotation(chart){ const anns = (chart.options.plugins.annotation.annotations ||= {}); if (anns['hover-line']) delete anns['hover-line']; }

// ---------- Theming and Chrome ----------
function updateChromeForTheme(){
  // Summary boxes and status line
  const boxes = document.querySelectorAll('.summary-box');
  boxes.forEach(el=>{
    if (!el) return;
    if (isDark){ el.style.background='rgba(31,41,55,0.85)'; el.style.color='#e5e7eb'; el.style.border='1px solid rgba(255,255,255,0.12)'; }
    else { el.style.background='rgba(255,255,255,0.95)'; el.style.color='#111827'; el.style.border='1px solid rgba(17,24,39,0.20)'; }
  });
  const status=$("statusLine"); if(status){ status.style.background='transparent'; status.style.color='inherit'; status.style.border='none'; }
  // Menu button + panel + selects
  const btn=$("appMenuBtn"), panel=$("appMenuPanel");
  if(btn){ if(isDark){ Object.assign(btn.style,{background:'rgba(31,41,55,0.80)',color:'#f9fafb',border:'1px solid rgba(255,255,255,0.18)'}); } else { Object.assign(btn.style,{background:'rgba(243,244,246,0.95)',color:'#111827',border:'1px solid rgba(17,24,39,0.20)'}); } }
  if(panel){ if(isDark){ Object.assign(panel.style,{background:'rgba(17,24,39,0.96)',color:'#e5e7eb',border:'1px solid #374151'}); } else { Object.assign(panel.style,{background:'rgba(255,255,255,0.98)',color:'#111827',border:'1px solid rgba(17,24,39,0.20)'}); }
    const selects = panel.querySelectorAll('select'); selects.forEach(s=>{ if(!s) return; if(isDark){ s.style.background='#111927'; s.style.color='#e5e7eb'; s.style.border='1px solid #374151'; } else { s.style.background='#ffffff'; s.style.color='#111827'; s.style.border='1px solid rgba(17,24,39,0.25)'; } });
    const labels = panel.querySelectorAll('label'); labels.forEach(l=>{ if(isDark){ l.style.color='#e5e7eb'; } else { l.style.color='#111827'; } });
  }
  // GPS button contrast
  const gps=$("gpsBtn"); if(gps){ if(isDark){ gps.style.background='rgba(31,41,55,0.85)'; gps.style.color='#e5e7eb'; gps.style.border='1px solid rgba(255,255,255,0.18)'; } else { gps.style.background='rgba(243,244,246,0.95)'; gps.style.color='#111827'; gps.style.border='1px solid rgba(17,24,39,0.20)'; } }
}

// ---------- Menu (top-right) ----------
let _menuOutsideHandler=null;
function ensureAppMenu(){
  if($("appMenuBtn")) return;
  ensureButtonContainer();
  const btn = document.createElement('button'); btn.id='appMenuBtn'; btn.textContent='☰ Menu';
  Object.assign(btn.style,{position:'static',height:'34px',minHeight:'34px',boxSizing:'border-box',borderRadius:'6px',border:'1px solid rgba(255,255,255,0.18)',background:'rgba(31,41,55,0.75)',color:'#f9fafb',padding:'0 10px',cursor:'pointer',backdropFilter:'blur(6px)'});

  const panel=document.createElement('div'); panel.id='appMenuPanel';
  Object.assign(panel.style,{position:'fixed',right:'16px',top:'56px',zIndex:'2999',minWidth:'274px',padding:'10px',borderRadius:'8px',border:'1px solid #374151',background:'rgba(17,24,39,0.95)',color:'#e5e7eb',display:'none',boxSizing:'border-box'});

  panel.innerHTML = `
  <label style="display:flex;align-items:center;gap:8px;margin:6px 0"><input type="checkbox" id="mTheme"> Dark Theme</label>
  <label style="display:flex;align-items:center;gap:8px;margin:6px 0"><input type="checkbox" id="mApparent"> Feels Like Line</label>
  <label style="display:flex;align-items:center;gap:8px;margin:6px 0"><input type="checkbox" id="mHourlyTempLabels"> Hourly Temp Labels</label>
  <label style="display:flex;align-items:center;gap:8px;margin:6px 0"><input type="checkbox" id="mWindLine"> Wind Speed Line</label>
  <label style="display:flex;align-items:center;gap:8px;margin:6px 0"><input type="checkbox" id="mAirQualityIndex"> Air Quality Index</label>
  <button id="mRideOptions" style="display:flex;align-items:center;justify-content:center;gap:6px;margin-top:6px;width:100%;height:32px;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer"><span>Ideal Riding Options</span><img src="${rideVehicleSource(rideSettings.vehicle)}" alt="" aria-hidden="true" style="width:22px;height:22px;object-fit:contain"></button>
  <button id="mUnitsToggle" style="margin-top:6px;width:100%;height:32px;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer">Units shown as: °F / mph</button>
  <button id="mChartHeight" style="margin-top:6px;width:100%;height:32px;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer">Chart Height: Tall</button>
  <div id="mLocationsSection" style="margin:8px 0;border-top:1px solid rgba(107,114,128,0.35);border-bottom:1px solid rgba(107,114,128,0.35);padding:8px 0">
    <div style="font-weight:700;user-select:none">Locations</div>
    <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
      <button id="mSaveDefaultLocation" style="width:100%;height:32px;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer">Save current location as default</button>
      <label style="display:flex;align-items:center;gap:8px;margin:2px 0"><input type="checkbox" id="mGpsDefault"> Use GPS location as default</label>
      <button id="mSaveQuickLocation" style="width:100%;height:32px;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer">Save current location to Quick List</button>
      <button id="mEditQuickLocations" style="width:100%;height:32px;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer">Edit Quick List</button>
    </div>
  </div>
  <div id="mForecastSourceSection" style="margin:8px 0;border-bottom:1px solid rgba(107,114,128,0.35);padding:0 0 8px 0">
    <div style="font-weight:700;user-select:none;margin-bottom:6px">Forecast Source</div>
    <label style="display:flex;flex-direction:column;gap:4px;margin:2px 0;font-size:13px">Weather Model
      <select id="mWeatherModel" style="width:100%;height:32px;border-radius:6px;border:1px solid #374151;background:#111927;color:#e5e7eb;padding:0 8px">
        ${WEATHER_MODEL_OPTIONS.map(o=>`<option value="${o.value}">${escapeHtml(o.label)}</option>`).join('')}
      </select>
    </label>
    <button id="mCompareModels" style="margin-top:8px;width:100%;height:32px;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer">Compare Models</button>
  </div>
  <button id="mData" style="margin-top:6px;width:100%;height:32px;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer">Weather Data</button>
  <button id="mCheck" style="margin-top:6px;width:100%;height:32px;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer">Check for Updates</button>
  <button id="mAbout" style="margin-top:6px;width:100%;height:32px;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer">About</button>
  `;

  function openMenu(){ panel.style.display='block'; if(!_menuOutsideHandler){ _menuOutsideHandler = (e)=>{ if(!panel.contains(e.target) && e.target!==btn){ closeMenu(); } }; document.addEventListener('click', _menuOutsideHandler, true); } }
  function closeMenu(){ panel.style.display='none'; if(_menuOutsideHandler){ document.removeEventListener('click', _menuOutsideHandler, true); _menuOutsideHandler=null; } }

  btn.addEventListener('click', (ev)=>{ ev.stopPropagation(); const isClosed = (panel.style.display==='none'); if(isClosed) openMenu(); else closeMenu(); });

  document.getElementById('btnContainer').appendChild(btn); document.body.appendChild(panel);

  const mTheme=$("mTheme"), mApp=$("mApparent"), mWindLine=$("mWindLine"), mAqi=$("mAirQualityIndex"), mHeight=$("mChartHeight"), mData=$("mData"), mCheck=$("mCheck");
  if(mTheme){ mTheme.checked = isDark; mTheme.addEventListener('change', ()=>{ toggleTheme(); mTheme.checked=isDark; /* keep menu open */ }); }
  if(mApp){ mApp.checked = APPARENT_OVERLAY_ENABLED; mApp.addEventListener('change', ()=>{ toggleApparent(); mApp.checked=APPARENT_OVERLAY_ENABLED; /* keep menu open */ }); }
  const mHourlyTempLabels=$("mHourlyTempLabels");
  if(mHourlyTempLabels){ mHourlyTempLabels.checked = HOURLY_TEMP_LABELS_ENABLED; mHourlyTempLabels.addEventListener('change', ()=>{ toggleHourlyTempLabels(); mHourlyTempLabels.checked=HOURLY_TEMP_LABELS_ENABLED; /* keep menu open */ }); }
  if(mWindLine){ mWindLine.checked = WIND_SPEED_LINE_ENABLED; mWindLine.addEventListener('change', ()=>{ toggleWindSpeedLine(); mWindLine.checked=WIND_SPEED_LINE_ENABLED; /* keep menu open */ }); }
  if(mAqi){ mAqi.checked = AIR_QUALITY_INDEX_ENABLED; mAqi.addEventListener('change', ()=>{ toggleAirQualityIndex(); mAqi.checked=AIR_QUALITY_INDEX_ENABLED; /* keep menu open */ }); }
  const mUnitsToggle=$("mUnitsToggle");
  if(mUnitsToggle){ updateUnitsToggleLabel(); mUnitsToggle.addEventListener('click', ()=>{ toggleMetricUnits(); /* keep menu open */ }); }
  if(mHeight){ updateChartHeightButtonLabel(); mHeight.addEventListener('click', ()=>{ toggleChartHeight(); /* keep menu open */ }); }
  const mWeatherModel=$("mWeatherModel");
  if(mWeatherModel){ mWeatherModel.value = WEATHER_MODEL; mWeatherModel.addEventListener('change', ()=>{ setWeatherModel(mWeatherModel.value); /* keep menu open */ }); }
  $("mCompareModels")?.addEventListener('click', ()=>{ showCompareModels(); closeMenu(); });
  $("mRideOptions")?.addEventListener('click', ()=>{ closeMenu(); showRideOptionsDialog(btn); });
  syncGpsDefaultCheckbox();
  $("mSaveDefaultLocation")?.addEventListener('click', ()=>{ saveCurrentLocationAsDefault(); /* keep menu open */ });
  $("mGpsDefault")?.addEventListener('change', (e)=>{ saveGpsDefault(!!e.target.checked); /* keep menu open */ });
  $("mSaveQuickLocation")?.addEventListener('click', ()=>{ saveCurrentLocationToQuickList(); /* keep menu open */ });
  $("mEditQuickLocations")?.addEventListener('click', ()=>{ showQuickListEditor(); /* keep menu open */ });
  if(mCheck){ mCheck.addEventListener('click', ()=>{ checkForUpdates(); /* keep menu open */ }); }
  if(mData){ mData.addEventListener('click', ()=>{ try{ showWeatherData(); }catch(e){ showAlertDialog('Failed to build Weather Data table'); } closeMenu(); }); }

  const mAbout=$("mAbout");
  if(mAbout){ mAbout.addEventListener('click', ()=>{ showAboutDialog(); closeMenu(); }); }

  updateChromeForTheme();
}

function reserveRightHeaderSpace(){
  // Prevent overlap behind Menu/Maximize: add right padding to header and center other controls
  const header=document.querySelector('.app-header');
  const mobile=window.matchMedia?.('(max-width: 640px)')?.matches;
  if(header){ header.style.paddingRight = mobile ? '0.65rem' : '220px'; header.style.position='relative'; header.style.zIndex='100'; }
  const titleGroup=document.querySelector('.title-group');
  if(titleGroup) titleGroup.style.paddingRight = mobile ? '218px' : '';
  const ctrl = document.querySelector('.header-controls, #headerControls');
  if(ctrl){ ctrl.style.display='flex'; ctrl.style.justifyContent='center'; ctrl.style.alignItems='center'; }
}

function dedupeHeaderControls(){
  const ids = ['themeToggle','testModeToggle','layoutToggle','snowRatioTop'];
  ids.forEach(id=>{ const el=$(id); if(el) el.style.display='none'; });
  // Explicitly remove the provided Snow Ratio select from heading
  try{
    const sr = document.getElementById('snowRatio');
    if(sr){
      const parent = sr.parentElement; sr.remove(); if(parent && parent.tagName==='LABEL'){ parent.remove(); }
    }
  }catch{}
  // Hide other common selectors by class/data attribute and by label text
  const alt = document.querySelector('#snowRatioTop, .snow-ratio-top, [data-snow-ratio-top]');
  if(alt) alt.style.display='none';
  document.querySelectorAll('label').forEach(l=>{ try{ const txt=(l.textContent||'').trim().toLowerCase(); if(txt.includes('snow ratio')){ l.style.display='none'; const forId=l.getAttribute('for'); if(forId){ const el=$(forId); if(el) el.style.display='none'; } const sib=l.nextElementSibling; if(sib && ['SELECT','DIV'].includes(sib.tagName)) sib.style.display='none'; } }catch{} });
}

// ---------- Android/PWA back button ----------
let _backGuardLeaving = false;
const BACK_GUARD_HASH = '#pevcast-main';
function closeAppMenuFromBack(){
  const panel=$("appMenuPanel");
  if(panel && panel.style.display !== 'none'){
    panel.style.display='none';
    if(_menuOutsideHandler){
      document.removeEventListener('click', _menuOutsideHandler, true);
      _menuOutsideHandler=null;
    }
    return true;
  }
  return false;
}
function isVisibleOverlay(el){
  if(!el) return false;
  if(el.classList?.contains('hidden')) return false;
  const style=window.getComputedStyle?.(el);
  return !style || (style.display !== 'none' && style.visibility !== 'hidden');
}
function closeTransientSurfaceForBack(){
  let closed=false;
  const rideDialog=$("rideOptionsDialog");
  if(isVisibleOverlay(rideDialog)){ closeRideDialog(); return true; }
  closed = closeAppMenuFromBack() || closed;
  const dataModal=$("dataModal");
  if(isVisibleOverlay(dataModal)){ dataModal.style.display='none'; closed=true; }
  const quickListModal=$("quickListEditorModal");
  if(isVisibleOverlay(quickListModal)){ quickListModal.style.display='none'; closed=true; }
  const locationSearchModal=$("locationSearchModal");
  if(isVisibleOverlay(locationSearchModal)){ closeLocationSearchDialog(); closed=true; }
  const revisionLogBackdrop=$("revisionLogBackdrop");
  if(isVisibleOverlay(revisionLogBackdrop)){ revisionLogBackdrop.remove(); closed=true; }
  const aboutBackdrop=$("aboutBackdrop");
  if(isVisibleOverlay(aboutBackdrop)){ aboutBackdrop.remove(); closed=true; }
  return closed;
}
function pushMainBackGuard(){
  try{
    const guardUrl = new URL(location.href);
    guardUrl.hash = BACK_GUARD_HASH;
    history.pushState({ pevcastBackGuard:true }, '', guardUrl.href);
  }catch(e){}
}
function requestAppCloseFromBack(){
  _backGuardLeaving=true;
  try{ window.close(); }catch(e){}
  try{ history.back(); }catch(e){}
}
function installAndroidBackButtonGuard(){
  if(!('history' in window) || !history.pushState) return;
  try{
    history.replaceState({ pevcastMain:true }, '', location.href);
    pushMainBackGuard();
  }catch(e){ return; }
  window.addEventListener('popstate', ()=>{
    if(_backGuardLeaving) return;
    if(closeTransientSurfaceForBack()){
      pushMainBackGuard();
      return;
    }
    requestAppCloseFromBack();
  });
}

// ---------- Weather Data Popup ----------
function ensureDataModal(){
  if($("dataModal")) return $("dataModal");
  const modal=document.createElement('div'); modal.id='dataModal'; Object.assign(modal.style,{position:'fixed',inset:'0',background:'rgba(0,0,0,0.35)',display:'none',zIndex:'4000'});
  const panel=document.createElement('div'); panel.id='dataPanel'; Object.assign(panel.style,{position:'absolute',left:'50%',top:'10%',transform:'translateX(-50%)',width:'80%',maxWidth:'1200px',maxHeight:'70%',overflow:'hidden',background:isDark?'#0b1220':'#ffffff',color:isDark?'#e5e7eb':'#111827',border:'1px solid rgba(0,0,0,0.2)',borderRadius:'10px',boxShadow:'0 10px 30px rgba(0,0,0,0.35)'});
  const head=document.createElement('div'); head.style.display='flex'; head.style.justifyContent='space-between'; head.style.alignItems='center'; head.style.padding='8px 12px'; head.style.borderBottom='1px solid rgba(0,0,0,0.15)'; head.innerHTML=`<div style="font-weight:600">Hourly Weather Data</div>`;
  const actions=document.createElement('div'); Object.assign(actions.style,{display:'flex',alignItems:'center',gap:'8px'});
  const nowBtn=document.createElement('button'); nowBtn.id='weatherDataNowBtn'; nowBtn.textContent='Now'; Object.assign(nowBtn.style,{border:'1px solid rgba(0,0,0,0.2)',borderRadius:'6px',background:isDark?'#1f2937':'#f3f4f6',color:'inherit',cursor:'pointer',height:'28px',padding:'0 10px'});
  const close=document.createElement('button'); close.textContent='✕'; Object.assign(close.style,{border:'1px solid rgba(0,0,0,0.2)',borderRadius:'6px',background:'transparent',color:'inherit',cursor:'pointer',height:'28px',width:'32px'}); close.addEventListener('click', ()=> modal.style.display='none'); actions.appendChild(nowBtn); actions.appendChild(close); head.appendChild(actions);
  const wrap=document.createElement('div'); wrap.id='dataTableWrap'; Object.assign(wrap.style,{overflowX:'auto',overflowY:'auto',maxHeight:'calc(70vh - 48px)'});
  const inner=document.createElement('div'); inner.id='dataTableInner'; inner.style.padding='10px'; wrap.appendChild(inner);
  panel.appendChild(head); panel.appendChild(wrap); modal.appendChild(panel); document.body.appendChild(modal);
  modal.addEventListener('click', (e)=>{ if(e.target===modal) modal.style.display='none'; });
  window.addEventListener('resize', applyWeatherDataModalLayout);
  window.addEventListener('orientationchange', applyWeatherDataModalLayout);
  return modal;
}

function applyWeatherDataModalLayout(){
  const modal=$("dataModal"), panel=$("dataPanel"), wrap=$("dataTableWrap");
  if(!modal || !panel || !wrap) return;
  const mobile=window.matchMedia?.('(max-width: 760px), (pointer: coarse)')?.matches || window.innerWidth<=760;
  if(mobile){
    Object.assign(panel.style,{left:'0',top:'0',transform:'none',width:'100vw',height:'100svh',maxWidth:'none',maxHeight:'none',borderRadius:'0',border:'0'});
    Object.assign(wrap.style,{maxHeight:'calc(100svh - 45px)',height:'calc(100svh - 45px)'});
  } else {
    Object.assign(panel.style,{left:'50%',top:'10%',transform:'translateX(-50%)',width:'80%',height:'auto',maxWidth:'1200px',maxHeight:'70%',borderRadius:'10px',border:'1px solid rgba(0,0,0,0.2)'});
    Object.assign(wrap.style,{maxHeight:'calc(70vh - 48px)',height:'auto'});
  }
}

function escapeHtml(value){ return String(value ?? '').replace(/[&<>"']/g, ch=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch])); }
function getWeatherSymbol(hour){
  const precip=hour.precipIn||0, rain=hour.rainIn||0, snow=hour.snowIn||0, temp=hour.temperatureF;
  if(snow>0.0127 || (precip>0.0127 && temp<=32)) return '❄';
  if(rain>0.0127 || precip>0.0127) return '☔';
  const h=new Date(hour.time).getHours();
  return (h>=7 && h<19) ? '☀' : '☁';
}
function windArrowSymbol(directionDeg){
  if(directionDeg==null || Number.isNaN(Number(directionDeg))) return null;
  const arrows=['↑','↗','→','↘','↓','↙','←','↖'];
  return arrows[Math.round((((Number(directionDeg)%360)+360)%360)/45)%8];
}
function formatWindArrow(directionDeg, windMph){
  const arrow=windArrowSymbol(directionDeg);
  if(!arrow) return { html:'N/A', text:'N/A' };
  const speed=Number(windMph)||0;
  const size=Math.max(13, Math.min(28, 13 + speed*0.55));
  const deg=Math.round(Number(directionDeg));
  return { html:`<span style="display:inline-block;font-size:${size.toFixed(0)}px;line-height:1" title="${deg}°">${arrow}</span>`, text:`${arrow} ${deg}°` };
}
function getSelectedWeatherDataColumn(hours){
  if(!hours?.length) return 0;
  if(lastClickedTime){
    const clicked=hours.findIndex(h=>h.time===lastClickedTime);
    if(clicked>=0) return clicked;
  }
  return findCurrentOrPreviousHourIndex(hours.map(h=>h.time));
}
function formatWeatherDataHeader(time, lineBreak='\n'){
  const d=new Date(time);
  const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const hr=d.getHours();
  const ap=hr>=12?'PM':'AM';
  const h12=(hr%12)||12;
  return `${days[d.getDay()]} ${d.getMonth()+1}/${d.getDate()}${lineBreak}${h12} ${ap}`;
}
function isWeatherDataNightHour(time, daily){
  const dayKey=String(time).substring(0,10);
  const day=(daily||[]).find(d=>d.date===dayKey);
  if(!day?.sunrise || !day?.sunset) return false;
  const ms=new Date(time).getTime();
  const sunriseMs=new Date(day.sunrise).getTime();
  const sunsetMs=new Date(day.sunset).getTime();
  if([ms,sunriseMs,sunsetMs].some(Number.isNaN)) return false;
  return ms < sunriseMs || ms >= sunsetMs;
}
function highlightWeatherDataColumn(table, col){
  if(!table || col==null) return;
  table.querySelectorAll('th,td').forEach(cell=>{
    cell.style.background = cell.dataset.baseBg || '';
    cell.style.color = cell.dataset.baseColor || '';
  });
  const th=table.querySelector(`.weather-col-header[data-col="${col}"]`);
  if(th){ th.style.background='#fef3c7'; th.style.color='#78350f'; }
  table.querySelectorAll(`td[data-col="${col}"]`).forEach(cell=>{
    cell.style.background='#fef3c7';
    cell.style.color='#78350f';
  });
}
function centerWeatherDataColumn(table, col){
  const wrap=$("dataTableWrap");
  const th=table?.querySelector(`.weather-col-header[data-col="${col}"]`);
  if(!wrap || !th) return;
  const left=th.offsetLeft - (wrap.clientWidth / 2) + (th.offsetWidth / 2);
  wrap.scrollTo({ left: Math.max(0, left), behavior: 'auto' });
}
function cleanClipboardCell(value){ return String(value ?? '').replace(/[\r\n]+/g, ' '); }
function getAqiSourceFootnote(dataset){
  const sources = dataset?.aqiMeta?.sources || [];
  if(sources.includes('AirNow') && sources.includes('OpenMeteo')) return 'AQI source: AirNow for current observed hour; OpenMeteo for forecast/model hours.';
  if(sources.includes('AirNow')) return 'AQI source: AirNow.';
  if(sources.includes('OpenMeteo')){
    return dataset?.aqiMeta?.fallbackReason
      ? 'AQI source: OpenMeteo. AirNow unavailable or stale.'
      : 'AQI source: OpenMeteo.';
  }
  return 'AQI source: No AQI data available for this forecast.';
}

function showWeatherData(){
  allowNaturalOrientation();
  const modal=ensureDataModal(); const inner=$("dataTableInner"); if(!inner) return;
  const ds=currentDataset; if(!ds||!ds.hourly){ showAlertDialog('No dataset loaded'); return; }
  const H=ds.hourly; const cols=H.map(h=>h.time);
  const fields=[
    { label:'Weather', html:h=>`<span style="font-size:18px;line-height:1">${getWeatherSymbol(h)}</span>`, copy:h=>getWeatherSymbol(h), align:'center' },
    { label:`Temp (${tempUnit()})`, html:h=>h.temperatureF!=null? displayTemp(h.temperatureF).toFixed(1):'N/A', copy:h=>h.temperatureF!=null? displayTemp(h.temperatureF).toFixed(1):'N/A', bg:h=>h.temperatureF!=null?TempColorBarPlugin.colorAtTemp(h.temperatureF):'', color:h=>h.temperatureF!=null?'#111827':'' },
    { label:`Feels Like (${tempUnit()})`, html:h=>h.apparentF!=null? displayTemp(h.apparentF).toFixed(1):'N/A', copy:h=>h.apparentF!=null? displayTemp(h.apparentF).toFixed(1):'N/A' },
    { label:'Chance (%)', html:h=>h.precipProb!=null? h.precipProb:'N/A', copy:h=>h.precipProb!=null? h.precipProb:'N/A' },
    { label:'AQI', html:h=>h.airQualityIndex!=null? Math.round(h.airQualityIndex):'N/A', copy:h=>h.airQualityIndex!=null? Math.round(h.airQualityIndex):'N/A', bg:h=>h.airQualityIndex!=null?getAqiHazardColor(h.airQualityIndex):'', color:h=>getAqiTextColor(h.airQualityIndex) },
    { label:'Precip (mm)', html:h=>h.precipIn!=null? h.precipIn.toFixed(1):'0.0', copy:h=>h.precipIn!=null? h.precipIn.toFixed(1):'0.0' },
    { label:'Rain (mm)', html:h=>h.rainIn!=null? h.rainIn.toFixed(1):'0.0', copy:h=>h.rainIn!=null? h.rainIn.toFixed(1):'0.0' },
    { label:'Snow (mm)', html:h=>h.snowIn!=null? h.snowIn.toFixed(1):'0.0', copy:h=>h.snowIn!=null? h.snowIn.toFixed(1):'0.0' },
    { label:'Precip Type', html:h=>escapeHtml(h.precipType??'none'), copy:h=>h.precipType??'none' },
    { label:`Wind (${windUnit()})`, html:h=>h.windMph!=null? displayWind(h.windMph).toFixed(1):'N/A', copy:h=>h.windMph!=null? displayWind(h.windMph).toFixed(1):'N/A' },
    { label:'Wind Dir', html:h=>formatWindArrow(h.windDir, h.windMph).html, copy:h=>formatWindArrow(h.windDir, h.windMph).text, align:'center' }
  ];
  // Add Copy button
  let html = `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:6px;flex-wrap:wrap"><div style="font-size:12px;opacity:0.82">${escapeHtml(getAqiSourceFootnote(ds))}</div><button id="copyWeatherDataBtn" style="padding:4px 12px;border-radius:5px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer;font-size:13px;">Copy Table</button></div>`;
  html += '<table id="weatherDataTable" style="border-collapse:collapse; font: 12px system-ui,Segoe UI,Roboto,sans-serif">';
  // Header row
  html += '<tr><th data-base-bg="#111827" data-base-color="#e5e7eb" style="position:sticky;left:0;background:#111827;color:#e5e7eb;padding:6px 8px;border:1px solid #374151">Metric</th>';
  cols.forEach((t, colIdx) => {
    const label=formatWeatherDataHeader(t, '<br>');
    const night=isWeatherDataNightHour(t, ds.daily);
    const bg=night ? '#e5e7eb' : '';
    const color=night ? '#111827' : '';
    html += `<th class="weather-col-header" data-col="${colIdx}" data-base-bg="${bg}" data-base-color="${color}" style="padding:6px 8px;border:1px solid #374151;white-space:nowrap;cursor:pointer;user-select:none;line-height:1.25;${bg?`background:${bg};`:''}${color?`color:${color};`:''}">${label}</th>`;
  });
  html += '</tr>';
  // Data rows
  fields.forEach(field => {
    html += `<tr>`;
    html += `<td data-base-bg="#111827" data-base-color="#e5e7eb" style="position:sticky;left:0;background:#111827;color:#e5e7eb;padding:6px 8px;border:1px solid #374151;font-weight:600">${field.label}</td>`;
    H.forEach((h, colIdx) => {
      const bg=field.bg?.(h)||'';
      const color=field.color?.(h)||'';
      const align=field.align||'right';
      const baseAttrs=`data-base-bg="${escapeHtml(bg)}" data-base-color="${escapeHtml(color)}"`;
      const style=`padding:6px 8px;border:1px solid #374151;text-align:${align};${bg?`background:${bg};`:''}${color?`color:${color};`:''}`;
      html += `<td data-col="${colIdx}" ${baseAttrs} style="${style}">${field.html(h)}</td>`;
    });
    html += '</tr>';
  });
  html += '</table>';
  inner.innerHTML = html;

  // Highlight column on any table cell click
  const table = inner.querySelector('#weatherDataTable');
  table?.addEventListener('click', function(e) {
    const cell = e.target.closest('[data-col]');
    if (!cell || !table.contains(cell)) return;
    const col=cell.getAttribute('data-col');
    highlightWeatherDataColumn(table, col);
  });
  const selectedCol=getSelectedWeatherDataColumn(H);
  highlightWeatherDataColumn(table, selectedCol);
  const nowBtn=$("weatherDataNowBtn");
  if(nowBtn) nowBtn.onclick=()=>{
    const nowCol=findCurrentOrPreviousHourIndex(H.map(h=>h.time));
    highlightWeatherDataColumn(table, nowCol);
    centerWeatherDataColumn(table, nowCol);
  };

  // Copy to clipboard button
  const copyBtn = inner.querySelector('#copyWeatherDataBtn');
  copyBtn?.addEventListener('click', function() {
    // Build tab-separated values for Excel
    let tsv = '';
    // Header row
    tsv += 'Metric\t' + cols.map(t => cleanClipboardCell(formatWeatherDataHeader(t))).join('\t') + '\n';
    // Data rows
    fields.forEach(field => {
      tsv += cleanClipboardCell(field.label) + '\t' + H.map(h => cleanClipboardCell(field.copy(h))).join('\t') + '\n';
    });
    // Copy to clipboard
    navigator.clipboard.writeText(tsv).then(() => {
      copyBtn.textContent = 'Copied!';
      setTimeout(()=>{ copyBtn.textContent = 'Copy Table'; }, 1200);
    }, () => {
      copyBtn.textContent = 'Failed';
      setTimeout(()=>{ copyBtn.textContent = 'Copy Table'; }, 1200);
    });
  });
  modal.style.display='block';
  applyWeatherDataModalLayout();
  requestAnimationFrame(()=>centerWeatherDataColumn(table, selectedCol));
}

// ---------- Compare Models dialog ----------
function ensureCompareModal(){
  if($("compareModal")) return $("compareModal");
  const modal=document.createElement('div'); modal.id='compareModal'; Object.assign(modal.style,{position:'fixed',inset:'0',background:'rgba(0,0,0,0.35)',display:'none',zIndex:'4000'});
  const panel=document.createElement('div'); panel.id='comparePanel'; Object.assign(panel.style,{position:'absolute',left:'50%',top:'10%',transform:'translateX(-50%)',width:'90%',maxWidth:'1200px',maxHeight:'75%',overflow:'hidden',background:isDark?'#0b1220':'#ffffff',color:isDark?'#e5e7eb':'#111827',border:'1px solid rgba(0,0,0,0.2)',borderRadius:'10px',boxShadow:'0 10px 30px rgba(0,0,0,0.35)'});
  const head=document.createElement('div'); Object.assign(head.style,{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'8px 12px',borderBottom:'1px solid rgba(0,0,0,0.15)'});
  head.innerHTML=`<div style="font-weight:600">Compare Weather Models</div>`;
  const close=document.createElement('button'); close.textContent='✕'; Object.assign(close.style,{border:'1px solid rgba(0,0,0,0.2)',borderRadius:'6px',background:'transparent',color:'inherit',cursor:'pointer',height:'28px',width:'32px'}); close.addEventListener('click', ()=> modal.style.display='none');
  head.appendChild(close);
  const wrap=document.createElement('div'); wrap.id='compareTableWrap'; Object.assign(wrap.style,{overflowX:'auto',overflowY:'auto',maxHeight:'calc(75vh - 48px)'});
  const inner=document.createElement('div'); inner.id='compareTableInner'; inner.style.padding='10px'; wrap.appendChild(inner);
  panel.appendChild(head); panel.appendChild(wrap); modal.appendChild(panel); document.body.appendChild(modal);
  modal.addEventListener('click', (e)=>{ if(e.target===modal) modal.style.display='none'; });
  return modal;
}

async function showCompareModels(){
  if(currentLocationLat==null || currentLocationLon==null){ await showAlertDialog('Load a location first.'); return; }
  allowNaturalOrientation();
  const modal=ensureCompareModal(); const inner=$("compareTableInner"); if(!inner) return;
  modal.style.display='block';
  inner.innerHTML='<div style="padding:20px;text-align:center;opacity:0.75">Loading model comparison…</div>';
  let apiData;
  try{ apiData = await fetchModelComparisonLive(currentLocationLat, currentLocationLon); }
  catch(e){ inner.innerHTML=`<div style="padding:20px;color:#ef4444">${escapeHtml(e?.message || 'Failed to load model comparison.')}</div>`; return; }
  const hourly = apiData.hourly || {};
  const times = hourly.time || [];
  const nowIdx = Math.max(0, findCurrentOrPreviousHourIndex(times));
  const endIdx = Math.min(times.length, nowIdx + 36); // next ~36 hours
  const headerBg = isDark ? '#111827' : '#f3f4f6';
  const cellBg = isDark ? '#0b1220' : '#ffffff';

  let html = `<div style="font-size:12px;opacity:0.8;margin-bottom:8px">Temperature (\u00B0F) and precipitation (mm) per hour across models. Precipitation cells are shaded light blue; the color deepens up to 5 mm.</div>`;
  html += `<table id="compareTable" style="border-collapse:collapse; font: 12px system-ui,Segoe UI,Roboto,sans-serif; width:100%">`;
  html += `<tr><th rowspan="2" style="position:sticky;left:0;background:${headerBg};padding:6px 8px;border:1px solid #374151">Time</th>`;
  WEATHER_MODEL_COMPARISON_OPTIONS.forEach(m=>{ html += `<th colspan="2" style="padding:6px 8px;border:1px solid #374151;text-align:center;background:${headerBg}">${escapeHtml(m.label)}</th>`; });
  html += '</tr><tr>';
  WEATHER_MODEL_COMPARISON_OPTIONS.forEach(()=>{ html += `<th style="padding:4px 8px;border:1px solid #374151;font-weight:400;background:${headerBg}">Temp</th><th style="padding:4px 8px;border:1px solid #374151;font-weight:400;background:${headerBg}">Precip</th>`; });
  html += '</tr>';

  for(let i=nowIdx; i<endIdx; i++){
    const t = times[i];
    html += `<tr><td style="position:sticky;left:0;background:${cellBg};padding:6px 8px;border:1px solid #374151;white-space:nowrap">${escapeHtml(formatWeatherDataHeader(t, ' '))}</td>`;
    WEATHER_MODEL_COMPARISON_OPTIONS.forEach(m=>{
      const tempArr = hourly[`temperature_2m_${m.value}`];
      const precipArr = hourly[`precipitation_${m.value}`];
      const tempC = tempArr ? tempArr[i] : null;
      const precip = precipArr ? precipArr[i] : null;
      const tempTxt = tempC!=null ? Math.round(tempC*9/5+32)+'\u00B0' : 'N/A';
      const precipTxt = precip!=null ? precip.toFixed(1) : 'N/A';
      const blueIntensity = precip>0 ? Math.min(1, precip/5) : 0;
      const precipStyle = blueIntensity ? `background:rgba(96,165,250,${(0.06 + blueIntensity * 0.24).toFixed(3)})` : '';
      html += `<td style="padding:6px 8px;border:1px solid #374151;text-align:center">${tempTxt}</td><td style="padding:6px 8px;border:1px solid #374151;text-align:center;${precipStyle}">${precipTxt}</td>`;
    });
    html += '</tr>';
  }
  html += '</table>';
  inner.innerHTML = html;
}

function showQuickListEditor(){
  allowNaturalOrientation();
  let locations=readSavedLocations().map(loc=>({...loc}));
  let editorDefault=readDefaultLocation();
  let modal=$("quickListEditorModal");
  if(!modal){
    modal=document.createElement('div');
    modal.id='quickListEditorModal';
    Object.assign(modal.style,{position:'fixed',inset:'0',background:'rgba(0,0,0,0.45)',display:'none',zIndex:'4500',padding:'16px',boxSizing:'border-box'});
    modal.innerHTML=`
      <div id="quickListEditorPanel" style="display:flex;flex-direction:column;margin:0 auto;width:min(920px,100%);height:calc(100vh - 32px);max-height:820px;overflow:hidden;background:${isDark?'#0b1220':'#ffffff'};color:${isDark?'#e5e7eb':'#111827'};border:1px solid rgba(0,0,0,0.25);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,0.35)">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid rgba(107,114,128,0.35)">
          <div style="font-weight:700">Edit Quick List</div>
          <button id="quickListClose" style="border:1px solid rgba(107,114,128,0.5);border-radius:6px;background:transparent;color:inherit;cursor:pointer;height:28px;width:32px">x</button>
        </div>
        <div style="padding:10px 12px;display:flex;gap:8px;flex-wrap:wrap;border-bottom:1px solid rgba(107,114,128,0.25)">
          <div style="display:flex;align-items:center;gap:8px;flex:1 1 100%">
            <button id="quickGpsDefaultStar" style="height:32px;border:0;background:transparent;color:#facc15;cursor:pointer;padding:0 10px;font-size:1.15rem" title="Use GPS location as default">☆</button>
            <span style="align-self:center;margin-right:8px">Use GPS location as default</span>
          </div>
          <div id="quickSortRow" style="display:flex;gap:6px;flex:1 1 100%;flex-wrap:nowrap">
            <button id="quickSortAlpha" style="height:32px;flex:1 1 0;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer;padding:0 6px;white-space:nowrap">Sort A-Z</button>
            <button id="quickSortWestEast" style="height:32px;flex:1 1 0;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer;padding:0 6px;white-space:nowrap">Sort W-E</button>
            <button id="quickSortNorthSouth" style="height:32px;flex:1 1 0;border-radius:6px;border:1px solid #374151;background:#1f2937;color:#e5e7eb;cursor:pointer;padding:0 6px;white-space:nowrap">Sort N-S</button>
          </div>
        </div>
        <div id="quickListRows" style="padding:10px 12px;overflow:auto;flex:1;min-height:0"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;padding:10px 12px;border-top:1px solid rgba(107,114,128,0.35);flex:0 0 auto;background:inherit">
          <button id="quickListCancel" style="height:34px;border-radius:6px;border:1px solid #374151;background:transparent;color:inherit;cursor:pointer;padding:0 14px">Cancel</button>
          <button id="quickListSave" style="height:34px;border-radius:6px;border:1px solid #2563eb;background:#2563eb;color:#fff;cursor:pointer;padding:0 14px">Save</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', e=>{ if(e.target===modal) modal.style.display='none'; });
  }
  const rows=$("quickListRows");
  let dragState=null;
  function isQuickListMobile(){ return window.matchMedia?.('(max-width: 760px), (pointer: coarse)')?.matches || window.innerWidth<=760; }
  function applyQuickListEditorLayout(){
    const modal=$("quickListEditorModal"), panel=$("quickListEditorPanel"), rowsEl=$("quickListRows");
    if(!modal || !panel || !rowsEl) return;
    const mobile=isQuickListMobile();
    if(mobile){
      Object.assign(modal.style,{padding:'0'});
      Object.assign(panel.style,{width:'100vw',height:'100svh',maxHeight:'none',borderRadius:'0',border:'0'});
      Object.assign(rowsEl.style,{padding:'8px 8px',overflowY:'auto',WebkitOverflowScrolling:'touch',touchAction:'pan-y'});
    } else {
      Object.assign(modal.style,{padding:'16px'});
      Object.assign(panel.style,{width:'min(920px,100%)',height:'calc(100vh - 32px)',maxHeight:'820px',borderRadius:'10px',border:'1px solid rgba(0,0,0,0.25)'});
      Object.assign(rowsEl.style,{padding:'10px 12px'});
    }
  }
  function isDefaultLoc(loc){ return editorDefault?.mode==='saved' && editorDefault.locationId===loc.id; }
  function updateGpsStar(){ const star=$("quickGpsDefaultStar"); if(star){ const active=editorDefault?.mode==='gps'; star.textContent=active?'★':'☆'; star.style.opacity=active?'1':'0.5'; star.setAttribute('aria-pressed', active?'true':'false'); } }
  function clearDropIndicators(){
    rows?.querySelectorAll('[data-index]').forEach(row=>{
      row.style.borderBottom='1px solid rgba(107,114,128,0.22)';
      row.style.boxShadow='none';
    });
  }
  function getDropIndex(clientY){
    const rowEls=[...rows.querySelectorAll('[data-index]')];
    if(!rowEls.length) return 0;
    for(const row of rowEls){
      const rect=row.getBoundingClientRect();
      if(clientY < rect.top + rect.height / 2) return Number(row.dataset.index);
    }
    return rowEls.length;
  }
  function showDropIndicator(dropIndex){
    clearDropIndicators();
    const rowEls=[...rows.querySelectorAll('[data-index]')];
    const color=isDark ? '#facc15' : '#2563eb';
    if(dropIndex >= rowEls.length){
      const last=rowEls[rowEls.length - 1];
      if(last) last.style.boxShadow=`inset 0 -3px 0 ${color}`;
      return;
    }
    const target=rowEls[dropIndex];
    if(target) target.style.boxShadow=`inset 0 3px 0 ${color}`;
  }
  function moveLocationToDrop(from, dropIndex){
    if(from<0 || from>=locations.length) return;
    let insertAt=Math.max(0, Math.min(dropIndex, locations.length));
    if(insertAt>from) insertAt--;
    if(insertAt===from) return;
    const [item]=locations.splice(from,1);
    locations.splice(insertAt,0,item);
  }
  function render(){
    if(!rows) return;
    applyQuickListEditorLayout();
    const mobile=isQuickListMobile();
    rows.textContent='';
    updateGpsStar();
    if(!locations.length){
      const empty=document.createElement('div');
      empty.textContent='No saved locations.';
      empty.style.opacity='0.75';
      rows.appendChild(empty);
      return;
    }
    locations.forEach((loc, index)=>{
      const row=document.createElement('div');
      row.dataset.index=String(index);
      Object.assign(row.style,{display:'grid',gridTemplateColumns:mobile?'26px minmax(0, 60%) minmax(44px, 1fr) 74px':'34px 1fr auto auto',gap:mobile?'4px':'8px',alignItems:'center',padding:'8px 0',borderBottom:'1px solid rgba(107,114,128,0.22)',boxShadow:'none',touchAction:'pan-y'});
      const star=document.createElement('button');
      const defaultLoc=isDefaultLoc(loc);
      star.textContent=defaultLoc?'★':'☆';
      star.title='Set as default location';
      Object.assign(star.style,{height:'30px',width:'24px',border:'0',background:'transparent',color:'#facc15',cursor:'pointer',fontSize:'1.15rem',opacity:defaultLoc?'1':'0.5',padding:'0',margin:'0'});
      star.addEventListener('click', ()=>{ editorDefault={mode:'saved',locationId:loc.id,name:loc.name,lat:loc.lat,lon:loc.lon,savedAt:new Date().toISOString()}; render(); });
      const input=document.createElement('input');
      input.value=loc.name;
      input.title=`${loc.lat.toFixed(4)}, ${loc.lon.toFixed(4)}`;
      Object.assign(input.style,{minWidth:'0',width:'100%',height:'30px',boxSizing:'border-box',borderRadius:'6px',border:'1px solid rgba(107,114,128,0.5)',padding:'0 8px',background:'#ffffff',color:'#111827'});
      input.addEventListener('input', ()=>{ locations[index].name=input.value; });
      const coords=document.createElement('div');
      coords.innerHTML=mobile ? `${loc.lat.toFixed(3)}<br>${loc.lon.toFixed(3)}` : `${loc.lat.toFixed(3)}, ${loc.lon.toFixed(3)}`;
      Object.assign(coords.style,{fontSize:mobile?'0.72rem':'0.78rem',opacity:'0.75',whiteSpace:mobile?'normal':'nowrap',lineHeight:'1.15'});
      const controls=document.createElement('div');
      Object.assign(controls.style,{display:'flex',gap:'4px',justifyContent:'flex-end'});
      [['Drag','drag'],['Delete','delete']].forEach(([label, action])=>{
        const b=document.createElement('button');
        b.textContent=action==='drag'?'☰':'🗑';
        b.title=label;
        Object.assign(b.style,{height:'30px',width:'32px',borderRadius:'6px',border:'1px solid #374151',background:action==='delete'?'#7f1d1d':'#1f2937',color:'#e5e7eb',cursor:action==='drag'?'grab':'pointer',touchAction:'none',fontSize:'1rem',padding:'0'});
        b.addEventListener('click', ()=>{
          if(action==='delete'){ locations.splice(index,1); render(); }
        });
        if(action==='drag'){
          b.addEventListener('pointerdown', e=>{
            e.preventDefault();
            b.setPointerCapture?.(e.pointerId);
            dragState={from:index,dropIndex:index,pointerId:e.pointerId};
            row.style.opacity='0.55';
            b.style.cursor='grabbing';
            showDropIndicator(index);
          });
          b.addEventListener('pointermove', e=>{
            if(!dragState || dragState.pointerId!==e.pointerId) return;
            const dropIndex=getDropIndex(e.clientY);
            dragState.dropIndex=dropIndex;
            showDropIndicator(dropIndex);
          });
          const endDrag=e=>{
            if(dragState?.pointerId===e.pointerId){
              moveLocationToDrop(dragState.from, dragState.dropIndex);
              dragState=null;
              b.style.cursor='grab';
              clearDropIndicators();
              render();
            }
          };
          b.addEventListener('pointerup', endDrag);
          b.addEventListener('pointercancel', endDrag);
        }
        controls.appendChild(b);
      });
      row.appendChild(star);
      row.appendChild(input);
      row.appendChild(coords);
      row.appendChild(controls);
      rows.appendChild(row);
    });
  }
  $("quickListClose").onclick=() => { modal.style.display='none'; };
  $("quickListCancel").onclick=() => { modal.style.display='none'; };
  $("quickGpsDefaultStar").onclick=() => { editorDefault={mode:'gps',savedAt:new Date().toISOString()}; render(); };
  $("quickSortAlpha").onclick=() => { locations.sort((a,b)=>a.name.localeCompare(b.name)); render(); };
  $("quickSortWestEast").onclick=() => { locations.sort((a,b)=>a.lon-b.lon); render(); };
  $("quickSortNorthSouth").onclick=() => { locations.sort((a,b)=>b.lat-a.lat); render(); };
  $("quickListSave").onclick=() => {
    const cleaned=locations.map(normalizeLocation).filter(Boolean);
    writeSavedLocations(cleaned);
    if(editorDefault?.mode==='gps') writeDefaultLocation({...editorDefault,savedAt:new Date().toISOString()});
    else if(editorDefault?.mode==='saved' && editorDefault.locationId && cleaned.some(loc=>loc.id===editorDefault.locationId)){
      const loc=cleaned.find(item=>item.id===editorDefault.locationId);
      writeDefaultLocation({mode:'saved',locationId:loc.id,name:loc.name,lat:loc.lat,lon:loc.lon,savedAt:new Date().toISOString()});
    } else {
      const def=readDefaultLocation();
      if(def?.mode==='saved' && def.locationId && !cleaned.some(loc=>loc.id===def.locationId)) clearDefaultLocation();
    }
    populateQuickSelectSorted();
    syncGpsDefaultCheckbox();
    modal.style.display='none';
  };
  render();
  applyQuickListEditorLayout();
  modal.style.display='block';
}

// ---------- Range button label helper ----------
function updateRangeButtonLabel(){
  const btn = $('rangeToggle');
  if(!btn) return;
  if(pastDays === 0){
    const rangeState = RANGE_STATES[rangeIndex];
    let label;
    if(rangeState === 24) label = 'Range: 24h';
    else if(rangeState === 72) label = 'Range: 3d';
    else if(rangeState === 168) label = 'Range: 7d';
    else if(rangeState === 'max') label = 'Range: 15d';
    else label = `Range: ${rangeState}h`;
    btn.textContent = label;
    btn.setAttribute('title', `${label} | Shift-click or long-press for history`);
  } else {
    btn.textContent = `Range: -${pastDays}d`;
    btn.setAttribute('title', `${pastDays}d History | Shift-click or long-press to cycle (0 → 3 → 7 → 14 days)`);
  }
}

// ---------- Long-press handler for Range button ----------
function setupRangeButtonLongPress(){
  const btn = $('rangeToggle');
  if(!btn) return;
  
  let pressTimer = null;
  let isLongPress = false;
  
  function startPress(){
    isLongPress = false;
    pressTimer = setTimeout(()=>{
      isLongPress = true;
      handlePastDaysCycle();
    }, 500);
  }
  
  function endPress(){
    if(pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  }
  
  async function handlePastDaysCycle(){
    const nextIndex = (PAST_DAYS_CYCLE.indexOf(pastDays) + 1) % PAST_DAYS_CYCLE.length;
    pastDays = PAST_DAYS_CYCLE[nextIndex];
    try{
      const data = await loadWeatherData(currentCityName, currentLocationLat, currentLocationLon, pastDays);
      buildChart(data);
      updateRangeButtonLabel();
    }catch(e){ console.error('Failed to load past data:', e); }
  }
  btn.addEventListener('touchstart', startPress, { passive: true });
  btn.addEventListener('touchend', endPress, { passive: true });
  btn.addEventListener('mousedown', startPress, false);
  btn.addEventListener('mouseup', endPress, false);
  btn.addEventListener('click', (evt)=>{
    if(isLongPress) return;
    if(evt.shiftKey){
      handlePastDaysCycle();
    } else {
      toggleRange(evt);
    }
  }, false);
}

// ---------- Other UI wiring ----------
function toggleTheme(){ isDark=!isDark; localStorage.setItem('PEVcast-dark-mode', JSON.stringify(isDark)); document.body.classList.toggle('dark', isDark); document.body.classList.toggle('light', !isDark); updateChromeForTheme(); if(currentDataset) buildChart(currentDataset); updateVersionChip(); }
function toggleWindSpeedLine(){ WIND_SPEED_LINE_ENABLED=!WIND_SPEED_LINE_ENABLED; localStorage.setItem(WIND_SPEED_LINE_STORAGE_KEY, JSON.stringify(WIND_SPEED_LINE_ENABLED)); WIND_DISPLAY_MODE=WIND_SPEED_LINE_ENABLED?'line':'off'; if(currentDataset) buildChart(currentDataset); }
async function toggleAirQualityIndex(){ AIR_QUALITY_INDEX_ENABLED=!AIR_QUALITY_INDEX_ENABLED; localStorage.setItem(AIR_QUALITY_INDEX_STORAGE_KEY, JSON.stringify(AIR_QUALITY_INDEX_ENABLED)); if(!currentDataset) return; if(AIR_QUALITY_INDEX_ENABLED && currentLocationLat!=null && currentLocationLon!=null && !currentDataset.hourly?.some(h=>h.airQualityIndex!=null) && !TEST_MODE_ENABLED){ try{ const data=await loadWeatherData(currentCityName || $('cityTitle')?.textContent || 'Current Location', currentLocationLat, currentLocationLon, pastDays); currentDataset=data; buildChart(data); return; }catch(e){ console.warn('Failed to reload AQI data:', e); await showAlertDialog('Air Quality Index was enabled, but AQI data could not be loaded right now.'); } } buildChart(currentDataset); }
async function setWeatherModel(value){
  if(!WEATHER_MODEL_OPTIONS.some(o=>o.value===value) || value===WEATHER_MODEL) return;
  WEATHER_MODEL = value;
  localStorage.setItem(WEATHER_MODEL_STORAGE_KEY, value);
  if(TEST_MODE_ENABLED || currentLocationLat==null || currentLocationLon==null) return;
  try{
    const data = await loadWeatherData(currentCityName || $('cityTitle')?.textContent || 'Current Location', currentLocationLat, currentLocationLon, pastDays);
    currentDataset = data; buildChart(data);
  }catch(e){ console.warn('Failed to reload forecast for selected model:', e); await showAlertDialog(e?.message || 'Failed to load forecast for the selected weather model.'); }
}
function toggleTestMode(){ TEST_MODE_ENABLED=!TEST_MODE_ENABLED; const el=$("testModeBanner"); if(el) el.classList.toggle('hidden', !TEST_MODE_ENABLED); const fallback=readSavedLocations()[0] || normalizeLocation({name:'Moon Township, PA', ...QUICK_SELECT_CITIES['Moon Township, PA']}); const name=currentCityName||fallback.name; const coords=(currentLocationLat!=null&&currentLocationLon!=null)?{lat:currentLocationLat,lon:currentLocationLon}:fallback; loadCityByName(name, coords).catch(e=> showAlertDialog(e?.message||'Failed to load in Test Mode.')); updateVersionChip(); }
function toggleRange(){
  pastDays = 0;
  LAYOUT_MODE = 'fit'; updateLayoutButtonLabel(); const mLay=$('mLayout'); if(mLay) mLay.checked=false;
  rangeIndex=(rangeIndex+1)%RANGE_STATES.length; if(currentDataset){ try{ updateRangeButtonLabel(); buildChart(currentDataset); }catch{ buildChart(currentDataset);} }
  saveVisibleRangeAsDefault(); // auto-persist range on every change
}
function toggleLayout(){ LAYOUT_MODE = (LAYOUT_MODE==='fit')?'scroll':'fit'; updateLayoutButtonLabel(); if(currentDataset) buildChart(currentDataset); }
function updateLayoutButtonLabel(){ const btn = $('layoutToggle'); if(btn) btn.textContent = (LAYOUT_MODE==='scroll') ? 'Layout: Scroll' : 'Layout: Fit'; }
function updateChartHeightButtonLabel(){ const btn=$('mChartHeight'); if(btn) btn.textContent=`Chart Height: ${CHART_HEIGHT_MODE}`; }
function updateUnitsToggleLabel(){ const btn=$('mUnitsToggle'); if(btn) btn.textContent=UNITS_METRIC ? 'Units shown as: °C / kph' : 'Units shown as: °F / mph'; }
function toggleChartHeight(){
  const idx=CHART_HEIGHT_MODES.indexOf(CHART_HEIGHT_MODE);
  CHART_HEIGHT_MODE=CHART_HEIGHT_MODES[(idx+1)%CHART_HEIGHT_MODES.length] || 'Tall';
  localStorage.setItem(CHART_HEIGHT_STORAGE_KEY, CHART_HEIGHT_MODE);
  updateChartHeightButtonLabel();
  applyChartContainerHeight();
  if(currentDataset) buildChart(currentDataset);
  else if(chart?.data?.labels){ applyLayout(chart.data.labels); resizeChartForCurrentLayout(); StickyYAxisOverlay.render(chart); }
}
function toggleApparent(){ APPARENT_OVERLAY_ENABLED = !APPARENT_OVERLAY_ENABLED; localStorage.setItem(FEELS_LIKE_LINE_STORAGE_KEY, JSON.stringify(APPARENT_OVERLAY_ENABLED)); if(currentDataset) buildChart(currentDataset); }
function toggleHourlyTempLabels(){ HOURLY_TEMP_LABELS_ENABLED = !HOURLY_TEMP_LABELS_ENABLED; localStorage.setItem(HOURLY_TEMP_LABELS_STORAGE_KEY, JSON.stringify(HOURLY_TEMP_LABELS_ENABLED)); if(currentDataset) buildChart(currentDataset); }
function toggleMetricUnits(){ UNITS_METRIC = !UNITS_METRIC; localStorage.setItem(UNITS_STORAGE_KEY, UNITS_METRIC ? 'metric' : 'imperial'); updateUnitsToggleLabel(); if(currentDataset) buildChart(currentDataset); }
function updateScrollScaleVisibility(){ }
function scrollToClickedPoint(){ if(lastClickedIndex==null) return; requestAnimationFrame(()=>{ const scroller=$('chartScroll'); if(!chart||!scroller) return; const px=chart.scales?.x?.getPixelForValue(lastClickedIndex); if(px==null||isNaN(px)) return; scroller.scrollLeft=px-scroller.clientWidth/2; }); }
function ensureScrollScaleSlider(){ const slider=$("mainScrollScale"); const valueSpan=$("mainScrollScaleValue"); if(!slider) return; if(valueSpan && !valueSpan.textContent) valueSpan.textContent='24h'; slider.addEventListener('input', ()=>{ const totalVisibleHours=parseInt(slider.dataset.visibleHoursTotal || '', 10) || chart?.data?.labels?.length || parseInt(slider.max, 10) || 24; const maxVisibleHours=getVisibleHoursBounds(totalVisibleHours).maxHours; const desiredVisibleHours=getVisibleHoursFromStopIndex(parseFloat(slider.value), totalVisibleHours); SELECTED_VISIBLE_HOURS=desiredVisibleHours; setVisibleHoursSliderValue(slider, desiredVisibleHours, totalVisibleHours); updateVisibleHoursDisplay(valueSpan, desiredVisibleHours, maxVisibleHours); const wantsFit=desiredVisibleHours >= maxVisibleHours; if(wantsFit){ LAYOUT_MODE='fit'; updateLayoutButtonLabel(); const mLay=$("mLayout"); if(mLay) mLay.checked=false; } else if(LAYOUT_MODE==='fit'){ LAYOUT_MODE='scroll'; updateLayoutButtonLabel(); const mLay=$("mLayout"); if(mLay) mLay.checked=true; }
    const scroller=$('chartScroll'); const pxPerHour=56;
    if(scroller){ LAYOUT_SCROLL_SCALE=getScaleForVisibleHours(desiredVisibleHours, scroller.clientWidth, pxPerHour); }
    if(currentDataset){ buildChart(currentDataset); scrollToClickedPoint(); }
    saveVisibleRangeAsDefault(); // auto-persist visible range on every change
  }); updateScrollScaleVisibility(); }

function openChartCompare(){
  if(!currentDataset || !Array.isArray(currentDataset.hourly) || currentDataset.hourly.length === 0){
    showAlertDialog('Load a forecast before opening Chart Compare.');
    return;
  }
  const hourly = currentDataset.hourly.map(h => ({
    time: h.time,
    temperatureF: h.temperatureF ?? null,
    precipProb: h.precipProb ?? null,
    rainMm: h.rainIn ?? 0,
    precipitationMm: h.precipIn ?? 0
  }));
  const payload = {
    cityName: currentCityName || $('cityTitle')?.textContent || 'Current forecast',
    latitude: currentLocationLat,
    longitude: currentLocationLon,
    generatedAt: new Date().toISOString(),
    hourly,
    daily: (currentDataset.daily || []).map(d => ({
      date: d.date,
      sunrise: d.sunrise,
      sunset: d.sunset
    }))
  };
  try{
    sessionStorage.setItem('PEVcast.chartCompare.dataset', JSON.stringify(payload));
    window.location.href = 'chart-compare.html';
  }catch(e){
    console.error(e);
    showAlertDialog('Unable to open Chart Compare. The forecast dataset could not be saved in this browser session.');
  }
}

function lonToWebMercatorX(lon){
  return Number(lon) * 20037508.34 / 180;
}
function latToWebMercatorY(lat){
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, Number(lat)));
  return Math.log(Math.tan((90 + clamped) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180;
}
function buildAirNowMapUrl(lat, lon){
  const x = lonToWebMercatorX(lon);
  const y = latToWebMercatorY(lat);
  const buffer = 80000;
  const params = new URLSearchParams({
    showgreencontours: 'false',
    xmin: String(x - buffer),
    xmax: String(x + buffer),
    ymin: String(y - buffer),
    ymax: String(y + buffer)
  });
  return `https://gispub.epa.gov/airnow/?${params.toString()}`;
}
function openAirNowMap(){
  if(currentLocationLat == null || currentLocationLon == null){
    showAlertDialog('Please select a location first.');
    return;
  }
  window.open(buildAirNowMapUrl(currentLocationLat, currentLocationLon), '_blank', 'noopener,noreferrer');
}
async function loadCityByName(cityName, coords){ try{ lastClickedIndex=null; lastClickedTime=null; const data=await loadWeatherData(cityName, coords.lat, coords.lon, pastDays); currentCityName=cityName; currentLocationLat=coords.lat; currentLocationLon=coords.lon; setCityTitle(cityName); const host=$("statusLine"); const sv = host ? host.querySelector('.summary-value') : null; if (sv){ sv.textContent = "Click a point on the chart..."; } currentDataset=data; buildChart(data); } catch(e){ console.error(e); await showAlertDialog(e?.message || 'Failed to load weather data.'); } }
async function handleQuickSelectChange(){
  const qs=$("quickSelect"); const id=qs?qs.value:null; if(!id) return;
  if(id.startsWith('recent:')){
    const loc=readRecentSearches()[parseInt(id.slice(7),10)];
    if(!loc) return;
    await loadCityByName(loc.name,loc); if(qs) qs.value=''; return;
  }
  const loc=findSavedLocationById(id); if(!loc) return;
  await loadCityByName(loc.name,loc); if(qs) qs.value='';
}

// ---------- Button Container (holds Range + Menu side-by-side) ----------
function ensureButtonContainer(){ if(document.getElementById('btnContainer')) return; const c=document.createElement('div'); c.id='btnContainer'; Object.assign(c.style,{position:'fixed',right:'6px',top:'12px',zIndex:'3000',display:'flex',gap:'8px',alignItems:'center'}); document.body.appendChild(c); }

function ensureRangeButton(){ const btn=$("rangeToggle"); if(!btn || btn.parentElement?.id==='btnContainer') return; ensureButtonContainer(); const container=document.getElementById('btnContainer'); Object.assign(btn.style,{position:'static',height:'34px',minHeight:'34px',boxSizing:'border-box',borderRadius:'6px',border:'1px solid rgba(255,255,255,0.18)',background:'rgba(31,41,55,0.75)',color:'#f9fafb',padding:'0 10px',cursor:'pointer',backdropFilter:'blur(6px)',fontSize:'0.85rem'}); container.appendChild(btn); }


// ---------- Reverse Geocoding ----------
function isValidCoordinate(lat, lon){
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}
function reverseGeocodeCacheKey(lat, lon){ return `city-first-zipfix:${Number(lat).toFixed(4)},${Number(lon).toFixed(4)}`; }
function readReverseGeocodeCache(){
  const raw=readStoredJson(REVERSE_GEOCODE_CACHE_STORAGE_KEY);
  return raw && typeof raw==='object' && !Array.isArray(raw) ? raw : {};
}
function writeReverseGeocodeCache(cache){ writeStoredJson(REVERSE_GEOCODE_CACHE_STORAGE_KEY, cache || {}); }
function uniqueTruthy(parts){ return parts.filter(Boolean).filter((value, index, arr)=>arr.indexOf(value)===index); }
function correctReverseGeocodePostal({lat, lon, city, postal}){
  const cityText=String(city||'').toLowerCase();
  const isKnownMoonArea=/moon|moon twp|moon township|carnot|coraopolis/.test(cityText);
  const nearMoon=Math.abs(Number(lat)-40.520) <= 0.035 && Math.abs(Number(lon)-(-80.241)) <= 0.045;
  if(nearMoon && isKnownMoonArea) return '15108';
  return postal || null;
}
function buildReverseGeocodeLabel({lat, lon, street, city, state, postal}){
  const place=city || street || null;
  postal=correctReverseGeocodePostal({lat, lon, city:place, postal});
  const region=uniqueTruthy([state, postal]).join(' ');
  if(place && region) return `${place}, ${region}`;
  if(place) return place;
  return null;
}
function formatBigDataCloudReverseGeocode(j, lat, lon){
  const info=[...(j?.localityInfo?.informative||[]), ...(j?.localityInfo?.administrative||[])];
  const streetRec=info.find(item=>{
    const type=String(item?.type||item?.description||'').toLowerCase();
    return type.includes('street') || type.includes('road') || type.includes('route') || type.includes('neighbourhood') || type.includes('neighborhood');
  });
  return buildReverseGeocodeLabel({
    lat, lon,
    street: streetRec?.name || j?.road || j?.street || j?.streetName || j?.thoroughfare || null,
    city: j?.city || j?.locality || null,
    state: j?.principalSubdivisionCode?.replace(/^[A-Z]+-/,'') || j?.principalSubdivision || j?.countryCode || null,
    postal: j?.postcode || j?.postalCode || j?.zipcode || j?.zipCode || null
  });
}
function formatNominatimReverseGeocode(j, lat, lon){
  const a=j?.address || {};
  return buildReverseGeocodeLabel({
    lat, lon,
    street: a.road || a.pedestrian || a.footway || a.path || a.cycleway || a.neighbourhood || a.neighborhood || null,
    city: a.city || a.town || a.village || a.hamlet || a.municipality || a.suburb || a.county || null,
    state: a.state || a.region || null,
    postal: a.postcode || null
  });
}
async function reverseGeocode(lat, lon){
  lat=Number(lat); lon=Number(lon);
  if(!isValidCoordinate(lat, lon)){
    console.warn('[ReverseGeocode] Skipping lookup: invalid coordinates', {lat, lon});
    return null;
  }
  const lookupLat=Number(lat.toFixed(6));
  const lookupLon=Number(lon.toFixed(6));
  const cacheKey=reverseGeocodeCacheKey(lat, lon);
  const cache=readReverseGeocodeCache();
  if(cache[cacheKey]?.label) return cache[cacheKey].label;

  try{
    const params=new URLSearchParams({latitude:String(lookupLat), longitude:String(lookupLon), localityLanguage:'en'});
    const res=await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${params}`);
    if(res.ok){
      const label=formatBigDataCloudReverseGeocode(await res.json(), lat, lon);
      if(label){ cache[cacheKey]={label, provider:'bigdatacloud', savedAt:new Date().toISOString()}; writeReverseGeocodeCache(cache); return label; }
      console.warn('[ReverseGeocode] BigDataCloud returned no usable label.');
    } else {
      console.warn(`[ReverseGeocode] BigDataCloud failed: ${res.status} ${res.statusText}`);
    }
  }catch(e){
    console.warn('[ReverseGeocode] BigDataCloud request failed:', e);
  }

  try{
    const params=new URLSearchParams({format:'jsonv2', lat:String(lookupLat), lon:String(lookupLon), addressdetails:'1', zoom:'18', 'accept-language':'en'});
    const res=await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {headers:{Accept:'application/json'}});
    if(res.ok){
      const label=formatNominatimReverseGeocode(await res.json(), lat, lon);
      if(label){ cache[cacheKey]={label, provider:'nominatim', savedAt:new Date().toISOString()}; writeReverseGeocodeCache(cache); return label; }
      console.warn('[ReverseGeocode] Nominatim returned no usable label.');
    } else {
      console.warn(`[ReverseGeocode] Nominatim failed: ${res.status} ${res.statusText}`);
    }
  }catch(e){
    console.warn('[ReverseGeocode] Nominatim request failed:', e);
  }
  return null;
}

// ---------- Quick Select + GPS ----------
function populateQuickSelectSorted(){
  const select=$("quickSelect"); if(!select) return;
  while(select.children.length > 1) select.lastElementChild.remove();
  const recent=readRecentSearches();
  if(recent.length){
    const grp=document.createElement('optgroup'); grp.label='Recent';
    recent.forEach((loc,i)=>{ const opt=document.createElement('option'); opt.value=`recent:${i}`; opt.textContent=loc.name; grp.appendChild(opt); });
    select.appendChild(grp);
  }
  const savedGrp=document.createElement('optgroup'); savedGrp.label='Saved';
  for(const loc of readSavedLocations()){ const opt=document.createElement('option'); opt.value=loc.id; opt.textContent=loc.name; savedGrp.appendChild(opt); }
  select.appendChild(savedGrp);
}

function ensureGPSButton(){
  const qs=$("quickSelect");
  if(!qs || $("gpsBtn")) return;
  const btn=document.createElement('button');
  btn.id='gpsBtn';
  btn.title='Use device location';
  btn.setAttribute('aria-label', 'Use device location');
  btn.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 2.5a7.5 7.5 0 0 0-7.5 7.5c0 5.43 7.5 12 7.5 12s7.5-6.57 7.5-12A7.5 7.5 0 0 0 12 2.5Zm0 10.5a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z"/></svg>';
  btn.style.height='34px';
  btn.style.minHeight='34px';
  btn.style.boxSizing='border-box';
  btn.style.display='inline-flex';
  btn.style.alignItems='center';
  btn.style.justifyContent='center';
  btn.style.padding='0 9px';
  btn.style.borderRadius='6px';
  btn.style.cursor='pointer';
  qs.insertAdjacentElement('afterend', btn);
  updateChromeForTheme();
  btn.addEventListener('click', async()=>{
    try{
      showLocationLoading('Resolving GPS location...');
      await loadGpsLocation(false);
    }catch(err){
      if(!isGpsCancelError(err)) await showAlertDialog('Unable to get location: '+(err?.message||'Unknown error'));
    }finally{
      hideLocationLoading();
    }
  });
}

// ---------- Version chip (Test Mode) ----------
function updateVersionChip(){
  let chip = document.getElementById('versionChip');
  if(!chip){ chip=document.createElement('div'); chip.id='versionChip'; Object.assign(chip.style,{position:'fixed',right:'14px',bottom:'14px',zIndex:'1100',padding:'4px 8px',borderRadius:'6px',font:'12px system-ui,Segoe UI,Roboto,sans-serif',border:'1px solid rgba(0,0,0,0.2)'}); document.body.appendChild(chip); }
  chip.textContent = `v ${window.APP_VERSION || '?.?.?'}${TEST_MODE_ENABLED?' • Test Mode':''}`;
  if(TEST_MODE_ENABLED){ chip.style.display='block'; chip.style.background = isDark ? 'rgba(31,41,55,0.85)' : 'rgba(255,255,255,0.95)'; chip.style.color = isDark ? '#e5e7eb' : '#111827'; }
  else { chip.style.display='none'; }
}

// ======= Update Checking =======
let latestVersionData = null;
let updateAvailable = false;
let swRegistration = null;

async function checkForUpdates(){
  try {
    console.log('[Update] Checking for updates...');
    // Force the browser to re-fetch sw.js immediately instead of waiting for its own update schedule
    if (swRegistration) {
      try{ await swRegistration.update(); }catch(e){ console.warn('[Update] Service worker update check failed:', e); }
    }
    const response = await fetch('./version.json?cache_bust=' + Date.now(), { cache: 'no-store' });
    if (!response.ok) throw new Error('Failed to fetch version info');
    
    latestVersionData = await response.json();
    const current = window.FILE_VERSIONS || {};
    const latest = latestVersionData;
    const isNewer = ['html', 'css', 'js'].some(key => latest[key] && latest[key] !== current[key]);
    
    console.log(`[Update] Current: ${JSON.stringify(current)}, Latest: ${JSON.stringify(latest)}`);
    
    if (isNewer) {
      updateAvailable = true;
      showUpdateBanner();
      console.log('[Update] Update available!');
      return true;
    } else {
      console.log('[Update] Already on latest version');
      await showAlertDialog(`PEVcast is already up to date (v${current.js || '?.?.?'}).`);
      return false;
    }
  } catch (e) {
    console.error('[Update] Check failed:', e);
    await showAlertDialog('Failed to check for updates. Please try again.');
    return false;
  }
}

function showUpdateBanner(){
  const banner = $("updateBanner");
  if (banner) {
    banner.classList.remove('hidden');
    const span = banner.querySelector('span');
    if (span && latestVersionData?.js) span.textContent = `A new version of PEVcast is available (v${latestVersionData.js}).`;
    console.log('[Update] Showing update banner');
  }
}

function hideUpdateBanner(){
  const banner = $("updateBanner");
  if (banner) {
    banner.classList.add('hidden');
  }
}

function reloadForUpdate(){
  console.log('[Update] Reloading for update...');
  if(!swRegistration){
    window.location.reload();
    return;
  }
  const waitForWaitingWorker = () => {
    if(swRegistration.waiting) return Promise.resolve(swRegistration.waiting);
    return new Promise((resolve, reject)=>{
      const timeout = setTimeout(()=>{
        cleanup();
        reject(new Error('Timed out waiting for the updated service worker.'));
      }, 15000);
      const cleanup = () => {
        clearTimeout(timeout);
        swRegistration.removeEventListener('updatefound', onUpdateFound);
      };
      const onUpdateFound = () => {
        const installingWorker = swRegistration.installing;
        if(!installingWorker) return;
        installingWorker.addEventListener('statechange', () => {
          if(installingWorker.state === 'installed' && swRegistration.waiting){
            cleanup();
            resolve(swRegistration.waiting);
          }
        });
      };
      swRegistration.addEventListener('updatefound', onUpdateFound);
      onUpdateFound();
    });
  };

  swRegistration.update()
    .then(()=>waitForWaitingWorker())
    .then(waitingWorker=>{
      if(!waitingWorker){
        window.location.reload();
        return;
      }
      return new Promise(resolve=>{
        navigator.serviceWorker.addEventListener('controllerchange', ()=>resolve(), { once:true });
        waitingWorker.postMessage({ type:'SKIP_WAITING' });
      }).then(()=>window.location.reload());
    })
    .catch(e=>{
      console.warn('[Update] Failed to activate updated service worker before reload:', e);
      window.location.reload();
    });
}

function getMoonTownshipFallback(){
  return normalizeLocation({name:'Moon Township, PA', ...QUICK_SELECT_CITIES['Moon Township, PA']});
}
async function loadMoonTownshipFallback(){
  const moon=getMoonTownshipFallback();
  if(moon){ await loadCityByName(moon.name, moon); updateRangeButtonLabel(); }
}
async function loadStartupGpsWithRetry(saveAsDefault=true){
  while(true){
    try{
      showLocationLoading('Resolving GPS location...');
      await loadGpsLocation(saveAsDefault);
      updateRangeButtonLabel();
      return true;
    }catch(e){
      console.warn('[Locations] Startup GPS failed:', e);
      if(isGpsCancelError(e)) return false;
      const timedOut=isGpsTimeoutError(e);
      hideLocationLoading();
      if(timedOut && await showConfirmDialog('GPS location timed out. Do you want to try again?', {title:'GPS Timeout'})) continue;
      if(!timedOut) await showAlertDialog('Unable to get GPS location: '+(e?.message||'Unknown error'));
      return false;
    }finally{
      hideLocationLoading();
    }
  }
}
async function loadInitialLocation(){
  readSavedLocations();
  const def=readDefaultLocation();
  if(def?.mode==='saved'){
    const saved=def.locationId ? findSavedLocationById(def.locationId) : null;
    const snapshot=normalizeLocation(def);
    const loc=saved || snapshot;
    if(loc){ await loadCityByName(loc.name, loc); updateRangeButtonLabel(); return; }
  }
  if(def?.mode==='gps'){
    const snapshot=normalizeLocation(def);
    if(snapshot){ await loadCityByName(snapshot.name, snapshot); updateRangeButtonLabel(); return; }
  }
  await loadMoonTownshipFallback();
}

// ---------- Boot ----------
window.addEventListener('DOMContentLoaded', async ()=>{
  // Apply initial theme classes based on localStorage value
  document.body.classList.toggle('dark', isDark);
  document.body.classList.toggle('light', !isDark);
  
  // Register service worker for PWA support (offline app shell caching)
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then(registration => {
        console.log('[PWA] Service worker registered:', registration);
        swRegistration = registration;
      })
      .catch(error => {
        console.warn('[PWA] Service worker registration failed:', error);
      });
  } else {
    console.info('[PWA] Service workers not supported in this browser');
  }
  
  try { const elJs=$("ver-js"); if(elJs) elJs.textContent = `app.js v7.12.98`; } catch(e){ console.warn(e); }
  
  initRideModeToggle();
  ensureRangeButton(); ensureAppMenu(); installAndroidBackButtonGuard(); ensureRadarButton(); reserveRightHeaderSpace(); dedupeHeaderControls(); updateChromeForTheme(); updateVersionChip(); ensureScrollScaleSlider(); updateLayoutButtonLabel();
  populateQuickSelectSorted(); ensureGPSButton(); initCityTitleTooltip(); initLocationSearch();
  // Apply saved UI defaults (range & visible hours) if present
  try{ applyDefaultUISettings(); updateRangeButtonLabel(); }catch(e){ console.warn('Failed to apply default UI settings', e); }
  
  // Setup update banner button handlers
  $("updateReloadBtn")?.addEventListener("click", reloadForUpdate);
  $("updateDismissBtn")?.addEventListener("click", hideUpdateBanner);

  $("quickSelect")?.addEventListener("change", handleQuickSelectChange);
  $("themeToggle")?.addEventListener("click", toggleTheme);
  $("testModeToggle")?.addEventListener("click", toggleTestMode);
  setupRangeButtonLongPress();
  $("rangeToggle")?.setAttribute('title', 'Range: 24h | Long-press for history');
  $("layoutToggle")?.addEventListener("click", toggleLayout);
  $("chartCompareBtn")?.addEventListener("click", openChartCompare);
  $("skyDiffBtn")?.addEventListener("click", ()=>{ window.open('https://bsacheri.github.io/FreeWeatherAPICompare/', '_blank', 'noopener,noreferrer'); });
  $("skyDiff2Btn")?.addEventListener("click", ()=>{ window.open('https://bsacheri.github.io/SkyDiff2/', '_blank', 'noopener,noreferrer'); });
  $("airNowBtn")?.addEventListener("click", openAirNowMap);
  $("snapshotBtn")?.addEventListener("click", ()=> showSnapshotScopeDialog());

  try{
    await loadInitialLocation();
  }catch(e){ console.error(e); await showAlertDialog(e?.message||'Failed to load initial data.'); }

  window.addEventListener('resize', ()=>{ if(chart?.data?.labels?.length){ try{ applyLayout(chart.data.labels); resizeChartForCurrentLayout(); DomColorBar.render(chart); SeparateColorBar.render(chart); StickyYAxisOverlay.render(chart);}catch{} } });
});

// ======= About Dialog =======
function formatRevisionMarkdownInline(text){
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code style="background:rgba(127,127,127,0.16);padding:1px 4px;border-radius:4px">$1</code>');
}
function renderRevisionMarkdown(markdown){
  const lines=String(markdown||'').replace(/\r\n/g, '\n').split('\n');
  const html=[];
  let inList=false;
  function closeList(){ if(inList){ html.push('</ul>'); inList=false; } }
  lines.forEach(raw=>{
    const line=raw.trimEnd();
    if(!line.trim()){ closeList(); html.push('<div style="height:8px"></div>'); return; }
    if(/^ {0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)){
      closeList();
      html.push(`<hr style="border:0;border-top:1px solid ${isDark?'#374151':'#d1d5db'};margin:18px 0 14px 0">`);
      return;
    }
    const heading=line.match(/^(#{1,4})\s+(.+)$/);
    if(heading){
      closeList();
      const level=heading[1].length;
      const size=level===1?'1.35rem':level===2?'1.1rem':level===3?'0.98rem':'0.9rem';
      const margin=level===1?'0 0 12px 0':'14px 0 8px 0';
      html.push(`<h${Math.min(level,4)} style="font-size:${size};margin:${margin};line-height:1.25">${formatRevisionMarkdownInline(heading[2])}</h${Math.min(level,4)}>`);
      return;
    }
    const bullet=line.match(/^[-*]\s+(.+)$/);
    if(bullet){
      if(!inList){ html.push('<ul style="margin:6px 0 10px 18px;padding:0;list-style:disc">'); inList=true; }
      html.push(`<li style="margin:4px 0">${formatRevisionMarkdownInline(bullet[1])}</li>`);
      return;
    }
    const quote=line.match(/^>\s?(.+)$/);
    if(quote){
      closeList();
      html.push(`<blockquote style="margin:8px 0;padding:8px 10px;border-left:3px solid #f59e0b;background:${isDark?'rgba(245,158,11,0.12)':'rgba(245,158,11,0.16)'}">${formatRevisionMarkdownInline(quote[1])}</blockquote>`);
      return;
    }
    closeList();
    html.push(`<p style="margin:6px 0;line-height:1.45">${formatRevisionMarkdownInline(line)}</p>`);
  });
  closeList();
  return html.join('');
}
async function showRevisionLogDialog(){
  let backdrop=document.getElementById('revisionLogBackdrop');
  if(!backdrop){
    backdrop=document.createElement('div');
    backdrop.id='revisionLogBackdrop';
    Object.assign(backdrop.style,{position:'fixed',inset:'0',background:'rgba(0,0,0,0.55)',zIndex:'5100',display:'flex',alignItems:'center',justifyContent:'center',padding:'16px',boxSizing:'border-box'});
    const dialog=document.createElement('div');
    Object.assign(dialog.style,{background:isDark?'#111827':'#ffffff',color:isDark?'#e5e7eb':'#111827',borderRadius:'12px',width:'min(860px,100%)',maxHeight:'86vh',display:'flex',flexDirection:'column',boxShadow:'0 10px 40px rgba(0,0,0,0.35)',border:`1px solid ${isDark?'#374151':'#d1d5db'}`});
    dialog.innerHTML=`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid ${isDark?'#374151':'#e5e7eb'}">
        <h2 style="margin:0;font-size:1.1rem">Revision Log</h2>
        <button id="revisionLogClose" style="height:30px;width:34px;border-radius:6px;border:1px solid ${isDark?'#374151':'#d1d5db'};background:transparent;color:inherit;cursor:pointer">x</button>
      </div>
      <div id="revisionLogContent" style="padding:14px 18px;overflow:auto;font-size:0.92rem;line-height:1.4"></div>`;
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    document.getElementById('revisionLogClose').addEventListener('click', ()=>backdrop.remove());
    backdrop.addEventListener('click', e=>{ if(e.target===backdrop) backdrop.remove(); });
  }
  const content=document.getElementById('revisionLogContent');
  if(content) content.innerHTML='<p style="margin:0;opacity:0.75">Loading revision log...</p>';
  backdrop.style.display='flex';
  try{
    const res=await fetch('./REVISION_LOG.md?cache_bust=' + Date.now());
    if(!res.ok) throw new Error(`HTTP ${res.status}`);
    const markdown=await res.text();
    if(content) content.innerHTML=renderRevisionMarkdown(markdown);
  }catch(e){
    if(content) content.innerHTML=`<p style="margin:0;color:${isDark?'#fecaca':'#7f1d1d'}">Unable to load the revision log right now.</p><p style="margin:8px 0 0 0;opacity:0.75">${formatRevisionMarkdownInline(e?.message||'Unknown error')}</p>`;
  }
}
// Static descriptions for the Weather Sources dialog; kept separate from WEATHER_MODEL_OPTIONS (menu labels stay short).
const WEATHER_MODEL_DETAILS = {
  best_match: { agency:'Open-Meteo', coverage:'Global', detail:'Automatically blends the best available high-resolution model for each location. This is the default and what most users should leave selected.' },
  gfs_seamless: { agency:'NOAA (USA)', coverage:'Global, with hourly HRRR refresh over the US/Canada', detail:'Global Forecast System combined with the rapid-refresh HRRR model. ~13 km resolution globally, ~3 km over North America. Updated every 6 hours (HRRR hourly).' },
  ecmwf_ifs025: { agency:'ECMWF (European Union)', coverage:'Global', detail:'European Centre for Medium-Range Weather Forecasts IFS model at 0.25\u00b0 (~25 km) resolution. Widely regarded as one of the most accurate global models. Updated every 6 hours.' },
  icon_seamless: { agency:'DWD (Germany)', coverage:'Global, Europe, and Central Europe', detail:'Deutscher Wetterdienst ICON model, blending global (~11 km), European (~7 km), and Central European D2 (~2 km) domains. Updated every 3-6 hours.' },
  openweathermap: { agency:'OpenWeatherMap', coverage:'Global', detail:'OpenWeatherMap One Call forecast. PEVcast converts its metric response to match the display units selected in the menu.' }
};

async function showWeatherSourcesDialog(){
  let backdrop=document.getElementById('weatherSourcesBackdrop');
  if(!backdrop){
    backdrop=document.createElement('div');
    backdrop.id='weatherSourcesBackdrop';
    Object.assign(backdrop.style,{position:'fixed',inset:'0',background:'rgba(0,0,0,0.55)',zIndex:'5100',display:'flex',alignItems:'center',justifyContent:'center',padding:'16px',boxSizing:'border-box'});
    const dialog=document.createElement('div');
    Object.assign(dialog.style,{background:isDark?'#111827':'#ffffff',color:isDark?'#e5e7eb':'#111827',borderRadius:'12px',width:'min(640px,100%)',maxHeight:'86vh',display:'flex',flexDirection:'column',boxShadow:'0 10px 40px rgba(0,0,0,0.35)',border:`1px solid ${isDark?'#374151':'#d1d5db'}`});
    dialog.innerHTML=`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid ${isDark?'#374151':'#e5e7eb'}">
        <h2 style="margin:0;font-size:1.1rem">Weather Data Sources</h2>
        <button id="weatherSourcesClose" style="height:30px;width:34px;border-radius:6px;border:1px solid ${isDark?'#374151':'#d1d5db'};background:transparent;color:inherit;cursor:pointer">x</button>
      </div>
      <div id="weatherSourcesContent" style="padding:14px 18px;overflow:auto;font-size:0.92rem;line-height:1.45"></div>`;
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    document.getElementById('weatherSourcesClose').addEventListener('click', ()=>backdrop.remove());
    backdrop.addEventListener('click', e=>{ if(e.target===backdrop) backdrop.remove(); });
  }
  const content=document.getElementById('weatherSourcesContent');
  if(content){
    const linkStyle='color:#3b82f6;text-decoration:none';
    const modelItems = WEATHER_MODEL_OPTIONS.map(o=>{
      const info = WEATHER_MODEL_DETAILS[o.value] || {};
      const active = o.value===WEATHER_MODEL ? ` <span style="font-size:0.75rem;padding:1px 6px;border-radius:10px;background:${isDark?'#134e4a':'#ccfbf1'};color:${isDark?'#5eead4':'#0f766e'}">current</span>` : '';
      return `<li style="margin:10px 0">
        <div style="font-weight:600">${escapeHtml(o.label)}${active}</div>
        <div style="opacity:0.75;font-size:0.85rem">${escapeHtml(info.agency||'')}${info.coverage?' &middot; '+escapeHtml(info.coverage):''}</div>
        <div style="margin-top:2px">${escapeHtml(info.detail||'')}</div>
      </li>`;
    }).join('');
    content.innerHTML = `
      <p style="margin:0 0 10px 0;opacity:0.85">PEVcast gets its forecast, air quality, and location data from the following public weather services. Forecast model can be changed under Menu &rarr; Forecast Source, and the Compare Models tool cross-checks all forecast models at once.</p>
      <p style="margin:0 0 6px 0;font-weight:700">Forecast Models (<a href="https://open-meteo.com/" target="_blank" style="${linkStyle}">Open-Meteo</a>)</p>
      <ul style="margin:0 0 14px 0;padding-left:18px;list-style:disc">${modelItems}</ul>
      <p style="margin:0 0 6px 0;font-weight:700">Air Quality</p>
      <ul style="margin:0 0 14px 0;padding-left:18px;list-style:disc">
        <li style="margin:6px 0"><a href="https://docs.airnowapi.org/" target="_blank" style="${linkStyle}">AirNow</a> &mdash; primary US observed AQI (falls back automatically if unavailable or stale)</li>
        <li style="margin:6px 0"><a href="https://open-meteo.com/en/docs/air-quality-api" target="_blank" style="${linkStyle}">Open-Meteo Air Quality</a> &mdash; forecast/model AQI and fallback outside AirNow coverage</li>
      </ul>
      <p style="margin:0 0 6px 0;font-weight:700">Location &amp; Radar</p>
      <ul style="margin:0 0 4px 0;padding-left:18px;list-style:disc">
        <li style="margin:6px 0"><a href="https://open-meteo.com/en/docs/geocoding-api" target="_blank" style="${linkStyle}">Open-Meteo Geocoding</a> &mdash; city search</li>
        <li style="margin:6px 0"><a href="https://www.bigdatacloud.com/" target="_blank" style="${linkStyle}">BigDataCloud</a> &amp; <a href="https://nominatim.org/" target="_blank" style="${linkStyle}">Nominatim</a> &mdash; reverse geocoding for GPS location names</li>
        <li style="margin:6px 0"><a href="https://radar.weather.gov/" target="_blank" style="${linkStyle}">NOAA Weather Radar</a> &mdash; live radar imagery</li>
      </ul>`;
  }
  backdrop.style.display='flex';
}

function allowNaturalOrientation(){
  try{ screen.orientation?.unlock?.(); }catch{}
}
async function sharePEVcastLink(){
  const shareUrl = new URL(window.location.href);
  const shareData = {
    title: 'PEVcast',
    text: 'Try PEVcast',
    url: shareUrl.href
  };
  if(navigator.share){
    await navigator.share(shareData);
    return;
  }
  if(navigator.clipboard?.writeText){
    await navigator.clipboard.writeText(`${shareData.text}\n${shareData.url}`);
    await showAlertDialog('PEVcast link copied to clipboard.');
    return;
  }
  await showAlertDialog(`${shareData.text}\n${shareData.url}`);
}
function getChartSnapshotFilename(){
  const city = (currentCityName || $('cityTitle')?.textContent || 'forecast').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return `PEVcast-${city || 'forecast'}-${stamp}.png`;
}
const SNAPSHOT_SCOPE_KEY = 'PEVcast-snapshot-scope-v1';
const SNAPSHOT_LEGEND_KEY = 'PEVcast-snapshot-legend-v1';
function readSnapshotScope(){
  const saved = readStoredJson(SNAPSHOT_SCOPE_KEY);
  return (saved && saved.scope === 'visible') ? 'visible' : 'all';
}
function writeSnapshotScope(scope){ writeStoredJson(SNAPSHOT_SCOPE_KEY, { scope }); }
function readSnapshotShowLegend(){
  const saved = readStoredJson(SNAPSHOT_LEGEND_KEY);
  return saved?.showLegend === true;
}
function writeSnapshotShowLegend(showLegend){ writeStoredJson(SNAPSHOT_LEGEND_KEY, { showLegend: !!showLegend }); }
function getRangeShortLabel(){
  if(pastDays > 0) return `-${pastDays}d`;
  const rangeState = RANGE_STATES[rangeIndex];
  if(rangeState === 24) return '24h';
  if(rangeState === 72) return '3d';
  if(rangeState === 168) return '7d';
  if(rangeState === 'max') return '15d';
  return `${rangeState}h`;
}
function getSnapshotLegendEntries(){
  if(!chart?.data?.datasets) return [];
  const aqiColors = ['#22c55e','#eab308','#f97316','#ef4444','#8b5cf6','#7f1d1d'];
  const entries = chart.data.datasets.map((dataset, index)=>{
    const visible = typeof chart.isDatasetVisible === 'function'
      ? chart.isDatasetVisible(index)
      : dataset.hidden !== true;
    if(!visible) return null;
    let colors = [];
    if(dataset.label === 'Air Quality Index') colors = aqiColors;
    else if(dataset.type === 'bar') colors = snapshotColorStrings(dataset.backgroundColor);
    else colors = snapshotColorStrings(dataset.borderColor);
    if(!colors.length) colors = ['#6b7280'];
    return {
      label: dataset.label || 'Data',
      type: dataset.type === 'bar' ? 'bar' : 'line',
      colors: colors.slice(0, 6),
      dash: Array.isArray(dataset.borderDash) ? dataset.borderDash : []
    };
  }).filter(Boolean);
  if(rideSettings.enabled && chart.$rideResult){
    entries.push({label:'Ideal riding (I)', type:'bar', colors:['#22c55e'], dash:[]});
    entries.push({label:'Good riding (G)', type:'bar', colors:['#fbbf24'], dash:[]});
  }
  return entries;
}
function snapshotColorStrings(value){
  const values = Array.isArray(value) ? value : [value];
  return [...new Set(values.filter(color=>typeof color === 'string' && color.trim()).map(color=>color.trim()))];
}
function getSnapshotLegendLayout(ctx, entries, width, scale){
  const pad = Math.max(8, Math.round(12 * scale));
  const titleHeight = Math.round(24 * scale);
  const rowHeight = Math.round(22 * scale);
  const swatchWidth = Math.round(20 * scale);
  const swatchGap = Math.round(6 * scale);
  const itemGap = Math.round(16 * scale);
  ctx.font = `${Math.max(9, Math.round(11 * scale))}px system-ui, -apple-system, sans-serif`;
  const rows = [[]];
  let rowWidth = 0;
  entries.forEach(entry=>{
    const itemWidth = swatchWidth + swatchGap + ctx.measureText(entry.label).width + itemGap;
    if(rows[rows.length - 1].length && rowWidth + itemWidth > width - pad * 2){
      rows.push([]);
      rowWidth = 0;
    }
    rows[rows.length - 1].push(entry);
    rowWidth += itemWidth;
  });
  return { pad, titleHeight, rowHeight, swatchWidth, swatchGap, itemGap, rows, height: pad + titleHeight + rows.length * rowHeight + pad };
}
function drawSnapshotLegend(ctx, entries, top, width, scale){
  if(!entries.length) return 0;
  const layout = getSnapshotLegendLayout(ctx, entries, width, scale);
  const foreground = isDark ? '#e5e7eb' : '#111827';
  const muted = isDark ? '#9ca3af' : '#4b5563';
  ctx.fillStyle = isDark ? '#1f2937' : '#f3f4f6';
  ctx.fillRect(0, top, width, layout.height);
  ctx.strokeStyle = isDark ? '#374151' : '#d1d5db';
  ctx.lineWidth = Math.max(1, scale);
  ctx.beginPath();
  ctx.moveTo(0, top + 0.5 * scale);
  ctx.lineTo(width, top + 0.5 * scale);
  ctx.stroke();
  ctx.fillStyle = muted;
  ctx.font = `${Math.max(9, Math.round(10 * scale))}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('Legend', layout.pad, top + layout.pad + layout.titleHeight / 2);
  ctx.font = `${Math.max(9, Math.round(11 * scale))}px system-ui, -apple-system, sans-serif`;
  layout.rows.forEach((row, rowIndex)=>{
    let x = layout.pad;
    const y = top + layout.pad + layout.titleHeight + rowIndex * layout.rowHeight + layout.rowHeight / 2;
    row.forEach(entry=>{
      if(entry.type === 'bar'){
        const swatchWidth = layout.swatchWidth;
        const swatchHeight = Math.max(6, Math.round(10 * scale));
        const segmentWidth = swatchWidth / entry.colors.length;
        entry.colors.forEach((color, colorIndex)=>{
          ctx.fillStyle = color;
          ctx.fillRect(x + colorIndex * segmentWidth, y - swatchHeight / 2, Math.max(1, segmentWidth - scale), swatchHeight);
        });
      }else{
        ctx.strokeStyle = entry.colors[0];
        ctx.lineWidth = Math.max(2, Math.round(2 * scale));
        ctx.setLineDash(entry.dash.map(value=>value * scale));
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + layout.swatchWidth, y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = foreground;
      ctx.fillText(entry.label, x + layout.swatchWidth + layout.swatchGap, y);
      x += layout.swatchWidth + layout.swatchGap + ctx.measureText(entry.label).width + layout.itemGap;
    });
  });
  return layout.height;
}
async function buildChartSnapshotBlob(scope = 'all', showLegend = false){
  if(!chart) throw new Error('No chart is loaded yet.');
  const chartDataUrl = chart.toBase64Image('image/png', 1);
  const chartImg = await new Promise((resolve, reject)=>{
    const img = new Image();
    img.onload = ()=> resolve(img);
    img.onerror = reject;
    img.src = chartDataUrl;
  });
  // Chart canvas backing store may be scaled by devicePixelRatio vs its CSS size
  const scale = chartImg.width / (chart.canvas.clientWidth || chartImg.width) || 1;
  const scroller = $('chartScroll');
  const leftAxisCanvas = document.getElementById('stickyYAxisLeftCanvas');
  const rightAxisCanvas = document.getElementById('stickyYAxisRightCanvas');
  const leftAxisWidth = leftAxisCanvas ? Math.max(0, Math.round((leftAxisCanvas.clientWidth || 0) * scale)) : 0;
  const rightAxisWidth = rightAxisCanvas ? Math.max(0, Math.round((rightAxisCanvas.clientWidth || 0) * scale)) : 0;
  let srcX = 0, srcWidth = chartImg.width;
  if(scope === 'visible' && scroller && scroller.scrollWidth > scroller.clientWidth + 1){
    srcX = Math.round(scroller.scrollLeft * scale);
    srcWidth = Math.min(Math.round(scroller.clientWidth * scale), chartImg.width - srcX);
  }
  const legendEntries = showLegend ? getSnapshotLegendEntries() : [];
  const headerHeight = Math.round(64 * scale);
  const outputWidth = leftAxisWidth + srcWidth + rightAxisWidth;
  const legendLayout = legendEntries.length ? getSnapshotLegendLayout(document.createElement('canvas').getContext('2d'), legendEntries, outputWidth, scale) : null;
  const legendHeight = legendLayout?.height || 0;
  const canvas = document.createElement('canvas');
  canvas.width = outputWidth;
  canvas.height = chartImg.height + headerHeight + legendHeight;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = isDark ? '#111827' : '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = isDark ? '#e5e7eb' : '#111827';
  ctx.textBaseline = 'middle';
  const snapshotTitleFont = `${Math.round(22 * scale)}px system-ui, -apple-system, sans-serif`;
  ctx.font = snapshotTitleFont;
  ctx.fillText($('cityTitle')?.textContent || 'PEVcast Forecast', Math.round(16 * scale), Math.round(headerHeight / 2));
  ctx.textAlign = 'right';
  ctx.font = snapshotTitleFont;
  ctx.fillText('PEVcast', canvas.width - Math.round(16 * scale), Math.round(headerHeight / 2));
  ctx.fillStyle = isDark ? '#9ca3af' : '#4b5563';
  ctx.font = `${Math.max(9, Math.round(11 * scale))}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(`Model: ${getWeatherModelLabel()}`, canvas.width - Math.round(16 * scale), Math.round(headerHeight / 2 + 19 * scale));
  ctx.textAlign = 'left';
  if(leftAxisCanvas && leftAxisWidth > 0){
    ctx.drawImage(leftAxisCanvas, 0, 0, leftAxisCanvas.width, leftAxisCanvas.height, 0, headerHeight, leftAxisWidth, chartImg.height);
  }
  ctx.drawImage(chartImg, srcX, 0, srcWidth, chartImg.height, leftAxisWidth, headerHeight, srcWidth, chartImg.height);
  if(rightAxisCanvas && rightAxisWidth > 0){
    ctx.drawImage(rightAxisCanvas, 0, 0, rightAxisCanvas.width, rightAxisCanvas.height, leftAxisWidth + srcWidth, headerHeight, rightAxisWidth, chartImg.height);
  }
  if(legendEntries.length) drawSnapshotLegend(ctx, legendEntries, headerHeight + chartImg.height, canvas.width, scale);
  return await new Promise(resolve=> canvas.toBlob(resolve, 'image/png'));
}
async function downloadChartSnapshot(scope = 'all', showLegend = false){
  const blob = await buildChartSnapshotBlob(scope, showLegend);
  const filename = getChartSnapshotFilename();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=> URL.revokeObjectURL(url), 1000);
}
async function copyChartSnapshot(scope = 'all', showLegend = false){
  const blob = await buildChartSnapshotBlob(scope, showLegend);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}
async function shareChartSnapshot(scope = 'all', showLegend = false){
  const blob = await buildChartSnapshotBlob(scope, showLegend);
  const filename = getChartSnapshotFilename();
  const file = new File([blob], filename, { type: 'image/png' });
  if(navigator.canShare?.({ files: [file] })){
    try{
      await navigator.share({ files: [file], title: 'PEVcast', text: 'PEVcast forecast snapshot' });
      return;
    }catch(err){
      if(err?.name === 'AbortError') return; // user cancelled the share sheet
    }
  }
  await downloadChartSnapshot(scope, showLegend); // native sharing unavailable: fall back to a direct save
}
// ======= Styled dialog helpers (replace native alert/confirm/prompt) =======
function createDialogBackdrop(){
  const backdrop = document.createElement('div');
  Object.assign(backdrop.style, { position:'fixed', inset:'0', background:'rgba(0,0,0,0.55)', zIndex:'6000', display:'flex', alignItems:'center', justifyContent:'center', padding:'16px', boxSizing:'border-box' });
  return backdrop;
}
function createDialogCard(){
  const card = document.createElement('div');
  Object.assign(card.style, { background:isDark?'#1f2937':'#ffffff', color:isDark?'#e5e7eb':'#111827', padding:'20px', borderRadius:'12px', maxWidth:'380px', width:'90%', boxShadow:'0 10px 40px rgba(0,0,0,0.3)' });
  return card;
}
function dialogButtonHtml(id, label, {borderColor, background, color='inherit'}){
  return `<button id="${id}" style="padding:10px; border:1px solid ${borderColor}; background:${background}; color:${color}; border-radius:6px; cursor:pointer; font-size:0.95rem;">${escapeHtml(label)}</button>`;
}
// message/title are escaped internally; callers may pass plain text safely (no need to pre-escape)
function showAlertDialog(message, {title='PEVcast', okText='OK'}={}){
  return new Promise(resolve=>{
    const borderColor = isDark?'#374151':'#d1d5db';
    const backdrop = createDialogBackdrop();
    const card = createDialogCard();
    card.innerHTML = `
      <h2 style="margin:0 0 12px 0; font-size:1.05rem;">${escapeHtml(title)}</h2>
      <p style="margin:0 0 18px 0; font-size:0.92rem; white-space:pre-line; line-height:1.4;">${escapeHtml(message)}</p>
      ${dialogButtonHtml('dlgOkBtn', okText, {borderColor, background:isDark?'#111827':'#f3f4f6'})}
    `;
    card.querySelector('#dlgOkBtn').style.width='100%';
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);
    const finish = ()=>{ document.removeEventListener('keydown', onKey); backdrop.remove(); resolve(); };
    card.querySelector('#dlgOkBtn').addEventListener('click', finish);
    backdrop.addEventListener('click', e=>{ if(e.target===backdrop) finish(); });
    const onKey = e=>{ if(e.key==='Escape' || e.key==='Enter') finish(); };
    document.addEventListener('keydown', onKey);
  });
}
function showConfirmDialog(message, {title='Confirm', confirmText='OK', cancelText='Cancel', danger=false}={}){
  return new Promise(resolve=>{
    const borderColor = isDark?'#374151':'#d1d5db';
    const backdrop = createDialogBackdrop();
    const card = createDialogCard();
    const confirmStyle = danger
      ? {borderColor:'#7f1d1d', background:'#7f1d1d', color:'#ffffff'}
      : {borderColor, background:isDark?'#111827':'#f3f4f6'};
    card.innerHTML = `
      <h2 style="margin:0 0 12px 0; font-size:1.05rem;">${escapeHtml(title)}</h2>
      <p style="margin:0 0 18px 0; font-size:0.92rem; white-space:pre-line; line-height:1.4;">${escapeHtml(message)}</p>
      <div style="display:flex; flex-direction:column; gap:8px;">
        ${dialogButtonHtml('dlgConfirmBtn', confirmText, confirmStyle)}
        ${dialogButtonHtml('dlgCancelBtn', cancelText, {borderColor, background:'transparent'})}
      </div>
    `;
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);
    const finish = (result)=>{ document.removeEventListener('keydown', onKey); backdrop.remove(); resolve(result); };
    card.querySelector('#dlgConfirmBtn').addEventListener('click', ()=>finish(true));
    card.querySelector('#dlgCancelBtn').addEventListener('click', ()=>finish(false));
    backdrop.addEventListener('click', e=>{ if(e.target===backdrop) finish(false); });
    const onKey = e=>{ if(e.key==='Escape') finish(false); };
    document.addEventListener('keydown', onKey);
  });
}
function showChoiceDialog(message, {title='Choose an option', choices=[]}={}){
  return new Promise(resolve=>{
    const borderColor = isDark?'#374151':'#d1d5db';
    const backdrop = createDialogBackdrop();
    const card = createDialogCard();
    const buttonsHtml = choices.map((c,i)=>dialogButtonHtml(`dlgChoice${i}`, c.label, {borderColor, background:isDark?'#111827':'#f3f4f6'})).join('');
    card.innerHTML = `
      <h2 style="margin:0 0 12px 0; font-size:1.05rem;">${escapeHtml(title)}</h2>
      <p style="margin:0 0 18px 0; font-size:0.92rem; white-space:pre-line; line-height:1.4;">${escapeHtml(message)}</p>
      <div style="display:flex; flex-direction:column; gap:8px;">${buttonsHtml}</div>
    `;
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);
    const finish = (result)=>{ document.removeEventListener('keydown', onKey); backdrop.remove(); resolve(result); };
    choices.forEach((c,i)=> card.querySelector(`#dlgChoice${i}`).addEventListener('click', ()=>finish(c.value)));
    backdrop.addEventListener('click', e=>{ if(e.target===backdrop) finish(null); });
    const onKey = e=>{ if(e.key==='Escape') finish(null); };
    document.addEventListener('keydown', onKey);
  });
}
function showSnapshotScopeDialog(){
  let scope = readSnapshotScope();
  let showLegend = readSnapshotShowLegend();
  document.getElementById('snapshotScopeBackdrop')?.remove();
  const backdrop = document.createElement('div');
  backdrop.id = 'snapshotScopeBackdrop';
  Object.assign(backdrop.style, { position:'fixed', inset:'0', background:'rgba(0,0,0,0.55)', zIndex:'5200', display:'flex', alignItems:'center', justifyContent:'center', padding:'16px', boxSizing:'border-box' });
  const dialog = document.createElement('div');
  Object.assign(dialog.style, { background:isDark?'#1f2937':'#ffffff', color:isDark?'#e5e7eb':'#111827', padding:'20px', borderRadius:'12px', maxWidth:'360px', width:'90%', boxShadow:'0 10px 40px rgba(0,0,0,0.3)' });
  const borderColor = isDark?'#374151':'#d1d5db';
  dialog.innerHTML = `
    <h2 style="margin:0 0 14px 0; font-size:1.05rem;">Save Chart Snapshot</h2>
    <div id="snapshotScopeToggle" style="display:flex; border:1px solid ${borderColor}; border-radius:8px; overflow:hidden; margin-bottom:16px;">
      <button type="button" data-scope="visible" style="flex:1; padding:8px 6px; border:none; cursor:pointer; font-size:0.88rem;">Visible Range</button>
      <button type="button" data-scope="all" style="flex:1; padding:8px 6px; border:none; cursor:pointer; font-size:0.88rem;">All ${getRangeShortLabel()}</button>
    </div>
    <label for="snapshotShowLegend" style="display:flex; align-items:flex-start; gap:9px; margin:0 0 16px 0; cursor:pointer; line-height:1.35;">
      <input id="snapshotShowLegend" type="checkbox" style="margin:2px 0 0 0; accent-color:#0d9488;">
      <span><strong>Show Legend</strong><br><small style="opacity:0.75;">Include the enabled line and bar colors below the chart.</small></span>
    </label>
    <div style="display:flex; flex-direction:column; gap:8px;">
      <button id="snapshotSaveBtn" style="padding:10px; border:1px solid ${borderColor}; background:${isDark?'#111827':'#f3f4f6'}; color:inherit; border-radius:6px; cursor:pointer; font-size:0.95rem;">Save</button>
      <button id="snapshotCopyBtn" style="padding:10px; border:1px solid ${borderColor}; background:${isDark?'#111827':'#f3f4f6'}; color:inherit; border-radius:6px; cursor:pointer; font-size:0.95rem;">Copy to Clipboard</button>
      <button id="snapshotShareBtn" style="padding:10px; border:1px solid ${borderColor}; background:${isDark?'#111827':'#f3f4f6'}; color:inherit; border-radius:6px; cursor:pointer; font-size:0.95rem;">Share</button>
      <button id="snapshotCancelBtn" style="padding:10px; border:1px solid ${borderColor}; background:transparent; color:inherit; border-radius:6px; cursor:pointer; font-size:0.95rem;">Cancel</button>
    </div>`;
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
  const showLegendInput = dialog.querySelector('#snapshotShowLegend');
  showLegendInput.checked = showLegend;
  showLegendInput.addEventListener('change', ()=>{
    showLegend = showLegendInput.checked;
    writeSnapshotShowLegend(showLegend);
  });

  const toggleBtns = dialog.querySelectorAll('#snapshotScopeToggle button');
  const paintToggle = ()=> toggleBtns.forEach(btn=>{
    const active = btn.dataset.scope === scope;
    btn.style.background = active ? '#0d9488' : 'transparent';
    btn.style.color = active ? '#ffffff' : 'inherit';
    btn.style.fontWeight = active ? '600' : '400';
  });
  paintToggle();
  toggleBtns.forEach(btn=> btn.addEventListener('click', ()=>{
    scope = btn.dataset.scope;
    writeSnapshotScope(scope);
    paintToggle();
  }));

  const close = ()=> backdrop.remove();
  dialog.querySelector('#snapshotSaveBtn').addEventListener('click', async ()=>{
    close();
    try{ await downloadChartSnapshot(scope, showLegend); }
    catch(err){ console.error(err); await showAlertDialog(err?.message || 'Unable to save chart snapshot.'); }
  });
  dialog.querySelector('#snapshotCopyBtn').addEventListener('click', async ()=>{
    close();
    try{ await copyChartSnapshot(scope, showLegend); }
    catch(err){ console.error(err); await showAlertDialog(err?.message || 'Unable to copy chart snapshot to clipboard.'); }
  });
  dialog.querySelector('#snapshotShareBtn').addEventListener('click', async ()=>{
    close();
    try{ await shareChartSnapshot(scope, showLegend); }
    catch(err){ console.error(err); await showAlertDialog(err?.message || 'Unable to share chart snapshot.'); }
  });
  dialog.querySelector('#snapshotCancelBtn').addEventListener('click', close);
  backdrop.addEventListener('click', e=>{ if(e.target===backdrop) close(); });
}
function showAboutDialog(){
  let backdrop = document.getElementById('aboutBackdrop');
  if(!backdrop){
    backdrop = document.createElement('div');
    backdrop.id = 'aboutBackdrop';
    Object.assign(backdrop.style, { position:'fixed', inset:'0', background:'rgba(0,0,0,0.5)', zIndex:'5000', display:'flex', alignItems:'center', justifyContent:'center' });
    const dialog = document.createElement('div');
    Object.assign(dialog.style, { position:'relative', background: isDark ? '#1f2937' : '#ffffff', color: isDark ? '#e5e7eb' : '#111827', padding:'24px', borderRadius:'12px', maxWidth:'500px', width:'90%', maxHeight:'80vh', overflowY:'auto', boxShadow:'0 10px 40px rgba(0,0,0,0.3)' });
    dialog.innerHTML = `
      <button id="aboutShare" aria-label="Share PEVcast" title="Share PEVcast" style="position:absolute; top:12px; right:12px; width:32px; height:32px; padding:0; border:1px solid #0f766e; background:${isDark ? '#134e4a' : '#f0fdfa'}; color:inherit; border-radius:6px; cursor:pointer; display:flex; align-items:center; justify-content:center;">
        <svg viewBox="0 0 24 24" aria-hidden="true" style="width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><circle cx="18" cy="5" r="2.2"/><circle cx="6" cy="12" r="2.2"/><circle cx="18" cy="19" r="2.2"/><path d="M8 11l8-4"/><path d="M8 13l8 4"/></svg>
      </button>
      <h2 style="margin:0 16px 16px 0; font-size:1.5rem;">PEVcast</h2>
      <p style="margin:0 0 12px 0; opacity:0.9;">Find upcoming nice days for PEV riding</p>
      <p style="margin:0 0 8px 0; font-size:0.9rem; opacity:0.7;">App Version: <strong>${window.APP_VERSION}</strong></p>
      <p style="margin:0 0 8px 0; font-size:0.9rem; opacity:0.7;">Code Updated: <strong>${CODE_UPDATED}</strong></p>
      <p style="margin:0 0 8px 0; font-size:0.9rem; opacity:0.7;">Created by <strong>Ben Sacherich</strong></p>
      <p style="margin:0 0 8px 0; font-size:0.8rem; opacity:0.6;">Uses anonymous usage analytics (<a href="https://www.goatcounter.com/" target="_blank" style="color:#3b82f6; text-decoration:none;">GoatCounter</a>) — no cookies, no personal data.</p>
      <div style="margin:16px 0 0 0; padding-top:16px; border-top:1px solid ${isDark ? '#374151' : '#e5e7eb'}">
        <p style="margin:0 0 12px 0; font-weight:600; font-size:0.95rem;">APIs & Libraries:</p>
        <ul style="margin:0 0 16px 0; padding-left:20px; list-style:disc;">
          <li style="margin:6px 0;"><a href="https://www.bigdatacloud.com/" target="_blank" style="color:#3b82f6; text-decoration:none;">BigDataCloud Reverse Geocoding</a></li>
          <li style="margin:6px 0;"><a href="https://nominatim.org/" target="_blank" style="color:#3b82f6; text-decoration:none;">Nominatim Reverse Geocoding</a></li>
          <li style="margin:6px 0;"><a href="https://open-meteo.com/" target="_blank" style="color:#3b82f6; text-decoration:none;">Open-Meteo Geolocation</a></li>
          <li style="margin:6px 0;"><a href="https://open-meteo.com/" target="_blank" style="color:#3b82f6; text-decoration:none;">Open-Meteo Forecast</a></li>
          <li style="margin:6px 0;"><a href="https://docs.airnowapi.org/" target="_blank" style="color:#3b82f6; text-decoration:none;">AirNow AQI Observations</a></li>
          <li style="margin:6px 0;"><a href="https://open-meteo.com/en/docs/air-quality-api" target="_blank" style="color:#3b82f6; text-decoration:none;">Open-Meteo Air Quality</a></li>
          <li style="margin:6px 0;"><a href="https://www.chartjs.org/" target="_blank" style="color:#3b82f6; text-decoration:none;">Chart.js v4.4.1</a></li>
          <li style="margin:6px 0;"><a href="https://radar.weather.gov/" target="_blank" style="color:#3b82f6; text-decoration:none;">NOAA Weather Radar</a></li>
        </ul>
      </div>
      <button id="aboutRevisionLog" style="width:100%; padding:10px; margin-top:12px; border:1px solid #2563eb; background:#2563eb; color:#ffffff; border-radius:6px; cursor:pointer; font-size:0.95rem;">Show Revision Log</button>
      <button id="aboutWeatherSources" style="width:100%; padding:10px; margin-top:12px; border:1px solid #0f766e; background:${isDark ? '#134e4a' : '#0f766e'}; color:#ffffff; border-radius:6px; cursor:pointer; font-size:0.95rem;">Weather Data Sources</button>
      <button id="aboutClearCache" style="width:100%; padding:10px; margin-top:12px; border:1px solid #7f1d1d; background:#7f1d1d; color:#ffffff; border-radius:6px; cursor:pointer; font-size:0.95rem;">Clear Cache</button>
      <button id="aboutClose" style="width:100%; padding:10px; margin-top:12px; border:1px solid ${isDark ? '#374151' : '#d1d5db'}; background:${isDark ? '#111827' : '#f3f4f6'}; color:inherit; border-radius:6px; cursor:pointer; font-size:0.95rem;">Close</button>
    `;
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    document.getElementById('aboutShare').addEventListener('click', async ()=>{
      try{
        await sharePEVcastLink();
      }catch(err){
        await showAlertDialog(err?.message || 'Unable to share PEVcast right now.');
      }
    });
    document.getElementById('aboutRevisionLog').addEventListener('click', ()=>{ showRevisionLogDialog(); });
    document.getElementById('aboutWeatherSources').addEventListener('click', ()=>{ showWeatherSourcesDialog(); });
    document.getElementById('aboutClearCache').addEventListener('click', async ()=>{
      const message=[
        'Clear all saved PEVcast settings from local storage?',
        '',
        'This will clear:',
        '- Saved Quick List locations',
        '- Default location and GPS-default preference',
        '- Dark/light theme preference',
        '- Feels Like Line and Wind Speed Line preferences',
        '- Cached GPS place names',
        '- Any other PEVcast settings saved in this browser',
        '',
        'You will need to reconfigure these after the app reloads.'
      ].join('\n');
      const confirmed = await showConfirmDialog(message, {title:'Clear Cache', confirmText:'Clear Cache', cancelText:'Cancel', danger:true});
      if(!confirmed) return;
      localStorage.clear();
      await showAlertDialog('Saved settings cleared. The app will reload.');
      window.location.reload();
    });
    document.getElementById('aboutClose').addEventListener('click', ()=>{ backdrop.remove(); });
    backdrop.addEventListener('click', (e)=>{ if(e.target === backdrop) backdrop.remove(); });
  } else {
    backdrop.style.display = 'flex';
  }
}

// ======= Radar Button =======
function ensureRadarButton(){
  if(document.getElementById('radarBtn')) return;
  // const btn = document.createElement('button');
  // btn.id = 'radarBtn';
  // btn.title = 'View Weather Radar';
  // btn.innerHTML = '<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.5"><circle cx="12" cy="12" r="2"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="11"/></svg>';
  // btn.style.display = 'inline-flex';
  // btn.style.alignItems = 'center';
  // btn.style.justifyContent = 'center';
  // btn.style.padding = '4px 8px';
  // btn.style.marginLeft = '6px';
  // btn.style.borderRadius = '6px';
  // btn.style.cursor = 'pointer';
// Ensure a single <style> block to enable CSS-only hover glow for #radarBtn
(function(){
  var sty = document.getElementById('radarBtnStyles');
  if(!sty){
    sty = document.createElement('style');
    sty.id = 'radarBtnStyles';
    sty.textContent = `
      /* Button baseline look (inherits color from context) */
      #radarBtn {
        color: #16a34a; /* classic radar green; change as needed */
        background: transparent;
        border: 1px solid currentColor;
      }
      #radarBtn svg {
        display: block;
        transition: filter .25s ease, opacity .25s ease;
      }
      /* Subtle ambient glow element inside the SVG (off by default) */
      #radarBtn .radar-glow {
        opacity: 0.15;
        transition: opacity .25s ease;
      }
      /* CSS-only hover glow */
      #radarBtn:hover svg {
        filter: drop-shadow(0 0 6px currentColor);
      }
      #radarBtn:hover .radar-glow {
        opacity: 0.35;
      }
      /* Optional: keyboard focus glow for accessibility */
      #radarBtn:focus-visible svg {
        filter: drop-shadow(0 0 6px currentColor);
      }
    `;
    document.head.appendChild(sty);
  }
})();

// Drop-in replacement button creation
const btn = document.createElement('button');
btn.id = 'radarBtn';
btn.title = 'View Weather Radar';
btn.innerHTML = '<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round" role="img" aria-label="Radar scope icon (static)"><defs><radialGradient id="rg" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="currentColor" stop-opacity="0.25"/><stop offset="70%" stop-color="currentColor" stop-opacity="0.10"/><stop offset="100%" stop-color="currentColor" stop-opacity="0"/></radialGradient></defs><g><circle class="radar-glow" cx="12" cy="12" r="11" fill="url(#rg)" stroke="none"></circle><circle cx="12" cy="12" r="11"></circle><circle cx="12" cy="12" r="8" opacity="0.55"></circle><circle cx="12" cy="12" r="5" opacity="0.45"></circle><circle cx="12" cy="12" r="2" opacity="0.35"></circle><line x1="12" y1="1.5" x2="12" y2="22.5" opacity="0.45"></line><line x1="1.5" y1="12" x2="22.5" y2="12" opacity="0.45"></line><g><line x1="12" y1="12" x2="20" y2="9" opacity="0.9"></line><circle cx="16.5" cy="8.5" r="0.9" fill="currentColor" stroke="none"></circle><circle cx="7.3" cy="9.5" r="0.9" fill="currentColor" stroke="none" opacity="0.85"></circle><circle cx="15" cy="15.3" r="0.9" fill="currentColor" stroke="none" opacity="0.85"></circle></g></g></svg>';
btn.style.display = 'inline-flex';
btn.style.alignItems = 'center';
btn.style.justifyContent = 'center';
btn.style.width = '34px';
btn.style.height = '34px';
btn.style.minWidth = '34px';
btn.style.minHeight = '34px';
btn.style.boxSizing = 'border-box';
btn.style.padding = '0';
btn.style.marginLeft = '0';
btn.style.borderRadius = '6px';
btn.style.cursor = 'pointer';

// Append it wherever you need, for example:
// document.body.appendChild(btn);


  const locationSearchBtn = document.getElementById('locationSearchBtn');
  if(locationSearchBtn && locationSearchBtn.parentNode) {
    locationSearchBtn.insertAdjacentElement('afterend', btn);
  } else {
    document.body.appendChild(btn);
  }
  btn.addEventListener('click', ()=>{
    if(currentLocationLat === null || currentLocationLon === null){
      showAlertDialog('Please select a location first.');
      return;
    }
    const settings = {
      agenda: {
        id: "weather",
        center: [currentLocationLon, currentLocationLat],
        location: [currentLocationLon, currentLocationLat],
        zoom: 9.0,
        layer: "bref_qcd"
      },
      animating: false,
      base: "standard",
      artcc: false,
      county: true,
      cwa: false,
      rfc: true,
      state: true,
      menu: true,
      shortFusedOnly: false,
      opacity: {
        alerts: 0.2,
        local: 0.6,
        localStations: 0.8,
        national: 1.0
      }
    };
    const base64 = btoa(JSON.stringify(settings));
    const urlSafeBase64 = base64.replace(/=/g, '%3D');
    window.open(`https://radar.weather.gov/?settings=v1_${urlSafeBase64}`, '_blank');
  });
  updateChromeForTheme();
}

// ======= Day/Night shading helper =======
function addDayNightBoxesAligned(labels, daily, annotations, yMin, yMax, showSunriseSunset){
  try{
    const timesMs = labels.map(t => new Date(t).getTime());
    const perDay = {};
    const idxBefore = (ms) => timesMs.findIndex(t => t > ms) - 1;
    const roundToNearest = (target, i0) => { if (i0 < 0) return 0; const i1 = Math.min(i0+1, timesMs.length-1); const d0 = Math.abs(target - timesMs[i0]); const d1 = Math.abs(timesMs[i1] - target); return (d1 < d0) ? i1 : i0 };
    for (const d of (daily || [])){
      const key = d.date;
      const srMs = new Date(d.sunrise).getTime(); const ssMs = new Date(d.sunset).getTime();
      const srIdx = roundToNearest(srMs, Math.max(0, idxBefore(srMs))); const ssIdx = roundToNearest(ssMs, Math.max(0, idxBefore(ssMs)));
      perDay[key] = { sunriseIdx: srIdx, sunsetIdx: ssIdx };
    }
    const firstIdxForDay = (dayKey) => labels.findIndex(t => t.startsWith(dayKey));
    const lastIdxForDay  = (dayKey) => { for (let i=labels.length-1;i>=0;i--) if (labels[i].startsWith(dayKey)) return i; return -1; };
    const dayColorDark = 'rgba(255,255,255,0.080)'; const nightColorLight= 'rgba(17,24,39,0.10)';
    for (const [key, info] of Object.entries(perDay)){
      const first = firstIdxForDay(key), last = lastIdxForDay(key); if (first === -1 || last === -1) continue;
      const leftEdge = first - 0.5; const rightEdge = last + 0.5; const srEdge = info.sunriseIdx - 0.5; const ssEdge = info.sunsetIdx - 0.5;
      if (isDark){ const xMin = Math.max(srEdge, leftEdge); const xMax = Math.min(ssEdge, rightEdge); if (xMax > xMin) annotations[`day-${key}`] = { type:'box', xScaleID:'x', yScaleID:'yTemp', xMin, xMax, yMin, yMax, backgroundColor: dayColorDark, borderWidth:0 }; }
      else { const preMin = leftEdge; const preMax = Math.min(srEdge, rightEdge); if (preMax > preMin) annotations[`night-pre-${key}`] = { type:'box', xScaleID:'x', yScaleID:'yTemp', xMin: preMin, xMax: preMax, yMin, yMax, backgroundColor: nightColorLight, borderWidth:0 }; const postMin = Math.max(ssEdge, leftEdge); const postMax = rightEdge; if (postMax > postMin) annotations[`night-post-${key}`] = { type:'box', xScaleID:'x', yScaleID:'yTemp', xMin: postMin, xMax: postMax, yMin, yMax, backgroundColor: nightColorLight, borderWidth:0 }; }
    }
    if(showSunriseSunset){
      const amber = 'rgba(245, 158, 11, 0.95)'; const blue  = '#3b82f6';
      for (const [key, info] of Object.entries(perDay)){
        const srEdge = info.sunriseIdx - 0.5; const ssEdge = info.sunsetIdx - 0.5;
        if (info.sunriseIdx>=0 && info.sunriseIdx<labels.length) annotations[`sunrise-${key}`] = { type:'line', xScaleID:'x', yScaleID:'yTemp', xMin: srEdge, xMax: srEdge, borderColor: amber, borderWidth: 1.5, borderDash:[2,2] };
        if (info.sunsetIdx>=0 && info.sunsetIdx<labels.length) annotations[`sunset-${key}`] = { type:'line', xScaleID:'x', yScaleID:'yTemp', xMin: ssEdge, xMax: ssEdge, borderColor: blue,  borderWidth: 1.5, borderDash:[2,2] };
      }
    }
  }catch(e){ console.error('addDayNightBoxesAligned failed', e); }
}



















































