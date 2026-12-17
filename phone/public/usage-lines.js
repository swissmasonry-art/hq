// Desktop and phone Plan rows from bin/engine-usage. Unknown balances never render as zero.
// Never 0% for a little used or 100% for nearly full: the ends say <1% and >99%; past 100% reads as 100%.
const pct = (v) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '–';
  const n = Math.round(Math.max(0, Math.min(1, v)) * 100);
  return v > 0 && n === 0 ? '<1%' : v < 1 && n === 100 ? '>99%' : `${n}%`;
};
const at = (ms, opts) => new Date(ms).toLocaleString('en-US', opts);
const datetime = (ms) => at(ms, {
  timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});
const epochMs = (t) => typeof t === 'string' ? Date.parse(t) : typeof t === 'number' ? t * 1000 : NaN;
export const weeklyReset = (t, now = Date.now()) => t > now ? `resets ${datetime(t)}` : 'reset unavailable';
const weekly = (value, t, now) => `Week ${value} · ${weeklyReset(t, now)}`;
const present = (t, now) => !Number.isFinite(t) || t > now;
// The Mac's compact Plan row: one meter per engine. It shows the tighter of its windows, so a spent 5-hour window
// never hides behind a quiet week. used is 0..1 or null (unknown never draws as empty).
const frac = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null);
export function tighter(five, week) {
  const f = frac(five), w = frac(week);
  if (f == null && w == null) return { used: null, win: null };
  return (f ?? -1) > (w ?? -1) ? { used: f, win: '5h' } : { used: w, win: 'wk' };
}
const meter = (name, m, value) => ({ name, used: m.used, win: m.win, value: value ?? (m.used == null ? '–' : pct(m.used)) });
const short = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(Math.round(n)));

export const glmMeter = (g) => meter('GLM', tighter(g?.five?.pct, g?.week?.pct));

export function glmLine(g, now = Date.now()) {
  return `5 hours ${pct(g?.five?.pct)} · ${weekly(pct(g?.week?.pct), g?.week?.resetsAt, now)}`;
}

export function claudePlanLine(u, now = Date.now()) {
  return `5 hours ${pct(u?.five)} · ${weekly(pct(u?.week), u?.weekResetsAt, now)}`;
}
const count = (n) => n.toLocaleString('en-US');
const measured = (n) => Number.isFinite(n) && n >= 0;
const OLD_MS = 3 * 3600 * 1000;
const full = (v) => typeof v === 'number' && v >= 1;

function geminiLine(g, now) {
  const until = g.until * 1000;
  const windows = [['5 hours', g.five], ['Week', g.week]]
    .filter(([, w]) => measured(w?.remaining) && w.remaining <= 1 && (!w.resets_at || w.resets_at * 1000 > now))
    .map(([name, w]) => name === 'Week'
      ? weekly(`${pct(w.remaining)} left`, epochMs(w.resets_at), now) : `${name} ${pct(w.remaining)} left`);
  const retry = until > now ? datetime(until) : null;
  const sleeping = (g.status === 'quota' || !g.status) && Boolean(retry);
  const left = (w) => (measured(w?.remaining) && w.remaining <= 1 && (!w.resets_at || w.resets_at * 1000 > now) ? 1 - w.remaining : null);
  const m = sleeping ? { used: 1, win: null } : tighter(left(g.five), left(g.week));
  const gauge = { meter: meter('Gemini', m, sleeping ? 'resting' : g.status === 'auth' ? 'sign in' : g.status === 'off' ? 'off' : undefined) };
  if (!g.status) return ['gemini', retry ? `Gemini · out of quota, back ${retry}` : 'Gemini · ready', sleeping, gauge];
  const status = {
    off: 'disabled', auth: 'sign in required', quota: retry ? `quota limit until ${retry}` : 'checking quota',
    retry: retry ? `retry after ${retry}` : 'retry available',
    ready: windows.length ? null : 'available · quota unknown', unknown: 'quota unknown',
  }[g.status];
  const state = g.status === 'auth' ? 'wait' : g.status === 'retry' ? 'think' : undefined;
  return ['gemini', ['Gemini', status, ...windows].filter(Boolean).join(' · '), sleeping, { state, ...gauge }];
}

