const { test, expect } = require('@playwright/test');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

test.use({timezoneId:'America/Los_Angeles'});

const start = Date.parse('2026-11-02T00:00:00Z');
const hour = 3600000;

async function prepareForecast(page, url = '/index.html') {
  await page.addInitScript(time=>{ Date.now = ()=>time; }, start + 15 * hour);
  const times = Array.from({length:192}, (_, i)=>new Date(start+i*hour).toISOString().slice(0,16));
  const dates = Array.from({length:8}, (_, i)=>times[i*24].slice(0,10));
  const values = value=>times.map(()=>value);
  const daily = value=>dates.map(()=>value);
  await page.route('https://api.open-meteo.com/v1/forecast**', route=>route.fulfill({
    contentType:'application/json',
    body:JSON.stringify({
      timezone:'UTC',
      hourly:{
        time:times, temperature_2m:values(21.111111), apparent_temperature:values(21.111111),
        precipitation:values(0), rain:values(0), showers:values(0), snowfall:values(0),
        wind_speed_10m:values(5), wind_direction_10m:values(0), precipitation_probability:values(0)
      },
      daily:{
        time:dates, temperature_2m_max:daily(21.111111), temperature_2m_min:daily(21.111111),
        precipitation_sum:daily(0), snowfall_sum:daily(0),
        sunrise:dates.map(date=>`${date}T06:00`), sunset:dates.map(date=>`${date}T18:00`)
      }
    })
  }));
  await page.goto(url);
  await page.waitForFunction(()=>typeof chart !== 'undefined' && chart && currentDataset?.timezone === 'UTC');
}

async function openOptions(page) {
  await page.getByRole('button', {name:/Menu/}).click();
  await page.getByRole('button', {name:'Ideal Riding Options'}).click();
  await expect(page.getByRole('dialog', {name:'Riding Options'})).toBeVisible();
}

test('ideal riding options menu has consistent button spacing', async ({page})=>{
  await page.setViewportSize({width:530,height:800});
  await prepareForecast(page);
  await page.getByRole('button', {name:/Menu/}).click();
  await expect(page.getByRole('button', {name:'Ideal Riding Options'})).toBeVisible();
  const gaps = await page.evaluate(()=>{
    const riding = document.querySelector('#mRideOptions').getBoundingClientRect();
    const units = document.querySelector('#mUnitsToggle').getBoundingClientRect();
    const height = document.querySelector('#mChartHeight').getBoundingClientRect();
    return {first:units.top-riding.bottom, second:height.top-units.bottom};
  });
  expect(gaps.first).toBeGreaterThan(0);
  expect(gaps.first).toBe(gaps.second);
});

test('switch applies immediately, periods render, and cancel preserves the switch', async ({page})=>{
  const errors = [];
  page.on('pageerror', error=>errors.push(error.message));
  await prepareForecast(page);
  await expect(page.locator('#rideLegend')).toBeHidden();
  await openOptions(page);
  await page.getByLabel('Show riding windows').check();
  await expect(page.locator('#rideLegend')).toContainText('Ideal (I)');
  await expect.poll(()=>page.evaluate(()=>chart.$rideResult?.windows.length)).toBeGreaterThan(0);
  const render = await page.evaluate(()=>{
    const window = chart.$rideResult.windows[0];
    const x = chart.scales.x;
    return {
      first:window.startIndex, last:window.endIndex, day:chart.$rideResult.days[window.date], chartStart:chart.$rideStartIndex,
      left:x.getPixelForValue(window.startIndex-chart.$rideStartIndex),
      right:x.getPixelForValue(window.endIndex-chart.$rideStartIndex+1),
      legend:getSnapshotLegendEntries().map(entry=>entry.label)
    };
  });
  expect(render.first).toBe(16);
  expect(render.last).toBe(22);
  expect(render.chartStart).toBe(11);
  expect(render.day).toBe('ideal');
  expect(render.right).toBeGreaterThan(render.left);
  expect(render.legend).toContain('Ideal riding (I)');
  await page.waitForFunction(()=>rideImage?.complete && rideImage.naturalWidth > 0);
  const markerCount = await page.evaluate(()=>{
    const ctx = chart.ctx;
    const original = ctx.drawImage;
    let count = 0;
    ctx.drawImage = function(image, ...args){
      if(image === rideImage) count++;
      return original.call(this, image, ...args);
    };
    try { chart.draw(); } finally { ctx.drawImage = original; }
    return count;
  });
  expect(markerCount).toBeGreaterThan(0);
  const snapshot = await page.evaluate(async ()=>{
    const blob = await buildChartSnapshotBlob('all', true);
    return {type:blob.type, size:blob.size};
  });
  expect(snapshot.type).toBe('image/png');
  expect(snapshot.size).toBeGreaterThan(1000);
  await page.locator('#rideIdealMin').fill('65');
  await page.getByRole('button', {name:'Cancel'}).click();
  await openOptions(page);
  await expect(page.getByLabel('Show riding windows')).toBeChecked();
  await expect(page.locator('#rideIdealMin')).toHaveValue('60');
  await page.reload();
  await expect(page.locator('#rideLegend')).toContainText('Ideal (I)');
  expect(errors).toEqual([]);
});

