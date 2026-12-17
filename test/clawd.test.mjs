import assert from 'node:assert/strict';
import { pickClawdAct } from '../src/renderer/clawd-center.js';
import { SPRITES } from '../src/renderer/sprites.js';

const picks = new Map();
let last;
let seed = 7;
const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
for (let i = 0; i < 1000; i++) {
  const next = pickClawdAct(last, false, random);
  assert.notEqual(next, last, 'idle tricks never repeat immediately');
  assert.equal(pickClawdAct(last, true, random), 'idle');
  const sprite = SPRITES[`clawd-${next}`];
  assert.ok(sprite?.frames.length > 1, `missing animation for ${next}`);
  assert.ok(sprite.frames.every((rows) => {
    const size = rows.length;
    return (size === 16 || size === 24) && rows.every((row) => row.length === size);
  }), `invalid frame for ${next}`);
  picks.set(next, (picks.get(next) ?? 0) + 1);
  last = next;
}
assert.ok(picks.size >= 12, 'at least twelve idle tricks are reachable');
//  2026-12-15: completely random, so no trick is favored: every count sits near the mean.
{
  const mean = 1000 / picks.size;
  for (const [name, n] of picks) assert.ok(n > mean * 0.4 && n < mean * 1.8, `${name} drawn ${n} times (mean ${mean.toFixed(1)})`);
}
// Every engine at work: a uniform draw over its whole cast, never the same act twice in a row, all of it reachable.
{
  const { CAST, pickAct } = await import('../src/renderer/sprites.js');
  for (const engine of Object.keys(CAST)) {
    const acts = CAST[engine].acts;
    assert.equal(new Set(acts).size, acts.length, `${engine}: an act listed twice would be favored`);
    const seen = new Map();
    let prev;
    for (let i = 0; i < 400 * acts.length; i++) {
      const id = pickAct(engine, prev, random);
      assert.ok(SPRITES[id], `${engine}: ${id} has no sprite`);
      assert.notEqual(id, prev, `${engine}: repeated ${id}`);
      seen.set(id, (seen.get(id) ?? 0) + 1);
      prev = id;
    }
    assert.equal(seen.size, acts.length, `${engine}: only ${seen.size} of ${acts.length} acts reached`);
    assert.ok(acts.includes(CAST[engine].work) && acts.includes(CAST[engine].think), `${engine}: work and think are in the draw`);
  }
}
console.log(`Clawd scheduler passed (${picks.size} idle tricks)`);
