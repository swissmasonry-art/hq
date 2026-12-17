// The fixes of the 2026-12-12 bug hunt, each one shown in the window (hqapp-review/renderer.json). No model call: the
// Mac's answers and its events come from this test.
//  1. search hits do not survive a room switch;   2. the list and the strip keep their nodes while characters change
//  state (a name being typed survives), and a rename reaches the strip;   3. the state box follows the chat on screen;
//  4. an existing chat keeps the engine the Mac has it on; a send whose run is already over is not marked running,
//  and his words sit above what that run left;   5. a chat that ran elsewhere is not drawn twice, a reply still
//  streaming goes on;   6. a default-no card does not take the keys out of a sentence he is typing;
//  7. Esc closes the new-tab menu;   8. Automations keeps the job being typed;   9. a terminal pushed off the strip
//  by the cap is closed;   10. "New with summary" that was not sent leaves nothing armed.
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('test-output');
fs.mkdirSync(out, { recursive: true });
const userData = (await import('./tmp.mjs')).userData();
const app = await electron.launch({ args: ['.'], env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
const errors = [];
const results = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
const emit = (channel, payload) => app.evaluate(({ BrowserWindow }, [c, p]) => BrowserWindow.getAllWindows()[0].webContents.send(c, p), [channel, payload]);
const wait = (ms) => win.waitForTimeout(ms);
const check = (name, ok, detail) => results.push({ name, ok: Boolean(ok), ...(ok ? {} : { detail }) });
const count = (text, word) => text.split(word).length - 1;
const shown = () => win.evaluate(() => document.querySelector('#transcript').innerText);

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [A, B, C, D, E] = [id(1), id(2), id(3), id(4), id(17)]; // E is in no list: the window never learns its engine
const history = {};
// The Mac's answers, from this test: a list with one GLM chat, a search that finds it, a rename that works, and a send
// that refuses (spy) or answers after its run already ended (dead), as an engine that cannot start does.
await app.evaluate(({ ipcMain, BrowserWindow }, ids) => {
  const f = globalThis.__fix = { sends: [], renames: [], answers: [], termCloses: [], mode: 'spy', title: 'HQ-TEST-MARKER found', history: {}, ids };
  const item = (id, title) => ({ id, biz: 'home', title, at: Date.now() - 60000, state: 'stopped', engine: 'glm' });
  for (const channel of ['conv:list', 'conv:search', 'conv:history', 'conv:menu', 'conv:rename', 'conv:send', 'card:answer', 'term:close']) ipcMain.removeHandler(channel);
  ipcMain.handle('conv:list', (e, biz) => ({ items: biz === 'home' ? [item(ids[0], f.title), item(ids[1], 'HQ-TEST-MARKER second')] : [], more: false }));
  ipcMain.handle('conv:search', () => [item(ids[0], f.title)]);
  ipcMain.handle('conv:history', (e, id) => f.history[id] ?? []);
  ipcMain.handle('conv:menu', () => 'rename');
  ipcMain.handle('conv:rename', (e, p) => { f.renames.push(p); f.title = p.title; return { ok: true }; });
  ipcMain.handle('conv:send', (e, p) => {
    f.sends.push({ id: p.id, engine: p.engine ?? null, text: p.text });
    if (f.mode !== 'dead') return { ok: false, note: 'HQ-TEST-MARKER not sent.' };
    const wc = BrowserWindow.getAllWindows()[0].webContents; // inside the send, before its answer: as an engine that cannot start
    wc.send('conv:run-end', { id: p.id, status: 'errore', undo: null, stats: null, note: 'The engine does not start on this Mac.', switchTo: null, auto: false, anyRunning: false });
    wc.send('conv:state', { id: p.id, biz: p.biz, engine: p.engine ?? 'claude', title: 'HQ-TEST-MARKER', state: 'stopped', at: Date.now(), anyRunning: false });
    return { ok: true, id: p.id, files: [] };
  });
  ipcMain.handle('card:answer', (e, p) => { f.answers.push(p); return { ok: true }; });
  ipcMain.handle('term:close', (e, id) => { f.termCloses.push(id); return { ok: true }; }); // recorded only: the test instance's shell ends with the app
}, [A, B, C, D]);
const put = (patch) => app.evaluate((_, p) => Object.assign(globalThis.__fix, p), patch);
const got = (key) => app.evaluate((_, k) => globalThis.__fix[k], key);
const live = (id, engine, st) => emit('conv:state', { id, biz: 'home', engine, title: 'HQ-TEST-MARKER', state: st, at: Date.now(), anyRunning: st !== 'stopped' });
const over = (id, note = null) => { emit('conv:run-end', { id, status: 'finita', undo: null, stats: null, note, switchTo: null, auto: false, anyRunning: false }); };
const chip = (conv, toolId, wait, done) => { emit('conv:chip', { id: conv, toolId, label: wait, waiting: true }); emit('conv:chip-update', { id: conv, toolId, label: done }); };

await win.waitForFunction(() => document.querySelectorAll('#roomSelect option').length > 0);
const home = await win.evaluate(() => document.querySelector('#roomSelect').value);
const other = await win.evaluate(() => [...document.querySelectorAll('#roomSelect option')].map((o) => o.value).find((v) => v !== document.querySelector('#roomSelect').value) ?? null);

// 1. Search hits belong to the room they were typed in.
await win.click('#home');
await win.fill('#convSearch', 'marker');
await win.waitForSelector(`#convList .conv[data-conv="${A}"]`, { timeout: 8000 });
if (other) {
  await win.selectOption('#roomSelect', other);
  await wait(800);
  const after = await win.evaluate((id) => ({ search: document.querySelector('#convSearch').value, hits: document.querySelectorAll(`#convList .conv[data-conv="${id}"]`).length }), A);
  check('a room switch drops the old room\'s search hits', after.search === '' && after.hits === 0, after);
  await win.selectOption('#roomSelect', home);
  await win.waitForSelector(`#convList .conv[data-conv="${A}"]`, { timeout: 8000 });
} else results.push({ name: 'a room switch drops the old room\'s search hits', ok: false, detail: 'this profile has one room only' });

// 2. The strip and the list keep their nodes; a rename box survives a work/think flip and reaches the strip.
await win.evaluate(([id, t]) => window.__rose.open(id, t), [A, 'HQ-TEST-MARKER found']);
await win.waitForSelector(`#tabs .tab[data-conv="${A}"]`);
await win.evaluate(([id, t]) => window.__rose.open(id, t), [B, 'HQ-TEST-MARKER second']);
await win.waitForSelector(`#tabs .tab[data-conv="${B}"]`);
await win.click('#home');
await win.waitForSelector(`#convList .conv[data-conv="${A}"]`);
await win.click(`#convList .conv[data-conv="${A}"]`, { button: 'right' });
await win.waitForSelector('#convList .conv-rename'); // A's row is the box now; the other chat keeps working meanwhile
live(B, 'glm', 'running');
await wait(400);
await win.evaluate(() => { for (const n of document.querySelectorAll('#convList .conv, #tabs .tab, #convList .conv-rename')) n.dataset.marked = '1'; });
await wait(1300);
const kept = await win.evaluate((id) => ({
  box: document.querySelector('#convList .conv-rename')?.dataset.marked === '1', row: document.querySelector(`#convList .conv[data-conv="${id}"]`)?.dataset.marked === '1',
  tabs: [...document.querySelectorAll('#tabs .tab')].every((t) => t.dataset.marked === '1'),
  list: document.querySelector(`#convList .conv[data-conv="${id}"] .tab-eng`)?.dataset.state, strip: document.querySelector(`#tabs .tab[data-conv="${id}"] .tab-eng`)?.dataset.state,
  pix: document.querySelector(`#convList .conv[data-conv="${id}"] .tab-eng .eng-pix`)?.dataset.pix, stripPix: document.querySelector(`#tabs .tab[data-conv="${id}"] .tab-eng .eng-pix`)?.dataset.pix,
}), B);
check('a name being typed survives a think flip; list, strip and box are the same nodes', kept.box && kept.row && kept.tabs && kept.list === 'think' && kept.strip === 'think' && kept.pix === 'glm-think' && kept.stripPix === 'glm-think', kept);
emit('conv:delta', { id: B, text: 'words' });
await wait(400);
const back = await win.evaluate((id) => [document.querySelector(`#convList .conv[data-conv="${id}"] .tab-eng`)?.dataset.state, document.querySelector('#convList .conv-rename')?.dataset.marked], B);
check('back to work on the next word, the box still there', back[0] === 'work' && back[1] === '1', back);
over(B);
live(B, 'glm', 'stopped');
await win.fill('#convList .conv-rename', 'HQ-TEST-MARKER renamed');
await win.press('#convList .conv-rename', 'Enter');
await win.waitForFunction(() => document.querySelector('#tabs .tab .tab-title')?.textContent === 'HQ-TEST-MARKER renamed', null, { timeout: 5000 }).catch(() => {});
check('a rename reaches the strip', (await win.evaluate((id) => document.querySelector(`#tabs .tab[data-conv="${id}"] .tab-title`)?.textContent, A)) === 'HQ-TEST-MARKER renamed', await got('renames'));
over(A);
live(A, 'glm', 'stopped');

// 3. The state box follows the chat on screen, not the last word of any chat.
await win.click(`#tabs .tab[data-conv="${A}"] .tab-open`);
live(A, 'glm', 'running');
await wait(1400);
emit('conv:delta', { id: B, text: 'another chat is writing' });
await wait(550);
const stateNow = await win.evaluate(() => document.querySelector('#stateNow').textContent);
check('the state box follows the chat on screen', stateNow === 'Thinking', { stateNow });
over(A);
live(A, 'glm', 'stopped');

// 4. The engine of an existing chat; a send whose run is already over.
await win.evaluate(([id, t]) => window.__rose.open(id, t), [E, 'HQ-TEST-MARKER unknown']);
await win.waitForSelector(`#tabs .tab[data-conv="${E}"]`);
const say = async (text) => { await win.fill('#chatComposer textarea', text); await win.press('#chatComposer textarea', 'Enter'); await wait(500); };
await say('hello from the chat the window never learned');
let sent = (await got('sends')).at(-1);
check('a chat the window never learned keeps the Mac\'s engine (none is forced)', sent?.id === E && sent.engine === null, sent);
await win.click(`#tabs .tab[data-conv="${A}"] .tab-open`);
await say('hello from the GLM chat');
sent = (await got('sends')).at(-1);
check('a chat whose engine the window knows sends it', sent?.id === A && sent.engine === 'glm', sent);
await win.click(`#tabs .tab[data-conv="${B}"] .tab-open`);
await put({ mode: 'dead' });
await win.click(`#tabs .tab[data-conv="${B}"] .tab-open`);
await say('my words');
const dead = await win.evaluate(() => ({
  mark: document.querySelector('.tab[aria-selected="true"] .tab-eng')?.dataset.state, now: document.querySelector('#stateNow').textContent,
  stop: document.querySelector('#chatComposer .send').classList.contains('stop'),
  order: [...document.querySelector('#transcript').children].findLastIndex((n) => n.matches('.me')) < [...document.querySelector('#transcript').children].findLastIndex((n) => n.querySelector('.msg-note')),
}));
check('a run that ended inside the send leaves the chat at rest', !dead.stop && !/Thinking|Writing/.test(dead.now) && dead.mark !== 'work' && dead.mark !== 'think', dead);
const deadText = await shown();
await wait(1800); // the startle is a flash, not a state
check('the chat rests after it', (await win.evaluate(() => document.querySelector('.tab[aria-selected="true"] .tab-eng')?.dataset.state)) === 'idle');
check('his words sit above the note that run left', dead.order && count(deadText, 'my words') === 1 && count(deadText, 'does not start') === 1, deadText.slice(-200));
await put({ mode: 'spy' });

// 5. A chat that ran elsewhere is not drawn twice; a reply still streaming goes on.
history[C] = [{ t: 'user', text: 'HQ-TEST-MARKER twice', at: 1 }, { t: 'chip', label: 'Read notes.md', at: 2 }, { t: 'rose', text: 'Done once.', at: 3 }];
history[D] = [{ t: 'user', text: 'HQ-TEST-MARKER stream', at: 1 }, { t: 'chip', label: 'Read a.md', at: 2 }, { t: 'rose', text: 'Part one ', at: 3 }];
await put({ history });
chip(C, 'c1', 'Reading notes.md', 'Read notes.md');
emit('conv:message-start', { id: C });
emit('conv:delta', { id: C, text: 'Done once.' });
over(C, 'All set.');
chip(D, 'd1', 'Reading a.md', 'Read a.md');
emit('conv:message-start', { id: D });
emit('conv:delta', { id: D, text: 'Part one ' });
live(D, 'claude', 'running');
await win.evaluate(([id, t]) => window.__rose.open(id, t), [C, 'HQ-TEST-MARKER elsewhere']);
await wait(600);
const twice = await shown();
const once = [count(twice, 'HQ-TEST-MARKER twice'), count(twice, 'notes.md'), count(twice, 'Done once.'), count(twice, 'All set.')]; // a chip's label breaks lines: counted by its file
check('a chat that ran elsewhere is drawn once', once.every((n) => n === 1), once);
await win.evaluate(([id, t]) => window.__rose.open(id, t), [D, 'HQ-TEST-MARKER streaming']);
await wait(500);
emit('conv:delta', { id: D, text: 'Part two' });
await wait(400);
const stream = await shown();
check('a reply still streaming goes on in its own bubble', count(stream, 'Part one Part two') === 1 && count(stream, 'a.md') === 1 && count(stream, 'Part one') === 1, stream.slice(0, 300));

// 6. A default-no card does not take the keys out of a sentence he is typing; with his hands elsewhere it takes Deny.
const card = (cardId) => ({ cardId, convId: D, biz: 'home', kind: 'approval', title: 'Run a command', what: 'Test command', where: '~', command: 'echo one', full: 'echo one', defaultToNo: true });
await win.fill('#chatComposer textarea', 'a sentence I am typing');
emit('card:new', card('k1'));
await wait(400);
const typing = await win.evaluate(() => document.activeElement?.closest('form')?.id);
check('a default-no card leaves a sentence he is typing alone', typing === 'chatComposer', { typing });
await win.click('#band .no');
emit('card:gone', { cardId: 'k1', convId: D });
await win.evaluate(() => document.activeElement?.blur());
emit('card:new', card('k2'));
await wait(400);
check('with his hands elsewhere the card takes Deny', await win.evaluate(() => document.activeElement?.classList.contains('no')));
await win.click('#band .no');
emit('card:gone', { cardId: 'k2', convId: D });

// 7. Esc closes the new-tab menu.
await win.click('#tabs .tab-new');
await win.waitForSelector('#newMenu:not([hidden])');
await win.keyboard.press('Escape');
await wait(200);
check('Esc closes the new-tab menu', await win.evaluate(() => document.querySelector('#newMenu').hidden));

// 8. Automations keeps the job being typed through a refresh.
await win.click('#autoOpen');
await win.waitForSelector('#autoAdd');
await win.fill('#autoAdd input[aria-label="Job name"]', 'HQ-TEST-MARKER job');
await win.evaluate(() => { document.querySelector('#autoAdd').dataset.marked = '1'; document.activeElement?.blur(); });
emit('auto:changed', {});
await wait(900);
const job = await win.evaluate(() => ({ text: document.querySelector('#autoAdd input[aria-label="Job name"]')?.value, same: document.querySelector('#autoAdd')?.dataset.marked === '1' }));
check('Automations keeps the job being typed', job.text === 'HQ-TEST-MARKER job' && job.same, job);
await win.click('#autoPanel .auto-head button');

// 9. A terminal pushed off the strip by the cap is closed with its tab.
await win.click('#tabs .tab-new');
await win.click('#newMenu .new-item:nth-of-type(2)'); // the first terminal kind
await win.waitForSelector('#termHost .xterm', { timeout: 15000 });
const termTab = await win.evaluate(() => document.querySelector('#tabs .tab.is-term')?.dataset.conv);
for (let i = 5; i <= 11; i++) await win.evaluate(([id, t]) => window.__rose.open(id, t), [id(i), `Chat ${i}`]);
await wait(400);
const full = await win.evaluate(() => ({ tabs: document.querySelectorAll('#tabs .tab').length, terms: document.querySelectorAll('#tabs .tab.is-term').length, views: document.querySelectorAll('#termHost .xterm').length }));
check('a full strip keeps its terminal', full.tabs === 12 && full.terms === 1 && full.views === 1 && (await got('termCloses')).length === 0, { ...full, closes: await got('termCloses') });
for (let i = 12; i <= 16; i++) await win.evaluate(([id, t]) => window.__rose.open(id, t), [id(i), `Chat ${i}`]);
await wait(500);
const cap = await win.evaluate((term) => ({ tabs: document.querySelectorAll('#tabs .tab').length, terms: document.querySelectorAll('#tabs .tab.is-term').length, views: document.querySelectorAll('#termHost .xterm').length, gone: !document.querySelector(`#tabs .tab[data-conv="${term}"]`) }), termTab);
const closes = await got('termCloses');
check('a terminal pushed off the strip by the cap is closed', Boolean(termTab) && cap.tabs === 12 && cap.terms === 0 && cap.views === 0 && cap.gone && closes.length === 1 && closes[0] === termTab, { ...cap, termTab, closes });

// 10. "New with summary" that was not sent leaves nothing armed.
const L = id(16);
emit('conv:context', { id: L, pct: 95 });
await win.waitForSelector('#ctxNote button.ghost', { state: 'visible', timeout: 5000 });
await win.click('#ctxNote button.ghost');
await wait(500);
emit('conv:message-start', { id: L });
emit('conv:delta', { id: L, text: 'A reply that could be summarized.' });
over(L);
await wait(500);
const armed = await win.evaluate((id) => ({ on: document.querySelector('.tab[aria-selected="true"]')?.dataset.conv === id, field: document.querySelector('#chatComposer textarea').value }), L);
check('"New with summary" that was not sent arms nothing', armed.on && !/Picking up/.test(armed.field), { on: armed.on, field: armed.field.slice(0, 60) });

// 11. A note from the Mac itself (background agents ended by a change of settings) lands in its chat.
emit('conv:note', { id: L, text: 'HQ-TEST-MARKER a note from the Mac' });
await wait(300);
check('a note from the Mac lands in its chat', count(await shown(), 'a note from the Mac') === 1);

await win.screenshot({ path: path.join(out, 'fixes.png') });
console.log(JSON.stringify({ results, errors }, null, 1));
await app.close();
process.exit(results.some((r) => !r.ok) || errors.length ? 1 : 0);
