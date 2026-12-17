// state.json in userData: voice, last room, engine, usage readings, run records.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { childEnv, OS_ROOT } from './env.js';
import { log } from './log.js';

const DEFAULTS = {
  voice: true,
  motion: 'full', // 'full' = HQ animates even with the Mac's Reduce Motion on; 'system' = follow the Mac
  business: 'home', // the folder a new chat opens in: Home (~) or an HQ room
  engine: 'claude', // claude (plan) | free (OmniRoute loopback, $0) | codex (ChatGPT plan) | glm (Z.ai plan, in Claude Code)
  tabs: [],         // open chats in the tab strip: [{ id, biz }]
  usage: null,      // { five, fiveAt, fiveResetsAt, week, weekAt, weekResetsAt }
  dayBase: null,    // { date, week }: first weekly reading of the calendar day
  effort: null,     // low..xhigh once he picks one (never max); until then his settings decide
  model: null,      // tier alias once he picks one; until then his settings.json decides
  perm: 'full',     // 'full' = like his terminal (bypass), 'default' = Cards, 'auto' = safe allowlist
  pins: {},         // convId -> true
  archived: {},     // convId -> true: hidden from the list, never deleted
  commands: [],     // slash commands and skills seen at the last start
  servers: [],      // connectors seen at the last start
  routines: [],     // Routines, see routines.js
  phone: { on: false, secret: null }, // pairing code stays in this file, on this Mac
  routineLog: [],   // newest first
  digest: null,
  doctor: null,
  transcribe: null, // { model, language } for voice messages; defaults in transcribe.js
  runs: {},         // convId -> { biz, title, status, startedAt, endedAt, reason, seen }
};

let file = null;
let backupError = null;
export const state = structuredClone(DEFAULTS);

export function loadState(dir) {
  file = path.join(dir, 'state.json');
  backupError = null;
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, structuredClone(DEFAULTS));
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Invalid state');
    Object.assign(state, saved);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      log('state.unreadable', { code: err.code || err.name });
      try {
        fs.renameSync(file, `${file}.unreadable-${Date.now()}`);
      } catch (backup) {
        backupError = backup;
        log('state.backup-error', { code: backup.code });
      }
    }
  }
  return state;
}

// A record that is the only way back to its chat (a Gemini thread lives nowhere else, a Codex thread hangs off the
// record) is never pruned: only chats a Claude session lists again by its own id are (same rule as engine.js threadOf).
const prunable = (id, r) => !r.gem && !r.perplexityItems?.length && !r.localItems?.length && !r.freeItems?.length && r.status !== 'in_corso' && !r.chain?.hops?.length && !(r.failover?.hops?.length > 1 || r.failover?.paused || r.failover?.rundown) && !(r.thread && (r.thread !== id || r.engine === 'codex' || r.segments?.some((s) => s.engine === 'codex')));

export function saveState() {
  if (backupError) throw backupError;
  const ids = Object.keys(state.runs).filter((id) => prunable(id, state.runs[id]));
  const runs = { ...state.runs };
  ids.sort((a, b) => (runs[a].startedAt || 0) - (runs[b].startedAt || 0));
  const expired = ids.slice(0, Math.max(0, ids.length - 200));
  for (const id of expired) delete runs[id];
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ ...state, runs }, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, file);
  for (const id of expired) delete state.runs[id];
}

