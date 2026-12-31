'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Tracker, Program, TrainingCalendar: cal, LogData } = require('./support/load.js')();
const { getSession } = Program;
const { fresh, emptyLog, rotationRecord, advance, previous, historyAfter } = Tracker;
const row = (w = '25', r = '12') => ({ w, r, done: true });
function logged(entries = {}) {
  return { ...emptyLog(), entries, finished: true, completedOn: '2026-03-10' };
}

test('the ramp happens once and A–F plus Recovery keeps history and load advice for years', () => {
  let v = fresh();
  const cycles = [];
  for (let round = 1; round <= 110; round++) {
    assert.equal(v.rotation, round);
    const p = getSession(round, 0);
    assert.deepEqual(
      Array.from(p.slots, (s) => s.sets),
      round <= 2 ? [2, 2, 2] : round <= 4 ? [3, 3, 2] : [3, 4, 2]
    );
    assert.equal(getSession(round, 6).slots.length, 0);
    if (round > 1) {
      assert.equal(previous(v, 0).length, round <= 3 ? 2 : 3);
      const sessions = Tracker.recent(v, 0);
      const weights = Tracker.recommendedWeights(p.slots[0], sessions, {
        equipment: 'elite',
        today: '2026-03-11',
      });
      assert.ok(weights.every((n) => n === (round === 3 ? 25 : 27.5)));
    }
    for (let d = 0; d < 6; d++) {
      const next = cal.today(v);
      assert.equal(next.key, round + '-' + d);
      const l = (v.logs[next.key] = logged());
      for (const slot of getSession(round, d).slots) {
        l.entries[slot.id] = Array.from({ length: slot.sets }, () =>
          row(Tracker.weighted(slot.id) ? '25' : '')
        );
      }
    }
    assert.equal(cal.today(v).day, 6);
    v.logs[round + '-6'] = { ...emptyLog(), notes: 'Recovery ' + round, reflection: ['F', 'B', 'A'] };
    const record = rotationRecord(v, '2026-03-11');
    cycles.push(record);
    v = advance(v, record, 'r' + round);
    assert.equal(v.archives.length, round);
    assert.equal(v.archives.at(-1).workouts, 6);
    assert.equal(v.archives.at(-1).sets, round <= 2 ? 40 : round <= 4 ? 54 : 60);
    assert.ok(Object.keys(v.logs).length === 0);
    assert.equal(v.trends[0].length, round === 1 ? 2 : Tracker.historyLimit);
  }
  const restored = LogData.parseBackup(
    JSON.parse(JSON.stringify({ format: 'taper-cycles-v1', active: v, cycles }))
  );
  assert.equal(cal.today(restored.active).key, '111-0');
  assert.equal(restored.cycles[7].logs['8-6'].notes, 'Recovery 8');
  assert.equal(restored.cycles[91].logs['92-6'].reflection[1], 'B');
  assert.deepEqual(structuredClone(restored.active.trends), structuredClone(v.trends));
  assert.equal(
    restored.active.archives.reduce((n, a) => n + a.workouts, 0),
    660
  );
});

test('upgrades ignore empty previews, preserve optional history and resume a draft without losing later work', () => {
  const old = fresh();
  delete old.rotation;
  old.week = 8;
  old.day = 5;
  old.active = '4-2';
  old.logs['8-5'] = emptyLog();
  old.logs['3-6'] = logged({ 11: [row('15', '10')] });
  old.logs['4-2'] = { ...emptyLog(), entries: { 7: [row()] }, notes: 'Continue here' };
  old.logs['5-1'] = logged({ 4: [row()] });
  const v = LogData.validate(old);
  assert.equal(cal.today(v).key, '4-2');
  assert.equal(getSession(3, 6, v.logs['3-6']).optional, true);
  assert.equal(getSession(3, 6).slots.length, 0);
  for (let d = 0; d < 6; d++) (v.logs['4-' + d] ??= emptyLog()).finished = true;
  const record = rotationRecord(v);
  const next = advance(v, record, 'key');
  assert.equal(record.logs['4-2'].notes, 'Continue here');
  assert.equal(record.logs['5-1'], undefined);
  assert.equal(next.logs['5-1'].entries[4][0].w, '25');
  assert.equal(next.rotation, 5);
  assert.equal(next.carry[11][0].w, '15');
  assert.equal(next.carry[4], undefined);
});

test('previously repeated programs preserve old set counts, then stay at full volume after upgrading', () => {
  const old = fresh();
  delete old.rotation;
  old.archives = [{ key: 'old', workouts: 48, sets: 400 }];
  old.logs['1-0'] = logged({ 0: [row(), row()] });
  old.lastFinished = '1-0';
  const v = LogData.validate(old);
  assert.equal(cal.today(v).key, '9-1');
  assert.equal(v.lastFinished, '9-0');
  assert.equal(getSession(9, 0, v.logs['9-0']).slots[0].sets, 2);
  assert.equal(getSession(9, 1).slots[0].sets, 4);
  assert.equal(historyAfter(v).carry[0].length, 2);
  assert.equal(LogData.validate(v).rotation, 9);
  assert.equal(v.logs['9-0'].entries[0].length, 2);
});
