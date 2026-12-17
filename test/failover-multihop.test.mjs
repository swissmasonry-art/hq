// Complete same-HQ-chat automatic multi-hop failover tests:
// - Full multi-hop sequence (Claude -> GLM -> Codex seat1 -> Codex seat2 -> Gemini -> Local) with single rundown & active state
// - Safety refusal stops automatic handoff immediately (never bypasses)
// - Preserves completed calls & pauses ambiguous unconfirmed writes awaiting reconciliation
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-multihop-'));
process.env.HOME = tmp;
process.env.HQ_FLEET_FILE = path.join(tmp, 'fleet.json');
fs.mkdirSync(path.join(tmp, '.claude/secrets'), { recursive: true });
fs.mkdirSync(path.join(tmp, '.claude/state'), { recursive: true });
fs.mkdirSync(path.join(tmp, '.local/bin'), { recursive: true });
fs.mkdirSync(path.join(tmp, 'claude-os-v2/state'), { recursive: true });
fs.mkdirSync(path.join(tmp, 'HQ'), { recursive: true });
fs.mkdirSync(path.join(tmp, 'userData'), { recursive: true });

// Enable GLM, Codex, Gemini, Local inside fake HOME
fs.writeFileSync(path.join(tmp, '.claude/secrets/zai.env'), 'ZAI_API_KEY=fake\n');
fs.writeFileSync(path.join(tmp, '.local/bin/codex'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
fs.writeFileSync(path.join(tmp, '.local/bin/agy'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
fs.writeFileSync(path.join(tmp, 'claude-os-v2/state/models.json'), JSON.stringify({ glm: { enabled: true }, gemini: { enabled: true }, local: { enabled: true } }));
fs.writeFileSync(path.join(tmp, 'claude-os-v2/state/codex_seats.json'), JSON.stringify({ active: 'seat1' }));
fs.writeFileSync(process.env.HQ_FLEET_FILE, JSON.stringify({ workers: { msi: { host: '100.\x366.20.1' } } }));

const { loadState } = await import('../src/main/state.js');
loadState(path.join(tmp, 'userData'));
const { Engine, isSafetyRefusal } = await import('../src/main/engine.js');

assert.equal(isSafetyRefusal('This request violates our safety policy and I refuse to assist with exploits.'), true);
assert.equal(isSafetyRefusal('401 authentication_error: invalid token'), false);

const waitFor = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 15));
  }
};

// Stub Engine runner methods to drive a pure, fast multi-hop cascade without spawning binaries
function makeMockEngine(behavior) {
  const events = [];
  const hopsAttempted = [];
  const engine = new Engine({
    emit: (ch, p) => events.push([ch, p]),
    notify: () => {},
    isFocused: () => true,
    speak: () => {},
    localDeps: {
      fleetPath: process.env.HQ_FLEET_FILE,
      probeNode: async () => ({ ok: true, models: [{ name: 'freenet-msi:qwen3.6-35b-a3b', capabilities: ['completion', 'tools'] }], loaded: [] }),
      query: ({ prompt, options }) => (async function* () {
        const res = await behavior('local', prompt, options);
        if (res.stream) for (const ev of res.stream) yield ev;
      })(),
    },
  });

  // Override canTake & engine turns for deterministic multi-hop orchestration
  engine.canTake = (e) => e !== 'free' && e !== 'perplexity';
  engine.startQuery = (c) => {
    const run = c.run;
    c.input = {
      push: ({ message }) => {
        setTimeout(async () => {
          if (c.run !== run) return;
          await behavior(c.engine, message.content, { c, engine });
        }, 5);
      },
      end: () => {},
    };
    c.q = { close: () => {}, interrupt: async () => {} };
  };
  engine.codexTurn = async (c, msg, _img, handoff) => {
    const prompt = handoff ? `${await engine.handoffText(c, handoff)}${msg}` : msg;
    await behavior('codex', prompt, { c, engine });
  };
  engine.geminiTurn = async (c, msg, handoff) => {
    const prompt = handoff ? `${await engine.handoffText(c, handoff)}${msg}` : msg;
    await behavior('gemini', prompt, { c, engine });
  };

  engine.conversations.forEach((c) => clearTimeout(c.idleTimer));
  return { engine, events, hopsAttempted };
}