export function dayKey(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function recordUsage(five, week, windows = {}) {
  const now = Date.now();
  const today = dayKey(new Date(now));
  const u = state.usage ??= {};
  if (five != null) Object.assign(u, { five, fiveAt: now, fiveResetsAt: windows.five_hour?.resetsAt ?? null });
  if (week != null) Object.assign(u, { week, weekAt: now, weekResetsAt: windows.seven_day?.resetsAt ?? null });
  // Lower than the base means the weekly counter was reset: count today from here.
  if (week != null && (state.dayBase?.date !== today || week < state.dayBase.week)) state.dayBase = { date: today, week };
  saveState();
}

// The terminal status line's usage file: cx, os_doctor and the automations' 95% guard read it, and HQ chats
// never run the status line, so HQ keeps it current too (same shape; a row in the ledger when a window moves).
const RATE_DIR = path.join(os.homedir(), '.claude/state');
const RATE_WINDOWS = ['five_hour', 'seven_day'];
export function shareUsage(windows, dir = RATE_DIR) {
  const file = path.join(dir, 'rate_limits.json');
  try {
    let prev = {};
    try { prev = JSON.parse(fs.readFileSync(file, 'utf8')) ?? {}; } catch { /* first reading */ }
    const fresh = {};
    for (const k of RATE_WINDOWS) {
      const w = windows?.[k];
      if (typeof w?.utilization === 'number') fresh[k] = { used_percentage: Math.round(w.utilization * 100), resets_at: w.resetsAt ?? null };
    }
    const moved = Object.keys(fresh).filter((k) => {
      const p = prev[k] ?? {};
      return (fresh[k].resets_at ?? 0) > (p.resets_at ?? 0) || (fresh[k].resets_at === p.resets_at && fresh[k].used_percentage > (p.used_percentage ?? -1));
    });
    if (!moved.length) return false;
    const observed_at = Math.floor(Date.now() / 1000);
    const out = { ...prev, ...Object.fromEntries(moved.map((k) => [k, { ...fresh[k], observed_at }])), updated_at: observed_at };
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${file}.hq-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(out), { mode: 0o600 });
    fs.renameSync(tmp, file);
    const row = { ts: out.updated_at };
    for (const k of RATE_WINDOWS) Object.assign(row, { [`${k}_pct`]: out[k]?.used_percentage ?? null, [`${k}_resets_at`]: out[k]?.resets_at ?? null });
    fs.appendFileSync(path.join(dir, 'rate_limits.jsonl'), `${JSON.stringify(row)}\n`, { mode: 0o600 });
    return true;
  } catch (err) {
    log('usage.share.error', { name: err?.name, code: err?.code });
    return false;
  }
}

// Display and routing use the same windows. A legacy shared reading without a reset or its own
// timestamp has no reliable age because the terminal can update just the other window.
export function claudeFull(dir = RATE_DIR, now = Date.now() / 1000) {
  const { five, week } = usageView(dir, now * 1000);
  return five >= 1 || week >= 1;
}

export function usageView(dir = RATE_DIR, now = Date.now()) {
  const u = state.usage;
  const base = state.dayBase?.date === dayKey(new Date(now)) ? state.dayBase.week : null;
  let rates;
  try { rates = JSON.parse(fs.readFileSync(path.join(dir, 'rate_limits.json'), 'utf8')); } catch { /* no plan reading */ }
  const window = (local, key, hours) => {
    const w = rates?.[key];
    const sharedReset = Number.isFinite(w?.resets_at) ? w.resets_at * 1000 : null;
    const sharedAt = (w?.observed_at ?? (sharedReset !== null ? rates?.updated_at : null)) * 1000;
    const localAt = u?.[`${local}At`] ?? u?.at; // `at`: one shared time, as builds before 2026-12-16 saved it
    const localReset = u?.[`${local}ResetsAt`] * 1000 || null;
    // Usage only grows inside a window, so a reading whose reset is still ahead stays true (as a floor) until that
    // reset, however old: a spent week keeps Claude out of failover. Without a reset it counts only while recent.
    const live = (at, reset) => at > 0 && (reset !== null ? reset > now : now - at <= hours * 3600_000);
    if (Number.isFinite(w?.used_percentage) && live(sharedAt, sharedReset)) {
      return [w.used_percentage / 100, sharedReset, sharedAt];
    }
    if (Number.isFinite(u?.[local]) && live(localAt, localReset)
        && (sharedReset === null || sharedReset > now || localAt > sharedReset)) {
      return [u[local], localReset, localAt];
    }
    return [null, null, 0];
  };
  const [five, fiveResetsAt, fiveAt] = window('five', 'five_hour', 5);
  const [week, weekResetsAt, weekAt] = window('week', 'seven_day', 24);
  return {
    five, week, fiveResetsAt, weekResetsAt,
    at: Math.max(fiveAt, weekAt) || null,
    todayPct: week != null && u?.week === week && base != null ? Math.max(0, (week - base) * 100) : null,
  };
}

