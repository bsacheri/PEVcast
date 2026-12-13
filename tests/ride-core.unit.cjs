const { test } = require('node:test');
const assert = require('node:assert/strict');
const RideCore = require('../ride-core.js');

const start = Date.parse('2026-11-02T00:00:00Z');
const now = start;

function forecast(count = 48) {
  return {
    timezone: 'UTC',
    ridePrecipConvention: 'current',
    hourly: Array.from({length:count}, (_, index)=>({
      time: new Date(start + index * RideCore.HOUR).toISOString().slice(0, 16),
      temperatureF: 70, windMph: 5, precipProb: 0, rideRainMm: 0, rideSnowMm: 0
    }))
  };
}

function allHours() {
  const settings = RideCore.defaultSettings();
  for (const day of RideCore.DAYS) settings.schedule[day] = {enabled:true, start:0, end:24};
  return settings;
}

test('new activity icons are valid riding settings', ()=>{
  for (const vehicle of ['hiking', 'jogging', 'bicycle', 'motorcycle']) {
    const settings = RideCore.defaultSettings();
    settings.vehicle = vehicle;
    assert.equal(RideCore.validateSettings(settings), null);
  }
  const settings = RideCore.defaultSettings();
  settings.vehicle = 'unsupported';
  assert.equal(RideCore.validateSettings(settings), 'Choose a supported riding vehicle.');
});

test('default weekday and weekend schedules and inclusive temperatures', ()=>{
  const data = forecast(7 * 24);
  data.hourly[16].temperatureF = 60;
  data.hourly[17].temperatureF = 90;
  const result = RideCore.calculate(data, RideCore.defaultSettings(), now);
  assert.deepEqual(result.windows.map(w=>[w.date, w.startIndex, w.endIndex, w.kind]), [
    ['2026-11-02',16,22,'ideal'], ['2026-11-03',40,46,'ideal'],
    ['2026-11-04',64,70,'ideal'], ['2026-11-05',88,94,'ideal'],
    ['2026-11-06',112,118,'ideal'], ['2026-11-07',132,142,'ideal'],
    ['2026-11-08',156,166,'ideal']
  ]);
});

test('daily schedules independently control local-day windows and disabled-day warnings', ()=>{
  const data = forecast(7 * 24);
  const settings = allHours();
  settings.dryingHours = 0;
  for (const [index, day] of RideCore.DAYS.entries()) settings.schedule[day] = {enabled:true, start:index+1, end:index+3};
  settings.schedule.wednesday.enabled = false;
  data.hourly[2*24+3].precipProb = null;
  const result = RideCore.calculate(data, settings, now);
  assert.deepEqual(result.windows.map(w=>[w.date,w.startIndex,w.endIndex]), [
    ['2026-11-02',1,2], ['2026-11-03',26,27], ['2026-11-05',76,77],
    ['2026-11-06',101,102], ['2026-11-07',126,127], ['2026-11-08',151,152]
  ]);
  assert.equal(result.warning, null);
  for (const day of RideCore.DAYS) settings.schedule[day].enabled = false;
  assert.deepEqual(RideCore.calculate(data, settings, now).windows, []);
});

test('daily schedules follow forecast-local dates across midnight and daylight saving', ()=>{
  const times = ['2026-03-07T23:00','2026-03-08T00:00','2026-03-08T01:00','2026-03-08T03:00'];
  const data = {
    timezone:'America/New_York', ridePrecipConvention:'current',
    hourly:times.map(time=>({time,temperatureF:70,windMph:5,precipProb:0,rideRainMm:0,rideSnowMm:0}))
  };
  const settings = allHours();
  settings.dryingHours = 0;
  settings.minimumHours = 1;
  settings.schedule.saturday.enabled = false;
  settings.schedule.sunday = {enabled:true,start:0,end:4};
  const result = RideCore.calculate(data, settings, Date.parse('2026-03-08T04:00:00Z'));
  assert.deepEqual(result.windows.map(w=>[w.date,w.startIndex,w.endIndex]), [['2026-03-08',1,3]]);
});

