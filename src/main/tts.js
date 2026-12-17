// HQ's voice: Kokoro (tts-worker.mjs) speaks sentence by sentence, the next one rendering while one plays.
// The window plays the audio through its analyser, so the rose moves with the real voice. `say` is the fallback.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { log } from './log.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const VOICES = ['af_heart', 'af_bella', 'af_nicole', 'am_michael', 'am_fenrir', 'bf_emma', 'bm_george'];
const DEFAULT_VOICE = 'af_heart'; // the top-rated Kokoro voice

let worker = null;
let ready = false;
let deps = null; // { emit, voice: () => name }
let gen = 0;      // a stop or a new reply makes every older sentence stale
let sayer = null;
const waiting = new Map(); // id -> resolve
let nextId = 1;

export async function initTts(given) {
  deps = given;
  const { utilityProcess } = await import('electron'); // loaded here, so plain-node tests can import this module
  const w = utilityProcess.fork(path.join(here, 'tts-worker.mjs'), [], { serviceName: 'HQ Voice', stdio: 'ignore' });
  worker = w;
  w.on('message', (m) => {
    if (m.type === 'ready') { ready = true; log('tts.ready'); return; }
    if (m.type === 'error') log('tts.error', { message: m.message });
    const done = waiting.get(m.id);
    waiting.delete(m.id);
    done?.(m.type === 'audio' ? m.wav : null);
  });
  w.on('exit', (code) => {
    if (worker !== w) return; // an old voice stopped by restartTts: the new one carries on
    ready = false; worker = null; log('tts.exit', { code }); for (const r of waiting.values()) r(null); waiting.clear();
  });
  w.postMessage({ type: 'init', cacheDir: given.cacheDir, voice: voiceName() });
}

// Doctor's one-click fix: a fresh voice process.
export async function restartTts() {
  const old = worker;
  worker = null;
  ready = false;
  for (const r of waiting.values()) r(null);
  waiting.clear();
  old?.kill();
  log('tts.restart');
  await initTts(deps);
}

const voiceName = () => (VOICES.includes(deps?.voice?.()) ? deps.voice() : DEFAULT_VOICE);
export const ttsReady = () => ready;
export const ttsLoading = () => Boolean(worker) && !ready;

// One sentence of audio as a WAV buffer, or null. The phone asks for these too.
export function renderSpeech(text) {
  if (!ready || !worker) return Promise.resolve(null);
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    worker.postMessage({ type: 'say', id, text: String(text).slice(0, 600), voice: voiceName() });
  });
}

// Sentences, with tiny ones joined to the next: Kokoro sounds better on whole phrases.
export function sentences(text) {
  const parts = String(text).match(/[^.!?…]+[.!?…]+["')\]]*\s*|[^.!?…]+$/g) ?? [];
  const out = [];
  for (const p of parts.map((s) => s.trim()).filter(Boolean)) {
    if (out.length && out.at(-1).length < 24) out[out.length - 1] += ` ${p}`;
    else out.push(p);
  }
  return out;
}

export function stopSpeech() {
  gen += 1;
  if (sayer) { sayer.kill(); sayer = null; }
  deps?.emit('speak:stop');
  deps?.emit('speak', false);
}

export async function speakText(text) {
  stopSpeech();
  const mine = gen;
  const list = sentences(text);
  if (!list.length) return;
  if (!ready) { fallbackSay(text, mine); return; }
  deps.emit('speak', true);
  let next = renderSpeech(list[0]);
  for (let i = 0; i < list.length; i++) {
    const audio = await next;
    if (mine !== gen) return;
    next = i + 1 < list.length ? renderSpeech(list[i + 1]) : null; // renders while this one plays
    if (audio) deps.emit('speak:audio', { seq: i, last: i === list.length - 1, wav: audio });
  }
}

// Before the model is loaded (first seconds after launch) or if it failed: the Mac voice, so nothing is lost.
function fallbackSay(text, mine) {
  const child = spawn('/usr/bin/say', ['-r', '185', '--', text], { stdio: 'ignore' });
  sayer = child;
  deps.emit('speak', true);
  child.on('exit', () => { if (sayer === child) { sayer = null; if (mine === gen) deps.emit('speak', false); } });
}
