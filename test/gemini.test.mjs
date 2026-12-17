// Gemini, the fifth engine, with no model call: a fake agy prints the stream-json events the real one does (checked
// live 2026-11-30: init, step_update for responses and tools, result). The turn's text, chips and step list; the
// conversation id kept and resumed; a quota stop resting Gemini for bin/ask and moving the turn down the chain;
// digests in and out of Gemini; the saved transcript as history; the list; gem-do cards. node test/gemini.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-gemini-'));
process.env.HOME = home; // before any import: env.js, gemini.js and state.js read the home folder once
const put = (rel, text, mode = 0o644) => { const p = path.join(home, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text, { mode }); return p; };
put('claude-os-v2/state/models.json', JSON.stringify({ glm: { enabled: true }, gemini: { enabled: true } }));
put('.claude/secrets/zai.env', 'ZAI_API_KEY="zai-test-key-not-real"\n');
const noticeLog = path.join(home, 'gemini-notices.jsonl');
put('claude-os-v2/core/gemini.py', `
import json, time, sys
from pathlib import Path
cooldown = Path(__file__).parent.parent / 'state/gemini_cooldown.json'
if sys.argv[1] == 'success':
    cooldown.unlink(missing_ok=True)
else:
    cooldown.write_text(json.dumps({'until': time.time() + 18_000}))
with Path(${JSON.stringify(noticeLog)}).open('a') as stream:
    stream.write(json.dumps([*sys.argv[1:], sys.stdin.read().strip()]) + '\\n')
`);

