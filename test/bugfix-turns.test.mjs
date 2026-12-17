import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getEventListeners } from 'node:events';
import path from 'node:path';
import { test, after } from 'node:test';
import vm from 'node:vm';
import { userData } from './tmp.mjs';

const home = userData();
process.env.HOME = home;
process.env.TMPDIR = home;
const { Engine } = await import('../src/main/engine.js');
const { loadState, saveState, state } = await import('../src/main/state.js');
const { codexInput } = await import('../src/main/codex.js');
const engines = [];
const make = (deps = {}) => {
  const events = [];
  const engine = new Engine({ emit: (ch, p) => events.push([ch, p]), notify() {}, isFocused: () => true, localDeps: deps });
  engine.canTake = () => false;
  engines.push(engine);
  return { engine, events };
};
after(() => {
  for (const engine of engines) for (const c of engine.conversations.values()) {
    clearTimeout(c.stopTimer);
    clearTimeout(c.idleTimer);
    c.abort?.abort();
  }
});
const fresh = () => loadState(fs.mkdtempSync(path.join(home, 'state-')));
const deferred = () => Promise.withResolvers();
const turn = () => new Promise(setImmediate);

test('phone submit preserves an early terminal event and loads saved history for a new chat', async () => {
  const source = fs.readFileSync('phone/public/app.js', 'utf8');
  const submit = source.slice(source.indexOf('async function submit('), source.indexOf('// His words while their files'));
  const S = { attach: [], live: new Map(), sleep: new Set(), ended: new Map(), chatEngine: new Map(), active: null, pickedEngine: new Map(), engine: 'perplexity' };
  const area = { value: 'question', style: {}, dispatchEvent() {} };
  const noop = () => {};
  let loaded;
  const run = vm.runInNewContext(submit + '\nsubmit', {
    S, Event, running: () => false, talk: {}, rose: null, $: () => area, macHere: () => true, short: String, titleFor: String,
    rpc: async () => {
      S.ended.set('id', { status: 'finita', at: Date.now() });
      S.live.set('id', 'stopped');
      return { ok: true, id: 'id', state: 'stopped' };
    },
    loadChat: async () => { loaded = S.active; },
    keepVideoDraft: noop, renderTray: noop, renderEngine: noop, renderReply: noop, keepUnsent: noop,
    fileOf: String, renderChatState: noop, refreshSoon: noop, beat: noop, say1: noop, pushItem: noop,
  });
  assert.equal(await run(), true);
  assert.equal(S.live.get('id'), 'stopped');
  assert.equal(S.ended.get('id')?.status, 'finita');
  assert.equal(loaded, 'id');
});

const fleetPath = path.join(home, 'fleet.json');
fs.writeFileSync(fleetPath, JSON.stringify({ workers: { msi: { host: '100.\x366.20.1' } } }));
const localDeps = (capabilities) => ({
  modelsConfig: { local: { enabled: true } },
  fleetPath,
  fleetStatus: async () => ({}),
  probeNode: async (host) => host === '100.\x366.20.1' ? { ok: true, models: [{ name: 'freenet-msi:qwen3.6-35b-a3b', capabilities }] } : { ok: false },
});

test('a late Local text result cannot finish a replacement turn', { timeout: 2000 }, async () => {
  fresh();
  const called = deferred(), oldReply = deferred(), newReply = deferred();
  let calls = 0;
  const { engine, events } = make({
    ...localDeps(['completion']),
    localDo: () => (++calls === 1 ? (called.resolve(), oldReply.promise) : newReply.promise),
  });
  const { id } = engine.send({ biz: 'home', engine: 'local', text: 'Hello' });
  await called.promise;
  const c = engine.conversations.get(id);
  engine.stop(id);
  engine.finish(c, 'fermata'); // the Stop grace timer has elapsed
  engine.send({ id, biz: 'home', engine: 'local', text: 'Next' });
  const newer = c.run;
  oldReply.resolve({ text: 'Old reply' });
  await turn();
  assert.equal(c.run, newer);
  assert.ok(!events.some(([ch, p]) => ch === 'conv:delta' && p.text === 'Old reply'));
  newReply.resolve({ text: 'New reply' });
  await turn();
});

