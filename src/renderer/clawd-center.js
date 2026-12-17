import { CAST, SPRITES, bodyAt, pickAct } from './sprites.js';

import { teamFrame, paintPixels, TEAM_BEAT, TEAM_STILL } from './mascot-team.js';

// [weight, ms]: every weight is 1, so each trick is as likely as any other (2026-12-15: "completely random").
const ACTS = {
  wave: [1, 1500], jump: [1, 800], flip: [1, 860], dance: [1, 2000], juggle: [1, 2000],
  yawn: [1, 1000], read: [1, 2350], type: [1, 1750], look: [1, 2000], sneeze: [1, 835],
  chase: [1, 2000], skate: [1, 2000], spin: [1, 1150], confetti: [1, 835],
};
for (const id of [...CAST.claude.solo, 'clawd-think', 'clawd-cheer']) {
  if (!SPRITES[id]) continue;
  const { frames, fps } = SPRITES[id];
  ACTS[id.slice('clawd-'.length)] = [1, 2000 * frames.length / fps];
}
const PICKS = Object.entries(ACTS);
const TOTAL_WEIGHT = PICKS.reduce((sum, [, [weight]]) => sum + weight, 0);

export function pickClawdAct(last, reduced, random = Math.random) {
  if (reduced) return 'idle';
  let ticket = random() * (TOTAL_WEIGHT - (ACTS[last]?.[0] ?? 0));
  for (const [name, [weight]] of PICKS) {
    if (name === last) continue;
    ticket -= weight;
    if (ticket < 0) return name;
  }
}

const SIZE = 24;
const BODY = [4, 3]; // where every character's 16 px body sits on this stage: no act moves it (bodyAt in sprites.js)
const NAP_MS = 35_000;
const REACT_MS = { march: 700, startle: 1100 }; // the mascot's glide (style.css: .7s) and a run that ended in an error
const idleGap = () => 3300 + Math.random() * 2400;
const workGap = () => 250 + Math.random() * 450; // at work it goes from one random act to the next

