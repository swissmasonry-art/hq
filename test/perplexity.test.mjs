import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-perplexity-'));
process.env.HOME = home;
const adapter = path.join(home, 'claude-os-v2/bin/perplexity-computer');
fs.mkdirSync(path.dirname(adapter), { recursive: true });
fs.writeFileSync(adapter, [
  '#!/bin/sh',
  'input="$(cat)"',
  'case "$input" in *private*) exit 91;; esac',
  `printf '%s' "$*|$input" > "${home}/mcp-input"`,
  `printf '%s\\n' '{"task_status":"completed","thread_id":"public-thread","text":"Public sources."}'`,
].join('\n'), { mode: 0o700 });

const { Engine, LIMIT_CHAIN } = await import('../src/main/engine.js');
const { publicResearch, localRequest, computerArgs } = await import('../src/main/perplexity.js');
const { loadState, state } = await import('../src/main/state.js');
loadState(home);

assert.equal(publicResearch('private room task', 'os'), null);
assert.equal(publicResearch('/public primary sources', 'os').purpose, 'business');
assert.equal(publicResearch('/public personal two lines\nkeep formatting', 'os').question, 'two lines\nkeep formatting');
assert.equal(publicResearch('/public --task audit --effort high Check the claim', 'home').task, 'audit');
assert.ok(publicResearch('/public --mode light --effort high task', 'home').error);
assert.deepEqual(computerArgs(publicResearch('/public question', 'home'), null), ['ask', '--purpose', 'personal']);
assert.deepEqual(localRequest('/local glm Research public sources').engine, 'glm');
assert.match(localRequest('/local codex-student Research public sources').text, /bin\/codex-student/);
assert.equal(localRequest('use my room files').engine, 'claude');
assert.equal(localRequest('/local local Review this').engine, 'local');
assert.deepEqual(computerArgs(publicResearch('/public question', 'home'), 'high'), ['ask', '--purpose', 'personal', '--effort', 'high']);
assert.deepEqual(computerArgs(publicResearch('/public --task technical Write a parser', 'home'), null), ['ask', '--purpose', 'personal', '--task', 'technical']);
assert.match(publicResearch('/public --task nope x', 'home').error, /technical.*artifact/);
for (const v of ['api', 'openai-credit', 'codex-student', 'local']) assert.equal(publicResearch(`/public --verify ${v} claim`, 'home').verify, v);
assert.ok(publicResearch('/public --verify nobody claim', 'home').error);
assert.match(localRequest('/local api Check').text, /bin\/api-credit/);
assert.equal(LIMIT_CHAIN.claude.at(-3), 'perplexity');
for (const [from, chain] of Object.entries(LIMIT_CHAIN)) if (from !== 'local') assert.equal(chain.at(-1), 'local', `${from} ends at Local`);
assert.deepEqual(LIMIT_CHAIN.local, ['free', 'claude', 'glm', 'codex', 'gemini', 'perplexity']);
const r = publicResearch('/public --model id --effort high Question', 'home');
assert.deepEqual(computerArgs(r, 'low'), ['ask', '--purpose', 'personal', '--model', 'id', '--effort', 'high']);
const prior = { id: 'public-thread', startedAt: 1000, purpose: 'personal' };
assert.ok(computerArgs(r, 'low', prior, 2000).includes('--thread'));
assert.ok(!computerArgs({ ...r, purpose: 'business' }, 'low', prior, 2000).includes('--thread'));

const endings = [];
const engine = new Engine({
  emit: (channel, data) => { if (channel === 'conv:run-end') endings.shift()(data); },
  notify: () => {}, isFocused: () => true,
});
const finished = () => new Promise(resolve => endings.push(resolve));
const first = finished();
const { id } = engine.send({ biz: 'home', engine: 'perplexity', text: '/public public sources' });
assert.equal((await first).status, 'finita');
assert.equal(state.runs[id].perplexityThread.id, 'public-thread');
assert.deepEqual((await engine.history(id, 'home')).map(it => it.text), ['/public public sources', 'Public sources.']);

// --verify with an account route (codex-student, api, openai-credit) goes to Claude with that route's instruction.
const verifies = [];
engine.send = (a) => (a.title === 'Verify Perplexity sources' ? (verifies.push(a), { ok: true }) : Engine.prototype.send.call(engine, a));
const verified = finished();
engine.send({ biz: 'home', engine: 'perplexity', text: '/public --verify codex-student public claim' });
assert.equal((await verified).status, 'finita');
assert.equal(verifies[0].engine, 'claude');
assert.match(verifies[0].text, /bin\/codex-student[\s\S]*Public sources\./);
delete engine.send;

const second = finished();
engine.send({ id, biz: 'home', text: '/public private file', images: [{ type: 'image/png', data: 'test' }] });
assert.equal((await second).status, 'finita');
assert.equal((await engine.history(id, 'home')).at(-1).text, 'Send the public question without attachments.');

