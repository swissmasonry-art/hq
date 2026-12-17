// Voice messages: OpenAI gpt-transcribe first, the vocabulary as keyword hints (the push-to-talk mod's cloud pass:
// 1.1% WER, 97.7% keywords on its bench; key ~/.claude/secrets/openai-api.env, the no-card API grant), then whisper.cpp
// on this Mac when the cloud is off, out or slow (2026-12-11, "make sure the transcription's as good as possible").
// Offline, NVIDIA's Parakeet (sherpa-onnx, the vocabulary as hotwords) goes first, whisper.cpp last (2026-12-11).
// state.json "transcribe": { cloud: false } keeps it local. Temporary audio is deleted after use; the text is never logged.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { childEnv } from './env.js';
import { log } from './log.js';
import { state } from './state.js';
import { applyCorrections, parseCorrections } from './ptt.js';
import { OS_ROOT } from './env.js';

// The app's PATH is a whitelist, so the binary is always called by its full path.
// The push-to-talk mod's own build comes first: same binary and model, nothing new to download.
const WHISPER = [path.join(os.homedir(), '.claude/ptt/whisper/bin/whisper-cli'), '/opt/homebrew/bin/whisper-cli', '/usr/local/bin/whisper-cli'];
const DEFAULTS = { model: path.join(os.homedir(), '.claude/ptt/whisper/ggml-base.en.bin'), language: 'en' };
// ~/.claude/ptt/sherpa/current -> the sherpa-onnx release, parakeet -> the model (bpe.vocab built from its tokens.txt).
const SHERPA = path.join(os.homedir(), '.claude/ptt/sherpa');
const SHERPA_BIN = path.join(SHERPA, 'current/bin/sherpa-onnx-offline');
const PARAKEET = path.join(SHERPA, 'parakeet');
// Push-to-talk bench 2026-12-11 (132 clips, after corrections): hotwords 3.0 = 4.0% WER, 94.8% keywords; whisper
// base.en with the prompt 4.2%, 90.9%. Run: ~/HQ/os/runs/2026-12-11_hq-revive/dictation/.
const HOTWORDS_SCORE = 3.0;
// Memory grows with length (90 s peaked at 1.7 GB); longer takes go to whisper, which reads 30 s windows.
const PARAKEET_MAX_BYTES = 16000 * 2 * 120;
// A term with a character the model cannot spell (e.g. '@') makes sherpa drop every hotword, so those are left out.
let spellable = null;
const spells = (t) => {
  spellable ??= new Set(fs.readFileSync(path.join(PARAKEET, 'tokens.txt'), 'utf8').split('\n').map((l) => l.split(' ')[0].replace(/\u2581/g, '')).join(''));
  return [...t.replace(/ /g, '')].every((c) => spellable.has(c));
};
const parakeetReady = () => state.transcribe?.parakeet !== false && fs.existsSync(SHERPA_BIN) && fs.existsSync(path.join(PARAKEET, 'bpe.vocab'));
// Without this hint the brand names come out wrong.
const PTT = path.join(OS_ROOT, 'mods/push-to-talk');
// The push-to-talk vocabulary is the prompt (whisper reads ~220 tokens of it), so names come out right on the phone too.
const vocab = () => { try { return fs.readFileSync(path.join(PTT, 'vocab.txt'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).join(', ').slice(0, 800); } catch { return 'HQ, Claude, Codex, Gemini'; } };
// The cloud gets each vocabulary line as a keyword ("Term | phonemes": the term only).
// cloud-keywords.txt adds terms whisper's 190-token prompt has no room for.
const lines = (name) => { try { return fs.readFileSync(path.join(PTT, name), 'utf8').split('\n'); } catch { return []; } };
const terms = () => [...new Set([...lines('vocab.txt'), ...lines('cloud-keywords.txt')].map((l) => l.split('|')[0].trim()).filter((l) => l && !l.startsWith('#') && !/[<>\r]/.test(l)))];
const OPENAI_ENV = path.join(os.homedir(), '.claude/secrets/openai-api.env');
const cloudKey = () => { try { return /^OPENAI_API_KEY=["']?([^"'\s]+)/m.exec(fs.readFileSync(OPENAI_ENV, 'utf8'))?.[1] ?? null; } catch { return null; } };
const CLOUD_TIMEOUT_MS = 90000;
async function cloud(audio) {
  const key = state.transcribe?.cloud === false ? null : cloudKey();
  if (!key) return null;
  const form = new FormData();
  form.append('model', state.transcribe?.cloudModel ?? 'gpt-transcribe');
  form.append('language', settings().language);
  for (const k of terms()) form.append('keywords[]', k);
  form.append('file', new Blob([audio], { type: 'audio/wav' }), 'take.wav');
  try {
    const r = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(CLOUD_TIMEOUT_MS) });
    if (!r.ok) { log('transcribe.cloud', { status: r.status }); return null; }
    const j = await r.json();
    return typeof j?.text === 'string' ? j.text : null;
  } catch (err) {
    log('transcribe.cloud', { error: err?.name ?? 'error' });
    return null;
  }
}
const corrections = () => { try { return parseCorrections(fs.readFileSync(path.join(PTT, 'corrections.txt'), 'utf8')); } catch { return []; } };
const MAX_BYTES = 16000 * 2 * 60 * 6; // six minutes of 16 kHz mono; the recorder stops at five
const TIMEOUT_MS = 180000;

// The one setting: state.json "transcribe": { model, language }.
const settings = () => ({ ...DEFAULTS, ...state.transcribe });
const binary = () => WHISPER.find((p) => fs.existsSync(p));

export function micStatus() {
  if ((cloudKey() && state.transcribe?.cloud !== false) || parakeetReady()) return { ready: true, note: '' };
  if (!binary()) return { ready: false, note: 'Local transcription is not installed: voice messages are off for now.' };
  if (!fs.existsSync(settings().model)) return { ready: false, note: 'The voice model is not installed yet: voice messages are off for now.' };
  return { ready: true, note: '' };
}

// Whisper marks what is not speech as [BLANK_AUDIO], (musica) and the like.
// On silence or noise it also invents the closing lines of subtitled videos: those are not his words.
const FILLER = /^(subtitles? by.*|.*amara\.org.*|thank(s| you)( so much)? for watching\.?|thank you\.?|you)$/i;
const clean = (out) => { const t = out.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim(); return FILLER.test(t) ? '' : t; };

// Only the plain wav our recorder makes: 16 kHz, mono, 16 bit PCM. The phone's bytes never reach a looser parser.
function plainWav(a) {
  if (a.length < 44 || a.toString('latin1', 0, 4) !== 'RIFF' || a.toString('latin1', 8, 16) !== 'WAVEfmt ' || a.toString('latin1', 36, 40) !== 'data') return false;
  return a.readUInt32LE(16) === 16 && a.readUInt16LE(20) === 1 && a.readUInt16LE(22) === 1 && a.readUInt32LE(24) === 16000 && a.readUInt16LE(34) === 16 && a.readUInt32LE(40) === a.length - 44;
}

// both: sherpa-onnx prints its result line on stderr in some builds, so the parakeet pass reads both streams.
function run(file, args, both = false) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { env: childEnv(), timeout: TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => (err ? reject(err) : resolve(both ? `${stdout}\n${stderr}` : stdout)));
  });
}

