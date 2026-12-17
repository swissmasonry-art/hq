// Attachments end to end, with a real engine: on the window through the Mac's own panel, then on the phone through a
// local relay (wrangler dev, nothing deployed) to this Mac. Each sends a picture and a PDF with one question and must
// answer with what is in both. Claude runs on haiku.  node test/attach-live.mjs [claude free glm codex]
// Needs phone/node_modules (wrangler). Each run gets its own relay port and store, so engines can be tested side by side.
// Exit code 1 on a failed check. Screens in test-output/.
import assert from 'node:assert/strict';
import { _electron as electron, chromium, devices } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fixtures } from './attach-fixtures.mjs';
import { userData } from './tmp.mjs';

const out = path.resolve('test-output');
const store = path.join(out, `attach-live-store-${process.pid}`); // its own: engines can be tested side by side
fs.rmSync(store, { recursive: true, force: true });
const PORT = await new Promise((resolve, reject) => { const srv = net.createServer(); srv.on('error', reject); srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); }); });
const RELAY = `http://127.0.0.1:${PORT}`; // its own relay too: a run must not ride on, or take away, another's
const engines = process.argv.slice(2).length ? process.argv.slice(2) : ['claude'];
const { pic, pdf } = await fixtures(path.join(out, 'attach-probe'));
const ASK = 'HQ-TEST-MARKER attachments. Answer in one short line: what shapes and colours are in the picture, and what is the secret word in the PDF?';
const errors = [];
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`); if (!ok) errors.push(name); };
const judge = (reply) => { const r = reply.toLowerCase(); return { circle: /red/.test(r) && /circle/.test(r), triangle: /yellow|triangle/.test(r), blue: /blue/.test(r), word: /paprika/.test(r) }; };

const relay = spawn('node_modules/.bin/wrangler', ['dev', '--port', String(PORT), '--ip', '127.0.0.1'], { cwd: path.resolve('phone'), stdio: 'ignore', detached: true });
process.on('exit', (code) => {
  try { process.kill(-relay.pid, 'SIGTERM'); } catch { /* already gone */ }
  if (code === 0) fs.rmSync(store, { recursive: true, force: true }); // a passing run leaves nothing
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1)); // a stopped run takes its relay with it
for (let i = 0; i < 80; i++) { try { if ((await fetch(RELAY)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 500)); }

const app = await electron.launch({ ...(process.env.HQ_APP ? { executablePath: process.env.HQ_APP, args: [] } : { args: ['.'] }), env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData(), HQ_TEST_MODEL: 'haiku', HQ_ATTACH_DIR: store, HQ_PHONE_URL: RELAY, TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
win.on('pageerror', (e) => errors.push(`window: ${e}`));
win.on('console', (m) => { if (m.type() === 'error') errors.push(`window console: ${m.text()}`); });
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
await win.waitForTimeout(2500);
await win.evaluate(() => {
  window.__t = { text: {}, end: {} };
  window.rose.on('conv:delta', ({ id, text }) => { window.__t.text[id] = (window.__t.text[id] ?? '') + text; });
  window.rose.on('conv:run-end', (e) => { window.__t.end[e.id] = e; });
});
await win.evaluate(() => window.rose.phoneSet(true));
let view = null;
for (let i = 0; i < 40 && !view?.online; i++) { await win.waitForTimeout(500); view = (await win.evaluate(() => window.rose.autoView())).phone; }
check('the Mac is on the local relay', Boolean(view?.online));

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'] });
const phone = await ctx.newPage();
phone.on('pageerror', (e) => errors.push(`phone: ${e}`));
phone.on('console', (m) => { if (m.type() === 'error') errors.push(`phone console: ${m.text()}`); });
await phone.goto(view.link);
await phone.waitForSelector('#input', { state: 'visible', timeout: 30000 });
await phone.waitForTimeout(1500);

const replyOf = (id) => win.evaluate((id) => (window.__t.text[id] ?? '').trim(), id);

for (const engine of engines) {
  console.log(`\n== ${engine}`);
  /* the window: the Mac's own panel, a picture and a PDF */
  await win.click('#home');
  await win.waitForTimeout(600);
  await win.click(`.engine[data-engine="${engine}"]`);
  await win.waitForTimeout(400);
  const [chooser] = await Promise.all([win.waitForEvent('filechooser', { timeout: 8000 }), win.click('#openComposer .attach')]);
  await chooser.setFiles([pic, pdf]);
  await win.fill('#openComposer textarea', ASK);
  await win.waitForTimeout(300);
  await win.screenshot({ path: path.join(out, `attach-live-${engine}-window-tray.png`) });
  const started = await win.evaluate(() => document.querySelectorAll('#opening .tray > *').length);
  check('window: the picture and the PDF wait in the tray', started === 2, String(started));
  const runsBefore = await win.evaluate(() => Object.keys(window.__t.end).length);
  await win.click('#openComposer .send');
  await win.waitForTimeout(800);
  const shown = await win.evaluate(async (ask) => {
    for (let i = 0; i < 40 && !document.querySelector('#transcript .file-pic img'); i++) await new Promise((r) => setTimeout(r, 150)); // the Mac is busy starting the engine
    return { pics: document.querySelectorAll('#transcript .file-pic img').length, chips: [...document.querySelectorAll('#transcript .file-chip')].map((c) => c.textContent), words: document.querySelector('#transcript .msg-user')?.textContent, tray: document.querySelectorAll('#opening .tray > *, .chatin .tray > *').length, ask };
  }, ASK);
  check('window: the message went out with his words, the picture and the PDF chip', shown.pics === 1 && shown.chips.length === 1 && shown.words === shown.ask && shown.tray === 0, JSON.stringify(shown));
  // the real engine answers; its run ends as the last entry of the window's list
  let convId = null;
  let end = null;
  for (let i = 0; i < 480 && !end; i++) {
    const entry = await win.evaluate((n) => Object.entries(window.__t.end)[n] ?? null, runsBefore);
    if (entry) [convId, end] = entry;
    else await win.waitForTimeout(500);
  }
  const reply = convId ? await replyOf(convId) : '';
  const seen = judge(reply);
  check(`window ${engine}: the run finished`, end?.status === 'finita', JSON.stringify({ status: end?.status, note: end?.note }));
  check(`window ${engine}: it saw the picture and read the PDF`, seen.circle && seen.triangle && seen.blue && seen.word, reply.slice(0, 200));
  await win.screenshot({ path: path.join(out, `attach-live-${engine}-window-reply.png`) });

  /* the phone: the same two files, uploaded in parts through the relay */
  await phone.waitForTimeout(600); // the page opens on a new chat
  await phone.click(`#enginePick .eng-${engine}`);
  await phone.waitForTimeout(300);
  const look = await phone.evaluate(() => {
    const r = (sel) => document.querySelector(sel).getBoundingClientRect();
    const attach = r('#attach');
    const mic = r('#mic');
    return { attachLeftOfMic: attach.right <= mic.left, sameLine: Math.abs((attach.top + attach.bottom) / 2 - (mic.top + mic.bottom) / 2) < 1, sameSize: attach.width === mic.width && attach.height === mic.height };
  });
  check('phone: the paperclip sits left of the mic, the same size', look.attachLeftOfMic && look.sameLine && look.sameSize, JSON.stringify(look));
  await phone.screenshot({ path: path.join(out, `attach-live-${engine}-phone-home.png`) });
  await phone.click('#attach');
  await phone.waitForSelector('#attachMenu', { state: 'visible', timeout: 3000 });
  await phone.waitForTimeout(400);
  await phone.screenshot({ path: path.join(out, `attach-live-${engine}-phone-menu.png`) });
  await phone.click('.attach-opt[data-pick="files"]');
  await phone.setInputFiles('#pickFiles', [pic, pdf]);
  await phone.waitForSelector('#tray .tile', { timeout: 10000 });
  await phone.screenshot({ path: path.join(out, `attach-live-${engine}-phone-sending.png`) });
  await phone.waitForFunction(() => { const all = [...document.querySelectorAll('#tray > *')]; return all.length === 2 && all.every((n) => n.dataset.state === 'ready'); }, null, { timeout: 60000 });
  const tray = await phone.evaluate(() => [...document.querySelectorAll('#tray > *')].map((n) => ({ kind: n.className, state: n.dataset.state, title: n.title, img: Boolean(n.querySelector('img')) })));
  check('phone: both files reached the Mac and are ready', tray.length === 2 && tray[0].img && /probe(-\d+)?\.png/.test(tray[0].title) && /probe(-\d+)?\.pdf/.test(tray[1].title), JSON.stringify(tray));
  const saved = fs.readdirSync(store, { recursive: true }).map((file) => path.basename(file));
  check('phone: the Mac saved both under the attachments folder', saved.some((f) => /^probe(-\d+)?\.png$/.test(f)) && saved.some((f) => /^probe(-\d+)?\.pdf$/.test(f)), saved.join(', '));
  await phone.fill('#input', ASK);
  await phone.waitForTimeout(300);
  await phone.screenshot({ path: path.join(out, `attach-live-${engine}-phone-tray.png`) });
  const runsBeforePhone = await win.evaluate(() => Object.keys(window.__t.end).length);
  await phone.click('#send');
  await phone.waitForFunction(() => !document.querySelector('#send').classList.contains('stop') && [...document.querySelectorAll('#talk .me')].some((m) => m.querySelector('.pics img')), null, { timeout: 30000 }).catch(() => {});
  let phoneEnd = null;
  let phoneConv = null;
  for (let i = 0; i < 480 && !phoneEnd; i++) {
    const entry = await win.evaluate((n) => Object.entries(window.__t.end)[n] ?? null, runsBeforePhone);
    if (entry) [phoneConv, phoneEnd] = entry;
    else await win.waitForTimeout(500);
  }
  await phone.waitForTimeout(1500);
  const bubble = await phone.evaluate(() => { const me = [...document.querySelectorAll('#talk .me')].at(-1); return { text: me?.querySelector('.me-text')?.textContent, pics: [...(me?.querySelectorAll('.pics img') ?? [])].map((i) => [i.src.slice(0, 5), i.naturalWidth]), chips: [...(me?.querySelectorAll('.fchip') ?? [])].map((c) => c.textContent), tray: document.querySelectorAll('#tray > *').length }; });
  check('phone: his bubble shows the picture and the PDF chip, and the tray is empty', bubble.pics.length === 1 && bubble.pics[0][0] === 'blob:' && bubble.pics[0][1] > 0 && bubble.chips.length === 1 && bubble.tray === 0, JSON.stringify(bubble));
  await phone.screenshot({ path: path.join(out, `attach-live-${engine}-phone-reply.png`) });
  const phoneReply = phoneConv ? await replyOf(phoneConv) : '';
  const phoneSeen = judge(phoneReply);
  check(`phone ${engine}: the run finished`, phoneEnd?.status === 'finita', JSON.stringify({ status: phoneEnd?.status, note: phoneEnd?.note }));
  check(`phone ${engine}: it saw the picture and read the PDF`, phoneSeen.circle && phoneSeen.triangle && phoneSeen.blue && phoneSeen.word, phoneReply.slice(0, 200));
  // history: the page asks the Mac for a small copy of the picture
  await phone.reload();
  await phone.waitForSelector('#input', { state: 'visible', timeout: 30000 });
  await phone.waitForTimeout(2500);
  await phone.click('#menu');
  await phone.waitForTimeout(500);
  await phone.locator('#chats .row', { hasText: 'HQ-TEST-MARKER attachments' }).first().click();
  await phone.waitForFunction(() => [...document.querySelectorAll('#talk .me .pics img')].some((i) => i.naturalWidth > 0), null, { timeout: 30000 }).catch(() => {});
  const history = await phone.evaluate(() => ({ pics: [...document.querySelectorAll('#talk .me .pics img')].map((i) => [i.src.slice(0, 5), i.naturalWidth, i.alt]), chips: [...document.querySelectorAll('#talk .me .fchip')].map((c) => c.textContent), words: [...document.querySelectorAll('#talk .me .me-text')].map((n) => n.textContent.slice(0, 30)) }));
  check('phone: a reopened chat shows the picture and the PDF again', history.pics.length === 1 && history.pics[0][1] > 0 && history.chips.length === 1 && /HQ-TEST-MARKER attachments/.test(history.words[0] ?? ''), JSON.stringify(history));
  await phone.screenshot({ path: path.join(out, `attach-live-${engine}-phone-history.png`) });
}

console.log(errors.length ? `attach-live: ${errors.length} failed: ${JSON.stringify(errors)}` : 'attach-live: ok');
await browser.close();
await app.close();
process.exit(errors.length ? 1 : 0); // the relay's handle would keep this process alive
