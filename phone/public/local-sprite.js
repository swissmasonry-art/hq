// Pixel mascot for the Local fleet engine (MSI / Dell / Mac reserve): a sturdy brass & warm-amber workstation companion
// with a glowing core and fleet link beacon, using the shared sprite schema (sprites.js / pix.js / mascot-team.js).
const PALETTE = {
  g: '#F2B657',
  h: '#FFE29A',
  b: '#B87328',
  d: '#231B14',
  w: '#F1F1F4',
  t: '#66D6CF',
  r: '#E8383F',
};

const padRow = (row) => (row.length === 16 ? row : row.padEnd(16, '.').slice(0, 16));
const frame = (rows) => rows.map(padRow);

// Compact hero sprite (16x16): brass lantern-tower bot with dual amber optical eyes, core glow, and antenna LED
const IDLE_A = frame([
  '.......gg.......',
  '......gttg......',
  '.......bb.......',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bdggddggdb...',
  '...bdhhddhhdb...',
  '...bddddddddb...',
  '...bdddhhdddb...',
  '..gbdddggdddbg..',
  '..gbddddddddbg..',
  '...bbbbbbbbbb...',
  '....bggggggb....',
  '....bbbbbbbb....',
  '....db....bd....',
  '....dd....dd....',
]);

const IDLE_B = frame([
  '.......hh.......',
  '......gtwg......',
  '.......bb.......',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bdggddggdb...',
  '...bdwwddwwdb...',
  '...bddddddddb...',
  '...bdddwwdddb...',
  '..gbdddhhdddbg..',
  '..gbddddddddbg..',
  '...bbbbbbbbbb...',
  '....bggggggb....',
  '....bbbbbbbb....',
  '....db....bd....',
  '....dd....dd....',
]);

const WORK_A = frame([
  '......gttg......',
  '.....gwwwwg.....',
  '.......bb.......',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bdhhddhhdb...',
  '...bdggddggdb...',
  '...bddddddddb...',
  '..hbddwwwwddbh..',
  '.ggbdddhhdddbgg.',
  '..bbddddddddbb..',
  '...bbbbbbbbbb...',
  '....bhhhhhhb....',
  '....bbbbbbbb....',
  '....db....bd....',
  '....dd....dd....',
]);

const WORK_B = frame([
  '.......tt.......',
  '......gwwg......',
  '.......bb.......',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bdggddggdb...',
  '...bdttddttdb...',
  '...bddddddddb...',
  '..gbddhhhhddbg..',
  '..bbdddggdddbb..',
  '...bddddddddb...',
  '...bbbbbbbbbb...',
  '....bttttttb....',
  '....bbbbbbbb....',
  '....db....bd....',
  '...ddd....ddd...',
]);

const THINK_A = frame([
  '....t......g....',
  '.......gg.......',
  '.......bb.......',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bdttddggdb...',
  '...bdwwddhhdb...',
  '...bddddddddb...',
  '...bdddttdddb...',
  '..gbdddhhdddbg..',
  '..gbddddddddbg..',
  '...bbbbbbbbbb...',
  '....bggggggb....',
  '....bbbbbbbb....',
  '....db....bd....',
  '....dd....dd....',
]);

const THINK_B = frame([
  '....g......t....',
  '.......hh.......',
  '.......bb.......',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bdggddttdb...',
  '...bdhhddwwdb...',
  '...bddddddddb...',
  '...bdddggdddb...',
  '..gbdddttdddbg..',
  '..gbddddddddbg..',
  '...bbbbbbbbbb...',
  '....bggggggb....',
  '....bbbbbbbb....',
  '....db....bd....',
  '....dd....dd....',
]);

const WAIT_A = frame([
  '.......tt.......',
  '......gggg......',
  '.......bb.......',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bdhhddhhdb...',
  '...bddddddddb...',
  '...bddddddddb...',
  '...bdddggdddb...',
  '..gbddddddddbg..',
  '..gbddddddddbg..',
  '...bbbbbbbbbb...',
  '....bbbbbbbb....',
  '....bbbbbbbb....',
  '....db....bd....',
  '....dd....dd....',
]);

