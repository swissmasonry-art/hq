// Leaving the phone app and coming back (the bug from the iPhone, 2026-11-30): iOS kills the page's socket in the
// background without a close event, so it still reads open and swallows what is sent. The page against a LOCAL relay
// (wrangler dev on 127.0.0.1:8792, nothing deployed) and a pretend Mac in this process that follows the phone contract
// (one id per file, a finished id answered again with done). WebKit at 390x844. Each case makes the socket half-open
// (frames sent into it vanish, nothing it receives reaches the page, no close event), then:
//  1. back in front (visibilitychange): a new socket within seconds, the pending send fails at once with the words back
//     in the box, the Mac's newer answer for the open chat shows once (no doubled history), the offline line clears;
//  2. back from the cache (pageshow persisted): the same, and a run that ended while away no longer reads "Working";
//  3. an upload whose answer was lost: tried again by itself after the redial, the Mac's saved copy is used (no second);
//  4. the network gone and back ('offline', 'online'): the line at once, a new socket when it is back;
//  5. nothing at all happens: the heartbeat finds the dead socket by itself;
//  6. how a run ended (with its Continue button) stays through a reload of the chat;
//  7. a refresh and an open of the same chat at once show its history once;
//  8. an answer meant for another open page (the relay sends the Mac's answers to every page) is not taken;
//  9. a ping stuck behind a big part on a slow uplink does not drop a live socket; a send buffer that never moves does.
// Needs phone/node_modules (wrangler). Exit code 1 on a failed check. Screens in test-output/resume-*.png.
import assert from 'node:assert/strict';
import { devices, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { keyOf, open, seal, tokenOf } from '../src/main/seal.js';
import { handlers as macHandlers } from '../src/main/phone.js';

const out = path.resolve('test-output');
fs.mkdirSync(out, { recursive: true });
const videoStore = fs.mkdtempSync(path.join(out, 'resume-video-'));
process.env.HQ_ATTACH_DIR = videoStore;
process.on('exit', () => fs.rmSync(videoStore, { recursive: true, force: true }));
const RELAY = 'http://127.0.0.1:8792';
const SECRET = 'resumeresumeresumeresumeresumeresumeresu123';
const PIN = 'abcdefgh';
const CONV = '66666666-6666-4666-8666-666666666666';
const FAST_MS = 6000; // on a quiet Mac; every budget below is times SLOW
let SLOW = 1;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];

const relay = spawn('node_modules/.bin/wrangler', ['dev', '--port', '8792', '--ip', '127.0.0.1'], { cwd: path.resolve('phone'), stdio: 'ignore', detached: true });
const stopRelay = () => { try { process.kill(-relay.pid, 'SIGTERM'); } catch { /* already gone */ } };
process.on('exit', stopRelay);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));
for (let i = 0; i < 120; i++) { try { if ((await fetch(RELAY)).ok) break; } catch { /* not up yet */ } await wait(500); }

