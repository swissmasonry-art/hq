// Attachments on the phone page, no model: the page against a LOCAL relay (wrangler dev on 127.0.0.1:8791, nothing
// deployed) and a pretend Mac in this process that answers `file`, `thumb` and `send` like the real one (one id per
// file across its tries, a finished id answered again with done, `send` saying which files went). The paperclip and its
// menu, files on their way (ready, failed, retried, taken back, stopped mid-way), a send held back by a failed file, the
// send that waits for them, a pasted picture, a picture full screen, a chat from before. Mobile Chromium at 390x844.
// Needs phone/node_modules (wrangler). Exit code 1 on a failed check.
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { keyOf, open, seal, tokenOf } from '../src/main/seal.js';

const out = path.resolve('test-output');
const RELAY = 'http://127.0.0.1:8791';
const SECRET = 'filefilefilefilefilefilefilefilefilefile123'; // 43 characters, like the real code
const PIN = 'abcdefgh';
const CONV = '55555555-5555-4555-8555-555555555555';
const shot = (name) => phone.screenshot({ path: path.join(out, name) });
const errors = [];

const relay = spawn('node_modules/.bin/wrangler', ['dev', '--port', '8791', '--ip', '127.0.0.1'], { cwd: path.resolve('phone'), stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-relay.pid, 'SIGTERM'); } catch { /* already gone */ } });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1)); // a stopped run takes its relay with it
for (let i = 0; i < 80; i++) { try { if ((await fetch(RELAY)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 500)); }

const jpeg = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#1D4ED8' } }).jpeg().toBuffer();
const png = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#E8383F' } }).png().toBuffer();
const wide = await sharp({ create: { width: 1000, height: 600, channels: 3, background: '#16A34A' } }).png().toBuffer();
const sharp800 = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#1D4ED8' } }).jpeg().toBuffer(); // the Mac's copy for the viewer
const state = { sendIds: [], caps: ['doctor', 'glm', 'files'], refuse: new Set(['fail.jpg']), slow: '', slowEach: '', saved: [], sends: [], parts: {}, ids: [], finished: new Map(), history: [], thumbs: [] };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The pretend Mac: the same calls the real one answers (src/main/phone.js), with none of the work.
const key = await keyOf(SECRET, PIN);
const seen = new Map();
const started = Date.now();
const ws = new WebSocket(`${RELAY.replace(/^http/, 'ws')}/ws?role=mac&t=${await tokenOf(SECRET)}`);
const post = async (data) => ws.send(await seal(key, data, 'mac'));
const handlers = {
  snapshot: () => ({ businesses: [{ id: 'home', name: 'Home' }], business: 'home', usage: {}, attention: { conversations: [] }, cards: [], live: [], health: [], caps: state.caps }),
  attention: () => ({ conversations: [], usage: {} }),
  list: () => ({ items: state.history.length ? [{ id: CONV, biz: 'home', title: 'Old chat', at: started, state: 'stopped', engine: 'claude' }] : [] }),
  history: () => state.history,
  seen: () => true,
  file: async ({ id, i, n, name, type, part }) => {
    if (state.finished.has(id)) return { ...state.finished.get(id), done: true }; // saved already: never a second copy
    if (i === 0) { state.parts[id] = []; state.ids.push([name, id]); } // a new file, or a try of it from the start
    else if (state.parts[id]?.length !== i) return { ok: false, reason: 'file' };
    state.parts[id].push(part);
    if (name === state.slowEach) await wait(400);
    if (name === state.slow && i === n - 1) await wait(9000); // a big file on a slow connection
    if (i < n - 1) return { ok: true, more: true };
    const bytes = Buffer.from(state.parts[id].join(''), 'base64');
    if (state.refuse.has(name)) { state.refuse.delete(name); return { ok: false, reason: 'save' }; } // fails once
    const saved = { path: `/Users/sam/HQ/_inbox/attachments/2026-11-24/${name}`, name, type, size: bytes.length };
    state.saved.push({ ...saved, bytes });
    state.finished.set(id, { ok: true, ...saved });
    return { ok: true, ...saved };
  },
  thumb: (file, edge) => { // like the Mac: only what is in its store, small, or sharper for the viewer
    state.thumbs.push([file, edge ?? null]);
    return file.startsWith('/Users/sam/HQ/_inbox/attachments/') ? { ok: true, mime: 'image/jpeg', data: (edge ? sharp800 : jpeg).toString('base64') } : { ok: false };
  },
  send: ({ id, text, files, title }) => {
    state.sends.push({ text, files, title });
    state.sendIds.push(id ?? null);
    setTimeout(async () => {
      await post({ e: 'conv:state', p: { id: CONV, biz: 'home', engine: 'claude', title: 'Files', state: 'running', at: Date.now(), anyRunning: true } });
      await post({ e: 'conv:message-start', p: { id: CONV } });
      await post({ e: 'conv:delta', p: { id: CONV, text: 'Seen.' } });
      await post({ e: 'conv:run-end', p: { id: CONV, status: 'finita', note: null, anyRunning: false } });
      await post({ e: 'conv:state', p: { id: CONV, biz: 'home', engine: 'claude', title: 'Files', state: 'stopped', at: Date.now(), anyRunning: false } });
    }, 100);
    return { ok: true, id: CONV, files: files.map((f) => f.path) };
  },
};
ws.onmessage = async ({ data }) => {
  if (data[0] === '{') return;
  let msg;
  try { msg = await open(key, data, 'phone', seen, started); } catch { return; }
  const fn = handlers[msg.m];
  if (fn) post({ id: msg.id, r: await fn(...(msg.a ?? [])) });
};
await new Promise((r) => { ws.onopen = r; });

const browser = await chromium.launch();
const phone = await (await browser.newContext({ ...devices['iPhone 14'] })).newPage();
phone.on('pageerror', (e) => errors.push(String(e)));
if (process.env.FULL) phone.on('console', (m) => console.log('page:', m.text()));
phone.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GL Driver/.test(m.text())) errors.push(m.text()); });
await phone.goto(`${RELAY}/#k=${SECRET}&p=${PIN}`);
await phone.waitForSelector('#input', { state: 'visible', timeout: 30000 });
await phone.waitForTimeout(1200);
const savedOf = (name) => state.saved.filter((s) => s.name === name);
const trayState = () => phone.evaluate(() => [...document.querySelectorAll('#tray > *')].map((n) => [n.title.split(' · ')[0], n.dataset.state, Boolean(n.querySelector('img')), Boolean(n.querySelector('.tray-retry'))]));
const step = async (name, fn) => { try { await fn(); console.log(`ok   ${name}`); } catch (e) { errors.push(`${name}: ${String(e.message).split('\n')[0]}`); console.log(`FAIL ${name}: ${process.env.FULL ? e.message : String(e.message).split('\n')[0]}`); } };