// GLM's two credit windows, from core/glm.py's cache (the OS refreshes it; HQ never calls Z.ai). A missing, unreadable
// or old file, or a window whose reset has passed, is unknown (null), never zero. Claude's numbers never land here.
export const GLM_QUOTA = path.join(os.homedir(), 'claude-os-v2/state/glm_quota.json');
const GLM_STALE_MS = 6 * 3600 * 1000;
export function glmUsage(file = GLM_QUOTA, now = Date.now()) {
  let q;
  try { q = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  const at = Number(q?.observed_at) * 1000;
  if (!(at > now - GLM_STALE_MS)) return null;
  const win = (w) => (typeof w?.used_pct === 'number' && (!w.resets_at || w.resets_at * 1000 > now) ? { pct: w.used_pct / 100, resetsAt: w.resets_at ? w.resets_at * 1000 : null } : null);
  const five = win(q.five_hour);
  const week = win(q.week);
  return five || week ? { five, week, at } : null;
}

// Every other engine's limit (Codex seats, Gemini cooldown, free daily tokens, the Claude API credit), from the OS's
// bin/engine-usage: zero tokens, ~0.4 s CPU. The last answer is returned at once; an older one than ENGINES_MS starts
// one background read (never two), so the panel never waits and nothing runs while nobody asks.
const ENGINE_USAGE = path.join(OS_ROOT, 'bin/engine-usage');
const ENGINES_MS = 5 * 60 * 1000;
let engines = null;
let enginesAt = 0;
let enginesAttemptedAt = -Infinity;
const paceDay = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', dateStyle: 'short' });
let enginesBusy = false;
let enginesRevision = 0;
export function invalidateGeminiUsage() {
  if (engines) engines = { ...engines, gemini: null };
  enginesAttemptedAt = -Infinity;
  enginesRevision++;
}
export function geminiQuotaBlocks(now = Date.now()) {
  const g = engines?.gemini;
  return Boolean(g?.status === 'quota' && g.observed_at * 1000 > now - 10 * 60 * 1000 && g.until * 1000 > now);
}
export function engineUsage(now = Date.now()) {
  if (!enginesBusy && now - enginesAttemptedAt > ENGINES_MS && fs.existsSync(ENGINE_USAGE)) {
    enginesBusy = true;
    const revision = enginesRevision;
    execFile('python3', [ENGINE_USAGE], { env: childEnv(), timeout: 20000 }, (err, out) => {
      enginesBusy = false;
      if (revision !== enginesRevision) return;
      enginesAttemptedAt = Date.now();
      try {
        if (err) return;
        const reading = JSON.parse(out);
        if (!reading || typeof reading !== 'object' || Array.isArray(reading)) return;
        engines = reading;
        const reportedAt = reading.at * 1000;
        enginesAt = reportedAt > 0 && reportedAt <= enginesAttemptedAt ? reportedAt : enginesAttemptedAt;
      } catch { /* keep the last reading */ }
    });
  }
  if (!engines || now - enginesAt > ENGINES_MS * 2) return null;
  const sameUtcDay = new Date(now).toISOString().slice(0, 10) === new Date(enginesAt).toISOString().slice(0, 10);
  const cycle = engines.api?.cycle_end;
  const cycleEnd = typeof cycle === 'number' ? cycle * 1000 : Date.parse(cycle);
  const p = engines.perplexity;
  const stale = Number.isFinite(p?.observed_at) && now - p.observed_at * 1000 > 90 * 60_000;
  const oldPace = p?.pace && paceDay.format(now) !== paceDay.format(enginesAt);
  return {
    ...engines,
    ...(!sameUtcDay ? { free: null, groq: null } : {}),
    ...(cycleEnd <= now ? { api: null } : {}),
    ...(stale ? { perplexity: { ...p, status: 'unknown', stale: true, pace: null } }
      : oldPace ? { perplexity: { ...p, pace: null } } : {}),
  };
}

export function codexSeat(usage = engineUsage()) {
  const seats = usage?.codex?.seats ?? [];
  const now = Date.now() / 1000;
  const full = (s) => (s?.five >= 1 && (!s.five_resets_at || s.five_resets_at > now))
    || (s?.week >= 1 && (!s.week_resets_at || s.week_resets_at > now));
  const first = seats.find((s) => s.name === 'seat1');
  const second = seats.find((s) => s.name === 'seat2');
  return full(first) && second && !full(second) && fs.existsSync(path.join(os.homedir(), '.codex-seat2/auth.json')) ? 'seat2' : 'seat1';
}
