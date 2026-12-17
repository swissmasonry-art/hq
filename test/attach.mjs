// Attachments in the window, no model. The paperclip opens the Mac's panel (driven through Playwright's file chooser);
// a picture waits as a tile and another file as a chip; a paste and a drop land in the same tray; the real conv:send
// path (prepare) turns them into what the engine gets, with a stand-in engine behind it. Exit code 1 on a failed check.
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { userData } from './tmp.mjs';

const out = path.resolve('test-output');
const store = path.join(out, 'attach-store');
fs.rmSync(store, { recursive: true, force: true });
process.env.HQ_ATTACH_DIR = store;
const userDataDir = userData();
fs.mkdirSync(path.join(out, 'attach-probe'), { recursive: true });
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="100%" height="100%" fill="#1D4ED8"/><circle cx="150" cy="200" r="80" fill="#E8383F"/><polygon points="420,90 520,310 320,310" fill="#FACC15"/></svg>';
const png = path.join(out, 'attach-probe', 'ui-probe.png');
const big = path.join(out, 'attach-probe', 'ui-big.jpg');
await sharp(Buffer.from(svg)).png().toFile(png);
await sharp(Buffer.from(svg.replace('width="600" height="400"', 'width="3600" height="2400"'))).jpeg({ quality: 90 }).toFile(big);
const pdf = path.join(out, 'attach-probe', 'ui-probe.pdf');
fs.writeFileSync(pdf, '%PDF-1.4 test');
const CONV = '00000000-0000-4000-8000-00000000a77a';
const errors = [];
const check = (name, ok, detail = '') => { if (!ok) errors.push(`${name}${detail ? `: ${detail}` : ''}`); };
const log = (name, value) => console.log(`${name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);

const app = await electron.launch({ ...(process.env.HQ_APP ? { executablePath: process.env.HQ_APP, args: [] } : { args: ['.'] }), env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userDataDir, HQ_ATTACH_DIR: store, TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
await win.waitForTimeout(3000);

// conv:send keeps the app's own checks and prepare(); only the engine is a stand-in, so no model is called.
const appPath = await app.evaluate(({ app }) => app.getAppPath());
await app.evaluate(async (electron, appPath) => {
  const require = process.getBuiltinModule('module').createRequire(`${appPath}/package.json`);
  const { prepare } = require('./src/main/attach.js');
  const CONV = '00000000-0000-4000-8000-00000000a77a';
  const g = globalThis;
  g.__hq = { sent: [], picked: null, fail: null, history: [] };
  electron.ipcMain.removeHandler('conv:send');
  electron.ipcMain.handle('conv:send', async (_event, payload) => {
    g.__hq.sent.push(payload);
    if (g.__hq.fail) return g.__hq.fail;
    g.__hq.picked = await prepare({ text: payload.text.trim(), files: payload.files ?? [], images: payload.images ?? [] });
    const p = g.__hq.picked;
    return { ok: true, id: CONV, files: p.files, text: p.text, images: p.images, missing: p.missing };
  });
  electron.ipcMain.removeHandler('conv:history');
  electron.ipcMain.handle('conv:history', () => g.__hq.history);
}, appPath);
const main = (fn, arg) => app.evaluate(fn, arg);
const hq = () => main(() => { const h = globalThis.__hq; return { sent: h.sent, picked: h.picked }; });
const shot = (name) => win.screenshot({ path: path.join(out, name) });
const wait = (ms) => win.waitForTimeout(ms);
// The stand-in engine never answers. The page shows the chat as running only once its answer to conv:send is back
// (the Mac may still be shrinking a photo): the run ends after that, the way the real engine ends it, so the next send is a send.
async function sent(form) {
  const before = (await hq()).sent.length;
  await win.click(`${form} .send`);
  for (let i = 0; i < 80 && (await hq()).sent.length === before; i++) await wait(150);
  const reached = (await hq()).sent.length > before;
  const running = () => win.evaluate(() => document.querySelector('#chatComposer .send').classList.contains('stop'));
  if (reached && !(await main(() => Boolean(globalThis.__hq.fail)))) {
    for (let i = 0; i < 100 && !(await running()); i++) await wait(150);
    await wait(200);
    for (const [channel, payload] of [['conv:run-end', { id: CONV, status: 'finita', note: null, undo: null, stats: null, anyRunning: false }], ['conv:state', { id: CONV, biz: 'home', engine: 'claude', title: 'Price this', state: 'stopped', at: Date.now(), anyRunning: false }]]) {
      await app.evaluate(({ BrowserWindow }, [channel, payload]) => BrowserWindow.getAllWindows()[0].webContents.send(channel, payload), [channel, payload]);
    }
    for (let i = 0; i < 40 && await running(); i++) await wait(150);
    if (await running()) errors.push('the chat still shows as running after the run ended');
  }
  if (!reached) errors.push('the send did not reach conv:send');
  await wait(500);
  return hq();
}

/* 1. The paperclip is beside the mic, in both composers */
const buttons = await win.evaluate(() => [...document.querySelectorAll('.line')].map((form) => [...form.querySelectorAll('button')].map((b) => b.className.split(' ')[0])));
log('composer order', buttons);
check('attach sits right before the mic', buttons.every((order) => order.indexOf('attach') === order.indexOf('mic') - 1));
const look = await win.evaluate(() => {
  const a = document.querySelector('#openComposer .attach');
  const m = document.querySelector('#openComposer .mic');
  const r = (n) => n.getBoundingClientRect();
  return { size: [r(a).width, r(a).height], sameRow: Math.abs((r(a).top + r(a).bottom) / 2 - (r(m).top + r(m).bottom) / 2) < 1, gap: r(m).left - r(a).right, label: a.getAttribute('aria-label'), color: getComputedStyle(a).color, micColor: getComputedStyle(m).color };
});
log('attach button', look);
check('attach is a 30 px round button on the mic\'s line', look.size[0] === 30 && look.size[1] === 30 && look.sameRow, JSON.stringify(look));
check('attach has a name for screen readers', look.label === 'Attach files');
check('attach sits one composer gap from the mic', look.gap >= 10 && look.gap <= 14, String(look.gap));
await win.hover('#openComposer .attach');
await wait(350);
const hover = await win.evaluate(() => getComputedStyle(document.querySelector('#openComposer .attach')).color);
check('attach brightens on hover like the mic', hover !== look.color, `${look.color} -> ${hover}`);

/* 2. The panel: a picture and a PDF, picked together */
const [chooser] = await Promise.all([win.waitForEvent('filechooser', { timeout: 8000 }), win.click('#openComposer .attach')]);
await chooser.setFiles([png, pdf]);
await wait(600);
let tray = await win.evaluate(() => [...document.querySelectorAll('#opening .tray .tile, #opening .tray .tray-item')].map((n) => ({ kind: n.className, text: n.textContent, title: n.title, img: Boolean(n.querySelector('img')) })));
log('tray after picking', tray);
check('two things wait in the tray', tray.length === 2);
check('the picture is a tile with its picture in it', tray[0].kind === 'tile' && tray[0].img);
check('the PDF is a chip with its kind and name', tray[1].kind === 'tray-item' && /PDF/.test(tray[1].text) && /ui-probe\.pdf/.test(tray[1].text), tray[1]?.text);
check('the chat composer shows the same tray', await win.evaluate(() => !document.querySelector('.chatin .tray').hidden));
await win.hover('#opening .tray .tile');
await wait(350);
await shot('attach-tray.png');

/* 3. A click takes one back */
await win.click('#opening .tray .tray-item');
await wait(200);
tray = await win.evaluate(() => document.querySelectorAll('#opening .tray > *').length);
check('a click on the chip removes it', tray === 1, String(tray));

/* 4. Send: his words with both paths under them, the picture inline, and the files shown under his message */
const [chooser2] = await Promise.all([win.waitForEvent('filechooser', { timeout: 8000 }), win.click('#openComposer .attach')]);
await chooser2.setFiles([pdf]);
await win.fill('#openComposer textarea', 'Price this');
await wait(200);
let state = await sent('#openComposer');
log('what the page sent', { text: state.sent[0]?.text, files: state.sent[0]?.files, images: state.sent[0]?.images });
log('what the engine gets', { text: state.picked?.text, files: state.picked?.files, images: state.picked?.images?.map((i) => `${i.type} ${Math.round(i.data.length * 0.75 / 1024)} KB`), missing: state.picked?.missing });
check('a picked file goes by its path, never as bytes', state.sent[0].files.length === 2 && !state.sent[0].images?.length);
check('the text carries his words and both paths', state.picked.text === `Price this\n\nAttached files:\n- ${png}\n- ${pdf}`, state.picked.text);
check('the picture goes inline as a PNG', state.picked.images.length === 1 && state.picked.images[0].type === 'image/png');
let shown = await win.evaluate(() => ({
  text: document.querySelector('#transcript .msg-user')?.textContent,
  pics: [...document.querySelectorAll('#transcript .file-pic img')].map((i) => [i.src.slice(0, 5), i.naturalWidth, i.alt]),
  chips: [...document.querySelectorAll('#transcript .file-chip')].map((c) => c.textContent),
}));
log('under his message', shown);
check('his message shows his words, the picture and a PDF chip', shown.text === 'Price this' && shown.pics.length === 1 && shown.pics[0][0] === 'blob:' && shown.chips.length === 1 && /PDF/.test(shown.chips[0]), JSON.stringify(shown));
check('the tray is empty again', await win.evaluate(() => document.querySelector('.chatin .tray').hidden));
await wait(400);
await shot('attach-sent.png');

/* 5. A big phone photo comes out small and upright for every engine */
const [chooser3] = await Promise.all([win.waitForEvent('filechooser', { timeout: 8000 }), win.click('#chatComposer .attach')]);
await chooser3.setFiles([big]);
await win.fill('#chatComposer textarea', 'What is in this photo?');
state = await sent('#chatComposer');
const size = await main(async (_electron, appPath) => { const sharp = process.getBuiltinModule('module').createRequire(`${appPath}/package.json`)('sharp'); const img = globalThis.__hq.picked.images[0]; const m = await sharp(Buffer.from(img.data, 'base64')).metadata(); return [m.format, m.width, m.height, Math.round(img.data.length * 0.75 / 1024)]; }, appPath);
log('a 3600 px photo as the engine gets it', size);
check('a big photo is shrunk to 1600 px on the long edge', size[0] === 'jpeg' && size[1] === 1600 && size[2] === Math.round(1600 * 2 / 3) && size[3] < 400, JSON.stringify(size));

/* 6. A paste: a picture with no name or path is saved on the Mac first */
const b64 = fs.readFileSync(png).toString('base64');
const paste = (name, type, data) => win.evaluate(([name, type, data]) => {
  const dt = new DataTransfer();
  dt.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type }));
  document.querySelector('#chatComposer textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, [name, type, data]);
await paste('image.png', 'image/png', b64);
await wait(500);
let tile = await win.evaluate(() => document.querySelector('.chatin .tray .tile')?.title);
log('a pasted picture waits as', tile);
check('a pasted picture gets the Mac\'s screenshot name', /^Remove Screenshot \d{4}-\d{2}-\d{2} at \d{2}\.\d{2}\.\d{2}\.png \(\d+ KB\)$/.test(tile ?? ''), tile);
state = await sent('#chatComposer'); // no words: the files are enough
const saved = fs.readdirSync(path.dirname(state.picked.files[0])).filter((f) => /^Screenshot /.test(f)); // the folder it landed in, not a second clock
log('pasted picture', { pageText: state.sent.at(-1).text, files: state.sent.at(-1).files, engineText: state.picked.text.split('\n')[0], saved });
check('a paste goes out as a path under its screenshot name', state.sent.at(-1).files.length === 1 && /^Screenshot .*\.png$/.test(state.sent.at(-1).files[0].name));
check('it is saved where the engine can open it again', saved.length === 1 && state.picked.text.startsWith('Look at this attachment.\n\nAttached files:\n- ') && state.picked.text.includes(saved[0]));
shown = await win.evaluate(() => { const last = document.querySelector('#transcript').lastElementChild; return { words: last.querySelector('.msg-user')?.textContent ?? null, pics: last.querySelectorAll('.file-pic img').length }; });
check('the message shows the picture and not the stand-in words', shown.words === null && shown.pics === 1, JSON.stringify(shown));

/* 7. Not sent: the files come back to the tray, with the reason */
await main(() => { globalThis.__hq.fail = { ok: false, note: 'The Mac is busy: nothing was sent.' }; });
await paste('image.png', 'image/png', b64);
await wait(400);
await win.fill('#chatComposer textarea', 'Try again');
await sent('#chatComposer');
const back = await win.evaluate(() => ({ tiles: document.querySelectorAll('.chatin .tray .tile').length, text: document.querySelector('#chatComposer textarea').value, note: document.querySelector('.chatin .mic-note').textContent }));
log('after a refused send', back);
check('a refused send puts the file and the words back, and says why', back.tiles === 1 && back.text === 'Try again' && back.note === 'The Mac is busy: nothing was sent.', JSON.stringify(back));
await main(() => { globalThis.__hq.fail = null; });

/* 8. A file that went away between picking and sending is named, not lost in silence */
const gone = path.join(out, 'attach-probe', 'ui-gone.txt');
fs.writeFileSync(gone, 'bye');
const [chooser4] = await Promise.all([win.waitForEvent('filechooser', { timeout: 8000 }), win.click('#chatComposer .attach')]);
await chooser4.setFiles([gone]);
fs.rmSync(gone);
await sent('#chatComposer');
const missing = await win.evaluate(() => document.querySelector('.chatin .mic-note')?.textContent);
log('a file that went away', missing);
check('a file that cannot be read is named', missing === '"ui-gone.txt" could not be read: it was not sent.', missing);
const goneChips = await win.evaluate(() => [...document.querySelector('#transcript').lastElementChild.querySelectorAll('.file-chip')].map((c) => c.textContent));
check('and it is not shown as sent', !goneChips.some((t) => t.includes('ui-gone')), JSON.stringify(goneChips));
// Only files picked, dropped or pasted in this window go: a path the page makes up is dropped before it leaves.
await win.evaluate(() => window.rose.send({ biz: 'home', text: 'x', files: [{ path: '/etc/hosts', name: 'hosts' }] }));
const made = (await hq()).sent.at(-1);
check('a path the page made up never reaches the Mac', made.text === 'x' && made.files.length === 0, JSON.stringify(made.files));

/* 9. Files dragged over the window: the tray says where they land; a drop lands there */
await win.evaluate((data) => {
  const make = () => { const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' })); return dt; };
  const area = document.querySelector('#chatComposer textarea');
  const over = new DragEvent('dragenter', { bubbles: true, cancelable: true });
  Object.defineProperty(over, 'dataTransfer', { value: make() });
  area.dispatchEvent(over);
  area.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true }));
  window.__drop = make();
}, b64);
await wait(300);
const dropping = await win.evaluate(() => ({ on: document.documentElement.classList.contains('dropping'), hint: getComputedStyle(document.querySelector('.chatin .drop-hint')).display, text: document.querySelector('.chatin .drop-hint').textContent }));
log('while files are dragged over', dropping);
check('a drop hint shows while files are dragged over', dropping.on && dropping.hint !== 'none' && dropping.text === 'Drop to attach', JSON.stringify(dropping));
await shot('attach-dropping.png');
await win.evaluate(() => {
  const drop = new DragEvent('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(drop, 'dataTransfer', { value: window.__drop });
  document.querySelector('#chatComposer textarea').dispatchEvent(drop);
});
await win.evaluate(() => document.dispatchEvent(new DragEvent('dragleave')));
await wait(500);
const afterDrop = await win.evaluate(() => ({ on: document.documentElement.classList.contains('dropping'), tiles: document.querySelectorAll('.chatin .tray .tile').length }));
check('the drop lands in the tray and the hint goes', !afterDrop.on && afterDrop.tiles === 1, JSON.stringify(afterDrop));
await win.click('.chatin .tray .tile');
await wait(200);

/* 10. The limit: fifty files go with one message */
const many = Array.from({ length: 51 }, (_, i) => { const p = path.join(out, 'attach-probe', `ui-many-${i}.txt`); fs.writeFileSync(p, String(i)); return p; });
const [chooser5] = await Promise.all([win.waitForEvent('filechooser', { timeout: 8000 }), win.click('#chatComposer .attach')]);
await chooser5.setFiles(many);
await wait(700);
const capped = await win.evaluate(() => ({ chips: document.querySelectorAll('.chatin .tray > *').length, note: document.querySelector('.chatin .mic-note').textContent }));
log('51 files picked', capped);
check('50 files stay in the tray and the limit is shown', capped.chips === 50 && /Up to 50 files/.test(capped.note), JSON.stringify(capped));
await shot('attach-many.png');
await win.locator('.chatin .tray > :last-child').scrollIntoViewIfNeeded();
const boxes = await win.evaluate(() => {
  const rect = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; };
  const chips = [...document.querySelectorAll('.chatin .tray > *')].map((n) => Math.round(n.getBoundingClientRect().bottom));
  return { note: rect('.chatin .mic-note'), tray: rect('.chatin .tray'), lastChip: Math.max(...chips) };
});
check('the last chip can scroll into view while the tray stays under the note', boxes.lastChip <= boxes.tray[1] && boxes.tray[0] >= boxes.note[1], JSON.stringify(boxes));
await win.evaluate(() => { let chip; while ((chip = document.querySelector('.chatin .tray > :first-child'))) chip.click(); });

/* 11. The Mac picker saves a video and the message carries its path */
const clip = path.join(out, 'attach-probe', 'ui-video.mov');
fs.writeFileSync(clip, 'video bytes');
const [videoChooser] = await Promise.all([win.waitForEvent('filechooser'), win.click('#chatComposer .attach')]);
await videoChooser.setFiles(clip);
await win.getByRole('button', { name: /^Remove ui-video\.mov/ }).last().waitFor();
state = await sent('#chatComposer');
const [videoPath] = state.picked.files;
check('the video is saved and only its path goes to the engine', videoPath.startsWith(store + path.sep) && fs.readFileSync(videoPath, 'utf8') === 'video bytes' && state.picked.images.length === 0 && state.picked.text.includes(videoPath));

/* 12. A chat from before: its files come back as the picture and the chip */
await main((_electron, [png, pdf]) => {
  globalThis.__hq.history = [{ t: 'user', text: 'Price this', files: [{ path: png, name: 'ui-probe.png' }, { path: pdf, name: 'ui-probe.pdf' }], at: Date.now() - 60000 }, { t: 'rose', text: 'On it.', at: Date.now() - 50000 }];
}, [png, pdf]);
await win.evaluate((id) => window.__rose.open(id, 'Attachment history'), '00000000-0000-4000-8000-00000000a77b');
await win.waitForTimeout(1500);
shown = await win.evaluate(() => ({ pics: [...document.querySelectorAll('#transcript .file-pic img')].map((i) => i.naturalWidth), chips: [...document.querySelectorAll('#transcript .file-chip')].map((c) => c.textContent), words: document.querySelector('#transcript .msg-user')?.textContent }));
log('history', shown);
check('a saved message shows its picture, its PDF and his words', shown.pics.length === 1 && shown.pics[0] > 0 && shown.chips.length === 1 && shown.words === 'Price this', JSON.stringify(shown));
await wait(300);
await shot('attach-history.png');

console.log(JSON.stringify({ errors }, null, 1));
await app.close();
if (errors.length) process.exitCode = 1;
