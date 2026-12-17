// The 2026-11-08 question card (3 questions, Q1 with a long preview) queued with two Bash approvals, injected
// through the real 'card:new' IPC into a throwaway app, with 7 plan steps and 4 agents above it. No model call.
// Checks at four window sizes that every option can be seen or scrolled to and the composer stays on screen,
// then answers, revises a skipped answer in review and submits before paging to the second approval.
// Fixture: test-output/question-fixture.json (the AskUserQuestion input, local only); falls back to a same-shape stand-in.
// WITH_STEPS=0 leaves the plan out. Exit code 1 on a failed check.
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { questionsOf } from '../src/main/cards.js';

const out = path.resolve('test-output');
fs.mkdirSync(out, { recursive: true });
const fixture = path.join(out, 'question-fixture.json');
const long = (n, w = 'word') => Array.from({ length: Math.ceil(n / (w.length + 1)) }, () => w).join(' ').slice(0, n);
const input = fs.existsSync(fixture) ? JSON.parse(fs.readFileSync(fixture, 'utf8')) : { questions: [
  { header: 'Header one', question: long(214), multiSelect: false, options: [{ label: long(32, 'a'), description: long(132), preview: long(1379) }, { label: 'Not yet', description: long(59) }] },
  { header: 'Header two', question: long(232), multiSelect: false, options: [{ label: long(26, 'b'), description: long(94) }, { label: long(21, 'c'), description: long(68) }, { label: 'Other', description: long(16) }] },
  { header: 'Header 3', question: long(182), multiSelect: false, options: [{ label: long(20, 'd'), description: long(196) }, { label: long(16, 'e'), description: long(51) }, { label: 'Skip', description: long(56) }] },
] };
const withSteps = process.env.WITH_STEPS !== '0';

const convId = 'HQ-TEST-MARKER-question';
const question = { cardId: 'q1', convId, biz: 'home', defaultToNo: false, canAlways: false, kind: 'question', questions: questionsOf(input) };
const bash = (cardId, command) => ({ cardId, convId, biz: 'home', defaultToNo: false, canAlways: false, kind: 'approval', title: 'Run a command', what: 'Test command', where: '~', command, full: command });

const userData = (await import('./tmp.mjs')).userData(); // a fresh profile; day-old ones are cleared
const app = await electron.launch({ ...(process.env.HQ_APP ? { executablePath: process.env.HQ_APP, args: [] } : { args: ['.'] }), env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
await app.evaluate(({ ipcMain }) => { ipcMain.removeHandler('card:answer'); ipcMain.handle('card:answer', (_e, p) => { globalThis.__answers = [...(globalThis.__answers ?? []), p]; return true; }); });
await win.waitForTimeout(3000);
const send = (channel, payload) => app.evaluate(({ BrowserWindow }, [c, p]) => BrowserWindow.getAllWindows()[0].webContents.send(c, p), [channel, payload]);
await send('open:conversation', { id: convId, biz: 'home' });
await win.waitForTimeout(800);
if (withSteps) {
  await send('conv:todos', { id: convId, todos: Array.from({ length: 7 }, (_, i) => ({ content: `Step ${i + 1} of the plan, a line of ordinary length`, status: i < 2 ? 'completed' : i === 2 ? 'in_progress' : 'pending' })) });
  await send('conv:tasks', { id: convId, tasks: ['agent one', 'agent two', 'agent three', 'agent four'] });
}
for (const card of [question, bash('b1', 'echo one'), bash('b2', 'echo two')]) await send('card:new', card);
await win.waitForTimeout(800);

const probe = () => win.evaluate(() => {
  const band = document.getElementById('band');
  const body = band.querySelector('.ask-body');
  const r = (el) => { const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height) }; };
  return {
    label: band.getAttribute('aria-label'),
    band: r(band), body: { ...r(body), scrollH: body.scrollHeight }, composerBottom: r(document.getElementById('chatComposer')).bottom, vh: innerHeight,
    options: band.querySelectorAll('.option').length, previews: band.querySelectorAll('.option-preview').length,
    pager: band.querySelector('.band-pager .band-count')?.textContent ?? '', step: band.querySelector('.ask-step')?.textContent ?? '',
    buttons: [...band.querySelectorAll('.acts button')].map((b) => b.textContent),
    focused: document.activeElement?.className ?? '',
  };
});
const report = {};
for (const [w, h] of [[1440, 900], [1280, 800], [1100, 720], [900, 640]]) {
  await app.evaluate(({ BrowserWindow }, [w2, h2]) => BrowserWindow.getAllWindows()[0].setContentSize(w2, h2), [w, h]);
  await win.waitForTimeout(700);
  const p = await probe();
  report[`${w}x${h}`] = p;
  await win.screenshot({ path: path.join(out, `question-mac-${withSteps ? 'steps' : 'nosteps'}-${w}x${h}.png`) });
  console.log(`${w}x${h}`, JSON.stringify({ band: p.band, body: p.body, composerBottom: p.composerBottom, vh: p.vh }));
  assert.ok(p.body.h >= 90, `${w}x${h}: the options area is ${p.body.h} px tall`);
  assert.ok(p.composerBottom <= p.vh, `${w}x${h}: the composer is pushed off screen`);
  assert.ok(p.band.bottom <= p.vh, `${w}x${h}: the card spills below the window`);
}
const q1 = report['1440x900'];
assert.equal(q1.label, 'Question from HQ');
assert.equal(q1.options, question.questions[0].options.length + 1, 'every option plus Other');
assert.equal(q1.previews, question.questions[0].options.filter((o) => o.preview).length, 'previews shown');
assert.equal(q1.pager, '1 of 3');
assert.deepEqual(q1.buttons, ['Skip for now', 'Dismiss all']);
assert.match(q1.focused, /option/, 'the first option has focus');

