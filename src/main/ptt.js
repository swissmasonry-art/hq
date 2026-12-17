// Push-to-talk on the Mac: the same engine as the terminal mod (claude-os-v2/mods/push-to-talk):
// ~/.claude/ptt/bin/ptt (Apple on-device recogniser, then OpenAI gpt-transcribe chunks on the prepaid
// API credit with whisper.cpp on this Mac as the fallback, biased to vocab.txt), then corrections.txt.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { childEnv, OS_ROOT } from './env.js';
import { log } from './log.js';

const home = os.homedir();
const BIN = path.join(home, '.claude/ptt/bin/ptt');
const MOD = path.join(OS_ROOT, 'mods/push-to-talk');
// A take ends only when the owner stops it: no time limit, no 12 s no-words stop, and a recogniser
// that ends mid-take or a new input device starts again (flags the terminal mod does not pass).
export const pttArgs = (stopFile) => [
  '--stop-file', stopFile, '--max-seconds', '0', '--no-speech-seconds', '0', '--silence-seconds', '0',
  '--locale', 'en-US', '--engine', 'auto', '--vocab', path.join(MOD, 'vocab.txt'),
  '--until-stop', '--chunk-grace', '--tail-fallback', '--cloud',
];

// Port of mods/push-to-talk/hooks/corrections.ts (whole-phrase, case-insensitive, longest first).
const WORD_GAP = '[\\s,\\-]+';
const BEFORE = '(?<![\\p{L}\\p{N}_@]|[\\p{L}\\p{N}]\\.)';
const AFTER = '(?![\\p{L}\\p{N}_@]|\\.[\\p{L}\\p{N}])';
const escape = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function parseCorrections(text) {
  const rules = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=>')) continue;
    const [from, ...rest] = line.split('=>');
    const to = rest.join('=>').trim();
    if (!from.trim()) continue;
    rules.push({ from: from.trim(), to, pattern: new RegExp(`${BEFORE}${from.trim().split(/\s+/).map(escape).join(WORD_GAP)}${AFTER}`, 'giu') });
  }
  return rules.sort((a, b) => b.from.length - a.from.length);
}

export const applyCorrections = (text, rules) => rules.reduce((t, r) => t.replace(r.pattern, r.to), text).replace(/\s{2,}/g, ' ').trim();

let take = null; // { child, stopFile, partial, final, error, started }

export const pttReady = () => fs.existsSync(BIN);
export const pttActive = () => Boolean(take);

