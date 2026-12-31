(() => {
  'use strict';
  const { weighted, validRow, validWeight, pounds, limit } = window.Tracker;
  const { validDate, stamp } = window.TrainingCalendar;
  // PowerBlock Elite EXP Stage 1. The handle and each rail accept zero,
  // one or two micro weights. A flat +2.5 would invent four settings.
  // https://powerblock.com/pages/elite-exp-weight-range-guide/
  const eliteLoads = Object.freeze([5, 7.5, 10, 15, 17.5, 20, 25, 27.5, 30, 35, 37.5, 40, 45, 47.5, 50]);
  const minimum = eliteLoads[0];
  function checkEquipment(s, sets, started) {
    const row = sets.find(
      (r) =>
        r?.w && validWeight(s, r) && !(s.id === 15 && pounds(r) === 0) && !eliteLoads.includes(pounds(r))
    );
    if (!row) return null;
    const lb = pounds(row);
    const upper = eliteLoads.findIndex((weight) => weight > lb);
    const available =
      upper > 0 ? eliteLoads[upper - 1] + ' or ' + eliteLoads[upper] + ' lb' : '5 lb minimum';
    const prefix = started ? 'Check ' + lb + ' lb.' : 'Last entry was ' + lb + ' lb.';
    return result('check', prefix + ' Elite EXP settings · ' + available + ' per dumbbell.');
  }
  const breakDays = 14;
  const result = (kind, text, load) => (load === undefined ? { kind, text } : { kind, text, load });
  const validIncrement = (step) =>
    Number.isFinite(step) && step >= 0.01 && step <= 10 && Number(step.toFixed(2)) === step;
  const harder = {
    0: 'pause briefly at the bottom of each press',
    1: 'pause at the top without swinging',
    4: 'try the Bulgarian split squat with a lighter load',
    5: 'try the staggered-stance RDL with a lighter load',
    6: 'try the single-leg calf raise with support',
    7: 'pause as the weight reaches your hip',
    8: 'pause as your elbow reaches the top',
    9: 'lower slowly without swinging',
    11: 'pause at the bottom of each squat',
    15: 'pause at the bottom of each split squat',
    16: 'slow the lowering phase of each rep',
  };
  function gap(newer, older) {
    if (!validDate(newer) || !validDate(older)) return null;
    return (Date.parse(newer + 'T00:00:00Z') - Date.parse(older + 'T00:00:00Z')) / 86400000;
  }
  // Compare only adjacent, complete performances. A missing row, changed
  // weight, changed prescription or long gap breaks the sequence.
  function trend(s, sessions, weight, count) {
    if (sessions.length < 3) return null;
    const totals = [];
    for (const { rows, date } of sessions.slice(0, 3)) {
      const elapsed = totals.length ? gap(sessions[totals.length - 1].date, date) : null;
      if (elapsed !== null && (elapsed < 0 || elapsed >= breakDays)) return null;
      if (
        rows.length !== count ||
        Array.from(rows).some((r) => !r?.done || !validRow(s, r) || pounds(r) !== weight)
      )
        return null;
      totals.push(rows.reduce((total, r) => total + Number(r.r), 0));
    }
    const [last, middle, first] = totals;
    const kind =
      last > middle && middle > first
        ? 'rising'
        : last < middle && middle < first
          ? 'decline'
          : last === middle && middle === first
            ? 'plateau'
            : null;
    return kind && { kind, sequence: totals.reverse().join(' → ') };
  }
  const hasInput = (r) => r && (r.w || r.r || r.ink?.w?.length || r.ink?.r?.length);
  // Thresholds are coaching choices. Compare the full ratio before rounding
  // the label. PowerBlock steps can be different even for the same increase in lb.
  function weightStep(weight, options) {
    if (weight <= 0 || weight >= limit) return null;
    let next;
    if (options.equipment === 'elite') {
      const index = eliteLoads.indexOf(weight);
      if (index < 0) return null;
      next = eliteLoads[index + 1];
    } else if (validIncrement(options.increment)) {
      next = Number((weight + options.increment).toFixed(6));
    }
    if (!next || next > limit) return null;
    const percent = Number(((100 * (next - weight)) / weight).toFixed(8));
    const extra = percent <= 10 ? 0 : percent <= 20 ? 1 : percent <= 30 ? 3 : 5;
    const rounded = Number(percent.toFixed(1));
    const label =
      rounded === 0
        ? '<0.1%'
        : [10, 20, 30].includes(rounded) && percent > rounded
          ? '>' + rounded + '%'
          : '+' + rounded + '%';
    return { next, percent, extra, label };
  }

  // A changed load on even one set, an incomplete visit or a break resets readiness.
  function repeated(s, visits, minimumReps) {
    const [latest, prior] = visits;
    if (!prior || latest.rows.length !== prior.rows.length) return false;
    const elapsed = gap(latest.date, prior.date);
    if (elapsed !== null && (elapsed < 0 || elapsed >= breakDays)) return false;
    return latest.rows.every((row, index) => {
      const last = prior.rows[index];
      return (
        last?.done &&
        validRow(s, last) &&
        pounds(last) === pounds(row) &&
        Number(row.r) >= minimumReps &&
        Number(last.r) >= minimumReps
      );
    });
  }

  function stagedPlan(when, step, base, heavy, count, s, reason) {
    const plan = Array.from({ length: count }, (_, i) => (i < heavy ? step.next : base));
    const high = heavy === 1 ? 'set 1' : 'sets 1–' + heavy;
    const load = `${step.next} lb (${step.label})`;
    const split = heavy === count ? `all sets at ${load}` : `${high} at ${load}, then ${base} lb`;
    return {
      kind: heavy === count ? 'increase' : 'trial',
      text: `${when} · ${reason} ${split}. Aim for ${s.min}+ clean reps.`,
      plan,
    };
  }

  // Only a heavier prefix followed by the adjacent lighter load is a staged lift.
  // Random mixes, ascending warm-ups and skipped settings are not evidence to advance.
  function mixedAdvice(s, sets, visits, count, when, options) {
    const base = pounds(sets.at(-1));
    const step = weightStep(base, options);
    const heavy = sets.findIndex((row) => pounds(row) !== pounds(sets[0]));
    if (!step || step.next !== pounds(sets[0]) || !sets.slice(heavy).every((row) => pounds(row) === base))
      return result('mixed', 'Weights varied. Try one comfortable weight across all sets first.');
    if (sets.some((row) => Number(row.r) < s.min)) {
      return result(
        'hold',
        `${when} · Use ${base} lb for all sets. Rebuild to ${s.max + step.extra} clean reps before retrying ${step.next} lb.`,
        base
      );
    }
    const advance = count === sets.length && repeated(s, visits, s.min);
    const heavyCount = advance ? heavy + 1 : Math.min(heavy, count - 1);
    if (heavyCount < 1)
      return result('hold', `${when} · Use ${base} lb while adjusting to the new set count.`, base);
    return stagedPlan(
      when,
      step,
      base,
      heavyCount,
      count,
      s,
      advance ? 'Try' : count === sets.length ? 'Repeat' : 'Keep'
    );
  }

  // Offer an opt-in change only for untouched weights inherited from set 1.
  function plannedChanges(rows, plan) {
    if (!plan || !rows?.[0]?.w || pounds(rows[0]) !== plan[0]) return [];
    const changes = [];
    for (let i = 1; i < plan.length; i++) {
      const r = rows[i];
      if (
        r?.weightSource === 'first' &&
        !r.done &&
        !r.r &&
        !r.ink?.w?.length &&
        !r.ink?.r?.length &&
        r.w &&
        pounds(r) === plan[0] &&
        plan[i] !== plan[0]
      )
        changes.push(i);
    }
    return changes;
  }

  // Bring the lowest set up one rep at a time, prioritizing the usual range
  // before extending it. A rep target is never an automatic entry.
  function nextRepIndex(sets, ceiling) {
    let index = -1;
    sets.forEach((r, i) => {
      if (Number(r.r) < ceiling && (index === -1 || Number(r.r) < Number(sets[index].r))) index = i;
    });
    return index;
  }

  function inProgress(s, sets, prevRows, options, goal) {
    if (!prevRows.length || Array.from(prevRows).some((r) => !r?.done || !validRow(s, r)))
      return result('build', goal);
    const earlier = progression(s, prevRows, [], s.sets, options);
    const plan = earlier.plan;
    if (plan && sets[0]?.w && pounds(sets[0]) === plan[0] && plan.at(-1) !== plan[0]) {
      const base = plan.at(-1);
      const heavy = plan.indexOf(base);
      const missed = sets.slice(0, heavy).some((r) => r?.done && Number(r.r) < s.min);
      if (missed) {
        const adjusted = plan.map((lb, i) => (sets[i]?.done ? lb : base));
        return {
          kind: 'build',
          text: `Below ${s.min} reps. Return to ${base} lb for the remaining sets.`,
          plan: adjusted,
        };
      }
      const first = heavy === 1 ? 'Set 1' : 'Sets 1–' + heavy;
      return {
        kind: 'build',
        text: `${first} at ${plan[0]} lb, then ${base} lb. Aim for ${s.min}+ clean reps.`,
        plan,
      };
    }
    if (prevRows.length !== s.sets || sets.some((r) => r?.w && pounds(r) !== pounds(prevRows[0])))
      return result('build', goal);
    const index = sets.findIndex((row) => !row?.done);
    const current = sets[index];
    if (!current?.w || current.r || !earlier.repGoal) return result('build', earlier.reminder || goal);
    if (sets.some((r) => r?.done && Number(r.r) < s.min))
      return result('build', 'Stay within your clean rep range. Go lighter if needed.');
    if (earlier.repGoal.index !== index) {
      return result(
        'build',
        `Set ${index + 1} · Match ${prevRows[index].r} clean reps at ${earlier.repGoal.weight} lb if comfortable.`
      );
    }
    const { weight, target } = earlier.repGoal;
    const extra = earlier.stepLabel ? ' (' + earlier.stepLabel + ' next)' : '';
    return result(
      'build',
      `Set ${index + 1} · Last time ${prevRows[index].r} reps at ${weight} lb. Aim for ${target} if form stays clean${extra}.`
    );
  }

  function progression(s, prevRows = [], currentRows = [], nextSets = s.sets, options = {}) {
    if (!weighted(s.id) || s.unit === 'sec') return result('none', '');
    const { sessions = [], increment, today = stamp() } = options;
    const elite = options.equipment === 'elite';
    const started = currentRows.some(hasInput);
    const rows = started ? currentRows : prevRows;
    const expected = started ? s.sets : rows.length;
    const sets = Array.from({ length: expected }, (_, i) => rows[i]);
    const when = started ? 'Next time' : 'This time';
    const count = started ? nextSets : s.sets;
    const goal = 'Aim for ' + s.min + '–' + s.max + ' clean reps per set with reps in reserve.';
    if (sets.some((r) => r?.w && pounds(r) > limit))
      return result('cap', 'Check the weight. Enter pounds per dumbbell, up to 50 lb.');
    if (elite) {
      const check = checkEquipment(s, sets, started);
      if (check) return check;
    }
    const afterBreak = gap(today, sessions[0]?.date) >= breakDays;
    if (!started && afterBreak) {
      if (elite && sets.some((r) => r?.done && pounds(r) <= minimum))
        return result(
          'return',
          'Two weeks or more since this lift. Ease back in with fewer reps and leave some in reserve.'
        );
      return result(
        'return',
        'Two weeks or more since this lift. Start lighter and leave reps in reserve.'
      );
    }
    if (!sets.length || sets.some((r) => !r?.done || !validRow(s, r))) {
      const first = sets[0];
      const step = first?.w && validWeight(s, first) ? weightStep(pounds(first), options) : null;
      const fallback =
        step?.extra && !afterBreak && sets.every((r) => !r?.w || pounds(r) === pounds(first))
          ? `At ${pounds(first)} lb, build to ${s.max + step.extra} clean reps per set before ${step.next} lb (${step.label}).`
          : goal;
      return started && !afterBreak
        ? inProgress(s, sets, prevRows, options, fallback)
        : result('build', fallback);
    }
    const weight = pounds(sets[0]);
    const history = sessions.length ? sessions : prevRows.length ? [{ rows: prevRows, date: null }] : [];
    const visits = started ? [{ rows: sets, date: options.date || today }, ...history] : history;
    if (sets.some((r) => pounds(r) !== weight)) return mixedAdvice(s, sets, visits, count, when, options);
    if (weight === 0) return result('build', 'Keep using bodyweight until all sets feel controlled.');
    const change = trend(s, visits, weight, expected);
    const low = sets.some((r) => Number(r.r) < s.min);
    const step = weightStep(weight, options);
    const ceiling = s.max + (step?.extra || 0);
    const targetIndex = nextRepIndex(sets, ceiling);
    if (targetIndex !== -1 && change?.kind === 'decline') {
      return result(
        'decline',
        change.sequence + ' reps at ' + weight + ' lb. Consider one fewer set while you recover.'
      );
    }
    if (low && elite && weight === minimum)
      return result(
        'hold',
        '5 lb is the lightest setting. Try fewer clean reps or an easier variation.',
        minimum
      );
    if (low && elite)
      return result(
        'hold',
        when +
          ' · Try ' +
          eliteLoads[eliteLoads.indexOf(weight) - 1] +
          ' lb each to reach ' +
          s.min +
          ' clean reps.',
        eliteLoads[eliteLoads.indexOf(weight) - 1]
      );
    if (low)
      return result(
        'hold',
        when + ' · Try a lighter weight to reach ' + s.min + ' clean reps per set.',
        lighter(weight, options)
      );
    if (count > expected)
      return result('volume', when + ' · Keep ' + weight + ' lb while you build to ' + count + ' sets.');

    const extra = step?.extra > 0;
    const targetText = step ? `${step.next} lb (${step.label})` : 'one small step';
    if (targetIndex !== -1) {
      const index = nextRepIndex(sets.slice(0, count), ceiling);
      if (index === -1)
        return result(
          'hold',
          `Keep ${weight} lb. Aim for ${ceiling} reps on each of your ${count} sets.`
        );
      const target = Math.min(ceiling, Number(sets[index].r) + 1);
      const reminder = extra
        ? `Build to ${ceiling} clean reps at ${weight} lb before trying ${targetText}.`
        : null;
      if (change?.kind === 'plateau') {
        return {
          kind: 'plateau',
          text: 'Reps flat for 3 sessions. Check rest and form. ' + (reminder || `Keep ${weight} lb.`),
          reminder,
        };
      }
      const rising = change?.kind === 'rising';
      const lead = rising ? `${change.sequence} reps. ` : '';
      const nextGoal = extra ? ` Build to ${ceiling} each before ${targetText}.` : '';
      const message = `${lead}Keep ${weight} lb. Aim for ${target} reps on set ${index + 1}.${nextGoal}`;
      return {
        kind: rising ? 'rising' : 'hold',
        text: message,
        repGoal: { index, target, weight },
        stepLabel: extra ? step.label : null,
        reminder,
      };
    }
    if (!step && (weight >= limit || validIncrement(increment) || elite))
      return result('cap', 'At your weight limit, ' + (harder[s.id] || 'add one controlled rep') + '.');
    if (count !== expected || !repeated(s, visits, ceiling)) {
      const text = `Repeat ${ceiling} reps on each set at ${weight} lb before trying ${targetText}.`;
      return { kind: 'confirm', text: when + ' · ' + text, reminder: text };
    }
    if (!step)
      return result(
        'increase',
        when + ' · Try one small step above ' + weight + ' lb if you had clean reps in reserve.'
      );
    if (extra && count > 1) return stagedPlan(when, step, weight, 1, count, s, 'Try');
    return result(
      'increase',
      `${when} · Try ${step.next} lb each (${step.label}) on all sets if you had clean reps in reserve.`,
      step.next
    );
  }
  function lighter(weight, options) {
    if (options.equipment === 'elite') {
      const i = eliteLoads.indexOf(weight);
      return i < 0 ? null : eliteLoads[Math.max(0, i - 1)];
    }
    if (!validIncrement(options.increment) || options.increment >= weight) return null;
    return Number((weight - options.increment).toFixed(6));
  }

  // Recommendations come from the previous visit only. Completing a set must
  // never move the suggested weight mid-lift or count a hint as recorded data.
  function recommendedWeights(s, sessions, options = {}) {
    const none = Array(s.sets).fill(null);
    const rows = sessions[0]?.rows;
    if (!weighted(s.id) || !rows?.length) return none;
    const { equipment, increment, today } = options;
    const advice = progression(s, rows, [], s.sets, { equipment, increment, today, sessions });
    if (advice.kind === 'check' || advice.kind === 'mixed') return none;
    const known = Array.from(rows, (r) => {
      if (!r?.done || !validRow(s, r)) return null;
      const lb = pounds(r);
      return lb <= limit ? lb : null;
    });
    if (known.some((lb, i) => lb === null && rows[i]?.done)) return none;
    if (advice.plan) return advice.plan.slice();
    if (advice.load !== undefined) return none.fill(advice.load);
    if (advice.kind === 'increase') return none; // Unknown custom step
    const same = known.every((lb) => lb !== null && lb === known[0]);
    if (advice.kind === 'return') {
      const loads = known.filter((lb) => lb !== null);
      if (!loads.length) return none;
      const least = Math.min(...loads);
      return none.fill(least === 0 ? 0 : lighter(least, options));
    }
    return none.map((_, i) => (same ? known[0] : (known[i] ?? null)));
  }
  Object.assign(window.Tracker, {
    progression,
    validIncrement,
    weightStep,
    plannedChanges,
    recommendedWeights,
  });
})();