const handoffs = [];
engine.codexTurn = async (c, message, images, handoff) => {
  handoffs.push(await engine.handoffText(c, handoff));
  engine.finish(c, 'finita');
};
const third = finished();
engine.send({ id, biz: 'home', text: '/local codex Follow up' });
await third;
assert.match(handoffs[0], /Perplexity: Public sources/);
assert.equal(state.runs[id].engine, 'codex');
engine.canTake = (name, request) => name === 'perplexity' && Boolean(request?.question);
assert.equal(engine.limitAlt('claude', new Set()), null);
assert.equal(engine.limitAlt('claude', new Set(), publicResearch('/public verify sources', 'home')), 'perplexity');
engine.startQuery = (c) => {
  c.input = { push() {}, end() {} };
};
const failed = finished();
const outgoing = engine.send({ biz: 'home', engine: 'claude', text: '/public verify sources' });
const continuation = engine.conversations.get(outgoing.id);
engine.finish(continuation, 'errore', 'limite');
assert.equal((await failed).switchTo, 'perplexity');
const fallbackAnswer = finished();
assert.equal((await fallbackAnswer).status, 'finita');
assert.equal(state.runs[outgoing.id].engine, 'perplexity');

// Drive the real Free fallback subprocess without sending a request to a provider.
const helper = path.join(home, 'claude-os-v2/bin/model-help');
const received = path.join(home, 'free-args.json');
fs.writeFileSync(helper, `#!${process.execPath}
require('node:fs').writeFileSync(${JSON.stringify(received)}, JSON.stringify(process.argv.slice(2)));
console.log('Free public answer.');
`, { mode: 0o700 });
fs.mkdirSync(path.join(home, 'claude-os-v2/state'), { recursive: true });
fs.mkdirSync(path.join(home, '.claude/secrets'), { recursive: true });
fs.writeFileSync(path.join(home, 'claude-os-v2/state/models.json'), '{}');
fs.writeFileSync(path.join(home, '.claude/secrets/omniroute.env'), 'OMNIROUTE_API_KEY=test-only');
engine.canTake = (name, request, conv) => name === 'free' && Engine.prototype.canTake.call(engine, name, request, conv);
const freeFailed = finished();
const publicId = engine.send({ biz: 'home', engine: 'claude', text: '/public source links only' }).id;
engine.finish(engine.conversations.get(publicId), 'errore', 'limite');
assert.equal((await freeFailed).switchTo, 'free');
assert.equal((await finished()).status, 'finita');
assert.deepEqual(JSON.parse(fs.readFileSync(received, 'utf8')), ['free', '--public', '--effort', 'routine', '--', 'source links only']);
assert.equal((await engine.history(publicId, 'home')).at(-1).text, 'Free public answer.');

const privateFailed = finished();
const privateId = engine.send({ biz: 'home', engine: 'claude', text: 'Review this private invoice' }).id;
engine.finish(engine.conversations.get(privateId), 'errore', 'limite');
assert.equal((await privateFailed).switchTo, null);

// A chat started on Local hands a private turn down its chain past the public-only engines.
engine.canTake = (name, request, conv) => ['free', 'perplexity'].includes(name) ? Engine.prototype.canTake.call(engine, name, request, conv) : true;
assert.equal(engine.limitAlt('local', new Set(['local']), null, {}), 'claude');
assert.equal(engine.limitAlt('local', new Set(['local']), publicResearch('/public a fact', 'home'), {}), 'claude', 'Free only for the first standalone question');

// The Mac app answers a plain public question first (no credits); a failed app run falls through to the adapter.
const { appMode, appQuestion, hostApp } = await import('../src/main/perplexity.js');
assert.equal(appMode(publicResearch('/public question', 'home')), 'search');
assert.equal(appMode(publicResearch('/public --task synthesis Compare', 'home')), 'research');
assert.equal(appMode(publicResearch('/public --mode research Compare', 'home')), 'research');
for (const q of ['--mode light q', '--model id --effort high q', '--effort high q', '--task technical q', '--task artifact q']) {
  assert.equal(appMode(publicResearch(`/public ${q}`, 'home')), null, q);
}
assert.ok(publicResearch('/public --mode research --effort high q', 'home').error);
assert.ok(publicResearch('/public --mode research --task artifact q', 'home').error, 'a file task cannot go to the app');
assert.equal(appMode(publicResearch('/public generate a CSV of the ten largest US ports', 'home')), null, 'file work goes to Computer');
assert.equal(appMode(publicResearch('/public write a Python script that parses this log', 'home')), null, 'code goes to Computer');
assert.equal(appMode(publicResearch('/public --mode search generate a CSV of ports', 'home')), 'search', 'an explicit mode wins');
assert.deepEqual(computerArgs(publicResearch('/public --mode research q', 'home'), null), ['ask', '--purpose', 'personal']);
const last = { question: 'Old q', answer: 'Old answer', at: 1000, via: 'app' };
assert.equal(appQuestion(undefined, 'first', 2000), 'first');
assert.match(appQuestion(last, 'New q', 2000), /Old q[\s\S]*Old answer[\s\S]*Follow-up:\nNew q$/);
assert.equal(appQuestion(last, 'New q', 1000 + 24 * 3600 * 1000), 'New q', 'a day-old turn is not carried');
assert.equal(appQuestion(last, 'x'.repeat(11990), 2000), 'x'.repeat(11990), 'over the app limit the context is dropped');

