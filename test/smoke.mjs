// Smoke run: launches the app on a throwaway userData, saves screenshots, prints page errors. No model call.
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('test-output');
const shots = process.env.HQ_SMOKE_SHOTS ?? out;
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(shots, { recursive: true });
const userData = (await import('./tmp.mjs')).userData(); // a fresh profile; day-old ones are cleared
const app = await electron.launch({ ...(process.env.HQ_APP ? { executablePath: process.env.HQ_APP, args: [] } : { args: ['.'] }), env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, HQ_TEST_SWITCHES: process.env.HQ_TEST_SWITCHES ?? '', TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
const debug = () => win.evaluate(() => window.__rose.rose());
const shot = (name) => win.screenshot({ path: path.join(shots, name) });
await win.emulateMedia({ reducedMotion: 'no-preference' });
const homeTricks = ['juggle', 'read', 'skate', 'type', 'chase', 'dance'];
await win.evaluate(async (tricks) => {
  const random = Math.random;
  Math.random = () => 0.38; // favor a trick with props in the screenshot
  try {
    for (let i = 0; i < 160 && !tricks.includes(window.__rose?.rose().act); i++) await new Promise((resolve) => setTimeout(resolve, 100));
  } finally { Math.random = random; }
}, homeTricks);
const home = await debug();
await shot('home.png');
if (!homeTricks.includes(home.act)) errors.push(`idle trick did not start: ${JSON.stringify(home)}`);
if (home.engine !== 'claude' || !home.sprite.startsWith('clawd-')) errors.push(`Claude centerpiece: ${JSON.stringify(home)}`);
const rooms = await win.$$eval('#roomSelect option', (o) => o.map((x) => x.textContent));
const engines = await win.$$eval('.engine', (b) => b.map((x) => `${x.textContent}:${x.getAttribute('aria-checked')}`));
// Engine switch: Codex sweeps blue, GLM rings teal, Gemini glints a star, Free sheds seeds, each cue ends by itself; reduced motion shows only the steady pill.
const pick = (e, wait = 0) => win.evaluate(async ([e, wait]) => {
  const pill = document.querySelector(`.engine[data-engine="${e}"]`);
  pill.click();
  const during = pill.classList.contains(`fx-${e}`);
  for (const t0 = performance.now(); performance.now() - t0 < wait && pill.classList.contains(`fx-${e}`);) await new Promise((r) => setTimeout(r, 50)); // the cue's end can lag on a busy renderer
  return { during, after: pill.classList.contains(`fx-${e}`), bg: getComputedStyle(pill).backgroundColor, theme: document.documentElement.dataset.engine, label: document.querySelector('.effort')?.textContent, glmLine: document.querySelector('[data-glm-line] .u-more')?.textContent, glmPix: Boolean(document.querySelector('[data-glm-line] .eng-pix')) };
}, [e, wait]);
const codexFx = await pick('codex', 2500);
const glmFx = await pick('glm', 2500);
await win.screenshot({ path: path.join(out, 'home-glm.png') });
const geminiFx = await pick('gemini', 2500);
await win.screenshot({ path: path.join(out, 'home-gemini.png') });
const perplexityFx = await pick('perplexity', 2500);
if (!perplexityFx.during || perplexityFx.after || perplexityFx.label !== 'Perplexity · Computer') errors.push('Perplexity pill cue');
const freeFx = await pick('free', 2500);
await win.waitForTimeout(1200);
const freeAccent = await win.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
await win.screenshot({ path: path.join(out, 'home-free.png') });
await win.emulateMedia({ reducedMotion: 'reduce' });
await pick('claude');
const calm = await debug();
await win.waitForTimeout(450);
const calmLater = await debug();
if (calm.act !== 'idle' || !calm.reduced || calm.frames !== calmLater.frames) errors.push(`reduced motion: ${JSON.stringify({ calm, calmLater })}`);
const glmStill = await pick('glm');
await pick('claude');
await win.emulateMedia({ reducedMotion: 'no-preference' });
const fx = { codexFx, glmFx, geminiFx, freeFx, glmStill };
if (!(codexFx.during && !codexFx.after && glmFx.during && !glmFx.after && geminiFx.during && !geminiFx.after && freeFx.during && !freeFx.after && !glmStill.during)) errors.push(`switch cue: ${JSON.stringify(fx)}`);
if (geminiFx.label !== 'Gemini · AI Pro') errors.push(`Gemini pill: ${JSON.stringify(geminiFx)}`);
// The whole UI takes the engine's colour: the root carries the engine, the picked pill is a tint of it, and the accent lands on it.
const themed = [['codex', codexFx], ['glm', glmFx], ['gemini', geminiFx], ['free', freeFx]].filter(([e, f]) => f.theme !== e || /rgba\(0, 0, 0, 0\)|transparent/.test(f.bg));
if (themed.length || freeAccent !== 'rgb(127, 214, 168)') errors.push(`engine colours: ${JSON.stringify(themed)} free accent ${freeAccent}`);
if (!/^GLM · glm-/.test(glmFx.label ?? '')) errors.push(`model label: ${glmFx.label}`);
// Unknown must never read 0%; a real reading of 0% names its time.
if (!glmFx.glmPix) errors.push('GLM usage line: no GLM character');
if (!/^ ?GLM · /.test(glmFx.glmLine ?? '') || !/(?:resets .*E[DS]T|reset unavailable)/.test(glmFx.glmLine)) errors.push(`GLM usage line: ${glmFx.glmLine}`);
// Every engine draws its own sprite on the shared canvas and rotates through its own idle tricks.
const forms = {};
for (const engine of ['codex', 'glm', 'gemini', 'perplexity', 'free']) {
  await pick(engine);
  const first = await debug();
  if (first.engine !== engine || first.sprite !== `m-${engine}`) errors.push(`Wrong centerpiece: ${JSON.stringify(first)}`);
  await win.waitForFunction((engine) => window.__rose.rose().sprite.startsWith(`${engine}-`), engine);
  const trick = await debug();
  if (trick.frames <= first.frames) errors.push(`No moving frames for ${engine}`);
  forms[engine] = trick.sprite;
  await shot(`centerpiece-${engine}.png`);
}
await pick('claude');
const returned = await debug();
if (returned.engine !== 'claude' || !returned.sprite.startsWith('clawd-')) errors.push(`Return to Clawd: ${JSON.stringify(returned)}`);
await shot('switch-back-claude.png');
await win.click('#newConv');

// One chat, driven by the events the engine sends: Claude hands work to GLM (card + companion), hits its limit
// (Continue on GLM), and moves to GLM (divider, pill, jellyfish). No model call: the events come from the main process.
const conv = '00000000-0000-4000-8000-00000000beef';
await win.evaluate((id) => window.__rose.open(id, 'Smoke switch'), conv);
await win.waitForTimeout(600);
const emit = (channel, payload) => app.evaluate(({ BrowserWindow }, [c, p]) => BrowserWindow.getAllWindows()[0].webContents.send(c, p), [channel, payload]);
const biz = await win.evaluate(() => document.querySelector('#roomSelect')?.value);
await emit('conv:state', { id: conv, biz, engine: 'claude', state: 'running', at: Date.now(), anyRunning: true });
await emit('conv:delta', { id: conv, text: "I'll read the README and check how the pieces fit together." });
await emit('conv:chip', { id: conv, toolId: 'smoke-t1', label: 'GLM is working on: Summarize the README', waiting: true, delegate: 'glm' });
await win.waitForTimeout(750);
const chatting = await debug();
if (!['type', 'think'].includes(chatting.act) && chatting.mode !== 'think') errors.push(`working pose: ${JSON.stringify(chatting)}`); // since 32c9b19 a working character plays random acts
if (chatting.side !== 1 || chatting.x <= home.x) errors.push(`Clawd did not move to the chat side: ${JSON.stringify(chatting)}`);
await shot('chat.png');
const working = await win.evaluate(() => ({ card: document.querySelector('.chip.delegate[data-engine="glm"]')?.textContent, comp: window.__rose.rose().companion, scene: window.__rose.rose().scene, on: window.__rose.rose().companionOn }));
await win.screenshot({ path: path.join(out, 'chat-delegate.png') });
await emit('window:visible', false);
await win.waitForTimeout(100);
const paused = await debug();
await win.waitForTimeout(450);
if (paused.active || paused.frames !== (await debug()).frames) errors.push(`Clawd animates with the window hidden: ${JSON.stringify(paused)}`);
await emit('window:visible', true);
await emit('card:new', { cardId: 'smoke-card', convId: conv, kind: 'approval', title: 'Run a command', command: 'pwd' });
await win.waitForFunction(() => window.__rose.rose().act === 'point');
await emit('card:gone', { cardId: 'smoke-card' });
await emit('speak', true);
await win.waitForFunction(() => window.__rose.rose().act === 'talk');
await emit('speak', false);
await emit('conv:chip-update', { id: conv, toolId: 'smoke-t1', label: 'GLM worked on: Summarize the README', result: 'Three risks: none found.' });
await emit('conv:run-end', { id: conv, status: 'errore', note: 'Claude reached its limit.', switchTo: 'glm', auto: false, anyRunning: false });
await win.waitForTimeout(300);
const ended = await win.evaluate(() => ({ card: document.querySelector('.chip.delegate[data-engine="glm"]')?.textContent, result: document.querySelector('.delegate-result summary')?.textContent, on: window.__rose.rose().companionOn, cont: document.querySelector('.continue-btn')?.textContent }));
await emit('conv:state', { id: conv, biz, engine: 'glm', state: 'running', at: Date.now(), anyRunning: true });
await win.waitForTimeout(300);
const moved = await win.evaluate(() => ({ divider: document.querySelector('.engine-divider[data-engine="glm"]')?.textContent, pill: document.querySelector('#chatComposer')?.closest('form, div')?.parentElement?.querySelector('.engine[aria-checked="true"]')?.dataset.engine ?? document.querySelector('.engine[aria-checked="true"]')?.dataset.engine, form: window.__rose.rose().engine }));
await win.screenshot({ path: path.join(out, 'chat-switch.png') });
// Any engine can lead. Two calls to GLM keep one character on the stage until both have returned.
await emit('conv:state', { id: conv, biz, engine: 'codex', state: 'running', at: Date.now(), anyRunning: true });
const call = (toolId, delegate) => emit('conv:chip', { id: conv, toolId, delegate, label: 'Working', waiting: true });
await call('smoke-t1', 'glm'); // command ids can restart at the next Codex turn
await call('team-glm-2', 'glm');
await call('team-free', 'free');
await win.waitForFunction(() => window.__rose.rose().helpers.join(',') === 'glm,free');
await emit('conv:chip-update', { id: conv, toolId: 'smoke-t1', label: 'Finished the new task' });
const marks = await win.locator('.chip.delegate[data-engine="glm"] .delegate-label').allTextContents();
if (!marks[0]?.startsWith('GLM worked on') || marks[1] !== 'Finished the new task') errors.push(`Delegate result attached to the wrong turn: ${JSON.stringify(marks)}`);
const squad = await debug();
if (squad.helpers.join(',') !== 'glm,free' || squad.scene !== 'bubble-scanner') errors.push(`Codex team: ${JSON.stringify(squad)}`);
await shot('team-codex-glm-free.png');
await win.emulateMedia({ reducedMotion: 'reduce' });
await win.waitForFunction(() => window.__rose.rose().reduced);
await win.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const pictured = await debug();
await win.waitForTimeout(250);
if (!pictured.scene || pictured.frames !== (await debug()).frames) errors.push('Reduce Motion did not hold the team scene');
await win.emulateMedia({ reducedMotion: 'no-preference' });
await emit('conv:run-end', { id: conv, status: 'fermata', note: null, anyRunning: false });
await win.waitForFunction(() => !window.__rose.rose().companionOn);
const chat = { working, ended, moved };
if (!/GLM is working on: Summarize/.test(working.card ?? '') || working.comp !== 'glm' || working.scene !== 'ink-stamp' || !working.on) errors.push(`delegate card: ${JSON.stringify(working)}`);
if (!/GLM worked on/.test(ended.card ?? '') || ended.result !== 'Result' || ended.on === true || ended.cont !== 'Continue on GLM') errors.push(`after the job: ${JSON.stringify(ended)}`);
if (!/Continued on GLM/.test(moved.divider ?? '') || moved.pill !== 'glm' || moved.form !== 'glm') errors.push(`switch: ${JSON.stringify(moved)}`);
console.log(JSON.stringify({ rooms, engines, fx, forms, chat, perm: await win.textContent('#permLabel'), errors }, null, 1));
if (errors.length) process.exitCode = 1;
await app.close();