// The pretend Mac: the calls the real one answers (src/main/phone.js), none of the work.
const started = Date.now();
const mac = { history: [{ t: 'user', text: 'HQ-TEST-MARKER first' }, { t: 'rose', text: 'Old answer.' }], live: [], sends: [], parts: {}, ids: [], finished: new Map(), saved: [], onSaved: null, phones: [], loads: 0, historyMs: 0, forge: false };
const handlers = {
  snapshot: () => ({ businesses: [{ id: 'home', name: 'Home' }], business: 'home', engine: 'claude', usage: {}, attention: { conversations: [] }, cards: [], live: mac.live, health: [], caps: ['doctor', 'glm', 'items', 'files', 'video-files'] }),
  attention: () => ({ conversations: [], usage: {} }),
  list: () => ({ items: [{ id: CONV, biz: 'home', title: 'HQ-TEST-MARKER resume', at: started, state: mac.live.length ? 'running' : 'stopped', engine: 'claude' }] }),
  history: async () => { mac.loads += 1; if (mac.historyMs) await wait(mac.historyMs); return mac.history; },
  seen: () => true,
  send: (p) => { mac.sends.push(p); return { ok: true, id: CONV, files: (p.files ?? []).map((f) => f.path) }; },
  thumb: () => ({ ok: false }),
  file: async (payload) => {
    const { id, i, n, name, type, part, size, cancel } = payload;
    if (size !== undefined || cancel) {
      const r = await macHandlers.file(payload);
      await mac.onVideo?.(i, r);
      return r;
    }
    if (mac.finished.has(id)) return { ...mac.finished.get(id), done: true };
    if (i === 0) { mac.parts[id] = []; mac.ids.push([name, id]); } else if (mac.parts[id]?.length !== i) return { ok: false, reason: 'file' };
    mac.parts[id].push(part);
    if (i < n - 1) return { ok: true, more: true };
    const saved = { ok: true, path: `/Users/sam/HQ/_inbox/attachments/2026-11-30/${name}`, name, type, size: Buffer.from(mac.parts[id].join(''), 'base64').length };
    mac.saved.push(name);
    mac.finished.set(id, saved);
    await mac.onSaved?.(name);
    return saved;
  },
};
const key = await keyOf(SECRET, PIN);
const seen = new Map();
const ws = new WebSocket(`${RELAY.replace(/^http/, 'ws')}/ws?role=mac&t=${await tokenOf(SECRET)}`);
const post = async (data) => ws.send(await seal(key, data, 'mac'));
ws.onmessage = async ({ data }) => {
  if (data[0] === '{') { const { phones } = JSON.parse(data); if (phones != null) mac.phones.push(phones); return; }
  let msg;
  try { msg = await open(key, data, 'phone', seen, started); } catch { return; }
  const fn = handlers[msg.m];
  if (mac.forge && msg.m === 'history') { // another open page whose call counter stands at the same number gets its answer first
    mac.forge = false;
    await post({ id: String(msg.id).includes('.') ? msg.id.replace(/^[^.]+/, 'another-page') : msg.id, r: [{ t: 'rose', text: 'Not yours.' }] });
    await wait(300);
  }
  if (fn) post({ id: msg.id, r: await fn(...(msg.a ?? [])) });
};
await new Promise((r, no) => { ws.onopen = r; ws.onerror = () => no(new Error('the local relay did not answer')); });
const pinger = setInterval(() => ws.send('{"ping":1}'), 2000);

const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } });
// Every socket the page dials is kept in sight; __kill() makes the newest one half-open, as iOS leaves it.
await ctx.addInitScript(() => {
  const W = window.WebSocket;
  window.__sockets = [];
  window.WebSocket = class extends W {
    constructor(...a) {
      super(...a);
      window.__sockets.push(this);
      for (const type of ['open', 'message', 'close', 'error']) this.addEventListener(type, (e) => { if (this.__dead) e.stopImmediatePropagation(); });
      this.addEventListener('message', (e) => { // __slow: held back, then delivered in order
        const late = this.__holdUntil - Date.now();
        if (!(late > 0)) return;
        e.stopImmediatePropagation();
        setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data: e.data })), late);
      });
    }
  };
  const { send, close } = W.prototype;
  W.prototype.send = function (d) { if (!this.__dead) send.call(this, d); }; // into the void, no error
  W.prototype.close = function (...a) { if (!this.__dead) close.apply(this, a); }; // and no close event, ever
  window.__kill = () => { window.__sockets.at(-1).__dead = true; };
  // A big part going up a slow uplink: what comes back waits behind it for ms. WebKit keeps bufferedAmount at the
  // whole frame until it has gone, then drops it to 0 in one step (WebSocketChannel), so the buffer tells nothing.
  window.__slow = (ms) => {
    const s = window.__sockets.at(-1);
    const until = Date.now() + ms;
    s.__holdUntil = until;
    Object.defineProperty(s, 'bufferedAmount', { configurable: true, get: () => (Date.now() < until ? 800000 : 0) });
  };
  window.__away = () => {
    for (const hidden of [true, false]) {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  };
});
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(String(e)));
// Each case starts from a live link, so one slow case does not fail every case after it.
const healthy = () => page.waitForFunction(() => { const s = window.__sockets.at(-1); return s?.readyState === 1 && !s.__dead && document.getElementById('offline').hidden; }, null, { timeout: 30000, polling: 200 }).catch(() => {});
const step = async (name, fn) => { await healthy(); try { await fn(); console.log(`ok   ${name}`); } catch (e) { errors.push(`${name}: ${String(e.message).split('\n')[0]}`); console.log(`FAIL ${name}: ${e.message}`); } };
const sockets = () => page.evaluate(() => window.__sockets.length);
const chat = () => page.evaluate(() => ({
  she: [...document.querySelectorAll('#talk .she')].map((n) => n.textContent.trim()),
  me: [...document.querySelectorAll('#talk .me')].map((n) => n.textContent.trim()),
  notes: [...document.querySelectorAll('#talk .note')].map((n) => n.textContent.trim()),
  offline: document.getElementById('offline').hidden ? '' : document.getElementById('offline').textContent,
  state: document.getElementById('state').textContent,
  stop: document.getElementById('send').classList.contains('stop'),
}));
// Within FAST_MS of the return: a new socket, the line gone, and whatever else the case waits for (a page function).
async function backWithin(name, before, ready = () => true) {
  const t0 = Date.now();
  for (;;) {
    const s = await page.evaluate(() => ({ n: window.__sockets.length, off: document.getElementById('offline').hidden }));
    if (s.n > before && s.off && await page.evaluate(ready)) break;
    if (Date.now() - t0 > FAST_MS * SLOW) throw new Error(`not back within ${Math.round(FAST_MS * SLOW)} ms: ${JSON.stringify({ ...s, ...(await chat()) })}`);
    await wait(50);
  }
  const ms = Date.now() - t0;
  await page.screenshot({ path: path.join(out, `resume-${name}.png`) });
  return ms;
}