test('ideal and good spans are actually drawn and work in 7-day and Max ranges', async ({page})=>{
  await prepareForecast(page);
  await openOptions(page);
  await page.getByLabel('Show riding windows').check();
  await page.getByRole('button', {name:'Cancel'}).click();
  const drawing = await page.evaluate(()=>{
    currentDataset.hourly[18].windMph = 10;
    currentDataset.hourly[19].windMph = 10;
    buildChart(currentDataset);
    const calls = [];
    const ctx = chart.ctx;
    const original = ctx.fillRect;
    ctx.fillRect = function(x, y, width, height){
      const color = String(this.fillStyle).replace(/\s/g, '');
      calls.push({color, width, height});
      return original.call(this, x, y, width, height);
    };
    try { chart.draw(); } finally { ctx.fillRect = original; }
    return {calls, enabled:chart.isPluginEnabled('rideWindows'), kinds:chart.$rideResult.windows.filter(w=>w.date === '2026-11-02').map(w=>w.kind), day:chart.$rideResult.days['2026-11-02']};
  });
  expect(drawing.enabled).toBe(true);
  expect(drawing.kinds).toEqual(['ideal','good','ideal']);
  expect(drawing.day).toBe('ideal');
  expect(drawing.calls.some(call=>call.color.includes('34,197,94') && call.width > 0 && call.height > 0)).toBe(true);
  expect(drawing.calls.some(call=>call.color.includes('251,191,36') && call.width > 0 && call.height > 0)).toBe(true);
  await page.locator('#rideLegend summary').click();
  await expect(page.locator('#rideLegend li').filter({hasText:'Ideal + Good:'}).first()).toContainText('rating: ideal');
  await expect(page.locator('#rideLegend li').filter({hasText:'Ideal + Good:'}).first()).toContainText('7h;');
  await page.getByRole('button', {name:/Range:/}).click();
  await page.getByRole('button', {name:/Range:/}).click();
  await expect(page.getByRole('button', {name:/Range: 7/})).toBeVisible();
  await expect(page.locator('#rideLegend')).toContainText('qualifying riding');
  await page.getByRole('button', {name:/Range:/}).click();
  await expect(page.getByRole('button', {name:/Range: 15d/})).toBeVisible();
  await expect(page.locator('#rideLegend')).toContainText('qualifying riding');
  await page.locator('#mainScrollScale').evaluate(slider=>{
    slider.value = slider.min;
    slider.dispatchEvent(new Event('input', {bubbles:true}));
  });
  await expect.poll(()=>page.locator('#chartScroll').evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
  await page.locator('#chartScroll').evaluate(el=>{ el.scrollLeft = el.scrollWidth; });
  await expect(page.locator('#rideLegend')).toContainText('Ideal (I)');
});

test('metric settings round-trip and OpenWeatherMap omitted precipitation follows provider semantics', async ({page})=>{
  await prepareForecast(page);
  await page.getByRole('button', {name:/Menu/}).click();
  await page.locator('#mUnitsToggle').click();
  await page.getByRole('button', {name:'Ideal Riding Options'}).click();
  await expect(page.locator('#rideIdealMin')).toHaveValue('15.556');
  await page.locator('#rideIdealMin').fill('20');
  await page.getByRole('button', {name:'Save', exact:true}).click();
  const result = await page.evaluate(()=>{
    const data = buildDataFromOpenWeatherMap({
      timezone:'America/New_York', timezone_offset:-18000,
      hourly:[{dt:Date.parse('2026-11-02T18:00:00Z')/1000,temp:20,feels_like:20,wind_speed:1,wind_deg:0,pop:0},
              {dt:Date.parse('2026-11-02T19:00:00Z')/1000,temp:20,feels_like:20,wind_speed:1,wind_deg:0,pop:0,rain:null}],
      daily:[]
    });
    const normalized = buildDataFromLive(data);
    return {settings:rideSettings, rain:normalized.hourly.map(h=>h.rideRainMm), snow:normalized.hourly.map(h=>h.rideSnowMm)};
  });
  expect(result.settings.ideal.minTemp).toBe(68);
  expect(result.settings.ideal.maxTemp).toBe(90);
  expect(result.rain).toEqual([0,null]);
  expect(result.snow).toEqual([0,0]);
});

test('riding periods expire as time advances without fetching a new forecast', async ({page})=>{
  await prepareForecast(page);
  await openOptions(page);
  await page.getByLabel('Show riding windows').check();
  await page.getByRole('button', {name:'Cancel'}).click();
  expect(await page.evaluate(()=>chart.$rideResult.days['2026-11-02'])).toBe('ideal');
  const updated = await page.evaluate(time=>{
    Date.now = ()=>time;
    refreshRideWindows();
    return {day:chart.$rideResult.days['2026-11-02'], nextDay:chart.$rideResult.days['2026-11-03']};
  }, start + 22.5 * hour);
  expect(updated.day).toBeUndefined();
  expect(updated.nextDay).toBe('ideal');
});

test('riding-period list shows actual temperature range and remaining duration in selected units', async ({page})=>{
  await prepareForecast(page);
  await page.evaluate(()=>{
    currentDataset.hourly[16].temperatureF = 65;
    currentDataset.hourly[18].temperatureF = 80;
    currentDataset.hourly[22].temperatureF = 77;
    buildChart(currentDataset);
  });
  await openOptions(page);
  await page.getByLabel('Show riding windows').check();
  await page.getByRole('button', {name:'Cancel'}).click();
  await page.locator('#rideLegend summary').click();
  const firstPeriod = page.locator('#rideLegend li').first();
  await expect(firstPeriod).toContainText('7h; 65–80°F');

  await page.getByRole('button', {name:/Menu/}).click();
  await page.locator('#mUnitsToggle').click();
  await expect(page.locator('#rideLegend details')).toHaveAttribute('open', '');
  await expect(firstPeriod).toContainText('7h; 18–27°C');

  await page.evaluate(time=>{
    Date.now = ()=>time;
    refreshRideWindows();
  }, start + 16.5 * hour);
  await expect(page.locator('#rideLegend details')).toHaveAttribute('open', '');
  await expect(firstPeriod).toContainText('6h 30m; 18–27°C');
});

test('panel navigation keeps edits and validates hidden panels before saving', async ({page})=>{
  await prepareForecast(page);
  await openOptions(page);
  await page.locator('#rideIdealMin').fill('65');
  await page.getByRole('button', {name:'Schedule', exact:true}).click();
  await page.locator('#rideMinimumHours').fill('3');
  await page.getByRole('button', {name:'Road Drying'}).click();
  await page.locator('#rideDryingHours').fill('0');
  await page.getByRole('button', {name:'Conditions', exact:true}).click();
  await expect(page.locator('#rideIdealMin')).toHaveValue('65');
  await page.getByRole('button', {name:'Save', exact:true}).click();
  await expect(page.locator('#rideError')).toContainText('Drying time');
  await expect(page.locator('#rideDryingHours')).toBeVisible();
  await expect(page.locator('#rideDryingHours')).toBeFocused();
  await page.locator('#rideDryingHours').fill('2');
  await page.getByRole('button', {name:'Save', exact:true}).click();
  await expect(page.locator('#rideOptionsDialog')).toHaveCount(0);
  await openOptions(page);
  await expect(page.locator('#rideIdealMin')).toHaveValue('65');
  await page.getByRole('button', {name:'Schedule', exact:true}).click();
  await expect(page.locator('#rideMinimumHours')).toHaveValue('3');
  await page.getByRole('button', {name:'Road Drying'}).click();
  await expect(page.locator('#rideDryingHours')).toHaveValue('2');
  await page.getByRole('button', {name:'Conditions', exact:true}).click();
  await page.locator('#rideGoodWind').fill('5');
  await page.getByRole('button', {name:'Save', exact:true}).click();
  await expect(page.locator('#rideError')).toContainText('must include all ideal');
  await expect(page.locator('#rideGoodWind')).toBeFocused();
});

test('Debug copies all current riding settings as shareable JSON', async ({page})=>{
  await prepareForecast(page);
  await openOptions(page);
  await page.evaluate(()=>{
    window.debugClipboardText = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable:true,
      value:{writeText:async text=>{ window.debugClipboardText = text; }}
    });
  });
  await page.getByLabel('Show riding windows').check();
  await page.locator('#rideIdealMin').fill('65');
  await page.getByRole('button', {name:'Schedule', exact:true}).click();
  await page.locator('#rideWeekendStart').selectOption('13');
  await page.locator('#rideMinimumHours').fill('3');
  await page.getByRole('button', {name:'Road Drying'}).click();
  await page.locator('#rideDryingHours').fill('2');
  await page.getByRole('button', {name:'Debug', exact:true}).click();
  await expect(page.locator('#rideDebugStatus')).toHaveText('Riding settings copied as JSON.');
  const debugInfo = await page.evaluate(()=>JSON.parse(window.debugClipboardText));
  expect(debugInfo.application).toBe('PEVcast');
  expect(debugInfo.format).toBe('riding-options-debug-v1');
  expect(debugInfo.scheduleTimeZone).toBe('UTC');
  expect(debugInfo.settings).toEqual({
    enabled:true,
    ideal:{minTemp:65,maxTemp:90,maxProbability:10,maxWind:10},
    good:{minTemp:55,maxTemp:95,maxProbability:30,maxWind:11},
    weekday:{start:16,end:23},
    weekend:{start:13,end:23},
    minimumHours:3,
    dryingHours:2
  });
  await page.evaluate(()=>{ navigator.clipboard.writeText = async()=>{ throw new Error('clipboard denied'); }; });
  await page.getByRole('button', {name:'Debug', exact:true}).click();
  await expect(page.locator('#rideDebugStatus')).toHaveText('Unable to copy settings. Check clipboard permission and try again.');
});

