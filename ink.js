(() => {
  'use strict';
  // Coordinates are relative to the pad, independent of device pixels. Use
  // polylines instead of screenshots so a full training cycle fits in a backup.
  const NOTE = 2048,
    BOTTOM = 768,
    H = 1024;
  function valid(strokes, notes = false) {
    return (
      Array.isArray(strokes) &&
      strokes.length <= (notes ? 3000 : 48) &&
      strokes.every(
        (s) =>
          Array.isArray(s) &&
          s.length >= 2 &&
          s.length <= 8192 &&
          s.length % 2 === 0 &&
          s.every(
            (x, i) =>
              Number.isInteger(x) &&
              (notes
                ? x >= 0 && x <= (i % 2 ? BOTTOM : NOTE)
                : i % 2
                  ? x >= 0 && x <= H
                  : Math.abs(x) <= 16384)
          )
      )
    );
  }
  function bounds(s) {
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      b = -Infinity;
    for (let i = 0; i < s.length; i += 2) {
      l = Math.min(l, s[i]);
      r = Math.max(r, s[i]);
      t = Math.min(t, s[i + 1]);
      b = Math.max(b, s[i + 1]);
    }
    return { l, r, t, b, w: r - l, h: b - t, strokes: [s] };
  }
  function join(group) {
    const all = group.flatMap((g) => g.strokes);
    return { ...bounds(all.flat()), strokes: all };
  }
  function draw(c, s) {
    c.beginPath();
    c.moveTo(s[0], s[1]);
    if (s.length === 2) c.lineTo(s[0] + 0.01, s[1] + 0.01);
    for (let i = 2; i < s.length; i += 2) c.lineTo(s[i], s[i + 1]);
    c.stroke();
  }
  // Match the classifier's training images by fitting the digit to 20 pixels
  // and translating its center of mass to the middle of the 28x28 raster.
  const buffer = document.createElement('canvas');
  buffer.width = buffer.height = 28;
  const raster = buffer.getContext('2d', { willReadFrequently: true });
  function predict(g, thickness) {
    const scale = 19 / Math.max(1, g.w, g.h);
    raster.setTransform(1, 0, 0, 1, 0, 0);
    raster.clearRect(0, 0, 28, 28);
    raster.setTransform(
      scale,
      0,
      0,
      scale,
      14 - ((g.l + g.r) * scale) / 2,
      14 - ((g.t + g.b) * scale) / 2
    );
    raster.lineJoin = raster.lineCap = 'round';
    raster.lineWidth = thickness / scale;
    for (const s of g.strokes) draw(raster, s);
    const data = raster.getImageData(0, 0, 28, 28).data;
    let mass = 0,
      cx = 0,
      cy = 0;
    for (let i = 0; i < 784; i++) {
      const v = data[i * 4 + 3];
      mass += v;
      cx += v * (i % 28);
      cy += v * ((i / 28) | 0);
    }
    const dx = Math.round(13.5 - cx / (mass || 1)),
      dy = Math.round(13.5 - cy / (mass || 1)),
      f = new Float32Array(784);
    for (let i = 0; i < 784; i++) {
      const x = (i % 28) + dx,
        y = ((i / 28) | 0) + dy;
      if (x >= 0 && x < 28 && y >= 0 && y < 28) f[y * 28 + x] = data[i * 4 + 3] / 255;
    }
    return Array.from(window.DigitModel.predict(f));
  }
  function digit(g) {
    if (g.h > 4.1 * g.w) return '1';
    let probs = predict(g, 2.5);
    if (Math.max(...probs) < 0.94) {
      const alt = predict(g, 3.25);
      probs = probs.map((p, i) => (p + alt[i]) / 2);
    }
    return String(probs.indexOf(Math.max(...probs)));
  }
  function read(strokes, weight, minHeight = 65) {
    if (!strokes.length || !window.DigitModel) return '';
    const parts = strokes.map(bounds).sort((a, b) => a.l - b.l);
    const height = Math.max(...parts.map((g) => g.h)),
      base = Math.max(...parts.map((g) => g.b));
    if (height < minHeight) return '';
    const groups = [];
    for (const g of parts) {
      const last = groups.at(-1);
      const dot = Math.max(g.h, g.w) < height * 0.21;
      if (dot) {
        if (weight && base - g.b < height * 0.34) groups.push({ ...g, dot: true });
        continue;
      }
      // Keep the crossbar of a 4 or 7, the top of a 5, etc. with its stem.
      // Adjacent digits may touch. Separate them when their centers are
      // sufficiently far apart and the left-hand digit is full height.
      if (
        last &&
        !last.dot &&
        g.l <= last.r + height * 0.025 &&
        !(last.h > height * 0.78 && g.l + g.r - last.l - last.r > height * 0.8)
      ) {
        groups[groups.length - 1] = join([last, g]);
      } else groups.push(g);
    }
    const result = groups.map((g) => (g.dot ? '.' : digit(g))).join('');
    if (!result || result.length > (weight ? 6 : 3) || !/^\d*\.?\d*$/.test(result)) return '';
    return result;
  }
  // Reduce only subpixel detail after lifting the Pencil.
  function simplify(s, tolerance) {
    if (s.length <= 4) return s;
    const stack = [[0, s.length - 2]],
      keep = new Uint8Array(s.length);
    keep[0] = keep[s.length - 2] = 1;
    while (stack.length) {
      const [a, b] = stack.pop(),
        vx = s[b] - s[a],
        vy = s[b + 1] - s[a + 1],
        len = vx * vx + vy * vy;
      let best = tolerance * tolerance,
        point = -1;
      for (let i = a + 2; i < b; i += 2) {
        const x = s[i] - s[a],
          y = s[i + 1] - s[a + 1],
          p = Math.max(0, Math.min(1, (vx * x + vy * y) / (len || 1)));
        const d = (x - p * vx) ** 2 + (y - p * vy) ** 2;
        if (d > best) {
          best = d;
          point = i;
        }
      }
      if (point !== -1) {
        keep[point] = 1;
        stack.push([a, point], [point, b]);
      }
    }
    return s.filter((_, i) => keep[i - (i % 2)]);
  }

  const holdMs = 650,
    moveSlop = 6;
  let active = null,
    glide = 0;
  function interrupt() {
    active?.interrupt();
  }
  window.addEventListener('blur', interrupt);
  window.addEventListener('pagehide', interrupt);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) interrupt();
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (active?.holding() && !active.pen) interrupt();
    },
    true
  );
  // The writing surface must capture vertical Pencil strokes. A finger swipe
  // across it should still carry on down the list when the finger is lifted.
  function stopGlide() {
    if (glide) cancelAnimationFrame(glide);
    glide = 0;
  }
  function coast(speed, scroller) {
    stopGlide();
    let last = performance.now();
    function move(now) {
      const dt = Math.max(1, Math.min(40, now - last));
      last = now;
      const before = scroller.scrollTop;
      scroller.scrollTop += speed * dt;
      speed *= Math.exp(-dt / 215);
      glide = Math.abs(speed) > 0.075 && scroller.scrollTop !== before ? requestAnimationFrame(move) : 0;
    }
    glide = requestAnimationFrame(move);
  }
  for (const event of ['pointerdown', 'wheel', 'keydown', 'visibilitychange'])
    document.addEventListener(event, stopGlide, { capture: true, passive: true });
  const pads = new WeakMap();
  const observer = new ResizeObserver((entries) => {
    for (const { target } of entries) pads.get(target)?.redraw();
  });
  function reset() {
    stopGlide();
    observer.disconnect();
    if (active) active.cancel();
  }
  function bind(canvas, strokes, options) {
    const { notes = false, locked = false, onChange, tap } = options;
    const scroller = canvas.closest('.notes,.sheet') || document.scrollingElement;
    const c = canvas.getContext('2d');
    let stroke = null,
      origin = null,
      frame = 0,
      scale = 1,
      ox = 0,
      start = null;
    let holdTimer;
    function cancelHold() {
      if (!holdTimer) return;
      clearTimeout(holdTimer);
      holdTimer = undefined;
      options.holding(false);
    }
    function beginHold() {
      if (!options.canHold?.()) return;
      options.holding(true, holdMs);
      holdTimer = setTimeout(() => {
        cancelHold();
        if (
          !start ||
          start.moved ||
          active !== api ||
          !canvas.isConnected ||
          document.hidden ||
          !options.canHold()
        ) {
          api.interrupt();
          return;
        }
        start.used = true;
        stroke = null;
        redraw();
        options.accept();
      }, holdMs);
    }
    function redraw() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      if (!stroke) {
        scale = notes ? w / NOTE : h / H;
        ox = notes ? 0 : w / 2;
        // Keep the original proportions when turning the tablet or viewing
        // a landscape entry in a narrower portrait field.
        if (!notes && strokes.length) {
          const g = join(strokes.map(bounds));
          scale = Math.min(scale, (w - 8) / Math.max(1, g.w));
          ox = Math.max(4 - g.l * scale, Math.min(ox, w - 4 - g.r * scale));
        }
      }
      const oy = notes ? 0 : (h - H * scale) / 2;
      c.setTransform(scale * dpr, 0, 0, scale * dpr, ox * dpr, oy * dpr);
      c.lineWidth = (notes ? 1.95 : 2.7) / scale;
      c.lineJoin = c.lineCap = 'round';
      c.strokeStyle = locked ? '#125d47' : '#19263e';
      for (const s of strokes) draw(c, s);
      if (stroke) draw(c, stroke);
    }
    function change() {
      onChange(strokes);
      redraw();
    }
    const api = {
      redraw,
      undo() {
        if (!locked) {
          strokes.pop();
          change();
        }
      },
      clear() {
        if (!locked) {
          strokes.length = 0;
          change();
        }
      },
      holding: () => !!holdTimer,
      interrupt() {
        api.cancel();
        options.interrupted?.();
      },
      cancel(repaint = true) {
        cancelHold();
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        stroke = null;
        active = null;
        start = null;
        if (repaint) redraw();
      },
    };
    pads.set(canvas, api);
    observer.observe(canvas);
    redraw();
    if (locked) return api;
    function sample(e) {
      if (!stroke || stroke.length >= 8192) return;
      const x = Math.round((e.clientX - origin.left - ox) / scale);
      const y = Math.round(
        (e.clientY - origin.top - (notes ? 0 : (origin.height - H * scale) / 2)) / scale
      );
      const a = Math.max(notes ? 0 : -16384, Math.min(notes ? NOTE : 16384, x)),
        b = Math.max(0, Math.min(notes ? BOTTOM : H, y));
      if (stroke.length && (a - stroke.at(-2)) ** 2 + (b - stroke.at(-1)) ** 2 < 1) return;
      stroke.push(a, b);
    }
    function drawNext() {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          redraw();
        });
    }
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // Taps are handled on pointerup. Suppress the extra click that some browsers
    // would send to a new control after the keypad changes the layout.
    canvas.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
    canvas.addEventListener('pointerdown', (e) => {
      const isPen = e.pointerType === 'pen';
      if (e.button !== 0 || (!isPen && !e.isPrimary) || (active && (!isPen || active.pen))) return;
      if (active) active.interrupt();
      e.preventDefault();
      if (document.activeElement?.matches('input,textarea')) document.activeElement.blur();
      active = api;
      api.pen = isPen;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
      start = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        moved: false,
        last: e.clientY,
        at: e.timeStamp,
        speed: 0,
      };
      // Finger input scrolls or opens the keyboard. Ignore additional palm
      // contacts while the pen is active. A mouse can also draw or click.
      beginHold();
      if (e.pointerType === 'touch') return;
      if (!holdTimer) options.begin?.();
      origin = canvas.getBoundingClientRect();
      stroke = [];
      sample(e);
      if (!holdTimer) drawNext();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id || start.used) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > moveSlop) start.moved = true;
      if (holdTimer) {
        if (!start.moved) return;
        cancelHold();
        if (stroke) options.begin?.();
      }
      if (!stroke) {
        if (start.moved) {
          const dy = start.last - e.clientY,
            dt = e.timeStamp - start.at;
          if (dt > 1)
            start.speed = dt > 100 ? 0 : Math.max(-3, Math.min(3, 0.4 * start.speed + (0.6 * dy) / dt));
          start.at = e.timeStamp;
          scroller.scrollTop += dy;
        }
        start.last = e.clientY;
        return;
      }
      const events = e.getCoalescedEvents?.() || [];
      for (const point of events) sample(point);
      sample(e);
      drawNext();
    });
    function end(e) {
      if (!start || e.pointerId !== start.id) return;
      if (start.used) {
        api.cancel(false);
        return;
      }
      if (e.type === 'pointercancel' || e.type === 'lostpointercapture') {
        api.interrupt();
        return;
      }
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > moveSlop) start.moved = true;
      if (holdTimer) {
        cancelHold();
        // A brief tap still opens the keyboard. Releasing partway through
        // a deliberate hold should leave the pad untouched.
        if (!start.moved && (api.pen || e.timeStamp - start.at > 260)) {
          api.interrupt();
          return;
        }
        if (stroke && start.moved) options.begin?.();
      }
      if (
        !stroke &&
        start.moved &&
        e.type === 'pointerup' &&
        e.timeStamp - start.at < 65 &&
        Math.abs(start.speed) > 0.25
      )
        coast(start.speed, scroller);
      if (stroke && e.type === 'pointerup') sample(e);
      const wasTap = !start.moved && !api.pen;
      const s = stroke;
      // A finger swipe and a committed stroke both avoid an extra full-canvas paint.
      api.cancel(false);
      if (wasTap && tap) {
        if (s) redraw();
        tap();
        return;
      }
      if (!s?.length) return;
      if (strokes.length >= (notes ? 3000 : 48)) {
        redraw();
        options.interrupted?.();
        options.limit?.();
        return;
      }
      strokes.push(simplify(s, notes ? 1.25 : 5));
      change();
    }
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
      canvas.addEventListener(name, end);
    return api;
  }
  window.Ink = { bind, reset, valid, read, busy: () => !!active };
})();
