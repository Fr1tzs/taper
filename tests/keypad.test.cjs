'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  TaperKeys: { edit },
  Program,
  Tracker,
} = require('./support/load.js')();
const lbs = { decimal: true, limit: 6 };
const step = { decimal: true, limit: 5, precision: 2 };
function enter(value, keys, options = {}, initial = true) {
  let replace = initial;
  for (const key of keys) {
    const next = edit(value, key, { ...options, replace });
    if (next === null) continue;
    replace = false;
    value = next;
  }
  return value;
}
test('weight keys accept one separator and normalize the decimal comma', () => {
  assert.equal(enter('', '27.5', lbs), '27.5');
  assert.equal(enter('', '17,5', lbs), '17.5');
  assert.equal(enter('', '22..5', lbs), '22.5');
  assert.equal(enter('', '00.5', lbs), '0.5');
  assert.equal(enter('', '.5', lbs), '0.5');
  assert.equal(enter('', '00005', lbs), '5');
  assert.equal(enter('', '0', lbs), '0');
  assert.equal(enter('', '27.123456', lbs), '27.123');
});
test('reps and seconds allow only whole numbers and at most three digits', () => {
  for (const invalid of ['.', ',', '-', 'e', '+', ' ', '12', 'a']) assert.equal(edit('8', invalid), null);
  assert.equal(enter('', '1234'), '123');
  assert.equal(enter('', '0008'), '8');
  assert.equal(enter('8', ['.', '1', '2']), '12');
  assert.equal(enter('8', ['.']), '8');
});
test('first digit replaces a previous entry, backspace removes one digit, clear empties the field', () => {
  assert.equal(enter('27.5', '15', lbs), '15');
  assert.equal(enter('27.5', ['back', '0'], lbs), '27.0');
  assert.equal(enter('27.5', ['back', 'back', 'back', '0'], lbs), '20');
  assert.equal(enter('25', ['clear'], lbs), '');
  assert.equal(enter('9', ['clear', '1', '2']), '12');
  assert.equal(edit('', 'back'), null);
  assert.equal(enter('5', '2', lbs, false), '52');
});
test('custom increments allow exactly two decimal places at most', () => {
  assert.equal(enter('', '1.255', step), '1.25');
  assert.equal(enter('', '0,015', step), '0.01');
  assert.equal(enter('5', '10.00', step), '10.00');
  assert.equal(enter('1.2', ['back', '2', '5'], step), '1.25');
});
test('keypad weights use first-set copying and only count rows when reps are present', () => {
  const plan = Program.getSession(5, 0),
    slot = plan.slots[0],
    log = Tracker.emptyLog();
  const rows = (log.entries[slot.id] = []);
  const input = (index, name, keys) => {
    const value = enter(rows[index]?.[name] || '', keys, name === 'w' ? lbs : {});
    Tracker.editSet(slot, rows, index, name, value);
    Tracker.reconcile(plan, log);
  };
  input(0, 'w', '27.5');
  assert.deepEqual(
    rows.map((r) => r.w),
    ['27.5', '27.5', '27.5']
  );
  assert.equal(Tracker.done(plan, log), 0);
  input(0, 'r', '12');
  input(1, 'w', '25');
  input(1, 'r', '10');
  assert.equal(Tracker.done(plan, log), 2);
  input(2, 'w', ['clear']);
  input(0, 'w', '30');
  assert.deepEqual(
    rows.map((r) => r.w),
    ['30', '25', '']
  );
  input(1, 'r', ['back', 'back']);
  assert.equal(Tracker.done(plan, log), 1);
});