test('mobile dialog retains visible toolbar and back closes it', async ({page})=>{
  await page.setViewportSize({width:360,height:640});
  await prepareForecast(page);
  await openOptions(page);
  for(const name of ['Conditions','Schedule','Road Drying']){
    await page.getByRole('button', {name, exact:true}).click();
    const positions = await page.evaluate(()=>{
      const toolbar = document.querySelector('.ride-dialog-toolbar').getBoundingClientRect();
      const dialog = document.querySelector('#rideOptionsDialog').getBoundingClientRect();
      return {bottom:toolbar.bottom, top:toolbar.top, viewportBottom:dialog.bottom};
    });
    expect(positions.bottom).toBeLessThanOrEqual(positions.viewportBottom + 1);
    expect(positions.top).toBeGreaterThan(0);
    await expect(page.getByRole('button', {name:'Save', exact:true})).toBeVisible();
  }
  await page.evaluate(()=>history.back());
  await expect(page.locator('#rideOptionsDialog')).toHaveCount(0);
});

test('rider assets are cached and available offline', async ({page, context})=>{
  await prepareForecast(page);
  await page.waitForFunction(()=>navigator.serviceWorker?.controller, null, {timeout:20000});
  await expect.poll(async ()=>page.evaluate(async ()=>{
    const responses = await Promise.all(['ride-core.js','ride-ui.js','icons/ride-rider.png'].map(path=>caches.match(new URL(path, location.href).href)));
    return responses.every(response=>response?.ok);
  }), {timeout:20000}).toBe(true);
  await context.setOffline(true);
  const asset = await page.evaluate(async ()=>{
    const response = await fetch('icons/ride-rider.png');
    return {ok:response.ok, type:response.headers.get('content-type'), size:(await response.blob()).size};
  });
  expect(asset.ok).toBe(true);
  expect(asset.type).toContain('image/png');
  expect(asset.size).toBeGreaterThan(100);
});

