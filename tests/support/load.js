'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Run the same scripts as the browser, with a private window per test suite.
// Timer lookups are deferred so the recognition queue can use Node's mock clock.
module.exports = function load() {
  const context = vm.createContext({
    window: {},
    setTimeout: (...args) => setTimeout(...args),
    clearTimeout: (id) => clearTimeout(id),
  });
  for (const file of [
    'program.js',
    'calendar.js',
    'tracker.js',
    'progression.js',
    'log-data.js',
    'keypad.js',
  ]) {
    const script = fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
    vm.runInContext(script, context, { filename: file });
  }
  return context.window;
};
