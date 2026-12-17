// The child process env: the login shell's variables (same access as a terminal,  2026-11-23) minus every
// engine credential, then the whitelist below on top.
// Five engines share it: Claude on the plan login, Claude on the free net (loopback OmniRoute), Claude Code on GLM (Z.ai), Codex, Gemini (agy).
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = os.homedir();
export const OS_ROOT = path.join(home, 'claude-os-v2');
export const osRoot = () => process.env.HQ_OS_ROOT || path.join(os.homedir(), 'claude-os-v2');
export const CLAUDE_BIN = `${home}/.local/bin/claude`;
export const CODEX_BIN = `${home}/.local/bin/codex`; // the shim: the npm Codex CLI (kept current daily by model_watch) when present, else ChatGPT.app's
const BLOCKED = /^(ANTHROPIC_|CLAUDE|CLAUDECODE|OPENAI_|ZAI_)/;

// Hooks and skills call node, python3 and the OS bin/ tools: give them the same PATH a terminal has.
function nodeBin() {
  const root = path.join(home, '.nvm/versions/node');
  try {
    const want = fs.readFileSync(path.join(home, '.nvm/alias/default'), 'utf8').trim().replace(/^v?/, 'v');
    const all = fs.readdirSync(root).sort();
    const hit = all.filter((v) => v.startsWith(want)).pop() ?? all.pop();
    return hit ? [path.join(root, hit, 'bin')] : [];
  } catch {
    return [];
  }
}
const CHILD_PATH = [`${home}/.local/bin`, `${OS_ROOT}/bin`, ...nodeBin(), `${home}/.bun/bin`, '/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':');

// What a terminal has: the variables his zsh profile exports (tokens, Homebrew, nvm, MCP_TIMEOUT...) and its PATH,
// read once from a login shell. Engine credentials (BLOCKED) never come through: each engine sets its own.
let shellVars = null;
export function loginShellEnv(run = () => execFileSync('/bin/zsh', ['-ilc', 'env -0'], { env: { HOME: home, USER: os.userInfo().username, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' }, timeout: 10000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) {
  if (shellVars) return shellVars;
  try {
    shellVars = Object.fromEntries(run().split('\0').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])
      .filter(([k]) => k && !BLOCKED.test(k) && !/^(PWD|OLDPWD|SHLVL|_|TERM_SESSION_ID)$/.test(k)));
  } catch {
    shellVars = {}; // no shell answer: the whitelist alone, as before
  }
  return shellVars;
}

export function childEnv(source = process.env) {
  const shell = loginShellEnv();
  const extra = (shell.PATH ?? '').split(':').filter((d) => d && !CHILD_PATH.split(':').includes(d));
  const env = { ...shell, HOME: home, PATH: [CHILD_PATH, ...new Set(extra)].join(':'), SHELL: '/bin/zsh' };
  for (const key of ['USER', 'LOGNAME', 'TMPDIR', 'LANG']) {
    if (source[key]) env[key] = source[key];
  }
  // Claude Code finds its plan login in the keychain under USER: without it the login reads as expired.
  env.USER ??= os.userInfo().username;
  env.LOGNAME ??= env.USER;
  env.LANG ??= 'en_US.UTF-8';
  return env;
}

// The free net can take a turn: on, with its gateway key (no router call, so the limit chain stays instant).
export function freeReady() {
  try {
    if (JSON.parse(fs.readFileSync(path.join(OS_ROOT, 'state/models.json'), 'utf8')).omniroute?.enabled === false) return false;
    return /^\s*(?:export\s+)?OMNIROUTE_API_KEY=["']?[^"'\s]+/m.test(fs.readFileSync(path.join(home, '.claude/secrets/omniroute.env'), 'utf8'));
  } catch { return false; }
}

export const FREE_SMART_NOTE = 'You are HQ\'s Free engine: an OpenAI model on OpenAI\'s free daily tokens (the free models take over when those run out). ' +
  'Everything in this chat is shared with OpenAI and the free providers, which may train on it. Never handle customer, caller, bank, card or SSN data here: ' +
  'if a message holds any, say so in one line and tell the user to switch that chat to Claude.';

// Same contract as bin/claude-free: loopback gateway only, the plan login and any API key never used.
export function freeNet(privateMode = false) {
  const models = JSON.parse(fs.readFileSync(path.join(OS_ROOT, 'state/models.json'), 'utf8'));
  const omni = models.omniroute ?? {};
  if (omni.enabled === false) throw new Error('free net disabled (state/models.json omniroute.enabled)');
  const baseUrl = omni.base_url || 'http://127.0.0.1:20128';
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(baseUrl)) throw new Error(`refusing non-loopback gateway ${baseUrl}`);
  const keyFile = fs.readFileSync(path.join(home, '.claude/secrets/omniroute.env'), 'utf8');
  const key = /^\s*(?:export\s+)?OMNIROUTE_API_KEY=["']?([^"'\s]+)/m.exec(keyFile)?.[1];
  if (!key) throw new Error('no OMNIROUTE_API_KEY in ~/.claude/secrets/omniroute.env');
  if (privateMode) {
    const model = 'private-local';
    return {
      model,
      identity: 'This chat uses the private local models on your own computers.',
      env: {
        ...childEnv(),
        ANTHROPIC_BASE_URL: baseUrl.replace(/\/$/, ''),
        ANTHROPIC_AUTH_TOKEN: key,
        ANTHROPIC_DEFAULT_FABLE_MODEL: model,
        ANTHROPIC_DEFAULT_OPUS_MODEL: model,
        ANTHROPIC_DEFAULT_SONNET_MODEL: model,
        ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
        CLAUDE_CODE_SUBAGENT_MODEL: model,
        CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT: '1',
        API_TIMEOUT_MS: '600000',
      },
    };
  }
  let model = 'free-net';
  try {
    model = execFileSync('python3', [path.join(OS_ROOT, 'core/model_router.py'), '--omniroute-fallback'], { env: childEnv(), timeout: 8000 }).toString().trim() || model;
  } catch { /* the router is down: the gateway's default combo still answers */ }
  // OpenAI's free daily tokens first (combo free-smart*, which ends in the free models); free-net once today's are spent.
  const smartKey = /^\s*(?:export\s+)?OMNIROUTE_SMART_API_KEY=["']?([^"'\s]+)/m.exec(keyFile)?.[1];
  let smart = null;
  try {
    const pick = execFileSync('python3', [path.join(OS_ROOT, 'core/openai_shared.py'), '--combo'], { env: childEnv(), timeout: 8000 }).toString().trim();
    if (smartKey && pick.startsWith('free-smart')) smart = pick;
  } catch { /* gateway usage unreadable: stay on the free models */ }
  return {
    model: smart || model,
    ...(smart ? { identity: FREE_SMART_NOTE } : {}),
    env: {
      ...childEnv(),
      ANTHROPIC_BASE_URL: baseUrl.replace(/\/$/, ''),
      ANTHROPIC_AUTH_TOKEN: smart ? smartKey : key,
      CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT: '1',
      API_TIMEOUT_MS: '600000',
    },
  };
}

// GLM (Z.ai GLM Coding Plan): same contract as bin/claude-glm (core/glm.py claude_env). Claude Code pointed at Z.ai's
// Anthropic endpoint with every model slot on GLM. childEnv is a whitelist, so the plan login and any Anthropic key
// never get in; the Z.ai key is read here, in the main process, and only ever goes into this child's env.
export const GLM_DEFAULTS = { enabled: true, base_url: 'https://api.z.ai/api/anthropic', model: 'glm-5.4', fast_model: 'glm-5.3-flash' };
export function glmConfig(file = path.join(OS_ROOT, 'state/models.json')) {
  try { return { ...GLM_DEFAULTS, ...JSON.parse(fs.readFileSync(file, 'utf8')).glm }; } catch { return { ...GLM_DEFAULTS }; }
}
export const glmKeyOf = (text) => /^\s*(?:export\s+)?ZAI_API_KEY=["']?([^"'\s]+)/m.exec(text)?.[1] ?? null;

// What a terminal GLM session also gets (bin/claude-glm via core/glm.py): the identity note, so GLM knows it is GLM and
// not Claude (2026-11-23), and Z.ai's MCP servers. Their configs keep ${ZAI_API_KEY}; the CLI fills it from the env.
const readOr = (file, fallback) => { try { return fs.readFileSync(file, 'utf8'); } catch { return fallback; } };
export const glmIdentity = () => readOr(path.join(OS_ROOT, 'docs/glm/identity.md'), '').trim();
export const glmMcpServers = () => { try { return JSON.parse(readOr(path.join(OS_ROOT, 'state/glm_mcp.json'), '{}')).mcpServers ?? {}; } catch { return {}; } };

export function glmNet() {
  const cfg = glmConfig();
  if (cfg.enabled === false) throw new Error('GLM disabled (state/models.json glm.enabled)');
  if (!/^https:\/\//.test(cfg.base_url)) throw new Error('refusing a GLM endpoint that is not https');
  const key = glmKeyOf(fs.readFileSync(path.join(home, '.claude/secrets/zai.env'), 'utf8'));
  if (!key) throw new Error('ZAI_API_KEY not found in ~/.claude/secrets/zai.env');
  return {
    model: cfg.model,
    identity: glmIdentity(),
    mcpServers: glmMcpServers(),
    env: {
      ...childEnv(),
      OS_ENGINE: 'glm', // the status line, the refusal hook and the plan gate read it
      ANTHROPIC_BASE_URL: cfg.base_url.replace(/\/$/, ''),
      ANTHROPIC_AUTH_TOKEN: key,
      ZAI_API_KEY: key, // ${ZAI_API_KEY} in state/glm_mcp.json
      API_TIMEOUT_MS: '3000000',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT: '1',
      ANTHROPIC_DEFAULT_FABLE_MODEL: cfg.model,
      ANTHROPIC_DEFAULT_OPUS_MODEL: cfg.model,
      ANTHROPIC_DEFAULT_SONNET_MODEL: cfg.model,
      ANTHROPIC_DEFAULT_HAIKU_MODEL: cfg.fast_model,
      ANTHROPIC_SMALL_FAST_MODEL: cfg.fast_model,
      CLAUDE_CODE_SUBAGENT_MODEL: cfg.model,
    },
  };
}

// Gemini (Google AI Pro): Google's models through the Antigravity CLI using the account signed in to the CLI, same contract as
// bin/gem-do. The free Gemini API key must never stand in for the plan, so those variables are dropped from its env.
export const AGY_BIN = `${home}/.local/bin/agy`;
export const GEMINI_COOLDOWN = path.join(OS_ROOT, 'state/gemini_cooldown.json'); // core/gemini.py: bin/ask skips Gemini until `until`
export function geminiConfig(file = path.join(OS_ROOT, 'state/models.json')) {
  try { return { enabled: true, ...JSON.parse(fs.readFileSync(file, 'utf8')).gemini }; } catch { return { enabled: true }; }
}
export const geminiRestUntil = (file = GEMINI_COOLDOWN) => { try { return Number(JSON.parse(fs.readFileSync(file, 'utf8')).until) * 1000 || 0; } catch { return 0; } };
// rest: false when the turn is going to Gemini anyway (his pick, or the chain already checked): a rest only steers the chain.
export function geminiNet({ bin = AGY_BIN, now = Date.now(), rest = true } = {}) {
  const cfg = geminiConfig();
  if (cfg.enabled === false) throw new Error('Gemini disabled (state/models.json gemini.enabled)');
  if (!fs.existsSync(bin)) throw new Error('Antigravity CLI (agy) not found: spawn ENOENT');
  if (rest && geminiRestUntil() > now) throw new Error('Gemini resting after a quota or sign-in stop (state/gemini_cooldown.json)');
  const env = childEnv();
  for (const k of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENAI_USE_VERTEXAI']) delete env[k];
  return { bin, model: cfg.model || null, env: { ...env, OS_ENGINE: 'gemini' } };
}
// HQ and the headless wrapper report to the same OS tracker, which reconciles concurrent results and vendor resets.
export function recordGeminiOutcome(startedAt, reason = null, diagnostic = '') {
  const args = [path.join(OS_ROOT, 'core/gemini.py'), reason ? 'failure' : 'success', String(startedAt / 1000)];
  if (reason) args.push(reason);
  return new Promise((resolve) => {
    const child = execFile('python3', args, { env: childEnv(), timeout: 5000 }, (err) => resolve(!err));
    child.stdin.on('error', () => {}); // An unavailable tracker may exit before receiving the diagnostic.
    child.stdin.end(diagnostic.slice(-2000));
  });
}

// Local fleet hosts (MSI, Dell Tailscale address range, or Mac loopback 127.0.0.1/localhost). Never route Local to external hosts.
const TRUSTED_LOCAL_HOST = /^(?:127\.0\.0\.1|localhost|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3})$/;
export function localNet(host, port = 11434, model = '', baseEnv = null) {
  const cleanHost = String(host || '').trim();
  if (!TRUSTED_LOCAL_HOST.test(cleanHost)) throw new Error(`refusing non-fleet Local endpoint host ${cleanHost}`);
  const env = baseEnv ? { ...baseEnv } : childEnv();
  return {
    ...env,
    ANTHROPIC_BASE_URL: `http://${cleanHost}:${Number(port || 11434)}`,
    ANTHROPIC_AUTH_TOKEN: 'ollama',
    ANTHROPIC_API_KEY: '',
    OS_ENGINE: 'local',
    OS_LOCAL_MODEL: String(model || ''),
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  };
}

// Belt and braces: remove them from this process too, so no library can inherit them.
export function scrubProcessEnv() {
  for (const key of Object.keys(process.env)) {
    if (BLOCKED.test(key)) delete process.env[key];
  }
}
