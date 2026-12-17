// One tiny turn per engine through the real app: Claude (plan, haiku), Free (OmniRoute), Codex (ChatGPT plan), GLM (Z.ai plan),
// Gemini (Google AI Pro through agy).
// Sessions are marked HQ-TEST-MARKER, so HQ hides them from the lists. Usage: node test/engines.mjs [claude free codex glm gemini]
// Exit code 1 when a turn does not finish.
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('test-output');
fs.mkdirSync(out, { recursive: true });
const userData = (await import('./tmp.mjs')).userData(); // a fresh profile; day-old ones are cleared
const want = process.argv.slice(2).length ? process.argv.slice(2) : ['claude', 'free', 'codex', 'glm', 'gemini'];
const app = await electron.launch({ ...(process.env.HQ_APP ? { executablePath: process.env.HQ_APP, args: [] } : { args: ['.'] }), env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, HQ_TEST_MODEL: 'haiku', TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
await win.waitForTimeout(1500);
await win.evaluate(() => {
  window.__t = { text: {}, init: {}, end: {}, chips: {} };
  window.rose.on('conv:delta', ({ id, text }) => { window.__t.text[id] = (window.__t.text[id] ?? '') + text; });
  window.rose.on('conv:init', (i) => { window.__t.init[i.id] = i; });
  window.rose.on('conv:chip', ({ id, label }) => { (window.__t.chips[id] ??= []).push(label); });
  window.rose.on('conv:run-end', (e) => { window.__t.end[e.id] = e; });
});
const results = {};
for (const engine of want) {
  const started = Date.now();
  const res = await win.evaluate((engine) => window.rose.send({ biz: 'home', engine, title: `HQ-TEST-MARKER ${engine}`, text: 'HQ-TEST-MARKER. Reply only: ok' }), engine);
  let end = null;
  while (!end && Date.now() - started < 180000) {
    await win.waitForTimeout(500);
    end = await win.evaluate((id) => window.__t.end[id] ?? null, res.id);
  }
  const t = await win.evaluate((id) => ({ text: window.__t.text[id], init: window.__t.init[id], chips: window.__t.chips[id] }), res.id);
  results[engine] = { ok: res.ok, status: end?.status ?? 'timeout', note: end?.note ?? null, reply: (t.text ?? '').trim().slice(0, 80), apiKeySource: t.init?.apiKeySource, model: t.init?.model, cwd: t.init?.cwd, ms: Date.now() - started, chips: t.chips };
}
console.log(JSON.stringify(results, null, 1));
if (Object.values(results).some((r) => r.status !== 'finita')) process.exitCode = 1;
await app.close();
