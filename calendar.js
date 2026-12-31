(() => {
  'use strict';

  // Work with local calendar days. UTC only provides an integer day index, so
  // DST changes and travel do not turn Monday into a 23- or 25-hour offset.
  const DAY = 86400000;
  const validWeek = w => Number.isInteger(w) && w >= 1 && w <= 8;
  const iso = n => new Date(n * DAY).toISOString().slice(0, 10);
  const localDay = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
  const weekday = n => (n % 7 + 10) % 7; // 1970-01-01 was a Thursday.
  const monday = n => n - weekday(n);
  const earliest = parse('0001-01-01');
  const latest = parse('9999-12-31') - 55;
  const validStart = n => n !== null && n >= earliest && n <= latest && weekday(n) === 0;

  function parse(text) {
    if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    const n = Date.parse(text + 'T00:00:00Z') / DAY;
    return Number.isInteger(n) && iso(n) === text ? n : null;
  }

  function reanchor(state, week, dateText) {
    const n = parse(dateText);
    if (n === null || !validWeek(week)) return null;
    const start = monday(n) - (week - 1) * 7;
    if (!validStart(start)) return null;
    state.anchor = iso(start);
    return state.anchor;
  }

  function initialize(state, n) {
    const anchor = parse(state.anchor);
    if (validStart(anchor)) return anchor;

    // Preserve the selected program week on upgrade if there are no dates.
    // Existing logs remain keyed by training week and weekday throughout.
    const selected = validWeek(state.week) ? state.week : 1;
    for (const week of [selected, 1, 2, 3, 4, 5, 6, 7, 8]) {
      const start = reanchor(state, week, state.dates?.[week]);
      if (start) return parse(start);
    }
    const first = monday(n) - (selected - 1) * 7;
    state.anchor = iso(first);
    return first;
  }

  function today(state, date = new Date()) {
    const n = localDay(date);
    const week = 1 + Math.floor((n - initialize(state, n)) / 7);
    return { week: Math.min(8, Math.max(1, week)), day: weekday(n), stamp: iso(n) };
  }

  function dateFor(state, week, day) {
    if (!validWeek(week) || !Number.isInteger(day) || day < 0 || day > 6) {
      throw new RangeError('Invalid training week or day');
    }
    return iso(initialize(state, localDay(new Date())) + 7 * (week - 1) + day);
  }

  window.TrainingCalendar = { today, reanchor, dateFor };
})();