// The tool's note: lines as numbers for hq.log; the notes themselves are never logged.
export function readNote(stats, note) {
  let m;
  if ((m = /^whisper chunks (\d+)\/(\d+)/.exec(note))) return { ...stats, kept: Number(m[1]), sent: Number(m[2]) };
  if ((m = /^cloud chunks (\d+)\/(\d+)/.exec(note))) return { ...stats, cloudRead: Number(m[1]), cloudSent: Number(m[2]) };
  if (/^cloud (answered|failed|over|key not found)/.test(note)) return { ...stats, cloudFails: (stats.cloudFails ?? 0) + 1 };
  if ((m = /^input (\d+) Hz/.exec(note))) return { ...stats, inputHz: Number(m[1]) };
  if ((m = /^whisper ([\d.]+) s per 30 s window at load1 ([\d.]+)/.exec(note))) return { ...stats, perWindow: Number(m[1]), load1: Number(m[2]) };
  if (/gives no word times; kept Apple's whole text/.test(note)) return { ...stats, fellBack: true };
  if (/^whisper missed the open tail/.test(note)) return { ...stats, tailFallback: true };
  if (/^recogniser restarted/.test(note)) return { ...stats, restarts: (stats.restarts ?? 0) + 1 };
  if (/^input device changed/.test(note)) return { ...stats, deviceChanges: (stats.deviceChanges ?? 0) + 1 };
  if (/took over \d+ s|stopped at the final deadline/.test(note)) return { ...stats, timeouts: (stats.timeouts ?? 0) + 1 };
  return stats;
}

// What a finished take hands the window: the final text, or the live words when the tool failed after hearing some.
export function takeResult(t, code, rules) {
  const text = t.final ? applyCorrections(t.final, rules) : '';
  if (t.cancelled) return { phase: 'done', text: '', cancelled: true };
  if (t.error || (code !== 0 && !text)) {
    if (/permission|not authori[sz]ed|denied|not allowed/i.test(t.error)) return { phase: 'failed', note: 'Allow HQ under System Settings, Privacy & Security, Microphone and Speech Recognition.' };
    if (t.partial) return { phase: 'done', text: applyCorrections(t.partial, rules), reason: 'failed' };
    return { phase: 'failed', note: 'Push-to-talk failed before it heard any words.' };
  }
  return { phase: 'done', text, reason: t.reason };
}

// emit('ptt', { phase, partial?, text?, note? }): listening -> transcribing -> done | failed
export function pttStart(emit) {
  if (take) return { ok: false, note: 'Already listening.' };
  if (!pttReady()) return { ok: false, note: 'Push-to-talk is not built yet: use /talk once in the terminal, then try again.' };
  const stopFile = path.join(os.tmpdir(), `hq-ptt-stop-${Date.now()}`);
  const child = spawn(BIN, pttArgs(stopFile), { env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
  const t = { child, stopFile, partial: '', final: null, error: '', reason: '', started: Date.now(), transcribing: false, stats: {} };
  take = t;
  let buf = '';
  const onLine = (line) => {
    const at = line.indexOf(':');
    if (at < 0) return;
    const kind = line.slice(0, at);
    const value = line.slice(at + 1);
    if (kind === 'status') {
      t.transcribing = value.startsWith('transcribing');
      emit('ptt', { phase: t.transcribing ? 'transcribing' : 'listening' });
    } else if (kind === 'partial') {
      t.partial = value.trim();
      // After the key the tool repeats Apple's finished text: kept as a fallback, never shown as live words again.
      if (!t.transcribing) emit('ptt', { phase: 'listening', partial: t.partial });
    } else if (kind === 'final') t.final = value;
    else if (kind === 'reason') t.reason = value.trim();
    else if (kind === 'error') t.error = value.trim();
    else if (kind === 'engine') t.stats.engine = value.trim().replace(/[^\w.+>-]/g, '').slice(0, 80);
    else if (kind === 'note') t.stats = readNote(t.stats, value.trim());
  };
  child.stdout.on('data', (d) => {
    buf += d.toString('utf8');
    let cut = buf.indexOf('\n');
    while (cut >= 0) { onLine(buf.slice(0, cut)); buf = buf.slice(cut + 1); cut = buf.indexOf('\n'); }
  });
  child.stderr.on('data', () => {}); // its debug lines carry speech text: never logged
  child.on('error', (err) => { t.error = err.code ?? 'spawn failed'; });
  child.on('close', (code) => {
    if (buf.trim()) onLine(buf.trim());
    fs.rmSync(stopFile, { force: true });
    if (take === t) take = null;
    let rules = [];
    try { rules = parseCorrections(fs.readFileSync(path.join(MOD, 'corrections.txt'), 'utf8')); } catch { /* no corrections file */ }
    const result = takeResult(t, code, rules);
    log('ptt', { ok: !t.error && code === 0, empty: !result.text, reason: t.cancelled ? 'cancel' : t.reason || result.reason || null, ms: Date.now() - t.started, code, ...t.stats });
    emit('ptt', result);
  });
  return { ok: true };
}

// Same as the mod's key release: the stop file ends the take, the final pass runs, then 'done'.
export function pttStop() {
  if (!take) return;
  fs.writeFileSync(take.stopFile, '');
}

export function pttCancel() {
  if (!take) return;
  take.cancelled = true;
  take.child.kill('SIGTERM');
}
