// The Plan panel's engine rows (bin/engine-usage). node test/usage-lines.test.mjs
import assert from 'node:assert/strict';
import { engineLines, engineMini, engineOut, renderUsageRows, claudePlanLine, glmLine, glmMeter, tighter } from '../src/renderer/usage-lines.js';

const now = Date.parse('2026-12-12T16:00:00Z');
const s = now / 1000;
const e = {
  codex: { at: s - 60, seats: [{ name: 'seat1', five: 0.27, week: 0.17, week_resets_at: s + 3600 }, { name: 'seat2', five: 0.01, week: 0.16, week_resets_at: s + 86400 }, { name: 'seat3', five: null, week: null }] },
  gemini: { until: s + 3600 },
  free: { main: { used: 765000, cap: 900000 }, small: { used: 950000, cap: 9500000 } },
  api: { spent_usd: 41.6, budget_usd: 198, cycle_end: '2027-01-07T00:00:00+00:00', exhausted: false },
};
const rows = engineLines(e, now);
assert.deepEqual(rows.map(([k]) => k), ['codex', 'codex', 'gemini', 'free', 'claude'], 'an unread seat is left out');
assert.match(rows[0][1], /^Codex 1 · 5 hours 27% · Week 17% · resets .*EST$/);
assert.notEqual(rows[0][1].split('resets ')[1], rows[1][1].split('resets ')[1]);
assert.match(claudePlanLine({ week: 0.6, weekResetsAt: now + 60e3 }, now), /Week 60% · resets .*EST$/);
assert.match(glmLine({ week: { pct: 0.2, resetsAt: now + 60e3 } }, now), /Week 20% · resets .*EST$/);
assert.match(engineLines({ codex: { seats: [{ five: 0.2, week: 1, week_resets_at: s + 3600 }] } }, now)[0][1], /Week 100% · resets /);
assert.match(engineLines({ codex: { seats: [{ five: 1, week: 0.85, week_resets_at: s + 3600 }] } }, now)[0][1], /5 hours 100% · Week 85% · resets /);
assert.match(engineLines({ codex: { seats: [{ name: 'seat2', week: 1, week_resets_at: s - 1 }] } }, now)[0][1], /^Codex 2 .*Week – · reset unavailable$/);
assert.match(rows[2][1], /^Gemini · out of quota, back /);
assert.equal(rows[3][1], 'OpenAI free · daily (UTC) · top models 85% · small 10%');
assert.match(rows[4][1], /^Claude API credit · \$42 of \$198 · monthly reset .*Jan [67].*EST$/);
assert.equal(engineLines({ gemini: { until: s - 1 } }, now)[0][1], 'Gemini · ready', 'a passed cooldown is ready');
assert.equal(engineLines({ gemini: { until: null } }, now)[0][1], 'Gemini · ready');
assert.match(engineLines({ codex: { at: s - 4 * 3600, seats: [{ five: 0.5, week: 0.5 }] } }, now)[0][1], /last reading$/);
assert.equal(engineLines({ api: { exhausted: true } }, now)[0][1], 'Claude API credit · used up · monthly');
assert.deepEqual(engineLines(null), [], 'nothing read: no rows, never zeros');
assert.deepEqual(engineLines({ codex: null, gemini: null, free: null, api: null }), []);
assert.match(engineMini(e, 'codex', now, 'seat2'), /^Codex 2 /);
assert.equal(engineMini(e, 'claude', now), null, 'the API credit never stands in for the plan');
const added = engineLines({
  gemini: { status: 'ready', observed_at: s, five: { remaining: 0.87, resets_at: s + 3600 }, week: { remaining: 0.25, resets_at: s + 10 * 3600 } },
  codex_student: { status: 'ready', remaining_credits: 2400, expires_at: s + 366 * 86400, balance_observed_at: s, expiry_estimated: true },
  perplexity: { status: 'ready', weekly_remaining_pct: 72, credits_remaining: 45, resets_at: new Date(now + 3600e3).toISOString(), active: true },
}, now);
assert.equal(added[0][0], 'codex-student');
assert.match(added[0][1], /^Codex Student · 2,400 credits left · expires about /);
assert.equal(added[0][3].href, 'https://chatgpt.com/settings/usage');
assert.match(added[1][1], /^Gemini · 5 hours 87% left · Week 25% left · resets .*EST$/);
assert.match(added[2][1], /^Perplexity Computer · working · 45 credits left · Week 72% left · resets .*EST$/);
const paced = engineLines({ perplexity: { status: 'ready', policy: 'in use', weekly_remaining_pct: 100, resets_at: null, credits_remaining: 3832.99,
  pace: { credits_daily_budget: 141.27, credits_spent_today: 122.47, tasks_due: 2, spend_by: new Date(now + 20 * 86400e3).toISOString() } } }, now)[0];
