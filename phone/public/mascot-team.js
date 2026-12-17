import { CAST, SPRITES } from './sprites.js';

const PROPS = { k: '#40627c', w: '#fff2d4', t: '#6ff4e6', y: '#ffd77a', g: '#91e794', v: '#bc9cff', p: '#ff9ebb' };
const SPARK = '.y. ywy .y.';
const BLUEPRINT = 'twwwwt tkkwkt twkkwt tttttt';
const PAGE = '.www. .wkw. .www.';
const PEARL = '.tt. twwt .tt.';
const SEED = '..g.. .gwg. ..g..';
const LEAF = '..gg. .gwwg gggg. ..g..';
const STAR = '..v.. .v.v. vvwvv .v.v. ..v..';
const BOOK = 'wwwkwww wkkkwkw wwwkwww';
const CAP = '..k.. kkkkk .kkky ....y';
const CHECK = '....t ...t. t.t.. .t...';
const CARD = 'wwwww wtwtw wwwww';
const LAMP = '.yyy. yyyyy ..k.. .kkk.';

// A pair has its own shared prop, trajectory, and cues for which actor moves to meet it.
const PAIRS = {
  'codex-student:perplexity': ['study-partners', [
    [8, 11, PAGE, -1, 0], [9, 8, 'wwwww wkykw wkkkw wwwww', -1, -2], [9, 9, 'wwwww wtttw wkykw wwwww', 0, -2], [9, 11, PAGE, 0, -1],
  ]],
  // The Student's scenes (2026-12-15): lessons with each partner, its book, its cap and a mark for good work.
  'claude:codex-student': ['tutoring', [
    [8, 11, BOOK, -1, 0], [9, 9, BOOK, 0, -1], [9, 7, SPARK, 0, -2], [9, 9, CAP, -1, -1],
  ]],
  'codex:codex-student': ['code-review', [
    [8, 11, BLUEPRINT, -1, 0], [9, 9, 'twwwwt tyykkt twkkwt tttttt', 0, -1], [10, 7, CHECK, 0, -2], [9, 10, BLUEPRINT, -1, -1],
  ]],
  'codex-student:glm': ['flashcards', [
    [8, 11, CARD, 0, -1], [9, 8, PEARL, -1, -2], [9, 9, 'wwwww wkkkw wwwww', -2, 0], [9, 10, CARD, -1, -1],
  ]],
  'codex-student:gemini': ['star-quiz', [
    [8, 11, BOOK, -1, 0], [9, 7, STAR, 0, -2], [8, 9, 'v.v.v .w.w. v.v.v', -2, 0], [10, 8, SPARK, -1, -1],
  ]],
  'codex-student:free': ['botany-notes', [
    [7, 12, SEED, 0, -1], [9, 10, LEAF, -1, 0], [9, 9, 'wwwww wgwgw wwwww', -2, 0], [9, 11, LEAF, -1, -1],
  ]],
  'codex-student:local': ['night-study', [
    [9, 8, LAMP, 0, -1], [8, 11, BOOK, -1, 0], [9, 8, 'y.y.y .yyy. ywwwy .kkk.', -1, -2], [9, 10, BOOK, -2, -1],
  ]],
  'claude:codex': ['blueprint', [
    [8, 11, PAGE, -1, 0], [9, 10, BLUEPRINT, -1, -1], [9, 9, 'twttwt twwwwt tkwkkt tttttt', 0, -2], [9, 10, BLUEPRINT, 0, -1],
  ]],
  'claude:glm': ['ink-stamp', [
    [9, 11, PAGE, -1, 0], [9, 7, PEARL, 0, -2], [9, 11, '.www. .wtw. .www.', 0, 0], [9, 10, '.www. .twt. .www.', -1, -1],
  ]],
  'claude:gemini': ['star-chart', [
    [8, 11, PAGE, -1, 0], [9, 7, STAR, 0, -2], [9, 8, 'v...v .w.w. ..v.. .w.w.', -2, 0], [9, 10, '.vvv. .wvw. .vvv.', -1, -1],
  ]],
  'claude:free': ['seed-journal', [
    [8, 11, PAGE, -1, 0], [12, 10, SEED, 0, -1], [9, 10, LEAF, -2, 0], [9, 10, '.gwg. wgggw .www.', -1, -1],
  ]],
  'codex:glm': ['bubble-scanner', [
    [12, 10, PEARL, 0, -2], [10, 8, 't..t .ww. t..t', -1, -1], [8, 10, '.tt. wwwt .tt.', -2, 0], [10, 7, SPARK, 0, -1],
  ]],
  'codex:gemini': ['star-circuit', [
    [8, 11, 'vvvvv vktkv vkvkv vvvvv', 0, -1], [11, 7, STAR, -1, -2], [9, 10, 'ttttt tvyvt twvwt ttttt', -1, 0], [9, 8, 't.v.t .wvw. tvyvt .www.', 0, -1],
  ]],
  'codex:free': ['watering-bot', [
    [7, 10, 'ttt.. twttt ttt.t', -1, 0], [11, 9, '..t. .t.. t...', -2, 0], [12, 11, LEAF, 0, -1], [10, 8, SPARK, 0, -2],
  ]],
  'gemini:glm': ['bubble-constellation', [
    [12, 10, PEARL, 0, -2], [10, 7, 't...v .w... ...t. ..v..', -1, -2], [8, 8, STAR, -2, 0], [9, 6, 'v...t .w.w. ..v.. .w.t.', -1, -1],
  ]],
  'free:glm': ['rain-garden', [
    [12, 8, PEARL, 0, -2], [10, 9, 't... ..t. .t..', -1, -1], [9, 11, LEAF, -2, 0], [9, 9, 't.g.t .ggg. .gwg. ..g..', -1, -1],
  ]],
  'free:gemini': ['sunflower', [
    [7, 12, SEED, -1, 0], [12, 7, SPARK, 0, -2], [9, 9, '.yyy. ywywy .yyy. ..g.. .ggg.', -1, -1], [10, 8, 'y...y .yyy. ywywy .yyy. ..g..', -2, 0],
  ]],
  'claude:perplexity': ['source-notes', [
    [8, 11, PAGE, -1, 0], [9, 8, PAGE, -1, -2], [9, 9, 'wwwww wtktw wkkkw wwwww', 0, -2], [9, 11, PAGE, 0, -1],
  ]],
  'claude:local': ['local-handoff', [
    [8, 11, PAGE, -1, 0], [9, 9, 'yyyyy ykkky ywwyy yyyyy', -1, -2], [9, 8, 'ttttt twwkt tgggt ttttt', 0, -2], [8, 10, PAGE, 0, -1],
  ]],
  'codex:local': ['local-build', [
    [8, 11, BLUEPRINT, -1, 0], [9, 9, 'yyyyy ykkky ywkwy yyyyy', -2, -1], [9, 8, 'kkkkk kywky kyyyk kkkkk', 0, -2], [9, 10, BLUEPRINT, 0, -1],
  ]],
  'free:local': ['local-sync', [
    [7, 12, SEED, -1, 0], [10, 9, 'ggggg gwwwg gkkkg ggggg', -1, -2], [11, 8, 'ttttt twkwt tgggt ttttt', -1, -1], [9, 11, SEED, 0, -1],
  ]],
  'glm:local': ['local-audit', [
    [8, 11, PAGE, -1, 0], [9, 9, 'ttttt tyyyt tkkkt ttttt', -2, -1], [10, 8, 'ggggg gwwwg gykyg ggggg', 0, -2], [8, 10, PAGE, 0, -1],
  ]],
  'gemini:local': ['local-draft', [
    [8, 12, SPARK, -1, 0], [10, 8, 'ppppp pyyyp pwwpp ppppp', -1, -2], [9, 9, 'yyyyy ykkky ywwyy yyyyy', 0, -2], [9, 11, SPARK, -2, 0],
  ]],
  'local:perplexity': ['local-brief', [
    [8, 11, PAGE, -1, 0], [9, 8, 'yyyyy ywkwy ykkky yyyyy', -1, -2], [9, 9, 'kkkkk ktttk kkkwk kkkkk', 0, -2], [8, 10, PAGE, 0, -1],
  ]],
  'codex:perplexity': ['reference-check', [
    [8, 11, BLUEPRINT, -1, 0], [9, 8, 'ttttt twkwt tkwkt ttttt', -2, -1], [9, 8, 'ttttt twywt twywt ttttt', 0, -2], [9, 10, BLUEPRINT, 0, -1],
  ]],
  'free:perplexity': ['field-notes', [
    [7, 12, LEAF, -1, 0], [9, 8, PAGE, -1, -2], [9, 9, 'wwwww wgggw wwggw wwwww', 0, -1], [9, 11, PAGE, 0, -1],
  ]],
  'gemini:perplexity': ['sky-atlas', [
    [7, 12, STAR, -1, 0], [9, 6, STAR, 0, -2], [9, 8, 'vvvvv vwywv vkvkv vvvvv', -1, -2], [9, 11, PAGE, 0, -1],
  ]],
  'glm:perplexity': ['pearl-index', [
    [8, 12, PEARL, -1, 0], [9, 7, PEARL, 0, -2], [9, 9, 'wwwtw wtttw wwwww', 0, -1], [9, 11, PAGE, 0, -1],
  ]],
};
// Any engine pair without a scene of its own (a new engine, before it gets one) passes a page instead of failing.
const SHARED = ['side-by-side', [
  [8, 11, PAGE, -1, 0], [9, 9, PAGE, 0, -1], [9, 8, SPARK, -1, -1], [9, 11, PAGE, 0, 0],
]];
const FPS = 10;
const HOLD = 7;
export const TEAM_STILL = 2 * HOLD; // Reduce Motion and a paused window hold this beat: both actors down, the prop between them

