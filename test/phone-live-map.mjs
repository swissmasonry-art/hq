// Phone Live in mobile WebKit, with a local relay and a fake Mac. No engine runs.
import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { devices, webkit } from 'playwright';

const out = path.resolve('test-output/phone-live');
fs.mkdirSync(out, { recursive: true });
const port = '8796';
const url = `http://127.0.0.1:${port}`;
const pair = `${url}/#k=fakefakefakefakefakefakefakefakefakefake123&p=abcdefgh`;
const relay = spawn('node_modules/.bin/wrangler', ['dev', '--port', port, '--ip', '127.0.0.1'], { cwd: path.resolve('phone'), stdio: 'ignore', detached: true });
const stopRelay = () => { try { process.kill(-relay.pid, 'SIGTERM'); } catch { /* relay already exited */ } };
process.on('exit', stopRelay);

async function until(check, message, timeout = 15000) {
  const deadline = Date.now() + timeout;
  do {
    if (await check()) return;
    await delay(100);
  } while (Date.now() < deadline);
  assert.fail(message);
}
let mac, browser, phone;
let activityCalls = 0;
let ready = false;
function startMac(...args) {
  ready = false;
  mac = fork('test/fake-mac.mjs', [url, ...args], { silent: true });
  mac.stderr.pipe(process.stderr);
  createInterface({ input: mac.stdout }).on('line', (line) => {
    if (line.startsWith('fake mac online:')) ready = true;
    if (line === 'call activity') activityCalls++;
  });
  return until(() => ready, 'the pretend Mac joined the relay');
}
const errors = [];
const setHidden = (state) => phone.evaluate((hidden) => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}, state);

