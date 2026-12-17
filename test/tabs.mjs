// Two chats at once on the free net ($0): each gets a tab, both run in parallel, both finish.
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('test-output');
const userData = (await import('./tmp.mjs')).userData(); // a fresh profile; day-old ones are cleared
const app = await electron.launch({ ...(process.env.HQ_APP ? { executablePath: process.env.HQ_APP, args: [] } : { args: ['.'] }), env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
await win.waitForTimeout(1500);
const ask = async (text) => {
  await win.click('#newConv');
  await win.click('.chatin .engine[data-engine="free"]');
  await win.fill('#chatComposer textarea', text);
  await win.press('#chatComposer textarea', 'Enter');
  await win.waitForTimeout(700);
};
await ask('HQ-TEST-MARKER one. Reply only: one');
await ask('HQ-TEST-MARKER two. Reply only: two');
const during = await win.$$eval('.tab', (t) => t.map((x) => x.dataset.state));
await win.screenshot({ path: path.join(out, 'tabs-running.png') });
for (let i = 0; i < 120; i++) {
  const st = await win.$$eval('.tab', (t) => t.map((x) => x.dataset.state));
  if (st.length === 2 && st.every((s) => s === 'stopped')) break;
  await win.waitForTimeout(500);
}
await win.click('.tab:first-child .tab-open');
await win.waitForTimeout(800);
const first = await win.textContent('#transcript');
await win.screenshot({ path: path.join(out, 'tabs-done.png') });
console.log(JSON.stringify({ tabs: await win.$$eval('.tab .tab-title', (t) => t.map((x) => x.textContent)), during, firstHasReply: /HQ\s*\d\d:\d\d\s*one/.test(first) }, null, 1));
await app.close();
