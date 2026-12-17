// Doctor: what HQ needs to work, each check green, yellow or red with a one-line fix.
// Safe fixes are one click (rebuild push-to-talk, restart the voice, reconnect the phone, make state.json private).
// Runs inside HQ (Automations, the menu, the phone, every 6 hours) and from the terminal: npm run doctor.
// Everything it touches comes in through `deps`, so test/doctor.test.mjs drives every branch with fakes.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGY_BIN, CLAUDE_BIN, CODEX_BIN, GEMINI_COOLDOWN, OS_ROOT, childEnv, geminiConfig, geminiRestUntil, glmConfig, glmKeyOf } from './env.js';
import { GLM_QUOTA, glmUsage } from './state.js';
import { perplexityLine } from '../renderer/usage-lines.js';

const home = os.homedir();
const here = path.dirname(fileURLToPath(import.meta.url));
export const PTT_FLAGS = ['--until-stop', '--chunk-grace', '--tail-fallback']; // what HQ passes beyond the terminal mod
const TAKES = 10;
const DAY_MS = 86400000;
const FREE_GB = 10;
const WEEK_STOP = 0.9;
const ERROR_EVENT = /(error|failed|unreadable|bad-pins)$/;
// The voice process ends with code 0 whenever HQ quits; any other code is a crash. A terminal tab's shell exit is his.
const isError = (event, data) => ERROR_EVENT.test(event) || data?.ok === false || (event === 'tts.exit' && data?.code !== 0);
export const TTS_LOADING = -1; // speakTest's answer while the voice process is still loading its model
const AUTHORIZED = '3'; // SFSpeechRecognizer and AVCaptureDevice: 0 not asked, 1 denied, 2 restricted, 3 allowed
export const LEVELS = ['green', 'yellow', 'red', 'skip'];
export const ACTIONS = ['rebuild-ptt', 'restart-tts', 'reconnect-phone', 'fix-state-perms'];

export function defaultPaths() {
  return {
    pttBin: path.join(home, '.claude/ptt/bin/ptt'),
    pttSrc: path.join(OS_ROOT, 'mods/push-to-talk/native/ptt.swift'),
    runningSrc: path.resolve(here, '..'),                       // the build this process runs
    installedSrc: '/Applications/HQ.app/Contents/Resources/app/src',
    sourceSrc: path.join(home, 'hq-app/src'),
    statePath: path.join(home, 'Library/Application Support/HQ/state.json'),
    logPath: path.join(home, 'Library/Logs/HQ/hq.log'),
    claudeBin: CLAUDE_BIN,
    codexBin: CODEX_BIN,
    credentials: path.join(home, '.claude/.credentials.json'),
    models: path.join(OS_ROOT, 'state/models.json'),
    glmKey: path.join(home, '.claude/secrets/zai.env'),
    glmQuota: GLM_QUOTA,
    agyBin: AGY_BIN,
    geminiRest: GEMINI_COOLDOWN,
    perplexityBin: path.join(OS_ROOT, 'bin/perplexity-computer'),
    fleetJson: path.join(OS_ROOT, 'state/fleet.json'),
    folders: [path.join(home, 'HQ')],
  };
}

// A child's exit code and stdout; never throws. stderr is dropped: the speech tool writes heard words there.
export const runTool = (file, args, timeout = 30000) => new Promise((resolve) => {
  execFile(file, args, { env: childEnv(), timeout, maxBuffer: 1024 * 1024 }, (err, stdout) => {
    resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, stdout: String(stdout ?? ''), killed: Boolean(err?.killed) });
  });
});

const httpOk = (url, timeout = 5000) => fetch(url, { signal: AbortSignal.timeout(timeout) }).then((r) => r.status < 500, () => false);

const check = (id, name, level, note, fix = '', action = null) => ({ id, name, level, ok: level !== 'red', note, fix, ...(action ? { action } : {}) });
const mtime = (p) => { try { return fs.statSync(fs.realpathSync(p)).mtimeMs; } catch { return null; } };
const day = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' '); // local time