test('exclusive rain and wind thresholds and minimum-length windows', ()=>{
  const data = forecast(12);
  const settings = allHours();
  data.hourly[1].temperatureF = 40;
  data.hourly[2].precipProb = 10;
  data.hourly[3].precipProb = 29;
  data.hourly[4].precipProb = 30;
  data.hourly[5].windMph = 10;
  data.hourly[6].windMph = 10.9;
  data.hourly[7].windMph = 11;
  data.hourly[8].temperatureF = 55;
  data.hourly[9].temperatureF = 95;
  data.hourly[10].temperatureF = 95.1;
  const result = RideCore.calculate(data, settings, now);
  assert.deepEqual(result.windows.map(w=>[w.startIndex,w.endIndex,w.kind]), [
    [2,3,'good'], [5,6,'good'], [8,9,'good']
  ]);
  assert.equal(result.days['2026-11-02'], 'good');
});

test('touching Good and Ideal hours combine to meet the minimum and rate the day Ideal', ()=>{
  const data = forecast(12);
  const settings = allHours();
  data.hourly[1].temperatureF = 40;
  data.hourly[2].windMph = 10;
  data.hourly[3].windMph = 5;
  data.hourly[4].windMph = 11;
  data.hourly[5].windMph = 10;
  data.hourly[6].windMph = 10;
  const result = RideCore.calculate(data, settings, now);
  assert.deepEqual(result.windows.map(w=>[w.startIndex,w.endIndex,w.kind]), [
    [2,2,'good'], [3,3,'ideal'], [5,6,'good'], [7,11,'ideal']
  ]);
  assert.equal(result.days['2026-11-02'], 'ideal');
});

test('mixed Good and Ideal spans count toward one minimum-length period but gaps do not', ()=>{
  const data = forecast(14);
  const settings = allHours();
  settings.minimumHours = 4;
  data.hourly[1].temperatureF = 40;
  data.hourly[2].windMph = 10;
  data.hourly[5].precipProb = 10;
  data.hourly[6].precipProb = 10;
  data.hourly[7].precipProb = 10;
  data.hourly[8].precipProb = 10;
  data.hourly[9].rideRainMm = 1;
  const result = RideCore.calculate(data, settings, now);
  assert.deepEqual(result.windows.map(w=>[w.startIndex,w.endIndex,w.kind]), [
    [2,2,'good'], [3,4,'ideal'], [5,8,'good']
  ]);
  assert.deepEqual(result.periods.map(period=>[
    period.startIndex,period.endIndex,period.kind,period.segments.map(segment=>segment.kind)
  ]), [[2,8,'ideal',['good','ideal','good']]]);
  assert.equal(result.days['2026-11-02'], 'ideal');
});

test('rain resets drying time, including rain outside the schedule and across midnight', ()=>{
  const data = forecast(48);
  const settings = allHours();
  settings.dryingHours = 2;
  data.hourly[22].rideRainMm = 1;
  data.hourly[24].rideRainMm = 0.1;
  const result = RideCore.calculate(data, settings, now);
  assert.deepEqual(result.windows.map(w=>[w.startIndex,w.endIndex]), [[2,21],[27,47]]);
});

test('unknown, missing, and gapped rain data cannot establish dry time', ()=>{
  const data = forecast(12);
  const settings = allHours();
  data.hourly[3].rideRainMm = null;
  data.hourly[7].rideSnowMm = null;
  data.hourly[10].time = '2026-11-02T11:00';
  const result = RideCore.calculate(data, settings, now);
  assert.deepEqual(result.windows.map(w=>[w.startIndex,w.endIndex]), [[1,2],[5,6],[8,9]]);
  assert.match(result.warning, /unavailable/);
  assert.match(result.warning, /2026-11-02T03:00.*riding rain/);
});

test('trailing forecast hours beyond complete API data do not create warnings', ()=>{
  const data = forecast(8);
  const settings = allHours();
  settings.dryingHours = 0;
  data.hourly[6].rideRainMm = null;
  data.hourly[6].rideSnowMm = null;
  data.hourly[6].precipProb = null;
  data.hourly[7].rideRainMm = null;
  data.hourly[7].rideSnowMm = null;
  data.hourly[7].precipProb = null;
  const result = RideCore.calculate(data, settings, now);
  assert.equal(result.warning, null);
});

