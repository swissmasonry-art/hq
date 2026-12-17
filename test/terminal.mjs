// Terminal tab: opens a shell tab from the + menu, runs a command, reads it back from xterm.
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('test-output');
const userData = (await import('./tmp.mjs')).userData(); // a fresh profile; day-old ones are cleared
const app = await electron.launch({ ...(process.env.HQ_APP ? { executablePath: process.env.HQ_APP, args: [] } : { args: ['.'] }), env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
await win.waitForTimeout(1500);
await win.click('.tab-new');
await win.click('#newMenu .new-item:last-child'); // Terminal · Shell
await win.waitForTimeout(2500);
await win.keyboard.type('echo HQ-TERM-$((40+2)); which claude cx claude-free\n');
await win.waitForTimeout(2500);
const text = await win.evaluate(() => document.querySelector('.term-pane .xterm-rows')?.innerText ?? '');
await win.screenshot({ path: path.join(out, 'terminal.png') });
console.log(JSON.stringify({ sawOutput: text.includes('HQ-TERM-42'), found: ['claude', 'cx', 'claude-free'].filter((c) => text.includes(`/${c}`)), tabs: await win.$$eval('.tab .tab-title', (t) => t.map((x) => x.textContent)), errors }, null, 1));
await app.close();