export function createMascot(canvas, getAmp, reduced) {
  const ctx = canvas.getContext('2d');
  let engine = 'claude', active = false, mode = 'rest', timer = 0, frames = 0;
  let lastInput = performance.now(), nextTrick = lastInput + idleGap(), lastTrick;
  let act = 'idle', since = 0, trick = null, trickUntil = 0, reaction = null, reactionUntil = 0;
  let helpers = [], teamAt = 0, scene = null, helper = null;
  let shown, shownTeam, shownSlot;
  let writing = false, quietSince = 0, tired = false; // the reply streams; since when it has not; his chat stopped on its limit

  const paint = (rows, palette, left, top) => paintPixels(ctx, rows, palette, left, top);

  function pose(now) {
    if (reduced.matches) return 'idle';
    const claude = engine === 'claude';
    if (mode === 'wait') return claude ? 'point' : 'wait';
    if (mode === 'listen' || mode === 'speak') return claude ? 'talk' : mode === 'listen' ? 'think' : 'work';
    if (now < reactionUntil) return reaction;
    if (tired) return claude ? 'nap' : 'sleep';
    // At work (think) every engine plays random acts back to back; resting, it naps once nobody has touched the Mac.
    if (mode === 'rest' && now - lastInput >= NAP_MS) return claude ? 'nap' : 'sleep';
    if (now < trickUntil) return trick;
    if (now < nextTrick) return 'idle';
    trick = lastTrick = claude ? pickClawdAct(lastTrick, false) : pickAct(engine, lastTrick);
    const sprite = SPRITES[trick];
    trickUntil = now + (claude ? ACTS[trick][1] : 2000 * sprite.frames.length / sprite.fps);
    nextTrick = trickUntil + (mode === 'think' ? workGap() : idleGap());
    return trick;
  }

  function tick() {
    timer = 0;
    if (!active) return;
    const now = performance.now();
    const next = pose(now);
    if (next !== act) { act = next; since = now; }
    const id = engine === 'claude' ? `clawd-${act}` : CAST[engine][act] ?? act;
    const sprite = SPRITES[id];
    const beat = 1000 / sprite.fps;
    const index = reduced.matches ? 0 : act === 'talk'
      ? Math.min(3, Math.floor(Math.max(0, getAmp()) * 12))
      : Math.floor((now - since) / beat) % sprite.frames.length;
    const frame = sprite.frames[index];
    const slot = reduced.matches ? TEAM_STILL : Math.floor((now - teamAt) / TEAM_BEAT);
    const together = helpers.length ? engine + ':' + helpers.join(':') : '';
    if (together ? together !== shownTeam || slot !== shownSlot : frame !== shown || shownTeam) {
      ctx.clearRect(0, 0, SIZE, SIZE);
      if (together) {
        const team = teamFrame(engine, helpers, slot);
        for (const [rows, palette, left, top] of team.layers) paint(rows, palette, left, top);
        scene = team.scene;
        helper = team.helper;
      } else {
        const [x, y] = bodyAt(id);
        paint(frame, sprite.palette, BODY[0] - x, BODY[1] - y);
        scene = helper = null;
      }
      canvas.dataset.pix = scene ? `team-${scene}` : id;
      shown = frame; shownTeam = together; shownSlot = slot;
      frames++;
    }
    if (reduced.matches) return;
    const untilFrame = helpers.length ? TEAM_BEAT - (now - teamAt) % TEAM_BEAT : beat - (now - since) % beat;
    const untilState = act === reaction && now < reactionUntil ? reactionUntil - now
      : act === trick && now < trickUntil ? trickUntil - now : Infinity;
    timer = setTimeout(tick, Math.max(12, Math.min(untilFrame, untilState)));
  }

  function refresh() { clearTimeout(timer); tick(); }
  // One short act over whatever else he does: a jump, confetti, his walk between two spots, a startle.
  function react(name, ms) {
    if (!active || reduced.matches) return;
    reaction = name;
    reactionUntil = performance.now() + ms;
    since = performance.now();
    refresh();
  }

  function wake() {
    if (!active) return;
    lastInput = performance.now();
    if (act === 'nap' || act === 'sleep') { nextTrick = lastInput + idleGap(); refresh(); }
  }
  for (const event of ['pointermove', 'pointerdown', 'keydown', 'input']) addEventListener(event, wake, { passive: true });
  reduced.addEventListener('change', refresh);

  return {
    setEngine(next) {
      if (!Object.hasOwn(CAST, next) || engine === next) return;
      engine = next;
      helpers = helpers.filter((name) => name !== engine);
      teamAt = performance.now();
      reactionUntil = trickUntil = 0;
      lastTrick = null;
      since = lastInput = performance.now();
      nextTrick = since + idleGap();
      refresh();
    },
    setActive(on) {
      if (active === on) return;
      active = on;
      if (on) { lastInput = performance.now(); nextTrick = lastInput + idleGap(); }
      else { reactionUntil = 0; trickUntil = 0; }
      refresh();
    },
    setMode(next) {
      if (mode === next) return;
      mode = next;
      const now = performance.now();
      quietSince = now;
      trickUntil = 0;
      lastInput = now;
      nextTrick = now + (next === 'think' ? workGap() : idleGap());
      refresh();
    },
    pulse(done) {
      if (done && engine === 'claude' && (mode !== 'rest' || Math.random() >= 0.3)) return;
      if (engine === 'claude') react(done ? 'confetti' : 'jump', ACTS[done ? 'confetti' : 'jump'][1]);
      else react(done ? 'done' : 'move', done ? 1600 : REACT_MS.march);
    },
    setWriting(on) {
      if (on === writing) return;
      writing = on;
      if (!on) quietSince = performance.now();
      refresh();
    },
    setTired(on) {
      if (on === tired) return;
      tired = on;
      refresh();
    },
    glide: () => react(engine === 'claude' ? 'march' : 'move', REACT_MS.march),
    oops: () => react(engine === 'claude' ? 'startle' : 'oops', REACT_MS.startle),
    companions(names) {
      const next = [...new Set(names)].filter((name) => name !== engine && Object.hasOwn(CAST, name));
      if (next.length === helpers.length && next.every((name, i) => name === helpers[i])) return;
      helpers = next;
      teamAt = performance.now();
      refresh();
    },
    debug: () => ({ engine, act, sprite: canvas.dataset.pix, mode, frames, active, companion: helper,
      companionOn: helpers.length > 0, helpers: [...helpers], scene, writing, tired }),
  };
}
