// The phone page against a LOCAL relay (wrangler dev on 127.0.0.1:8788, nothing deployed) and a pretend Mac in this
// process: no engine, no tokens. Mobile Chromium at 390x844 with a fake microphone.
//  1. the 2026-11-08 question card (preview, Other, Skip for now, Dismiss all) and two approvals behind a pager;
//  2. the Doctor view (Check now, a one-click fix);
//  3. a dictated take: recorded until the second tap, then transcribed and sent;
//  4. engines: the open chat's GLM badge from the Mac's record, drawer badges, GLM credits, the GLM pick and its cue;
//  5. an older Mac build (no previews, health with ok only, no Doctor calls, no GLM) still renders.
// Needs phone/node_modules (wrangler). Exit code 1 on a failed check. Screens in test-output/.
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { questionsOf } from '../src/main/cards.js';
import { keyOf, open, seal, tokenOf } from '../src/main/seal.js';

const out = path.resolve('test-output');
fs.mkdirSync(out, { recursive: true });
const RELAY = 'http://127.0.0.1:8788';
const SECRET = 'testtesttesttesttesttesttesttesttesttest123';
const PIN = 'abcdefgh';
const CONV = '44444444-4444-4444-8444-444444444444';
const fixture = path.join(out, 'question-fixture.json');
const input = fs.existsSync(fixture) ? JSON.parse(fs.readFileSync(fixture, 'utf8')) : { questions: [
  { header: 'Emails', question: 'Approve the three emails as written?', options: [{ label: 'Approve', description: 'Send as written', preview: 'Subject: hi\n\nBody of the email' }, { label: 'Not yet', description: 'Hold them' }] },
  { header: 'Rooms', question: 'Which rooms?', options: [{ label: 'Nightlife', description: 'Clubs' }, { label: 'Example Lab', description: 'Store' }] },
  { header: 'More', question: 'Anything else?', options: [{ label: 'No', description: 'Done' }] },
] };
const mode = { old: false };
const question = () => ({ cardId: 'q1', convId: CONV, biz: 'home', kind: 'question', defaultToNo: false, canAlways: false,
  questions: mode.old ? questionsOf(input).map((q) => ({ ...q, options: q.options.map(({ label, description }) => ({ label, description })) })) : questionsOf(input) });
const bash = (cardId, command) => ({ cardId, convId: CONV, biz: 'home', kind: 'approval', title: 'Run a command', what: 'Test command', where: '~', command, full: command });
let cards = [question(), bash('b1', 'echo one'), bash('b2', 'echo two')];
const NEW_HEALTH = [
  { id: 'ptt-binary', name: 'Push-to-talk tool', level: 'yellow', ok: true, note: 'Older than ptt.swift.', fix: 'Rebuild it (one click).', action: 'rebuild-ptt' },
  { id: 'tts', name: 'Voice (Kokoro)', level: 'green', ok: true, note: 'Spoke a test word.', fix: '' },
];
const seenCalls = { answers: [], hear: [], sends: [], doctor: 0, fixes: [] };
const parts = new Map();
const GLM = { five: { pct: 0.04, resetsAt: Date.now() + 3600e3 }, week: { pct: 0.01, resetsAt: Date.now() + 86400e3 }, at: Date.now() };
const ENGINES = {
  codex: { at: Date.now() / 1000, seats: [{ name: 'seat1', five: 0.27, week: 0.17 }] },
  codex_student: { status: 'unverified', expires_at: Date.now() / 1000 + 360 * 86400, expiry_estimated: true },
  gemini: { status: 'ready', five: { remaining: 0.71 }, week: { remaining: 0.56 } },
  perplexity: { status: 'ready', active: true, weekly_remaining_pct: 79, credits_remaining: 225 },
  free: { main: { used: 450000, cap: 900000 }, small: { used: 0, cap: 9500000 } },
  api: null,
};

