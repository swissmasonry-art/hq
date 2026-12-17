// The Mac's Doctor: the menu's Doctor… opens Automations on it and runs every check inside the app (a throwaway
// profile, no model call). Each check shows a level and a note; red and yellow ones carry a fix. Exit code 1 on failure.
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('test-output');
fs.mkdirSync(out, { recursive: true });
const userData = (await import('./tmp.mjs')).userData(); // a fresh profile; day-old ones are cleared
const app = await electron.launch({ ...(process.env.HQ_APP ? { executablePath: process.env.HQ_APP, args: [] } : { args: ['.'] }), env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, TMPDIR: process.env.TMPDIR } });
try {
  const win = await app.firstWindow();
  const errors = [];
  win.on('pageerror', (e) => errors.push(String(e)));
  await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  // the menu's message is lost if it lands before the window's script listens (a busy Mac took over 2.5 s, 2026-12-15)
  await win.waitForFunction(() => window.__rose, null, { timeout: 60000 });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('menu', 'doctor'));
  await win.waitForSelector('#doctorBox .auto-check', { timeout: 120000 });
  const rows = await win.$$eval('#doctorBox .auto-check[data-check]', (els) => els.map((el) => ({
    id: el.dataset.check, level: el.className.match(/lv-(\w+)/)?.[1], note: el.querySelector('small')?.textContent ?? '', fix: el.querySelector('.auto-fix')?.textContent ?? '',
  })));
  await win.locator('#doctorBox').screenshot({ path: path.join(out, 'doctor-mac.png') });
  for (const id of ['ptt-binary', 'ptt-check', 'ptt-takes', 'tts', 'claude', 'free', 'codex', 'phone', 'state', 'app', 'log']) assert.ok(rows.some((r) => r.id === id), `check ${id} shown`);
  for (const r of rows) {
    assert.ok(['green', 'yellow', 'red', 'skip'].includes(r.level), `${r.id} has a level`);
    assert.ok(r.note, `${r.id} has a note`);
    if (['yellow', 'red'].includes(r.level)) assert.ok(r.fix, `${r.id} (${r.level}) carries a fix`);
  }
  assert.match(rows.find((r) => r.id === 'ptt-check').note, /inside HQ/, 'permissions are judged inside HQ');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify(rows.map((r) => `${r.level} ${r.id}: ${r.note}`), null, 1));
} finally {
  await app.close();
}