// One JSON line per file ({"lang": ..., "text": ...}); the vocabulary goes in as hotwords, beam search required.
async function parakeet(file, dir) {
  const hot = path.join(dir, `${randomUUID()}.hot`);
  fs.writeFileSync(hot, `${terms().filter((t) => !/[:/]/.test(t) && spells(t)).join('\n')}\n`, { mode: 0o600 });
  try {
    const out = await run(SHERPA_BIN, [`--encoder=${PARAKEET}/encoder.int8.onnx`, `--decoder=${PARAKEET}/decoder.int8.onnx`,
      `--joiner=${PARAKEET}/joiner.int8.onnx`, `--tokens=${PARAKEET}/tokens.txt`, '--model-type=nemo_transducer', '--num-threads=4',
      '--decoding-method=modified_beam_search', '--modeling-unit=bpe', `--bpe-vocab=${PARAKEET}/bpe.vocab`,
      `--hotwords-file=${hot}`, `--hotwords-score=${state.transcribe?.hotwordsScore ?? HOTWORDS_SCORE}`, file], true);
    const line = out.split('\n').find((l) => l.startsWith('{"lang"'));
    if (!line) throw Object.assign(new Error('no result'), { code: 'NORESULT' });
    return String(JSON.parse(line).text ?? '');
  } finally {
    fs.rmSync(hot, { force: true });
  }
}

export async function transcribe(bytes, dir) {
  const status = micStatus();
  if (!status.ready) return { ok: false, reason: 'missing', note: status.note };
  const audio = Buffer.from(bytes);
  if (audio.length > MAX_BYTES || !plainWav(audio)) return { ok: false, reason: 'audio' };
  const t0 = Date.now();
  const said = await cloud(audio);
  if (said !== null) {
    const text = clean(said) ? applyCorrections(clean(said), corrections()) : '';
    log('transcribe', { ok: true, cloud: true, empty: !text, ms: Date.now() - t0 });
    return text ? { ok: true, text } : { ok: false, reason: 'empty' };
  }
  const useWhisper = binary() && fs.existsSync(settings().model);
  if (!parakeetReady() && !useWhisper) return { ok: false, reason: 'failed' };
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${randomUUID()}.wav`);
  const started = Date.now();
  try {
    fs.writeFileSync(file, audio, { mode: 0o600 });
    let heard = null;
    if (parakeetReady() && audio.length <= PARAKEET_MAX_BYTES) {
      try { heard = clean(await parakeet(file, dir)); } catch (err) { log('transcribe.parakeet', { code: err?.code ?? null, killed: Boolean(err?.killed) }); }
    }
    const local = heard === null ? 'whisper' : 'parakeet';
    if (heard === null) {
      if (!useWhisper) return { ok: false, reason: 'failed' };
      const { model, language } = settings();
      heard = clean(await run(binary(), ['-m', model, '-l', language, '--prompt', vocab(), '-f', file, '-nt', '-np']));
    }
    const text = heard ? applyCorrections(heard, corrections()) : '';
    log('transcribe', { ok: true, local, empty: !text, ms: Date.now() - started });
    return text ? { ok: true, text } : { ok: false, reason: 'empty' };
  } catch (err) {
    log('transcribe', { ok: false, code: err?.code ?? null, killed: Boolean(err?.killed), ms: Date.now() - started });
    return { ok: false, reason: 'failed' };
  } finally {
    fs.rmSync(file, { force: true });
  }
}
