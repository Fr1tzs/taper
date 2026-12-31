const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Program, TrainingCalendar, Tracker, LogData } = require('./support/load.js')();
const { editSet, emptyLog, reconcile, repeatWeight, validIncrement, fresh } = Tracker;
function exercise(day = 1) {
  const plan = Program.getSession(5, day),
    s = plan.slots[0],
    l = emptyLog(),
    rows = (l.entries[s.id] = []);
  const edit = (index, field, value, ink, typing = false) => {
    editSet(s, rows, index, field, value, ink, typing);
    reconcile(plan, l, '2026-05-01');
  };
  return { l, s, rows, edit, weights: () => rows.map((r) => r.w) };
}

test('only the first weight repeats and it never counts as a set or duplicates strokes', () => {
  const { s, l, rows, edit, weights } = exercise();
  edit(0, 'w', '22.5', [[4, 12]]);
  assert.deepEqual(weights(), Array(s.sets).fill('22.5'));
  assert.ok(rows.slice(1).every((r) => r.weightSource === 'first' && !r.ink && !r.done && r.r === ''));
  assert.equal(Tracker.setCount(s, l), 0);
  edit(1, 'r', '11');
  assert.equal(Tracker.setCount(s, l), 1);
  assert.equal(rows[1].weightSource, undefined);
  assert.deepEqual(
    rows.map((r) => r.r),
    ['', '11', '', '']
  );
});
test('first-set correction follows only unfinished defaults and respects typed and ink overrides', () => {
  const { edit, weights, rows } = exercise();
  edit(0, 'w', '25');
  edit(1, 'r', '10');
  edit(2, 'w', '25');
  edit(0, 'w', '22.5');
  assert.deepEqual(weights(), ['22.5', '25', '25', '22.5']);
  edit(2, 'w', '20', [[14, 4]]);
  edit(0, 'w', '', []);
  assert.deepEqual(weights(), ['', '25', '20', '']);
  assert.deepEqual(rows[2].ink.w, [[14, 4]]);
  edit(0, 'w', '17.5');
  assert.deepEqual(weights(), ['17.5', '25', '20', '17.5']);
});
test('manual clears stay empty after reload, including a cleared field with reps', () => {
  const { l, s, edit } = exercise();
  edit(0, 'w', '20');
  edit(1, 'r', '10');
  edit(1, 'w', '', []);
  edit(2, 'w', '', []);
  const state = { ...fresh(), week: 5, day: 1, logs: { '5-1': l } };
  const reloaded = LogData.validate(JSON.parse(JSON.stringify(state)));
  const rows = reloaded.logs['5-1'].entries[s.id];
  editSet(s, rows, 0, 'w', '30');
  assert.deepEqual(
    rows.map((r) => r.w),
    ['30', '', '', '30']
  );
  assert.equal(rows[1].done, false);
  assert.equal(rows[1].r, '10');
});
test('invalid first input, OCR failures and values over the equipment limit never propagate', () => {
  const { l, rows, edit } = exercise();
  edit(0, 'w', '10');
  for (const value of ['', '0', '3.', '00.0', '2..5', '100', '999999', '1e3']) {
    edit(0, 'w', value);
    assert.ok(rows.slice(1).every((r) => !r.w && !r.done));
  }
  edit(0, 'w', '', []);
  assert.equal(TrainingCalendar.hasWork(l), false);
});
test('entering reps before typing a multi-digit weight avoids locking in the first digit', () => {
  const { edit, rows } = exercise();
  edit(1, 'r', '10');
  for (const digit of ['2', '22', '22.', '22.5']) {
    edit(0, 'w', digit, undefined, true);
    assert.equal(rows[1].done, false);
  }
  edit(0, 'w', '22.5');
  assert.equal(rows[1].w, '22.5');
  assert.equal(rows[1].done, true);
});
test('zero repeats only for optionally loaded split squats and never for neck or bodyweight', () => {
  const legs = Program.getSession(5, 1);
  const optional = legs.slots[0].alternatives.find((s) => s.id === 15);
  const rows = [{ w: '0', r: '10', done: true }];
  repeatWeight(optional, rows);
  assert.ok(rows.length === 4 && rows.every((row) => row.w === '0'));
  for (const s of [Program.getSession(5, 2).slots[3], Program.getSession(5, 0).slots[2]]) {
    const unweighted = [{ w: '5', r: '10', done: true }];
    repeatWeight(s, unweighted);
    assert.equal(unweighted.length, 1);
  }
});
test('previously recorded manual weights, unreadable ink and different visits stay independent', () => {
  const { edit, rows } = exercise();
  rows[1] = { w: '17.5', r: '', done: false };
  rows[2] = { w: '', r: '', done: false, ink: { w: [[4, 12]] } };
  edit(0, 'w', '25');
  assert.equal(rows[1].w, '17.5');
  assert.equal(rows[2].w, '');
  assert.equal(rows[3].w, '25');
  const second = exercise(4);
  assert.equal(second.rows.length, 0);
  assert.equal(TrainingCalendar.hasWork(second.l), false);
});
test('decimal step settings are validated before a log is accepted', () => {
  for (const value of [0.01, 0.1, 1, 1.25, 2.5, 5, 10]) assert.equal(validIncrement(value), true);
  for (const value of [-1, 0, 0.001, 1.111, 11, NaN, Infinity, '1']) {
    assert.equal(validIncrement(value), false);
    assert.throws(() => LogData.validate({ ...fresh(), increment: value }), /Invalid Taper backup/);
  }
});
test('legacy logs reconcile complete workouts without fabricating dates or undoing skips', () => {
  const state = fresh(),
    l = (state.logs['1-0'] = emptyLog()),
    skipped = (state.logs['1-1'] = emptyLog());
  skipped.finished = true;
  for (const s of Program.getSession(1, 0).slots)
    l.entries[s.id] = Array.from({ length: s.sets }, () => ({
      w: Tracker.weighted(s.id) ? '10' : '',
      r: '10',
      done: true,
    }));
  delete state.trends;
  delete state.increment;
  const { active } = LogData.parseBackup(state);
  assert.equal(active.logs['1-0'].finished, true);
  assert.equal(active.logs['1-0'].completedOn, undefined);
  assert.equal(active.logs['1-1'].finished, true);
  assert.equal(active.increment, null);
  assert.equal(TrainingCalendar.today(active).day, 2);
});
test('multi-cycle restore rebuilds the three latest performances from actual archives', () => {
  const active = fresh();
  active.increment = 1.25;
  const cycles = [1, 2, 3, 4].map((cycle) => {
    active.archives.push({ key: 'example-' + cycle, workouts: 1, sets: 2 });
    const l = emptyLog();
    l.entries[0] = Array.from({ length: 2 }, () => ({ w: '25', r: String(7 + cycle), done: true }));
    l.workedOn = '2026-03-0' + cycle;
    return { cycle, logs: { '1-0': l } };
  });
  const imported = LogData.parseBackup({ format: 'taper-cycles-v1', active, cycles }).active;
  assert.equal(imported.increment, 1.25);
  assert.deepEqual(
    Array.from(Tracker.recent(imported, 0), (p) => p.rows[0].r),
    ['11', '10', '9']
  );
  assert.throws(
    () => LogData.parseBackup({ format: 'taper-cycles-v1', active, cycles: cycles.slice(1) }),
    /Missing cycles/
  );
});
