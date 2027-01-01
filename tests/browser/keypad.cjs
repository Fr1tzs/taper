// Optional integration checks. With Playwright's WebKit and Chromium installed,
// run node tests/browser/keypad.cjs from the repository root.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { chromium, webkit } = require('playwright');

async function serve(t) {
  const types = {
    html: 'text/html',
    js: 'application/javascript',
    css: 'text/css',
    woff2: 'font/woff2',
    webmanifest: 'application/manifest+json',
    png: 'image/png',
    txt: 'text/plain',
  };
  const server = createServer(async (req, res) => {
    const file = req.url === '/' ? 'index.html' : req.url.slice(1);
    const type = types[file.split('.').pop()];
    if (!type || !/^[\w-]+\.\w+$/.test(file)) return res.writeHead(404).end();
    try {
      const data = await readFile(join(__dirname, '../..', file));
      res.writeHead(200, { 'Content-Type': type }).end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return 'http://127.0.0.1:' + server.address().port + '/';
}

for (const browserType of [chromium, webkit]) {
  test('Touch and pen entry across layouts in ' + browserType.name(), async (t) => {
    const url = await serve(t);
    const browser = await browserType.launch(
      browserType === chromium && process.env.CHROME_CHANNEL
        ? { channel: process.env.CHROME_CHANNEL }
        : {}
    );
    t.after(() => browser.close());
    const page = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(5000);
    const weights = page.locator('[data-field=w]');
    const values = () => weights.evaluateAll((fields) => fields.map((f) => f.value));
    const pad = page.locator('#keypad');
    const weight = page.locator('.pad:has([data-field=w]) canvas');
    const keys = async (...list) => {
      for (const key of list) await pad.locator('[data-key="' + key + '"]').tap();
    };
    await page.goto(url);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    assert.equal(await page.locator('nav button:visible').count(), 4);
    await weight.first().tap();
    assert.equal(await weights.first().getAttribute('inputmode'), 'none');
    await keys('2', '7', '.', '5', 'next');
    assert.deepEqual(await values(), ['27.5', '27.5']);
    assert.equal(await pad.locator('[data-key="."]').isVisible(), false);
    await keys('1', '2', 'next', '2', '5', 'next', '9', 'next');
    assert.equal(await page.locator('.logged').count(), 2);
    assert.equal(await pad.isVisible(), false);
    // A second click from the same tap used to hit the newly moved advice row.
    await weight.nth(1).tap();
    await keys('back', '0', 'hide');
    assert.deepEqual(await values(), ['27.5', '20']);

    await page.evaluate(() => {
      const state = Tracker.fresh();
      const rows = [
        { w: '20', r: '15', done: true },
        { w: '20', r: '15', done: true },
      ];
      const visit = { date: TrainingCalendar.stamp(), rows };
      state.trends[0] = [visit, visit];
      localStorage.setItem('taper.eight.v1', JSON.stringify(state));
    });
    await page.reload();
    await weight.first().tap();
    assert.equal(await pad.isVisible(), false);
    assert.deepEqual(await values(), ['25', '']);
    await page.setViewportSize({ width: 744, height: 1133 });
    await page.locator('html:not(.phone) .lift').waitFor();
    await weight.first().tap();
    await keys('clear', 'use');
    assert.deepEqual(await values(), ['25', '']);
    await page.setViewportSize({ width: 1133, height: 744 });
    await page.waitForFunction(() => document.querySelector('#keypad').getBoundingClientRect().left > 0);
    assert.equal(await page.locator('.typing input').getAttribute('data-field'), 'r');
    await keys('1', '2');

    // Draw two equal-height strokes immediately after keypad entry. The
    // second stroke must use the same scale and origin as the first.
    await weight.last().evaluate((canvas) => {
      const r = canvas.getBoundingClientRect();
      for (const x of [r.left + r.width * 0.42, r.left + r.width * 0.58]) {
        for (const [type, y] of [
          ['pointerdown', 0.2],
          ['pointermove', 0.6],
          ['pointerup', 0.8],
        ]) {
          canvas.dispatchEvent(
            new PointerEvent(type, {
              pointerType: 'pen',
              pointerId: 17,
              isPrimary: true,
              button: 0,
              clientX: x,
              clientY: r.top + y * r.height,
              cancelable: true,
              bubbles: true,
            })
          );
        }
      }
    });
    await pad.waitFor({ state: 'hidden' });
    await page.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem('taper.eight.v1')).logs['1-0'].entries[0][1].ink?.w.length === 2
    );
    const [a, b] = await page.evaluate(
      () => JSON.parse(localStorage.getItem('taper.eight.v1')).logs['1-0'].entries[0][1].ink.w
    );
    assert.ok(Math.abs(a[1] - b[1]) <= 2 && Math.abs(a.at(-1) - b.at(-1)) <= 2);
    assert.ok(a[0] < b[0]);
    assert.deepEqual(errors, []);
  });
}
