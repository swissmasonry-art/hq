// Plain node check of the Doctor with fakes: every check's green, yellow and red branch, and the one-click fixes.
// No real tool runs, nothing outside a temp folder is touched. node test/doctor.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PTT_FLAGS, TTS_LOADING, doctorFix, fingerprint, readTakes, runDoctor, worst } from '../src/main/doctor.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-doctor-'));
const at = (...p) => path.join(dir, ...p);
const write = (p, text = 'x', mode = 0o644) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text, { mode }); fs.chmodSync(p, mode); return p; };
const age = (p, secondsAgo) => { const t = new Date(Date.now() - secondsAgo * 1000); fs.utimesSync(p, t, t); };

const paths = {
  pttBin: write(at('ptt/bin/ptt'), 'bin', 0o755), pttSrc: write(at('mod/ptt.swift'), 'src'),
  runningSrc: at('running/src'), installedSrc: at('installed/src'), sourceSrc: at('source/src'),
  statePath: write(at('state.json'), '{}', 0o600), logPath: at('hq.log'),
  claudeBin: write(at('bin/claude'), '', 0o755), codexBin: write(at('bin/codex'), '', 0o755), credentials: at('none.json'),
  folders: [dir],
  models: write(at('models.json'), '{"glm":{"enabled":true}}'), glmKey: write(at('zai.env'), 'ZAI_API_KEY=fake\n', 0o600), glmQuota: at('glm_quota.json'),
  perplexityBin: write(at('bin/perplexity-computer'), '', 0o755),
  fleetJson: write(at('fleet.json'), JSON.stringify({ workers: { msi: { host: '100.\x366.10.1' }, dell: { host: '100.\x366.10.2' } } })),
  agyBin: write(at('bin/agy'), '', 0o755), geminiRest: at('gemini_cooldown.json'),
};
for (const d of [paths.runningSrc, paths.installedSrc, paths.sourceSrc]) write(path.join(d, 'main/a.js'), 'same');
age(paths.pttSrc, 3600); // the binary is newer than its source

const NOW = Date.parse('2026-11-08T07:00:00Z');
const glmQuota = (five, week, ago = 60) => write(paths.glmQuota, JSON.stringify({ observed_at: (NOW - ago * 1000) / 1000, five_hour: { used_pct: five, resets_at: NOW / 1000 + 3600 }, week: { used_pct: week, resets_at: NOW / 1000 + 86400 } }));
glmQuota(4, 1);
const takeLine = (data, ago = 60) => `${new Date(NOW - ago * 1000).toISOString()} ptt ${JSON.stringify(data)}`;
const goodTakes = Array.from({ length: 12 }, () => takeLine({ ok: true, empty: false, reason: 'stop', ms: 30000, kept: 3, sent: 3 })).join('\n');

const calls = [];
const tools = {
  selfTest: { code: 0, stdout: 'selftest:ok\n' },
  check: { code: 0, stdout: 'speech:3 mic:3 sf-ondevice:true dictation:installed whisper:whisper-base.en-q8_0\n' },
  keychain: { code: 0, stdout: '' },
  swiftc: { code: 0, stdout: '' },
  agy: { code: 0, stdout: 'gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)\n' },
};
const fakeRun = async (file, args) => {
  calls.push([path.basename(file), ...args]);
  if (args.includes('--self-test')) return tools.selfTest;
  if (args.includes('--check')) return tools.check;
  if (file.endsWith('security')) return tools.keychain;
  if (file.endsWith('/agy')) return tools.agy;
  if (file === paths.perplexityBin) return { code: 0, stdout: '{"status":"ready","auto_refill_confirmed_off":true}' };
  if (args[0] === 'swiftc') { const out = args[args.indexOf('-o') + 1]; if (tools.swiftc.code === 0) fs.writeFileSync(out, 'new bin', { mode: 0o755 }); return tools.swiftc; }
  return { code: 1, stdout: '' };
};
let net = { gateway: true, relay: true };
const deps = (over = {}) => ({
  paths, inApp: true, packaged: true, now: () => NOW, run: fakeRun, readLog: () => goodTakes,
  httpOk: async (url) => (url.includes('127.0.0.1') ? net.gateway : net.relay),
  speakTest: async () => 30000, phone: () => ({ on: true, online: true, relay: 'https://relay.test' }),
  probeLocal: async () => ({ ready: true, why: 'MSI lead · Qwen3.6 35B · tools ready' }),
  servers: [{ name: 'a', status: 'connected' }], week: 0.4, ...over,
});
const byId = (report) => Object.fromEntries(report.checks.map((c) => [c.id, c]));

