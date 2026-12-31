'use strict';
// Finish the remaining workouts in a copy of a partial test fixture.
module.exports = function finishRotation(Tracker, view, key) {
  const v = structuredClone(view);
  v.rotation = Math.max(v.rotation, v.week, ...Object.keys(v.logs).map((k) => Number(k.split('-')[0])));
  for (let d = 0; d < 6; d++) {
    const log = (v.logs[v.rotation + '-' + d] ??= Tracker.emptyLog());
    log.finished = true;
  }
  return Tracker.advance(v, Tracker.rotationRecord(v, '2026-03-12'), key);
};
