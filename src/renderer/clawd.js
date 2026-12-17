// The working engine's character on a strip while it works (2026-12-11: Clawd for Claude; 2026-12-12: every
// engine, each with its own moves). It travels to a random spot, then does one of its acts (CAST in sprites.js), and
// repeats; it starts with a hello. While helpers work for its chat (2026-12-15: "combo animations with multiple
// agents ... should happen down there as well"), the strip plays the centerpiece's pair scenes (teamFrame) instead and
// keeps travelling: each helper takes its turn at the shared prop, the others on deck. Shared with the phone page
// (phone/build.sh copies it).
import { pix } from './pix.js';
import { CAST, castSprite, pickAct } from './sprites.js';
import { teamFrame, paintPixels, TEAM_BEAT, TEAM_STILL } from './mascot-team.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
// States that stand still on one act: wait (a card of his is open above it), done, oops (a run just ended), sleep
// (the chat stopped on its engine's limit). work and think travel and play random acts (2026-12-15).
const HELD = new Set(['wait', 'done', 'oops', 'sleep']);
const kind = (state) => (HELD.has(state) ? state : 'travel');

// mascotStage() -> <div class="clawd-stage">; stage.busy(true, engine, state) starts that engine's character in a
// state (work, think, wait, done, oops, sleep), busy(false) parks it (CSS hides the strip). stage.team(['glm', ...])
// names the helpers working for the chat on screen; [] ends the scene.
export function mascotStage(cls = '') {
  const stage = document.createElement('div');
  stage.className = `clawd-stage${cls ? ` ${cls}` : ''}`;
  stage.setAttribute('aria-hidden', 'true');
  const guy = document.createElement('div');
  guy.className = 'clawd-guy';
  stage.append(guy);
  const crew = document.createElement('canvas'); // the pair scene: one 24 px stage, scaled by CSS like the centerpiece
  crew.className = 'clawd-team';
  crew.width = crew.height = 24;
  const ctx = crew.getContext('2d');
  let timer = 0;
  let beat = 0;
  let x = 0;
  let walking = false;
  let paused = false;
  let on = false;
  let engine = 'claude';
  let state = 'idle';
  let team = [];
  let teamAt = 0;
  const cast = () => CAST[engine] ?? CAST.claude;
  const mates = () => (on ? team.filter((name) => name !== engine && CAST[name]) : []);
  const moving = () => !paused && !still.matches && on && stage.isConnected;
  let lastAct = null;
  const stands = () => HELD.has(state);

  // The pair scene, one beat at a time. Reduce Motion, a hidden window or html.asleep (pause) hold one beat.
  function draw() {
    clearTimeout(beat);
    beat = 0;
    const helpers = mates();
    if (!helpers.length) return;
    const live = moving();
    const { scene, helper, layers } = teamFrame(engine, helpers, live ? Math.floor((performance.now() - teamAt) / TEAM_BEAT) : TEAM_STILL);
    ctx.clearRect(0, 0, 24, 24);
    for (const [rows, palette, left, top] of layers) paintPixels(ctx, rows, palette, left, top);
    crew.dataset.pix = `team-${scene}`;
    stage.dataset.scene = scene;
    stage.dataset.helper = helper;
    if (live) beat = setTimeout(draw, TEAM_BEAT - (performance.now() - teamAt) % TEAM_BEAT);
  }

  function pose(id) {
    const together = mates().length > 0;
    stage.classList.toggle('team', together);
    if (together) {
      if (guy.firstChild !== crew) guy.replaceChildren(crew);
      draw();
      return;
    }
    clearTimeout(beat);
    delete stage.dataset.scene;
    delete stage.dataset.helper;
    guy.replaceChildren(pix(id, 'clawd-pix', moving()));
  }

  function tick() {
    timer = 0;
    if (!moving() || stands()) return;
    walking = !walking;
    let ms;
    if (walking) {
      const to = Math.round(Math.random() * Math.max(0, stage.clientWidth - guy.offsetWidth));
      ms = Math.min(4000, Math.max(450, Math.abs(to - x) * 20));
      guy.style.transitionDuration = `${ms}ms`;
      guy.style.transform = `translateX(${to}px)`;
      guy.classList.toggle('left', to < x); // faces the way it goes (a pair scene keeps its lead on the left)
      x = to;
      pose(cast().move);
    } else {
      guy.classList.remove('left'); // acts face front: their props and screens read right
      pose(lastAct = pickAct(engine, lastAct));
      ms = 1800 + Math.random() * 2200;
    }
    timer = setTimeout(tick, ms);
  }

  // A walk in progress ends where the character is now.
  function halt() {
    clearTimeout(timer);
    timer = 0;
    const at = getComputedStyle(guy).transform;
    x = at === 'none' ? 0 : Math.round(new DOMMatrixReadOnly(at).m41);
    guy.style.transitionDuration = '0ms';
    guy.style.transform = `translateX(${x}px)`;
    guy.classList.remove('left');
  }

  function update() {
    clearTimeout(timer);
    timer = 0;
    stage.dataset.engine = engine;
    stage.dataset.state = on ? state : 'idle';
    // Off, paused (the window cannot be seen) or Reduce Motion: one still frame, of the act when there is one.
    if (!moving()) pose(castSprite(engine, on ? state : 'idle'));
    else if (stands()) { // it stands where it is: on its act, or thinking instead of travelling
      guy.classList.remove('left');
      pose(castSprite(engine, state));
    } else {
      pose(lastAct = engine === 'claude' ? 'clawd-wave' : pickAct(engine, lastAct)); // its hello
      timer = setTimeout(tick, 900);
    }
  }
  stage.busy = (nextOn, next = engine, nextState = nextOn ? 'work' : 'idle') => {
    next = CAST[next] ? next : 'claude';
    const was = state;
    if (on === Boolean(nextOn) && next === engine && kind(state) === kind(nextState)) {
      state = nextState;
      stage.dataset.state = nextState;
      // Typing and thinking both travel on random acts: the show goes on; a still frame follows the state.
      if (was !== nextState && on && stage.isConnected && !moving()) pose(castSprite(engine, nextState));
      return;
    }
    on = Boolean(nextOn);
    engine = next;
    state = nextState;
    stage.classList.toggle('busy', on);
    update();
  };
  stage.team = (names = []) => {
    const next = [...new Set(names)];
    if (next.join() === team.join()) return;
    const was = mates().length > 0;
    team = next;
    teamAt = performance.now();
    const now = mates().length > 0;
    if (was === now) { if (now) draw(); return; } // the next helper joins the scene already playing
    if (now && stage.isConnected) { // the scene is wider than one character: keep it inside the strip
      halt();
      stage.classList.add('team');
      x = Math.min(x, Math.max(0, stage.clientWidth - guy.offsetWidth));
      guy.style.transform = `translateX(${x}px)`;
    }
    update();
  };
  stage.pause = (next) => {
    if (paused === next) return;
    paused = next;
    update();
  };
  still.addEventListener('change', update);
  pose(castSprite(engine, 'idle'));
  return stage;
}
