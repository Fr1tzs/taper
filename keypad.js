(() => {
  'use strict';

  // The first digit replaces an existing value, including a copied weight.
  // Backspace always edits the visible value. Null means ignore the key.
  function edit(value, key, { decimal = false, limit = 3, replace = false, precision = limit } = {}) {
    if (key === 'clear') return '';
    if (key === 'back') return value ? value.slice(0, -1) : null;
    const current = replace ? '' : value.replace(',', '.');
    let next;
    if (key === '.' || key === ',') {
      if (!decimal || current.includes('.')) return null;
      next = (current || '0') + '.';
    } else {
      if (!/^[0-9]$/.test(key)) return null;
      next = (current === '0' ? '' : current) + key;
    }
    if (next.length > limit || (next.split('.')[1]?.length || 0) > precision) return null;
    return next;
  }
  function create(icon) {
    const configs = new WeakMap();
    const panel = document.createElement('section');
    panel.id = 'keypad';
    panel.setAttribute('aria-label', 'Number keypad');
    panel.hidden = true;
    panel.innerHTML = `<div class="keysInner">
      <div class="keysTop">
        <span id="keyLabel"></span><output id="keyValue" aria-live="polite"></output>
        <button type="button" data-key="use" hidden></button>
        <button type="button" data-key="hide" aria-label="Hide keypad">${icon('ChevronDown', 23)}</button>
      </div>
      <div class="keysGrid">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-key="${n}">${n}</button>`).join('')}
        <button type="button" data-key="." aria-label="Decimal point">.</button>
        <button type="button" data-key="0">0</button>
        <button type="button" data-key="back" aria-label="Backspace"><svg width="26" height="22" viewBox="0 0 26 22" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" aria-hidden="true"><path d="M9 2H22Q24 2 24 4V18Q24 20 22 20H9L1.5 11Z M12 8L18 14M18 8L12 14"/></svg></button>
        <button type="button" data-key="clear">Clear</button>
        <button type="button" data-key="next"></button>
      </div>
    </div>`;
    const find = (s) => panel.querySelector(s);
    const use = find('[data-key="use"]');
    const next = find('[data-key="next"]');
    const digits = find('[data-key="."]');
    const output = find('#keyValue');
    let active = null,
      replace = true;
    const isActive = (field) => active?.field === field;
    function nextField() {
      if (!active || !active.field.dataset.field) return;
      const inputs = Array.from(document.querySelectorAll('.lift input[data-field]'));
      const index = inputs.indexOf(active.field);
      return index < 0 ? undefined : inputs[index + 1];
    }
    function refresh() {
      if (!active) return;
      const { field, suggestion } = active;
      const recommended = suggestion?.();
      use.hidden = recommended == null;
      if (!use.hidden) use.textContent = 'Use ' + recommended + ' lb';
      output.value = field.value || '–';
      panel.classList.toggle('replacing', replace && !!field.value);
    }
    function reveal() {
      if (!active || !active.field.isConnected) return;
      const field = active.field;
      const container = field.closest('dialog,.sheet');
      if (!container) return;
      const target = field.closest('.setrow') || field;
      const bounds = container.getBoundingClientRect(),
        rect = target.getBoundingClientRect();
      const head = container.querySelector('.modalHead')?.clientHeight || 0;
      const low = container.matches('dialog') ? panel.getBoundingClientRect().bottom : rect.bottom;
      const min = bounds.top + head + 4;
      if (rect.top < min) container.scrollTop -= min - rect.top;
      else if (low > bounds.bottom - 4)
        container.scrollTop += Math.min(rect.top - min, low - bounds.bottom + 4);
    }
    function hide() {
      panel.inert = false;
      panel.hidden = true;
      document.body.classList.remove('keys-open');
      if (panel.parentElement !== document.body) document.body.append(panel);
    }
    // Commit a preceding edit when a Pencil stroke lands. Keep the dock's
    // space until recognition so every digit uses the same canvas dimensions.
    function pauseForInk() {
      if (active) close(true, true);
    }
    function finishInk() {
      if (panel.inert) hide();
    }
    function close(commit = true, keepSpace = false) {
      if (!active) return finishInk();
      const { field, finish, input } = active;
      active = null;
      field.setAttribute('aria-expanded', 'false');
      if (keepSpace) panel.inert = true;
      else hide();
      if (field === document.activeElement) field.blur();
      if (commit && field.isConnected) {
        if (!replace && field.value.endsWith('.')) {
          field.value = field.value.slice(0, -1);
          input?.(field.value);
        }
        finish?.(!replace);
      }
    }
    function open(field) {
      const config = configs.get(field);
      if (!config || !field.isConnected || config.disabled?.()) return;
      if (isActive(field)) {
        if (!field.matches(':focus')) field.focus({ preventScroll: true });
        return;
      }
      close();
      active = config;
      replace = true;
      config.begin?.();
      field.setAttribute('aria-expanded', 'true');
      if (!field.matches(':focus')) field.focus({ preventScroll: true });
      const inDialog = field.closest('dialog');
      if (inDialog) field.closest('label').after(panel);
      else {
        document.body.append(panel);
        document.body.classList.add('keys-open');
      }
      find('#keyLabel').textContent = config.label;
      digits.hidden = !config.decimal;
      next.innerHTML = inDialog ? 'Apply' : nextField() ? `Next ${icon('ArrowRight', 18)}` : 'Hide';
      panel.hidden = false;
      refresh();
      reveal();
    }
    function advance() {
      const target = nextField();
      if (target) open(target);
      else close();
    }
    function press(key) {
      if (!active) return;
      const { field, disabled, input, accept, suggestion } = active;
      if (!field.isConnected || disabled?.()) return close(false);
      if (key === 'hide') return close();
      if (key === 'next') return advance();
      if (key === 'use') {
        if (accept && suggestion?.() != null) {
          // Acceptance already committed any matching defaults. Never replay
          // a manual set-1 edit on top of a staged prescription.
          accept();
          replace = true;
          advance();
        }
        return;
      }
      if (key === 'enter') {
        if (replace && suggestion?.() != null) accept?.();
        close();
        return;
      }
      const value = edit(field.value, key, { ...active, limit: field.maxLength, replace });
      if (value === null) return;
      replace = false;
      field.value = value;
      input?.(value, key);
      refresh();
    }
    function bind(field, options) {
      configs.set(field, { field, ...options });
      field.readOnly = true;
      field.inputMode = 'none';
      field.setAttribute('aria-controls', 'keypad');
      field.setAttribute('aria-expanded', 'false');
      // Avoid moving the tapped field between mousedown and click.
      field.addEventListener('mousedown', (e) => e.preventDefault());
      field.addEventListener('focus', () => open(field));
      field.addEventListener('click', () => open(field));
    }
    panel.addEventListener('mousedown', (e) => e.preventDefault());
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-key]');
      if (b && !b.hidden) press(b.dataset.key);
    });
    document.addEventListener(
      'click',
      (e) => {
        if (!active || panel.contains(e.target) || e.target === active.field || e.target.closest('.pad'))
          return;
        close();
      },
      true
    );
    document.addEventListener('keydown', (e) => {
      if (!active || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.target !== active.field && !panel.contains(e.target) && e.target !== document.body) return;
      if (panel.contains(e.target) && e.key === 'Enter') return;
      const key = { Backspace: 'back', Delete: 'clear', Enter: 'enter' }[e.key] || e.key;
      if (!/^[0-9.,]$/.test(key) && !['back', 'clear', 'enter'].includes(key)) return;
      e.preventDefault();
      press(key);
    });
    document.addEventListener('keyup', (e) => {
      if (
        e.key === 'Tab' &&
        active &&
        document.activeElement !== active.field &&
        !panel.contains(document.activeElement)
      )
        close();
    });
    window.addEventListener('resize', () => {
      if (active) requestAnimationFrame(reveal);
    });
    return { bind, open, close, isActive, pauseForInk, finishInk };
  }
  window.TaperKeys = { edit, create };
})();
