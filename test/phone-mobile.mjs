// The phone page on an iPhone-sized screen (390x844, WebKit, the Home Screen icon) against a LOCAL relay (wrangler dev,
// nothing deployed) and a pretend Mac that serves this Mac's real room lists (each now.md through attention.js) and no
// engine. The four stories for the owner's trip (2026-11-26):
//  1. status first: each room's open items and what waits on him, within 3 s on a slow phone line, readable at 390 px;
//  2. a waiting step: tap it, then one tap marks it done (the Mac gets the call) or starts a reply in that room;
//  3. a chat: long answers, tables, code and links stay inside the screen; the composer grows and stays reachable;
//  4. the Mac away: closed (relay says so) or asleep (silent socket): a plain line, no hang, a send fails at once.
// Every screen is also audited: nothing wider than the screen, tap targets of 44 px, text of 12 px or more.
// AUDIT=before only prints the audit (for a build without these screens). Screens: test-output/mobile-*.png.
// Nothing touches the real now.md files: the pretend Mac only records the calls.
import assert from 'node:assert/strict';
import { chromium, devices, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as attention from '../src/main/attention.js';
import { keyOf, open, seal, tokenOf } from '../src/main/seal.js';

const AUDIT_ONLY = process.env.AUDIT === 'before';
const TAG = process.env.TAG ?? (AUDIT_ONLY ? 'before' : 'after');
const out = path.resolve('test-output');
fs.mkdirSync(out, { recursive: true });
const PORT = 8790;
const RELAY = `http://127.0.0.1:${PORT}`;
const SECRET = 'mobilemobilemobilemobilemobilemobilemobi123';
const PIN = 'abcdefgh';
const C1 = '55555555-5555-4555-8555-555555555551';
const C2 = '55555555-5555-4555-8555-555555555552';
const C3 = '55555555-5555-4555-8555-555555555553';
const now = Date.now();

// The real rooms and their open items, as the Mac would send them.
const businesses = Object.values(attention.BUSINESSES).map(({ id, name }) => ({ id, name }));
let rooms = attention.roomStatus?.() ?? null;
const items = attention.readOpenItems();
const LONG = [
  'Here is where the **Example School bid** stands before the Monday deadline. Quotes are in for every package but steel, which runs over the band.',
  '',
  '| Package | Sub | Quote | Our carry | Margin | Status | Due |',
  '|---|---|---|---|---|---|---|',
  '| Masonry | Self-performed crew | $20,000.00 | $27,000.00 | target margin | Ready | 11-30 |',
  '| Steel | Acme Supply | $40,000.00 | $36,400.00 | 0.91x | Over band | 11-30 |',
  '| Tile | Acme Supply | $8.00/SF | $8.00/SF | 1.30x | Raise | 11-30 |',
  '',
  'Next steps:',
  '1. Raise tile to the target margin.',
  '2. Send the revised number to `buyer@example.com` before Friday noon.',
  '',
  '```',
  'python3 -m tools.construction.crew_mail status --since 2026-11-24T00:00 --job DEMO-100 --verbose --format table',
  '```',
  '',
  'Dashboard: https://example.com/dashboard?view=full&tab=bids&sort=due&filter=open-and-waiting',
].join('\n');
const histories = {
  [C1]: [{ t: 'user', text: 'HQ-TEST-MARKER Where does the Example School bid stand?' }, { t: 'chip', label: 'Read jobs/2026-11-19_sample-school/run.md' }, { t: 'rose', text: LONG }],
  [C2]: [{ t: 'user', text: 'HQ-TEST-MARKER Deploy check' }, { t: 'rose', text: 'Done: example.com answers 200 on every page.' }],
  [C3]: [{ t: 'user', text: 'HQ-TEST-MARKER codex' }, { t: 'rose', text: 'Working on the shipping table.' }],
};
const lists = {
  'construction': [{ id: C1, biz: 'construction', title: 'HQ-TEST-MARKER Example School bid', at: now - 6e5, state: 'stopped', engine: 'claude' }],
  nightlife: [{ id: C2, biz: 'nightlife', title: 'HQ-TEST-MARKER Deploy check', at: now - 3e6, state: 'stopped', engine: 'glm' }],
  'lab': [{ id: C3, biz: 'lab', title: 'HQ-TEST-MARKER Shipping table', at: now - 9e5, state: 'running', engine: 'codex' }],
};
let cards = [{ cardId: 'q1', convId: C1, biz: 'construction', kind: 'question', questions: [{ header: 'Tile', question: 'Raise the tile package to the target margin before the bid goes out?', options: [{ label: 'Raise it', description: 'Tile to $8.00/SF, the bid to $64,000.00' }, { label: 'Hold', description: 'Leave it for Monday' }] }] }];
const conversations = () => [
  ...(cards.length ? [{ id: C1, biz: 'construction', title: 'HQ-TEST-MARKER Example School bid', reason: 'Has a question for you' }] : []),
  { id: C2, biz: 'nightlife', title: 'HQ-TEST-MARKER Deploy check', reason: 'Finished: read it' },
];
const usage = { five: 0.42, week: 0.63, weekResetsAt: now + 7200e3 };
const glm = { five: { pct: 0.04, resetsAt: now + 3600e3 }, week: { pct: 0.11, resetsAt: now + 86400e3 }, at: now };
const engines = { codex: { at: now / 1000, seats: [
  { name: 'seat1', five: 0.2, week: 0.8, week_resets_at: now / 1000 + 86400 },
  { name: 'seat2', five: 0.1, week: 0.3, week_resets_at: now / 1000 + 2 * 86400 },
] } };
const att = () => ({ conversations: conversations(), items, ...(rooms ? { rooms } : {}), usage, glm, engines });
const calls = { sends: [], done: [], answers: [] };
const mac = { asleep: false };
const handlers = {
  snapshot: () => ({ businesses, business: 'home', engine: 'claude', usage, attention: att(), cards, live: [{ id: C3, state: 'running', engine: 'codex' }], health: [{ id: 'tts', name: 'Voice (Kokoro)', level: 'green', ok: true, note: 'Spoke a test word.' }], caps: ['doctor', 'glm', 'gemini', 'perplexity', 'items'] }),
  attention: att,
  list: (biz) => ({ items: lists[biz] ?? [] }),
  history: (id) => histories[id] ?? [],
  seen: () => true,
  answer: (p) => { calls.answers.push(p); cards = cards.filter((c) => c.cardId !== p.cardId); return true; },
  send: (p) => { calls.sends.push(p); return { ok: true, id: p.id ?? C2 }; },
  stop: () => true,
  itemDone: (p) => {
    calls.done.push(p);
    const hit = rooms?.find((r) => r.biz === p?.biz)?.items.find((i) => i.id === p?.id);
    if (!hit) return { ok: false, note: 'That item changed on the Mac.' };
    rooms = rooms.map((r) => (r.biz === p.biz ? { ...r, open: r.open - 1, mine: r.mine - (hit.mine ? 1 : 0), items: r.items.filter((i) => i !== hit) } : r));
    return { ok: true };
  },
};

const relay = spawn('node_modules/.bin/wrangler', ['dev', '--port', String(PORT), '--ip', '127.0.0.1', '--var', 'MAC_QUIET_MS:15000'], { cwd: path.resolve('phone'), stdio: 'ignore', detached: true });
const stopRelay = () => { try { process.kill(-relay.pid, 'SIGTERM'); } catch { /* already gone */ } };
process.on('exit', stopRelay);
for (let i = 0; i < 360; i++) { try { if ((await fetch(RELAY)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 500)); }

const key = await keyOf(SECRET, PIN);
const seen = new Map();
const started = Date.now();
let ws = null;
let pinger = 0;
const post = async (data) => ws?.readyState === WebSocket.OPEN && ws.send(await seal(key, data, 'mac'));
async function macOn() {
  ws = new WebSocket(`${RELAY.replace(/^http/, 'ws')}/ws?role=mac&t=${await tokenOf(SECRET)}`);
  ws.onmessage = async ({ data }) => {
    if (data[0] === '{' || mac.asleep) return;
    let msg;
    try { msg = await open(key, data, 'phone', seen, started); } catch { return; }
    const fn = handlers[msg.m];
    if (fn) post({ id: msg.id, r: await fn(...(msg.a ?? [])) });
  };
  await new Promise((r, no) => { ws.onopen = r; ws.onerror = () => no(new Error('the local relay did not answer')); });
  clearInterval(pinger);
  pinger = setInterval(() => { if (!mac.asleep && ws?.readyState === WebSocket.OPEN) ws.send('{"ping":1}'); }, 2000);
}
const macOff = async () => { clearInterval(pinger); ws.close(); ws = null; await new Promise((r) => setTimeout(r, 600)); };
await macOn();

/* ---------- the audit: overflow, tap targets, small text ---------- */

const auditPage = (page, screen) => page.evaluate((screen) => {
  const W = innerWidth;
  const H = innerHeight;
  const seenIn = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W;
  const visible = (el) => { const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05 && !el.closest('[hidden], [inert]'); };
  const name = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.classList.length ? `.${[...el.classList].join('.')}` : ''} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 28)}"`;
  // A scroller that fits the screen may hold wider content: that is what it is for.
  // A clipping or scrolling box that fits the screen may hold wider content: it is cut off (with an ellipsis) or scrolls.
  const scroller = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && p.scrollWidth > p.clientWidth) return p; } return null; };
  const wide = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || ['CANVAS', 'svg', 'path', 'rect', 'circle'].includes(el.tagName)) continue;
    const r = el.getBoundingClientRect();
    if (!seenIn(r) || (r.right <= W + 1 && r.left >= -1)) continue;
    const box = scroller(el);
    if (box) { const b = box.getBoundingClientRect(); if (b.right <= W + 1 && b.left >= -1) continue; }
    wide.push(`${name(el)} spans ${Math.round(r.left)}..${Math.round(r.right)}`);
  }
  const small = [];
  for (const el of document.querySelectorAll('button, a, input, textarea, summary, [role="button"], select')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (!seenIn(r)) continue;
    if (el.tagName === 'A' && el.closest('p, li, td')) continue; // a link inside a sentence (WCAG 2.5.8 inline exception)
    if (r.width < 43.5 || r.height < 43.5) small.push(`${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const tiny = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (!n.textContent.trim() || !el || !visible(el) || el.closest('.eng-badge, .logo')) continue;
    const r = el.getBoundingClientRect();
    if (!seenIn(r)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 12) tiny.add(`${name(el)} ${size}px`);
  }
  const page = document.scrollingElement;
  return { screen, pageWide: page.scrollWidth > W + 1, wide: wide.slice(0, 12), small, tiny: [...tiny].slice(0, 12) };
}, screen);

const findings = [];
async function shot(page, screen) {
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(out, `mobile-${TAG}-${screen}.png`) });
  const a = await auditPage(page, screen);
  findings.push(a);
  return a;
}
const clean = (a) => { assert.equal(a.pageWide, false, `${a.screen}: the page scrolls sideways`); assert.deepEqual(a.wide, [], `${a.screen}: wider than the screen`); assert.deepEqual(a.small, [], `${a.screen}: tap targets under 44 px`); assert.deepEqual(a.tiny, [], `${a.screen}: text under 12 px`); };

/* ---------- 1. first load on a slow line (Chromium can throttle; the screens below are WebKit) ---------- */

const timing = {};
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, defaultBrowserType: undefined });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('chromium pageerror', String(e)));
  if (process.env.DEBUG_TIMING) page.on('console', (m) => m.text().startsWith('T ') && console.log(m.text()));
  const ready = AUDIT_ONLY ? '#bizPick button' : '#rooms .room';
  // The page notes when the status is on screen and when the Mac's own copy replaced the phone's. A timer, not
  // Poll for the first status independently of the animation frame rate.
  await page.addInitScript((sel) => {
    const iv = setInterval(() => {
      if (!window.__shownAt && document.querySelector(sel)) window.__shownAt = performance.now();
      if (!window.__freshAt && document.querySelector(sel) && !document.querySelector('#rooms.stale')) window.__freshAt = performance.now();
      if (window.__shownAt && window.__freshAt) clearInterval(iv);
    }, 10);
  }, ready);
  // Lighthouse's mobile line: 150 ms round trip, 1.6 Mbit/s down, 750 kbit/s up (Chromium only: WebKit has no throttle).
  const cdp = engine === chromium ? await ctx.newCDPSession(page) : null;
  await cdp?.send('Network.enable');
  if (cdp && !process.env.NO_THROTTLE) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  for (const run of ['cold', 'warm']) {
    await page.goto(`${RELAY}/#k=${SECRET}&p=${PIN}`, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.__shownAt && window.__freshAt, null, { timeout: 120000, polling: 100 });
    if (!AUDIT_ONLY) {
      const plan = await page.locator('#plan').textContent();
      assert.match(plan, /Claude · 5 hours 42% · Week 63% · resets .*E[DS]T/);
      assert.match(plan, /Codex 1 .*Week 80% · resets .*E[DS]T/);
      assert.match(plan, /Codex 2 .*Week 30% · resets .*E[DS]T/);
    }
    // Milliseconds from the tap on the icon; the files the line carried, and their bytes.
    timing[`${engine === chromium ? 'slowLine' : 'webkit'} ${run}`] = await page.evaluate(() => { const r = performance.getEntriesByType('resource'); return { shownMs: Math.round(window.__shownAt), freshMs: Math.round(window.__freshAt), lastFileMs: Math.round(Math.max(0, ...r.map((x) => x.responseEnd))), kb: Math.round(r.reduce((n, x) => n + (x.transferSize || x.encodedBodySize || 0), 0) / 1024), files: r.length }; });
    await page.goto('about:blank');
  }
  await browser.close();
}
console.log('first load', JSON.stringify(timing));
if (process.env.TIMING_ONLY) { ws?.close(); clearInterval(pinger); stopRelay(); process.exit(0); }