function studentLine(s, now) {
  const expires = measured(s.expires_at) && s.expires_at > 0 ? s.expires_at * 1000 : null;
  const expired = s.status === 'expired' || (expires !== null && expires <= now);
  const recent = measured(s.balance_observed_at) && now - s.balance_observed_at * 1000 <= OLD_MS;
  const balance = measured(s.remaining_credits) ? `${count(s.remaining_credits)} credits left${recent ? '' : ' (last reading)'}` : 'balance unknown';
  const status = { needs_sign_in: 'sign in required', limited: 'at its limit', unverified: 'account unverified' }[s.status];
  const date = expires && !expired ? `expires ${s.expiry_estimated ? 'about ' : ''}${at(expires, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}` : null;
  const runs = measured(s.local_runs) && s.local_runs > 0 ? `${count(s.local_runs)} HQ ${s.local_runs === 1 ? 'run' : 'runs'}` : null;
  const detail = expired ? ['expired'] : [status, balance, date, runs];
  const granted = measured(s.granted_credits) && s.granted_credits > 0 ? s.granted_credits : null;
  const spent = expired ? 1 : granted && measured(s.remaining_credits) ? 1 - s.remaining_credits / granted : null;
  return ['codex-student', ['Codex Student', ...detail].filter(Boolean).join(' · '), expired || s.status === 'limited', {
    href: 'https://chatgpt.com/settings/usage', label: 'Codex Student usage', state: s.status === 'needs_sign_in' ? 'wait' : undefined,
    meter: meter('Student', { used: frac(spent), win: null }, expired ? 'expired' : measured(s.remaining_credits) ? `${short(s.remaining_credits)} left` : '–'),
  }];
}

// Policy, credits left, today's pace from bin/engine-usage, and the week once Perplexity shows a reset.
export function perplexityLine(p, now = Date.now()) {
  const remaining = p.weekly_remaining_pct;
  const used = p.weekly_used_pct;
  const until = epochMs(p.resets_at);
  const valid = p.status !== 'unknown' && !p.stale && present(until, now);
  const percent = !valid || p.status === 'not_connected' ? null : measured(remaining) && remaining <= 100 ? remaining : measured(used) && used <= 100 ? 100 - used : null;
  const status = {
    not_connected: 'connect account', unknown: 'allowance unknown',
    ready: p.policy ?? (percent === null ? 'available · allowance unknown' : null),
    limited: valid ? 'weekly limit reached' : 'checking renewed allowance',
  }[p.status] ?? null;
  const round = (n) => count(Math.round(n));
  const credits = measured(p.credits_remaining) && !p.stale ? `${round(p.credits_remaining)} credits left` : null;
  const pace = (!p.stale && p.pace) || {};
  const spendBy = epochMs(pace.spend_by);
  const today = measured(pace.credits_spent_today) && measured(pace.credits_daily_budget)
    ? `balance down ${round(pace.credits_spent_today)} today (target ${round(pace.credits_daily_budget)} a day)` : null;
  const due = measured(pace.tasks_due) ? `${pace.tasks_due} ${pace.tasks_due === 1 ? 'task' : 'tasks'} due` : null;
  const by = spendBy > now ? `spend by ${at(spendBy, { month: 'short', day: 'numeric', timeZone: 'America/New_York' })}` : null;
  const week = percent === null ? null : `Week ${Math.round(percent)}% left${until > now ? ` · ${weeklyReset(until, now)}` : ''}`;
  const limited = p.status === 'limited' && valid;
  const state = p.active ? 'work' : limited ? 'sleep' : p.status === 'not_connected' || /^hold/.test(p.policy ?? '') ? 'wait' : undefined;
  return ['perplexity', ['Perplexity Computer', p.active ? 'working' : null, status, credits, today, due, by, week]
    .filter(Boolean).join(' · '), limited, {
    href: 'https://www.perplexity.ai/account/usage', label: 'Perplexity usage', state,
    meter: meter('Perplexity', limited ? { used: 1, win: 'wk' } : { used: percent === null ? null : 1 - percent / 100, win: percent === null ? null : 'wk' },
      percent === null && credits ? `${short(p.credits_remaining)} cr` : undefined),
  }];
}

function localFleetLine(loc) {
  if (!loc?.configured) return null;
  const sel = loc.selected;
  const status = loc.ready && sel
    ? `${sel.label} (${sel.role}) · ${sel.shortModel} · ${sel.capability}`
    : loc.why || 'No local host reachable';
  const loaded = sel?.loaded?.length ? `loaded: ${sel.loaded.join(', ')}` : null;
  const state = sel?.loaded?.length ? 'work' : !loc.ready ? 'wait' : undefined;
  return ['local', ['Local fleet', status, loaded].filter(Boolean).join(' · '), !loc.ready, {
    label: 'Local fleet status', state, meter: meter('Local', { used: null, win: null }, loc.ready && sel ? sel.label : 'offline'),
  }];
}