assert.match(paced[1], /^Perplexity Computer · in use · 3,833 credits left · balance down 122 today \(target 141 a day\) · 2 tasks due · spend by \w{3} \d+ · Week 100% left$/, 'pace, no reset until one appears');
assert.equal(paced[3].state, undefined);
assert.equal(engineLines({ perplexity: { status: 'ready', policy: 'hold: allowance and credits used up' } }, now)[0][3].state, 'wait');
assert.doesNotMatch(engineLines({ perplexity: { status: 'ready', weekly_only: true, research_ready: false } }, now)[0][1], /reserved/);
assert.equal(added[2][3].state, 'work');
assert.equal(added[2][3].href, 'https://www.perplexity.ai/account/usage');
assert.equal(engineMini({ codex_student: { status: 'unverified' } }, 'codex', now), null, 'student wallet never stands in for the chat seat');
assert.match(engineLines({ codex_student: { status: 'unverified' } }, now)[0][1], /balance unknown$/);
assert.equal(engineLines({ gemini: { status: 'unknown' } }, now)[0][1], 'Gemini · quota unknown');
assert.equal(engineOut({ gemini: { status: 'auth', until: s + 600 } }, 'gemini', null, now), false, 'sign-in is not a quota limit');
assert.doesNotMatch(engineLines({ perplexity: { status: 'ready', weekly_remaining_pct: 0, resets_at: new Date(now - 1000).toISOString() } }, now)[0][1], /0% left/);
// An engine known to be at its limit has its character asleep; an unknown reading never counts as out.
const glm = { five: { pct: 0.2 }, week: { pct: 1 }, at: now };
assert.equal(engineOut(e, 'codex'), false, 'no Codex window is full');
assert.equal(engineOut({ codex: { seats: [{ five: 1, week: 0.4 }] } }, 'codex'), true);
assert.equal(engineOut({ codex: { seats: [{ five: 0.5, week: 1 }] } }, 'codex'), true);
assert.equal(engineOut(e, 'codex'), false, 'a seat without a reading is not out');
assert.equal(engineOut(e, 'gemini', null, now), true, 'Gemini is resting');
assert.equal(engineOut({ gemini: { until: s - 1 } }, 'gemini', null, now), false);
assert.equal(engineOut({}, 'gemini'), false);
assert.equal(engineOut({ free: { main: { used: 900000, cap: 900000 }, small: { used: 10, cap: 10 } } }, 'free'), false, 'Free is never spent: the free net sits behind the day\'s tokens');
assert.equal(engineOut(e, 'api'), false);
assert.equal(engineOut({ api: { exhausted: true } }, 'api'), true);
assert.equal(engineOut(null, 'glm', glm), true, 'a spent GLM window');
assert.equal(engineOut(null, 'glm', { five: { pct: 0.9 } }), false);
assert.equal(engineOut(null, 'glm', null), false, 'unknown credits are never out');
assert.equal(engineOut(e, 'claude'), false, 'the Claude plan is read by HQ itself, not here');
// Each row carries its own flag: only the Codex seat whose window is full sleeps.
const flags = engineLines({ codex: { seats: [{ five: 1, week: 0.2 }, { five: 0.1, week: 0.3 }] }, gemini: { until: s + 60 }, free: e.free, api: e.api }, now).map((r) => r[2]);
assert.deepEqual(flags, [true, false, true, false, false]);
assert.deepEqual(engineLines({ codex: { seats: [{ five: 0.2, week: 0.3 }] }, gemini: { until: s - 1 } }, now).map((r) => r[2]), [false, false]);
assert.deepEqual(engineLines({ api: { exhausted: true } }, now)[0].slice(0, 1), ['claude']);
assert.equal(engineLines({ api: { exhausted: true } }, now)[0][2], true);
let updates = 0;
const pane = { dataset: {}, replaceChildren: () => { updates++; } };
renderUsageRows(pane, rows, (entries) => entries);
renderUsageRows(pane, engineLines(e, now), (entries) => entries);
assert.equal(updates, 1, 'an unchanged usage read keeps its current animation');
renderUsageRows(pane, engineLines(e, now + 3600e3), (entries) => entries);
assert.equal(updates, 2, 'a changed limit refreshes the sprite');
// The Mac's compact rows: the tighter window wins, unknown stays unknown, money past the budget reads used up.
assert.deepEqual(tighter(0.1, 0.48), { used: 0.48, win: 'wk' });
assert.deepEqual(tighter(1, 0.3), { used: 1, win: '5h' });
assert.deepEqual(tighter(null, undefined), { used: null, win: null });
assert.deepEqual(glmMeter({ five: { pct: 0 }, week: { pct: 1 } }), { name: 'GLM', used: 1, win: 'wk', value: '100%' });
const meters = Object.fromEntries(engineLines({
  codex: { seats: [{ name: 'seat1', five: 0.2, week: 0.5, five_resets_at: Date.now() / 1000 + 3600, week_resets_at: Date.now() / 1000 + 86400 }] },
  api: { spent_usd: 199.18, budget_usd: 198, cycle_end: '2099-01-01T00:00:00Z', exhausted: false },
}).map(([, , , d]) => [d.meter.name, d.meter]));
assert.deepEqual([meters['Codex 1'].used, meters['Codex 1'].win, meters['Codex 1'].value], [0.5, 'wk', '50%']);
assert.deepEqual([meters['API credit'].used, meters['API credit'].value], [1, 'used up']);
console.log('usage lines ok');

// The ends of a meter never mislead: a little used is <1%, nearly full is >99%, an overrun is 100% (plus "over" where measured).
{
  const lines = engineLines({ codex: { at: now / 1000, seats: [{ name: 'seat1', five: 0.004, week: 0.996 }, { name: 'seat2', five: 1.03, week: 0 }] },
    free: { main: { used: 1030000, cap: 1000000 }, small: { used: 0, cap: 10 } } }, now);
  assert.match(lines[0][1], /5 hours <1% · Week >99%/);
  assert.match(lines[1][1], /5 hours 100% · Week 0%/);
  assert.match(lines.at(-1)[1], /top models 100% \(3% over\) · small 0%$/);
  assert.match(engineLines({ gemini: { status: 'quota', until: (now - 60e3) / 1000 } }, now)[0][1], /checking quota/);
}

