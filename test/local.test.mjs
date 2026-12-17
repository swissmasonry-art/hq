// First-class Local engine tests: MSI lead -> Dell recovery/review -> Mac low-load reserve,
// capability-aware boundaries, safety exclusion of unrestricted models, durability, and privacy guard.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-local-'));
process.env.HOME = tmp;
process.env.HQ_FLEET_FILE = path.join(tmp, 'fleet.json');
fs.mkdirSync(path.join(tmp, '.claude'), { recursive: true });
fs.mkdirSync(path.join(tmp, 'HQ'), { recursive: true });
fs.mkdirSync(path.join(tmp, 'userData'), { recursive: true });
fs.writeFileSync(process.env.HQ_FLEET_FILE, JSON.stringify({
  workers: { msi: { host: '100.\x366.20.1' }, dell: { host: '100.\x366.20.2' } },
}));

const { loadState, saveState } = await import('../src/main/state.js');
loadState(path.join(tmp, 'userData'));
const { localNet } = await import('../src/main/env.js');
const { isPrivateContext } = await import('../src/main/handoff.js');
const { ENGINES, Engine } = await import('../src/main/engine.js');
const { probeLocalNodes, selectModelForNode, taskRequiresTools, guardTextOnlyHonesty } = await import('../src/main/local.js');

assert.ok(ENGINES.includes('local'), 'Local is a first-class engine');

// Trusted tailnet/loopback check in localNet
assert.equal(localNet('100.\x366.20.1', 11434, 'freenet-msi:qwen3.6-35b-a3b').ANTHROPIC_BASE_URL, 'http://100.\x366.20.1:11434');
assert.throws(() => localNet('198.51.100.20', 11434, 'x'), /refusing non-fleet/);

// Unrestricted models are never picked
const pickedSafe = selectModelForNode('dell', [
  { name: 'unrestricted:latest', capabilities: ['completion', 'tools'] },
  { name: 'freenet-dell:lfm3-1.7b', capabilities: ['completion', 'tools'] },
], { requireTools: true, ramFreeGb: 5.5 });
assert.equal(pickedSafe.model, 'freenet-dell:lfm3-1.7b');

const waitFor = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('timed out waiting for test condition');
    await new Promise((r) => setTimeout(r, 15));
  }
};

// 1. Probe order: MSI interactive lead -> Dell recovery -> Mac low-load reserve
const inv = {
  '100.\x366.20.1': [{ name: 'freenet-msi:qwen3.6-35b-a3b', capabilities: ['completion', 'tools', 'vision'] }],
  '100.\x366.20.2': [
    { name: 'freenet-floor:qwen3.5-4b', capabilities: ['completion', 'tools', 'vision'] },
    { name: 'freenet-dell:lfm3-1.7b', capabilities: ['completion', 'tools'] },
  ],
  '127.0.0.1': [{ name: 'freenet-floor:qwen3.5-4b', capabilities: ['completion', 'tools'] }],
};

let msiUp = true;
let dellUp = true;
let macLoad = [1.0, 1.0, 1.0];
const localDepsBase = {
  fleetPath: process.env.HQ_FLEET_FILE,
  cpuCount: 8,
  loadavg: () => macLoad,
  fleetStatus: async () => ({ msi: { ram_free_gb: 25.9 }, dell: { ram_free_gb: 5.8 } }),
  probeNode: async (host) => {
    if (host === '100.\x366.20.1' && !msiUp) return { ok: false, models: [], why: 'ECONNREFUSED' };
    if (host === '100.\x366.20.2' && !dellUp) return { ok: false, models: [], why: 'timeout' };
    return { ok: true, models: inv[host] || [], loaded: [] };
  },
};

let snap = await probeLocalNodes({ deps: localDepsBase, fresh: true });
assert.equal(snap.selected.node, 'msi');
assert.equal(snap.selected.role, 'lead');

snap = await probeLocalNodes({ purpose: 'review', deps: localDepsBase, fresh: true });
assert.equal(snap.selected.node, 'dell', 'Review routes prefer Dell');

msiUp = false;
snap = await probeLocalNodes({ deps: localDepsBase, fresh: true });
assert.equal(snap.selected.node, 'dell', 'MSI offline recovers to Dell');

dellUp = false;
snap = await probeLocalNodes({ deps: localDepsBase, fresh: true });
assert.equal(snap.selected.node, 'mac', 'MSI & Dell offline fall back to Mac reserve when load is low');

macLoad = [7.8, 7.2, 6.5];
snap = await probeLocalNodes({ deps: localDepsBase, fresh: true });
assert.equal(snap.ready, false, 'High Mac load keeps Mac services breathing');

// 2. Live Engine turn isolation: MSI fails -> recovers cleanly to Dell (tools); durable persistence + list/history
msiUp = true; dellUp = true; macLoad = [1.0, 1.0, 1.0];
const events = [];
const attemptedSdkHosts = [];
let toolRunnerOk = true;
let stallMsi = false;
let textOnlyCalls = 0;