/* ---------- the screens, in WebKit at 390x844 ---------- */

const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } });
await ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const loaded = [];
page.on('request', (r) => loaded.push(r.url()));
await page.goto(`${RELAY}/#k=${SECRET}&p=${PIN}`);
await page.waitForSelector('#bizPick button', { timeout: 120000 });
await page.waitForTimeout(800);
const home = await shot(page, 'home');
if (!AUDIT_ONLY) {
  const recordingFit = await page.evaluate(() => {
    const hearing = document.getElementById('hearing');
    hearing.hidden = false;
    hearing.textContent = 'Recording 0:15 · tap the microphone to send';
    const edge = innerHeight - 56;
    const controls = ['composer', 'mic', 'send', 'handsFree'].map(id => document.getElementById(id).getBoundingClientRect().bottom);
    hearing.hidden = true;
    hearing.textContent = '';
    return { edge, controls, standalone: document.documentElement.classList.contains('iphone-standalone') };
  });
  assert.ok(recordingFit.standalone && recordingFit.controls.every(bottom => bottom < recordingFit.edge), JSON.stringify(recordingFit));
}

if (AUDIT_ONLY) {
  // What the page offers today, screen by screen, with no assertions.
  await page.evaluate(() => { const h = document.querySelector('.hero'); h.scrollTop = h.scrollHeight; });
  await shot(page, 'home-end');
  await page.click('#menu');
  await shot(page, 'drawer');
  await page.click('#chats .row:has-text("Example School")');
  await page.waitForSelector('#talk .she table');
  await page.waitForTimeout(500);
  await shot(page, 'chat');
  const talkWide = await page.evaluate(() => { const t = document.getElementById('talk'); return { scroll: t.scrollWidth, client: t.clientWidth, table: document.querySelector('#talk table').getBoundingClientRect().right }; });
  findings.push({ screen: 'chat-table', talkWide });
  await page.fill('#input', 'HQ-TEST-MARKER '.repeat(40));
  await page.dispatchEvent('#input', 'input');
  await shot(page, 'composer-long');
  await page.fill('#input', '');
  await page.dispatchEvent('#input', 'input');
  await macOff();
  await page.waitForSelector('#offline:not([hidden])', { timeout: 10000 });
  await shot(page, 'offline');
  const pill = await page.evaluate(() => { const r = document.getElementById('offline').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), text: document.getElementById('offline').textContent }; });
  findings.push({ screen: 'offline-pill', pill });
  const t0 = Date.now();
  await page.fill('#input', 'HQ-TEST-MARKER while offline');
  await page.click('#send');
  await page.waitForSelector('#talk .note:has-text("Not started")', { timeout: 40000 }).catch(() => null);
  findings.push({ screen: 'offline-send', waitedMs: Date.now() - t0 });
  await shot(page, 'offline-send');
  await macOn();
  mac.asleep = true;
  await page.reload();
  await page.waitForTimeout(12000);
  await shot(page, 'asleep');
  findings.push({ screen: 'asleep', offlineShown: await page.isVisible('#offline'), text: await page.textContent('#offline') });
  findings.push({ loadedStill: loaded.some((u) => /rose-still\.png/.test(u)) });
  console.log(JSON.stringify(findings, null, 1));
  console.log('errors', JSON.stringify(errors));
  await browser.close();
  ws?.close();
  process.exit(0);
}

