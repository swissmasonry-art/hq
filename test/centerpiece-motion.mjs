// A sprite keeps its 24 px bitmap while the visible stage glides at the display's refresh rate.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, devices, webkit } from 'playwright';

const fixture = '<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/centerpiece.css"><div class="centerpiece"><canvas id="clawdCenter" width="24" height="24"></canvas></div>';

for (const [label, driver, source, viewport] of [
  ['Desktop Chromium', chromium, 'src/renderer', { viewport: { width: 1440, height: 900 } }],
  ['iPhone WebKit', webkit, 'phone/public', devices['iPhone 15 Pro']],
]) {
  const browser = await driver.launch();
  try {
    const page = await browser.newPage({ ...viewport, reducedMotion: 'no-preference' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('https://hq.test/**', async (route) => {
      const file = new URL(route.request().url()).pathname.slice(1);
      if (!file) return route.fulfill({ contentType: 'text/html', body: fixture });
      const type = file.endsWith('.css') ? 'text/css' : 'text/javascript';
      await route.fulfill({ contentType: type, body: await readFile(`${source}/${file}`) });
    });
    await page.goto('https://hq.test/');
    const motion = await page.evaluate(async () => {
      const { createCenterpiece } = await import('/centerpiece.js');
      const canvas = document.querySelector('canvas');
      const stage = canvas.parentElement;
      const home = { x: 190, y: 280, r: 175 };
      const corner = { x: 340, y: 30, r: 30 };
      const mascot = createCenterpiece(canvas, () => 0);
      window.testMascot = mascot;
      mascot.setPlaces(home, corner);
      mascot.setEngine('glm');
      const width = () => stage.getBoundingClientRect().width;
      const start = width();
      mascot.setPlaces(home, corner, true);
      const landed = [];
      await new Promise((resolve) => requestAnimationFrame(function sample(now) {
        landed.push({ now, width: width() });
        if (now - landed[0].now < 640) requestAnimationFrame(sample);
        else resolve();
      }));
      const glide = getComputedStyle(stage).transitionProperty;
      mascot.setPlaces(home, { ...corner, x: 345 });
      return {
        start, end: landed.at(-1).width, frames: landed.length,
        scales: new Set(landed.map((frame) => frame.width)).size,
        glide, layoutSettled: stage.getBoundingClientRect().right === 369,
        bitmap: [canvas.width, canvas.height],
        drift: getComputedStyle(canvas).animationName,
      };
    });
    assert.equal(motion.start, 312, label);
    assert.equal(motion.end, 48, label);
    assert.equal(motion.glide, 'transform', label);
    assert.ok(motion.scales > 16 && motion.scales / motion.frames > 0.65, JSON.stringify(motion));
    assert.ok(motion.layoutSettled, label);
    assert.deepEqual(motion.bitmap, [24, 24], label);
    assert.equal(motion.drift, 'mascot-drift', label);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      const stage = canvas.parentElement;
      window.testMascot.setSide(false);
      return [stage.getBoundingClientRect().width, getComputedStyle(canvas).animationName];
    });
    assert.deepEqual(reduced, [312, 'none'], label);
    assert.deepEqual(errors, [], label);
    console.log(label, motion);
  } finally {
    await browser.close();
  }
}
