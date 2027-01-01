(() => {
  'use strict';
  const { exercises: moves, getSession } = window.Program;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const mod = $('#modal');
  const ico = (name, size = 20) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${Glyphs[name]}</svg>`;
  const esc = (t) =>
    String(t ?? '').replace(
      /[<>&"']/g,
      (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const label = (name, action, icon, extra = '') =>
    `<button class="icon" type="button" title="${name}" aria-label="${name}" data-act="${action}" ${extra}>${ico(icon)}</button>`;
  const cal = window.TrainingCalendar;
  const keypad = TaperKeys.create(ico);
  const compact = matchMedia('(max-width: 700px), (max-width: 1000px) and (max-height: 500px)');
  const layout = () => document.documentElement.classList.toggle('phone', compact.matches);
  layout();
  compact.addEventListener('change', layout);

  const {
    weighted,
    getSlot,
    activeSlots,
    setCount,
    total,
    done,
    emptyLog,
    fresh,
    reconcile,
    recognitionQueue,
    swipe,
    summarize,
  } = window.Tracker;
  const { validate, validateCycle, parseBackup, foldCycle } = window.LogData;
  const fmt = (iso) =>
    new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const key = 'taper.eight.v1';
  const idOf = (w, d) => w + '-' + d;
  const entry = (l, id, i) => l?.entries[id]?.[i];
  const reps = (s) =>
    s.min + (s.max === s.min ? '' : '–' + s.max) + ' ' + s.unit + (s.side ? ' / ' + s.side : '');
  let state = fresh(),
    history = null,
    tab = 'Workout',
    slide = 0,
    filter = 'All',
    search = '',
    pending,
    toastTimeout;
  let storageOK = true,
    conflict = false,
    blocked = false,
    writing = false,
    dirty = false,
    saveTimer = 0,
    historyRequest = 0;
  const OCR = recognitionQueue(650);
  const view = () => history || state;
  const current = () => idOf(view().week, view().day);
  const log = () => (view().logs[current()] ??= emptyLog());
  const plan = () => getSession(view().week, view().day, log());
  const slotName = (d) => (d === 6 ? 'Recovery' : ['Push', 'Legs', 'Pull & neck'][d % 3]);
  const dayTitle = (d) => (d === 6 ? 'Recovery' : 'Workout ' + cal.letter(d));
  const title = () => dayTitle(view().day);
  const readyForA = () =>
    !history && view().week === state.rotation && view().day === 6 && cal.today(state).day === 6;
  function toast(t) {
    const box = $('#toast');
    box.textContent = t;
    box.hidden = false;
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => (box.hidden = true), 3300);
  }
  function alerts() {
    $('#alerts').textContent = conflict
      ? 'Another tab saved changes. Export this tab’s edits in Settings, then reload.'
      : blocked
        ? 'Saved log could not load. Export a recovery copy in Settings before restoring a backup.'
        : !storageOK
          ? 'Storage unavailable. Export your log before closing the app.'
          : !navigator.onLine
            ? 'Offline · Training is available. Videos need an internet connection.'
            : '';
  }

  function storeActive(v) {
    localStorage.setItem(key, JSON.stringify(v));
  }
  function save() {
    clearTimeout(saveTimer);
    if (!dirty || blocked || writing) return;
    try {
      storeActive(state);
      dirty = false;
      storageOK = true;
    } catch {
      storageOK = false;
    }
    alerts();
  }
  function changed() {
    if (history || blocked || writing) return;
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 130);
  }
  function settle() {
    keypad.close();
    OCR.flushAll();
    save();
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw)
      try {
        state = validate(JSON.parse(raw));
      } catch {
        blocked = true;
      }
  } catch {
    storageOK = false;
  }
  // No weekday, date changes or start button determine program position.
  function choose(w, d) {
    settle();
    const p = getSession(w, d, view().logs[idOf(w, d)]);
    view().week = w;
    view().day = d;
    const l = log();
    const first = activeSlots(p, l).findIndex((s) => setCount(s, l) < s.sets);
    slide = history || first < 0 ? 0 : first;
    tab = 'Workout';
    render();
    window.scrollTo(0, 0);
  }
  function resume() {
    settle();
    history = null;
    const t = cal.today(state);
    choose(t.week, t.day);
  }
  function header() {
    const { week, day } = view();
    const brand = `<button class="brand" aria-label="Taper workout" data-act="Workout"><svg width="34" height="34" viewBox="0 0 41 40" aria-hidden="true">${Glyphs.brand}</svg>TAPER</button>`;
    const letters =
      tab !== 'Workout'
        ? ''
        : `<div class="letters" role="group" aria-label="Workout">
      ${cal
        .rotationSlots(week)
        .map(
          ({ day: i, key }) =>
            `<button data-act="day" data-d="${i}" aria-label="${i === 6 ? 'Recovery' : dayTitle(i) + ', ' + slotName(i)}" aria-pressed="${day === i}" class="${view().logs[key]?.finished ? 'completed' : ''}">${cal.letter(i)}</button>`
        )
        .join('')}</div>`;
    const summary = tab === 'Workout' ? `<div class="phoneSummary">${phoneSummary()}</div>` : '';
    $('#header').innerHTML = `<div class="wrap top">${brand}${summary}${letters}
    <nav>${[
      ['Workout', 'Dumbbell'],
      ['Progress', 'ChartNoAxesColumn'],
      ['Library', 'Library'],
    ]
      .map(
        ([a, icon]) =>
          `<button data-act="${a}" aria-label="${a}" aria-current="${tab === a ? 'page' : 'false'}">${ico(icon, 23)}<span>${a}</span></button>`
      )
      .join(
        ''
      )}<button type="button" data-act="settings" aria-label="Settings">${ico('Settings', 23)}<span>Settings</span></button></nav></div>`;
  }
  function phoneSummary() {
    if (history) return `<span>Read only</span>${statusText()}`;
    const l = log(),
      p = plan();
    const count = total(p, l);
    if (!count) return 'Recovery';
    return `<strong>${slotName(view().day)}</strong>${l.finished ? statusText() : `<span>${done(p, l)} / ${count} sets</span>`}`;
  }
  function statusText() {
    if (history)
      return `<button data-act="Workout" aria-label="Read only. Return to current workout">Current ${ico('ArrowRight', 17)}</button>`;
    const next = cal.today(state);
    if (current() !== next.key)
      return `<button data-act="Workout">${next.day === 6 ? 'Recovery' : 'Next · ' + cal.letter(next.day)} ${ico('ArrowRight', 17)}</button>`;
    const n = plan().slots.length;
    return slide === n ? title() : slide === n - 1 ? 'Notes' : 'Swipe left';
  }
  const video = (id) =>
    `<button type="button" class="demo" data-video="${id}" aria-label="Watch ${esc(moves[id].name)} demo">${ico('CirclePlay', 19)}<span>Demo</span></button>`;
  let adviceContext = null;
  function updateAdvice() {
    const el = $('#advice');
    if (!el || !adviceContext) return;
    const { s, prev, nextSets, sessions } = adviceContext;
    const l = log();
    const result = Tracker.progression(s, prev, l.entries[s.id], nextSets, {
      sessions,
      equipment: state.equipment,
      increment: state.increment,
      date: l.completedOn || l.workedOn,
    });
    if (el.textContent !== result.text) el.textContent = result.text;
    el.dataset.kind = result.kind;
    const fill = $('[data-act="applyPlan"]');
    const changes = Tracker.plannedChanges(l.entries[s.id], result.plan);
    // A planned split is only a suggestion. Keep the user's existing autofill
    // until they explicitly choose the lighter weights for the remaining sets.
    adviceContext.plan = result.plan;
    fill.hidden = blocked || !changes.length;
    if (!fill.hidden) {
      const sets = changes.map((i) => i + 1);
      const label = sets.length === 1 ? 'set ' + sets[0] : 'sets ' + sets.join(', ');
      fill.textContent = `Use ${result.plan[changes[0]]} lb on ${label}`;
    }
  }
  function applyPlan() {
    if (history || blocked || !adviceContext || !$('#advice') || Ink.busy()) return;
    // The click handler flushes pending handwriting before we recheck eligibility.
    const { s, plan: loads } = adviceContext;
    const l = log(),
      rows = l.entries[s.id];
    const changes = Tracker.plannedChanges(rows, loads);
    if (!changes.length) return;
    for (const index of changes) {
      Tracker.editSet(s, rows, index, 'w', String(loads[index]));
      weightFields.get(String(index))?.();
    }
    reconcile(plan(), l);
    changed();
    repaint();
    save();
  }

  function sheet(base, i, l) {
    const s = getSlot(base, l),
      m = moves[s.id],
      w = weighted(s.id),
      sec = s.unit === 'sec';
    const sessions = history ? [] : Tracker.recent(view(), s.id);
    const prev = sessions[0]?.rows || [];
    adviceContext =
      !history && w ? { s, prev, sessions, nextSets: Tracker.nextSetCount(view(), s) } : null;
    if (adviceContext) adviceContext.weights = Tracker.recommendedWeights(s, sessions, state);
    const showLast = prev.some((row) => row?.done);
    const weightHeading = w
      ? `<span>Lbs each${adviceContext ? `<span class="holdTip"${adviceContext.weights.some((v) => v !== null) ? '' : ' hidden'}><span class="holdWord"> · Hold</span><span class="tapWord">Tap</span> to use</span>` : ''}</span>`
      : '';
    const rows = Array.from({ length: s.sets }, (_, j) => {
      const r = entry(l, s.id, j);
      function pad(f, what) {
        const text = m.name + ' set ' + (j + 1) + ' ' + what;
        const last = prev[j]?.done ? prev[j][f] : '';
        return `<div class="pad">
        ${last ? `<small class="lastValue" aria-hidden="true">Last ${esc(last)}</small>` : ''}
        ${!history && f === 'w' ? '<span class="ghost" aria-hidden="true" hidden></span>' : ''}
        <input aria-label="${text}" data-field="${f}" data-id="${s.id}" data-row="${j}" inputmode="none" autocomplete="off" spellcheck="false" maxlength="${f === 'w' ? 6 : 3}" value="${esc(r?.[f])}" ${history ? 'readonly' : ''}>
        <canvas class="digits" aria-hidden="true"></canvas>
        ${!history && f === 'w' && j ? '<small class="fromFirst" hidden>From set 1</small>' : ''}
        <button type="button" class="reading" ${history ? 'disabled' : ''}></button>
        ${history ? '' : label('Clear ' + text, 'erase', 'X')}
      </div>`;
      }
      const prior = prev[j];
      const previous = prior?.done
        ? (w ? esc(prior.w) + ' × ' : '') + esc(prior.r) + (sec ? 's' : '')
        : '–';
      const comparison = showLast ? `<span class="lastSet" aria-hidden="true">${previous}</span>` : '';
      return `<div class="setrow ${r?.done ? 'logged' : ''}"><b>${j + 1}${ico('Check', 19)}</b>${comparison}${w ? pad('w', 'pounds per dumbbell') : ''}${pad('r', sec ? 'seconds' : 'repetitions')}</div>`;
    }).join('');
    return `<article class="lift ${w ? '' : 'single'} ${showLast ? 'hasPrevious' : ''}" id="lift${i}">
    <div class="liftHead"><div class="liftName"><h1>${m.name}</h1>
      <div class="target">${s.sets} sets × ${reps(s)} <span>·</span> ${plan().effort}${plan().optional ? ' · Optional' : ''}</div></div>
      ${!history && base.alternatives.length ? label('Swap ' + m.name, 'swap', 'ArrowLeftRight', `data-i="${i}"`) : ''}${video(s.id)}</div>
    <div class="setlabels"><span>Set</span>${showLast ? '<span class="lastSet">Last</span>' : ''}${weightHeading}<span>${sec ? 'Sec' : 'Reps'}${s.side ? ' / ' + s.side : ''}</span></div>
    ${rows}
    ${adviceContext ? '<div class="adviceRow"><div id="advice" role="status" aria-live="polite"></div><button type="button" class="applyPlan" data-act="applyPlan" hidden></button></div>' : ''}
  </article>`;
  }
  function repaint() {
    const p = plan(),
      l = log();
    updateAdvice();
    const el = $('#setStatus');
    if (el && !history && p.slots.length) el.textContent = done(p, l) + ' / ' + total(p, l) + ' sets';
    const summary = $('.phoneSummary');
    if (summary) summary.innerHTML = phoneSummary();
    const day = $('.letters [aria-pressed=true]');
    day?.classList.toggle('completed', !!l.finished);
    const status = $('#status');
    if (status) {
      const html = statusText();
      if (html !== status.innerHTML) status.innerHTML = html;
    }
    const s = activeSlots(p, l)[slide];
    if (!s) return;
    $$('.setrow').forEach((el, i) => el.classList.toggle('logged', !!entry(l, s.id, i)?.done));
    $('.position [aria-current]')?.classList.toggle('filled', setCount(s, l) === s.sets);
  }
  // Update just the other weight inputs. Rebuilding the sheet here would
  // interrupt a Pencil stroke, discard focus and reset pending recognition.
  const weightFields = new Map();
  function updateRow(d, value, ink, typing = false, suggested) {
    const l = log(),
      list = (l.entries[d.id] ??= []);
    const p = plan(),
      s = getSlot(p.slots[slide], l);
    Tracker.editSet(s, list, Number(d.row), d.field, value, ink, typing, suggested);
    if (value || ink?.length) {
      state.active = current();
      l.workedOn = cal.stamp();
    }
    reconcile(p, l);
    if (l.finished && state.active === current()) delete state.active;
    changed();
    repaint();
    if (d.field === 'w' && d.row === '0') {
      for (const refresh of weightFields.values()) refresh();
    } else weightFields.get(d.row)?.();
  }
  function bindPad(pad) {
    const field = pad.querySelector('input'),
      d = field.dataset,
      f = d.field;
    const canvas = pad.querySelector('canvas'),
      reading = pad.querySelector('.reading'),
      erase = pad.querySelector('[data-act=erase]');
    const strokes = entry(log(), d.id, d.row)?.ink?.[f] || [];
    const hint = pad.querySelector('.ghost');
    const last = pad.querySelector('.lastValue');
    const source = pad.querySelector('.fromFirst');
    if (hint)
      weightFields.set(d.row, () => {
        if (pendingRead || pad.classList.contains('drawing') || keypad.isActive(field)) return;
        field.value = entry(log(), d.id, d.row)?.w || '';
        sync();
      });
    let pendingRead = false;
    function sync() {
      if (source) {
        const shown =
          !!field.value &&
          entry(log(), d.id, d.row)?.weightSource === 'first' &&
          !pendingRead &&
          !strokes.length;
        source.hidden = !shown;
        pad.classList.toggle('inherited', shown);
      }
      const details = [];
      if (last) details.push(last.textContent + '.');
      if (source && !source.hidden) details.push('Weight copied from set 1. Edit to override.');
      if (hint) {
        const value = adviceContext.weights[d.row];
        hint.textContent = value === null ? '' : String(value);
        hint.classList.toggle('long', hint.textContent.length > 4);
        hint.hidden =
          value === null || !!(field.value || strokes.length || pendingRead || keypad.isActive(field));
        if (value !== null && !field.value && !strokes.length)
          details.push(
            `Suggested ${value} lb. ${compact.matches ? 'Tap' : 'Hold'} or press Enter to use.`
          );
      }
      if (details.length) field.setAttribute('aria-description', details.join(' '));
      else field.removeAttribute('aria-description');
      field.classList.toggle('long', field.value.length > 4);
      pad.classList.toggle('written', !!strokes.length);
      pad.classList.toggle('unfilled', !field.value && !strokes.length && (!hint || hint.hidden));
      if (erase) erase.disabled = !strokes.length && !field.value;
      reading.textContent = pendingRead ? '…' : field.value || '?';
      reading.setAttribute(
        'aria-label',
        (history ? 'Logged ' : 'Correct ') +
          field.getAttribute('aria-label') +
          ', ' +
          (field.value || 'unreadable')
      );
    }
    function type() {
      if (history) return;
      pad.classList.remove('drawing');
      keypad.open(field);
    }
    function finishInk() {
      if (!OCR.pending && !$('.pad.drawing')) keypad.finishInk();
    }
    function recognize() {
      pendingRead = false;
      // Keep smaller handwriting legible on a tall portrait pad.
      field.value = Ink.read(strokes, f === 'w', Math.min(65, 12288 / Math.max(1, canvas.clientHeight)));
      updateRow(d, field.value, strokes);
      sync();
      finishInk();
    }
    function canAccept() {
      return !!(
        hint &&
        hint.textContent &&
        !history &&
        !blocked &&
        !writing &&
        !pendingRead &&
        !strokes.length &&
        !field.value &&
        !entry(log(), d.id, d.row)?.w &&
        canvas.isConnected &&
        canMove()
      );
    }
    function accept() {
      if (!keypad.isActive(field)) keypad.close();
      if (!canAccept()) return;
      drag = null;
      field.value = hint.textContent;
      updateRow(d, field.value, undefined, false, adviceContext.weights);
      sync();
      save();
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        pad.animate([{ backgroundColor: '#b8e5d1' }, { backgroundColor: 'transparent' }], {
          duration: 290,
          easing: 'ease-out',
        });
    }
    const ink = Ink.bind(canvas, strokes, {
      canHold: () => canAccept() && !hint.hidden,
      holding(on, duration) {
        if (on) pad.style.setProperty('--hold-time', duration + 'ms');
        pad.classList.toggle('holding', on);
      },
      accept,
      locked: !!history,
      tap() {
        if (compact.matches && hint && !hint.hidden && canAccept()) {
          accept();
        } else type();
      },
      limit: () => toast('Clear this field before writing more.'),
      begin() {
        pad.classList.add('drawing');
        if (hint) hint.hidden = true;
        if (pendingRead) OCR.cancel(field);
      },
      interrupted() {
        pad.classList.remove('drawing');
        if (pendingRead) OCR.schedule(field, recognize);
        sync();
        finishInk();
      },
      onChange(points) {
        pad.classList.remove('drawing');
        OCR.cancel(field);
        pendingRead = points.length > 0;
        if (!pendingRead) {
          field.value = '';
          updateRow(d, '', []);
        } else {
          keypad.pauseForInk();
          OCR.schedule(field, recognize);
        }
        sync();
      },
    });
    sync();
    if (history) return;
    keypad.bind(field, {
      label: `Set ${Number(d.row) + 1} · ${f === 'w' ? 'Lbs each' : Number(d.id) === 10 ? 'Seconds' : 'Reps'}`,
      decimal: f === 'w',
      disabled: () => !!(history || blocked || writing),
      suggestion: () => (canAccept() ? hint.textContent : null),
      accept,
      begin() {
        OCR.flush(field);
        pad.classList.add('typing');
        sync();
      },
      input(value, key) {
        if (key === 'clear' && strokes.length) ink.clear();
        else updateRow(d, value, undefined, true);
        sync();
      },
      finish(edited) {
        if (edited && !field.value && strokes.length && !pendingRead) ink.clear();
        if (edited && f === 'w' && d.row === '0') updateRow(d, field.value);
        pad.classList.remove('typing');
        sync();
        save();
      },
    });
    reading.addEventListener('click', type);
    function clear(e) {
      if (erase.disabled || !erase.isConnected) return;
      e.preventDefault();
      keypad.close();
      ink.clear();
      save();
    }
    erase.addEventListener('pointerdown', (e) => e.preventDefault());
    erase.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
    erase.addEventListener('pointerup', clear);
    erase.addEventListener('click', (e) => {
      if (!e.detail) clear(e);
    });
  }
  function attachInk() {
    weightFields.clear();
    updateAdvice();
    $$('.pad').forEach(bindPad);
    const paper = $('#notePaper');
    if (!paper) return;
    const l = log(),
      strokes = l.noteInk || [];
    const undo = $('#undoNote'),
      clear = $('#clearNote');
    function tools() {
      if (undo) undo.disabled = clear.disabled = !strokes.length;
    }
    const note = Ink.bind(paper, strokes, {
      notes: true,
      locked: !!history,
      limit: () => toast('This page is full. Add a typed note below.'),
      onChange(points) {
        l.noteInk = points;
        tools();
        changed();
      },
    });
    if (history) return;
    tools();
    undo.addEventListener('click', () => note.undo());
    clear.addEventListener('click', () => {
      dialog(
        'Clear handwriting?',
        `<p>Your typed notes will stay.</p><div class="row"><button class="secondary" data-act="close">Cancel</button><button class="primary" id="erasePage">Clear handwriting</button></div>`
      );
      $('#erasePage').addEventListener('click', () => {
        note.clear();
        closeModal();
      });
    });
  }
  function notes(l) {
    const p = plan();
    const review = !p.slots.length
      ? `<div class="reflections">${['Which lift felt easier?', 'Any lingering soreness?', 'What will you adjust?'].map((q, i) => `<label>${q}<textarea data-ref="${i}" rows="1" maxlength="4000" ${history ? 'readonly' : ''}>${esc(l.reflection[i])}</textarea></label>`).join('')}</div>`
      : '';
    const advance = history
      ? ''
      : readyForA()
        ? `<button class="primary" data-act="advance">Next workout · A ${ico('ArrowRight')}</button>`
        : l.finished || view().day === 6
          ? `<button class="primary" data-act="Workout">${cal.today(state).day === 6 ? 'Recovery' : 'Next workout'} ${ico('ArrowRight')}</button>`
          : done(p, l)
            ? `<button class="secondary" data-act="partial">Skip remaining sets</button>`
            : '';
    const recovery =
      !p.slots.length && !history
        ? `<div class="restHint"><span>${readyForA() ? 'A–F complete. Take the time you need. Start A when you’re ready.' : 'Rest as long as you need. Your next workout is saved.'}</span>${advance}</div>`
        : '';
    return `<section class="notes"><div class="noteTools"><h2>${p.slots.length ? 'Session notes' : 'Recovery & notes'}</h2>
    ${history ? '' : `<button id="undoNote">${ico('RotateCcw')}Undo</button><button id="clearNote">${ico('Trash2')}Clear</button>`}</div>
    ${history && !p.slots.length ? '<div class="restHint">Read only <button class="secondary" data-act="Workout">Current workout</button></div>' : recovery}${review}<canvas id="notePaper" aria-label="Handwritten session notes"></canvas>
    <textarea maxlength="4000" aria-label="Session notes" data-notes rows="2" placeholder="Type a note…" ${history ? 'readonly' : ''}>${esc(l.notes)}</textarea>
    <div class="noteActions"><button data-act="guide">${ico('BookOpen')}Program guide</button>${recovery ? '' : advance}</div></section>`;
  }
  function workout() {
    const p = plan(),
      l = log(),
      n = p.slots.length;
    slide = Math.min(n, Math.max(0, slide));
    const deck = `<div class="deck"><div class="sheet">${slide < n ? sheet(p.slots[slide], slide, l) : notes(l)}</div></div>`;
    if (!n) return deck;
    return `${deck}<div class="pager">
      ${label('Previous exercise', 'back', 'ChevronLeft', slide === 0 ? 'disabled' : '')}
      <span id="setStatus">${history ? 'Read only' : done(p, l) + ' / ' + total(p, l) + ' sets'}</span>
      <div class="position">${activeSlots(p, l)
        .map(
          (s, i) =>
            `<button data-act="page" data-i="${i}" aria-label="${moves[s.id].name}" ${i === slide ? 'aria-current="step"' : ''} class="${setCount(s, l) === s.sets ? 'filled' : ''}">${i + 1}</button>`
        )
        .join('')}
      <button data-act="page" data-i="${n}" aria-label="Session notes" ${slide === n ? 'aria-current="step"' : ''}>${ico('NotebookPen', 22)}</button></div>
      <span id="status" class="nextLabel status">${statusText()}</span>
      ${label('Next exercise', 'forward', 'ChevronRight', slide === n ? 'disabled' : '')}
    </div>`;
  }
  function libraryCards() {
    const subset = moves.filter(
      (m) =>
        (filter === 'All' || filter === m.group) &&
        [m.name, m.muscles, m.equipment].join(' ').toLowerCase().includes(search.trim().toLowerCase())
    );
    return (
      subset
        .map(
          (
            m
          ) => `<article class="panel reference"><div class="eyebrow">${m.group}</div><h3>${m.name}</h3><small>${m.muscles} · ${m.equipment}</small><p>${m.cue}</p>
  <div>${video(m.id)} <small>${esc(m.channel)}</small></div></article>`
        )
        .join('') || '<p class="empty">No matching exercise. Try a muscle group or a shorter name.</p>'
    );
  }
  function library() {
    return `<div class="page"><div class="pageTitle"><div><div class="eyebrow">18 video demonstrations</div><h1>Exercise library</h1></div>
  <label class="search">${ico('Search', 20)}<input id="find" type="search" aria-label="Search exercises" placeholder="Exercise or muscle" value="${esc(search)}"></label></div>
  <div class="filters">${['All', ...new Set(moves.map((m) => m.group))].map((t) => `<button data-act="filter" data-group="${t}" aria-pressed="${filter === t}">${t}</button>`).join('')}</div>
  <div class="library">${libraryCards()}</div></div>`;
  }
  function historyFor(id) {
    const data = [];
    for (const { week: w, day: d } of cal.loggedSlots(view().logs)) {
      const l = view().logs[idOf(w, d)];
      if (!l) continue;
      const s = activeSlots(getSession(w, d, l), l).find((s) => s.id === id);
      if (!s || !setCount(s, l)) continue;
      const rows = l.entries[id].filter((r) => r?.done);
      data.push(
        `<button class="past" data-act="jump" data-key="${idOf(w, d)}"><b>${dayTitle(d)}${l.completedOn ? `<small>${fmt(l.completedOn)}</small>` : ''}</b><span>${rows.map((r) => (weighted(id) ? esc(r.w) + ' lb × ' : '') + esc(r.r) + (id === 10 ? 's' : '')).join('  /  ')}</span>${ico('ChevronRight', 17)}</button>`
      );
    }
    return data.length
      ? `<section class="historyLift"><h3>${moves[id].name}</h3>${data.reverse().join('')}</section>`
      : '';
  }

  const totals = ({ workouts, sets }) =>
    `${workouts} workout${workouts === 1 ? '' : 's'} · ${sets} set${sets === 1 ? '' : 's'}`;
  function progress() {
    const result = summarize(view().logs),
      life = summarize(state.logs);
    for (const a of state.archives) {
      life.sets += a.sets;
      life.workouts += a.workouts;
    }
    const index = history ? history.cycle - 1 : state.archives.length;
    const rounds = new Set([view().rotation]);
    const dates = [];
    for (const { week, key } of cal.loggedSlots(view().logs)) {
      const l = view().logs[key];
      if (!cal.hasRecord(l)) continue;
      rounds.add(week);
      const date = l.completedOn || l.workedOn;
      if (date) dates.push(date);
    }
    const dateText = (iso) =>
      new Date(iso + 'T12:00:00').toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    dates.sort();
    const range = dates.length
      ? dateText(dates[0]) + (dates[0] !== dates.at(-1) ? ' – ' + dateText(dates.at(-1)) : '')
      : '';
    const name = history ? range || 'Saved training' : 'Current rotation';
    const phase = getSession(state.rotation, 0).phase;
    const nav = state.archives.length
      ? `<div class="row historyNav">
      <button class="secondary" data-act="cycle" data-i="${index - 1}" ${!index ? 'disabled' : ''}>${ico('ChevronLeft', 18)} Earlier</button>
      ${history ? `<button class="secondary" data-act="cycle" data-i="${index + 1}">Later ${ico('ChevronRight', 18)}</button><button class="secondary" data-act="cycle" data-i="${state.archives.length}">Current</button>` : ''}
    </div>`
      : '';
    const list = [...rounds]
      .sort((a, b) => b - a)
      .map((round) => {
        const rows = cal
          .rotationSlots(round)
          .map(({ day, key }) => {
            const l = view().logs[key],
              p = getSession(round, day, l),
              n = done(p, l);
            if ((history || round !== state.rotation) && !cal.hasRecord(l)) return '';
            const date = l?.completedOn || l?.workedOn;
            const detail =
              day === 6 && !p.slots.length ? 'Rest' : n ? n + ' / ' + total(p, l) + ' sets' : '';
            const status = l?.finished ? ico('Check', 19) : ico('ChevronRight', 18);
            return `<button class="past ${l?.finished ? 'achieved' : ''}" data-act="jump" data-key="${key}">
          <b>${dayTitle(day)}${date ? `<small>${fmt(date)}</small>` : ''}</b><span>${day === 6 ? '' : slotName(day)}${detail ? (day === 6 ? '' : ' · ') + detail : ''}</span>${status}</button>`;
          })
          .join('');
        return `<div class="sessionList">${rows}</div>`;
      })
      .join('');
    return `<div class="page"><div class="pageTitle"><div><div class="eyebrow">${totals(life)} all time</div><h1>Progress</h1></div><button class="secondary" data-act="export">${ico('Download', 19)}Export history</button></div>
    ${nav}<div class="tracking"><section class="panel"><h2>${name}</h2><p>${history ? 'Read only' : phase} · ${totals(result)} logged</p>
    ${list}</section><section class="panel"><h2>Exercise history</h2><div id="sessions">${moves.map((m) => historyFor(m.id)).join('') || '<p class="empty">Enter a set to see your history here.</p>'}</div></section></div></div>`;
  }
  function render() {
    keypad.close(false);
    weightFields.clear();
    adviceContext = null;
    OCR.reset();
    Ink.reset();
    header();
    document.body.classList.toggle('training', tab === 'Workout');
    const el = $('#content');
    el.className = 'wrap ' + tab.toLowerCase();
    el.innerHTML = tab === 'Workout' ? workout() : tab === 'Progress' ? progress() : library();
    if (tab === 'Workout') attachInk();
    alerts();
  }
  function dialog(title, body) {
    keypad.close();
    mod.innerHTML = `<div class="modalHead"><h2 id="modalTitle">${title}</h2>${label('Close', 'close', 'X')}</div><div class="modalBody">${body}</div>`;
    if (!mod.open) mod.showModal();
    mod.scrollTop = 0;
  }
  function settings() {
    dialog(
      'Settings',
      `<h3>Weight increases</h3>
  <div class="filters equipment">
    <button type="button" data-equipment="elite" aria-pressed="${state.equipment === 'elite'}" aria-describedby="eliteHelp" ${history || blocked ? 'disabled' : ''}>PowerBlock Elite EXP <span>5–50 lb each</span></button>
  </div>
  <p id="eliteHelp">Steps are 2.5 lb except for four jumps of 5 lb. <a href="https://powerblock.com/pages/elite-exp-weight-range-guide/" target="_blank" rel="noopener noreferrer">PowerBlock weight chart</a></p>
  <h3 id="stepHelp">Other dumbbells · fixed step</h3>
  <div class="filters steps" role="group" aria-labelledby="stepHelp">
  ${[null, 1, 1.25, 2.5, 5].map((step) => `<button type="button" data-step="${step || ''}" aria-pressed="${state.equipment === 'custom' && state.increment === step}" ${history || blocked ? 'disabled' : ''}>${step ? step + ' lb' : 'Any'}</button>`).join('')}
  </div>
  <label class="otherStep">Custom step in lb <input id="increment" type="text" inputmode="none" autocomplete="off" maxlength="5" placeholder="0.01–10" value="${state.equipment === 'custom' ? (state.increment ?? '') : ''}" ${history || blocked ? 'disabled' : ''}></label>
  <small id="stepStatus" role="status">${history ? 'Return to the current rotation to change this setting.' : ''}</small>
  <h3>Logging sets</h3><p>Tap a number field to open the keypad. Next moves to the next field. On phones, tap a suggested weight to use it, then tap again to change it. On tablets, hold the suggestion or write with your Pencil. Last shows your previous sets. Enter the weight once on set 1. Accepting a suggestion fills matching sets and leaves different suggestions in place. When typing or writing, the remaining sets use the first weight until you enter a different number, clear the weight, or finish that set. Reps always start blank.</p>
  <h3>Apple Pencil</h3><p>Write with your Pencil. Swipe left or right with a finger to change exercises. Recognition runs after a brief pause. Tap the small reading to correct it without losing your ink. Tap × to clear just that box. Sets save as soon as all required values are valid. Recognition runs on this device.</p>
  <h3>Training rotation</h3><p>Workouts A–F lead to Recovery. Take time off whenever you need it. From Recovery, choose A to continue. Earlier workouts stay in Progress.</p>
  <h3>Save your training</h3><p>Weights, reps and notes stay in this app on this device. Export your history before clearing site data, switching devices or moving from Safari to the Home Screen app.</p>
  <div class="row"><button class="secondary" data-act="export">${ico('Download', 18)}Export log</button><button class="secondary" data-act="restore">${ico('Upload', 18)}Restore log</button></div>
  <h3>Install on iPad</h3><p>In Safari, tap Share, then Add to Home Screen. Look in View More if needed. Enable Open as Web App if available and tap Add.</p>
  <p id="cacheable">Checking offline status…</p><button data-act="guide" class="secondary">${ico('BookOpen', 18)}Program guide</button> <a class="licenses" href="./notices.txt" target="_blank" rel="noopener">Credits</a>`
    );
    const input = $('#increment'),
      status = $('#stepStatus');
    const eliteButton = $('[data-equipment="elite"]');
    function setStep(step, equipment = 'custom') {
      if (history || blocked) return;
      const elite = equipment === 'elite';
      state.equipment = equipment;
      state.increment = step;
      input.value = step ?? '';
      eliteButton.setAttribute('aria-pressed', String(elite));
      for (const b of $$('.steps button'))
        b.setAttribute('aria-pressed', String(!elite && (Number(b.dataset.step) || null) === step));
      changed();
      save();
      if (adviceContext && $('#advice')) {
        const { s, sessions } = adviceContext;
        adviceContext.weights = Tracker.recommendedWeights(s, sessions, state);
        const tip = $('.holdTip');
        if (tip) tip.hidden = !adviceContext.weights.some((v) => v !== null);
        for (const refresh of weightFields.values()) refresh();
        updateAdvice();
      }
      status.textContent = elite
        ? 'Suggestions use your Elite EXP weight chart.'
        : step
          ? 'Next weight suggestions use ' + step + ' lb steps.'
          : 'The app will suggest a small increase without a number.';
    }
    eliteButton.addEventListener('click', () => setStep(null, 'elite'));
    for (const b of $$('.steps button'))
      b.addEventListener('click', () => setStep(Number(b.dataset.step) || null));
    input.addEventListener('change', () => {
      const value = input.value.trim().replace(',', '.');
      if (!value) return setStep(null);
      if (!/^\d*(\.\d{1,2})?$/.test(value) || !Tracker.validIncrement(Number(value))) {
        input.value = state.equipment === 'custom' ? (state.increment ?? '') : '';
        status.textContent =
          'Enter 0.01 to 10 lb with up to two decimal places. Your previous step is unchanged.';
        return;
      }
      setStep(Number(value));
    });
    if (!input.disabled)
      keypad.bind(input, {
        label: 'Step · lb',
        decimal: true,
        precision: 2,
        finish(edited) {
          if (edited) input.dispatchEvent(new Event('change'));
        },
      });
    const el = $('#cacheable');
    (async () => {
      let ready = false;
      try {
        ready =
          !!navigator.serviceWorker?.controller &&
          !!(await caches.match(new URL('./index.html', location.href).href));
      } catch {}
      el.textContent = ready
        ? 'Offline training is ready. Embedded demos need internet.'
        : 'Connect to the website and refresh to enable offline training. Videos need internet.';
    })();
  }
  function guide() {
    dialog(
      'Program guide',
      `<h3>One ongoing routine</h3><p>Repeat Push, Legs, then Pull & neck twice through workouts A–F. Start with an easy warm-up set. Swipe to Notes to skip remaining sets if you stop early. Take time to recover after F. Select A from Recovery when you’re ready. Your place stays saved across days off.</p>
  <h3>One-time ramp-up</h3><p>For your first two rotations, learn the lifts with two working sets and about three clean reps in reserve. During the next two rotations, add the listed sets as you recover and leave two reps in reserve.</p>
  <p>From the fifth rotation onward, keep the full routine with one or two reps in reserve. Progress through reps or weight. Your training volume stays at this level when you return to A. You can always reduce sets if recovery suffers.</p>
  <h3>Reading the log</h3><p>Last shows your previous numbers beside each set on phones and in the corners on tablets. Tap a suggested weight on your phone or hold it on your tablet until the color fills the space. Tap a field to use the keypad. Press Enter on a blank weight to accept a suggestion with a physical keyboard. You can always write or type instead. Reps are yours to record.</p>
  <h3>Repeated weights</h3><p>Enter the weight on set 1 to fill the remaining weights for this lift. Accepting a suggested weight on set 1 fills only matching sets. “From set 1” marks a default. Write over it to change it or clear it to leave it blank. Only sets with reps count.</p>
  <h3>When to add reps</h3><p>Taper compares the next available weight with your current weight per dumbbell. Build toward the target one clean rep at a time. You can repeat a session if needed. Keep the listed reps in reserve.</p>
  <p>For increases up to 10%, use the usual top of the rep range. For jumps over 10% through 20%, add one rep to that target. Over 20% through 30%, add three. Above 30%, add five. Use your form and effort to decide when you’re ready.</p>
  <h3>When to add weight</h3><p>Hit the target on every set in two consecutive sessions with the same weights and set count. For jumps up to 10%, try the next weight across all sets. For larger jumps, try it on set 1 and use the previous weight for the rest. If the program adds a set, adapt to that first.</p>
  <p>For example, going from 20 to 25 lb is a 25% increase. For 8–12 reps, build to 15 per set twice. Then try 25 lb on set 1 and 20 lb for the rest. Enter the heavier weight and tap the suggestion below the sets to fill the lighter weights. Your manual edits, cleared fields and finished sets stay as entered.</p>
  <p>Complete at least the bottom of the rep range on every set with this split twice before moving one more set up. If you fall short or lose form, go back to the lighter weight. These thresholds are Taper’s coaching rules. <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9528903/" target="_blank" rel="noopener noreferrer">Research on adding reps or weight</a></p>
  <h3>PowerBlock Elite EXP</h3><p>For the 5–50 lb model, the next setting after 10, 20, 30 or 40 lb is 5 lb heavier. All other increases are 2.5 lb. If the jump is too large, stay at the current weight. The app flags unexpected weights without changing your log. <a href="https://powerblock.com/pages/elite-exp-weight-range-guide/" target="_blank" rel="noopener noreferrer">See the weight chart</a></p>
  <h3>How the app reads progress</h3><p>The numbers with arrows are total reps from your last three complete performances of this lift, oldest first. Each needs the same weight and set count. A partial performance, different weight or two-week break resets the comparison. Your earlier rotations count too.</p>
  <p>If total reps rise, keep building. If they stay level, check rest and technique. If they fall twice, consider doing one fewer set. After 14 days away from a lift, ease back in. These are prompts to use with your judgment. You can set your dumbbell increment in Settings.</p>
  <h3>Log one set at a time</h3><p>Write pounds per dumbbell and reps. Tap the small reading to correct it. For a single-sided move, do both sides before logging the set and record reps per side. Rest 2–3 minutes on big lifts and 1–2 minutes on smaller exercises.</p>
  <h3>Neck holds</h3><p>Use gentle hand pressure only. Breathe normally and keep your head still. Log seconds per side. Skip if you have neck problems or a recent injury until cleared by a clinician. Stop and seek medical advice for pain, dizziness, tingling or numbness.</p>
  <p>Demos are for form. Follow your log for sets and reps.</p>`
    );
  }

  const ids = (v) => v.archives.map((a) => a.key);
  function errorDialog(title, text) {
    dialog(title, `<p>${esc(text)}</p><button data-act="close" class="secondary">Close</button>`);
  }
  async function selectCycle(i) {
    const request = ++historyRequest;
    try {
      const v =
        i === state.archives.length
          ? null
          : validateCycle(await CycleArchive.get(state.archives[i].key), i);
      if (request !== historyRequest || tab !== 'Progress') return;
      history = v;
      render();
    } catch {
      errorDialog(
        'History unavailable',
        'This device could not open that archive. Your current rotation is unchanged.'
      );
    }
  }
  // Only release a known batch after checking the live references again.
  async function discardUnused(batch) {
    if (!batch.length) return;
    try {
      const live = new Set(ids(validate(JSON.parse(localStorage.getItem(key)))));
      await CycleArchive.discard(batch.filter((id) => !live.has(id)));
    } catch {
      // Keeping an orphan is safer than deleting a record we cannot verify.
    }
  }
  function advance() {
    if (blocked || !storageOK)
      return errorDialog('Unable to continue', 'Export a backup and check available storage first.');
    return switchCycle(true);
  }
  async function switchCycle(advancing) {
    if (writing) return;
    writing = true;
    const currentState = state;
    const replaced = advancing ? [] : ids(state);
    let created = [];
    dialog('Saving your history…', '<p>Keeping your sets and notes on this device.</p>');
    try {
      const before = localStorage.getItem(key);
      let next;
      if (advancing) {
        const record = Tracker.rotationRecord(state);
        const id = await CycleArchive.put(record);
        created = [id];
        next = Tracker.advance(state, record, id);
      } else {
        const { active, cycles } = pending;
        created = await CycleArchive.putMany(cycles);
        next = active;
        next.archives = created.map((id, i) => ({ key: id, ...summarize(cycles[i].logs) }));
      }
      if (currentState !== state || before !== localStorage.getItem(key)) throw Error('Log changed');
      storeActive(next);
      created = [];
      void discardUnused(replaced);
      state = next;
      dirty = false;
      storageOK = true;
      blocked = false;
      conflict = false;
      pending = null;
      history = null;
      writing = false;
      closeModal();
      resume();
      if (!advancing) toast('Training history restored.');
    } catch {
      void discardUnused(created);
      writing = false;
      errorDialog(
        'Could not save history',
        'Your previous log is unchanged. Close other tabs, check device storage and try again.'
      );
    }
  }
  async function exportLog() {
    settle();
    try {
      const snapshot = structuredClone(state);
      const raw =
        blocked && !conflict
          ? localStorage.getItem(key)
          : JSON.stringify({
              format: 'taper-cycles-v1',
              active: snapshot,
              cycles: await CycleArchive.all(ids(snapshot)),
            });
      const u = URL.createObjectURL(new Blob([raw], { type: 'application/json' })),
        a = document.createElement('a');
      a.download = 'taper-' + cal.stamp() + '.json';
      a.href = u;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    } catch {
      errorDialog(
        'Export unavailable',
        'One or more saved workouts could not be read. Check site storage and try again.'
      );
    }
  }
  $('#restore').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      pending = parseBackup(JSON.parse(await f.text()));
      dialog(
        'Restore history?',
        `<p>Restoring this backup replaces all training history in this app.</p><div class="row"><button class="secondary" data-act="export">Export current log</button><button class="primary" data-act="replace">Restore backup</button></div>`
      );
    } catch {
      pending = null;
      errorDialog(
        'Cannot restore log',
        'Select a complete Taper JSON backup. Your existing log is unchanged.'
      );
    }
  });
  function chooseSwap(i) {
    const base = plan().slots[i],
      s = getSlot(base, log());
    dialog(
      'Swap exercise',
      `<p>Choose one movement for this session. Switching back restores any sets already entered.</p>${[base, ...base.alternatives].map((a) => `<div class="swaprow"><button data-act="choose" data-id="${a.id}" data-base="${base.id}" class="choice ${a.id === s.id ? 'chosen' : ''}"><b>${moves[a.id].name}</b><small>${a.sets} sets × ${reps(a)}</small></button>${video(a.id)}</div>`).join('')}`
    );
  }

  function closeModal() {
    if (mod.open) mod.close();
  }
  function moveTo(index) {
    const n = plan().slots.length;
    if (index < 0 || index > n || index === slide) return;
    const direction = Math.sign(index - slide);
    settle();
    slide = index;
    Ink.reset();
    $('#content').innerHTML = workout();
    attachInk();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      $('.sheet').animate(
        [
          { transform: `translateX(${direction * 14}%)`, opacity: 0.5 },
          { transform: 'translateX(0)', opacity: 1 },
        ],
        { duration: 175, easing: 'ease-out' }
      );
    }
  }
  let drag = null;
  function canMove() {
    return tab === 'Workout' && !mod.open && !$('#demoDialog')?.open && !writing;
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (drag) {
        drag.sheet.style.transform = '';
        drag = null;
      }
      if (
        !canMove() ||
        e.pointerType !== 'touch' ||
        e.isPrimary === false ||
        Ink.busy() ||
        !e.target.closest('.deck') ||
        e.target.closest('textarea,button,input')
      )
        return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sheet: $('.sheet') };
    },
    true
  );
  document.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.horizontal && Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
      drag = null;
      return;
    }
    if (Math.abs(dx) > 10 && Math.abs(dx) > 1.25 * Math.abs(dy)) drag.horizontal = true;
    if (!drag.horizontal) return;
    const edge = dx > 0 ? slide === 0 : slide === plan().slots.length;
    drag.sheet.style.transform = `translate3d(${dx * (edge ? 0.09 : 0.68)}px,0,0)`;
  });
  function release(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const { x, y, sheet } = drag;
    drag = null;
    const delta =
      e.type === 'pointerup' && canMove() ? swipe(e.clientX - x, e.clientY - y, sheet.clientWidth) : 0;
    const from = sheet.style.transform;
    sheet.style.transform = '';
    if (delta && slide + delta >= 0 && slide + delta <= plan().slots.length) moveTo(slide + delta);
    else if (from)
      sheet.animate([{ transform: from }, { transform: 'none' }], { duration: 130, easing: 'ease-out' });
  }
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', release);
  document.addEventListener('keydown', (e) => {
    if (
      canMove() &&
      !Ink.busy() &&
      !e.target.closest('input,textarea,#keypad') &&
      ['ArrowLeft', 'ArrowRight'].includes(e.key)
    ) {
      e.preventDefault();
      moveTo(slide + (e.key === 'ArrowRight' ? 1 : -1));
    }
  });
  document.addEventListener('input', (e) => {
    const el = e.target,
      d = el.dataset;
    if (el.id === 'find') {
      search = el.value;
      $('.library').innerHTML = libraryCards();
      return;
    }
    if (history) return;
    if (d.ref !== undefined) log().reflection[d.ref] = el.value;
    else if (d.notes !== undefined) log().notes = el.value;
    else return;
    changed();
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled || writing) return;
    const d = b.dataset,
      a = d.act,
      i = +d.i;
    if (a === 'erase') return;
    settle();
    switch (a) {
      case 'Workout':
        resume();
        break;
      case 'Library':
      case 'Progress':
        tab = a;
        render();
        window.scrollTo(0, 0);
        break;
      case 'day':
        if (+d.d === 0 && readyForA()) advance();
        else choose(view().week, +d.d);
        break;
      case 'advance':
        if (readyForA()) advance();
        break;
      case 'jump':
        choose(...d.key.split('-').map(Number));
        break;
      case 'cycle':
        selectCycle(i);
        break;
      case 'page':
        moveTo(i);
        break;
      case 'back':
        moveTo(slide - 1);
        break;
      case 'forward':
        moveTo(slide + 1);
        break;
      case 'applyPlan':
        applyPlan();
        break;
      case 'swap':
        if (!history) chooseSwap(i);
        break;
      case 'choose':
        if (!history) {
          log().chosen[d.base] = +d.id;
          reconcile(plan(), log());
          closeModal();
          changed();
          save();
          render();
        }
        break;
      case 'partial':
        dialog(
          'Skip the remaining sets?',
          `<p>Only the sets with valid entries will count toward progress.</p><div class="row"><button class="secondary" data-act="close">Cancel</button><button class="primary" data-act="skip">Skip remaining</button></div>`
        );
        break;
      case 'skip':
        if (!history) {
          log().finished = true;
          log().completedOn = cal.stamp();
          changed();
          closeModal();
          resume();
        }
        break;
      case 'close':
        closeModal();
        break;
      case 'guide':
        guide();
        break;
      case 'settings':
        settings();
        break;
      case 'export':
        exportLog();
        break;
      case 'restore':
        $('#restore').click();
        break;
      case 'replace':
        if (pending) switchCycle(false);
        break;
      case 'filter':
        filter = d.group;
        render();
        break;
    }
  });
  window.addEventListener('online', alerts);
  window.addEventListener('offline', alerts);
  window.addEventListener('pagehide', settle);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) settle();
  });
  window.addEventListener('storage', (e) => {
    if (e.key === key && e.newValue) {
      try {
        const newer = validate(JSON.parse(e.newValue));
        if (blocked) return;
        if (dirty || OCR.pending || Ink.busy() || writing) {
          conflict = true;
          blocked = true;
          alerts();
          toast('Another tab changed your log. Reload before editing.');
          return;
        }
        OCR.reset();
        state = newer;
        history = null;
        const t = cal.today(state);
        state.week = t.week;
        state.day = t.day;
        slide = 0;
        render();
      } catch {
        toast('Another tab changed your log. Reload to review.');
      }
    }
  });
  mod.addEventListener('close', () => {
    if (mod.querySelector('#keypad')) keypad.close();
  });
  mod.addEventListener('click', (e) => {
    if (e.target === mod) {
      const r = mod.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        closeModal();
    }
  });
  // Migrate a previous release once, reading one archived cycle at a time.
  async function openLog() {
    if (state.carryVersion !== Tracker.carryVersion && !blocked) {
      const initial = state;
      const oldVersion = state.carryVersion;
      try {
        let references = {};
        for (const [i, id] of ids(initial).entries()) {
          const record = validateCycle(await CycleArchive.get(id), i);
          references = foldCycle(references, record);
          Object.assign(initial.archives[i], summarize(record.logs));
        }
        if (initial !== state) return;
        Object.assign(state, references, { carryVersion: Tracker.carryVersion });
        if (state.archives.length) changed();
      } catch {
        if (initial !== state) return;
        if (oldVersion !== 2) state.carry = {};
        toast('Could not refresh earlier workouts. Some hints may be missing.');
      }
    }
    resume();
  }
  openLog();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .catch(() => toast('Offline setup failed. Reconnect and reload to retry.'));
  }
})();
