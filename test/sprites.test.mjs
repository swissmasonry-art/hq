// Every pixel sprite is well formed, every engine's character has its whole state set, every room's emblem its states.
// node test/sprites.test.mjs
import assert from 'node:assert/strict';
import { CAST, SPRITES, bodyAt, castSprite, roomSprite } from '../src/renderer/sprites.js';
import { pickClawdAct } from '../src/renderer/clawd-center.js';

const ids = Object.keys(SPRITES);
assert.deepEqual(
  [roomSprite('joes-construction', 'work'), roomSprite('creators', 'wait'), roomSprite('joes-home-os')],
  ['construction-work', 'creators-wait', 'home'],
  'room art prefers an exact match, then the first theme in the room list',
);
assert.deepEqual(SPRITES['m-codex-student'].frames[0].slice(6), SPRITES['m-codex'].frames[0].slice(6), 'Student keeps Codex’s body');
for (const id of ids.filter((id) => id.includes('codex-student'))) {
  const sprite = SPRITES[id];
  assert.ok(sprite.frames.some((frame) => frame.some((row) => row.includes('y'))), `${id}: missing gold tassel`);
  assert.ok(new Set(sprite.frames.map((frame) => frame.join(''))).size > 1, `${id}: no motion`);
}
for (const id of ids) {
  const s = SPRITES[id];
  assert.ok(Array.isArray(s.frames) && s.frames.length >= 1, `${id}: no frames`);
  assert.ok(s.fps > 0 && s.fps <= 16, `${id}: fps ${s.fps}`);
  const size = s.frames[0].length;
  assert.ok([8, 16, 24].includes(size), `${id}: ${size} px wide`);
  for (const rows of s.frames) {
    assert.equal(rows.length, size, `${id}: a frame is not square`);
    for (const row of rows) {
      assert.equal(row.length, size, `${id}: a row is ${row.length} wide`);
      for (const c of row) if (c !== '.') assert.ok(/^#[0-9a-f]{6}$/i.test(s.palette[c] ?? ''), `${id}: '${c}' has no colour`);
    }
  }
  // pix.js steps through at most eight frames; the only longer loop is Clawd's own idle, painted on his canvas
  assert.ok(s.frames.length <= 8 || id === 'clawd-idle', `${id}: ${s.frames.length} frames, pix.js would cut them`);
}

// Each engine's character acts out what happens to its chat: seven states, each its own drawing with real motion.
const STATES = ['idle', 'work', 'think', 'wait', 'sleep', 'oops', 'done'];
for (const [engine, cast] of Object.entries(CAST)) {
  for (const state of STATES) {
    const id = castSprite(engine, state);
    assert.ok(SPRITES[id], `${engine} ${state}: no sprite`);
    assert.equal(SPRITES[id].frames[0].length, 16, `${engine} ${state}: a mark is 16 px`);
    assert.ok(SPRITES[id].frames.length >= 2, `${engine} ${state}: one frame is a still, not an animation`);
    if (state !== 'idle') assert.notEqual(id, castSprite(engine, 'idle'), `${engine} ${state}: falls back to the idle`);
  }
  assert.ok(SPRITES[cast.move], `${engine}: no walk`);
  for (const act of cast.acts) assert.ok(SPRITES[act], `${engine}: act ${act} is missing`);
  assert.equal(castSprite(engine, 'nonsense'), castSprite(engine, 'idle'), 'an unknown state rests');
  assert.equal(castSprite(engine, 'move'), cast.move);
}

// Every CAST entry resolves every key to a sprite of the right size (2026-12-15): the seven states and the walk at
// 16 px, the mini at 8 px for pair scenes, and every act the strip or the centerpiece can pick.
for (const [engine, cast] of Object.entries(CAST)) {
  for (const key of ['idle', 'move', 'work', 'think', 'wait', 'sleep', 'oops', 'done']) {
    assert.ok(SPRITES[cast[key]], `${engine} ${key}: ${cast[key]} does not exist`);
    assert.equal(SPRITES[cast[key]].frames[0].length, 16, `${engine} ${key}: not 16 px`);
  }
  assert.notEqual(cast.move, cast.idle, `${engine}: no walk of its own`);
  assert.equal(SPRITES[cast.mini]?.frames[0].length, 8, `${engine}: no 8 px mini`);
  assert.ok(SPRITES[cast.mini].frames.length >= 2, `${engine}: the mini is a still`);
  for (const id of [...cast.solo, ...cast.acts]) assert.ok([16, 24].includes(SPRITES[id]?.frames[0].length), `${engine}: act ${id}`);
  // Its own tricks are drawings of their own, not its state poses played in another order.
  const poses = new Set(['idle', 'move', 'work', 'think', 'wait', 'sleep', 'oops', 'done'].flatMap((key) => SPRITES[cast[key]].frames.map((f) => f.join(''))));
  for (const id of cast.solo) assert.ok(SPRITES[id].frames.some((f) => !poses.has(f.join(''))), `${engine}: ${id} only replays its poses`);
  if (engine === 'codex-student') continue;
  // The shared stage acts (mascot-acts.js): at least four each, and a prop never repaints the body's colours.
  const staged = cast.solo.filter((id) => SPRITES[id].palette.K);
  assert.ok(staged.length >= 4, `${engine}: ${staged.length} stage acts`);
  const body = SPRITES[`m-${engine}`].palette;
  for (const id of staged) for (const [letter, colour] of Object.entries(body)) assert.equal(SPRITES[id].palette[letter], colour, `${id}: '${letter}' lost its colour`);
}
for (const engine of ['perplexity', 'local']) assert.ok(CAST[engine].solo.length >= 9, `${engine}: ${CAST[engine].solo.length} tricks`);

// Every room's emblem rests, works and waits: the same loop as its idle (so it keeps its own motion), with cues that
// land only on empty cells.
const rooms = ids.filter((id) => SPRITES[`${id}-work`] && SPRITES[`${id}-wait`]);
assert.ok(rooms.length >= 19, `rooms with states: ${rooms.length}`);
for (const room of rooms) {
  const base = SPRITES[room];
  assert.equal(roomSprite(room, 'idle'), room);
  assert.equal(roomSprite(room, 'work'), `${room}-work`);
  assert.equal(roomSprite(room, 'wait'), `${room}-wait`);
  assert.equal(roomSprite('no-such-room', 'work'), 'no-such-room', 'a room without a sprite keeps its id');
  assert.equal(roomSprite('boston-bakery', 'idle'), 'boston-bakery', 'a theme matches whole words only (boston is not os)');
  assert.equal(roomSprite('acme-os', 'idle'), 'os');
  for (const [state, letter] of [['work', 'y'], ['wait', 'q']]) {
    const s = SPRITES[`${room}-${state}`];
    assert.equal(s.frames.length, base.frames.length, `${room} ${state}: another loop than the idle`);
    let cues = 0;
    s.frames.forEach((rows, i) => rows.forEach((row, y) => [...row].forEach((c, x) => {
      if (c === base.frames[i][y][x]) return;
      assert.equal(base.frames[i][y][x], '.', `${room} ${state}: covers the emblem at ${x},${y}`);
      assert.equal(c, letter, `${room} ${state}: '${c}' is not a cue`);
      cues++;
    })));
    assert.ok(cues >= s.frames.length, `${room} ${state}: no cue was placed`);
    // the waiting mark blinks: some frame of the loop is the plain emblem again
    if (state === 'wait') assert.ok(s.frames.some((rows, i) => rows.join('') === base.frames[i].join('')), `${room}: the mark never goes out`);
  }
  assert.ok(SPRITES[`${room}-work`].fps > base.fps, `${room}: at work the emblem is quicker`);
}

// Clawd's idle tricks are still a fair, never-repeating draw of his original and added tricks (the state-only stage acts stay out).
let last, seed = 11;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const picks = new Set();
for (let i = 0; i < 400; i++) { last = pickClawdAct(last, false, random); picks.add(last); assert.ok(SPRITES[`clawd-${last}`].frames.length > 1); }
assert.ok(picks.size >= 19);
for (const id of CAST.claude.solo) assert.ok(picks.has(id.slice(6)), id);
assert.equal(pickClawdAct(last, true, random), 'idle');
// An act never resizes or moves the character (2026-12-16: the new 24 px acts drew it smaller): every 24 px act
// shows its engine's 16 px body in some frame exactly at bodyAt, the box pix() and the centerpiece line up on.
// A new act drawn elsewhere on its stage names its body box in `at`. Skate rides two rows up, on its board.
const cellsOf = (id, f) => { const s = SPRITES[id]; const out = new Map(); s.frames[f].forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.' && s.palette[c]) out.set(`${x},${y}`, s.palette[c]); })); return out; };
for (const [engine, cast] of Object.entries(CAST)) {
  const bodies = [cast.idle, cast.work, cast.move, cast.think].flatMap((id) => SPRITES[id].frames.map((_, f) => cellsOf(id, f)));
  for (const id of new Set([...cast.acts, ...cast.solo, ...(engine === 'claude' ? ['clawd-idle', 'clawd-nap', 'clawd-point', 'clawd-talk', 'clawd-march', 'clawd-startle'] : [])])) {
    if (SPRITES[id].frames[0].length !== 24) continue;
    const [, ay] = bodyAt(id);
    const rows = { 'clawd-skate': [ay - 2], 'clawd-flip': [ay - 1, ay + 1] }[id] ?? [ay]; // the flip crouches, then lands
    const found = SPRITES[id].frames.some((_, f) => { const act = cellsOf(id, f); return bodies.some((body) => rows.some((dy) => [...Array(9).keys()].some((dx) => {
      let hit = 0; for (const [k, c] of body) { const [x, y] = k.split(',').map(Number); if (act.get(`${x + dx},${y + dy}`) === c) hit++; }
      return hit / body.size >= 0.7;
    }))); });
    assert.ok(found, `${id}: its body is not at bodyAt ${bodyAt(id)}: give the sprite its own \`at\` (sprites.js bodyAt)`);
  }
}
console.log(`sprites ok (${ids.length} sprites, ${rooms.length} rooms with states)`);