// All good.
let r = byId(await runDoctor(deps()));
for (const id of ['ptt-binary', 'ptt-check', 'ptt-takes', 'tts', 'claude', 'free', 'codex', 'glm', 'gemini', 'perplexity', 'local', 'phone', 'state', 'app', 'log', 'folders', 'space', 'connectors', 'plan']) assert.ok(r[id], `check ${id} exists`);
for (const c of Object.values(r)) assert.equal(c.level, 'green', `${c.id}: ${c.note}`);
assert.ok(calls.some((c) => c[0] === 'ptt' && PTT_FLAGS.every((f) => c.includes(f)) && c.includes('--self-test')), 'the self-test runs with HQ\'s flags');
assert.match(r['ptt-takes'].note, /10 takes: 10 stop · whisper kept 30 of 30 chunks/);
assert.equal(worst(Object.values(r)), 'green');

// Push-to-talk: missing, stale, old flags, permissions, on-device model, whisper.
age(paths.pttSrc, -60); // source edited after the build
r = byId(await runDoctor(deps()));
assert.equal(r['ptt-binary'].level, 'yellow');
assert.equal(r['ptt-binary'].action, 'rebuild-ptt');
age(paths.pttSrc, 3600);
tools.selfTest = { code: 64, stdout: 'error:unknown flag --until-stop\n' };
assert.equal(byId(await runDoctor(deps()))['ptt-binary'].level, 'red', 'an old binary without HQ\'s flags is red');
tools.selfTest = { code: 0, stdout: 'selftest:ok\n' };
for (const [stdout, level, word] of [
  ['speech:1 mic:3 sf-ondevice:true whisper:whisper-base.en-q8_0', 'red', /Speech Recognition not allowed/],
  ['speech:0 mic:0 sf-ondevice:true whisper:whisper-base.en-q8_0', 'yellow', /not allowed/],
  ['speech:3 mic:3 sf-ondevice:false whisper:whisper-base.en-q8_0', 'yellow', /on-device/],
  ['speech:3 mic:3 sf-ondevice:true whisper:off', 'yellow', /Whisper/],
]) {
  tools.check = { code: 0, stdout };
  const c = byId(await runDoctor(deps()))['ptt-check'];
  assert.equal(c.level, level, stdout);
  assert.match(c.note, word);
}
tools.check = { code: 0, stdout: 'speech:3 mic:3 sf-ondevice:true whisper:whisper-base.en-q8_0' };
assert.match(byId(await runDoctor(deps({ inApp: false })))['ptt-check'].note, /from the terminal/);
const missing = { ...paths, pttBin: at('nope') };
assert.equal(byId(await runDoctor(deps({ paths: missing })))['ptt-binary'].level, 'red');

// Recent takes: fall-backs and cut-offs are yellow, mostly failures red. readTakes keeps the last ten.
const mixed = [takeLine({ ok: true, reason: 'stop', kept: 1, sent: 5, fellBack: true }), takeLine({ ok: true, reason: 'max', kept: 4, sent: 4 })].join('\n');
assert.equal(byId(await runDoctor(deps({ readLog: () => mixed }))) ['ptt-takes'].level, 'yellow');
const broken = Array.from({ length: 4 }, () => takeLine({ ok: false, reason: null })).join('\n');
assert.equal(byId(await runDoctor(deps({ readLog: () => broken })))['ptt-takes'].level, 'red');
assert.equal(byId(await runDoctor(deps({ readLog: () => '' })))['ptt-takes'].note, 'No takes yet.');
assert.equal(readTakes(goodTakes).length, 10);

// Voice: speaks, still loading, silent, not checked from the terminal.
assert.equal(byId(await runDoctor(deps({ speakTest: async () => TTS_LOADING })))['tts'].level, 'yellow');
const silent = byId(await runDoctor(deps({ speakTest: async () => 0 })))['tts'];
assert.equal(silent.level, 'red');
assert.equal(silent.action, 'restart-tts');
assert.equal(byId(await runDoctor(deps({ speakTest: async () => { throw new Error('x'); } })))['tts'].level, 'red');
assert.equal(byId(await runDoctor(deps({ speakTest: null })))['tts'].level, 'skip');

// Engines: plan login from the keychain or the credentials file; gateway down; codex missing.
tools.keychain = { code: 44, stdout: '' };
assert.equal(byId(await runDoctor(deps()))['claude'].level, 'red');
write(paths.credentials, '{}', 0o600);
assert.equal(byId(await runDoctor(deps()))['claude'].level, 'green');
net = { gateway: false, relay: true };
assert.equal(byId(await runDoctor(deps()))['free'].level, 'yellow');
net = { gateway: true, relay: true };
assert.equal(byId(await runDoctor(deps({ paths: { ...paths, codexBin: at('nope') } })))['codex'].level, 'yellow');