test('snow is excluded but does not impose a snow-clearing delay', ()=>{
  const data = forecast(8);
  const settings = allHours();
  data.hourly[3].rideSnowMm = 0.2;
  assert.deepEqual(RideCore.calculate(data, settings, now).windows.map(w=>[w.startIndex,w.endIndex]), [[1,2],[4,7]]);
});

test('snow or unknown snow does not count toward drying after rain', ()=>{
  const data = forecast(9);
  const settings = allHours();
  data.hourly[2].rideRainMm = 1;
  data.hourly[3].rideSnowMm = 0.1;
  data.hourly[4].rideSnowMm = null;
  assert.deepEqual(RideCore.calculate(data, settings, now).windows.map(w=>[w.startIndex,w.endIndex]), [[6,8]]);
});

test('remaining time, not the original run length, determines qualification', ()=>{
  const data = forecast(4);
  const settings = allHours();
  assert.deepEqual(RideCore.calculate(data, settings, start + 1.5 * RideCore.HOUR).windows.map(w=>[w.startIndex,w.endIndex,w.startFraction]), [[1,3,0.5]]);
  assert.equal(RideCore.calculate(data, settings, start + 2.5 * RideCore.HOUR).windows.length, 0);
});

test('Open-Meteo precipitation applies to the preceding hour', ()=>{
  const data = forecast(12);
  data.ridePrecipConvention = 'preceding';
  data.hourly[3].rideRainMm = 1;
  data.hourly[6].precipProb = 30;
  const result = RideCore.calculate(data, allHours(), now);
  assert.deepEqual(result.windows.map(w=>[w.startIndex,w.endIndex]), [[6,10]]);
});

test('timezone conversion handles repeated fall DST hours and missing timezone', ()=>{
  const hourly = ['00:00','01:00','01:00','02:00','03:00'].map(time=>({time:`2026-11-01T${time}`}));
  const epochs = RideCore.resolveHours(hourly, 'America/New_York');
  assert.deepEqual(epochs.map((epoch,index)=>index ? epoch-epochs[index-1] : 0), [0,RideCore.HOUR,RideCore.HOUR,RideCore.HOUR,RideCore.HOUR]);
  assert.match(RideCore.calculate({hourly, timezone:null}, allHours(), now).warning, /timezone/);
});

test('timezone conversion handles the spring-forward gap in actual elapsed time', ()=>{
  const hourly = ['00:00','01:00','03:00','04:00'].map(time=>({time:`2026-03-08T${time}`}));
  const epochs = RideCore.resolveHours(hourly, 'America/New_York');
  assert.deepEqual(epochs.map((epoch,index)=>index ? epoch-epochs[index-1] : 0), [0,RideCore.HOUR,RideCore.HOUR,RideCore.HOUR]);
});

test('missing forecast probability is unclassified and reported', ()=>{
  const data = forecast(7);
  data.hourly[3].precipProb = null;
  const result = RideCore.calculate(data, allHours(), now);
  assert.deepEqual(result.windows.map(w=>[w.startIndex,w.endIndex]), [[1,2],[4,6]]);
  assert.match(result.warning, /unavailable/);
});

test('settings validation enforces nested thresholds and same-day windows', ()=>{
  const settings = allHours();
  settings.good.maxWind = 9;
  assert.match(RideCore.validateSettings(settings), /include/);
  settings.good.maxWind = 11;
  settings.schedule.monday = {enabled:true,start:20,end:2};
  assert.match(RideCore.validateSettings(settings), /schedule/);
  settings.schedule.monday.enabled = false;
  assert.equal(RideCore.validateSettings(settings), null);
  settings.schedule.monday = {enabled:true,start:16,end:23};
  settings.dryingHours = 0;
  assert.equal(RideCore.validateSettings(settings), null);
  settings.minimumHours = 0;
  assert.equal(RideCore.validateSettings(settings), null);
});