const SLEEP_A = frame([
  '..........ww....',
  '.......bb.......',
  '................',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bddddddddb...',
  '...bdggddggdb...',
  '...bddddddddb...',
  '...bddddddddb...',
  '...bddddddddb...',
  '...bddddddddb...',
  '...bbbbbbbbbb...',
  '....bbbbbbbb....',
  '....bbbbbbbb....',
  '....dd....dd....',
  '....dd....dd....',
]);

const SLEEP_B = frame([
  '............ww..',
  '........w.......',
  '.......bb.......',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bddddddddb...',
  '...bdbbddbbdb...',
  '...bddddddddb...',
  '...bddddddddb...',
  '...bddddddddb...',
  '...bddddddddb...',
  '...bbbbbbbbbb...',
  '....bbbbbbbb....',
  '....bbbbbbbb....',
  '....dd....dd....',
  '....dd....dd....',
]);

const DONE_A = frame([
  '..h..........h..',
  '.......ww.......',
  '......gttg......',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bdhhddhhdb...',
  '...bdwwddwwdb...',
  '...bddddddddb...',
  '..gbddtwwtddbg..',
  '..gbddwwwwddbg..',
  '...bddddddddb...',
  '...bbbbbbbbbb...',
  '....bhhhhhhb....',
  '....bbbbbbbb....',
  '...db......bd...',
  '...dd......dd...',
]);

const OOPS_A = frame([
  '.......rr.......',
  '......rrrr......',
  '.......bb.......',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bdrdddrddb...',
  '...bdrrddrrdb...',
  '...bddddddddb...',
  '...bddrrrrddb...',
  '..bbddddddddbb..',
  '..bbddddddddbb..',
  '...bbbbbbbbbb...',
  '....brrrrrrb....',
  '....bbbbbbbb....',
  '....db....bd....',
  '....dd....dd....',
]);

const MOVE_B = frame([
  '.......gg.......',
  '......gttg......',
  '.......bb.......',
  '....bbbbbbbb....',
  '...bddddddddb...',
  '...bdggddggdb...',
  '...bdhhddhhdb...',
  '...bddddddddb...',
  '...bdddhhdddb...',
  '..gbdddggdddbg..',
  '..gbddddddddbg..',
  '...bbbbbbbbbb...',
  '....bggggggb....',
  '....bbbbbbbb....',
  '...db......bd...',
  '...dd......dd...',
]);

// The 8 px mini for pair scenes: the same tower bot, antenna LED, two amber eyes and brass arms.
const MINI = [
  '...tt...',
  '...bb...',
  '.bbbbbb.',
  '.bhddhb.',
  'gbddddbg',
  '.bbggbb.',
  '..bbbb..',
  '..d..d..',
];

const MINI_B = [
  '...hh...',
  '...bb...',
  '.bbbbbb.',
  '.bddddb.',
  'gbdhhdbg',
  '.bbggbb.',
  '..bbbb..',
  '..d..d..',
];

const spec = (fps, ...frames) => ({ fps, palette: PALETTE, frames });

