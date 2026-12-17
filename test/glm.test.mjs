// GLM engine, no model call: the engine list, the child env (the Z.ai key only there, every Anthropic credential out),
// a GLM chat surviving a restart, the quota reader (unknown is never 0%), and no key path in window or phone code.
// Runs on a throwaway HOME, so the real key and state are never read. node test/glm.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-glm-'));
process.env.HOME = home; // before any import: env.js and state.js read the home folder once
const FAKE_KEY = 'zai-test-key-not-real';
const put = (rel, text) => { const p = path.join(home, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
const models = put('claude-os-v2/state/models.json', JSON.stringify({ glm: { enabled: true, model: 'glm-5.3', fast_model: 'glm-5.3-flash' } }));
put('.claude/secrets/zai.env', `ZAI_API_KEY="${FAKE_KEY}"\n`);
// What a launching shell might carry: none of it may reach a GLM child.
Object.assign(process.env, { ANTHROPIC_API_KEY: 'sk-ant-must-not-pass', CLAUDE_CODE_OAUTH_TOKEN: 'oauth-must-not-pass', ANTHROPIC_BASE_URL: 'https://wrong.example' });

const { childEnv, glmNet } = await import('../src/main/env.js');
const { ENGINES, Engine, nextEngine, savedEngine } = await import('../src/main/engine.js');
const { glmUsage, loadState, saveState, state } = await import('../src/main/state.js');

// 0. The login shell's variables reach every child, engine credentials never.
{
  const { loginShellEnv } = await import('../src/main/env.js');
  const vars = loginShellEnv(() => ['GITHUB_PERSONAL_ACCESS_TOKEN=gh', 'ANTHROPIC_API_KEY=no', 'OPENAI_API_KEY=no', 'ZAI_API_KEY=no', 'CLAUDECODE=1', 'PATH=/x/bin:/usr/bin', 'PWD=/tmp', ''].join('\0'));
  assert.deepEqual(Object.keys(vars).sort(), ['GITHUB_PERSONAL_ACCESS_TOKEN', 'PATH']);
  const env = childEnv();
  assert.equal(env.GITHUB_PERSONAL_ACCESS_TOKEN, 'gh', 'what his profile exports reaches the child, as in a terminal');
  assert.ok(env.PATH.endsWith(':/x/bin') && env.PATH.startsWith(`${home}/.local/bin:`), 'the shell PATH is added after the fixed one');
}

// 1. The validated engine list (main.js and phone.js import this one).
assert.deepEqual(ENGINES, ['claude', 'free', 'codex', 'glm', 'gemini', 'perplexity', 'local']);

// 2. The env for a GLM SDK query.
const { model, env } = glmNet();
assert.equal(model, 'glm-5.3');
assert.equal(env.ANTHROPIC_BASE_URL, 'https://api.z.ai/api/anthropic');
assert.equal(env.ANTHROPIC_AUTH_TOKEN, FAKE_KEY, 'the key is in the GLM child env');
assert.equal(env.ANTHROPIC_API_KEY, undefined, 'no Anthropic API key');
assert.equal(env.CLAUDE_CODE_OAUTH_TOKEN, undefined, 'no plan login token');
for (const k of ['FABLE', 'OPUS', 'SONNET']) assert.equal(env[`ANTHROPIC_DEFAULT_${k}_MODEL`], 'glm-5.3');
assert.equal(env.ANTHROPIC_DEFAULT_HAIKU_MODEL, 'glm-5.3-flash');
assert.equal(env.ANTHROPIC_SMALL_FAST_MODEL, 'glm-5.3-flash');
assert.equal(env.CLAUDE_CODE_SUBAGENT_MODEL, 'glm-5.3');
assert.equal(env.API_TIMEOUT_MS, '3000000');
assert.equal(env.OS_ENGINE, 'glm');
const leaks = Object.entries(env).filter(([k, v]) => v === FAKE_KEY && !['ANTHROPIC_AUTH_TOKEN', 'ZAI_API_KEY'].includes(k));
assert.deepEqual(leaks, [], 'the key sits only in the auth token and the MCP servers\' ZAI_API_KEY');
assert.ok(!JSON.stringify(childEnv()).includes(FAKE_KEY), 'the plain child env (Claude chats, terminal tabs) never carries it');
assert.ok(!Object.keys(childEnv()).some((k) => /^(ANTHROPIC_|CLAUDE_CODE_OAUTH)/.test(k)), 'no Anthropic credential in the plain child env either');

// The identity note and Z.ai's MCP servers, as a terminal GLM session gets them; the config keeps the placeholder.
put('claude-os-v2/docs/glm/identity.md', '# Engine: GLM\n\nYou are GLM, not Claude.\n');
put('claude-os-v2/state/glm_mcp.json', JSON.stringify({ mcpServers: { 'zai-web-search': { type: 'http', url: 'https://api.z.ai/x', headers: { Authorization: 'Bearer ${ZAI_API_KEY}' } } } }));
{
  const net = glmNet();
  assert.match(net.identity, /You are GLM, not Claude/);
  assert.deepEqual(Object.keys(net.mcpServers), ['zai-web-search']);
  assert.ok(!JSON.stringify(net.mcpServers).includes(FAKE_KEY), 'the key never sits in the MCP config (it would show in ps)');
}

// Kill switch and a missing key give a plain error, never a half-built env.
fs.writeFileSync(models, JSON.stringify({ glm: { enabled: false } }));
assert.throws(() => glmNet(), /disabled/);
fs.writeFileSync(models, JSON.stringify({ glm: { base_url: 'http://api.z.ai/api/anthropic' } }));
assert.throws(() => glmNet(), /https/, 'the key never goes over plain http');
fs.writeFileSync(models, JSON.stringify({ glm: { enabled: true } }));
put('.claude/secrets/zai.env', 'OTHER=1\n');
assert.throws(() => glmNet(), /ZAI_API_KEY not found/);

// 3. Any chat moves to any engine (Claude, Free, GLM resume one session; Codex gets a handoff: test/switch.test.mjs).
assert.equal(nextEngine('claude', 'glm'), 'glm', 'a Claude chat moves to GLM');
assert.equal(nextEngine('glm', 'claude'), 'claude', 'and back');
assert.equal(nextEngine('glm', 'free'), 'free');
assert.equal(nextEngine('codex', 'glm'), 'glm');
assert.equal(nextEngine('glm', null), 'glm', 'no engine asked: it keeps its own');
assert.equal(nextEngine('claude', 'bogus'), 'claude', 'an unknown engine is refused');

// 4. A GLM chat survives a restart: saved in state.json, read back by a fresh Engine and by the list.
const userData = fs.mkdtempSync(path.join(home, 'userdata-'));
loadState(userData);
const id = 'HQ-TEST-MARKER-glm-restore';
state.runs[id] = { biz: 'home', title: 'HQ-TEST-MARKER glm', engine: 'glm', status: 'finita', startedAt: 1, seen: true };
saveState();
loadState(userData); // the restart
const fresh = new Engine({ emit: () => {}, notify: () => {}, isFocused: () => true, speak: () => {} });
assert.equal(fresh.conv(id, 'home', true, 'x').engine, 'glm', 'a reopened GLM chat runs on GLM again');
assert.equal(savedEngine(state.runs[id]), 'glm', 'the list shows it as GLM');
assert.equal(savedEngine({ engine: 'free' }), 'free');
assert.equal(savedEngine(undefined), 'claude');
assert.equal(savedEngine({ engine: 'codex' }), 'codex', 'a chat shows the engine it is on now');
assert.equal(fresh.waiting().length, 0);

// The Claude plan reading is never filed from a GLM chat.
const before = JSON.stringify(state.usage);
fresh.onMessage(fresh.conv(id, 'home', true), { type: 'rate_limit_event', rate_limit_info: { unifiedWindows: { five_hour: { utilization: 0.5 }, seven_day: { utilization: 0.5 } } } });
assert.equal(JSON.stringify(state.usage), before, 'a GLM chat does not move the Claude gauges');

// 5. The quota reader: GLM's own windows; missing, broken, old or past its reset = unknown (null), never 0.
const quota = path.join(home, 'glm_quota.json');
const now = Date.parse('2026-11-19T20:00:00Z');
const s = (ms) => ms / 1000;
const write = (doc) => fs.writeFileSync(quota, JSON.stringify(doc));
const win = (pct, resetIn) => ({ limit: 100, used: pct, remaining: 100 - pct, used_pct: pct, resets_at: s(now + resetIn) });
write({ observed_at: s(now - 60000), level: 'pro', five_hour: win(4.2, 3600e3), week: win(0.8, 86400e3) });
assert.deepEqual(glmUsage(quota, now), { five: { pct: 0.042, resetsAt: now + 3600e3 }, week: { pct: 0.008, resetsAt: now + 86400e3 }, at: now - 60000 });
assert.equal(glmUsage(path.join(home, 'missing.json'), now), null, 'missing: unknown');
fs.writeFileSync(quota, '{torn');
assert.equal(glmUsage(quota, now), null, 'unreadable: unknown');
write({ observed_at: s(now - 7 * 3600e3), five_hour: win(4, 3600e3), week: win(1, 86400e3) });
assert.equal(glmUsage(quota, now), null, 'older than 6 hours: unknown');
write({ observed_at: s(now - 60000), five_hour: win(80, -1000), week: win(30, 86400e3) });
assert.deepEqual(glmUsage(quota, now).five, null, 'a window past its reset is unknown, not its old number');
assert.equal(glmUsage(quota, now).week.pct, 0.3);
write({ observed_at: s(now - 60000), five_hour: win(80, -1000), week: win(30, -1000) });
assert.equal(glmUsage(quota, now), null, 'both windows past reset: unknown');
write({ observed_at: s(now - 60000), error: 'no key' });
assert.equal(glmUsage(quota, now), null, 'no windows: unknown, never 0%');

// 6. The key never reaches code that runs outside the main process.
const outside = ['src/renderer', 'phone/public', 'phone/worker.js', 'src/main/preload.cjs'];
const files = outside.flatMap((p) => { const full = path.join(repo, p); return fs.statSync(full).isDirectory() ? fs.readdirSync(full, { recursive: true }).map((f) => path.join(full, f)) : [full]; })
  .filter((f) => /\.(m?js|cjs|html|css)$/.test(f) && !f.includes('vendor'));
for (const f of files) assert.ok(!/zai\.env|ZAI_API_KEY|glmNet/.test(fs.readFileSync(f, 'utf8')), `${path.relative(repo, f)} touches the GLM key`);

fs.rmSync(home, { recursive: true, force: true });
console.log('glm ok');