const opened = Date.now();
await page.goto(`${RELAY}/#k=${SECRET}&p=${PIN}`);
await page.waitForSelector('#bizPick button', { timeout: 60000 });
await page.waitForTimeout(800);
await page.click('#menu');
await page.click('#chats .row');
await page.waitForFunction(() => /Old answer/.test(document.getElementById('talk').textContent), null, { timeout: 60000 });
// The page opens in about 2 s on a quiet Mac. A loaded one (load 300+ is common here) is slower at everything, the
// local relay too: the budgets stretch with what this open took, so a case fails on the page, not on the Mac's load.
const openMs = Date.now() - opened - 800;
SLOW = Math.min(5, Math.max(1, openMs / 2000));
console.log(`     opened in ${openMs} ms, load ${os.loadavg().map((n) => n.toFixed(0)).join(' ')}: budgets x${SLOW.toFixed(1)}`);

await step('back in front: a new socket, the pending send fails at once, the newer answer shows once', async () => {
  const before = await sockets();
  await page.evaluate(() => window.__kill());
  mac.history = [...mac.history, { t: 'user', text: 'HQ-TEST-MARKER from the Mac' }, { t: 'rose', text: 'Newer answer.' }];
  await page.fill('#input', 'HQ-TEST-MARKER lost');
  await page.click('#send'); // into the dead socket: it waits for an answer that cannot come
  await page.evaluate(() => window.__away());
  const ms = await backWithin('visible', before, () => /Newer answer/.test(document.getElementById('talk').textContent) && /connection dropped/.test(document.getElementById('talk').textContent));
  const c = await chat();
  assert.deepEqual(c.she, ['Old answer.', 'Newer answer.'], 'every answer once');
  assert.deepEqual(c.me, ['HQ-TEST-MARKER first', 'HQ-TEST-MARKER from the Mac']);
  assert.equal(c.notes.filter((n) => /connection dropped/.test(n)).length, 1);
  assert.equal(await page.inputValue('#input'), 'HQ-TEST-MARKER lost', 'his words are back in the box');
  assert.equal(mac.sends.length, 0, 'the send never reached the Mac');
  console.log(`     back in ${ms} ms`);
  await page.fill('#input', '');
});

await step('back from the cache (pageshow persisted): a run that ended while away is not "Working" any more', async () => {
  mac.live = [{ id: CONV, state: 'running', engine: 'claude' }];
  await post({ e: 'conv:state', p: { id: CONV, biz: 'home', engine: 'claude', title: 'HQ-TEST-MARKER resume', state: 'running', at: Date.now(), anyRunning: true } });
  await page.waitForFunction(() => document.getElementById('state').textContent === 'Working…', null, { timeout: 5000 * SLOW });
  const before = await sockets();
  await page.evaluate(() => window.__kill());
  mac.live = [];
  mac.history = [...mac.history, { t: 'user', text: 'HQ-TEST-MARKER third' }, { t: 'rose', text: 'Third answer.' }];
  await page.evaluate(() => { const e = new Event('pageshow'); Object.defineProperty(e, 'persisted', { value: true }); window.dispatchEvent(e); });
  const ms = await backWithin('pageshow', before, () => /Third answer/.test(document.getElementById('talk').textContent) && document.getElementById('state').textContent !== 'Working…');
  const c = await chat();
  assert.deepEqual(c.she, ['Old answer.', 'Newer answer.', 'Third answer.']);
  assert.equal(c.me.length, 3);
  assert.equal(c.stop, false, 'Send reads Send, not Stop');
  console.log(`     back in ${ms} ms`);
});