// Q1: Skip for now (key S). Q2: Other, typed. Q3: the first option (key 1).
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 800));
await win.waitForTimeout(400);
await win.keyboard.press('s');
await win.waitForTimeout(300);
report.q2 = await probe();
assert.equal(report.q2.step.startsWith('Question 2 of 3'), true, report.q2.step);
await win.click('#band .option.other');
await win.keyboard.type('HQ-TEST-MARKER my own answer');
await win.screenshot({ path: path.join(out, 'question-mac-other-typed.png') });
await win.keyboard.press('Enter');
await win.waitForTimeout(300);
await win.focus('#band .option');
await win.keyboard.press('1');
await win.getByRole('button', { name: 'Submit answers' }).waitFor();
assert.deepEqual(await app.evaluate(() => globalThis.__answers ?? []), [], 'the last option opens review without answering');
await win.locator('.review-answer').first().click();
await win.locator('#band .option').first().click();
assert.equal(await win.locator('.review-answer span').first().textContent(), question.questions[0].options[0].label);
await win.getByRole('button', { name: 'Submit answers' }).click();
await win.waitForTimeout(400);
let answers = await app.evaluate(() => globalThis.__answers ?? []);
const qs = question.questions;
assert.deepEqual(answers[0], { cardId: 'q1', decision: 'allow', answers: { [qs[0].question]: qs[0].options[0].label, [qs[1].question]: 'HQ-TEST-MARKER my own answer', [qs[2].question]: qs[2].options[0].label } });

// Two approvals left: the pager reaches the second one, approving it leaves the first on screen.
report.queue = await probe();
await win.screenshot({ path: path.join(out, 'question-mac-answered.png') });
assert.equal(report.queue.pager, '1 of 2');
await win.click('#band .pager-btn[aria-label="Next card"]');
await win.waitForTimeout(200);
assert.match(await win.textContent('#band code'), /echo two/);
await win.click('#band [data-action="approve"]');
await win.waitForTimeout(200);
assert.match(await win.textContent('#band code'), /echo one/);
answers = await app.evaluate(() => globalThis.__answers ?? []);
assert.deepEqual(answers.slice(1).map((a) => `${a.cardId}:${a.decision}`), ['b2:allow']);
assert.deepEqual(errors, []);
console.log(JSON.stringify({ ok: true, sizes: Object.fromEntries(Object.entries(report).filter(([k]) => /x/.test(k)).map(([k, v]) => [k, { body: v.body.h, band: v.band.h, composerBottom: v.composerBottom, vh: v.vh }])) }, null, 1));
await app.close();
