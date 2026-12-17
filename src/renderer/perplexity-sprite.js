// Perplexity's research owl: lapis feathers, warm paper and a mint reading lens.
const palette = { v: '#3A4A82', b: '#758BD3', w: '#F1ECDD', d: '#181E39', y: '#F6BC64', t: '#68DECA', r: '#FF8FA5' };
const owl = [
  'v.........v',
  'vv.......vv',
  'vbwwwwwwwbv',
  'bwwdwwwdwwb',
  'bwwdwwwdwwb',
  'vwwwwywwwwv',
  '.vwwwwwwwv.',
  'vbbvvbvvbbv',
  'vbbwbwbwbbv',
  '.vbbwbwbbv.',
  '..vbbbbbv..',
  '..yy...yy..',
];
const page = ['.wwww.', 'wbbbww', 'wwwwww', 'wbbwww', '.wwww.'];
const lens = ['.tt.', 't..t', 't..t', '.tt.', '...t'];
const star = ['.y.', 'ywy', '.y.'];
const dots = ['t.t.t'];

// Pupils look left (-1) or right (1); flap opens the wings; blink closes the eyes.
const EYES = { '-1': 'bwdwwwdwwwb', 0: 'bwwdwwwdwwb', 1: 'bwwwdwwwdwb' };
const WINGS = (x, y) => [[x - 2, y + 5, ['v.', 'bv', '.b']], [x + 11, y + 5, ['.v', 'vb', 'b.']]];

function frame({ size = 16, x = 2, y = 2, blink = false, look = 0, flap = false, props = [] } = {}) {
  const pixels = Array.from({ length: size }, () => Array(size).fill('.'));
  const face = owl.map((row, i) => (i === 3 || i === 4 ? (blink && i === 3 ? 'bwwwwwwwwwb' : EYES[look]) : row));
  for (const [left, top, rows] of [[x, y, face], ...(flap ? WINGS(x, y) : []), ...props]) {
    rows.forEach((row, dy) => [...row].forEach((pixel, dx) => {
      if (pixel !== '.') pixels[top + dy][left + dx] = pixel;
    }));
  }
  return pixels.map((row) => row.join(''));
}

const sprite = (fps, poses) => ({ fps, palette, frames: poses.map(frame) });
// Solo tricks on the 24 px stage, the owl where its 16 px idle sits there (4, 2 + its own 2, 2), so it never jumps.
const act = (fps, poses) => sprite(fps, poses.map((pose) => ({ size: 24, x: 6, ...pose, y: 4 + (pose.y ?? 0) })));
const ribbon = ['yy', 'yy', 'y.'];
const hoot = ['t.', '.t', 't.']; // its call, travelling right

export const PERPLEXITY_SPRITES = {
  'm-perplexity': sprite(3, [{}, { look: 1 }, { blink: true }, { look: -1 }]),
  'perplexity-move': sprite(6, [{}, { x: 3, y: 1, flap: true }, { x: 3 }, { x: 2, y: 1, flap: true }]),
  'perplexity-work': sprite(6, [
    { look: 1, props: [[10, 7, lens]] }, { look: 1, props: [[9, 6, lens]] },
    { props: [[8, 5, lens]] }, { look: 1, props: [[9, 6, lens]] },
  ]),
  'perplexity-think': sprite(3, [
    { look: -1, props: [[9, 1, ['t']]] }, { look: -1, props: [[9, 1, ['t.t']]] }, { props: [[9, 1, dots]] }, { blink: true },
  ]),
  'perplexity-wait': sprite(2, [
    { look: 1, props: [[14, 1, ['y', 'y', '.', 'y']]] }, {},
  ]),
  'perplexity-sleep': sprite(2, [
    { blink: true }, { blink: true, props: [[12, 1, ['ttt', '..t', '.t.', 'ttt']]] },
  ]),
  'perplexity-done': sprite(5, [
    {}, { y: 1, flap: true, props: [[13, 1, star]] }, { y: 0, flap: true, props: [[11, 3, star], [1, 1, star]] }, { blink: true },
  ]),
  'perplexity-oops': sprite(5, [
    { look: -1, props: [[14, 1, ['r', 'r', '.', 'r']]] }, { x: 3, look: 1, flap: true, props: [[13, 1, ['r', 'r', '.', 'r']]] }, {},
  ]),
  'perplexity-mini': { fps: 4, palette, frames: [
    ['.v....v.', '.vbbbbv.', 'bwwwwwwb', 'bwdwwdwb', 'bwwyywwb', '.vbwwbv.', '.vbbbbv.', '..y..y..'],
    ['.v....v.', '.vbbbbv.', 'bwwwwwwb', 'bwwwwwwb', 'bwwyywwb', '.vbwwbv.', '.vbbbbv.', '..y..y..'],
    ['.v....v.', '.vbbbbv.', 'bwwwwwwb', 'bwwdwwdb', 'bwwyywwb', '.vbwwbv.', '.vbbbbv.', '..y..y..'],
  ] },
  // Its own tricks: it indexes a page, reads through its lens, bookmarks, cites, files, flies and hoots.
  'perplexity-index': act(5, [
    { look: 1, props: [[18, 12, page]] }, { look: 1, props: [[18, 9, page]] },
    { look: 1, y: -1, props: [[18, 7, page], [15, 2, star]] }, { blink: true, props: [[18, 12, page]] },
  ]),
  'perplexity-lens': act(6, [
    { look: 1, props: [[18, 11, lens]] }, { look: 1, props: [[15, 8, lens]] },
    { look: 1, props: [[12, 6, lens]] }, { look: -1, props: [[1, 8, lens]] },
  ]),
  'perplexity-bookmark': act(5, [
    { props: [[17, 11, page]] }, { look: 1, props: [[17, 11, page], [20, 7, ribbon]] },
    { look: 1, props: [[17, 11, page], [20, 9, ribbon]] }, { flap: true, props: [[17, 11, page], [20, 9, ribbon]] },
  ]),
  'perplexity-cite': act(5, [
    { props: [[17, 12, page]] }, { look: 1, props: [[17, 12, page], [18, 9, ['t']]] },
    { look: 1, props: [[17, 12, page], [18, 9, ['t.t']]] }, { look: 1, props: [[17, 12, page], [18, 9, dots]] },
    { blink: true, y: -1, props: [[17, 12, page], [19, 7, star]] },
  ]),
  'perplexity-file': act(5, [
    { look: 1, props: [[17, 6, page]] }, { look: 1, props: [[17, 10, page]] },
    { look: 1, props: [[17, 14, page]] }, { flap: true, props: [[17, 18, ['ttttt', '.ttt.']]] },
  ]),
  'perplexity-fly': act(6, [
    { flap: true }, { flap: true, y: -2 }, { y: -3, look: 1 }, { flap: true, y: -2, props: [[19, 4, ['.b', 'w.']]] },
    { y: 0, props: [[19, 9, ['.b', 'w.']]] }, { blink: true, props: [[19, 15, ['.b', 'w.']]] },
  ]),
  'perplexity-hoot': act(4, [
    { look: -1 }, { look: 1 }, { y: -1, props: [[18, 6, hoot]] }, { props: [[18, 6, hoot], [20, 5, ['t.', '.t', '.t', 't.']]] },
    { blink: true },
  ]),
};