await step('an upload whose answer was lost goes again by itself and takes the copy the Mac already saved', async () => {
  mac.onSaved = async (name) => { if (name === 'lost.pdf') { mac.onSaved = null; await page.evaluate(() => window.__kill()); } };
  await page.setInputFiles('#pickFiles', { name: 'lost.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 lost answer') });
  for (let i = 0; i < 100 * SLOW && !mac.saved.includes('lost.pdf'); i++) await wait(50);
  await wait(300);
  assert.equal(await page.getAttribute('#tray > *', 'data-state'), 'sending', 'the answer did not come back');
  const before = await sockets();
  await page.evaluate(() => window.__away());
  await backWithin('upload', before, () => document.querySelector('#tray > *')?.dataset.state === 'ready');
  assert.deepEqual(mac.saved.filter((n) => n === 'lost.pdf'), ['lost.pdf'], 'saved once');
  const ids = mac.ids.filter(([n]) => n === 'lost.pdf');
  assert.equal(ids.length, 1, 'the retry was answered from the saved copy, not taken in again');
  await page.click('#tray .tray-x');
});

await step('a 100 MiB video from Photos shows progress and resumes at the last saved part', async () => {
  const clip = path.join(videoStore, 'iphone.mov');
  fs.writeFileSync(clip, 'video test fixture');
  fs.truncateSync(clip, 100 * 1024 * 1024);
  const received = [];
  let saved;
  mac.onVideo = async (i, result) => {
    received.push(i);
    if (received.length === 8) {
      const progress = await page.locator('.tray-progress').textContent();
      assert.match(progress, /^[1-9]\d*%$/);
      await page.evaluate(() => {
        window.__kill();
        window.dispatchEvent(new Event('offline'));
        window.dispatchEvent(new Event('online'));
      });
    }
    if (result.done) saved = result;
  };
  assert.match(await page.getAttribute('#pickPhotos', 'accept'), /video\/\*/);
  const t0 = Date.now();
  try {
    await page.setInputFiles('#pickPhotos', clip);
    // 100 parts sealed in WebKit: about a minute here, several on a loaded Mac (load 300+, 2026-12-16)
    await page.waitForFunction(() => document.querySelector('#tray > *')?.dataset.state === 'ready', null, { timeout: 360000, polling: 500 });
    console.log(`     sent in ${Date.now() - t0} ms`);
    assert.deepEqual(received.slice(7, 10), [7, 0, 8], 'one retry finds the first missing part');
    assert.equal(fs.statSync(saved.path).size, fs.statSync(clip).size);
    assert.match(saved.path, /\/\d{4}-\d{2}-\d{2}\/iphone\.mov$/);
  } finally {
    mac.onVideo = null;
    // Taken back whatever happened: an upload still going would hold the socket checks of every case after it.
    if (await page.locator('#tray .tray-x').count()) await page.click('#tray .tray-x');
  }
});

await step('the network gone: the line at once; back: a new socket', async () => {
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.waitForFunction(() => /No connection/.test(document.getElementById('offline').textContent) && !document.getElementById('offline').hidden, null, { timeout: 1000 * SLOW });
  const before = await sockets();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await backWithin('online', before);
});

await step('with nothing happening, the heartbeat finds a dead socket by itself', async () => {
  const before = await sockets();
  await page.evaluate(() => window.__kill());
  mac.history = [...mac.history, { t: 'user', text: 'HQ-TEST-MARKER fifth' }, { t: 'rose', text: 'Fifth answer.' }];
  const t0 = Date.now();
  await page.waitForFunction((before) => window.__sockets.length > before && document.getElementById('offline').hidden && /Fifth answer/.test(document.getElementById('talk').textContent), before, { timeout: 35000 * SLOW, polling: 200 });
  const c = await chat();
  assert.deepEqual(c.she, ['Old answer.', 'Newer answer.', 'Third answer.', 'Fifth answer.']);
  console.log(`     found in ${Date.now() - t0} ms`);
});