// GLM: its own credits (never Claude's), unknown when the cache is missing or old, a missing key, the kill switch.
assert.equal(r['glm'].note, 'Key found. 5 hours 4% · week 1%.');
glmQuota(95, 40);
assert.equal(byId(await runDoctor(deps()))['glm'].level, 'yellow');
glmQuota(100, 40);
assert.match(byId(await runDoctor(deps()))['glm'].fix, /spent until the reset/);
glmQuota(4, 1, 7 * 3600);
let g = byId(await runDoctor(deps()))['glm'];
assert.equal(g.level, 'green');
assert.match(g.note, /Credits unknown/, 'an old reading is unknown, not 0%');
assert.doesNotMatch(g.note, /0%/);
fs.rmSync(paths.glmQuota);
assert.match(byId(await runDoctor(deps()))['glm'].note, /Credits unknown/);
g = byId(await runDoctor(deps({ paths: { ...paths, glmKey: at('no-key.env') } })))['glm'];
assert.equal(g.level, 'yellow');
assert.match(g.note, /No ZAI_API_KEY/);
assert.ok(!JSON.stringify(g).includes('fake'), 'the key itself never shows');
write(paths.models, '{"glm":{"enabled":false}}');
assert.equal(byId(await runDoctor(deps()))['glm'].level, 'skip');
write(paths.models, '{"glm":{"enabled":true}}');
glmQuota(4, 1);

// Gemini: signed in, not signed in, resting after a quota stop, off, agy missing.
assert.equal(r['gemini'].note, 'agy signed in (Google AI Pro).');
assert.ok(calls.some((c) => c[0] === 'agy' && c[1] === 'models'), 'the sign-in is read from the model list');
tools.agy = { code: 1, stdout: 'Authentication required\n' };
assert.match(byId(await runDoctor(deps()))['gemini'].fix, /agy-login\.command/);
tools.agy = { code: 0, stdout: 'gemini-4-hydrogen-high\n' };
write(paths.geminiRest, JSON.stringify({ until: NOW / 1000 + 3600, why: 'gem-do exit 4' }));
g = byId(await runDoctor(deps()))['gemini'];
assert.deepEqual([g.level, /resting/.test(g.note)], ['yellow', true]);
write(paths.geminiRest, JSON.stringify({ until: NOW / 1000 - 60 }));
assert.equal(byId(await runDoctor(deps()))['gemini'].level, 'green', 'a rest that ended is no rest');
write(paths.models, '{"glm":{"enabled":true},"gemini":{"enabled":false}}');
assert.equal(byId(await runDoctor(deps()))['gemini'].level, 'skip');
write(paths.models, '{"glm":{"enabled":true}}');
assert.match(byId(await runDoctor(deps({ paths: { ...paths, agyBin: at('none/agy') } })))['gemini'].note, /not installed/);

// Local fleet: ready -> green, unreachable -> yellow, disabled -> skip.
assert.equal(byId(await runDoctor(deps({ probeLocal: async () => ({ ready: false, why: 'MSI and Dell offline' }) })))['local'].level, 'yellow');
write(paths.models, '{"glm":{"enabled":true},"local":{"enabled":false}}');
assert.equal(byId(await runDoctor(deps()))['local'].level, 'skip');
write(paths.models, '{"glm":{"enabled":true}}');

// Phone: off, offline, Worker down, not checked from the terminal.
assert.equal(byId(await runDoctor(deps({ phone: () => ({ on: false, online: false, relay: 'https://relay.test' }) })))['phone'].level, 'green');
const offline = byId(await runDoctor(deps({ phone: () => ({ on: true, online: false, relay: 'https://relay.test' }) })))['phone'];
assert.equal(offline.level, 'red');
assert.equal(offline.action, 'reconnect-phone');
net = { gateway: true, relay: false };
assert.match(byId(await runDoctor(deps()))['phone'].note, /Worker/);
net = { gateway: true, relay: true };
assert.equal(byId(await runDoctor(deps({ phone: null })))['phone'].level, 'skip');