// Story 1: every room with open items shows, with what waits on him; readable, nothing sideways, nothing tiny.
// A Mac buried in other work times its own browser, not the phone: the numbers are printed either way.
const calm = os.loadavg()[0] < os.cpus().length * 2;
if (calm) {
  // Chromium opens a WebSocket to 127.0.0.1 some 6 s late (WebKit and Node do not), so on the slow line it judges the
  // files and the phone's own copy; the whole first load, Mac answer included, is judged in WebKit (iPhone's engine).
  assert.ok(timing['slowLine cold'].lastFileMs < 2000, `the slow line carries every file in ${timing['slowLine cold'].lastFileMs} ms`);
  assert.ok(timing['slowLine warm'].shownMs < 1500, `status in ${timing['slowLine warm'].shownMs} ms from the phone's last copy (warm, slow line)`);
  assert.ok(timing['webkit cold'].shownMs < 3000, `first status in ${timing['webkit cold'].shownMs} ms in WebKit (cold, the Mac's answer included)`);
} else console.log(`timing not judged: load ${os.loadavg()[0].toFixed(0)} on ${os.cpus().length} cores`);
assert.equal(loaded.some((u) => /-still\.png/.test(u)), false, 'pixel centerpieces do not fetch fallback images');
clean(home);
const shown = await page.$$eval('#rooms .room', (r) => r.map((x) => x.dataset.biz));
assert.deepEqual(shown, rooms.filter((r) => r.open).sort((a, b) => b.mine - a.mine).map((r) => r.biz), 'every room with open items, the ones waiting on him first');
const sm = rooms.find((r) => r.biz === 'construction');
assert.match(await page.textContent('#rooms .room[data-biz="construction"] .room-count'), new RegExp(`${sm.open} open`));
assert.ok(await page.isVisible('#rooms .room[data-biz="construction"] .item'), 'its steps are listed');
await page.evaluate(() => { const h = document.querySelector('.hero'); h.scrollTop = h.scrollHeight; });
const end = await shot(page, 'home-end');
clean(end);
assert.ok(await page.isVisible('#rooms .rooms-clear') || rooms.every((r) => r.open), 'rooms with nothing open are named on one line');

