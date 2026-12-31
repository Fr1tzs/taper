// node --test work/taper/tests/calendar.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'calendar.js'), 'utf8'), sandbox);
const { slots, letter, today, stamp, validDate, hasWork } = sandbox.window.TrainingCalendar;
const required = Array.from({length:48}, (_,i) => (1 + Math.floor(i/6)) + '-' + (i%6));
const draft = row => ({finished:false,entries:{12:[null,row]}});
const done = {finished:true,completedOn:'2026-03-08'};

test('all 56 slots expose stable week, zero-based day, key and letter', () => {
  assert.equal(slots.length, 56);
  for (let i=0;i<56;i++) {
    const week = Math.floor(i/7)+1, day = i%7;
    assert.deepEqual({...slots[i]}, {week,day,key:week+'-'+day});
    assert.equal(letter(day), 'ABCDEFG'[day]);
  }
});

test('a draft requires a value, a checked set or captured strokes', () => {
  for (const log of [null, undefined, {}, {entries:{}}, draft(null),
    {entries:{1:[]},notes:'planned',chosen:{2:3},workedOn:'2026-03-08'},
    draft({w:'',r:'',done:false,ink:{w:[],r:[]}})]) {
    assert.equal(hasWork(log), false);
  }
  for (const row of [{w:'0'},{w:'12.5'},{r:'7'},{done:true},
    {ink:{w:[[1,2]]}},{ink:{r:[[2,3]]}}]) {
    assert.equal(hasWork(draft(row)), true);
  }
});

test('prioritize a real active draft, then other drafts in order, then the earliest gap', () => {
  const state = {active:'5-1', logs:{
    '1-0':done, '5-1':draft({r:'13'}), '2-4':draft({w:'10'}), '1-3':draft({done:true})
  }};
  const saved = JSON.stringify(state);
  assert.equal(today(state).key, '5-1');
  assert.equal(JSON.stringify(state), saved, 'reading the schedule must leave the state unchanged');
  state.logs['5-1'].finished = true;
  assert.equal(today(state).key, '1-3');
  state.logs['1-3'].finished = true;
  assert.equal(today(state).key, '2-4');
  state.logs['2-4'].finished = true;
  assert.equal(today(state).key, '1-1');
  for (const active of ['8-5', '4-1', '1-0', '7-6', 'invalid', null]) {
    state.active = active;
    state.logs['8-5'] = draft({w:'',r:''});
    state.logs['7-6'] = draft({r:'8'});
    assert.equal(today(state).key, '1-1');
  }
});

test('each of 48 required slots immediately advances, G stays manual, then W8 F marks completion', () => {
  const date = new Date(2026,2,8,10);
  const state = {logs:{}};
  for (let w=1;w<=8;w++) {
    state.logs[w+'-6'] = w%2 ? done : draft({r:'3'});
  }
  for (const key of required) {
    const next = today(state,date);
    assert.equal(next.key, key);
    assert.ok(!next.complete);
    state.lastFinished = key;
    state.logs[key] = done;
  }
  state.active = '8-6';
  assert.deepEqual({...today(state,date)}, {week:8,day:5,key:'8-5',stamp:'2026-03-08',complete:true});
  // Any incomplete slot must reopen the cycle, even if later slots are done.
  for (const key of required) {
    delete state.logs[key];
    const next = today(state,date);
    assert.equal(next.key,key);
    assert.ok(!next.complete);
    state.logs[key] = done;
  }
});

test('only current-cycle logs count, including legacy finished timestamps', () => {
  const logs = Object.fromEntries(required.map(key => [key,done]));
  const state = {week:8,day:5,archives:[{logs}],logs:{}};
  assert.equal(today(state).key,'1-0');
  state.logs['1-0'] = {finished:1772928000000};
  state.logs['1-1'] = {finished:0};
  assert.equal(today(state).key,'1-1');
  state.logs = {};
  assert.equal(today(state).key,'1-0');
});

test('date validation rejects nonexistent dates and non-ISO labels', () => {
  for (const s of ['2024-02-29','2000-02-29','2026-01-01','2026-12-31']) assert.equal(validDate(s),true);
  for (const s of [null,42,{},'','2026-2-03','2026-13-01','2026-04-31','2026-02-29',
    '1900-02-29','2026-02-03T00:00:00Z']) assert.equal(validDate(s),false);
});

test('local date stamps change across time zones and DST while the queue remains unchanged', () => {
  const savedTZ = process.env.TZ;
  const state = {week:7,day:5,anchor:'2000-09-11',dates:{1:'2026-03-08'},restDate:'2026-03-09',
    lastFinished:'1-5',logs:Object.fromEntries(required.slice(0,6).map(key => [key,done]))};
  const instant = new Date('2026-03-08T04:30:00Z');
  try {
    for (const [zone,localDate] of Object.entries({
      'America/New_York':'2026-03-07', 'Pacific/Honolulu':'2026-03-07', UTC:'2026-03-08',
      'Asia/Kathmandu':'2026-03-08', 'Europe/Berlin':'2026-03-08', 'Australia/Lord_Howe':'2026-03-08'
    })) {
      process.env.TZ = zone;
      assert.equal(stamp(instant),localDate,zone);
      assert.equal(today(state,instant).stamp,localDate,zone);
      for (const text of ['2000-09-11','2026-03-07','2026-03-08','2026-03-09','2026-11-01','2036-01-01']) {
        for (const time of ['00:01','23:59']) {
          const now = new Date(text + 'T' + time + ':00');
          assert.deepEqual({...today(state,now)}, {week:2,day:0,key:'2-0',stamp:text}, zone);
          const resumed = {...state,active:'2-2',logs:{...state.logs,'2-2':draft({w:'3'})}};
          assert.equal(today(resumed,now).key,'2-2',zone);
        }
      }
    }
  } finally {
    if (savedTZ === undefined) delete process.env.TZ;
    else process.env.TZ = savedTZ;
  }
});
