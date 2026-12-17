// Automations. Local jobs use no model, no credits and no plan.
// Only an "Ask HQ" job asks Claude, on his plan login, like a typed message.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BUSINESSES, readOpenItems } from './attention.js';
import { log } from './log.js';
import { dayKey, saveState, state, usageView } from './state.js';
import { pttActive } from './ptt.js';
import { doctorFix, runDoctor } from './doctor.js';
import { speakText, stopSpeech } from './tts.js';

const home = os.homedir();
const INBOX = path.join(home, 'HQ/_inbox');
const STOP_AT = 0.9; // a scheduled question never pushes the weekly plan past this
const LOG_MAX = 60;
const AT = /^([01]\d|2[0-3]):[0-5]\d$/;

const BUILT_IN = [
  { id: 'digest', name: 'Summary', at: '14:30', on: true, local: true },
  { id: 'doctor', name: 'Doctor', every: 360, on: true, local: true },
  { id: 'inbox', name: 'Inbox guard', every: 60, on: true, local: true },
];

let deps = null; // { engine, emit, notifyPlain }

export function isDue(r, now = new Date()) {
  if (!r.on) return false;
  if (r.every) return now.getTime() - (r.lastAt ?? 0) >= r.every * 60000;
  const [h, m] = r.at.split(':').map(Number);
  return r.lastDay !== dayKey(now) && now.getHours() * 60 + now.getMinutes() >= h * 60 + m;
}