for (const stop of [true, false]) test(`Local partial stream is saved as ${stop ? 'stopped' : 'failed'}`, { timeout: 2000 }, async () => {
  fresh();
  const streamed = deferred(), release = deferred();
  const { engine, events } = make({
    ...localDeps(['completion', 'tools']),
    query: () => (async function* () {
      yield { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Partial reply' } } };
      streamed.resolve();
      await release.promise;
    })(),
  });
  const { id } = engine.send({ biz: 'home', engine: 'local', text: 'Hello' });
  await streamed.promise;
  if (stop) engine.stop(id);
  release.resolve();
  await turn();
  assert.equal(events.findLast(([ch]) => ch === 'conv:run-end')?.[1].status, stop ? 'fermata' : 'errore');
  assert.equal(state.runs[id].localItems.at(-1).text, 'Partial reply');
});

test('a replaced Claude query cannot publish buffered events into the next turn', async () => {
  fresh();
  const { engine, events } = make();
  const c = engine.conv('claude', 'home');
  const release = deferred();
  const old = (async function* () {
    await release.promise;
    yield { type: 'assistant', message: { content: [{ type: 'text', text: 'Old Claude reply' }] } };
    yield { type: 'result', subtype: 'success' };
  })();
  c.q = old;
  const pump = engine.pump(c, old, { end() {} });
  const current = { startedAt: Date.now() };
  Object.assign(c, { q: {}, run: current });
  release.resolve();
  await pump;
  assert.equal(c.run, current);
  assert.ok(!events.some(([ch]) => ch === 'conv:delta'));
});

test('save failure rolls back a send and a failed final save still settles the UI', () => {
  const { engine, events } = make();
  const dir = fs.mkdtempSync(path.join(home, 'saves-'));
  loadState(dir);
  const block = path.join(dir, 'state.json.tmp');
  fs.mkdirSync(block);
  let launched = 0;
  engine.localTurn = () => { launched++; };
  const id = 'save';
  const attempt = () => engine.send({ id, biz: 'home', engine: 'local', text: 'Hello' });
  assert.equal(attempt().ok, false);
  assert.equal(launched, 0);
  assert.equal(engine.anyRunning(), false);
  assert.equal(state.runs[id], undefined);
  fs.rmdirSync(block);
  assert.equal(attempt().ok, true);
  fs.mkdirSync(block);
  engine.finish(engine.conversations.get(id), 'finita');
  assert.equal(engine.anyRunning(), false);
  const end = events.findLast(([ch]) => ch === 'conv:run-end')?.[1];
  assert.match(end.note, /sav/i);
});

test('Codex images with the same timestamp stay isolated and partial staging is removed', () => {
  const dir = fs.mkdtempSync(path.join(home, 'images-'));
  const img = (s) => ({ data: Buffer.from(s).toString('base64'), type: 'image/png' });
  const now = Date.now;
  Date.now = () => 1234;
  try {
    const one = codexInput('one', [img('one')], dir);
    const two = codexInput('two', [img('two')], dir);
    assert.notEqual(one.input[1].path, two.input[1].path);
    one.cleanup();
    assert.equal(fs.readFileSync(two.input[1].path, 'utf8'), 'two');
    two.cleanup();
    assert.throws(() => codexInput('broken', [img('one'), { type: 'image/png', data: null }], dir));
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally { Date.now = now; }
});

test('Codex staging errors settle the chat without starting a model', async () => {
  fresh();
  const { engine, events } = make();
  const staging = path.join(home, 'hq-codex-images');
  fs.writeFileSync(staging, '');
  const c = engine.conv('codex', 'home');
  c.run = { startedAt: Date.now() };
  c.engine = 'codex';
  await engine.codexTurn(c, 'test', [{ type: 'image/png', data: 'eA==' }]);
  assert.equal(c.run, null);
  assert.equal(events.findLast(([ch]) => ch === 'conv:run-end')?.[1].status, 'errore');
});

test('loading corrupt state preserves it before creating a new state file', () => {
  const dir = fs.mkdtempSync(path.join(home, 'corrupt-'));
  const file = path.join(dir, 'state.json');
  const corrupt = '{"runs":';
  fs.writeFileSync(file, corrupt);
  loadState(dir);
  saveState();
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).runs, {});
  const backup = fs.readdirSync(dir).find((name) => name.startsWith('state.json.unreadable-'));
  assert.ok(backup);
  assert.equal(fs.readFileSync(path.join(dir, backup), 'utf8'), corrupt);
});

test('answered and cleared approval cards release their abort listeners', async () => {
  fresh();
  const { engine } = make();
  const c = engine.conv('approval', 'home');
  const { signal } = new AbortController();
  for (const settle of [() => engine.answer({ cardId: c.pending.keys().next().value, decision: 'deny' }), () => engine.clearPending(c)]) {
    const result = engine.onPermission(c, 'Read', {}, { signal, defaultToNo: true });
    assert.equal(getEventListeners(signal, 'abort').length, 1);
    settle();
    await result;
    assert.equal(getEventListeners(signal, 'abort').length, 0);
  }
});

