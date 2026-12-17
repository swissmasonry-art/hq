// HQ keeps the status line's usage file current (cx, os_doctor and the 95% guards read it). node test/usage.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { shareUsage } from '../src/main/state.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-usage-'));
const file = path.join(dir, 'rate_limits.json');
const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const rows = () => fs.readFileSync(path.join(dir, 'rate_limits.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

// What the status line left: a stale week reading and an old five-hour window.
fs.writeFileSync(file, JSON.stringify({ five_hour: { used_percentage: 13, resets_at: 100 }, seven_day: { used_percentage: 80, resets_at: 500 }, updated_at: 1 }));

assert.equal(shareUsage({ seven_day: { utilization: 0.99, resetsAt: 500 } }, dir), true, 'a higher week reading is written');
assert.deepEqual(read().seven_day, { used_percentage: 99, resets_at: 500, observed_at: read().updated_at });
assert.deepEqual(read().five_hour, { used_percentage: 13, resets_at: 100 }, 'a window HQ did not hear keeps its value');
assert.equal((fs.statSync(file).mode & 0o777).toString(8), '600');
assert.equal(rows().at(-1).seven_day_pct, 99);

assert.equal(shareUsage({ seven_day: { utilization: 0.97, resetsAt: 500 } }, dir), false, 'lower in the same window: never goes back');
assert.equal(shareUsage({ seven_day: { utilization: 0.99, resetsAt: 500 } }, dir), false, 'same reading: nothing written');
assert.equal(rows().length, 1);

assert.equal(shareUsage({ seven_day: { utilization: 0.02, resetsAt: 900 } }, dir), true, 'a new week starts from its own reading');
assert.deepEqual(read().seven_day, { used_percentage: 2, resets_at: 900, observed_at: read().updated_at });
assert.equal(shareUsage({}, dir), false, 'no windows: nothing written');

fs.rmSync(dir, { recursive: true, force: true });
console.log('usage ok');