// A build's identity: the hash of every file under its src/ folder.
export function fingerprint(dir) {
  const hash = createHash('sha1');
  const walk = (d, rel) => {
    let names;
    try { names = fs.readdirSync(d).sort(); } catch { return false; }
    for (const name of names) {
      const full = path.join(d, name);
      const st = fs.statSync(full);
      if (st.isDirectory()) walk(full, `${rel}${name}/`);
      else hash.update(`${rel}${name}\0`).update(fs.readFileSync(full));
    }
    return true;
  };
  return walk(dir, '') ? hash.digest('hex').slice(0, 12) : null;
}

async function pttBinary(d) {
  const { pttBin, pttSrc } = d.paths;
  const builtAt = mtime(pttBin);
  if (builtAt == null) return check('ptt-binary', 'Push-to-talk tool', 'red', 'Not built.', 'Rebuild it (one click), or use /talk once in the terminal.', 'rebuild-ptt');
  const res = await d.run(pttBin, [...PTT_FLAGS, '--self-test'], 20000);
  if (res.code !== 0) return check('ptt-binary', 'Push-to-talk tool', 'red', 'It does not take HQ\'s flags or fails its self-test.', 'Rebuild it (one click).', 'rebuild-ptt');
  const sourceAt = mtime(pttSrc);
  if (sourceAt != null && builtAt < sourceAt) return check('ptt-binary', 'Push-to-talk tool', 'yellow', `Built ${day(builtAt)}, older than ptt.swift.`, 'Rebuild it (one click).', 'rebuild-ptt');
  return check('ptt-binary', 'Push-to-talk tool', 'green', `Built ${day(builtAt)}, self-test ok.`);
}

async function pttPermissions(d) {
  const res = await d.run(d.paths.pttBin, ['--check'], 30000);
  const m = /speech:(\d) mic:(\d) sf-ondevice:(\w+).*whisper:(\S+)/.exec(res.stdout);
  if (res.code !== 0 || !m) return check('ptt-check', 'Microphone and speech', 'red', 'ptt --check did not answer.', 'Rebuild push-to-talk (one click).', 'rebuild-ptt');
  const [, speech, mic, onDevice, whisper] = m;
  const where = d.inApp ? 'checked inside HQ' : 'checked from the terminal, not HQ';
  if (speech !== AUTHORIZED || mic !== AUTHORIZED) {
    const asked = speech !== '0' && mic !== '0';
    return check('ptt-check', 'Microphone and speech', asked ? 'red' : 'yellow', `Microphone ${mic === AUTHORIZED ? 'allowed' : 'not allowed'}, Speech Recognition ${speech === AUTHORIZED ? 'allowed' : 'not allowed'} (${where}).`,
      asked ? 'System Settings, Privacy & Security: allow HQ under Microphone and Speech Recognition.' : 'HQ asks on the first take.');
  }
  if (onDevice !== 'true') return check('ptt-check', 'Microphone and speech', 'yellow', `No on-device English model (${where}).`, 'System Settings, Keyboard, Dictation: download English.');
  if (whisper === 'off') return check('ptt-check', 'Microphone and speech', 'yellow', `Whisper final pass not installed (${where}).`, 'bash ~/claude-os-v2/mods/push-to-talk/native/setup-whisper.sh');
  return check('ptt-check', 'Microphone and speech', 'green', `Allowed, on-device model, ${whisper} (${where}).`);
}

// The last takes from hq.log: how each ended and how much of whisper's text was kept. Numbers only.
export function readTakes(logText, count = TAKES) {
  const takes = [];
  for (const line of String(logText).split('\n')) {
    const m = /^(\S+) ptt (\{.*\})$/.exec(line);
    if (!m) continue;
    try { takes.push({ at: m[1], ...JSON.parse(m[2]) }); } catch { /* a torn line */ }
  }
  return takes.slice(-count);
}