test('quit aborts process teardown after a turn already finished', () => {
  fresh();
  const { engine } = make();
  const c = engine.conv('teardown', 'home');
  c.abort = new AbortController();
  engine.shutdown();
  assert.equal(c.abort.signal.aborted, true);
});

test('pruning preserves Free transcripts, active runs and failover history', () => {
  fresh();
  Object.assign(state.runs, {
    free: { engine: 'free', freeItems: [{ text: 'reply' }] },
    active: { status: 'in_corso' },
    failover: { failover: { hops: [{ engine: 'claude' }, { engine: 'free' }] } },
  });
  for (let i = 0; i < 205; i++) state.runs[`old-${i}`] = { startedAt: i + 1 };
  saveState();
  assert.ok(state.runs.free && state.runs.active && state.runs.failover);
  assert.equal(Object.keys(state.runs).length, 203);
});

test('a malformed Perplexity request acknowledges its stopped state and keeps the reply', async () => {
  fresh();
  const { engine, events } = make();
  const res = engine.send({ biz: 'home', engine: 'perplexity', text: '/public --mode' });
  assert.equal(res.state, 'stopped');
  assert.ok(events.some(([name]) => name === 'conv:run-end'));
  const history = await engine.history(res.id, 'home');
  assert.match(history.at(-1).text, /Use \/public/);
});

test('a failed final save ends the turn before any automatic handoff', () => {
  const dir = fs.mkdtempSync(path.join(home, 'handoff-save-'));
  loadState(dir);
  const { engine, events } = make();
  engine.localTurn = () => {};
  engine.limitAlt = () => 'claude';
  engine.continueOn = () => assert.fail('handoff attempted with an unsaved turn');
  const { id } = engine.send({ biz: 'home', engine: 'local', text: 'Hello' });
  fs.mkdirSync(path.join(dir, 'state.json.tmp'));
  engine.finish(engine.conversations.get(id), 'errore', 'temporaneo');
  const end = events.findLast(([name]) => name === 'conv:run-end')[1];
  assert.equal(end.intermediate, false);
  assert.equal(end.anyRunning, false);
  assert.match(end.note, /could not be saved/);
});

test('phone puts the words back when a turn fails before the engine kept them', async () => {
  const source = fs.readFileSync('phone/public/app.js', 'utf8');
  const submit = source.slice(source.indexOf('async function submit('), source.indexOf('// His words while their files'));
  const S = { attach: [], items: [], live: new Map(), sleep: new Set(), ended: new Map(), chatEngine: new Map(), active: null, pickedEngine: new Map(), engine: 'codex' };
  const area = { value: 'make it blue', style: {}, dispatchEvent() {} };
  const noop = () => {};
  const shown = [];
  const run = vm.runInNewContext(submit + '\nsubmit', {
    S, Event, running: () => false, talk: {}, rose: null, $: () => area, macHere: () => true, short: String, titleFor: String,
    rpc: async () => {
      S.ended.set('id', { status: 'errore', at: Date.now(), note: 'Could not start.' });
      S.live.set('id', 'stopped');
      area.value = '';
      return { ok: true, id: 'id', state: 'stopped' };
    },
    loadChat: async () => {}, // the history holds no message from this turn
    keepVideoDraft: noop, renderTray: noop, renderEngine: noop, renderReply: noop, keepUnsent: noop,
    fileOf: String, renderChatState: noop, refreshSoon: noop, beat: noop, say1: noop, pushItem: (i) => shown.push(i.t),
  });
  assert.equal(await run(), true);
  assert.equal(area.value, 'make it blue');
  assert.deepEqual(shown, ['user', 'note']);
});

test('a Claude process that ends while the handoff digest loads still ends the run', async () => {
  fresh();
  const { engine, events } = make();
  engine.localTurn = () => {};
  const first = engine.send({ biz: 'home', engine: 'local', text: 'Hello' });
  assert.equal(first.ok, true);
  engine.finish(engine.conversations.get(first.id), 'finita');
  const digest = deferred();
  engine.handoffText = () => digest.promise;
  const pushed = [];
  engine.startQuery = (c) => { c.q = {}; c.input = { push: (m) => pushed.push(m), end() {} }; };
  const res = engine.send({ id: first.id, biz: 'home', engine: 'claude', text: 'Carry on' });
  assert.equal(res.ok, true);
  const c = engine.conversations.get(first.id);
  assert.ok(c.run);
  Object.assign(c, { q: null, input: null }); // the process exits before the digest arrives (pump's finally)
  digest.resolve('digest ');
  await turn();
  assert.equal(c.run, null);
  assert.equal(pushed.length, 0);
  assert.equal(events.findLast(([ch]) => ch === 'conv:run-end')?.[1]?.status, 'errore');
});