// Solo tricks on the 24 px stage, the body where its 16 px idle sits there (4, 2), so it never jumps between the two.
const ACT_PALETTE = { ...PALETTE, k: '#2E3440', c: '#9AA7B8', y: '#FFD27A' };
function stage(body, props = [], dx = 0, dy = 0) {
  const cells = Array.from({ length: 24 }, () => Array(24).fill('.'));
  for (const [left, top, rows] of [[4 + dx, 2 + dy, body], ...props]) {
    rows.forEach((row, y) => [...row].forEach((pixel, x) => {
      if (pixel !== '.') cells[top + y][left + x] = pixel;
    }));
  }
  return cells.map((row) => row.join(''));
}
const act = (fps, ...frames) => ({ fps, palette: ACT_PALETTE, frames });
const spark = (x, y, c = 'y') => [x, y, [`.${c}.`, `${c}w${c}`, `.${c}.`]];
const heat = (x, y, flip) => [x, y, flip ? ['h.', '.h', 'h.'] : ['.h', 'h.', '.h']];
const card = [18, 10, ['kkkkk', 'kkkkk', 'kkkkk', 'kkkkk', 'hhhhh']]; // the MSI's graphics card
const fan = (spin) => [19, 11, spin ? ['.c.', 'ccc', '.c.'] : ['c.c', '.c.', 'c.c']];
const laptop = (lit) => [18, 15, ['.kkkk.', `.k${lit ? 'hh' : 'tt'}k.`, 'kkkkkk']];
const wave = (r) => (r ? [[6, 0, ['.t', 't.', 't.', '.t']], [16, 0, ['t.', '.t', '.t', 't.']]] : [[8, 1, ['.t', 't.', '.t']], [14, 1, ['t.', '.t', 't.']]]);
const battery = (n) => [19, 7, ['.k.', 'kkk', ...Array.from({ length: 6 }, (_, i) => (5 - i < n ? 'khk' : 'k.k')), 'kkk']];
const arrow = (y) => [19, y, ['.t.', '.t.', 'ttt', '.t.']];
const disk = (n) => [18, 15, ['kkkkk', `k${'h'.repeat(n)}${'.'.repeat(3 - n)}k`, 'kkkkk']];

export const LOCAL_SPRITES = {
  'm-local': spec(2, IDLE_A, IDLE_B),
  'local-move': spec(4, IDLE_A, MOVE_B),
  'local-work': spec(5, WORK_A, WORK_B),
  'local-think': spec(3, THINK_A, THINK_B),
  'local-wait': spec(2, WAIT_A, IDLE_A),
  'local-sleep': spec(1.5, SLEEP_A, SLEEP_B),
  'local-done': spec(3, DONE_A, IDLE_B),
  'local-oops': spec(4, OOPS_A, WAIT_A),
  'local-mini': spec(2, MINI, MINI_B),
  // Its own tricks (2026-12-15): it warms up a model, spins the MSI's fan, pings the fleet, charges its core, pulls weights.
  'local-warm': act(4,
    stage(SLEEP_B, [heat(19, 13)]), stage(IDLE_A, [heat(19, 10), heat(2, 13, true)]), stage(IDLE_B, [heat(19, 7), heat(2, 10, true)]),
    stage(WORK_A, [heat(19, 4), heat(2, 7, true)]), stage(WORK_B, [heat(2, 4, true), spark(19, 3)])),
  'local-fan': act(8,
    stage(IDLE_A, [card, fan(0)]), stage(WORK_B, [card, fan(1)]), stage(WORK_A, [card, fan(0), heat(20, 6)]), stage(WORK_B, [card, fan(1), heat(20, 4)])),
  'local-ping': act(5,
    stage(IDLE_A, [laptop(false)]), stage(IDLE_B, [laptop(false), ...wave(0)]), stage(IDLE_A, [laptop(false), ...wave(1)]),
    stage(DONE_A, [laptop(true), spark(19, 11, 't')]), stage(IDLE_B, [laptop(true)])),
  'local-core': act(4,
    stage(IDLE_A, [battery(0)]), stage(IDLE_B, [battery(2)]), stage(WORK_A, [battery(4)]), stage(WORK_B, [battery(6)]),
    stage(DONE_A, [battery(6), spark(18, 3)], 0, -1)),
  'local-pull': act(5,
    stage(IDLE_A, [arrow(3), disk(0)]), stage(IDLE_B, [arrow(7), disk(0)]), stage(WORK_A, [arrow(11), disk(1)]), stage(WORK_B, [disk(2)]),
    stage(DONE_A, [disk(3), spark(19, 10, 't')])),
};
