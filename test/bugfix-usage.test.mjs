import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import { test } from 'node:test';
import { userData } from './tmp.mjs';

const dir = userData();
process.env.HOME = dir;
// HQ reads other engines' usage only where the OS's collector exists; the test fakes its run (execFile below).
fs.mkdirSync(path.join(dir, 'claude-os-v2/bin'), { recursive: true });
fs.writeFileSync(path.join(dir, 'claude-os-v2/bin/engine-usage'), '');
const pending = [];
const { claudeFull, engineUsage, loadState, recordUsage, shareUsage, usageView } = await import('../src/main/state.js');

test('weekly-only Claude updates do not renew an old five-hour reading', (t) => {
  loadState(dir);
  let now = Date.UTC(2026, 11, 16, 12);
  t.mock.method(Date, 'now', () => now);
  recordUsage(1, null);
  shareUsage({ five_hour: { utilization: 1 } }, dir);
  assert.equal(usageView(dir, now).five, 1);
  assert.equal(claudeFull(dir, now / 1000), true);
  now += 6 * 3600_000;
  recordUsage(null, 0.44);
  shareUsage({ seven_day: { utilization: 0.44, resetsAt: now / 1000 + 3600 } }, dir);
  assert.equal(usageView(dir, now).five, null);
  assert.equal(usageView(dir, now).week, 0.44);
  assert.equal(claudeFull(dir, now / 1000), false);
});

test('a five-hour reset expires only that Claude window', (t) => {
  loadState(dir);
  const now = Date.UTC(2026, 11, 17, 12);
  t.mock.method(Date, 'now', () => now);
  const fiveReset = now / 1000 + 60;
  recordUsage(1, 0.44, { five_hour: { resetsAt: fiveReset } });
  assert.equal(usageView(dir, now).fiveResetsAt, fiveReset * 1000);
  assert.equal(claudeFull(dir, now / 1000), true);
  assert.equal(usageView(dir, now + 60_000).five, null);
  assert.equal(usageView(dir, now + 60_000).week, 0.44);
  assert.equal(claudeFull(dir, fiveReset), false);
});

test('collector failure throttles retries without renewing a successful reading', (t) => {
  let now = Date.UTC(2026, 11, 16, 23, 58);
  t.mock.method(Date, 'now', () => now);
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  t.mock.method(childProcess, 'execFile', (_bin, _args, _options, done) => pending.push(done));
  syncBuiltinESMExports();
  assert.equal(engineUsage(now), null);
  const at = now / 1000;
  const snapshot = { at, free: { main: { used: 10 } }, api: { cycle_end: (now + 60_000) / 1000 }, perplexity: { active: true, pace: {} } };
  pending.shift()(null, JSON.stringify(snapshot));
  assert.deepEqual(engineUsage(now), snapshot);
  now += 6 * 60_000;
  assert.equal(engineUsage(now).free, null, 'UTC rollover invalidates the daily balance');
  assert.equal(engineUsage(now).api, null, 'the old API cycle ended');
  pending.shift()(new Error('timeout'));
  assert.equal(engineUsage(now).at, at);
  assert.equal(pending.length, 0, 'a failed attempt is throttled');
  now += 6 * 60_000;
  assert.equal(engineUsage(now), null, 'the successful snapshot expired');
  pending.shift()(null, 'not json');
  assert.equal(engineUsage(now), null);
});

test('a spent window stays spent until its reset, however old the reading', (t) => {
  loadState(dir);
  let now = Date.UTC(2026, 11, 20, 12);
  t.mock.method(Date, 'now', () => now);
  const empty = fs.mkdtempSync(path.join(dir, 'rates-'));
  recordUsage(null, 1, { seven_day: { resetsAt: now / 1000 + 2 * 86400 } });
  now += 25 * 3600_000;
  assert.equal(usageView(empty, now).week, 1);
  assert.equal(claudeFull(empty, now / 1000), true);
});

test('a reading saved by an older build (one shared `at`) still shows', async (t) => {
  loadState(dir);
  const now = Date.UTC(2026, 11, 21, 12);
  t.mock.method(Date, 'now', () => now);
  const { state } = await import('../src/main/state.js');
  state.usage = { five: 0.2, week: 0.5, at: now - 60_000 };
  const empty = fs.mkdtempSync(path.join(dir, 'rates-'));
  assert.equal(usageView(empty, now).five, 0.2);
  assert.equal(usageView(empty, now).week, 0.5);
});