await step('how a run ended, with its Continue button, stays when the chat loads again', async () => {
  await post({ e: 'conv:run-end', p: { id: CONV, status: 'limit', note: 'HQ-TEST-MARKER Claude reached its limit.', switchTo: 'codex', anyRunning: false } });
  await page.waitForFunction(() => /reached its limit/.test(document.getElementById('talk').textContent), null, { timeout: 5000 * SLOW });
  const loads = mac.loads;
  await page.evaluate(() => window.__away()); // back in front: the chat is loaded again from the Mac, which keeps no notes
  for (let i = 0; i < 100 * SLOW && mac.loads === loads; i++) await wait(50);
  await wait(600);
  assert.ok(mac.loads > loads, 'the chat was loaded again');
  const c = await chat();
  assert.equal(c.notes.filter((n) => /reached its limit/.test(n)).length, 1);
  assert.equal(await page.evaluate(() => document.querySelector('#talk .note button')?.textContent), 'Continue on Codex');
  assert.deepEqual(c.she, ['Old answer.', 'Newer answer.', 'Third answer.', 'Fifth answer.']);
});

await step('a refresh and an open of the same chat at once show its history once', async () => {
  mac.historyMs = 1500;
  const loads = mac.loads;
  await page.evaluate(() => window.__away()); // a refresh: its load of the chat is slow
  for (let i = 0; i < 100 * SLOW && mac.loads === loads; i++) await wait(20);
  await page.click('#menu');
  await page.click('#chats .row'); // the same chat again while that load is out
  for (let i = 0; i < 100 * SLOW && mac.loads < loads + 2; i++) await wait(20);
  await wait(2500);
  mac.historyMs = 0;
  assert.equal(mac.loads, loads + 2, 'two loads overlapped');
  const c = await chat();
  assert.deepEqual(c.she, ['Old answer.', 'Newer answer.', 'Third answer.', 'Fifth answer.'], 'every answer once');
  assert.equal(c.me.length, 4);
});

await step('an answer meant for another open page is not taken', async () => {
  mac.forge = true;
  await page.click('#menu');
  await page.click('#chats .row');
  await page.waitForFunction(() => /Fifth answer/.test(document.getElementById('talk').textContent), null, { timeout: 10000 * SLOW });
  await wait(300);
  const c = await chat();
  assert.deepEqual(c.she, ['Old answer.', 'Newer answer.', 'Third answer.', 'Fifth answer.'], 'the other page\'s answer never shows here');
});

await step('a ping stuck behind a file part on a slow uplink does not drop a live socket, and the file goes once', async () => {
  const before = await sockets();
  const big = Buffer.alloc(1_000_000, 7); // two parts
  await page.evaluate(() => window.__slow(7000)); // every answer, the pong too, waits 7 s behind the part
  await page.setInputFiles('#pickFiles', { name: 'slow.bin', mimeType: 'application/octet-stream', buffer: big });
  await wait(300);
  await page.evaluate(() => window.__away()); // back in front mid-part: a ping
  await page.waitForFunction(() => document.querySelector('#tray > *')?.dataset.state === 'ready', null, { timeout: 20000 * SLOW, polling: 200 });
  assert.equal(await sockets(), before, 'the same socket');
  assert.equal(await page.evaluate(() => document.getElementById('offline').hidden), true);
  assert.equal(mac.ids.filter(([n]) => n === 'slow.bin').length, 1, 'never started again from part 0');
  await page.click('#tray .tray-x');
});

await step('with no part in flight, a pong that does not come is a dead socket, whatever the buffer reads', async () => {
  const before = await sockets();
  await page.evaluate(() => window.__slow(600000)); // reads 800000 the whole time, like a dead iOS socket holding the ping
  await page.evaluate(() => window.__away());
  await page.waitForFunction((before) => window.__sockets.length > before && document.getElementById('offline').hidden, before, { timeout: 10000 * SLOW, polling: 200 });
});

await step('the redials never count as a second phone on the Mac', async () => {
  assert.ok(mac.phones.length > 3 && Math.max(...mac.phones) === 1, `the relay counted ${JSON.stringify(mac.phones)}`);
});
console.log(errors.length ? `phone-resume: ${errors.length} failed` : 'phone-resume: ok');
await browser.close();
clearInterval(pinger);
ws.close();
process.exit(errors.length ? 1 : 0);