function recentTakes(d) {
  const takes = readTakes(d.readLog());
  if (!takes.length) return check('ptt-takes', 'Recent takes', 'green', 'No takes yet.');
  const reasons = {};
  for (const t of takes) reasons[t.reason ?? 'unknown'] = (reasons[t.reason ?? 'unknown'] ?? 0) + 1;
  const logged = takes.filter((t) => Number.isInteger(t.sent));
  const kept = logged.reduce((n, t) => n + t.kept, 0);
  const sent = logged.reduce((n, t) => n + t.sent, 0);
  const fellBack = takes.filter((t) => t.fellBack).length;
  const failed = takes.filter((t) => t.ok === false).length;
  const ended = takes.filter((t) => !['stop', 'cancel'].includes(t.reason)).length;
  const parts = [`${takes.length} takes: ${Object.entries(reasons).map(([r, n]) => `${n} ${r}`).join(', ')}`];
  if (logged.length) parts.push(`whisper kept ${kept} of ${sent} chunks`);
  if (fellBack) parts.push(`${fellBack} fell back to Apple's text`);
  const note = `${parts.join(' · ')}.`;
  if (failed * 2 >= takes.length) return check('ptt-takes', 'Recent takes', 'red', note, 'Run the push-to-talk checks above; rebuild if one is red.', 'rebuild-ptt');
  if (failed || ended || fellBack || (sent && kept / sent < 0.8)) return check('ptt-takes', 'Recent takes', 'yellow', note, 'Whisper misses chunks when the Mac is busy: close idle browsers and agents while you dictate.');
  return check('ptt-takes', 'Recent takes', 'green', note);
}

async function voice(d) {
  if (!d.speakTest) return check('tts', 'Voice (Kokoro)', 'skip', 'Checked inside HQ only.');
  let ttsTimer;
  const bytes = await Promise.race([
    d.speakTest().catch(() => 0).finally(() => clearTimeout(ttsTimer)),
    new Promise((r) => { ttsTimer = setTimeout(() => r(0), d.ttsTimeout ?? 60000); ttsTimer.unref?.(); }),
  ]);
  if (bytes === TTS_LOADING) return check('tts', 'Voice (Kokoro)', 'yellow', 'Kokoro is still loading.', 'Check again in a minute.');
  if (bytes > 44) return check('tts', 'Voice (Kokoro)', 'green', `Spoke a test word (${Math.round(bytes / 1024)} KB).`);
  return check('tts', 'Voice (Kokoro)', 'red', 'Kokoro did not speak a test word.', 'Restart the voice (one click).', 'restart-tts');
}

async function engines(d) {
  const { claudeBin, codexBin, credentials } = d.paths;
  const out = [];
  if (!fs.existsSync(claudeBin)) out.push(check('claude', 'Claude', 'red', 'claude not found in ~/.local/bin.', 'Reinstall Claude Code.'));
  else {
    const keychain = await d.run('/usr/bin/security', ['find-generic-password', '-s', 'Claude Code-credentials'], 10000);
    const login = keychain.code === 0 || fs.existsSync(credentials);
    out.push(login ? check('claude', 'Claude', 'green', 'claude installed, plan login found.') : check('claude', 'Claude', 'red', 'No plan login found.', 'Run claude in a terminal and /login.'));
  }
  const gateway = await d.httpOk('http://127.0.0.1:20128/v1/models', 4000);
  out.push(gateway ? check('free', 'Free models', 'green', 'OmniRoute answers on loopback.') : check('free', 'Free models', 'yellow', 'OmniRoute gateway is down.', 'launchctl kickstart -k gui/$(id -u)/com.omniroute.gateway'));
  out.push(fs.existsSync(codexBin) ? check('codex', 'Codex', 'green', 'codex present.') : check('codex', 'Codex', 'yellow', 'codex shim not found.', 'Open ChatGPT.app once (it installs ~/.local/bin/codex).'));
  return out;
}

// GLM: on, a key, and its own credit windows from the OS cache (unknown stays unknown, never 0%). The key is only tested.
function glm(d) {
  const { models, glmKey, glmQuota } = d.paths;
  if (glmConfig(models).enabled === false) return check('glm', 'GLM', 'skip', 'Off (state/models.json glm.enabled).');
  let keyText = '';
  try { keyText = fs.readFileSync(glmKey, 'utf8'); } catch { /* no file: no key */ }
  if (!glmKeyOf(keyText)) return check('glm', 'GLM', 'yellow', 'No ZAI_API_KEY in ~/.claude/secrets/zai.env.', 'Add the Z.ai key there (bin/accounts has the login).');
  const q = glmUsage(glmQuota, d.now());
  if (!q) return check('glm', 'GLM', 'green', 'Key found. Credits unknown: no fresh reading.', 'glm status (in a terminal) reads them.');
  const show = (w) => (w ? `${Math.round(w.pct * 100)}%` : 'unknown');
  const note = `Key found. 5 hours ${show(q.five)} · week ${show(q.week)}.`;
  const top = Math.max(q.five?.pct ?? 0, q.week?.pct ?? 0);
  if (top >= 1) return check('glm', 'GLM', 'yellow', note, 'GLM credits are spent until the reset: Free or Codex meanwhile.');
  return top >= WEEK_STOP ? check('glm', 'GLM', 'yellow', note, 'GLM credits are nearly spent.') : check('glm', 'GLM', 'green', note);
}

