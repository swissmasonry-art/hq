// Every character's state acts, tied to what happens to its chat (2026-12-12): work while the reply streams, think
// while nothing does, wait at a card, cheer at the finish, startle at an error, sleep at its engine's limit; the
// transcript mascot and the tab and list marks follow; room emblems wait and work; an engine at its limit sleeps by
// its Plan row and on the Live map. No model call: the events come from the main process.
// Screenshots in test-output/states-*.png.
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve(process.env.HQ_SMOKE_SHOTS ?? 'test-output');
fs.mkdirSync(out, { recursive: true });
const userData = (await import('./tmp.mjs')).userData();
const app = await electron.launch({ args: ['.'], env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
await win.emulateMedia({ reducedMotion: 'no-preference' });
const emit = (channel, payload) => app.evaluate(({ BrowserWindow }, [c, p]) => BrowserWindow.getAllWindows()[0].webContents.send(c, p), [channel, payload]);
const wait = (ms) => win.waitForTimeout(ms);
const shot = (name) => win.screenshot({ path: path.join(out, `states-${name}.png`) });

// The Plan rows and the Needs list from a known reading: Codex's first window full, Gemini resting, the API credit used up.
const now = Date.now();
const engines = { codex: { at: now / 1000, seats: [{ name: 'seat1', five: 1, week: 0.2 }, { name: 'seat2', five: 0.1, week: 0.3 }] }, gemini: { status: 'quota', until: now / 1000 + 3600 },
  codex_student: { status: 'ready', remaining_credits: 2500, balance_observed_at: now / 1000, expires_at: now / 1000 + 90 * 86400 },
  perplexity: { status: 'ready', weekly_remaining_pct: 70, active: true },
  free: { main: { used: 1, cap: 10 }, small: { used: 1, cap: 10 } }, api: { spent_usd: 198, budget_usd: 198, cycle_end: '2027-01-07T00:00:00+00:00', exhausted: true } };
const attention = (items) => ({ conversations: [], items, usage: { five: 0.2, week: 0.4 }, glm: { five: { pct: 0.1 }, week: { pct: 0.2 }, at: now }, glmModel: 'glm-5.4', engines,
  // A fixed fleet reading (a model loaded on the MSI), so the Local row does not follow the live laptops.
  local: { configured: true, ready: true, selected: { label: 'MSI', role: 'lead', shortModel: 'qwen3.6', capability: 'tools', loaded: ['qwen3.6'] } } });
await app.evaluate(({ ipcMain }, data) => { ipcMain.removeHandler('attention'); ipcMain.handle('attention', () => data); }, attention([{ biz: 'home', text: 'Fix the thing', show: 'Fix the thing' }]));

const conv = '00000000-0000-4000-8000-00000057a7e5';
await win.waitForFunction(() => document.querySelectorAll('#roomSelect option').length > 0);
const biz = await win.evaluate(() => document.querySelector('#roomSelect')?.value);
await win.evaluate((id) => window.__rose.open(id, 'States'), conv);
// the greeting is still being spoken at launch: Clawd talks until it is over
await win.waitForFunction(() => window.__rose.rose().mode === 'rest', null, { timeout: 60000 });
const run = (engine, state = 'running') => emit('conv:state', { id: conv, biz, engine, state, at: Date.now(), anyRunning: state !== 'stopped' });
const end = (payload) => { emit('conv:run-end', { id: conv, stats: null, undo: null, switchTo: null, auto: false, anyRunning: false, ...payload }); return run(payload.engine ?? 'claude', 'stopped'); };

// What every character of the open chat shows right now.
const shown = () => win.evaluate(() => {
  const pick = (el) => { const p = el?.querySelector('.eng-pix, .clawd-pix'); return { pix: p?.dataset.pix ?? null, cls: p?.getAttribute('class') ?? '', shake: el?.classList.contains('oops') ?? false }; };
  const stage = document.querySelector('.clawd-stage');
  const mascot = document.querySelector('.talk .mascot.live');
  return { strip: { busy: stage.classList.contains('busy'), engine: stage.dataset.engine, state: stage.dataset.state, ...pick(stage) },
    tab: pick(document.querySelector('.tab[aria-selected="true"] .tab-eng')), mascot: { pix: mascot?.dataset.pix ?? null },
    rose: window.__rose.rose() };
});
const want = (name, got, check) => { try { check(got); } catch (err) { errors.push(`${name}: ${err.message.split('\n')[0]} :: ${JSON.stringify(got)}`); } };
const is = (a, b) => { if (a !== b) throw new Error(`expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const has = (a, b) => { if (!a.includes(b)) throw new Error(`expected "${b}" in "${a}"`); };
// At work every character plays random acts of its cast (2026-12-15), with its idle between two of them.
const { CAST } = await import('../src/renderer/sprites.js');
const busyPix = (e) => [...CAST[e].acts, CAST[e].idle, CAST[e].move, ...(e === 'claude' ? ['clawd-idle', 'clawd-wave'] : [])]; // the strip walks between acts
const busyAct = () => ['idle', ...CAST.claude.acts.map((id) => id.slice('clawd-'.length))];
const oneOf = (a, list) => { if (!list.includes(a)) throw new Error(`expected one of ${list.length} acts, got ${JSON.stringify(a)}`); };

// 1. The reply streams: everyone types (work).
await run('claude');
await emit('conv:delta', { id: conv, text: 'Reading the room first.' });
await wait(250);
let s = await shown();
want('work', s, (g) => { is(g.strip.state, 'work'); is(g.strip.busy, true); is(g.tab.pix, 'clawd-type'); has(g.tab.cls, 'working'); oneOf(g.mascot.pix, busyPix('claude')); oneOf(g.rose.act, busyAct()); is(g.rose.writing, true); });
await shot('work');

// 2. Nothing has come for a second: everyone thinks.
await wait(1100);
s = await shown();
want('think', s, (g) => { is(g.strip.state, 'think'); oneOf(g.strip.pix, busyPix('claude')); is(g.tab.pix, 'clawd-think'); oneOf(g.mascot.pix, busyPix('claude')); oneOf(g.rose.act, busyAct()); is(g.rose.writing, false); });
await shot('think');

// 3. A card waits for him: the strip and the marks raise a hand, Clawd points at it.
await emit('card:new', { cardId: 'states-card', convId: conv, kind: 'approval', title: 'Run a command', command: 'pwd' });
await run('claude', 'waiting');
await wait(300);
s = await shown();
want('wait', s, (g) => { is(g.strip.state, 'wait'); is(g.strip.pix, 'clawd-wait'); is(g.tab.pix, 'clawd-wait'); is(g.mascot.pix, 'clawd-wait'); is(g.rose.act, 'point'); });
await shot('wait');
await emit('card:gone', { cardId: 'states-card' });

// 4. Finished: the strip, the mark and the mascot cheer, then rest.
await end({ status: 'finita', note: null });
await wait(300);
s = await shown();
want('done', s, (g) => { is(g.strip.state, 'done'); is(g.strip.pix, 'clawd-cheer'); is(g.tab.pix, 'clawd-cheer'); is(g.mascot.pix, 'clawd-cheer'); });
await shot('done');
await win.waitForFunction(() => !document.querySelector('.clawd-stage').classList.contains('busy'), null, { timeout: 5000 });
await wait(150);
s = await shown();
want('rest', s, (g) => { is(g.strip.busy, false); is(g.tab.pix, 'm-claude'); has(g.tab.cls, 'pix eng-pix'); is(g.mascot.pix, 'm-claude'); });

// 5. An error: the mark shakes, everyone startles.
await run('claude');
await wait(200);
await end({ status: 'errore', note: 'The engine stopped on an error.' });
await wait(300);
s = await shown();
want('oops', s, (g) => { is(g.strip.state, 'oops'); is(g.strip.pix, 'clawd-oops'); is(g.tab.pix, 'clawd-oops'); is(g.tab.shake, true); is(g.mascot.pix, 'clawd-oops'); is(g.rose.act, 'startle'); });
await shot('oops');
await win.waitForFunction(() => !document.querySelector('.clawd-stage').classList.contains('busy'), null, { timeout: 5000 });

// 6. Out of engines at the limit: everyone sleeps until the chat moves on.
await wait(1300); // the startle is over
await run('claude');
await wait(200);
await emit('conv:run-end', { id: conv, stats: null, undo: null, status: 'errore', note: 'Claude reached its limit.', switchTo: 'glm', auto: false, anyRunning: false });
await run('claude', 'stopped');
await wait(400);
s = await shown();
want('sleep', s, (g) => { is(g.strip.state, 'sleep'); is(g.strip.pix, 'clawd-sleep'); is(g.tab.pix, 'clawd-sleep'); has(g.tab.cls, 'sleeping'); is(g.mascot.pix, 'clawd-sleep'); is(g.rose.act, 'nap'); is(g.rose.tired, true); });
await shot('sleep');
await run('glm'); // he continues on GLM: GLM's own character takes over, awake
await wait(300);
s = await shown();
// he continues on GLM: GLM's own character takes over, awake and thinking; the Claude reply it follows rests
want('wake', s, (g) => { is(g.strip.engine, 'glm'); is(g.strip.state, 'think'); oneOf(g.strip.pix, busyPix('glm')); is(g.tab.pix, 'glm-think'); has(g.tab.cls, 'working'); is(g.mascot.pix, 'm-claude'); is(g.rose.engine, 'glm'); oneOf(g.rose.sprite, busyPix('glm')); });
await end({ status: 'fermata', note: null, engine: 'glm' });
await wait(250);
s = await shown();
want('rest glm', s, (g) => { is(g.tab.pix, 'm-glm'); has(g.tab.cls, 'pix eng-pix'); });

// 7. Every other engine thinks on its own act and works on its own loop.
let previous = 'claude'; // the engine that wrote the latest reply
for (const engine of ['codex', 'gemini', 'free', 'glm']) {
  await run(engine);
  await wait(1100);
  s = await shown();
  want(`${engine} think`, s, (g) => { is(g.tab.pix, `${engine}-think`); is(g.mascot.pix, `m-${previous}`); }); // the last reply was the other engine's: it rests
  await emit('conv:delta', { id: conv, text: 'A line.' });
  await wait(250);
  s = await shown();
  want(`${engine} work`, s, (g) => { is(g.tab.pix, `${engine}-work`); oneOf(g.mascot.pix, busyPix(engine)); }); // its first word is its own reply
  await end({ status: 'fermata', note: null, engine });
  await wait(150);
  previous = engine;
}

// 8. The opening screen: an engine at its limit sleeps by its Plan row; a room's emblem waits and works.
await win.click('#home');
await wait(500);
const roomPix = () => win.evaluate(() => document.querySelector('#needsList .grp .grp-pix')?.dataset.pix ?? null);
is(await roomPix(), 'home');
const other = '00000000-0000-4000-8000-00000057a7e6';
await emit('conv:state', { id: other, biz, engine: 'claude', state: 'running', at: Date.now(), anyRunning: true });
await wait(800);
is(await roomPix(), 'home-work');
await emit('conv:state', { id: other, biz, engine: 'claude', state: 'waiting', at: Date.now(), anyRunning: true });
await win.waitForFunction(() => document.querySelector('#needsList .grp .grp-pix')?.dataset.pix === 'home-wait', null, { timeout: 4000 });
await shot('home');
await emit('conv:state', { id: other, biz, engine: 'claude', state: 'stopped', at: Date.now(), anyRunning: false });
await wait(400);
is(await roomPix(), 'home');
const usageMotion = await win.evaluate(() => [...document.querySelectorAll('#opening .plan .eng-pix')]
  .map((sprite) => [sprite.dataset.pix, getComputedStyle(sprite.firstElementChild).animationName]));
want('usage animation', usageMotion, (g) => {
  is(g[0][0], 'm-claude');
  is(g.every(([, animation]) => /^pf[2-8]$/.test(animation)), true);
});
const plan = await win.evaluate(() => [...document.querySelectorAll('#opening [data-engine-lines] .eng-pix, #opening [data-glm-line] .eng-pix')].map((p) => `${p.dataset.pix}:${p.classList.contains('sleeping')}`));
want('plan', plan, (g) => { is(g.join(' '), 'm-glm:false codex-sleep:true m-codex:false m-codex-student:false gemini-sleep:true perplexity-work:false local-work:false m-free:false clawd-sleep:true'); });
const planLinks = await win.locator('#opening .usage-link').evaluateAll((links) => links.map(({ href }) => href));
want('plan usage links', planLinks, (g) => is(g.join(' '), 'https://chatgpt.com/settings/usage https://www.perplexity.ai/account/usage'));
await win.locator('#opening .plan').screenshot({ path: path.join(out, 'states-plan.png') });

// 9. The Live map: a landing room's emblem is at work; an engine at its limit sleeps unless it has work.
await win.click('#mapOpen');
await win.waitForSelector('#mapPanel .map-engine', { timeout: 8000 });
await win.waitForTimeout(1200);
const map = await win.evaluate(() => ({
  engines: [...document.querySelectorAll('#mapPanel .map-engine')].map((n) => [n.dataset.key, n.querySelector('small').textContent, n.querySelector('.map-pix').dataset.pix]),
  rooms: [...document.querySelectorAll('#mapPanel .map-room .map-pix')].map((p) => p.dataset.pix),
}));
for (const [key, text, pix] of map.engines) {
  const engine = key.slice(2);
  if (text.includes('at work')) want(`map ${engine}`, pix, (p) => oneOf(p, CAST[engine].acts)); // a random act of its cast
  // Codex sleeps only when every seat is full; here seat 2 has room, so it rests (engineOut, 2026-12-13)
  else if (engine === 'gemini') want(`map ${engine}`, [text, pix], ([t, p]) => { is(t, 'at its limit'); is(p, `${engine}-sleep`); });
  else want(`map ${engine}`, pix, (p) => is(p, `m-${engine}`));
}
if (map.rooms.length) want('map rooms', map.rooms, (r) => r.forEach((p) => has(p, '-work')));
await shot('map');
await win.keyboard.press('Escape');

// 10. Reduce Motion: every state still reads on one still frame, nothing moves.
await win.emulateMedia({ reducedMotion: 'reduce' });
await win.evaluate((id) => window.__rose.open(id, 'States'), conv);
await run('codex');
await wait(1200);
s = await win.evaluate(() => ({ tab: document.querySelector('.tab[aria-selected="true"] .eng-pix')?.dataset.pix, tabAnim: getComputedStyle(document.querySelector('.tab[aria-selected="true"] .eng-pix .pf')).animationName,
  strip: document.querySelector('.clawd-pix')?.dataset.pix, stripAnim: getComputedStyle(document.querySelector('.clawd-pix .pf')).animationName, rose: window.__rose.rose() }));
want('reduced', s, (g) => { is(g.tab, 'codex-think'); is(g.tabAnim, 'none'); is(g.strip, 'codex-think'); is(g.stripAnim, 'none'); is(g.rose.reduced, true); });
await end({ status: 'errore', note: 'Stopped on an error.', engine: 'codex' });
await wait(300);
s = await win.evaluate(() => ({ shake: getComputedStyle(document.querySelector('.tab[aria-selected="true"] .tab-eng')).animationName, rose: window.__rose.rose().act }));
want('reduced error', s, (g) => { is(g.shake, 'none'); });
await win.emulateMedia({ reducedMotion: 'no-preference' });

// 11. Nobody can see the window: every animation holds still.
await win.evaluate(() => document.querySelector('.tab[aria-selected="true"]').scrollIntoView());
await run('free');
await emit('conv:delta', { id: conv, text: 'x' });
await win.waitForFunction(() => document.querySelector('.tab[aria-selected="true"] .eng-pix')?.classList.contains('working'), null, { timeout: 4000 });
await emit('window:visible', false);
await wait(200);
s = await win.evaluate(() => ({ asleep: document.documentElement.classList.contains('asleep'), play: getComputedStyle(document.querySelector('.tab[aria-selected="true"] .eng-pix .pf')).animationPlayState, strip: document.querySelector('.clawd-pix') ? getComputedStyle(document.querySelector('.clawd-pix .pf')).animationPlayState : null }));
want('asleep', s, (g) => { is(g.asleep, true); is(g.play, 'paused'); is(g.strip, 'paused'); });
await emit('window:visible', true);
await end({ status: 'fermata', note: null, engine: 'free' });

console.log(JSON.stringify({ plan, map, errors }, null, 1));
if (errors.length) process.exitCode = 1;
await app.close();