const relay = spawn('node_modules/.bin/wrangler', ['dev', '--port', '8788', '--ip', '127.0.0.1'], { cwd: path.resolve('phone'), stdio: 'ignore', detached: true });
// Its own process group, ended on any exit: a failed check must not leave the relay holding the port.
const stopRelay = () => { try { process.kill(-relay.pid, 'SIGTERM'); } catch { /* already gone */ } };
process.on('exit', stopRelay);
for (let i = 0; i < 60; i++) { try { if ((await fetch(RELAY)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 500)); }

const key = await keyOf(SECRET, PIN);
const seen = new Map();
const started = Date.now();
const ws = new WebSocket(`${RELAY.replace(/^http/, 'ws')}/ws?role=mac&t=${await tokenOf(SECRET)}`);
const post = async (data) => ws.send(await seal(key, data, 'mac'));
const handlers = {
  snapshot: () => ({ businesses: [{ id: 'home', name: 'Home' }], business: 'home', usage: {}, attention: { conversations: [{ id: CONV, biz: 'home', title: 'HQ-TEST-MARKER question', reason: 'Has a question for you' }], ...(mode.old ? {} : { glm: GLM, engines: ENGINES }) }, cards, live: [],
    health: mode.old ? [{ name: 'Engine', ok: false, note: 'Claude program not found' }] : NEW_HEALTH, ...(mode.old ? {} : { caps: ['doctor', 'glm', 'gemini'] }) }),
  attention: () => ({ conversations: [], usage: {}, ...(mode.old ? {} : { glm: GLM, engines: ENGINES }) }), // a real Mac always sends usage
  list: () => ({ items: [{ id: CONV, biz: 'home', title: 'HQ-TEST-MARKER question', at: Date.now(), state: 'stopped', ...(mode.old ? {} : { engine: 'glm' }) }] }),
  history: () => [{ t: 'user', text: 'HQ-TEST-MARKER' }, { t: 'rose', text: 'Working on it.' }],
  seen: () => true,
  answer: (p) => { seenCalls.answers.push(p); cards = cards.filter((c) => c.cardId !== p.cardId); return true; },
  send: (p) => { seenCalls.sends.push(p); return { ok: true, id: CONV }; },
  hear: ({ id, i, n, part }) => {
    parts.set(id, [...(parts.get(id) ?? []), part]);
    if (i < n - 1) return { ok: true, more: true };
    seenCalls.hear.push({ n, bytes: Buffer.from(parts.get(id).join(''), 'base64').length });
    return { ok: true, text: 'HQ-TEST-MARKER dictated words' };
  },
  ...(mode.old ? {} : {}),
};
// Doctor calls exist only on a new Mac build: an older one never answers them.
const doctorHandlers = {
  doctor: () => { seenCalls.doctor += 1; return NEW_HEALTH.map((c) => ({ ...c, level: 'green', note: 'Checked again.' })); },
  doctorFix: (action) => { seenCalls.fixes.push(action); return { ok: true, note: 'Push-to-talk rebuilt.' }; },
};
ws.onmessage = async ({ data }) => {
  if (data[0] === '{') return;
  let msg;
  try { msg = await open(key, data, 'phone', seen, started); } catch { return; }
  const fn = handlers[msg.m] ?? (mode.old ? null : doctorHandlers[msg.m]);
  if (fn) post({ id: msg.id, r: await fn(...(msg.a ?? [])) });
};
await new Promise((r) => { ws.onopen = r; });

// The question and dictation checks don't need Chromium's software WebGL renderer.
const browser = await chromium.launch({ args: ['--disable-webgl', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({ ...devices['iPhone 14'], permissions: ['microphone'] });
const phone = await ctx.newPage();
phone.setDefaultTimeout(30000);
const errors = [];
phone.on('pageerror', (e) => errors.push(String(e)));
await phone.goto(`${RELAY}/#k=${SECRET}&p=${PIN}`);
await phone.waitForSelector('#needs .need', { timeout: 30000 });
await phone.click('#needs .need');
await phone.waitForSelector('#band:not([hidden])', { timeout: 15000 });
await phone.waitForTimeout(600);

// 1. The question card.
const probe = () => phone.evaluate(() => {
  const band = document.getElementById('band');
  const b = band.getBoundingClientRect();
  const composer = document.getElementById('composer').getBoundingClientRect();
  return {
    label: band.getAttribute('aria-label'), top: Math.round(b.top), bottom: Math.round(b.bottom), vh: innerHeight, composerBottom: Math.round(composer.bottom),
    options: band.querySelectorAll('.opt').length, previews: band.querySelectorAll('details.preview').length,
    head: band.querySelector('.band-head')?.textContent ?? '', acts: [...band.querySelectorAll('.acts button')].map((x) => x.textContent), dismiss: Boolean(band.querySelector('.dismiss')),
  };
});
const q1 = await probe();
await phone.screenshot({ path: path.join(out, 'question-phone-q1.png') });
const qs = questionsOf(input);
assert.equal(q1.label, 'Question from HQ');
assert.equal(q1.options, qs[0].options.length + 1, 'every option plus Other');
assert.equal(q1.previews, qs[0].options.filter((o) => o.preview).length);
assert.match(q1.head, /Question 1 of 3/);
assert.match(q1.head, /1 of 3/);
assert.deepEqual(q1.acts, ['Skip for now']);
assert.ok(q1.dismiss, 'Dismiss all is there, apart from the options');
assert.ok(q1.top >= 0 && q1.composerBottom <= q1.vh, `card and composer fit the screen: ${JSON.stringify({ top: q1.top, bottom: q1.bottom, composerBottom: q1.composerBottom, vh: q1.vh })}`);
await phone.getByRole('button', { name: 'Review', exact: true }).tap();
assert.equal(await phone.getByRole('button', { name: 'Submit answers' }).isDisabled(), true);
await phone.getByRole('button', { name: /^Question 1/ }).tap();
await phone.click('#band .acts button');            // Skip for now
await phone.click('#band .opt.other');
await phone.fill('#band .other-form input', 'HQ-TEST-MARKER my answer');
await phone.press('#band .other-form input', 'Enter');
await phone.getByRole('button', { name: 'Back', exact: true }).tap();
assert.equal(await phone.locator('#band .other-form input').inputValue(), 'HQ-TEST-MARKER my answer');
await phone.getByRole('button', { name: /^Question 3/ }).tap();
await phone.click('#band .opt');                     // Q3: first option
await phone.getByRole('button', { name: 'Submit answers' }).waitFor();
assert.deepEqual(seenCalls.answers, [], 'the last option opens review without sending');
await phone.locator('.review-answer').first().tap();
await phone.locator('#band .opt').first().tap();
assert.equal(await phone.locator('.review-answer span').first().textContent(), qs[0].options[0].label);
await phone.getByRole('button', { name: 'Submit answers' }).tap();
await phone.waitForTimeout(500);
assert.deepEqual(seenCalls.answers[0], { cardId: 'q1', decision: 'allow', answers: { [qs[0].question]: qs[0].options[0].label, [qs[1].question]: 'HQ-TEST-MARKER my answer', [qs[2].question]: qs[2].options[0].label } });
assert.match((await probe()).head, /1 of 2/);
await phone.click('#band .pg[aria-label="Next card"]');
assert.match(await phone.textContent('#band code'), /echo two/);
await phone.click('#band .acts .yes');
await phone.waitForTimeout(400);
assert.equal(seenCalls.answers[1].cardId, 'b2');
assert.match(await phone.textContent('#band code'), /echo one/);

// 2. Doctor.
await phone.click('#menu');
await phone.click('#doctorOpen');
await phone.waitForSelector('#doctor:not([hidden])');
assert.equal(await phone.locator('#doctor .doc-row').count(), NEW_HEALTH.length);
await phone.screenshot({ path: path.join(out, 'doctor-phone.png') });
await phone.click('#doctor .doc-fix');
await phone.waitForFunction(() => /rebuilt/.test(document.getElementById('doctor').textContent), null, { timeout: 15000 });
assert.deepEqual(seenCalls.fixes, ['rebuild-ptt']);
await phone.click('#doctor .doc-run');
await phone.waitForTimeout(800);
assert.ok(seenCalls.doctor >= 2);
await phone.click('#doctor .doc-close');

// 3. A dictated take: no pause ends it, the second tap does.
await phone.click('#band .acts .no'); // the last approval out of the way
await phone.click('#mic');
await phone.waitForFunction(() => /^Recording/.test(document.getElementById('hearing').textContent), null, { timeout: 20000 });
await phone.waitForTimeout(3500); // a pause on the fake microphone must not end the take
const line = await phone.textContent('#hearing');
assert.match(line, /^Recording 0:0\d · tap the microphone to send$/, line);
assert.equal(seenCalls.hear.length, 0, 'nothing is sent while recording');
await phone.click('#mic');
await phone.waitForFunction(() => document.getElementById('hearing').hidden, null, { timeout: 20000 });
await phone.waitForTimeout(500);
assert.equal(seenCalls.hear.length, 1);
assert.ok(seenCalls.hear[0].bytes > 16000 * 2, `the take's audio reached the Mac (${seenCalls.hear[0].bytes} bytes)`);
assert.equal(seenCalls.sends.at(-1)?.text, 'HQ-TEST-MARKER dictated words');

// 4. Engines. The open chat is a GLM chat on the Mac: its badge says so, in the header and the drawer.
assert.equal(await phone.locator('#engBadge.eng-glm svg.eng-pix').count(), 1, 'the GLM character, not a letter');
assert.match(await phone.getAttribute('#engBadge', 'aria-label'), /^GLM( · (working|thinking))?$/, 'its name, and what its character does while the take is answered');
assert.equal(await phone.locator('#engBadge').isHidden(), false);
await phone.click('#menu');
assert.equal(await phone.locator('#chats .row .eng-badge.eng-glm').count(), 1);
const planRows = await phone.locator('#plan .usage-row > span:not(.eng-badge)').allTextContents();
assert.match(planRows[0], /^Claude · /);
// Reset times and the free daily window since 2026-12-14 (276ae7f): a reading with no reset says so.
assert.match(planRows[1], /^GLM · 5 hours 4% · Week 1% · resets /);
assert.deepEqual(planRows.slice(2), ['Codex 1 · 5 hours 27% · Week 17% · reset unavailable',
  planRows[3], 'Gemini · 5 hours 71% left · Week 56% left · reset unavailable',
  'Perplexity Computer · working · 225 credits left · Week 79% left', 'OpenAI free · daily (UTC) · top models 50% · small 0%']);
assert.match(planRows[3], /^Codex Student · account unverified · balance unknown · expires about /);
assert.equal(await phone.locator('#plan .eng-badge svg.eng-pix').count(), 7, 'each plan row leads with its character');
assert.equal(await phone.locator('#plan [data-pix="perplexity-work"]').count(), 1);
assert.equal(await phone.locator('#plan [data-pix="m-codex-student"]').count(), 1);
assert.equal(await phone.getByRole('link', { name: 'Perplexity usage' }).getAttribute('href'), 'https://www.perplexity.ai/account/usage');
assert.equal(await phone.getByRole('link', { name: 'Codex Student usage' }).getAttribute('href'), 'https://chatgpt.com/settings/usage');
await phone.screenshot({ path: path.join(out, 'engines-phone-drawer.png') });
await phone.waitForTimeout(600); // the drawer finishes sliding in
await phone.locator('#plan').screenshot({ path: path.join(out, 'engines-phone-plan.png') });
const planBox = await phone.locator('#plan').boundingBox();
assert.ok(planBox && planBox.y + planBox.height <= (await phone.evaluate(() => innerHeight)), `the plan rows stay on screen (${JSON.stringify(planBox)})`);
await phone.click('#newChat');
await phone.waitForSelector('#enginePick .eng-glm');
const pickGlm = () => phone.evaluate(async () => {
  const b = document.querySelector('#enginePick .eng-glm');
  document.querySelector('#enginePick .eng-claude').click();
  b.click();
  const during = b.classList.contains('fx-glm');
  // Finite: it clears itself (a software-rendered test page runs its animation clock slower than the wall clock).
  for (let t = 0; t < 30 && b.classList.contains('fx-glm'); t++) await new Promise((r) => setTimeout(r, 100));
  for (let t = 0; t < 30 && getComputedStyle(b).color !== 'rgb(102, 214, 207)'; t++) await new Promise((r) => setTimeout(r, 100)); // the accent transition outlasts the ring
  return { during, after: b.classList.contains('fx-glm'), same: b === document.querySelector('#enginePick .eng-glm'), pressed: b.getAttribute('aria-pressed'), ink: getComputedStyle(b).color }; // tinted glass since 2026-12-11: the teal is the ink
});
const cue = await pickGlm();
assert.deepEqual(cue, { during: true, after: false, same: true, pressed: 'true', ink: 'rgb(102, 214, 207)' }, 'one teal ring, then the steady pill');
await phone.screenshot({ path: path.join(out, 'engines-phone-glm.png') });
// Gemini: a gradient pill with its star glint, once.
const gem = await phone.evaluate(async () => {
  const b = document.querySelector('#enginePick .eng-gemini');
  b.click();
  const during = b.classList.contains('fx-gemini');
  for (let t = 0; t < 30 && b.classList.contains('fx-gemini'); t++) await new Promise((r) => setTimeout(r, 100));
  for (let t = 0; t < 30 && getComputedStyle(b).color !== 'rgb(177, 140, 255)'; t++) await new Promise((r) => setTimeout(r, 100)); // --accent eases .7 s
  const out = { during, after: b.classList.contains('fx-gemini'), pressed: b.getAttribute('aria-pressed'), ink: getComputedStyle(b).color }; // tinted glass in Gemini's violet since 2026-12-11
  return out;
});
assert.deepEqual(gem, { during: true, after: false, pressed: 'true', ink: 'rgb(177, 140, 255)' }, 'one star glint, then the steady Gemini pill');
await phone.emulateMedia({ reducedMotion: 'reduce' });
assert.equal((await pickGlm()).during, false, 'reduced motion: no cue, the steady pill only');
await phone.emulateMedia({ reducedMotion: null });
await phone.fill('#input', 'HQ-TEST-MARKER glm');
await phone.click('#send');
await phone.waitForTimeout(500);
assert.equal(seenCalls.sends.at(-1)?.engine, 'glm', 'a new chat asks the Mac for GLM');
assert.equal(await phone.locator('#engBadge.eng-glm svg.eng-pix').count(), 1, 'the GLM character, not a letter');

// 4b. Mid-chat: Claude hands work to Codex (a card with its badge), hits its limit (Continue on GLM goes to the Mac),
// and the chat moves to GLM (a divider). The events come from the pretend Mac.
const ev = (e, p) => post({ e, p });
await ev('conv:state', { id: CONV, biz: 'home', engine: 'claude', state: 'running', at: Date.now() });
await ev('conv:chip', { id: CONV, toolId: 'p-t1', label: 'Codex is working on: Fix the flaky test', waiting: true, delegate: 'codex' });
await ev('conv:chip-update', { id: CONV, toolId: 'p-t1', label: 'Codex worked on: Fix the flaky test', result: 'Fixed.' });
await ev('conv:run-end', { id: CONV, status: 'errore', note: 'Claude reached its limit.', switchTo: 'glm', auto: false, anyRunning: false });
await phone.waitForSelector('#talk .note .go');
assert.match(await phone.textContent('#talk .step:has(.eng-codex)'), /^Codex worked on: Fix the flaky test$/);
assert.equal(await phone.locator('#talk .step .eng-codex svg.eng-pix').count(), 1, 'the Codex character on its step');
assert.equal(await phone.textContent('#talk .note .go'), 'Continue on GLM');
handlers.continue = (p) => { seenCalls.cont = p; return { ok: true, id: CONV }; };
await phone.click('#talk .note .go');
await phone.waitForTimeout(400);
assert.deepEqual(seenCalls.cont, { id: CONV, biz: 'home', engine: 'glm' }, 'the tap asks the Mac to continue on GLM');
await ev('conv:state', { id: CONV, biz: 'home', engine: 'glm', state: 'running', at: Date.now() });
await phone.waitForSelector('#talk .divider[data-engine="glm"]');
assert.deepEqual(await phone.$$eval('#talk .divider', (d) => d.map((x) => x.textContent)), ['Continued on Claude', 'Continued on GLM'], 'the GLM chat moved to Claude, then back to GLM');
assert.equal(await phone.locator('#engBadge.eng-glm svg.eng-pix').count(), 1, 'the GLM character, not a letter');
await phone.screenshot({ path: path.join(out, 'engines-phone-switch.png') });
await ev('conv:run-end', { id: CONV, status: 'finita', note: null, anyRunning: false });

// 5. An older Mac build.
mode.old = true;
cards = [question()];
await phone.reload();
await phone.waitForSelector('#needs .need', { timeout: 30000 });
await phone.click('#needs .need');
await phone.waitForSelector('#band:not([hidden])', { timeout: 15000 });
const old = await probe();
assert.equal(old.previews, 0);
assert.equal(old.options, qs[0].options.length + 1);
assert.equal(await phone.locator('#enginePick .eng-glm').count(), 0, 'no GLM pick on a Mac that cannot run it');
assert.equal(await phone.locator('#enginePick .eng-gemini').count(), 0, 'no Gemini pick on a Mac that cannot run it');
await phone.click('#menu');
await phone.click('#doctorOpen');
assert.equal(await phone.locator('#doctor .doc-run').isDisabled(), true, 'no Doctor calls to an older Mac');
assert.equal(await phone.locator('#doctor .doc-row.lv-red').count(), 1, 'ok:false shows as red');
await phone.screenshot({ path: path.join(out, 'doctor-phone-old-mac.png') });

assert.deepEqual(errors, []);
console.log(JSON.stringify({ ok: true, card: q1, hear: seenCalls.hear }, null, 1));
await browser.close();
ws.close();
stopRelay();
