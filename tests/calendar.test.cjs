// node --test work/taper/tests/calendar.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  TrainingCalendar: { rotationSlots, letter, today, stamp, validDate, hasWork, validKey },
} = require('./support/load.js')();
const required = Array.from({ length: 6 }, (_, i) => '1-' + i);
const draft = (row) => ({ finished: false, entries: { 12: [null, row] } });
const done = { finished: true, completedOn: '2026-03-08' };

test('each rotation has six workouts and Recovery with stable keys', () => {
  for (const n of [1, 2, 8, 9, 52, 2000]) {
    const slots = rotationSlots(n);
    assert.equal(slots.length, 7);
    for (const [day, slot] of slots.entries()) {
      assert.deepEqual({ ...slot }, { week: n, day, key: n + '-' + day });
      assert.ok(validKey(slot.key));
      assert.equal(letter(day), day === 6 ? 'Recovery' : 'ABCDEF'[day]);
    }
  }
  for (const key of ['0-0', '01-2', '-1-3', '1-7', 'Infinity-1', '99999999999999999999-1'])
    assert.equal(validKey(key), false);
});

test('a draft requires a value, a checked set or captured strokes', () => {
  for (const log of [
    null,
    undefined,
    {},
    { entries: {} },
    draft(null),
    { entries: { 1: [] }, notes: 'planned', chosen: { 2: 3 }, workedOn: '2026-03-08' },
    draft({ w: '', r: '', done: false, ink: { w: [], r: [] } }),
  ]) {
    assert.equal(hasWork(log), false);
  }
  for (const row of [
    { w: '0' },
    { w: '12.5' },
    { r: '7' },
    { done: true },
    { ink: { w: [[1, 2]] } },
    { ink: { r: [[2, 3]] } },
  ]) {
    assert.equal(hasWork(draft(row)), true);
  }
});

test('prioritize a real active draft, then other drafts in order, then the earliest gap', () => {
  const state = {
    rotation: 5,
    active: '5-5',
    logs: {
      '5-0': done,
      '5-5': draft({ r: '13' }),
      '5-4': draft({ w: '10' }),
      '5-3': draft({ done: true }),
      '8-2': draft({ r: '9' }),
    },
  };
  const saved = JSON.stringify(state);
  assert.equal(today(state).key, '5-5');
  assert.equal(JSON.stringify(state), saved);
  for (const [finished, next] of [
    ['5-5', '5-3'],
    ['5-3', '5-4'],
    ['5-4', '5-1'],
  ]) {
    state.logs[finished].finished = true;
    assert.equal(today(state).key, next);
  }
  for (const active of ['8-2', '4-1', '1-0', '5-6', 'invalid', null]) {
    state.active = active;
    state.logs['5-2'] = draft({ w: '', r: '' });
    state.logs['5-6'] = draft({ r: '8' });
    assert.equal(today(state).key, '5-1');
  }
});

test('Recovery stays open after F until the next rotation is started', () => {
  for (const rotation of [1, 8, 9, 54, 2500]) {
    const state = { rotation, logs: {} };
    for (let day = 0; day < 6; day++) {
      const key = rotation + '-' + day;
      assert.equal(today(state).key, key);
      state.logs[key] = done;
    }
    assert.equal(today(state, new Date(2050, 0, 5)).key, rotation + '-6');
    delete state.logs[rotation + '-2'];
    assert.equal(today(state).key, rotation + '-2');
  }
});

test('only current-cycle logs count, including legacy finished timestamps', () => {
  const logs = Object.fromEntries(required.map((key) => [key, done]));
  const state = { week: 8, day: 5, archives: [{ logs }], logs: {} };
  assert.equal(today(state).key, '1-0');
  state.logs['1-0'] = { finished: 1772928000000 };
  state.logs['1-1'] = { finished: 0 };
  assert.equal(today(state).key, '1-1');
  state.logs = {};
  assert.equal(today(state).key, '1-0');
});

test('date validation rejects nonexistent dates and non-ISO labels', () => {
  for (const s of ['2024-02-29', '2000-02-29', '2026-01-01', '2026-12-31'])
    assert.equal(validDate(s), true);
  for (const s of [
    null,
    42,
    {},
    '',
    '2026-2-03',
    '2026-13-01',
    '2026-04-31',
    '2026-02-29',
    '1900-02-29',
    '2026-02-03T00:00:00Z',
  ])
    assert.equal(validDate(s), false);
});

test('local date stamps change across time zones and DST while the queue remains unchanged', () => {
  const savedTZ = process.env.TZ;
  const state = {
    week: 7,
    day: 5,
    anchor: '2000-09-11',
    dates: { 1: '2026-03-08' },
    restDate: '2026-03-09',
    lastFinished: '1-5',
    logs: Object.fromEntries(required.slice(0, 6).map((key) => [key, done])),
  };
  const instant = new Date('2026-03-08T04:30:00Z');
  try {
    for (const [zone, localDate] of Object.entries({
      'America/New_York': '2026-03-07',
      'Pacific/Honolulu': '2026-03-07',
      UTC: '2026-03-08',
      'Asia/Kathmandu': '2026-03-08',
      'Europe/Berlin': '2026-03-08',
      'Australia/Lord_Howe': '2026-03-08',
    })) {
      process.env.TZ = zone;
      assert.equal(stamp(instant), localDate, zone);
      assert.equal(today(state, instant).stamp, localDate, zone);
      for (const text of [
        '2000-09-11',
        '2026-03-07',
        '2026-03-08',
        '2026-03-09',
        '2026-11-01',
        '2036-01-01',
      ]) {
        for (const time of ['00:01', '23:59']) {
          const now = new Date(text + 'T' + time + ':00');
          assert.deepEqual({ ...today(state, now) }, { week: 1, day: 6, key: '1-6', stamp: text }, zone);
          const resumed = { ...state, active: '2-2', logs: { ...state.logs, '2-2': draft({ w: '3' }) } };
          assert.equal(today(resumed, now).key, '2-2', zone);
        }
      }
    }
  } finally {
    if (savedTZ === undefined) delete process.env.TZ;
    else process.env.TZ = savedTZ;
  }
});