async function phone(d) {
  if (!d.phone) return check('phone', 'Phone', 'skip', 'Checked inside HQ only.');
  const { on, online, relay } = d.phone();
  const up = relay ? await d.httpOk(relay, 6000) : false;
  if (!on) return check('phone', 'Phone', 'green', up ? 'Off. The phone page answers.' : 'Off.');
  if (!up) return check('phone', 'Phone', 'red', 'The phone page (Worker) does not answer.', 'Check the network, then reconnect (one click).', 'reconnect-phone');
  if (!online) return check('phone', 'Phone', 'red', 'Not connected to the relay.', 'Reconnect (one click).', 'reconnect-phone');
  return check('phone', 'Phone', 'green', 'Connected; the phone page answers.');
}

function stateFile(d) {
  let mode;
  try { mode = fs.statSync(d.paths.statePath).mode & 0o777; } catch { return check('state', 'state.json', 'green', 'Not written yet: nothing to keep private.'); }
  if (mode & 0o077) return check('state', 'state.json', 'red', `Readable by others (mode ${mode.toString(8)}).`, 'Make it private (one click).', 'fix-state-perms');
  return check('state', 'state.json', 'green', 'Private (0600).');
}

function appBuild(d) {
  const { runningSrc, installedSrc, sourceSrc } = d.paths;
  const installed = d.fingerprint(installedSrc);
  const source = d.fingerprint(sourceSrc);
  const STALE = 'Quit HQ and reopen after the new build is installed.';
  if (!installed) return check('app', 'HQ app', 'yellow', 'HQ.app is not in /Applications.', 'npm run dist:stage, then scripts/install-staged.sh.');
  if (d.packaged && d.fingerprint(runningSrc) !== installed) return check('app', 'HQ app', 'yellow', 'A newer build is installed than the one running.', 'Quit HQ and reopen.');
  if (source && installed !== source) return check('app', 'HQ app', 'yellow', 'The installed app is older than ~/hq-app.', STALE);
  return check('app', 'HQ app', 'green', 'The installed build matches ~/hq-app.');
}

function logErrors(d) {
  const since = d.now() - DAY_MS;
  const counts = {};
  for (const line of String(d.readLog()).split('\n')) {
    const m = /^(\S+) (\S+)( (\{.*\}))?$/.exec(line);
    if (!m || Date.parse(m[1]) < since || m[2] === 'ptt') continue;
    let data = null;
    try { data = m[4] ? JSON.parse(m[4]) : null; } catch { /* torn line */ }
    if (isError(m[2], data)) counts[m[2]] = (counts[m[2]] ?? 0) + 1;
  }
  const list = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const total = list.reduce((n, [, c]) => n + c, 0);
  if (!total) return check('log', 'Recent errors', 'green', 'None in the last 24 hours.');
  return check('log', 'Recent errors', 'yellow', `${total} in 24 h: ${list.slice(0, 4).map(([e, c]) => `${e} x${c}`).join(', ')}.`, 'Details in ~/Library/Logs/HQ/hq.log.');
}

async function basics(d) {
  const missing = d.paths.folders.filter((p) => !fs.existsSync(p));
  const disk = await fs.promises.statfs(home);
  const free = Math.round((disk.bavail * disk.bsize) / 1e9);
  const bad = (d.servers ?? []).filter((s) => s.status === 'failed').map((s) => s.name);
  const insideOnly = (id, name) => check(id, name, 'skip', 'Known inside HQ only.');
  return [
    missing.length ? check('folders', 'Folders', 'red', `Missing: ${missing.map((p) => path.basename(p)).join(', ')}.`, 'Restore the HQ rooms folder.') : check('folders', 'Folders', 'green', 'HQ rooms present.'),
    free >= FREE_GB ? check('space', 'Space', 'green', `${free} GB free.`) : check('space', 'Space', 'yellow', `${free} GB free.`, 'Free some disk space.'),
    !d.inApp ? insideOnly('connectors', 'Connectors') : bad.length ? check('connectors', 'Connectors', 'yellow', `To reconnect: ${bad.slice(0, 6).join(', ')}.`, 'Reconnect them in Automations.') : check('connectors', 'Connectors', 'green', d.servers?.length ? 'All connected.' : 'Known after the first reply.'),
    !d.inApp ? insideOnly('plan', 'Plan') : d.week == null ? check('plan', 'Plan', 'green', 'Known after the first reply.') : check('plan', 'Plan', d.week < WEEK_STOP ? 'green' : 'yellow', `Week ${Math.round(d.week * 100)}%.`, d.week < WEEK_STOP ? '' : 'Start GLM chats for the rest of the week (or Free, Codex).'),
  ];
}