// Story 2: tap a step: the sheet; one tap on Done (after the short undo window the Mac gets it); Reply starts a chat.
const byMine = () => [...rooms].filter((r) => r.open).sort((a, b) => b.mine - a.mine);
const first = byMine().find((r) => r.items.length);
const target = first.items[0];
await page.evaluate(() => { document.querySelector('.hero').scrollTop = 0; });
await page.click(`#rooms .item[data-id="${target.id}"]`);
await page.waitForSelector('#sheet:not([hidden])');
const sheet = await shot(page, 'item-sheet');
clean(sheet);
assert.match(await page.textContent('#sheet .sheet-text'), new RegExp(target.show.slice(0, 30).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
await page.click('#sheet .sheet-done');
await page.waitForSelector('#toast:not([hidden])');
await shot(page, 'item-done-toast');
assert.equal(calls.done.length, 0, 'nothing reaches the Mac while Undo is offered');
await page.waitForFunction(() => document.getElementById('toast').hidden, null, { timeout: 15000 });
for (let i = 0; i < 50 && !calls.done.length; i++) await page.waitForTimeout(100);
assert.deepEqual(calls.done, [{ biz: first.biz, id: target.id }], 'the Mac gets the item to close');
await page.waitForTimeout(800);
assert.equal(await page.locator(`#rooms .item[data-id="${target.id}"]`).count(), 0, 'the item is gone from the list');
// Undo: a second item, undone in time, never reaches the Mac.
const second = byMine().find((r) => r.items.length).items[0];
await page.click(`#rooms .item[data-id="${second.id}"]`);
await page.click('#sheet .sheet-done');
await page.click('#toast .toast-undo');
await page.waitForTimeout(5000);
assert.equal(calls.done.length, 1, 'Undo keeps it open');
assert.equal(await page.locator(`#rooms .item[data-id="${second.id}"]`).count(), 1);
// Reply: one tap opens the composer in that room with the step quoted; the words go to the Mac with it.
await page.click(`#rooms .item[data-id="${second.id}"]`);
await page.click('#sheet .sheet-reply');
await page.waitForSelector('#replyTo:not([hidden])');
assert.equal(await page.evaluate(() => document.activeElement?.id), 'input', 'the keyboard is up for his answer');
const reply = await shot(page, 'item-reply');
clean(reply);
const room = rooms.find((r) => r.items.some((i) => i.id === second.id));
await page.fill('#input', 'HQ-TEST-MARKER done on my side, close it');
await page.click('#send');
await page.waitForTimeout(600);
const sent = calls.sends.at(-1);
assert.equal(sent.biz, room.biz, 'the chat starts in the item\'s room');
assert.ok(sent.text.includes(second.show.slice(0, 40)) && sent.text.includes('HQ-TEST-MARKER done on my side'), 'the step and his words both go');
await shot(page, 'item-reply-sent');

// Story 3: a long answer with a wide table, a long command and a long link stays inside the screen.
await page.click('#menu');
const drawer = await shot(page, 'drawer');
clean(drawer);
await page.click('#chats .row:has-text("Example School")');
await page.waitForSelector('#talk .she table');
await page.waitForTimeout(500);
const chat = await shot(page, 'chat');
clean(chat);
const wideChat = await page.evaluate(() => { const t = document.getElementById('talk'); const w = document.querySelector('#talk .md-table'); return { talk: t.scrollWidth - t.clientWidth, tableScrolls: w.scrollWidth > w.clientWidth, wrapRight: w.getBoundingClientRect().right }; });
assert.equal(wideChat.talk, 0, 'the chat never pans sideways');
assert.ok(wideChat.tableScrolls && wideChat.wrapRight <= 390, 'a wide table scrolls inside its own box');
await page.evaluate(() => { const t = document.getElementById('talk'); t.scrollTop = t.scrollHeight; });
const chatEnd = await shot(page, 'chat-end');
clean(chatEnd);
assert.ok(await page.isVisible('#band'), 'the waiting question shows with the chat');
await page.fill('#input', 'HQ-TEST-MARKER '.repeat(40));
await page.dispatchEvent('#input', 'input');
const long = await shot(page, 'composer-long');
clean(long);
const fits = await page.evaluate(() => { const c = document.getElementById('composer').getBoundingClientRect(); const s = document.getElementById('send').getBoundingClientRect(); return c.bottom <= innerHeight && s.bottom <= innerHeight && c.top > 0; });
assert.ok(fits, 'a long text keeps the composer and Send on the screen');
// Reproduce Safari's resized visual viewport without changing the layout viewport.
const keyboardFit = await page.evaluate(() => {
  const viewport = window.visualViewport;
  const original = viewport.height;
  const root = document.documentElement;
  const input = document.getElementById('input');
  input.focus();
  const fullHeight = document.querySelector('.app').getBoundingClientRect().height;
  Object.defineProperty(viewport, 'height', { configurable: true, value: original - 320 });
  viewport.dispatchEvent(new Event('resize'));
  const metrics = () => Object.fromEntries(['#send', '.app', '.main', '.dock', '.talk'].map(selector => {
    const box = document.querySelector(selector).getBoundingClientRect();
    return [selector, [box.top, box.height, box.bottom]];
  }));
  const during = { height: viewport.height, kb: root.classList.contains('kb'), boxes: metrics() };
  // Standalone WebKit can keep reporting a shorter viewport after dismissal.
  input.blur();
  Object.defineProperty(viewport, 'height', { configurable: true, value: original - 48 });
  viewport.dispatchEvent(new Event('resize'));
  const after = { reported: root.style.getPropertyValue('--keyboard-height'), kb: root.classList.contains('kb'), boxes: metrics() };
  delete viewport.height;
  viewport.dispatchEvent(new Event('resize'));
  return { during, after, fullHeight };
});
assert.ok(keyboardFit.during.kb && keyboardFit.during.boxes['#send'][2] <= keyboardFit.during.height, JSON.stringify(keyboardFit));
assert.ok(!keyboardFit.after.kb && !keyboardFit.after.reported && keyboardFit.after.boxes['.app'][1] === keyboardFit.fullHeight, JSON.stringify(keyboardFit));
// A Home Screen app can send no resize once the keyboard is up, and innerHeight can shrink with it (2026-12-16: the
// composer stayed under the keyboard until the first keystroke). The page re-measures on its own after the tap.
const silentKeyboard = await page.evaluate(async () => {
  const viewport = window.visualViewport;
  const original = viewport.height;
  const input = document.getElementById('input');
  const ownHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight'); // WebKit keeps it on window itself
  input.blur();
  await new Promise((r) => setTimeout(r, 50));
  input.focus();
  Object.defineProperty(viewport, 'height', { configurable: true, value: original - 320 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: original - 320 });
  await new Promise((r) => setTimeout(r, 400));
  const send = document.getElementById('send').getBoundingClientRect().bottom;
  const result = { kb: document.documentElement.classList.contains('kb'), send, visible: viewport.height };
  input.blur();
  delete viewport.height;
  if (ownHeight) Object.defineProperty(window, 'innerHeight', ownHeight);
  else delete window.innerHeight;
  await new Promise((r) => setTimeout(r, 100));
  result.after = document.documentElement.classList.contains('kb');
  return result;
});
assert.ok(silentKeyboard.kb && silentKeyboard.send <= silentKeyboard.visible && !silentKeyboard.after, JSON.stringify(silentKeyboard));

await page.fill('#input', '');
await page.dispatchEvent('#input', 'input');

// Story 4a: HQ closed on the Mac: a plain line at once, and a send fails at once with the words kept.
await macOff();
await page.waitForSelector('#offline:not([hidden])', { timeout: 10000 });
const off = await shot(page, 'offline');
clean(off);
assert.match(await page.textContent('#offline'), /Mac/);
const t0 = Date.now();
await page.fill('#input', 'HQ-TEST-MARKER while offline');
await page.click('#send');
await page.waitForSelector('#talk .note:has-text("nothing was sent")', { timeout: 5000 });
assert.ok(Date.now() - t0 < 2000, 'no 25 s wait');
assert.equal(await page.inputValue('#input'), 'HQ-TEST-MARKER while offline', 'his words stay in the box');
await shot(page, 'offline-send');
// Story 4b: the Mac asleep: the socket looks open but nothing answers. The page says so within seconds, and shows
// the last status it had.
await macOn();
mac.asleep = true;
await page.reload();
await page.waitForSelector('#offline:not([hidden])', { timeout: 20000 });
assert.match(await page.textContent('#offline'), /asleep|not answering/i);
assert.ok(await page.isVisible('#rooms .room'), 'the last status stays readable');
const asleep = await shot(page, 'asleep');
clean(asleep);
mac.asleep = false;
await page.waitForFunction(() => document.getElementById('offline').hidden, null, { timeout: 30000 });
await shot(page, 'back');

assert.deepEqual(errors, []);
console.log(JSON.stringify({ ok: true, timing, findings: findings.filter((f) => f.wide?.length || f.small?.length || f.tiny?.length) }, null, 1));
await browser.close();
ws?.close();
clearInterval(pinger);
stopRelay();
