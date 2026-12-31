const { test } = require('node:test');
const assert = require('node:assert/strict');
const finishRotation = require('./support/advance.js');
const { Program, Tracker, LogData } = require('./support/load.js')();
const bench = Program.getSession(1, 0).slots[0];
const sets = (lb, reps = 12) => [0, 1].map(() => ({ w: String(lb), r: String(reps), done: true }));
const elite = { equipment: 'elite', increment: 2.5 };
const advice = (lb, reps = 12, config = elite) =>
  Tracker.progression(bench, [], sets(lb, reps), 2, config);

test('all 15 Stage 1 settings lead to the next available load or stop at 50', () => {
  const settings = [5, 7.5, 10, 15, 17.5, 20, 25, 27.5, 30, 35, 37.5, 40, 45, 47.5, 50];
  for (const [i, lb] of settings.entries()) {
    const tip = advice(lb);
    if (lb === 50) {
      assert.equal(tip.kind, 'cap');
      assert.doesNotMatch(tip.text, /52[.]5|55 lb/);
      continue;
    }
    const next = settings[i + 1];
    const jump = (100 * (next - lb)) / lb;
    const extra = jump > 30 ? 5 : jump > 20 ? 3 : jump > 10 ? 1 : 0;
    assert.equal(tip.kind, extra ? 'hold' : 'confirm');
    assert.ok(tip.text.includes(next + ' lb'), tip.text);
    assert.ok(tip.text.includes('+' + Number(jump.toFixed(1)) + '%'), tip.text);
    const met = sets(lb, bench.max + extra);
    const ready = Tracker.progression(bench, met, met, 2, elite);
    assert.equal(ready.kind, extra ? 'trial' : 'increase');
    assert.ok(ready.text.includes(next + ' lb'), ready.text);
    if (extra) assert.deepEqual(Array.from(ready.plan), [next, lb]);
    assert.ok(advice(next, 6).text.includes(lb + ' lb each'), 'step down from ' + next);
  }
});
test('unexpected weights give a check prompt that preserves the original entry and ink', () => {
  for (const lb of ['2.5', '12.5', '22,5', '32.5', '42.5', '16']) {
    const rows = sets(lb);
    rows[0].ink = { w: [[1, 2]] };
    const before = structuredClone(rows);
    const tip = Tracker.progression(bench, [], rows, 2, elite);
    assert.equal(tip.kind, 'check');
    assert.deepEqual(rows, before);
    assert.equal(Tracker.progression(bench, rows, [], 2, elite).kind, 'check');
  }
  assert.match(advice(22.5).text, /20 or 25 lb/);
  assert.equal(advice(55).kind, 'cap');
});
test('the empty handle is the floor for a light session and for returning after a break', () => {
  const low = advice(5, 6);
  assert.equal(low.kind, 'hold');
  assert.doesNotMatch(low.text, /lighter|2[.]5 lb/);
  const rows = sets(5);
  const returning = Tracker.progression(bench, rows, [], 2, {
    ...elite,
    today: '2026-06-22',
    sessions: [{ date: '2026-06-01', rows }],
  });
  assert.equal(returning.kind, 'return');
  assert.doesNotMatch(returning.text, /lighter|2[.]5 lb/);
});
test('a permitted bodyweight split squat, neck holds and additional sets retain their rules', () => {
  const split = Program.getSession(1, 1).slots[0].alternatives.find((s) => s.id === 15);
  const neck = Program.getSession(1, 2).slots[3];
  assert.equal(Tracker.progression(split, [], sets(0), 2, elite).kind, 'build');
  assert.equal(Tracker.progression(neck, [], sets(''), 2, elite).kind, 'none');
  assert.equal(Tracker.progression(bench, [], sets(20), 3, elite).kind, 'volume');
  assert.equal(Tracker.progression(bench, sets(20), [sets(20)[0]], 2, elite).kind, 'build');
  assert.equal(advice(20, 11).kind, 'hold');
});
test('legacy logs default to Elite while explicit custom steps survive advancement and restore', () => {
  assert.equal(Tracker.fresh().equipment, 'elite');
  for (const increment of [undefined, null, 2.5, 5]) {
    const legacy = { ...Tracker.fresh(), increment };
    delete legacy.equipment;
    const { active } = LogData.parseBackup(legacy);
    assert.equal(active.equipment, 'elite');
    assert.match(advice(20, 12, active).text, /25 lb \(\+25%\)/);
  }
  const custom = { ...Tracker.fresh(), equipment: 'custom', increment: 2.5 };
  const state = finishRotation(Tracker, custom, 'archive-one');
  assert.equal(state.equipment, 'custom');
  const { active } = LogData.parseBackup({
    format: 'taper-cycles-v1',
    active: state,
    cycles: [{ cycle: 1, logs: {} }],
  });
  assert.equal(active.equipment, 'custom');
  assert.match(advice(20, 12, active).text, /22[.]5 lb \(\+12[.]5%\)/);
  assert.throws(
    () => LogData.validate({ ...Tracker.fresh(), equipment: 'unknown' }),
    /Invalid Taper backup/
  );
});
