// The phone page's characters do what their chats do, against a LOCAL relay (wrangler dev on 127.0.0.1:8791, nothing
// deployed) and a pretend Mac in this process: no engine, no tokens. Mobile Chromium at 390x844 with a fake microphone.
//  1. Home: the Needs row's room emblem raises its mark while that chat waits on him;
//  2. a run: the strip and the header badge type while words come and think in a quiet stretch ("Thinking…");
//  3. the finish: a short cheer, then rest;   4. an error: the startle and one shake of the mark;
//  5. a limit: asleep, "At its limit", and Continue wakes the chat on the next engine (the Mac gets the call);
//  6. the drawer: a Codex chat running elsewhere types, then thinks; the Plan rows dim what is spent;
//  7. a delegate chip's character works, cheers, rests;   8. a card stays until the Mac has taken its answer, and
//  dictated words that could not be sent come back to the box;   9. hands-free: a turn that goes on by itself on the
//  next engine is spoken to the end;   10. Reduce Motion: still frames.
// Needs phone/node_modules (wrangler). Exit code 1 on a failed check. Screens in test-output/phone-states-*.png.
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { keyOf, open, seal, tokenOf } from '../src/main/seal.js';

const out = path.resolve('test-output');
fs.mkdirSync(out, { recursive: true });
const RELAY = 'http://127.0.0.1:8791';
const SECRET = 'statstatstatstatstatstatstatstatstatstat123';
const PIN = 'abcdefgh';
const A = '66666666-6666-4666-8666-666666666661'; // Claude, Home
const B = '66666666-6666-4666-8666-666666666662'; // Codex, Home
const C = '66666666-6666-4666-8666-666666666663'; // GLM, Nightlife
let cards = [{ cardId: 's1', convId: A, biz: 'home', kind: 'tool', title: 'Wants to edit a file', what: 'Edits notes.md', where: '~', file: 'notes.md', preview: 'Hook: the bar is full…' }];
const usage = { five: 0.42, week: 0.63 };
const glm = { five: { pct: 0.04, resetsAt: Date.now() + 3600e3 }, week: { pct: 0.11, resetsAt: Date.now() + 86400e3 }, at: Date.now() };
// bin/engine-usage as the Mac sends it: Codex seat 1 full, Gemini out of quota, the free tokens barely used, the API credit used up
const engines = { codex: { at: Date.now() / 1000, seats: [{ name: 'seat1', five: 1, week: 0.4 }, { name: 'seat2', five: 0.2, week: 0.3 }] }, gemini: { until: (Date.now() + 3600e3) / 1000 }, free: { main: { used: 100000, cap: 900000 }, small: { used: 0, cap: 9500000 } }, api: { exhausted: true, spent_usd: 200, budget_usd: 200, cycle_end: new Date().toISOString() } };
const lists = {
  home: [{ id: A, biz: 'home', title: 'HQ-TEST-MARKER states', at: Date.now() - 6e5, state: 'stopped', engine: 'claude' }, { id: B, biz: 'home', title: 'HQ-TEST-MARKER codex', at: Date.now() - 9e5, state: 'stopped', engine: 'codex' }],
  nightlife: [{ id: C, biz: 'nightlife', title: 'HQ-TEST-MARKER glm', at: Date.now() - 3e6, state: 'stopped', engine: 'glm' }],
};
const att = () => ({ conversations: cards.length ? [{ id: A, biz: 'home', title: 'HQ-TEST-MARKER states', reason: 'Has a question for you' }] : [], usage, glm, engines });
const calls = { cont: [], said: [], answers: [], sends: [] };
let snapshotLive = [];
const flags = { answerOk: true, failSend: false }; // what the pretend Mac does with an answer and a send

