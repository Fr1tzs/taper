(() => {
  'use strict';
  // The first part of a log key is a monotonically increasing rotation number.
  // Keep the original key format so old drawings and notes keep their addresses.
  const two = (n) => String(n).padStart(2, '0');
  const stamp = (d = new Date()) =>
    String(d.getFullYear()).padStart(4, '0') + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  function validDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const n = Date.parse(s + 'T00:00:00Z');
    return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === s;
  }
  function hasWork(l) {
    return Object.values(l?.entries || {}).some(
      (rows) =>
        Array.isArray(rows) &&
        rows.some((r) => r && (r.w || r.r || r.done || r.ink?.w?.length || r.ink?.r?.length))
    );
  }
  const hasRecord = (l) =>
    !!(l && (l.finished || hasWork(l) || l.notes || l.noteInk?.length || l.reflection?.some(Boolean)));
  const letter = (day) => (day === 6 ? 'Recovery' : 'ABCDEF'[day]);
  const validRound = (n) => Number.isSafeInteger(n) && n > 0 && n < Number.MAX_SAFE_INTEGER;
  const validKey = (k) =>
    typeof k === 'string' && /^[1-9]\d*-[0-6]$/.test(k) && validRound(Number(k.split('-')[0]));
  const slot = (week, day) => ({ week, day, key: week + '-' + day });
  const rotationSlots = (week) => Array.from({ length: 7 }, (_, d) => slot(week, d));
  // Sort only actual entries, even for very distant or sparse legacy workouts.
  const loggedSlots = (logs) =>
    Object.keys(logs)
      .filter(validKey)
      .map((k) => slot(...k.split('-').map(Number)))
      .sort((a, b) => a.week - b.week || a.day - b.day);
  function inferRotation(v) {
    const active = v.logs[v.active];
    if (validKey(v.active) && hasWork(active) && !active.finished) return Number(v.active.split('-')[0]);
    return (
      loggedSlots(v.logs)
        .reverse()
        .find((s) => s.day < 6 && (v.logs[s.key].finished || hasWork(v.logs[s.key])))?.week || 1
    );
  }
  // Recovery is a real stop in the queue. Time away never consumes a workout.
  function today(state, date = new Date()) {
    const logs = state.logs || {};
    const slots = rotationSlots(state.rotation || inferRotation({ ...state, logs }));
    const pending = slots.slice(0, 6).filter((s) => !logs[s.key]?.finished);
    const draft = (s) => hasWork(logs[s.key]);
    const next =
      pending.find((s) => s.key === state.active && draft(s)) ||
      pending.find(draft) ||
      pending[0] ||
      slots[6];
    return { ...next, stamp: stamp(date) };
  }
  window.TrainingCalendar = {
    today,
    validDate,
    validRound,
    validKey,
    stamp,
    hasWork,
    hasRecord,
    letter,
    rotationSlots,
    loggedSlots,
    inferRotation,
  };
})();