// Paint pixel rows onto a 2D canvas (the centerpiece and the work strip share it).
export function paintPixels(ctx, rows, palette, left, top) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = palette[row[x]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(left + x, top + y, 1, 1);
    }
  });
}

// Put additional helpers on the top row. Each takes a turn on the shared prop.
export function teamFrame(engine, helpers, tick) {
  const cycle = 4 * HOLD;
  const turn = Math.floor(tick / cycle) % helpers.length;
  const helper = helpers[turn];
  const names = [engine, helper].sort();
  const [scene, beats] = PAIRS[names.join(':')] ?? SHARED;
  const progress = tick % cycle;
  const phase = Math.floor(progress / HOLD);
  const [x, y, prop, aY, bY] = beats[phase];
  const [targetX, targetY, , nextAY, nextBY] = beats[(phase + 1) % beats.length];
  const fraction = (progress % HOLD) / HOLD;
  const step = (a, b) => Math.round(a + (b - a) * fraction);
  const swapped = names[0] !== engine;
  // The lead always enters on the left. Mirror the shared prop when the other engine leads.
  const shape = prop.split(' ');
  const left = step(x, targetX);
  const yPos = step(y, targetY);
  const layers = [];
  function actor(name, index, left, top) {
    const sprite = SPRITES[CAST[name].mini];
    layers.push([sprite.frames[Math.floor(tick * sprite.fps / FPS + index) % sprite.frames.length], sprite.palette, left, top]);
  }
  const onDeck = helpers.filter((name) => name !== helper);
  const spacing = onDeck.length > 3 ? 16 / (onDeck.length - 1) : 8;
  const start = 8 - spacing * (onDeck.length - 1) / 2;
  onDeck.forEach((name, i) => actor(name, i, Math.round(start + spacing * i), 0));
  const baseY = onDeck.length ? 15 : 13;
  const approach = phase === 0 || phase === 3 ? 0 : 1;
  actor(engine, 0, 1 + approach, baseY + (swapped ? step(bY, nextBY) : step(aY, nextAY)));
  const entrance = Math.max(0, 4 - tick);
  actor(helper, 1, 15 - approach, baseY + (swapped ? step(aY, nextAY) : step(bY, nextBY)) - entrance);
  layers.push([swapped ? shape.map((row) => [...row].reverse().join('')) : shape, PROPS,
    swapped ? 24 - left - shape[0].length : left, yPos + (onDeck.length ? 2 : 0)]);
  return { scene, helper, layers };
}

export const TEAM_BEAT = 1000 / FPS;