const relay = spawn('node_modules/.bin/wrangler', ['dev', '--port', '8791', '--ip', '127.0.0.1'], { cwd: path.resolve('phone'), stdio: 'ignore', detached: true });
// Its own process group, ended on any exit: a failed check must not leave the relay holding the port.
const stopRelay = () => { try { process.kill(-relay.pid, 'SIGTERM'); } catch { /* already gone */ } };
process.on('exit', stopRelay);
for (let i = 0; i < 60; i++) { try { if ((await fetch(RELAY)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 500)); }

const key = await keyOf(SECRET, PIN);
const seen = new Map();
const started = Date.now();
const ws = new WebSocket(`${RELAY.replace(/^http/, 'ws')}/ws?role=mac&t=${await tokenOf(SECRET)}`);
const post = async (data) => ws.send(await seal(key, data, 'mac'));
const ev = (e, p) => post({ e, p });
const run = (state, engine) => ev('conv:state', { id: A, state, engine }); // the open chat's own state
const handlers = {
  snapshot: () => ({ businesses: [{ id: 'home', name: 'Home' }, { id: 'nightlife', name: 'Nightlife' }], business: 'home', usage, attention: att(), cards, live: snapshotLive, health: [], caps: ['glm', 'gemini'] }),
  attention: att,
  list: (biz) => ({ items: lists[biz] ?? [] }),
  history: () => [{ t: 'user', text: 'HQ-TEST-MARKER states' }, { t: 'rose', text: 'Ready.' }],
  seen: () => true,
  stop: () => true,
  continue: (p) => { calls.cont.push(p); return { ok: true }; },
  send: (p) => { calls.sends.push(p); return { ok: !flags.failSend, id: A }; },
  answer: (p) => { calls.answers.push(p); return flags.answerOk; },
  hear: ({ i, n }) => (i < n - 1 ? { ok: true, more: true } : { ok: true, text: 'HQ-TEST-MARKER dictated words' }),
  say: (text) => { calls.said.push(text); return {}; },
};
ws.onmessage = async ({ data }) => {
  if (data[0] === '{') return;
  let msg;
  try { msg = await open(key, data, 'phone', seen, started); } catch { return; }
  const fn = handlers[msg.m];
  if (fn) post({ id: msg.id, r: await fn(...(msg.a ?? [])) });
};
await new Promise((r) => { ws.onopen = r; });

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({ ...devices['iPhone 14'], permissions: ['microphone'] });
const phone = await ctx.newPage();
phone.setDefaultTimeout(30000);
const errors = [];
phone.on('pageerror', (e) => errors.push(String(e)));
await phone.goto(`${RELAY}/#k=${SECRET}&p=${PIN}`);
await phone.waitForSelector('#needs .need', { timeout: 30000 });
await phone.waitForTimeout(1500);

const probe = () => phone.evaluate(([A, B, C]) => {
  const badge = (n) => (n ? { state: n.dataset.state, pix: n.querySelector('.eng-pix')?.dataset.pix ?? null, cls: n.querySelector('.eng-pix')?.getAttribute('class') ?? '', shake: n.classList.contains('oops') } : null);
  const s = document.querySelector('#talk .dots'); // the strip: its stage is the character's
  return {
    need: document.querySelector('#needs .need .logo')?.dataset.pix ?? null,
    rm: matchMedia('(prefers-reduced-motion: reduce)').matches,
    strip: s ? { inTalk: true, engine: s.querySelector('.clawd-stage').dataset.engine, state: s.querySelector('.clawd-stage').dataset.state, pix: s.querySelector('.clawd-pix')?.dataset.pix ?? null, live: Boolean(s.querySelector('.clawd-pix.live')) } : { inTalk: false, state: null },
    badge: badge(document.getElementById('engBadge')), text: document.getElementById('state').textContent,
    chip: badge(document.querySelector('#talk .step .eng-badge')), go: badge(document.querySelector('#talk .note .go .eng-badge')),
    rows: Object.fromEntries([...document.querySelectorAll('#chats .row[data-conv]')].map((r) => [{ [A]: 'A', [B]: 'B', [C]: 'C' }[r.dataset.conv], { ...badge(r.querySelector('.eng-badge')), line: r.querySelector('small').textContent }])),
    plan: [...document.querySelectorAll('#plan .eng-badge')].map((b) => `${b.className.replace('eng-badge ', '')}:${b.dataset.state}`),
  };
}, [A, B, C]);
const until = async (test, ms = 5000) => { const t = Date.now(); for (;;) { last = await probe(); if (test(last) || Date.now() - t > ms) return last; await phone.waitForTimeout(100); } };
const usageAnimation = () => phone.locator('#plan .eng-pix .pf:first-child')
  .evaluateAll((frames) => frames.map((frame) => getComputedStyle(frame).animationName));
const shot = (name) => phone.screenshot({ path: path.join(out, `phone-states-${name}.png`) });
// A wait on the pretend Mac's own record (a send, a sentence asked of it).
const saw = async (test, ms = 8000) => { for (const end = Date.now() + ms; !test() && Date.now() < end; ) await phone.waitForTimeout(150); return test(); };

let last = null;
try {
// 1. Home: the room emblem of a chat that waits on him.
assert.equal((await probe()).need, 'home-wait', 'the Needs row shows the amber mark');

// 2. A run: typing, then thinking in a quiet stretch.
await phone.click('#needs .need');
await phone.waitForSelector('#input', { state: 'visible' });
await run('running', 'claude');
let p = await until((x) => x.strip.state === 'work' && x.badge?.state === 'work');
assert.equal(p.strip.inTalk, true, 'the strip shows while it runs');
assert.equal(p.badge.state, 'work', 'the header badge works');
assert.equal(p.text, 'Working…');
await shot('work');
p = await until((x) => x.strip.state === 'think' && x.badge?.state === 'think');
assert.equal(p.badge.state, 'think', 'a quiet stretch: the badge thinks');
assert.equal(p.badge.pix, 'clawd-think');
const { claude } = (await import('../src/renderer/sprites.js')).CAST;
assert.ok([...claude.acts, claude.move].includes(p.strip.pix), `the strip keeps walking and playing random acts while it thinks (${p.strip.pix})`); // clawd.js walks between acts
assert.equal(p.text, 'Thinking…');
await shot('think');
await ev('conv:delta', { id: A, text: 'Hello from the Mac.' });
p = await until((x) => x.strip.state === 'work' && x.badge?.state === 'work');
assert.equal(p.badge.state, 'work', 'a word arrives: back to typing');

// 3. The finish: a short cheer, then rest.
await ev('conv:run-end', { id: A, status: 'finita', note: null });
await run('stopped', 'claude');
p = await until((x) => x.badge?.state === 'done');
assert.equal(p.badge.pix, 'clawd-cheer', 'the badge cheers');
assert.equal(p.strip.state, 'done', 'the strip stands on its finish');
p = await until((x) => x.badge?.state === 'idle' && !x.strip.inTalk);
assert.equal(p.strip.inTalk, false, 'then the strip folds');

// 4. An error: the startle, and the mark shakes once.
await run('running', 'claude');
await until((x) => x.badge?.state === 'work');
await ev('conv:run-end', { id: A, status: 'errore', note: 'The engine stopped on an error.' });
await run('stopped', 'claude');
p = await until((x) => x.badge?.state === 'oops');
assert.ok(p.badge.shake, 'the mark shakes');
assert.equal(p.badge.pix, 'clawd-oops');
assert.equal(p.strip.state, 'oops');
await shot('oops');
await until((x) => x.badge?.state === 'idle');

// 5. A limit: asleep until Continue, which wakes the chat on the next engine.
await run('running', 'claude');
await until((x) => x.badge?.state === 'work');
await ev('conv:run-end', { id: A, status: 'errore', note: 'Claude reached its limit.', switchTo: 'codex', auto: false });
await run('stopped', 'claude');
p = await until((x) => x.badge?.state === 'sleep' && x.go);
assert.equal(p.badge.pix, 'clawd-sleep', 'the badge sleeps');
assert.match(p.badge.cls, /sleeping/, 'dimmed');
assert.equal(p.strip.state, 'sleep', 'the strip sleeps');
assert.equal(p.text, 'At its limit');
assert.equal(p.go.pix, 'm-codex', 'Codex seat 2 has room, so the engine it moves to is awake (engineOut)');
await shot('sleep');
await phone.locator('#talk .note .go').click();
assert.ok(await saw(() => calls.cont.length === 1, 12000), 'the pretend Mac received Continue');
await until((x) => x.strip.state === 'work' || x.strip.state === 'think');
assert.deepEqual(calls.cont, [{ id: A, biz: 'home', engine: 'codex' }], 'the Mac gets the call');
assert.match((await probe()).badge.state, /^(work|think)$/, 'awake again');
await ev('conv:run-end', { id: A, status: 'finita', note: null });
await run('stopped', 'codex');

// 6. The drawer: a Codex chat running elsewhere; the Plan rows.
await phone.click('#menu');
await phone.waitForSelector('#chats .row[data-conv]');
await ev('conv:state', { id: B, state: 'running', engine: 'codex' }); // a chat of this room, started from the Mac
p = await until((x) => x.rows.B?.state === 'work');
assert.equal(p.rows.B.line, 'Working…');
p = await until((x) => x.rows.B?.state === 'think');
assert.equal(p.rows.B.line, 'Thinking…', 'the row says so');
await ev('conv:chip', { id: B, toolId: 'b1', label: 'Reading the brief', waiting: true });
p = await until((x) => x.rows.B?.state === 'work');
assert.equal(p.rows.B.line, 'Working…', "the row's line follows its character back");
assert.equal(p.rows.A.state, 'wait', 'the chat that waits on him raises its hand');
assert.deepEqual(p.plan, ['eng-claude:idle', 'eng-glm:idle', 'eng-codex:sleep', 'eng-codex:idle', 'eng-gemini:sleep', 'eng-free:idle', 'eng-claude:sleep']);
assert.ok((await usageAnimation()).every((name) => /^pf[2-8]$/.test(name)), 'every usage character animates in the drawer');
await shot('drawer');

// 7. A delegate chip: works, cheers, rests.
await phone.click('#chats .row[data-conv]');
await phone.waitForFunction(() => !document.getElementById('drawer').classList.contains('open'));
await run('running', 'claude');
await ev('conv:chip', { id: A, toolId: 't1', label: 'Reading notes.md', delegate: 'gemini', waiting: true });
p = await until((x) => x.chip?.state === 'work');
assert.equal(p.chip.pix, 'gemini-work', 'its character works');
await phone.waitForFunction(() => document.querySelector('#clawdCenter').dataset.pix === 'team-star-chart');
await phone.waitForFunction(() => document.querySelector('.dots .clawd-stage.team canvas.clawd-team')?.dataset.pix === 'team-star-chart'); // the work strip plays it too
await ev('conv:chip', { id: A, toolId: 't2', label: 'Checking notes', delegate: 'glm', waiting: true });
await phone.waitForFunction(() => document.querySelector('#clawdCenter').dataset.pix === 'team-star-chart');
await shot('team');

await ev('conv:chip-update', { id: A, toolId: 't1', label: 'Read notes.md' });
p = await until((x) => x.chip?.state === 'done');
assert.equal(p.chip.pix, 'gemini-done', 'it cheers');
p = await until((x) => x.chip?.state === 'idle');
assert.equal(p.chip.state, 'idle', 'then rests');
await phone.waitForFunction(() => document.querySelector('#clawdCenter').dataset.pix === 'team-ink-stamp');
await ev('conv:chip-update', { id: A, toolId: 't2', label: 'GLM did not finish: Checking notes', failed: true });
await phone.waitForFunction(() => !document.querySelector('#clawdCenter').dataset.pix.startsWith('team-'));
await phone.waitForFunction(() => !document.querySelector('.dots .clawd-stage.team') && document.querySelector('.dots .clawd-stage svg.clawd-pix'));


// 8. A card stays until the Mac has taken its answer; dictated words that could not be sent come back to the box.
flags.answerOk = false; // the Mac cannot take it now
await phone.click('#band .acts .yes');
await phone.waitForSelector('#talk .note:has-text("did not take the answer")', { timeout: 8000 });
assert.equal(await phone.isVisible('#band'), true, 'the card stays while the Mac could not take the answer');
flags.answerOk = true;
await phone.click('#band .acts .yes');
await phone.waitForFunction(() => document.getElementById('band').hidden, null, { timeout: 8000 });
assert.equal(calls.answers.length, 2, 'the Mac takes it on the next tap');
await ev('conv:run-end', { id: A, status: 'finita', note: null }); // the run of story 7 is over: words go out at once
await run('stopped', 'claude');
await until((x) => !x.strip.inTalk);
flags.failSend = true; // a dictated take whose send the Mac cannot take
await phone.click('#mic');
await phone.waitForFunction(() => /^Recording/.test(document.getElementById('hearing').textContent), null, { timeout: 20000 });
await phone.waitForTimeout(3500);
await phone.click('#mic');
await phone.waitForFunction(() => document.getElementById('hearing').hidden, null, { timeout: 20000 });
const dictated = await saw(() => calls.sends.at(-1)?.text === 'HQ-TEST-MARKER dictated words');
assert.ok(dictated, `the dictated words reached the send: ${JSON.stringify(calls.sends)} / ${(await phone.evaluate(() => document.getElementById('talk').innerText)).slice(-160)}`);
assert.equal(await phone.inputValue('#input'), 'HQ-TEST-MARKER dictated words', 'words that could not be sent are back in the box');
await phone.fill('#input', '');
flags.failSend = false;

// 9. Hands-free: a turn that goes on by itself on the next engine is spoken to the end.
await phone.evaluate(() => {
  speechSynthesis.speak = (utterance) => setTimeout(() => utterance.onend?.(), 30);
}); // exercise the queue without relying on voices installed on the test machine
await phone.click('#handsFree');
await phone.click('#mic');
await phone.waitForFunction(() => /Hands-free/.test(document.getElementById('hearing').textContent), null, { timeout: 20000 });
await phone.fill('#input', 'hello hands-free'); // a send from this phone: from here its answers are read aloud
await phone.click('#send');
assert.ok(await saw(() => calls.sends.at(-1)?.text === 'hello hands-free'), 'the words went out');
await ev('conv:message-start', { id: A });
await ev('conv:delta', { id: A, text: 'First part. ' });
assert.ok(await saw(() => calls.said.includes('First part.')), `the first engine's words are spoken: ${JSON.stringify(calls.said)}`);
await ev('conv:run-end', { id: A, status: 'errore', note: 'Claude reached its limit. Continuing on Codex.', switchTo: 'codex', auto: true });
await run('running', 'codex');
await ev('conv:message-start', { id: A });
await ev('conv:delta', { id: A, text: 'Second part. ' });
assert.ok(await saw(() => calls.said.includes('Second part.'), 5000), `the next engine's words are spoken too: ${JSON.stringify(calls.said)}`);
// A sentence whose end the browser never reports (Safari) must not hold the line on "Speaking".
await phone.evaluate(() => { speechSynthesis.speak = () => {}; }); // asks for the piece, never says it is over
await ev('conv:delta', { id: A, text: 'Third part. ' });
assert.ok(await saw(() => calls.said.includes('Third part.')), `the third sentence is asked of the Mac: ${JSON.stringify(calls.said)}`);
const line = await (async () => { for (const end = Date.now() + 9000; ;) { const text = await phone.textContent('#hearing'); if (/Hands-free/.test(text) || Date.now() > end) return text; await phone.waitForTimeout(200); } })();
assert.match(line, /Hands-free/, 'the line leaves "Speaking" by itself');

// 10. Reduce Motion: still frames of the same states.
await phone.emulateMedia({ reducedMotion: 'reduce' });
await phone.click('#menu');
assert.ok((await usageAnimation()).every((name) => name === 'none'), 'usage sprites hold still with Reduce Motion');
await phone.locator('#scrim').click({ position: { x: phone.viewportSize().width - 8, y: 8 } });
await ev('conv:delta', { id: A, text: 'Still here.' });
p = await until((x) => x.strip.state === 'work' && !x.strip.live);
assert.equal(p.strip.live, false, 'the strip holds a still frame');
assert.equal(p.strip.pix, p.strip.engine === 'codex' ? 'codex-work' : 'clawd-type', 'a still frame of the work act of the engine the strip shows');
await ev('conv:run-end', { id: A, status: 'finita', note: null });
await run('stopped', 'codex');
await until((x) => x.badge?.state === 'done');
assert.equal(await phone.locator('#engBadge.oops').count(), 0);

// 11. A new chat can preview each engine's idle art and its own tricks.
await phone.click('#handsFree[aria-pressed="true"]'); // this ends the conversation even if the last reply is still playing
assert.equal(await phone.getAttribute('#mic', 'aria-pressed'), 'false');
await phone.emulateMedia({ reducedMotion: 'no-preference' });
// Reconnect while both helpers are working. No tool-start events arrive after this reload.
snapshotLive = [{ id: A, state: 'running', engine: 'codex', delegates: [['resume-glm', 'glm'], ['resume-free', 'free']] }];
lists.home[0].engine = 'codex';
await phone.reload();
await phone.click('#menu');
await phone.locator(`#chats .row[data-conv="${A}"]`).click();
await phone.waitForFunction(() => document.querySelector('#clawdCenter').dataset.pix === 'team-bubble-scanner');
await phone.waitForFunction(() => document.querySelector('#clawdCenter').dataset.pix === 'team-watering-bot');
snapshotLive = [];
await ev('conv:run-end', { id: A, status: 'finita' });
await phone.waitForFunction(() => !document.querySelector('#clawdCenter').dataset.pix.startsWith('team-'));

await phone.click('#menu');
await phone.click('#newChat');
for (const engine of ['codex', 'glm', 'gemini', 'free']) {
  await phone.locator(`#enginePick [data-engine="${engine}"]`).click();
  await phone.waitForFunction((e) => document.getElementById('clawdCenter').dataset.pix === `m-${e}`, engine);
  await phone.waitForFunction((e) => document.getElementById('clawdCenter').dataset.pix.startsWith(`${e}-`), engine);
}

assert.deepEqual(errors, []);
console.log(JSON.stringify({ ok: true, plan: (await probe()).plan, errors }, null, 1));
} catch (e) {
  console.error('page errors:', errors, '\nlast probe:', JSON.stringify(last));
  await shot('failed').catch(() => {});
  throw e;
} finally {
  await browser.close().catch(() => {});
  ws.close();
  stopRelay();
}
