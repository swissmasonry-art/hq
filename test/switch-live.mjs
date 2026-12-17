// One real round trip through the app's engine path: a chat starts on Claude (plan, haiku), moves to GLM (Z.ai plan,
// the same session) or Gemini (Google AI Pro, its own thread and a digest each way) and back to Claude. Each side must
// recall what the other was told, and the history must show both switches. Three short turns; the chat is marked
// HQ-TEST-MARKER, so HQ hides it. Exit code 1 on a failed check. Usage: node test/switch-live.mjs [glm|gemini]
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('test-output');
fs.mkdirSync(out, { recursive: true });
const userData = (await import('./tmp.mjs')).userData(); // a fresh profile; day-old ones are cleared
const app = await electron.launch({ ...(process.env.HQ_APP ? { executablePath: process.env.HQ_APP, args: [] } : { args: ['.'] }), env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, HQ_TEST_MODEL: 'haiku', TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
await win.waitForTimeout(1500);
await win.evaluate(() => {
  window.__t = { text: {}, init: {}, end: {} };
  window.rose.on('conv:delta', ({ id, text }) => { window.__t.text[id] = (window.__t.text[id] ?? '') + text; });
  window.rose.on('conv:init', (i) => { window.__t.init[i.id] = i; });
  window.rose.on('conv:run-end', (e) => { window.__t.end[e.id] = e; });
});

const via = process.argv[2] === 'gemini' ? 'gemini' : 'glm';
const turns = [];
let id = null;
for (const [engine, text, expect] of [
  ['claude', 'HQ-TEST-MARKER. The code word is PLUM. Reply only: ok', /ok/i],
  [via, 'The second code word is PEAR. Reply only with the first code word I gave you.', /plum/i],
  ['claude', 'Reply only with both code words, in lowercase, separated by a space.', /plum[\s\S]*pear|pear[\s\S]*plum/],
]) {
  const started = Date.now();
  if (id) await win.evaluate((id) => { delete window.__t.end[id]; delete window.__t.text[id]; delete window.__t.init[id]; }, id);
  const res = await win.evaluate(([id, engine, text]) => window.rose.send({ id, biz: 'home', engine, text, title: 'HQ-TEST-MARKER switch' }), [id, engine, text]);
  id = res.id;
  let end = null;
  while (!end && Date.now() - started < 180000) {
    await win.waitForTimeout(500);
    end = await win.evaluate((id) => window.__t.end[id] ?? null, id);
  }
  const t = await win.evaluate((id) => ({ text: window.__t.text[id], init: window.__t.init[id] }), id);
  const reply = (t.text ?? '').trim().slice(0, 80);
  turns.push({ engine, status: end?.status ?? 'timeout', note: end?.note ?? null, reply, model: t.init?.model, apiKeySource: t.init?.apiKeySource, ms: Date.now() - started, ok: end?.status === 'finita' && expect.test(reply) });
}
const items = await win.evaluate((id) => window.rose.history(id, 'home'), id);
const dividers = items.filter((i) => i.t === 'divider').map((i) => `${i.from}>${i.engine}`);
const checks = {
  turns: turns.every((t) => t.ok),
  viaEngine: via === 'glm' ? /^glm-/.test(turns[1].model ?? '') : turns[1].apiKeySource === 'google',
  claudeModel: !/^glm-/.test(turns[2].model ?? '') && turns[2].apiKeySource !== 'google',
  dividers: JSON.stringify(dividers) === JSON.stringify([`claude>${via}`, `${via}>claude`]),
  noDigest: !items.some((i) => /<hq-/.test(String(i.text ?? ''))),
};
console.log(JSON.stringify({ id, turns, dividers, checks }, null, 1));
if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
await app.close();