// The fake agy: logs its argv, answers by what the prompt asks for.
const CONV = '7a6275bf-ddfb-4ec4-8604-d09b946f055d';
const argLog = path.join(home, 'agy-args.jsonl');
const fake = put('fake-agy.mjs', `
import fs from 'node:fs';
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(argLog)}, JSON.stringify({ args, key: process.env.GEMINI_API_KEY ?? null, engine: process.env.OS_ENGINE }) + '\\n');
const prompt = args[args.indexOf('-p') + 1];
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
const id = ${JSON.stringify(CONV)};
if (prompt.includes('SIGNED-OUT')) { console.log('Authentication required. Visit https://accounts.google.com/...'); process.exit(1); }
out({ event: 'init', conversation_id: id, init: { cwd: process.cwd(), tools: [], permission_mode: 'always-proceed' } });
if (prompt.includes('STREAM-RESET')) { out({ event: 'step_update', step_update: { conversation_id: id, step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'The login page hit its quota of' } }); out({ event: 'result', result: { conversation_id: id, status: 'ERROR', error: { message: 'INTERNAL: stream reset by peer' }, response: 'The login page hit its quota of' } }); process.exit(1); }
if (prompt.includes('CAPACITY')) { out({ event: 'result', result: { conversation_id: id, status: 'ERROR', error: { message: 'RESOURCE_EXHAUSTED: temporary capacity (429)' } } }); process.exit(1); }
if (prompt.includes('LONG')) { out({ event: 'init', conversation_id: 'long-1', init: {} }); (await import('node:child_process')).spawn('sleep', ['41.7'], { stdio: 'ignore' }); fs.writeFileSync(${JSON.stringify(path.join(home, 'long-started'))}, ''); setInterval(() => {}, 1000); await new Promise(() => {}); }
if (prompt.includes('QUOTA')) { out({ event: 'result', result: { conversation_id: id, status: 'ERROR', error: { message: 'RESOURCE_EXHAUSTED: quota exceeded' } } }); process.exit(1); }
const step = (o) => out({ event: 'step_update', step_update: { conversation_id: id, ...o } });
step({ step_index: 0, state: 'DONE', step_type: 'user_input' });
step({ step_index: 1, state: 'ACTIVE', step_type: 'tool', tool_name: 'update_steps', tool_info: { name: 'update_steps', parameters: { steps: [{ status: 'in_progress', title: 'Edit' }, { status: 'pending', title: 'Check' }] } } });
step({ step_index: 2, state: 'ACTIVE', step_type: 'tool', tool_name: 'edit_file', tool_info: { name: 'edit_file', parameters: { Path: '/w/note.txt' } } });
step({ step_index: 2, state: 'DONE', step_type: 'tool', tool_name: 'edit_file', tool_info: { name: 'edit_file', parameters: { Path: '/w/note.txt' } } });
step({ step_index: 3, state: 'DONE', step_type: 'tool', tool_name: 'run_command', tool_info: { name: 'run_command', parameters: { CommandLine: 'false' }, output: 'Command exited with code 1.' } });
step({ step_index: 4, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'Edited ' });
step({ step_index: 4, state: 'DONE', step_type: 'agent_response', text_delta: 'the note.\\n' });
step({ step_index: 5, state: 'ACTIVE', step_type: 'tool', tool_name: 'run_command', tool_info: { parameters: { CommandLine: 'free-do "Check the note"' } } });
step({ step_index: 5, state: 'DONE', step_type: 'tool', tool_name: 'run_command', tool_info: { parameters: { CommandLine: 'free-do "Check the note"' }, output: 'Looks good.' } });
out({ event: 'result', result: { conversation_id: id, status: 'SUCCESS', response: 'Edited the note.', num_turns: 1, usage: { input_tokens: 10, cache_read_tokens: 5, output_tokens: 3 } } });
`);
put('.local/bin/agy', `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(fake)} "$@"\n`, 0o755);
const argsOf = () => fs.readFileSync(argLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const notices = () => fs.existsSync(noticeLog) ? fs.readFileSync(noticeLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];

const { geminiArgs, geminiChip, geminiHistory, geminiPersona, geminiTodos, geminiTranscript } = await import('../src/main/gemini.js');
const { geminiNet, geminiRestUntil, GEMINI_COOLDOWN } = await import('../src/main/env.js');
const { delegateOf, chipStates } = await import('../src/main/cards.js');
const { Engine, ENGINES, LIMIT_CHAIN, REASONS, settingsOf, errorReason } = await import('../src/main/engine.js');
const { digestOf } = await import('../src/main/handoff.js');
const { loadState, state } = await import('../src/main/state.js');
const until = (ok, ms = 8000) => new Promise((resolve, reject) => {
  const t0 = Date.now();
  const tick = () => (ok() ? resolve() : Date.now() - t0 > ms ? reject(new Error('timed out')) : setTimeout(tick, 20));
  tick();
});

// 1. The pieces.
assert.ok(ENGINES.includes('gemini'));
assert.deepEqual(geminiArgs({ prompt: 'hi', mode: 'full' }), ['--dangerously-skip-permissions', '--disable-slash-commands', '--output-format', 'stream-json', '-p', 'hi']);
assert.deepEqual(geminiArgs({ prompt: 'hi', conversation: 'c1', mode: 'default', model: 'gemini-3.8-flash-low' }).slice(0, 5), ['--model', 'gemini-3.8-flash-low', '--conversation', 'c1', '--sandbox'], 'Cards and Auto keep the shell restricted');
assert.deepEqual(geminiChip('run_command', { CommandLine: 'ls -la' }, true, 'Command exited with code 0.'), { label: 'Command: ls -la', waiting: false });
assert.equal(geminiChip('run_command', { CommandLine: 'false' }, true, 'Command exited with code 2.').label, 'Command failed: false');
assert.deepEqual(geminiChip('write_to_file', { TargetFile: '"/w/a.md"' }, true), { label: 'Edited a.md', waiting: false, file: '/w/a.md', edit: true }, 'the transcript keeps quoted args');
assert.equal(geminiChip('search_web', { query: 'antigravity' }, false).label, 'Searched the web: antigravity');
assert.equal(geminiChip('update_steps', {}), null, 'the step list goes to the plan view');
assert.deepEqual(geminiTodos([{ status: 'done', title: 'a' }, { status: 'in_progress', title: 'b' }, { status: 'pending', title: 'c' }]).map((t) => t.status), ['completed', 'in_progress', 'pending']);

// 2. The door: on, installed, the free API key never in its env; a rest steers only the chain.
process.env.GEMINI_API_KEY = 'free-api-key-not-the-plan';
const net = geminiNet();
assert.equal(net.env.GEMINI_API_KEY, undefined, 'the free Gemini API key never stands in for the plan');
assert.equal(net.env.OS_ENGINE, 'gemini');
put('claude-os-v2/state/gemini_cooldown.json', JSON.stringify({ until: Date.now() / 1000 + 3600 }));
assert.throws(() => geminiNet(), /resting/);
assert.ok(geminiNet({ rest: false }), 'his own pick still tries');
fs.rmSync(GEMINI_COOLDOWN);
put('claude-os-v2/state/models.json', JSON.stringify({ glm: { enabled: true }, gemini: { enabled: false } }));
assert.throws(() => geminiNet({ rest: false }), /disabled/);
put('claude-os-v2/state/models.json', JSON.stringify({ glm: { enabled: true }, gemini: { enabled: true } }));

// 3. gem-do in a Claude chat is a Gemini card.
assert.deepEqual(delegateOf('Bash', { command: '~/claude-os-v2/bin/gem-do "Find the 2026 code changes" --timeout 600' }), { engine: 'gemini', label: 'Gemini', task: 'Find the 2026 code changes' });
assert.equal(chipStates('Bash', { command: 'gem-do "x"' }).delegate, 'gemini');

// 4. A real turn through the fake agy.
loadState(fs.mkdtempSync(path.join(home, 'userdata-')));
state.perm = 'full';
const events = [];
const engine = new Engine({ emit: (ch, p) => events.push([ch, p]), notify: () => {}, isFocused: () => true, speak: () => {} });
const starts = [];
engine.startQuery = (c) => {
  const pushed = [];
  starts.push({ engine: c.engine, resume: Boolean(c.claude), pushed });
  c.q = { close: () => {}, supportedCommands: async () => [], getContextUsage: async () => ({}) };
  c.input = { push: (m) => pushed.push(m.message.content), end: () => {} };
  c.settings = settingsOf(c);
};
const ended = (id) => events.filter(([ch, p]) => ch === 'conv:run-end' && p.id === id);

const { id } = engine.send({ biz: 'home', text: 'Edit the note', engine: 'gemini', images: [{ type: 'image/png', data: 'AAAA' }] });
const c = engine.conversations.get(id);
await until(() => ended(id).length === 1);
assert.equal(ended(id)[0][1].status, 'finita');
let call = argsOf().at(-1);
assert.equal(call.key, null, 'no API key reached agy');
assert.equal(call.engine, 'gemini');
assert.ok(!call.args.includes('--conversation'), 'a new thread');
assert.ok(call.args.at(-1).startsWith(geminiPersona()), 'the first message says where it runs');
assert.ok(call.args.at(-1).endsWith('Edit the note'), 'his words, no picture inline (agy opens the path)');
assert.equal(c.gem, CONV);
assert.equal(state.runs[id].gem, CONV, 'the conversation id is saved with the run');
const said = events.filter(([ch, p]) => ch === 'conv:delta' && p.id === id).map(([, p]) => p.text).join('');
assert.equal(said, 'Edited the note.\n');
const chipIds = events.filter(([ch, p]) => ch === 'conv:chip' && p.id === id).map(([, p]) => p.label);
assert.deepEqual(chipIds, ['Waiting: note.txt', 'Command failed: false', 'Free is working on: Check the note']);
assert.ok(events.some(([ch, p]) => ch === 'conv:chip' && p.delegate === 'free' && p.waiting));
assert.ok(events.some(([ch, p]) => ch === 'conv:chip-update' && p.result === 'Looks good.' && p.failed === false));
assert.ok(events.some(([ch, p]) => ch === 'conv:chip-update' && p.label === 'Edited note.txt'));
assert.deepEqual(events.find(([ch]) => ch === 'conv:todos')[1].todos.map((t) => t.content), ['Edit', 'Check']);
assert.ok(events.some(([ch, p]) => ch === 'conv:init' && p.engine === 'gemini'));

// An explicitly selected Gemini turn still tries. Its success clears an older local cooldown.
await until(() => notices().length === 1);
put('claude-os-v2/state/gemini_cooldown.json', JSON.stringify({ until: Date.now() / 1000 + 3600 }));
engine.send({ id, biz: 'home', text: 'And again' });
await until(() => ended(id).length === 2);
await until(() => notices().length === 2);
assert.deepEqual(notices().map(([event]) => event), ['success', 'success']);
assert.equal(geminiRestUntil(), 0);
call = argsOf().at(-1);
assert.deepEqual(call.args.slice(call.args.indexOf('--conversation'), call.args.indexOf('--conversation') + 2), ['--conversation', CONV]);
assert.equal(call.args.at(-1), 'And again');

// agy's saved transcript of the turns above (the fake does not write one).
const t = (s) => new Date(Date.parse('2026-11-30T22:00:00Z') + s * 1000).toISOString();
put(path.relative(home, geminiTranscript(CONV)), [
  { step_index: 0, type: 'USER_INPUT', created_at: t(1), content: `<USER_REQUEST>\n${geminiPersona()}<hq-handoff from="Claude">x</hq-handoff>\n\nEdit the note\n\nAttached files:\n- /w/HQ/_inbox/attachments/a.png\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nThe current local time is: now.\n</ADDITIONAL_METADATA>` },
  { step_index: 1, type: 'PLANNER_RESPONSE', created_at: t(2), tool_calls: [{ name: 'write_to_file', args: { TargetFile: '"/w/note.txt"' } }] },
  { step_index: 2, type: 'PLANNER_RESPONSE', created_at: t(3), content: 'Edited the note.' },
  { step_index: 3, type: 'USER_INPUT', created_at: t(4), content: '<USER_REQUEST>\n<hq-continue>Claude reached its usage limit</hq-continue>\n</USER_REQUEST>' },
].map((r) => JSON.stringify(r)).join('\n'));

// 5. A quota stop: Gemini rests for bin/ask too, and the turn moves down the chain to Claude on its own.
state.usage = null;
engine.send({ id, biz: 'home', text: 'QUOTA please' });
await until(() => ended(id).length === 3);
let end = ended(id)[2][1];
assert.deepEqual([end.status, end.switchTo, end.auto, end.note], ['errore', 'claude', true, 'Gemini reached its limit. Continuing on Claude.']);
assert.ok(geminiRestUntil() > Date.now() + 4 * 3600e3, 'state/gemini_cooldown.json written for bin/ask');
assert.deepEqual(notices().at(-1).slice(2), ['quota', 'ERROR RESOURCE_EXHAUSTED: quota exceeded']);
await until(() => starts.length === 1);
assert.equal(starts[0].engine, 'claude');
assert.match(starts[0].pushed.at(-1), /^<hq-handoff from="Gemini">[\s\S]*User: Edit the note\n[\s\S]*<\/hq-handoff>\n\n<hq-continue>Gemini stopped before it finished/, 'Claude gets the Gemini part and the unfinished request');
// Claude runs out too: GLM is next (Gemini was tried and rests).
engine.finish(c, 'errore', 'limite');
end = ended(id).at(-1)[1];
assert.deepEqual([end.switchTo, end.auto], ['glm', true]);
await until(() => starts.length === 2);
assert.equal(starts[1].engine, 'glm');
// GLM too: nothing untried can take it (no Codex, no free net in this HOME): Claude is offered as a tap.
engine.finish(c, 'errore', 'limite');
end = ended(id).at(-1)[1];
assert.deepEqual([end.switchTo, end.auto, end.note], ['claude', false, 'GLM reached its limit.']);
await new Promise((r) => setTimeout(r, 30));
assert.equal(starts.length, 2, 'no ping-pong');

// 6. The chain order (operator.md 38: interactive chats move to GLM first, then Codex, Gemini, the free net last).
assert.deepEqual(LIMIT_CHAIN.claude, ['glm', 'codex', 'gemini', 'perplexity', 'free', 'local']);
fs.rmSync(GEMINI_COOLDOWN);
state.usage = { five: 1, fiveAt: Date.now(), week: 0.5, weekAt: Date.now() };
put('claude-os-v2/state/glm_quota.json', JSON.stringify({ observed_at: Date.now() / 1000, five_hour: { used_pct: 100, resets_at: Date.now() / 1000 + 3600 } }));
assert.equal(engine.limitAlt('claude'), 'gemini', 'GLM spent, no Codex here: Gemini');
assert.equal(engine.limitAlt('codex'), 'gemini');
put('.local/bin/codex', '#!/bin/sh\n', 0o755);
assert.equal(engine.limitAlt('claude'), 'codex', 'Codex before Gemini');
put('.claude/secrets/omniroute.env', 'OMNIROUTE_API_KEY=sk-loopback-test\n');
const fleetCfg = path.join(os.homedir(), 'claude-os-v2/state/fleet.json');
fs.mkdirSync(path.dirname(fleetCfg), { recursive: true });
fs.writeFileSync(fleetCfg, JSON.stringify({ workers: { msi: { host: '100.\x366.10.1' } } }));
assert.equal(engine.limitAlt('claude', new Set(['claude', 'codex', 'gemini'])), 'local', 'Local is the final stop for context without a standalone public question');
fs.rmSync(fleetCfg, { force: true });
assert.equal(errorReason('RESOURCE_EXHAUSTED: quota exceeded'), 'limite');
assert.equal(errorReason('Authentication required.'), 'accesso');
state.usage = null;
fs.rmSync(path.join(home, 'claude-os-v2/state/glm_quota.json'));

// 7. A signed-out agy: a plain note, Gemini rests, the turn moves on.
const signedOut = engine.send({ biz: 'home', text: 'SIGNED-OUT', engine: 'gemini' });
await until(() => ended(signedOut.id).length === 1);
end = ended(signedOut.id)[0][1];
assert.equal(end.note, 'Gemini is signed out. Continuing on Claude.');
assert.ok(geminiRestUntil() > Date.now());
assert.equal(notices().at(-1)[2], 'auth', 'sign-in is reported separately from plan limits');
fs.rmSync(GEMINI_COOLDOWN);
await until(() => starts.length === 3);
assert.match(starts[2].pushed.at(-1), /<hq-continue>[\s\S]*The request:\nSIGNED-OUT<\/hq-continue>$/, 'agy never saved his message: it goes along with the turn');
engine.finish(engine.conversations.get(signedOut.id), 'finita');

// 7b. An error that is not a quota or a login (its partial answer talks about both): a plain error, no rest, no switch.
const reset = engine.send({ biz: 'home', text: 'STREAM-RESET', engine: 'gemini' });
await until(() => ended(reset.id).length === 1);
end = ended(reset.id)[0][1];
assert.deepEqual([end.status, end.switchTo ?? null, end.note], ['errore', null, REASONS.errore]);
assert.equal(geminiRestUntil(), 0, 'no cooldown for the OS');
assert.equal(notices().length, 4, 'a partial answer mentioning quota does not reach the tracker');

const capacity = engine.send({ biz: 'home', text: 'CAPACITY', engine: 'gemini' });
await until(() => ended(capacity.id).length === 1);
end = ended(capacity.id)[0][1];
assert.equal(end.note, 'Gemini is temporarily unavailable. Continuing on Claude.');
assert.equal(notices().at(-1)[2], 'retry', 'resource exhaustion alone is a transient retry');
await until(() => starts.at(-1)?.pushed.at(-1)?.includes('CAPACITY'));
engine.finish(engine.conversations.get(capacity.id), 'finita');
fs.rmSync(GEMINI_COOLDOWN);

// 7c. Gemini switched off in the OS (gemini.enabled false) while a chat is on it: the turn moves on, not "write again".
put('claude-os-v2/state/models.json', JSON.stringify({ glm: { enabled: true }, gemini: { enabled: false } }));
const off = engine.send({ biz: 'home', text: 'TURNED-OFF', engine: 'gemini' });
await until(() => ended(off.id).length === 1);
end = ended(off.id)[0][1];
assert.deepEqual([end.status, end.switchTo, end.auto, end.note], ['errore', 'claude', true, 'Gemini is turned off. Continuing on Claude.']);
await until(() => starts.at(-1)?.pushed.at(-1)?.includes('TURNED-OFF'));
engine.finish(engine.conversations.get(off.id), 'finita');
put('claude-os-v2/state/models.json', JSON.stringify({ glm: { enabled: true }, gemini: { enabled: true } }));

// Claude's plan counts as full only until its reset (the shared status-line file has the times).
put('.claude/state/rate_limits.json', JSON.stringify({ updated_at: Date.now() / 1000, five_hour: { used_percentage: 100, resets_at: Date.now() / 1000 + 600 } }));
assert.equal(engine.canTake('claude'), false);
put('.claude/state/rate_limits.json', JSON.stringify({ updated_at: Date.now() / 1000, five_hour: { used_percentage: 100, resets_at: Date.now() / 1000 - 60 }, seven_day: { used_percentage: 40, resets_at: Date.now() / 1000 + 86400 } }));
assert.equal(engine.canTake('claude'), true, 'the 5-hour window has reset');
fs.rmSync(path.join(home, '.claude/state/rate_limits.json'));

// 8. History from the saved transcript (written above): his words (no persona, digest or HQ's continue note), replies and chips.
const h = geminiHistory(CONV);
assert.deepEqual(h.map((i) => i.t), ['user', 'chip', 'rose']);
assert.equal(h[0].text, 'Edit the note');
assert.deepEqual(h[0].files.map((f) => f.path), ['/w/HQ/_inbox/attachments/a.png']);
assert.deepEqual([h[1].label, h[1].file], ['Edited note.txt', '/w/note.txt']);

// Out of Gemini into Codex: the digest names Gemini's replies as Gemini's.
const turns = [];
engine.codexTurn = async (cc, text, images, handoff) => { turns.push((await engine.handoffText(cc, handoff)) + text); };
engine.claudeItems = async () => [];
engine.send({ id, biz: 'home', text: 'Codex, check it', engine: 'codex' });
await until(() => turns.length === 1);
assert.match(turns[0], /^<hq-handoff from="GLM">[\s\S]*Gemini: Edited the note\.[\s\S]*Codex, check it$/);
engine.finish(c, 'finita');
assert.match(digestOf([{ t: 'rose', text: 'hi', by: 'gemini', at: 1 }], 'claude'), /Gemini: hi/);

// 9. A chat that lives only on Gemini is in the list, and its history comes from the transcript.
state.runs['gemini-only'] = { biz: 'home', engine: 'gemini', gem: CONV, title: 'Only on Gemini', status: 'finita', endedAt: 5, seen: true };
const { items } = await engine.list('home');
assert.deepEqual(items.filter((i) => i.id === 'gemini-only').map((i) => [i.engine, i.title]), [['gemini', 'Only on Gemini']], 'listed without a Claude session');
const hist = await engine.history(id, 'home');
assert.ok(hist.some((i) => i.text === 'Edited the note.'), 'the Gemini part is in the chat');
assert.deepEqual(hist.filter((i) => i.t === 'divider').map((i) => `${i.from}>${i.engine}`), ['gemini>claude', 'claude>glm', 'glm>codex']);

// The digest back from Gemini keeps the request that opened it: agy stamps whole seconds, the switch has milliseconds.
const opened = Date.parse(t(1)) + 700;
state.runs[id].segments.push({ engine: 'claude', at: opened - 5000 }, { engine: 'gemini', at: opened });
c.engine = 'claude';
const back = await engine.handoffText(c, { from: 'gemini', since: opened });
assert.match(back, /User: Edit the note/);

// 9b. HQ quits mid-turn: the agy turn ends, and so does the command it started (its own process group).
const { spawnSync } = await import('node:child_process');
const alive = () => spawnSync('pgrep', ['-f', 'sleep 41.7']).status === 0;
engine.send({ biz: 'home', text: 'LONG', engine: 'gemini' });
await until(() => fs.existsSync(path.join(home, 'long-started')) && alive());
engine.shutdown();
await until(() => !alive());

// 10. A Codex limit hands the turn to Claude; the codex process dying afterwards must not end Claude's run.
put('fake-codex.mjs', `
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
out({ type: 'thread.started', thread_id: 'th-1' });
out({ type: 'turn.started' });
out({ type: 'turn.failed', error: { message: "You've hit your usage limit." } });
setTimeout(() => { process.stderr.write("ERROR: You've hit your usage limit.\\n"); process.exit(1); }, 150);
`);
put('.local/bin/codex', `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(path.join(home, 'fake-codex.mjs'))} "$@"\n`, 0o755);
const ev2 = [];
const e2 = new Engine({ emit: (ch, p) => ev2.push([ch, p]), notify: () => {}, isFocused: () => true, speak: () => {} });
const s2 = [];
e2.startQuery = (cc) => { s2.push(cc.engine); cc.q = { close: () => {}, interrupt: async () => {} }; cc.input = { push: () => {}, end: () => {} }; cc.settings = settingsOf(cc); };
e2.claudeItems = async () => [];
state.usage = null;
const cx = e2.send({ biz: 'home', text: 'do it', engine: 'codex' });
await until(() => s2.length === 1);
await new Promise((r) => setTimeout(r, 1500)); // the codex process has exited by now
const ends2 = ev2.filter(([ch, p]) => ch === 'conv:run-end' && p.id === cx.id).map(([, p]) => p.note);
assert.deepEqual(ends2, ['Codex reached its limit. Continuing on Claude.'], 'one hand-over, and Claude keeps running');
assert.ok(e2.conversations.get(cx.id).run, 'the Claude run is still on');
e2.shutdown();
fs.rmSync(home, { recursive: true, force: true });
console.log('gemini ok');
process.exit(0);