await step('the paperclip shows for a Mac build that takes files, left of the mic', async () => {
  assert.equal(await phone.isVisible('#attach'), true);
  const r = await phone.evaluate(() => { const a = document.querySelector('#attach').getBoundingClientRect(); const m = document.querySelector('#mic').getBoundingClientRect(); return { left: a.right <= m.left, row: Math.abs(a.top - m.top) < 1, size: [a.width, a.height], label: document.querySelector('#attach').getAttribute('aria-label') }; });
  // 44 px like the mic beside it (the page's tap-target minimum), so the two line up in the composer's row.
  assert.deepEqual(r, { left: true, row: true, size: [44, 44], label: 'Attach a photo or a file' });
  assert.equal(await phone.isVisible('#tray'), false, 'no tray with nothing in it');
});

await step('its menu offers Take photo, Photos and Files and closes on a tap outside', async () => {
  await phone.click('#attach');
  await phone.waitForSelector('#attachMenu:not([hidden])', { timeout: 3000 });
  assert.deepEqual(await phone.$$eval('.attach-opt b', (b) => b.map((x) => x.textContent)), ['Take photo', 'Photos', 'Files']);
  assert.equal(await phone.getAttribute('#attach', 'aria-expanded'), 'true');
  assert.equal(await phone.evaluate(() => document.activeElement.dataset.pick), 'camera', 'focus goes to the first row');
  await shot('attach-phone-menu.png');
  await phone.keyboard.press('Escape');
  assert.equal(await phone.isVisible('#attachMenu'), false, 'Escape closes it');
  assert.equal(await phone.evaluate(() => document.activeElement.id), 'attach', 'and focus is back on the paperclip');
  await phone.click('#attach');
  await phone.click('#attachScrim', { position: { x: 5, y: 5 } });
  assert.equal(await phone.isVisible('#attachMenu'), false);
  assert.equal(await phone.getAttribute('#attach', 'aria-expanded'), 'false');
});