test('rider assets work offline when the app is hosted under a subpath', async ({page, context})=>{
  const server = http.createServer((request, response)=>{
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if(!pathname.startsWith('/PEVcast/') || pathname.includes('..')){ response.writeHead(404).end(); return; }
    const name = decodeURIComponent(pathname.slice('/PEVcast/'.length)) || 'index.html';
    const file = path.join(process.cwd(), name.replace(/\//g, path.sep));
    fs.readFile(file, (error, contents)=>{
      if(error){ response.writeHead(404).end(); return; }
      const type = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json'}[path.extname(file)] || 'application/octet-stream';
      response.writeHead(200, {'content-type':type}).end(contents);
    });
  });
  await new Promise(resolve=>server.listen(0, '127.0.0.1', resolve));
  try{
    await prepareForecast(page, `http://127.0.0.1:${server.address().port}/PEVcast/index.html`);
    await page.waitForFunction(()=>navigator.serviceWorker?.controller, null, {timeout:20000});
    const scope = await page.evaluate(async ()=>(await navigator.serviceWorker.ready).scope);
    expect(new URL(scope).pathname).toBe('/PEVcast/');
    await expect.poll(()=>page.evaluate(async ()=>{
      const results = await Promise.all(['ride-core.js','ride-ui.js','icons/ride-rider.png'].map(asset=>caches.match(new URL(asset, location.href).href)));
      return results.every(result=>result?.ok);
    }), {timeout:20000}).toBe(true);
    await context.setOffline(true);
    expect(await page.evaluate(async ()=>(await fetch('icons/ride-rider.png')).ok)).toBe(true);
  }finally{
    await context.setOffline(false);
    await new Promise((resolve, reject)=>server.close(error=>error ? reject(error) : resolve()));
  }
});