export function engineLines(e, now = Date.now()) {
  if (!e) return [];
  const rows = [];
  const seats = (e.codex?.seats ?? []).filter((s) => s.five != null || s.week != null);
  const old = e.codex?.at && now - e.codex.at * 1000 > OLD_MS;
  seats.forEach((s, i) => {
    const name = /^seat(\d+)$/.exec(s.name)?.[1] ?? (seats.length > 1 ? i + 1 : null);
    const reset = epochMs(s.week_resets_at);
    const five = present(epochMs(s.five_resets_at), now) ? s.five : null;
    const week = present(reset, now) ? s.week : null;
    const label = `Codex${name ? ` ${name}` : ''}`;
    rows.push(['codex', `${label} · 5 hours ${pct(five)} · ${weekly(pct(week), reset, now)}${old ? ' · last reading' : ''}`,
      !old && (full(five) || full(week)), { seat: s.name, meter: meter(label, tighter(five, week)) }]);
  });
  if (e.codex_student) rows.push(studentLine(e.codex_student, now));
  if (e.gemini) rows.push(geminiLine(e.gemini, now));
  if (e.perplexity) rows.push(perplexityLine(e.perplexity, now));
  if (e.local) {
    const locRow = localFleetLine(e.local);
    if (locRow) rows.push(locRow);
  }
  if (e.flow) {
    const f = e.flow;
    const parts = [
      measured(f.total) ? `${count(f.total)} credits left` : 'credits unknown',
      'daily and monthly credits',
      f.resets_label ? f.resets_label + ' (Flow time)' : 'reset time unavailable',
      f.observed_at && now - f.observed_at * 1000 > OLD_MS ? 'last reading' : null,
    ];
    rows.push(['gemini', ['Google Flow', ...parts].filter(Boolean).join(' · '), false, { meter: meter('Flow', { used: null, win: null }, measured(f.total) ? `${short(f.total)} cr` : '–') }]);
  }
  if (e.free) {
    const ratio = (g) => measured(g?.used) && g?.cap > 0 ? g.used / g.cap : null;
    const top = ratio(e.free.main);
    const over = (r) => (r > 1 ? ` (${Math.round((r - 1) * 100)}% over)` : '');
    rows.push(['free', `OpenAI free · daily (UTC) · top models ${pct(top)}${over(top)} · small ${pct(ratio(e.free.small))}${over(ratio(e.free.small))}`, false, { meter: meter('OpenAI free', { used: frac(top), win: top == null ? null : 'day' }) }]);
  }
  if (e.api) {
    const reset = epochMs(e.api.cycle_end);
    // Spent past the budget (it keeps a small reserve) is used up too, not "$199 of $198".
    const gone = Boolean(e.api.exhausted) || (measured(e.api.spent_usd) && e.api.budget_usd > 0 && e.api.spent_usd >= e.api.budget_usd);
    const used = gone ? `used up${measured(e.api.spent_usd) ? ` ($${Math.round(e.api.spent_usd)} spent)` : ''}` : `$${Math.round(e.api.spent_usd)} of $${Math.round(e.api.budget_usd)}`;
    const share = e.api.budget_usd > 0 && measured(e.api.spent_usd) ? e.api.spent_usd / e.api.budget_usd : null;
    rows.push(['claude', `Claude API credit · ${used} · monthly${reset > now ? ` reset ${datetime(reset)}` : ''}`, gone, {
      meter: meter('API credit', { used: gone ? 1 : frac(share), win: null }, gone ? 'used up' : measured(e.api.spent_usd) ? `$${Math.round(e.api.budget_usd - e.api.spent_usd)} left` : '–'),
    }]);
  }
  return rows;
}

// Whether an engine is known to be at its limit right now, so its character sleeps: a Codex window full, Gemini
// resting, a GLM window spent, the API credit used up. An unknown reading is never out.
export function engineOut(e, engine, glm = null, now = Date.now()) {
  if (engine === 'codex') {
    const seats = engineLines({ codex: e?.codex }, now);
    return seats.length > 0 && seats.every(([, , out]) => out);
  }
  if (engine === 'gemini') return Boolean(e?.gemini && geminiLine(e.gemini, now)[2]);
  if (engine === 'perplexity') return Boolean(e?.perplexity && perplexityLine(e.perplexity, now)[2]);
  if (engine === 'api') return Boolean(e?.api?.exhausted);
  if (engine === 'glm') return [glm?.five?.pct, glm?.week?.pct].some(full);
  return false;
}

// The short line beside the composer for a chat on this engine, or null when there is nothing to say.
export function engineMini(e, engine, now = Date.now(), seat = null) {
  const rows = engineLines(e, now).filter(([k, t]) => k === engine
    && !t.startsWith('Claude API') && !t.startsWith('Google Flow'));
  return (rows.find(([, , , details]) => seat && details?.seat === seat) ?? rows[0])?.[1] ?? null;
}

// The URLs belong to HQ, not the provider payload that gets relayed to the phone.
export function usageLink(details) {
  if (!details?.href) return null;
  const link = document.createElement('a');
  link.className = 'usage-link';
  link.href = details.href;
  link.dataset.external = '1';
  link.textContent = 'Usage';
  link.setAttribute('aria-label', details.label);
  return link;
}

// Keep the animated DOM in place when a chat refresh returns the same usage.
export function renderUsageRows(container, rows, draw) {
  const key = JSON.stringify(rows);
  if (container.dataset.usageKey === key) return;
  container.replaceChildren(...draw(rows));
  container.dataset.usageKey = key;
}