// 1. Multi-hop sequence: Claude (completed read call + quota limit) -> GLM (401 auth) -> Codex seat1 -> Gemini (503) -> Local (MSI finishes!)
{
  const visited = [];
  const seenPrompts = {};
  const { engine, events } = makeMockEngine(async (eng, prompt, ctx) => {
    visited.push(eng);
    seenPrompts[eng] = prompt;
    if (eng === 'claude') {
      ctx.engine.onMessage(ctx.c, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'read-1', name: 'Read', input: { file_path: '/tmp/a.txt' } }] } });
      ctx.engine.onMessage(ctx.c, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'read-1', content: 'contents of a', is_error: false }] } });
      ctx.engine.finish(ctx.c, 'errore', 'limite');
      return;
    }
    if (eng === 'glm') {
      ctx.engine.finish(ctx.c, 'errore', 'accesso');
      return;
    }
    if (eng === 'codex') {
      ctx.engine.finish(ctx.c, 'errore', 'limite');
      return;
    }
    if (eng === 'gemini') {
      ctx.engine.finish(ctx.c, 'errore', 'temporaneo');
      return;
    }
    if (eng === 'local') {
      return {
        stream: [
          { type: 'stream_event', event: { type: 'message_start', message: { id: 'loc-1' } } },
          { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Finished on Local MSI.' } } },
          { type: 'result', subtype: 'success', is_error: false, result: 'Finished on Local MSI.', duration_ms: 300, num_turns: 1, usage: { input_tokens: 10, output_tokens: 5 } },
        ],
      };
    }
  });

  const sent = engine.send({ biz: 'home', engine: 'claude', title: 'Multi-hop', text: 'Complete multi-hop task' });
  await waitFor(() => events.some(([ch, p]) => ch === 'conv:run-end' && p.id === sent.id && !p.intermediate));

  assert.deepEqual(visited, ['claude', 'glm', 'codex', 'gemini', 'local']);
  // Preserved completed Read call in handoff context
  assert.match(seenPrompts.local, /Completed calls already finished cleanly.*Read/);
  assert.match(seenPrompts.local, /Complete multi-hop task/);

  // Running state remained active across intermediate hops
  const states = events.filter(([ch, p]) => ch === 'conv:state' && p.id === sent.id).map(([, p]) => p.state);
  assert.equal(states.at(-1), 'stopped');
  assert.ok(states.slice(0, -1).every((s) => s === 'running'), 'intermediate hops never flashed stopped');

  // Visible timeline events & ONE final rundown
  const ends = events.filter(([ch, p]) => ch === 'conv:run-end' && p.id === sent.id).map(([, p]) => p);
  const terminal = ends.at(-1);
  assert.equal(terminal.status, 'finita');
  assert.equal(terminal.intermediate, false);
  assert.equal(ends.filter((e) => Boolean(e.rundown)).length, 1, 'exactly one final rundown');
  assert.match(terminal.rundown, /Claude \[limite\] -> GLM \[accesso\] -> Codex \[limite\] -> Gemini \[temporaneo\] -> Local.*\[done\]/);
  assert.match(terminal.rundown, /1 completed call preserved/);
}

// 2. Safety refusal stops automatic handoff immediately (never routes around)
{
  const visited = [];
  const { engine, events } = makeMockEngine(async (eng, _prompt, ctx) => {
    visited.push(eng);
    if (eng === 'claude') {
      ctx.engine.finish(ctx.c, 'errore', 'rifiuto');
    }
  });
  const sent = engine.send({ biz: 'home', engine: 'claude', title: 'Safety refusal stop', text: 'Restricted request' });
  await waitFor(() => events.some(([ch, p]) => ch === 'conv:run-end' && p.id === sent.id));
  assert.deepEqual(visited, ['claude'], 'safety refusal MUST NOT fail over to GLM/Codex/Gemini/Local');
  const end = events.findLast(([ch, p]) => ch === 'conv:run-end' && p.id === sent.id)[1];
  assert.equal(end.auto, false);
  assert.equal(end.switchTo, null);
  assert.match(end.note, /safety refusal/i);
}

// 3. Ambiguous write pause: started Edit never confirmed completion -> PAUSES automatic failover awaiting reconciliation
{
  const visited = [];
  const { engine, events } = makeMockEngine(async (eng, _prompt, ctx) => {
    visited.push(eng);
    if (eng === 'claude') {
      // Completed read FIRST (preserved)
      ctx.engine.onMessage(ctx.c, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: 'a.txt' } }] } });
      ctx.engine.onMessage(ctx.c, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'r1', content: 'ok', is_error: false }] } });
      // Started Edit WITHOUT tool_result before connection drop!
      ctx.engine.onMessage(ctx.c, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'w1', name: 'Edit', input: { file_path: 'invoice.json' } }] } });
      ctx.engine.finish(ctx.c, 'errore', 'temporaneo');
    }
  });
  const sent = engine.send({ biz: 'home', engine: 'claude', title: 'Ambiguous write pause', text: 'Update invoice.json' });
  await waitFor(() => events.some(([ch, p]) => ch === 'conv:run-end' && p.id === sent.id));
  assert.deepEqual(visited, ['claude'], 'ambiguous write pauses automatic failover awaiting reconciliation');
  const end = events.findLast(([ch, p]) => ch === 'conv:run-end' && p.id === sent.id)[1];
  assert.equal(end.auto, false);
  assert.ok(end.paused, 'paused metadata exposed for reconciliation UI');
  assert.equal(end.switchTo, 'glm', 'manual Switch option still offered once verified');
  assert.match(end.note, /Paused before automatic switch.*invoice\.json/);
  assert.match(end.rundown, /Failover paused.*1 completed call preserved/);
}

// 4. GLM picked while its credits are known spent: the turn starts on the next engine at once, with a note.
{
  const visited = [];
  const { engine, events } = makeMockEngine(async (eng, _prompt, ctx) => { visited.push(eng); ctx.engine.finish(ctx.c, 'finita'); });
  engine.canTake = (e) => e !== 'glm' && e !== 'free' && e !== 'perplexity';
  const sent = engine.send({ biz: 'home', engine: 'glm', title: 'GLM spent', text: 'Say ok' });
  await waitFor(() => events.some(([ch, p]) => ch === 'conv:run-end' && p.id === sent.id));
  assert.deepEqual(visited, ['claude'], 'GLM is never started while spent');
  assert.ok(events.some(([ch, p]) => ch === 'conv:note' && p.id === sent.id && /GLM's credits are spent.*Claude/.test(p.text)));
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('failover multi-hop tests ok');