// state.json: readable by others is red, with a fix that makes it private.
fs.chmodSync(paths.statePath, 0o644);
const open = byId(await runDoctor(deps()))['state'];
assert.equal(open.level, 'red');
assert.deepEqual(await doctorFix(open.action, deps()), { ok: true, note: 'state.json is private.' });
assert.equal(fs.statSync(paths.statePath).mode & 0o777, 0o600);
assert.equal(byId(await runDoctor(deps({ paths: { ...paths, statePath: at('missing.json') } })))['state'].level, 'green', 'no file yet: nothing to keep private');

// The app: installed older than the source, or a newer build installed than the one running.
write(path.join(paths.sourceSrc, 'main/a.js'), 'newer');
assert.equal(byId(await runDoctor(deps()))['app'].fix, 'Quit HQ and reopen after the new build is installed.');
write(path.join(paths.installedSrc, 'main/a.js'), 'newer');
assert.equal(byId(await runDoctor(deps()))['app'].fix, 'Quit HQ and reopen.');
assert.equal(byId(await runDoctor(deps({ packaged: false })))['app'].level, 'green');
assert.equal(byId(await runDoctor(deps({ paths: { ...paths, installedSrc: at('nope') } })))['app'].level, 'yellow');
assert.notEqual(fingerprint(paths.runningSrc), fingerprint(paths.installedSrc));
assert.equal(fingerprint(at('nope')), null);

// Recent errors: the last 24 hours only, never the ptt lines (Recent takes covers those), never a normal quit or a shell tab closing.
const errLog = [`${new Date(NOW - 3600e3).toISOString()} tts.exit {"code":1}`, `${new Date(NOW - 3600e3).toISOString()} transcribe {"ok":false}`, `${new Date(NOW - 3 * 86400e3).toISOString()} routine.error {"id":"x"}`, takeLine({ ok: false }), `${new Date(NOW - 3600e3).toISOString()} tts.exit {"code":0}`, `${new Date(NOW - 3600e3).toISOString()} term.exit {"code":130}`].join('\n');
const errs = byId(await runDoctor(deps({ readLog: () => errLog })))['log'];
assert.equal(errs.level, 'yellow');
assert.match(errs.note, /^2 in 24 h: /);

// Basics and the terminal: connectors and plan are only known inside HQ.
assert.equal(byId(await runDoctor(deps({ servers: [{ name: 'gmail', status: 'failed' }] })))['connectors'].level, 'yellow');
assert.equal(byId(await runDoctor(deps({ week: 0.95 })))['plan'].level, 'yellow');
const cli = byId(await runDoctor(deps({ inApp: false })));
assert.equal(cli['connectors'].level, 'skip');
assert.equal(cli['plan'].level, 'skip');
assert.equal(byId(await runDoctor(deps({ paths: { ...paths, folders: [at('gone')] } })))['folders'].level, 'red');

// A check that throws turns red instead of breaking the Doctor.
const throwing = byId(await runDoctor(deps({ readLog: () => { throw Object.assign(new Error('x'), { code: 'EACCES' }); } })));
assert.equal(throwing['ptt-takes'].level, 'red');
assert.match(throwing['ptt-takes'].note, /EACCES/);

// Fixes: rebuild builds to a temp file, self-tests it, renames it over; never during a take, never on a failed build.
assert.equal((await doctorFix('rebuild-ptt', deps({ pttActive: () => true }))).ok, false);
assert.deepEqual(await doctorFix('rebuild-ptt', deps({ pttActive: () => false })), { ok: true, note: 'Push-to-talk rebuilt.' });
assert.equal(fs.readFileSync(paths.pttBin, 'utf8'), 'new bin');
tools.swiftc = { code: 1, stdout: '' };
write(paths.pttBin, 'old bin', 0o755);
assert.equal((await doctorFix('rebuild-ptt', deps())).ok, false);
assert.equal(fs.readFileSync(paths.pttBin, 'utf8'), 'old bin', 'a failed build leaves the old tool');
assert.deepEqual(fs.readdirSync(path.dirname(paths.pttBin)), ['ptt'], 'no temp build left behind');
let restarted = 0;
assert.equal((await doctorFix('restart-tts', deps({ restartTts: async () => { restarted += 1; } }))).ok, true);
assert.equal(restarted, 1);
let reconnected = 0;
assert.equal((await doctorFix('reconnect-phone', deps({ reconnectPhone: () => { reconnected += 1; } }))).ok, true);
assert.equal(reconnected, 1);
assert.equal((await doctorFix('rm -rf /', deps())).ok, false, 'only known fixes run');
assert.equal((await doctorFix('restart-tts', deps())).ok, false, 'no voice to restart outside HQ');

fs.rmSync(dir, { recursive: true, force: true });
console.log('doctor ok');