const appBin = path.join(home, 'claude-os-v2/bin/perplexity-app');
const appArgs = path.join(home, 'app-args.json');
fs.writeFileSync(appBin, `#!${process.execPath}
const fs = require('node:fs');
const input = fs.readFileSync(0, 'utf8');
fs.writeFileSync(${JSON.stringify(appArgs)}, JSON.stringify({ argv: process.argv.slice(2), input }));
if (input.includes('app down')) process.exit(4);
console.log('App answer with sources.');
`, { mode: 0o700 });
engine.canTake = Engine.prototype.canTake;
const viaApp = finished();
const appId = engine.send({ biz: 'home', engine: 'perplexity', text: '/public --mode research a public question' }).id;
assert.equal((await viaApp).status, 'finita');
assert.deepEqual(JSON.parse(fs.readFileSync(appArgs, 'utf8')), { argv: ['ask', '--mode', 'research'], input: 'a public question' });
assert.deepEqual((await engine.history(appId, 'home')).map(it => it.text).filter(Boolean), ['/public --mode research a public question', 'App answer with sources.']);
assert.equal(state.runs[appId].perplexityItems.find(it => it.t === 'chip').label, 'Mac app · Deep research');
assert.equal(state.runs[appId].perplexityThread, undefined, 'the adapter never ran');
const followUp = finished();
engine.send({ id: appId, biz: 'home', text: '/public and the follow-up' });
assert.equal((await followUp).status, 'finita');
assert.match(JSON.parse(fs.readFileSync(appArgs, 'utf8')).input, /a public question[\s\S]*App answer with sources\.[\s\S]*Follow-up:\nand the follow-up$/);
assert.deepEqual(JSON.parse(fs.readFileSync(appArgs, 'utf8')).argv, ['ask', '--mode', 'search']);
const appDown = finished();
const downId = engine.send({ biz: 'home', engine: 'perplexity', text: '/public app down' }).id;
assert.equal((await appDown).status, 'finita');
assert.equal((await engine.history(downId, 'home')).at(-1).text, 'Public sources.', 'the adapter answered after the app failed');
assert.equal(state.runs[downId].perplexityThread.id, 'public-thread');
assert.equal(state.runs[downId].perplexityLast.via, 'computer');
// after an app answer, an app failure hands Computer that turn as text and no older thread
state.runs[appId].perplexityThread = { id: 'older-thread', purpose: 'personal', startedAt: Date.now() };
const handedOver = finished();
engine.send({ id: appId, biz: 'home', text: '/public app down, which was cheapest' });
assert.equal((await handedOver).status, 'finita');
const [mcpArgs, mcpInput] = fs.readFileSync(path.join(home, 'mcp-input'), 'utf8').split('|');
assert.ok(!mcpArgs.includes('--thread'), mcpArgs);
assert.match(mcpInput, /and the follow-up[\s\S]*App answer with sources\.[\s\S]*Follow-up:\napp down, which was cheapest$/);
// an explicit free mode reports the app failure instead of spending credits
fs.rmSync(path.join(home, 'mcp-input'));
const freeOnly = finished();
const freeId = engine.send({ biz: 'home', engine: 'perplexity', text: '/public --mode research app down' }).id;
assert.equal((await freeOnly).status, 'finita');
assert.match((await engine.history(freeId, 'home')).at(-1).text, /Mac app did not answer[\s\S]*--mode research/);
assert.ok(!fs.existsSync(path.join(home, 'mcp-input')), 'Computer was not asked');

// HQ keeps the host running for launchd jobs: restarted when it exits, stopped with HQ.
const hostBin = path.join(home, 'host-bin');
const starts = path.join(home, 'host-starts');
fs.writeFileSync(hostBin, `#!/bin/sh\necho "$1" >> ${JSON.stringify(starts)}\nexit 0\n`, { mode: 0o700 });
const lines = () => (fs.existsSync(starts) ? fs.readFileSync(starts, 'utf8').trim().split('\n') : []);
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const stopHost = hostApp(hostBin, 50);
for (const until = Date.now() + 15000; lines().length < 2 && Date.now() < until;) await sleep(50);
stopHost();
assert.ok(lines().length >= 2 && lines().every(line => line === 'serve'), `restarted with serve: ${lines()}`);
await sleep(1000); // a start already under way may still land
const settled = lines().length;
await sleep(500);
assert.equal(lines().length, settled, 'no start after stop');
// a launcher that is missing at launch is looked for again (a failed spawn has no exit event)
const lateBin = path.join(home, 'late-bin');
const stopLate = hostApp(lateBin, 50);
await sleep(200);
fs.writeFileSync(lateBin, `#!/bin/sh\necho late >> ${JSON.stringify(starts)}\n`, { mode: 0o700 });
for (const until = Date.now() + 15000; !lines().includes('late') && Date.now() < until;) await sleep(50);
stopLate();
assert.ok(lines().includes('late'), 'the host started once its launcher appeared');

engine.shutdown();
console.log('perplexity chat, public boundary, local tool handoff, mac app route ok');
