// Switching engines inside one chat, no model call. Claude <-> GLM resume the same session (the process restarts on
// the new engine; the session id stays); a usage limit moves the turn to the other plan once on its own; Claude <->
// Codex hands over a digest; the history merges both sides with a divider at each switch; glm-do / cx-do calls become
// engine cards. Throwaway HOME, stubbed processes. node test/switch.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-switch-'));
process.env.HOME = home; // before any import: env.js, codex.js and state.js read the home folder once
const put = (rel, text) => { const p = path.join(home, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
put('claude-os-v2/state/models.json', JSON.stringify({ glm: { enabled: true } }));
put('.claude/secrets/zai.env', 'ZAI_API_KEY="zai-test-key-not-real"\n');

const { digestOf, handoffSince, mergeHistory, stripHandoff, withSegment, continueText } = await import('../src/main/handoff.js');
const { chipStates, delegateOf } = await import('../src/main/cards.js');
const { Engine, settingsOf, threadOf, errorReason, REASONS, PIC_COUNT, PIC_BUDGET } = await import('../src/main/engine.js');
const { loadState, state } = await import('../src/main/state.js');

// 1. Segments and where a handoff starts.
let segs = withSegment({ engine: 'claude' }, 'claude', 10);
assert.deepEqual(segs, [{ engine: 'claude', at: 0 }], 'a chat from before has its one engine as the first segment');
segs = withSegment({ segments: segs }, 'glm', 20);
segs = withSegment({ segments: segs }, 'glm', 25);
assert.equal(segs.length, 2, 'the same engine again is not a switch');
segs = withSegment({ segments: segs }, 'codex', 30);
assert.equal(handoffSince(segs, 'claude'), 30, 'Claude Code held it until Codex took over');
assert.equal(handoffSince([{ engine: 'claude', at: 0 }], 'codex'), 0, 'Codex never had it: the whole chat');

// 2. The digest and its removal from the chat.
const items = [
  { t: 'user', text: 'old question', at: 5 },
  { t: 'user', text: 'Fix the login page', at: 100 },
  { t: 'chip', label: 'Edited login.js', file: '/x/login.js', at: 101 },
  { t: 'rose', text: 'Done: the form posts again.', at: null },
  { t: 'user', text: 'Now add a test', at: 120 },
];
const d = digestOf(items, 'glm', 50);
assert.match(d, /^<hq-handoff from="GLM">/);
assert.ok(!d.includes('old question'), 'only what happened since the switch');
assert.match(d, /User: Fix the login page\nGLM: Done: the form posts again\.\nUser: Now add a test/);
assert.match(d, /Files touched: \/x\/login\.js/);
assert.match(d, /Open task: Now add a test/);
assert.equal(stripHandoff(`${d}Carry on`), 'Carry on', 'the chat shows his words, not the digest');
assert.equal(digestOf([], 'claude'), '', 'nothing to hand over: no digest');
const long = digestOf(Array.from({ length: 40 }, (_, i) => ({ t: 'user', text: `${i} ${'x'.repeat(1000)}`, at: i })), 'claude');
assert.ok(long.length < 12000 && long.includes('39 x') && !long.includes('\nUser: 0 x'), 'a long chat keeps its newest part');
assert.match(continueText('claude'), /^<hq-continue>Claude stopped before it finished/);
assert.match(continueText('gemini', 'Fix the gate'), /\nThe request:\nFix the gate<\/hq-continue>$/);

// 3. The merged history: time order, a divider at each switch, before the message that made it.
const merged = mergeHistory([[{ t: 'user', text: 'a', at: 10 }, { t: 'rose', text: 'b', at: 11 }, { t: 'user', text: 'e', at: 41 }], [{ t: 'user', text: 'c', at: 21 }, { t: 'rose', text: 'd', at: 22 }]],
  [{ engine: 'claude', at: 0 }, { engine: 'codex', at: 20 }, { engine: 'glm', at: 40 }]);
assert.deepEqual(merged.map((i) => i.t === 'divider' ? `|${i.from}>${i.engine}` : i.text).join(' '), 'a b |claude>codex c d |codex>glm e');

// 4. Engine cards: Claude handing work to GLM or Codex.
assert.deepEqual(delegateOf('Bash', { command: '~/claude-os-v2/bin/glm-do "Summarize the README\nand more"' }), { engine: 'glm', label: 'GLM', task: 'Summarize the README' });
assert.deepEqual(delegateOf('Bash', { command: "~/claude-os-v2/bin/cx-do 'Fix the flaky test' --profile quick" }), { engine: 'codex', label: 'Codex', task: 'Fix the flaky test' });
assert.equal(delegateOf('Bash', { command: "~/claude-os-v2/bin/glm-do \"$(cat <<'EOF'\nWrite the plan\nEOF\n)\"" }).task, 'Write the plan');
assert.equal(delegateOf('Bash', { command: 'echo glm-done' }), null);
assert.equal(delegateOf('Read', { command: 'glm-do x' }), null);
assert.deepEqual(chipStates('Bash', { command: 'cx-do "Ship it"' }), { wait: 'Codex is working on: Ship it', done: 'Codex worked on: Ship it', fail: 'Codex did not finish: Ship it', delegate: 'codex' });

// 5. The engine: stubbed processes record what a real start would do.
loadState(fs.mkdtempSync(path.join(home, 'userdata-')));
const events = [];
const engine = new Engine({ emit: (ch, p) => events.push([ch, p]), notify: () => {}, isFocused: () => true, speak: () => {} });
const starts = [];
let closed = 0;
engine.startQuery = (c) => {
  const pushed = [];
  starts.push({ engine: c.engine, resume: Boolean(c.claude), pushed });
  c.q = { close: () => { closed++; }, supportedCommands: async () => [], getContextUsage: async () => ({}) };
  c.input = { push: (m) => pushed.push(m.message.content), end: () => {} };
  c.settings = settingsOf(c);
};
const turns = [];
engine.codexTurn = async (c, text, images, handoff) => { turns.push({ text, handoff, full: handoff ? (await engine.handoffText(c, handoff)) + text : text }); };
const said = (i) => new Promise((r) => setTimeout(() => r(starts[i].pushed.at(-1)), 5));

// A new Claude chat: a new session id, no resume.
const { id } = engine.send({ biz: 'home', text: 'Reply only: hello', engine: 'claude' });
const c = engine.conversations.get(id);
assert.equal(starts[0].resume, false);
engine.onMessage(c, { type: 'system', subtype: 'init', mcp_servers: [] });
assert.equal(c.claude, true, 'the session exists once the engine says init');
engine.finish(c, 'finita');

// Claude -> GLM: the process restarts on GLM and resumes the same session.
engine.send({ id, biz: 'home', text: 'Now on GLM', engine: 'glm' });
assert.equal(closed, 1, 'the Claude process closed');
assert.deepEqual([starts[1].engine, starts[1].resume], ['glm', true], 'GLM resumes the same session');
assert.equal(await said(1), 'Now on GLM', 'no digest inside the same session');
assert.deepEqual(state.runs[id].segments.map((s) => s.engine), ['claude', 'glm']);
assert.equal(events.filter(([ch, p]) => ch === 'conv:state' && p.id === id).at(-1)[1].engine, 'glm', 'the window learns the new engine');
engine.finish(c, 'finita');

// GLM -> Claude by hand.
engine.send({ id, biz: 'home', text: 'Back on Claude', engine: 'claude' });
assert.deepEqual([starts[2].engine, starts[2].resume], ['claude', true]);
assert.deepEqual(state.runs[id].segments.map((s) => s.engine), ['claude', 'glm', 'claude']);

// A usage limit on Claude: GLM (key present, credits unknown) takes the turn once, on its own.
state.usage = null;
engine.finish(c, 'errore', 'limite');
let end = events.filter(([ch]) => ch === 'conv:run-end').at(-1)[1];
assert.deepEqual([end.switchTo, end.auto, end.note], ['glm', true, 'Claude reached its limit. Continuing on GLM.']);
await new Promise((r) => setTimeout(r, 10));
assert.equal(starts[3].engine, 'glm', 'continued on GLM without a tap');
assert.equal(starts[3].pushed.at(-1), continueText('claude', 'Back on Claude'));
// GLM out too: the switch back waits for a tap (no ping-pong), and Claude must not be known full.
engine.finish(c, 'errore', 'limite');
end = events.filter(([ch]) => ch === 'conv:run-end').at(-1)[1];
assert.deepEqual([end.switchTo, end.auto, end.note], ['claude', false, 'GLM reached its limit.']);
await new Promise((r) => setTimeout(r, 10));
assert.equal(starts.length, 4, 'no second automatic switch');
state.usage = { five: 1, fiveAt: Date.now(), week: 0.4, weekAt: Date.now() };
assert.equal(engine.limitAlt('glm'), null, 'Claude known full: no offer');
put('claude-os-v2/state/glm_quota.json', JSON.stringify({ observed_at: Date.now() / 1000, five_hour: { used_pct: 100, resets_at: Date.now() / 1000 + 3600 } }));
assert.equal(engine.limitAlt('claude'), null, 'GLM known spent: no offer');
assert.equal(engine.limitAlt('codex'), null);
engine.continueOn({ id, biz: 'home', engine: 'claude' }); // the tap
assert.equal(starts.at(-1).engine, 'claude');
engine.finish(c, 'finita');

// Claude -> Codex: a Codex thread whose first message carries the digest of the chat so far.
engine.claudeItems = async () => [{ t: 'user', text: 'Reply only: hello', at: 1 }, { t: 'rose', text: 'hello', at: 2 }, { t: 'chip', label: 'Edited a.js', file: '/w/a.js', at: 3 }];
engine.send({ id, biz: 'home', text: 'Codex, take it', engine: 'codex' });
await new Promise((r) => setTimeout(r, 10));
assert.equal(turns[0].handoff.from, 'claude');
assert.match(turns[0].full, /^<hq-handoff from="Claude">[\s\S]*User: Reply only: hello\nClaude: hello[\s\S]*Files touched: \/w\/a\.js[\s\S]*<\/hq-handoff>\n\nCodex, take it$/);
// The thread starts (as codexTurn would record it), Codex answers, and its rollout is on disk.
const thread = '019a0000-0000-7000-8000-00000000c0de';
c.thread = thread;
state.runs[id].thread = thread;
const t0 = state.runs[id].segments.at(-1).at;
const row = (at, payload) => JSON.stringify({ timestamp: new Date(at).toISOString(), type: 'response_item', payload });
put(`.codex/sessions/2026/11/19/rollout-2026-11-19T00-00-00-${thread}.jsonl`, [
  JSON.stringify({ type: 'session_meta', payload: { id: thread, cwd: '/w' } }),
  row(t0 + 1, { type: 'message', role: 'user', content: [{ type: 'input_text', text: `${turns[0].full}` }] }),
  row(t0 + 2, { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Codex did the thing.' }] }),
].join('\n'));
engine.finish(c, 'finita');
assert.equal(threadOf(id, state.runs[id]), thread);

// Codex -> Claude: the Claude session resumes with a digest of the Codex part only.
engine.send({ id, biz: 'home', text: 'Claude again', engine: 'claude' });
const back = await said(starts.length - 1);
assert.equal(starts.at(-1).resume, true);
assert.match(back, /^<hq-handoff from="Codex">[\s\S]*User: Codex, take it\nCodex: Codex did the thing\.[\s\S]*<\/hq-handoff>\n\nClaude again$/);
assert.ok(!back.includes('Reply only: hello'), 'the Claude side already knows its own part');

// One history: Claude session + Codex thread, digests hidden, a divider at every switch.
engine.claudeItems = async () => [{ t: 'user', text: 'Reply only: hello', at: 1 }, { t: 'rose', text: 'hello', at: 2 }, { t: 'user', text: 'Claude again', at: Date.now() + 5 }];
const hist = await engine.history(id, 'home');
const shown = hist.map((i) => (i.t === 'divider' ? `|${i.engine}` : i.text));
assert.deepEqual(shown.filter((x) => x.startsWith('|')), ['|glm', '|claude', '|glm', '|claude', '|codex', '|claude'], 'every switch is marked');
assert.ok(shown.includes('Codex, take it') && shown.includes('Codex did the thing.'), 'the Codex part is in the chat');
assert.ok(shown.indexOf('|codex') < shown.indexOf('Codex, take it') && shown.indexOf('Codex did the thing.') < shown.lastIndexOf('|claude'));
assert.ok(!hist.some((i) => String(i.text ?? '').includes('<hq-handoff')), 'no digest in the chat');

// A legacy Claude run that saved its own id as `thread` is not a Codex chat.
assert.equal(threadOf('abc', { engine: 'claude', thread: 'abc' }), null);
assert.equal(threadOf('abc', { engine: 'codex', thread: 'abc' }), 'abc', 'a Codex app thread opened here');

// A Codex turn that carried a picture: Codex wraps each picture in <image ...> ... </image> blocks before his words.
// The turn stays in the history and in the digest that hands the chat back to Claude.
const { codexHistory, codexList } = await import('../src/main/codex.js');
const picThread = '019a0000-0000-7000-8000-00000000beef';
const pic = '/w/HQ/_inbox/attachments/2026-11-30/photo.jpg';
put(`.codex/sessions/2026/11/30/rollout-2026-11-30T00-00-00-${picThread}.jsonl`, [
  JSON.stringify({ type: 'session_meta', payload: { id: picThread, cwd: '/pics' } }),
  row(1000, { type: 'message', role: 'user', content: [
    { type: 'input_text', text: `<image name=[Image #1] path="/var/folders/T/hq-codex-images/1-0.jpg">` },
    { type: 'input_image', image_url: 'data:image/jpeg;base64,AAAA' },
    { type: 'input_text', text: '</image>' },
    { type: 'input_text', text: `What is cracked here?\n\nAttached files:\n- ${pic}` },
  ] }),
  row(2000, { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'The mortar joint.' }] }),
].join('\n'));
const picTurns = codexHistory(picThread);
assert.deepEqual(picTurns[0], { t: 'user', text: 'What is cracked here?', files: [{ path: pic, name: 'photo.jpg' }], at: 1000 }, 'the turn with a picture is his');
assert.equal(codexList('/pics', new Set())[0].title, `What is cracked here?\n\nAttached files:\n- ${pic}`, 'and it names the chat');
const picDigest = digestOf(picTurns, 'codex');
assert.match(picDigest, /User: What is cracked here\?/);
assert.match(picDigest, new RegExp(`Files he attached \\(on disk, open them as needed\\): ${pic}`));
assert.match(picDigest, /Open task: What is cracked here\?/);

// Pictures inline only to the engines that read them: Claude does; GLM and Free get the path in the text alone.
const picture = [{ type: 'image/png', data: 'AAAA' }];
for (const [eng, inline] of [['claude', true], ['glm', false], ['free', false]]) {
  const r = engine.send({ biz: 'home', text: `look\n\nAttached files:\n- ${pic}`, images: picture, engine: eng });
  const content = starts.at(-1).pushed.at(-1);
  assert.equal(starts.at(-1).engine, eng);
  assert.equal(Array.isArray(content) && content[0].type === 'image', inline, `${eng}: inline ${inline}`);
  if (!inline) assert.match(content, /Attached files:\n- \/w\/HQ/, `${eng} gets the path`);
  engine.finish(engine.conversations.get(r.id), 'finita');
}

// A chat's inline pictures stop at its budget: the rest go as paths only, and the count survives in the run.
{
  const big = [{ type: 'image/png', data: 'A'.repeat(PIC_BUDGET / 2 - 10) }];
  const first = engine.send({ biz: 'home', text: 'one', images: [...big, ...big], engine: 'claude' });
  const inlined = (c) => (Array.isArray(c) ? c.filter((b) => b.type === 'image').length : 0);
  assert.equal(inlined(starts.at(-1).pushed.at(-1)), 2, 'two halves fit');
  engine.finish(engine.conversations.get(first.id), 'finita');
  engine.send({ id: first.id, biz: 'home', text: 'two', images: big, engine: 'claude' });
  assert.equal(inlined(starts.at(-1).pushed.at(-1)), 0, 'the budget is spent: path only');
  assert.equal(state.runs[first.id].picN, 2);
  engine.finish(engine.conversations.get(first.id), 'finita');
  const many = Array.from({ length: PIC_COUNT + 5 }, () => picture[0]);
  engine.send({ biz: 'home', text: 'many', images: many, engine: 'claude' });
  assert.equal(inlined(starts.at(-1).pushed.at(-1)), PIC_COUNT, 'and at most PIC_COUNT pictures');
}

// A session holding a picture on the free gateway: a plain note, not a generic error (the 400 text, 2026-11-30).
assert.equal(errorReason('API Error: 400 No target in combo free-net has confirmed vision support for this image request'), 'vista');
assert.ok(REASONS.vista.includes('Free'));
assert.equal(errorReason('You have hit your limit'), 'limite');
for (const error of ['Your workspace is out of credits. Add credits to continue.', 'credits_depleted', 'usage_limit_exceeded', 'insufficient_quota']) {
  assert.equal(errorReason(error), 'limite', error);
}

engine.shutdown();
fs.rmSync(home, { recursive: true, force: true });
console.log('switch ok');
process.exit(0);