// Gemini: on, agy installed and signed in to the Google AI Pro plan (its model list answers), and not resting after a
// quota or sign-in stop (the cooldown bin/ask and HQ share).
async function gemini(d) {
  const { models, agyBin, geminiRest } = d.paths;
  if (geminiConfig(models).enabled === false) return check('gemini', 'Gemini', 'skip', 'Off (state/models.json gemini.enabled).');
  if (!fs.existsSync(agyBin)) return check('gemini', 'Gemini', 'yellow', 'Antigravity CLI (agy) not installed.', 'Install it from antigravity.google/cli, then sign in with bin/agy-login.command.');
  const r = await d.run(agyBin, ['models'], 30000);
  if (r.code !== 0 || !/gemini/i.test(r.stdout)) return check('gemini', 'Gemini', 'yellow', 'agy does not list its models: not signed in, or offline.', 'Open ~/claude-os-v2/bin/agy-login.command and sign in with Google.');
  const until = geminiRestUntil(geminiRest);
  if (until > d.now()) return check('gemini', 'Gemini', 'yellow', `Signed in; resting after a quota or sign-in stop until ${day(until)}.`, 'It comes back by itself: Claude, GLM or Codex meanwhile.');
  return check('gemini', 'Gemini', 'green', 'agy signed in (Google AI Pro).');
}

async function perplexity(d) {
  const { perplexityBin } = d.paths;
  if (!perplexityBin || !fs.existsSync(perplexityBin)) return check('perplexity', 'Perplexity', 'skip', 'Computer launcher unavailable.');
  const r = await d.run(perplexityBin, ['status'], 10000);
  const p = r.code === 0 && JSON.parse(r.stdout);
  if (p?.status === 'not_connected') return check('perplexity', 'Perplexity', 'yellow', 'Authorize the Computer account.', 'Run bin/perplexity-computer login on the Mac.');
  if (p?.status !== 'ready' || !p.auto_refill_confirmed_off) return check('perplexity', 'Perplexity', 'yellow',
    p?.status === 'ready' ? 'Computer auto-refill has not been confirmed off.' : 'Computer allowance unavailable.',
    'Check account Usage and refresh with bin/perplexity-computer usage.');
  // The Plan row's words: policy, credits left, today's pace, spend-by date, and the week once it has a reset.
  const line = perplexityLine(p, d.now())[1].replace(/^Perplexity Computer · /, 'Computer ');
  if (/^hold/.test(p.policy ?? '')) return check('perplexity', 'Perplexity', 'yellow', line, 'Check account Usage and refresh with bin/perplexity-computer usage.');
  return check('perplexity', 'Perplexity', 'green', line);
}

async function localCheck(d) {
  const { fleetJson, models } = d.paths;
  try {
    if (models && JSON.parse(fs.readFileSync(models, 'utf8'))?.local?.enabled === false) {
      return check('local', 'Local fleet', 'skip', 'Turned off in state/models.json.');
    }
  } catch { /* ignore */ }
  if (!fleetJson || !fs.existsSync(fleetJson)) return check('local', 'Local fleet', 'skip', 'No fleet.json configured.');
  if (typeof d.probeLocal === 'function') {
    const res = await d.probeLocal();
    if (res?.ready) return check('local', 'Local fleet', 'green', res.note || `Ready: ${res.why}`);
    return check('local', 'Local fleet', 'yellow', res?.note || res?.why || 'No local host reachable.', 'Run ~/claude-os-v2/bin/fleet status.');
  }
  const { probeLocalNodes } = await import('./local.js');
  const snap = await probeLocalNodes({ fresh: true, deps: { fleetPath: fleetJson } });
  if (!snap.ready) return check('local', 'Local fleet', 'yellow', snap.why || 'No local Ollama host ready.', 'Run ~/claude-os-v2/bin/fleet status.');
  const sel = snap.selected;
  const level = sel?.node === 'mac' ? 'yellow' : 'green';
  return check('local', 'Local fleet', level, `${sel.label} (${sel.role}, ${sel.shortModel}, ${sel.capability}) ready.`);
}