await step('a menu row opens the picker straight from the tap (iOS needs that)', async () => {
  await phone.click('#attach');
  const [camera] = await Promise.all([phone.waitForEvent('filechooser', { timeout: 4000 }), phone.click('.attach-opt[data-pick="camera"]')]);
  assert.deepEqual(await (await camera.element()).evaluate((i) => [i.accept, i.getAttribute('capture'), i.multiple]), ['image/*', 'environment', false]);
  await camera.setFiles([]);
  await phone.click('#attach');
  const [chooser] = await Promise.all([phone.waitForEvent('filechooser', { timeout: 4000 }), phone.click('.attach-opt[data-pick="photos"]')]);
  assert.deepEqual((await (await chooser.element()).getAttribute('accept')).split(','), ['image/*', 'video/*', '.mov', '.mp4', '.m4v', '.hevc']);
  await chooser.setFiles([]); // closed without a pick: one chooser is open at a time
  await phone.click('#attach');
  await Promise.all([phone.waitForEvent('filechooser', { timeout: 4000 }), phone.click('.attach-opt[data-pick="files"]')]);
  assert.equal(await phone.isVisible('#attachMenu'), false, 'the menu is gone once a row was tapped');
});

await step('a photo and a PDF go to the Mac in parts and wait as a tile and a chip', async () => {
  await phone.setInputFiles('#pickFiles', [{ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: png }, { name: 'bid.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }]);
  // The tile shows at once; its preview may land after a small file is already on the Mac.
  await phone.waitForFunction(() => { const all = [...document.querySelectorAll('#tray > *')]; return all.length === 2 && all.every((n) => n.dataset.state === 'ready') && all[0].querySelector('img'); }, null, { timeout: 15000 });
  assert.deepEqual(await trayState(), [['photo.jpg', 'ready', true, false], ['bid.pdf', 'ready', false, false]]);
  assert.deepEqual(state.saved.map((s) => [s.name, s.size]), [['photo.jpg', png.length], ['bid.pdf', 8]], 'the Mac got every byte');
  assert.equal(state.parts[Object.keys(state.parts)[0]].length >= 1, true);
  await shot('attach-phone-tray.png');
});

await step('a big file goes in parts, each read on its own, and the Mac gets every byte', async () => {
  const big = Buffer.alloc(1200000);
  for (let i = 0; i < big.length; i += 1) big[i] = (i * 31 + 7) % 251;
  await phone.setInputFiles('#pickFiles', { name: 'scan.pdf', mimeType: 'application/pdf', buffer: big });
  await phone.waitForFunction(() => [...document.querySelectorAll('#tray > *')].at(-1)?.dataset.state === 'ready', null, { timeout: 20000 });
  const [got] = savedOf('scan.pdf');
  assert.ok(got?.bytes.equals(big), 'the joined parts are the file');
  const [[, id]] = state.ids.filter(([n]) => n === 'scan.pdf');
  assert.equal(state.parts[id].length, 3, '1.2 MB in three parts');
  assert.ok(state.parts[id].slice(0, -1).every((p) => p.length === 600000 && !p.includes('=')), 'every part but the last is a whole piece of base64');
  await phone.click('#tray > *:nth-child(3) .tray-x');
});

await step('one the Mac could not save turns red, says Retry, and Retry tries it again with the same id', async () => {
  await phone.setInputFiles('#pickFiles', { name: 'fail.jpg', mimeType: 'image/jpeg', buffer: png });
  await phone.waitForFunction(() => document.querySelector('#tray > *[data-state="failed"] img'), null, { timeout: 15000 });
  assert.deepEqual((await trayState()).at(-1), ['fail.jpg', 'failed', true, true]);
  await shot('attach-phone-failed.png');
  await phone.evaluate(() => { for (const n of document.querySelectorAll('#tray > *')) n.dataset.keep = '1'; });
  await phone.click('#tray > *[data-state="failed"] .tray-retry');
  await phone.waitForFunction(() => ![...document.querySelectorAll('#tray > *')].some((n) => n.dataset.state !== 'ready'), null, { timeout: 15000 });
  assert.equal((await trayState()).at(-1)[1], 'ready');
  assert.deepEqual(await phone.$$eval('#tray > *', (all) => all.map((n) => n.dataset.keep)), ['1', '1', '1'], 'each tile stayed the same node: focus on it is not lost');
  const ids = state.ids.filter(([n]) => n === 'fail.jpg').map(([, id]) => id);
  assert.equal(ids.length, 2, 'two tries');
  assert.equal(new Set(ids).size, 1, 'one id for both');
});

await step('the cross takes a file back', async () => {
  await phone.click('#tray > *:nth-child(3) .tray-x');
  await phone.waitForTimeout(300);
  assert.deepEqual((await trayState()).map((t) => t[0]), ['photo.jpg', 'bid.pdf']);
});

await step('a file taken out while it goes stops going', async () => {
  state.slowEach = 'stop.bin';
  await phone.setInputFiles('#pickFiles', { name: 'stop.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(2500000, 1) });
  await phone.waitForFunction(() => [...document.querySelectorAll('#tray > *')].at(-1)?.dataset.state === 'sending', null, { timeout: 10000 });
  await phone.click('#tray > *:nth-child(3) .tray-x');
  await phone.waitForTimeout(2500);
  const [[, id]] = state.ids.filter(([n]) => n === 'stop.bin');
  assert.ok(state.parts[id].length < 6, `stopped after ${state.parts[id].length} of 6 parts`);
  assert.equal(savedOf('stop.bin').length, 0);
  assert.deepEqual((await trayState()).map((t) => t[0]), ['photo.jpg', 'bid.pdf']);
  state.slowEach = '';
});

await step('a file over 25 MB is refused on the spot', async () => {
  await phone.setInputFiles('#pickFiles', { name: 'clip.mov', mimeType: 'video/quicktime', buffer: Buffer.alloc(26 * 1024 * 1024) });
  await phone.waitForFunction(() => /25 MB/.test(document.querySelector('#talk, .talk')?.textContent ?? ''), null, { timeout: 10000 });
  assert.equal((await trayState()).length, 2, 'nothing added');
});

await step('a file that did not reach the Mac holds the message back: his words and files stay', async () => {
  state.refuse.add('bad.jpg');
  await phone.setInputFiles('#pickFiles', { name: 'bad.jpg', mimeType: 'image/jpeg', buffer: png });
  await phone.waitForFunction(() => Boolean(document.querySelector('#tray > *[data-state="failed"]')), null, { timeout: 15000 });
  await phone.fill('#input', 'Price these');
  await phone.click('#send');
  await phone.waitForFunction(() => /"bad\.jpg" did not reach the Mac/.test(document.querySelector('#talk').textContent), null, { timeout: 10000 });
  assert.equal(state.sends.length, 0, 'nothing went without it');
  assert.equal(await phone.inputValue('#input'), 'Price these', 'his words are back in the box');
  assert.deepEqual((await trayState()).map((t) => t[0]), ['photo.jpg', 'bid.pdf', 'bad.jpg']);
  await phone.click('#tray > *:nth-child(3) .tray-x');
  await phone.fill('#input', '');
});

await step('Send waits for a file still on its way, then goes with all of them', async () => {
  state.slow = 'plan.pdf';
  await phone.setInputFiles('#pickFiles', { name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 plan') });
  await phone.waitForFunction(() => Boolean(document.querySelector('#tray > *[data-state="sending"]')), null, { timeout: 10000 });
  await phone.fill('#input', 'Price these');
  await phone.click('#send');
  assert.equal(state.sends.length, 0, 'nothing left while a part was still out');
  const ring = await phone.evaluate(() => { const r = document.querySelector('.tray-item[data-state="sending"] .ring'); return r ? getComputedStyle(r).display : 'no ring'; });
  assert.equal(ring, 'block', 'the ring shows while it goes');
  await shot('attach-phone-sending.png');
  await phone.waitForFunction(() => document.querySelectorAll('#tray > *').length === 0, null, { timeout: 40000 });
  assert.deepEqual(state.sends, [{ text: 'Price these', title: 'Price these', files: [{ path: '/Users/sam/HQ/_inbox/attachments/2026-11-24/photo.jpg', name: 'photo.jpg', type: 'image/jpeg', size: png.length }, { path: '/Users/sam/HQ/_inbox/attachments/2026-11-24/bid.pdf', name: 'bid.pdf', type: 'application/pdf', size: 8 }, { path: '/Users/sam/HQ/_inbox/attachments/2026-11-24/plan.pdf', name: 'plan.pdf', type: 'application/pdf', size: 13 }] }]);
  const bubble = await phone.evaluate(() => { const me = [...document.querySelectorAll('#talk .me')].at(-1); return { text: me.querySelector('.me-text')?.textContent, pics: [...me.querySelectorAll('.pics .pic')].map((b) => [b.querySelector('img').src.slice(0, 5), b.getAttribute('aria-label')]), chips: [...me.querySelectorAll('.fchip .tray-name')].map((n) => n.textContent) }; });
  assert.deepEqual(bubble, { text: 'Price these', pics: [['blob:', 'Show photo.jpg']], chips: ['bid.pdf', 'plan.pdf'] });
  await phone.waitForTimeout(1500);
  await shot('attach-phone-chat.png');
});

await step('a picture in the chat opens full screen, a sharper copy from the Mac follows; a tap closes it', async () => {
  await phone.click('#talk .me .pic');
  await phone.waitForSelector('#viewer:not([hidden])', { timeout: 3000 });
  const v = await phone.evaluate(() => { const i = document.querySelector('#viewer img'); const r = i.getBoundingClientRect(); return { src: i.src.slice(0, 5), alt: i.alt, wide: r.width >= 370 }; });
  assert.deepEqual(v, { src: 'blob:', alt: 'photo.jpg', wide: true });
  await phone.waitForFunction(() => document.querySelector('#viewer img').naturalWidth === 800, null, { timeout: 5000 });
  assert.ok(state.thumbs.some(([f, edge]) => f.endsWith('/photo.jpg') && edge === 1600), 'asked for at 1600 px');
  await shot('attach-phone-viewer.png');
  await phone.evaluate(() => Object.defineProperty(visualViewport, 'scale', { configurable: true, get: () => 2 })); // pinch-zoomed
  await phone.click('#viewer', { position: { x: 30, y: 400 } });
  assert.equal(await phone.isVisible('#viewer'), true, 'a tap while zoomed does not close it');
  await phone.click('#viewer .viewer-x');
  assert.equal(await phone.isVisible('#viewer'), false, 'the cross does');
  await phone.evaluate(() => delete visualViewport.scale);
  await phone.click('#talk .me .pic');
  await phone.waitForSelector('#viewer:not([hidden])', { timeout: 3000 });
  await phone.click('#viewer', { position: { x: 30, y: 400 } });
  assert.equal(await phone.isVisible('#viewer'), false);
  assert.equal(await phone.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Show photo.jpg', 'focus is back on the picture');
});

await step('a picture pasted into the composer joins the tray', async () => {
  await phone.evaluate(async (b64) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' }));
    document.querySelector('#input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, wide.toString('base64'));
  await phone.waitForFunction(() => document.querySelector('#tray > *[data-state="ready"] img'), null, { timeout: 15000 });
  assert.deepEqual((await trayState()).map((t) => t.slice(0, 3)), [['image.png', 'ready', true]]);
  assert.equal(await phone.evaluate(() => document.querySelector('#tray img').naturalWidth), 480, 'the tile is the small copy');
  await phone.click('#tray .tray-view');
  await phone.waitForSelector('#viewer:not([hidden])', { timeout: 3000 });
  await phone.waitForFunction(() => document.querySelector('#viewer img').naturalWidth === 1000, null, { timeout: 5000 }); // the file itself, not the 480 px tile
  await phone.click('#viewer .viewer-x');
  assert.equal(await phone.isVisible('#viewer'), false, 'the tray picture opened full screen and closed');
  await phone.click('#tray .tray-x');
});

await step('files alone are enough: no words, the Mac adds them', async () => {
  await phone.click('#menu');
  await phone.click('#newChat'); // a new chat: its name comes from the file
  await phone.setInputFiles('#pickFiles', [{ name: 'shot.png', mimeType: 'image/png', buffer: png }]);
  await phone.waitForFunction(() => { const all = [...document.querySelectorAll('#tray > *')]; return all.length === 1 && all[0].dataset.state === 'ready'; }, null, { timeout: 15000 });
  await phone.click('#send');
  await phone.waitForTimeout(1200);
  const last = state.sends.at(-1);
  assert.equal(last.text, '');
  assert.equal(last.title, 'shot.png', 'the new chat is named after the file');
  assert.deepEqual(await phone.evaluate(() => { const me = [...document.querySelectorAll('#talk .me')].at(-1); return [me.querySelector('.me-text')?.textContent ?? null, me.querySelectorAll('.pics img').length]; }), [null, 1], 'the bubble shows the picture, no stand-in words');
});

await step('when none of them reach the Mac, nothing is sent and he is told', async () => {
  state.refuse.add('gone.jpg');
  await phone.setInputFiles('#pickFiles', { name: 'gone.jpg', mimeType: 'image/jpeg', buffer: png });
  await phone.waitForFunction(() => Boolean(document.querySelector('#tray > *[data-state="failed"]')), null, { timeout: 15000 });
  const before = state.sends.length;
  await phone.click('#send');
  await phone.waitForFunction(() => /"gone\.jpg" did not reach the Mac/.test(document.querySelector('#talk').textContent), null, { timeout: 10000 });
  assert.equal(state.sends.length, before);
  assert.equal((await trayState()).length, 1, 'the file stays for another try');
  await phone.click('#tray .tray-x');
});

await step('a chat from before shows its picture (a small copy from the Mac) and its file', async () => {
  state.history = [{ t: 'user', text: '', files: [{ path: '/Users/sam/HQ/_inbox/attachments/2026-11-20/old.jpg', name: 'old.jpg' }, { path: '/Users/sam/Desktop/site.png', name: 'site.png' }, { path: '/Users/sam/HQ/_inbox/attachments/2026-11-20/old.pdf', name: 'old.pdf' }], at: started - 60000 }, { t: 'rose', text: 'Done.', at: started - 50000 }];
  await phone.reload();
  await phone.waitForSelector('#input', { state: 'visible', timeout: 30000 });
  await phone.waitForTimeout(2500);
  await phone.click('#menu');
  await phone.click('#chats .row');
  await phone.waitForFunction(() => [...document.querySelectorAll('#talk .me .pics img')].some((i) => i.naturalWidth > 0) && document.querySelectorAll('#talk .me .fchip').length === 2, null, { timeout: 15000 });
  const history = () => phone.evaluate(() => { const me = document.querySelector('#talk .me'); return { words: me.querySelector('.me-text')?.textContent ?? null, pics: [...me.querySelectorAll('.pics .pic')].map((p) => [p.querySelector('img').src.slice(0, 5), p.getAttribute('aria-label')]), solo: me.querySelector('.pics').classList.contains('solo'), chips: [...me.querySelectorAll('.fchip .tray-name')].map((n) => n.textContent).sort() }; });
  const want = { words: null, pics: [['blob:', 'Show old.jpg']], solo: true, chips: ['old.pdf', 'site.png'] };
  assert.deepEqual(await history(), want, 'the picture the Mac has no copy of is a file chip, not a blank tile');
  await shot('attach-phone-history.png');
  await phone.click('#menu');
  await phone.click('#chats .row'); // drawn again: the Mac is not asked again for what it cannot make
  await phone.waitForFunction(() => document.querySelectorAll('#talk .me .fchip').length === 2, null, { timeout: 15000 });
  await phone.waitForTimeout(500);
  assert.deepEqual(await history(), want);
  assert.equal(state.thumbs.filter(([f]) => f === '/Users/sam/Desktop/site.png').length, 1, 'asked once');
  await phone.click('#talk .me .pic'); // the Mac's small copy, full screen
  await phone.waitForSelector('#viewer:not([hidden])', { timeout: 3000 });
  assert.equal(await phone.evaluate(() => document.querySelector('#viewer img').alt), 'old.jpg');
  await phone.click('#viewer');
});

await step('a send still uploading goes to the chat it was sent from, even after he opens another', async () => {
  await phone.click('#menu');
  await phone.click('#newChat');
  state.slow = 'later.pdf';
  await phone.setInputFiles('#pickFiles', { name: 'later.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 later') });
  await phone.fill('#input', 'For a new chat');
  await phone.click('#send');
  await phone.click('#menu');
  await phone.click('#chats .row'); // the old chat, while the file is still going up
  const before = state.sends.length;
  for (let i = 0; i < 300 && state.sends.length === before; i++) await wait(50);
  assert.equal(state.sends.at(-1)?.text, 'For a new chat', 'it went');
  assert.equal(state.sendIds.at(-1), null, 'as a new chat, not into the chat now on screen');
  await phone.waitForTimeout(500);
  const mine = await phone.evaluate(() => [...document.querySelectorAll('#talk .me .me-text')].map((n) => n.textContent));
  assert.ok(!mine.includes('For a new chat'), 'and the chat on screen does not show it as its own');
  state.slow = '';
});

await step('his words while their files go up come back if the page is closed meanwhile', async () => {
  await phone.click('#menu');
  await phone.click('#newChat');
  state.slow = 'killed.pdf';
  await phone.setInputFiles('#pickFiles', { name: 'killed.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 killed') });
  await phone.fill('#input', 'Words worth keeping');
  await phone.click('#send');
  await phone.waitForTimeout(300);
  assert.equal(await phone.inputValue('#input'), '', 'the box empties at Send');
  await phone.reload(); // iOS closing the page while the file goes up
  await phone.waitForSelector('#input', { state: 'visible', timeout: 30000 });
  await phone.waitForFunction(() => document.getElementById('input').value === 'Words worth keeping', null, { timeout: 5000 });
  assert.match(await phone.evaluate(() => document.getElementById('talk').textContent), /still sending when the app closed/);
  await phone.reload(); // given back once, not on every visit
  await phone.waitForSelector('#input', { state: 'visible', timeout: 30000 });
  await phone.waitForTimeout(800);
  assert.equal(await phone.inputValue('#input'), '');
  state.slow = '';
});

await step('for an older Mac build the paperclip is not shown', async () => {
  state.caps = ['doctor', 'glm'];
  await phone.reload();
  await phone.waitForSelector('#input', { state: 'visible', timeout: 30000 });
  await phone.waitForTimeout(2500);
  assert.equal(await phone.isVisible('#attach'), false);
});

console.log(errors.length ? `attach-phone: ${errors.length} failed` : 'attach-phone: ok');
await browser.close();
process.exit(errors.length ? 1 : 0);