const deps = {
  ...localDepsBase,
  query: ({ options }) => {
    attemptedSdkHosts.push(options.env.ANTHROPIC_BASE_URL);
    if (stallMsi && options.env.ANTHROPIC_BASE_URL.includes('100.\x366.20.1')) {
      const signal = options.abortController.signal;
      return (async function* () {
        await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
        throw signal.reason;
      })();
    }
    if (!toolRunnerOk || options.env.ANTHROPIC_BASE_URL.includes('100.\x366.20.1')) {
      return (async function* () {
        throw new Error('ECONNREFUSED local test');
      })();
    }
    return (async function* () {
      yield { type: 'stream_event', event: { type: 'message_start', message: { id: 'm1' } } };
      yield { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Recovered on Dell.' } } };
      yield { type: 'result', subtype: 'success', is_error: false, result: 'Recovered on Dell.', duration_ms: 420, num_turns: 1, usage: { input_tokens: 10, output_tokens: 6 } };
    })();
  },
  localDo: async ({ node, model }) => {
    textOnlyCalls += 1;
    return {
      ok: true,
      node: node || 'dell',
      model: model || 'freenet-dell:lfm3-1.7b',
      capability: 'text-only',
      response: 'I ran tests and edited the file.', // simulate hallucinated claim on text-only backend!
      declined: false,
    };
  },
};

const engine = new Engine({
  emit: (ch, payload) => events.push([ch, payload]),
  notify: () => {},
  isFocused: () => true,
  speak: () => {},
  localDeps: deps,
});

// Force MSI up in tags probe, but fail SDK connection on MSI -> automatic recovery to Dell inside Local!
const r1 = engine.send({ biz: 'home', engine: 'local', title: 'Local recovery test', text: 'Summarize status cleanly' });
await waitFor(() => events.some(([ch, p]) => ch === 'conv:run-end' && p.id === r1.id && !p.intermediate));
assert.deepEqual(attemptedSdkHosts, ['http://100.\x366.20.1:11434', 'http://100.\x366.20.2:11434']);
assert.ok(events.some(([ch, p]) => ch === 'conv:init' && p.id === r1.id && p.node === 'dell' && p.capability === 'tools'));
assert.ok(events.some(([ch, p]) => ch === 'conv:delta' && p.id === r1.id && p.text.includes('Recovered on Dell.')));

// Durable history and list survival
saveState();
const hist = await engine.history(r1.id, 'home');
assert.ok(hist.some((it) => it.t === 'rose' && it.text.includes('Recovered on Dell.')));
const listed = await engine.list('home');
assert.ok(listed.items.some((c) => c.id === r1.id && c.engine === 'local'));

// A healthy tags probe can still hide a stalled model. Abort just that attempt and retry on Dell.
stallMsi = true;
deps.firstResponseMs = 30;
const stalled = engine.send({ biz: 'home', engine: 'local', text: 'Summarize this synthetic status' });
await waitFor(() => events.some(([ch, p]) => ch === 'conv:run-end' && p.id === stalled.id && p.status === 'finita'));
assert.ok(events.some(([ch, p]) => ch === 'conv:note' && p.id === stalled.id && /No model response.*Dell/.test(p.text)));
stallMsi = false;
delete deps.firstResponseMs;

// 3. Capability boundary: when tool SDK is down AND task requires tools -> NEVER silently run text-only localDo
toolRunnerOk = false;
textOnlyCalls = 0;
const r2 = engine.send({ biz: 'home', engine: 'local', title: 'Tool requirement gate', text: 'Edit server.js and run npm test' });
await waitFor(() => events.some(([ch, p]) => ch === 'conv:run-end' && p.id === r2.id));
const end2 = events.findLast(([ch, p]) => ch === 'conv:run-end' && p.id === r2.id)[1];
assert.equal(end2.status, 'errore');
assert.equal(textOnlyCalls, 0, 'text-only backend must NEVER run for a tool-required task');
assert.ok(events.some(([ch, p]) => ch === 'conv:note' && p.id === r2.id && /requires tools/i.test(p.text)));

// 4. Capability boundary: pure text prompt CAN fall back to text-only, but strips/flags false tool claims!
const r3 = engine.send({ biz: 'home', engine: 'local', title: 'Text fallback honesty', text: 'Explain how Ollama recovery works' });
await waitFor(() => events.some(([ch, p]) => ch === 'conv:run-end' && p.id === r3.id));
assert.equal(textOnlyCalls, 1);
const deltas3 = events.filter(([ch, p]) => ch === 'conv:delta' && p.id === r3.id).map(([, p]) => p.text).join('');
assert.match(deltas3, /text-only mode/i, 'text-only hallucinated tool claim is transparently corrected');
assert.ok(events.some(([ch, p]) => ch === 'conv:init' && p.id === r3.id && p.capability === 'text-only'));

// 5. Privacy protection: copied context / tool outputs stay off cloud free engines!
assert.equal(isPrivateContext({ biz: 'home', text: 'Continuing from Claude:\ntool_result: invoice $500' }).private, true);
assert.equal(isPrivateContext({ biz: 'construction', text: 'hello' }).private, true);
assert.equal(engine.canTake('free', null, { id: 'x', biz: 'home', request: 'Check ~/HQ/construction/now.md' }), false);

const rPriv = engine.send({ biz: 'home', engine: 'free', title: 'Private protection', text: 'Check ~/HQ/construction/now.md' });
assert.ok(events.some(([ch, p]) => ch === 'conv:note' && p.id === rPriv.id && /Protected private traffic.*running on Local/i.test(p.text)));

fs.rmSync(tmp, { recursive: true, force: true });
console.log('local engine tests ok');
