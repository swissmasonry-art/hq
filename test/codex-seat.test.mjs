// Fake CLI and usage meter: no provider requests, no real credentials.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-codex-seat-'));
process.env.HOME = home;
const put = (rel, text, mode = 0o600) => {
  const file = path.join(home, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { mode });
  return file;
};
const calls = path.join(home, 'calls.jsonl');
put('.local/bin/codex', `#!${process.execPath}
const fs = require('node:fs');
let prompt = '';
process.stdin.on('data', (data) => prompt += data);
process.stdin.on('end', () => {
  const args = process.argv.slice(2);
  fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args, prompt, home: process.env.CODEX_HOME }) + '\\n');
  const seat = process.env.CODEX_HOME.endsWith('seat2') ? 'seat2' : 'seat1';
  const thread = args.includes('resume') ? args[args.indexOf('resume') + 1] : seat + '-new';
  const out = (event) => console.log(JSON.stringify(event));
  out({ type: 'thread.started', thread_id: thread });
  out(prompt.includes('FAIL-LIMIT')
    ? { type: 'turn.failed', error: { message: 'Your workspace is out of credits. Add credits to continue.', codex_error_info: 'usage_limit_exceeded' } }
    : { type: 'turn.completed', usage: {} });
});
`, 0o700);
const meter = put('meter.json', '{}');
put('claude-os-v2/bin/engine-usage', `from pathlib import Path
print(Path(${JSON.stringify(meter)}).read_text())
`);
const stateModule = await import('../src/main/state.js');
const { loadState, engineUsage, codexSeat } = stateModule;
let state;
const { Engine } = await import('../src/main/engine.js');
const { codexHistory } = await import('../src/main/codex.js');
const { stripHandoff } = await import('../src/main/handoff.js');
const waitFor = async (check) => {
  for (let i = 0; i < 400; i++) { if (check()) return; await delay(20); }
  assert.fail('timed out');
};
let revision = 0;
const reading = (five = 0.2, week = 0.4, secondFive = 0, secondWeek = 0.3) => ({ codex: { at: ++revision, seats: [
  { name: 'seat1', five, week }, { name: 'seat2', five: secondFive, week: secondWeek },
] } });
const refresh = async (usage) => {
  fs.writeFileSync(meter, JSON.stringify(usage));
  engineUsage(Date.now() + 600000);
  await waitFor(() => engineUsage()?.codex?.at === usage.codex.at);
};
let engine;
try {
  assert.equal(codexSeat(null), 'seat1', 'unknown usage preserves the default');
  assert.equal(codexSeat(reading(1)), 'seat1', 'no second login');
  const auth = put('.codex-seat2/auth.json', '{}');
  assert.equal(codexSeat(reading()), 'seat1', 'keep the healthy seat');
  assert.equal(codexSeat(reading(1)), 'seat2', 'five-hour limit');
  assert.equal(codexSeat(reading(0.2, 1)), 'seat2', 'weekly limit');
  assert.equal(codexSeat(reading(1, 0.4, 1)), 'seat1', 'both five-hour windows full');
  assert.equal(codexSeat(reading(1, 0.4, 0.2, 1)), 'seat1', 'second weekly window full');
  const userdata = fs.mkdtempSync(path.join(home, 'userdata-'));
  loadState(userdata);
  state = stateModule.state;
  const events = [];
  engine = new Engine({ emit: (name, data) => events.push([name, data]), notify: () => {}, isFocused: () => true });
  assert.equal(engine.canTake('codex'), true, 'unknown meter keeps Codex usable');
  await waitFor(() => engineUsage() !== null);
  await refresh(reading());
  const send = async (id, text = 'Keep going') => {
    const before = events.filter(([name]) => name === 'conv:run-end').length;
    const result = engine.send({ id, biz: 'home', text, engine: 'codex' });
    await waitFor(() => events.filter(([name]) => name === 'conv:run-end').length > before);
    return result.id;
  };
  const call = () => JSON.parse(fs.readFileSync(calls, 'utf8').trim().split('\n').at(-1));
  const id = await send(null);
  assert.equal(call().home, path.join(home, '.codex'));
  assert.equal(state.runs[id].threadSeat, 'seat1');
  await send(id);
  assert.ok(call().args.includes('resume'), 'healthy seat resumes');
  const old = state.runs[id].thread;
  put(`.codex/sessions/rollout-${old}.jsonl`, JSON.stringify({ type: 'response_item', timestamp: '2026-12-13T20:00:00Z', payload: {
    type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Edited the login page.' }],
  } }));
  await refresh(reading(1));
  assert.equal(engine.canTake('codex'), true, 'second login has room');
  await send(id);
  assert.equal(call().home, path.join(home, '.codex-seat2'));
  assert.ok(!call().args.includes('resume'), 'a thread never resumes on a different seat');
  assert.match(call().prompt, /seat 2 because seat 1's window filled/);
  assert.match(call().prompt, /Codex: Edited the login page\./);
  assert.equal(stripHandoff(call().prompt).trim(), 'Keep going');
  assert.equal(state.runs[id].threadSeat, 'seat2');
  assert.deepEqual(state.runs[id].codexThreads, [old]);
  put('.codex-seat2/sessions/rollout-seat2-new.jsonl', JSON.stringify({ type: 'response_item', timestamp: '2026-12-13T21:00:00Z', payload: {
    type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Added a test.' }],
  } }));
  assert.equal(codexHistory('seat2-new')[0].text, 'Added a test.');
  put('.codex-seat2/sessions/rollout-external-seat2.jsonl', '');
  await send('external-seat2');
  assert.ok(call().args.includes('resume'), 'a seat2 thread opened from outside HQ keeps its seat');
  assert.equal(call().home, path.join(home, '.codex-seat2'));
  assert.deepEqual((await engine.history(id, 'home')).filter((it) => it.t === 'rose').map((it) => it.text), ['Edited the login page.', 'Added a test.']);
  await send(id);
  assert.ok(call().args.includes('resume'));
  assert.equal(call().prompt.trim(), 'Keep going', 'no repeated digest on the same seat');
  loadState(userdata);
  state = stateModule.state;
  for (const c of engine.conversations.values()) clearTimeout(c.idleTimer);
  engine.conversations.clear();
  assert.equal(engine.conv(id, 'home', true).threadSeat, 'seat2', 'seat survives app restart');
  await send(id);
  assert.ok(call().args.includes('resume'));
  await refresh(reading(1, 0.5, 1));
  assert.equal(engine.canTake('codex'), false, 'both seats full: chain skips Codex');
  await refresh(reading(1));
  fs.unlinkSync(auth);
  assert.equal(engine.canTake('codex'), false, 'full seat1 without second login');
  put('.codex-seat2/auth.json', '{}');
  await refresh(reading());
  await send(id);
  assert.equal(call().home, path.join(home, '.codex'));
  assert.ok(!call().args.includes('resume'), 'returning to seat1 starts with a digest');
  assert.match(call().prompt, /Codex: Added a test\./);
  assert.match(call().prompt, /seat 1 because its window has room again/);
  // A stream failure must reach the fallback chain, rather than ending as an interruption.
  const continued = [];
  engine.limitAlt = () => 'glm';
  engine.continueOn = (request) => continued.push(request);
  await send(id, 'FAIL-LIMIT');
  await waitFor(() => continued.length === 1);
  assert.equal(continued[0].engine, 'glm');
  assert.equal(events.filter(([name, data]) => name === 'conv:run-end' && data.id === id).at(-1)[1].status, 'errore');
  assert.equal(state.runs[id].reason, 'limite');
  await refresh(reading(1));
  const c = engine.conversations.get(id);
  c.run = { startedAt: Date.now() };
  engine.finish(c, 'errore', 'limite');
  await waitFor(() => continued.length === 2);
  assert.equal(continued[1].engine, 'codex', 'a full first seat continues on the usable second seat before another engine');
  console.log('Codex seat selection, saved history, SDK environment and limit fallback passed');
} finally {
  engine?.shutdown();
  fs.rmSync(home, { recursive: true, force: true });
}
