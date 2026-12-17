import assert from 'node:assert/strict';
import { CAST, SPRITES } from '../src/renderer/sprites.js';
import { teamFrame, TEAM_STILL } from '../src/renderer/mascot-team.js';

const engines = Object.keys(CAST);
const scenes = new Set();

for (const [engine, cast] of Object.entries(CAST)) {
  assert.ok(cast.solo.length >= (engine === 'codex-student' ? 4 : 5), engine);
  for (const id of cast.solo) {
    const sprite = SPRITES[id];
    assert.ok(sprite.frames.length >= 2, id);
    assert.ok(new Set(sprite.frames.map((frame) => frame.join(''))).size > 1, id);
  }

  const helpers = engines.filter((name) => name !== engine);
  const featured = new Set();
  const props = new Set();
  for (let tick = 0; tick < 28 * helpers.length; tick++) {
    const { scene, helper, layers } = teamFrame(engine, helpers, tick);
    assert.equal(layers.length, helpers.length + 2, 'every active actor and one prop');
    featured.add(helper);
    scenes.add(scene);
    props.add(JSON.stringify(layers.at(-1)));
    for (const [rows, palette, x, y] of layers) {
      assert.ok(Number.isInteger(x) && x >= 0 && Number.isInteger(y) && y >= 0, scene);
      assert.ok(y + rows.length <= 24 && rows.every((row) => x + row.length <= 24), scene);
      for (const row of rows) {
        for (const pixel of row) assert.ok(pixel === '.' || palette[pixel], scene);
      }
    }
  }
  assert.deepEqual([...featured], helpers);
  assert.ok(props.size > 20, 'the actors share animated props');
}
// Every engine pair has its own scene, the same with either one leading (2026-12-15: the Student's six were missing and
// fell back to Codex's props or to the study scene). The centerpiece and the work strip both draw teamFrame: moving
// beats, and TEAM_STILL for Reduce Motion or a paused window.
const pairs = engines.flatMap((a, i) => engines.slice(i + 1).map((b) => [a, b]));
assert.equal(pairs.length, 28);
const byPair = new Map();
for (const [a, b] of pairs) {
  const scene = teamFrame(a, [b], 10).scene;
  assert.notEqual(scene, 'side-by-side', `${a} + ${b}: no scene of its own`);
  assert.equal(teamFrame(b, [a], 10).scene, scene, `${a} + ${b}: another scene when ${b} leads`);
  for (const [lead, helper] of [[a, b], [b, a]]) {
    for (const tick of [0, 7, 21, TEAM_STILL]) {
      const { layers } = teamFrame(lead, [helper], tick);
      assert.equal(layers.length, 3, `${lead} + ${helper}: two actors and a prop`);
      for (const [rows, , x, y] of layers) assert.ok(x >= 0 && y >= 0 && y + rows.length <= 24 && rows.every((row) => x + row.length <= 24), `${lead} + ${helper} at ${tick}`);
    }
  }
  byPair.set(`${a}:${b}`, scene);
}
assert.equal(new Set(byPair.values()).size, 28, 'no two pairs share a scene');
assert.equal(scenes.size, 28);
assert.equal(teamFrame('codex-student', ['perplexity'], 10).scene, 'study-partners');
assert.equal(teamFrame('codex', ['codex-student'], 10).scene, 'code-review');
// A pair without a scene (an engine added to CAST before its scenes) passes a page instead of failing.
CAST.newcomer = CAST.claude;
assert.equal(teamFrame('newcomer', ['claude'], 10).scene, 'side-by-side');
delete CAST.newcomer;
console.log(`Team animation checks passed (${scenes.size} scenes, every pair in both lead roles, moving and still)`);