// Spoken text only: a reply full of Markdown read aloud is noise.
export function plainSpeech(text, max = 700) {
  const flat = String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\S+/g, ' ')
    .replace(/[`*_#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf('. ') + 1, 200));
}

// The voice lives in tts.js (Kokoro); these keep their old names for engine.js and main.js.
export const stopSpeaking = () => stopSpeech();
// Never while he dictates: a reply, a summary or a ping spoken now would end up in his take.
export const speak = (text) => { const words = plainSpeech(text); if (words && !pttActive()) speakText(words); };

function digest() {
  const since = Date.now() - 86400000;
  const done = Object.values(state.runs).filter((r) => r.status === 'finita' && r.endedAt > since).map((r) => r.title);
  const waiting = deps.engine.waiting().filter((w) => !/^Finished/.test(w.reason)).map((w) => `${w.title}: ${w.reason}`);
  const open = readOpenItems().map((i) => `${i.bizName}: ${i.text}`);
  const { week } = usageView();
  const note = `Last 24 hours: ${done.length} finished, ${waiting.length} waiting for your yes, ${open.length} open.`;
  state.digest = { at: Date.now(), done, waiting, open, week };
  deps.notifyPlain('HQ · Summary', note);
  if (state.voice) speak(`Here's the summary. ${note}`);
  return { status: 'fatto', note };
}

// The Doctor (doctor.js): a fresh red check is announced once, when it appears, not every six hours.
async function doctor() {
  const report = await runDoctor(deps.doctorDeps());
  const prevRed = new Set((state.doctor?.checks ?? []).filter((c) => c.level === 'red' || c.ok === false).map((c) => c.id ?? c.name));
  const fresh = report.checks.filter((c) => c.level === 'red' && !prevRed.has(c.id));
  state.doctor = report;
  const count = (level) => report.checks.filter((c) => c.level === level).length;
  log('doctor', { green: count('green'), yellow: count('yellow'), red: count('red') });
  if (fresh.length) deps.notifyPlain('HQ · Doctor', fresh.map((c) => c.name).join(', '));
  if (count('red')) return { status: 'problemi', note: `${count('red')} red, ${count('yellow')} yellow` };
  return { status: 'fatto', note: count('yellow') ? `${count('yellow')} to look at` : 'All good' };
}

export async function doctorNow() {
  const r = state.routines.find((x) => x.id === 'doctor');
  if (r) await run(r);
  return state.doctor;
}

const fixing = new Set(); // one run of a fix at a time: a double click must not build twice
export async function fixNow(action) {
  if (fixing.has(action)) return { ok: false, note: 'Already on it.' };
  fixing.add(action);
  try {
    const res = await doctorFix(String(action), deps.doctorDeps());
    log('doctor.fix', { action: String(action).slice(0, 30), ok: res.ok });
    await doctorNow();
    return res;
  } finally {
    fixing.delete(action);
  }
}

function inbox() {
  let count = 0;
  try { count = fs.readdirSync(INBOX).filter((n) => !n.startsWith('.') && n !== 'attachments').length; } catch { /* no inbox: nothing to guard */ }
  const before = state.inboxCount ?? count;
  state.inboxCount = count;
  if (count > before) deps.notifyPlain('HQ · Inbox', `${count - before} new files with no home in HQ.`);
  return { status: 'fatto', note: `${count} files` };
}

function askRose(r) {
  const { week } = usageView();
  if ((week ?? 0) >= STOP_AT) return { status: 'saltata', note: 'Plan almost used up' };
  const res = deps.engine.send({ biz: r.biz, text: r.prompt, title: r.name, auto: true });
  return res.ok ? { status: 'partita', conv: res.id, biz: r.biz } : { status: 'saltata', note: 'Already running' };
}

const JOBS = { digest, doctor, inbox };

async function run(r) {
  const now = new Date();
  r.lastAt = now.getTime();
  r.lastDay = dayKey(now);
  let entry;
  try {
    entry = await (JOBS[r.id]?.() ?? askRose(r));
  } catch (err) {
    log('routine.error', { id: r.id, name: err?.name });
    entry = { status: 'errore', note: 'It did not work' };
  }
  state.routineLog.unshift({ id: r.id, name: r.name, at: now.getTime(), ...entry });
  state.routineLog.length = Math.min(state.routineLog.length, LOG_MAX);
  saveState();
  log('routine.run', { id: r.local ? r.id : 'ask', status: entry.status });
  deps.emit('auto:changed');
}

function tick() {
  for (const r of state.routines) if (isDue(r)) run(r);
}

export function initRoutines(given) {
  deps = given;
  for (const b of BUILT_IN) if (!state.routines.some((r) => r.id === b.id)) state.routines.push({ ...b });
  const doc = state.routines.find((r) => r.id === 'doctor');
  if (doc?.name === 'Health check') doc.name = 'Doctor';
  // Tests drive the jobs by hand: nothing may talk or notify by itself during a run.
  if (process.env.HQ_TEST_USERDATA || process.env.ROSE_TEST_USERDATA) return;
  setTimeout(tick, 5000);
  setInterval(tick, 30000);
}

export function routinesView() {
  return {
    routines: state.routines.map(({ id, name, at, every, on, local, biz, prompt, lastAt }) => ({ id, name, at, every, on, local: Boolean(local), biz, prompt, lastAt })),
    log: state.routineLog.slice(0, 15).map((e) => {
      const r = e.conv ? state.runs[e.conv] : null;
      return { ...e, status: r?.status ?? e.status, ms: r?.ms, tokens: r?.tokens };
    }),
    digest: state.digest,
    doctor: state.doctor,
    failed: (state.servers ?? []).filter((s) => s.status === 'failed').map((s) => s.name),
  };
}

export function setRoutine(id, patch = {}) {
  const r = state.routines.find((x) => x.id === id);
  if (!r) return;
  if (typeof patch.on === 'boolean') r.on = patch.on;
  if (r.at && AT.test(patch.at ?? '')) {
    r.at = patch.at;
    if (isDue(r)) r.lastDay = dayKey(); // a time already gone today starts tomorrow, not now
  }
  saveState();
}

export function addRoutine({ name, at, biz, prompt } = {}) {
  const title = String(name ?? '').trim().slice(0, 60);
  const text = String(prompt ?? '').trim().slice(0, 4000);
  if (!title || !text || !AT.test(at ?? '') || !BUSINESSES[biz]) return { ok: false };
  const r = { id: randomUUID(), name: title, at, biz, prompt: text, on: true };
  if (isDue(r)) r.lastDay = dayKey();
  state.routines.push(r);
  saveState();
  return { ok: true };
}

export function removeRoutine(id) {
  const at = state.routines.findIndex((r) => r.id === id && !r.local);
  if (at >= 0) { state.routines.splice(at, 1); saveState(); }
}

export async function runNow(id) {
  const r = state.routines.find((x) => x.id === id);
  if (r) await run(r);
}
