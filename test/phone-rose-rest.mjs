// The phone's centerpiece rests after a minute with no touch and wakes on a tap. Count Clawd's paints
// on the pairing screen in iPhone-size WebKit (no relay needed). About 75 s.
import assert from 'node:assert/strict';
import { webkit, devices } from 'playwright';
import { spawn } from 'node:child_process';
const PORT = 8797;
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: 'phone/public', stdio: 'ignore' });
try {
  await new Promise((r) => setTimeout(r, 800));
  const browser = await webkit.launch();
  const page = await (await browser.newContext({ ...devices['iPhone 15 Pro'] })).newPage();
  await page.addInitScript(() => {
    window.clawdPaints = 0;
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.id === 'clawdCenter') window.clawdPaints++;
      return clear.apply(this, args);
    };
  });
  await page.goto(`http://127.0.0.1:${PORT}/index.html`);
  const rate = async () => { const a = await page.evaluate(() => window.clawdPaints); await page.waitForTimeout(3000); return (await page.evaluate(() => window.clawdPaints)) - a; };
  await page.waitForTimeout(3000);
  const awake = await rate();
  await page.waitForTimeout(60000);
  const resting = await rate();
  await page.mouse.click(200, 300);
  await page.waitForTimeout(500);
  const woken = await rate();
  console.log(JSON.stringify({ awake, resting, woken }));
  assert.ok(awake >= 3, 'Clawd animates at first');
  assert.equal(resting, 0, 'Clawd rests after a minute with no touch');
  assert.ok(woken >= 3, 'a tap wakes Clawd');
  await browser.close();
} finally { srv.kill(); }