try {
  await until(() => fetch(url).then((r) => r.ok, () => false), 'the local relay started', 30000);
  await startMac();
  browser = await webkit.launch();
  for (const [width, height] of [[390, 844], [375, 667]]) {
    const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width, height } });
    phone = await context.newPage();
    phone.on('pageerror', (error) => errors.push(String(error)));
    if (width === 375) {
      await phone.addInitScript(() => {
        const set = window.setTimeout.bind(window);
        window.setTimeout = (fn, ms, ...args) => set(fn, ms === 60000 ? 2000 : ms, ...args);
      });
    }
    await phone.goto(pair);
    await phone.waitForSelector('#liveOpen.on');

    if (width === 375) {
      await phone.click('#menu');
      await phone.click('#liveDrawer');
    } else await phone.click('#liveOpen');
    await phone.waitForFunction(() => document.querySelectorAll('#liveMap path.map-flow').length > 0);
    assert.equal(await phone.textContent('.map-sub'), '2 at work · 2 helpers · 1 workflow');
    assert.equal(await phone.locator('.map-engines .map-engine').count(), 8);
    assert.equal(await phone.locator('.map-count').count(), 3);
    assert.equal(await phone.locator('.map-engine.eng-gemini .sleeping').count(), 1);
    assert.equal(await phone.locator('.map-wait').textContent(), 'Waiting for you');
    assert.equal(await phone.locator('.map-block .map-room').count(), 2);
    assert.equal(await phone.locator('.map-phase').count(), 2);

    const geometry = await phone.evaluate(() => {
      const panel = document.getElementById('liveMap');
      const svg = panel.querySelector('.map-links');
      const paths = [...svg.querySelectorAll('path')];
      const { width, height } = svg.viewBox.baseVal;
      const engine = panel.querySelector('.map-engine.eng-claude').getBoundingClientRect();
      const chat = panel.querySelector('.map-root.eng-claude').getBoundingClientRect();
      const origin = svg.getBoundingClientRect();
      const closeTo = (a, b) => Math.abs(a - b) < 0.5;
      const start = paths[0].getPointAtLength(0);
      const end = paths[0].getPointAtLength(paths[0].getTotalLength());
      return {
        svgSized: closeTo(origin.width, width) && closeTo(origin.height, height),
        fits: paths.every((p) => {
          const { x, y, width: w, height: h } = p.getBBox();
          return x >= -0.5 && y >= -0.5 && x + w <= width + 0.5 && y + h <= height + 0.5;
        }),
        wide: panel.scrollWidth > panel.clientWidth || document.documentElement.scrollWidth > innerWidth,
        vertical: closeTo(start.x, engine.left + engine.width / 2 - origin.left) && closeTo(start.y, engine.bottom - origin.top)
          && closeTo(end.x, chat.left + chat.width / 2 - origin.left) && closeTo(end.y, chat.top - origin.top),
      };
    });
    assert.deepEqual(geometry, { svgSized: true, fits: true, wide: false, vertical: true });
    await phone.screenshot({ path: path.join(out, `live-${width}x${height}.png`) });

    await phone.evaluate(() => {
      window.liveNodes = [...document.querySelectorAll('#liveMap [data-key], #liveMap .map-pix, #liveMap .map-links path')];
    });
    const first = activityCalls;
    await until(() => activityCalls > first, 'the open sheet polled again', 7000);
    await phone.waitForTimeout(300);
    assert.ok(await phone.evaluate(() => window.liveNodes.every((node) => node.isConnected)), 'same view keeps the cards, sprites and paths');

    if (width === 390) {
      await setHidden(true);
      const hidden = activityCalls;
      await phone.waitForTimeout(3400);
      assert.equal(activityCalls, hidden, 'backgrounded page does not poll');
      await setHidden(false);
      await until(() => activityCalls > hidden, 'visible page resumes polling', 7000);
      await phone.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(await phone.locator('.map-flow').first().evaluate((el) => getComputedStyle(el).animationName), 'none');
      await phone.emulateMedia({ reducedMotion: 'no-preference' });
      await phone.locator('#liveMap .map-root').filter({ hasText: 'Reel Halloween' }).click();
      await phone.waitForSelector('#talk :text("Scrivi lo script per il reel di Halloween")');
    } else {
      await phone.waitForFunction(() => getComputedStyle(document.querySelector('.map-flow')).animationPlayState === 'paused');
      await phone.click('.map-head h1');
      assert.equal(await phone.locator('.map-flow').first().evaluate((el) => getComputedStyle(el).animationPlayState), 'running');
      await phone.click('.map-head button');
    }
    assert.equal(await phone.isVisible('#liveMap'), false);
    const closed = activityCalls;
    await phone.waitForTimeout(3400);
    assert.equal(activityCalls, closed, 'closing the sheet stops polling');
    console.log(`PASS phone Live in WebKit at ${width}×${height}`);
    if (width === 390) await context.close();
  }

  mac.send('rest');
  await phone.waitForSelector('#liveOpen:not(.on)');
  await phone.click('#liveOpen');
  await phone.waitForSelector('.map-empty');
  assert.equal(await phone.locator('.map-engines .idle').count(), 8);
  await phone.screenshot({ path: path.join(out, 'live-resting.png') });
  await phone.evaluate(() => {
    const head = document.querySelector('.map-head');
    for (const [type, y] of [['touchstart', 30], ['touchend', 130]]) {
      const event = new Event(type, { bubbles: true });
      Object.assign(event, { touches: [{ clientX: 60, clientY: y }], changedTouches: [{ clientX: 60, clientY: y }] });
      head.dispatchEvent(event);
    }
  });
  assert.equal(await phone.isVisible('#liveMap'), false, 'a downward swipe closes the sheet');

  await phone.click('#liveOpen');
  mac.kill();
  await phone.waitForSelector('#offline', { state: 'visible' });
  await startMac('--legacy');
  await phone.waitForSelector('#liveOpen[hidden]', { state: 'attached' });
  assert.equal(await phone.isVisible('#liveMap'), false);
  await phone.click('#menu');
  assert.equal(await phone.isVisible('#liveDrawer'), false);
  assert.deepEqual(errors, []);
  console.log('PASS phone Live empty state, swipe, offline line and legacy Mac');
} catch (error) {
  await phone?.screenshot({ path: path.join(out, 'failed.png') }).catch(() => {});
  throw error;
} finally {
  await browser?.close().catch(() => {});
  mac?.kill();
  stopRelay();
}