const guard = (id, name, fn) => async (d) => {
  try { return await fn(d); } catch (err) { return check(id, name, 'red', `The check failed (${err?.code ?? err?.name ?? 'error'}).`); }
};

const CHECKS = [
  guard('ptt-binary', 'Push-to-talk tool', pttBinary),
  guard('ptt-check', 'Microphone and speech', pttPermissions),
  guard('ptt-takes', 'Recent takes', recentTakes),
  guard('tts', 'Voice (Kokoro)', voice),
  guard('engines', 'Engines', engines),
  guard('glm', 'GLM', glm),
  guard('gemini', 'Gemini', gemini),
  guard('perplexity', 'Perplexity', perplexity),
  guard('local', 'Local fleet', localCheck),
  guard('phone', 'Phone', phone),
  guard('state', 'state.json', stateFile),
  guard('app', 'HQ app', appBuild),
  guard('log', 'Recent errors', logErrors),
  guard('basics', 'Basics', basics),
];

export function withDefaults(deps = {}) {
  return {
    run: runTool,
    httpOk,
    fingerprint,
    now: Date.now,
    readLog: () => { try { return fs.readFileSync((deps.paths ?? defaultPaths()).logPath, 'utf8'); } catch { return ''; } },
    ...deps,
    paths: { ...defaultPaths(), ...deps.paths },
  };
}

export async function runDoctor(given = {}) {
  const d = withDefaults(given);
  const checks = (await Promise.all(CHECKS.map((c) => c(d)))).flat();
  return { at: d.now(), checks };
}

export const worst = (checks) => (checks.some((c) => c.level === 'red') ? 'red' : checks.some((c) => c.level === 'yellow') ? 'yellow' : 'green');

// Builds the speech tool the way the mod does, into a temp file, then renames it over the old one:
// a rename never touches a take that is running on the old file.
export async function rebuildPtt(d) {
  const { pttBin, pttSrc } = d.paths;
  const tmp = `${pttBin}.build-${process.pid}`;
  fs.mkdirSync(path.dirname(pttBin), { recursive: true });
  const res = await d.run('/usr/bin/xcrun', ['swiftc', '-O', '-swift-version', '5', '-o', tmp, fs.realpathSync(pttSrc)], 600000);
  if (res.code !== 0 || !fs.existsSync(tmp)) { fs.rmSync(tmp, { force: true }); return { ok: false, note: 'The build failed: run /talk once in the terminal to see why.' }; }
  const test = await d.run(tmp, [...PTT_FLAGS, '--self-test'], 20000);
  if (test.code !== 0) { fs.rmSync(tmp, { force: true }); return { ok: false, note: 'The new build failed its self-test: the old one stays.' }; }
  fs.renameSync(tmp, pttBin);
  return { ok: true, note: 'Push-to-talk rebuilt.' };
}

export async function doctorFix(action, given = {}) {
  const d = withDefaults(given);
  if (!ACTIONS.includes(action)) return { ok: false, note: 'Unknown fix.' };
  if (action === 'rebuild-ptt') {
    if (d.pttActive?.()) return { ok: false, note: 'A take is running: stop it first.' };
    return rebuildPtt(d);
  }
  if (action === 'fix-state-perms') { fs.chmodSync(d.paths.statePath, 0o600); return { ok: true, note: 'state.json is private.' }; }
  if (action === 'restart-tts') { if (!d.restartTts) return { ok: false, note: 'Only inside HQ.' }; await d.restartTts(); return { ok: true, note: 'Voice restarted.' }; }
  if (!d.reconnectPhone) return { ok: false, note: 'Only inside HQ.' };
  d.reconnectPhone();
  return { ok: true, note: 'Reconnecting the phone.' };
}
