// A fake Codex executable supplies stdout through the real SDK and Engine event loop. No model calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-delegation-'));
process.env.HOME = home;
const bin = path.join(home, '.local/bin/codex');
fs.mkdirSync(path.dirname(bin), { recursive: true });
fs.writeFileSync(bin, `#!${process.execPath}
const emit = (event) => console.log(JSON.stringify(event));
process.stdin.resume();
process.stdin.on('end', () => {
  const item = (id, command) => ({ id, type: 'command_execution', command, status: 'in_progress', aggregated_output: '' });
  const glm = item('work-a', ${JSON.stringify(`/bin/zsh -lc 'cd /tmp && glm-do "Check the outline"'`)});
  const claude = item('work-b', "claude --model opus -p 'Check the summary'");
  emit({ type: 'thread.started', thread_id: 'c18734c1-5555-4c88-8888-6fbab0da2a90' });
  emit({ type: 'turn.started' });
  emit({ type: 'item.started', item: glm });
  emit({ type: 'item.updated', item: glm });
  emit({ type: 'item.started', item: claude });
  setTimeout(() => {
    emit({ type: 'item.completed', item: { ...glm, exit_code: 0, status: 'completed', aggregated_output: 'Looks good.' } });
    emit({ type: 'turn.completed', usage: {} });
  }, 230);
});
`, { mode: 0o700 });

let engine;
try {
  const { Engine } = await import('../src/main/engine.js');
  const { loadState } = await import('../src/main/state.js');
  const { delegateOf } = await import('../src/main/cards.js');
  const { geminiChip } = await import('../src/main/gemini.js');
  const { codexHistory } = await import('../src/main/codex.js');

  const helper = (command) => delegateOf('Bash', { command })?.engine;
  assert.equal(helper('echo "note; glm-do \'fake\'"'), undefined);
  assert.equal(helper("cat <<'EOF'\n  glm-do 'an example'\nEOF"), undefined);
  assert.equal(helper('~/claude-os-v2/bin/free-do --tools "Draft a headline"'), 'free');
  assert.equal(helper('claude --model opus --print "Check the summary"'), 'claude');
  assert.equal(helper('bash -lc "gem-do \\\"Write a heading\\\""'), 'gemini');
  assert.equal(helper('codex exec "Draft a layout"'), 'codex');
  assert.equal(helper('agy --print "Compare the examples"'), 'gemini');
  assert.deepEqual(delegateOf('Bash', { command: 'perplexity-computer ask "Find primary sources"' }),
    { engine: 'perplexity', label: 'Perplexity', task: 'Find primary sources' });
  assert.equal(helper('perplexity-computer usage'), undefined);
  assert.equal(helper('~/claude-os-v2/bin/model-help local "Check the figures" --effort quick'), 'local');
  assert.equal(helper('model-help free "Classify this public example" --public'), 'free');
  assert.deepEqual(delegateOf('Bash', { command: 'codex-student run "Review a public example"' }),
    { engine: 'codex-student', label: 'Codex Student', task: 'Review a public example' });
  assert.equal(helper('codex-student status'), undefined);
  assert.equal(helper('claude --version'), undefined);
  const g = geminiChip('run_command', { CommandLine: 'cx-do "Draft a layout"' }, true, 'Command exited with code 2.');
  assert.equal(g.delegate, 'codex');
  assert.equal(g.failed, true);
  assert.equal(g.waiting, false);

  loadState(fs.mkdtempSync(path.join(home, 'userdata-')));
  const events = [];
  let live = [];
  engine = new Engine({
    emit: (channel, payload) => {
      events.push([channel, payload]);
      if (channel === 'conv:chip' && payload.toolId === 'work-b') live = engine.liveList()[0].delegates;
    },
    notify: () => {}, isFocused: () => true, speak: () => {},
  });
  const { id } = engine.send({ biz: 'home', text: 'HQ-TEST-MARKER teamwork', engine: 'codex' });
  for (let i = 0; i < 400 && !events.some(([name]) => name === 'conv:run-end'); i++) await delay(20);
  assert.deepEqual(live, [['work-a', 'glm'], ['work-b', 'claude']], 'snapshot reports both helpers: ' + JSON.stringify(events));
  const start = events.filter(([name]) => name === 'conv:chip').map(([, p]) => [p.id, p.toolId, p.delegate, p.waiting]);
  assert.deepEqual(start, [[id, 'work-a', 'glm', true], [id, 'work-b', 'claude', true]]);
  const finish = events.filter(([name]) => name === 'conv:chip-update').map(([, p]) => [p.toolId, p.result, p.failed]);
  assert.deepEqual(finish, [['work-a', 'Looks good.', false], ['work-b', undefined, true]]);
  assert.equal(events.find(([name]) => name === 'conv:run-end')[1].status, 'finita');
  assert.deepEqual(engine.liveList(), [], 'no team stays after the turn ends');
  const rollout = path.join(home, '.codex/sessions/2026/12/13');
  fs.mkdirSync(rollout, { recursive: true });
  const thread = 'c18734c1-5555-4c88-8888-6fbab0da2a90';
  fs.writeFileSync(path.join(rollout, `rollout-2026-12-13T01-00-00-${thread}.jsonl`), [
    { type: 'function_call', name: 'exec_command', call_id: 'helper-1', arguments: JSON.stringify({ cmd: 'glm-do "Check the outline"' }) },
    { type: 'function_call_output', call_id: 'helper-1', output: 'Process exited with code 0\nLooks good.' },
  ].map((payload) => JSON.stringify({ type: 'response_item', payload })).join('\n'));
  assert.deepEqual(codexHistory(thread).map(({ delegate, label }) => [delegate, label]), [['glm', 'GLM worked on: Check the outline']]);
  console.log('Cross-engine tool stream and reconnect snapshot passed');
} finally {
  engine?.shutdown();
  fs.rmSync(home, { recursive: true, force: true });
}
