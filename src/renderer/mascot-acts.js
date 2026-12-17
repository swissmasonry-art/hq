// New solo acts, drawn on the 24px centerpiece stage. Props sit on their own palette.
const INK = { k: '#304052', w: '#f7eee0', t: '#67d8d0', y: '#ffd27a', p: '#ff91a9', v: '#b89bff', g: '#93e09b' };
// Props are drawn in capitals, so a body colour that shares a letter (Perplexity's lapis v, Local's brass g) keeps its own.
const PROP_INK = Object.fromEntries(Object.entries(INK).map(([letter, color]) => [letter.toUpperCase(), color]));
const prop = (x, y, pixels) => [x, y, pixels.split(' ')];
const sparkle = (x, y, c = 'y') => prop(x, y, `.${c}. ${c}w${c} .${c}.`);
const mug = prop(15, 12, 'www. wwww ywyw kkk.');
const plane = (x, y) => prop(x, y, 'w... www. wwwy .w..');
const needle = (x, y) => prop(x, y, '...w ..tw .tk. k...');
const chip = prop(15, 13, '.t.t. tkkkt .kwk. tkkkt .t.t.');
const tower = (height) => prop(18, 18 - height * 3, ['tttt twwt kkkk', 'yyyy ywwy kkkk', 'vvvv vwwv kkkk'].slice(0, height).reverse().join(' '));
const fish = (x, y, color) => prop(x, y, `.${color}.${color} ${color}w${color}. .${color}.${color}`);
const seed = prop(15, 17, 'kkkkk .kyk.');
const plant = (height) => prop(15, 17 - height, [...['..g..', '.ggg.', 'g.g.g', '..g..'].slice(-height), 'kkkkk', '.kyk.'].join(' '));
const ring = (x, y, c = 't') => prop(x, y, `.${c}${c}. ${c}..${c} ${c}..${c} .${c}${c}.`);

const rack = (lit) => prop(18, 8, ['kkkkk', ...[0, 1, 2].flatMap((j) => [`k${'tgy'[j]}w${lit === j ? 'y' : 'k'}k`, 'kkkkk']), '.k.k.'].join(' '));
const plug = (x) => prop(x, 13, 'kk... kkwww kk...');
const flake = (x, y) => prop(x, y, '.t.t. ..t.. ttwtt ..t.. .t.t.');
const llama = (x, step) => prop(x, 19, `ww... kw... .wwww .wwww ${step ? '.w.w.' : 'w...w'}`);
const moon = (x, y) => prop(x, y, '.yy. yy.. yy.. .yy.');
const globe = (turn) => prop(18, 9, ['.ttt. t.t.t ttttt t.t.t .ttt.', '.ttt. tt..t ttttt tt..t .ttt.', '.ttt. t..tt ttttt t..tt .ttt.'][turn]);
const books = (n) => prop(18, 16 - n * 2, ['yyyyy ywwwy', 'ppppp pwwwp', 'ttttt twwwt'].slice(3 - n).join(' '));
const scroll = (n) => prop(17, 12, ['wwwwww', n > 0 ? 'wkkkkw' : 'wwwwww', n > 1 ? 'wkkkww' : 'wwwwww', n > 2 ? 'wkkwww' : 'wwwwww', 'wwwwww'].join(' '));
const quill = (x, y) => prop(x, y, '..w .ww ww. k..');

const ACTS = {
  claude: {
    coffee: [4, [mug], [mug, prop(16, 9, '.w. w..')], [mug, prop(16, 7, 'w.. ..w .w.')], [mug, prop(15, 6, '..w w..')]],
    'paper-plane': [6, [plane(15, 12)], [plane(17, 9)], [plane(19, 5)], [plane(15, 2), sparkle(19, 5)], [plane(9, 1)], [plane(4, 4)], []],
    lantern: [5, [prop(16, 11, '.k. kyk kwk .k.')], [sparkle(16, 10), prop(17, 13, 'yk .k')], [sparkle(15, 8), sparkle(20, 11)], [sparkle(16, 10)], []],
    headphones: [4, [prop(7, 5, '.vvvvvvvv. vk......kv v........v')], [prop(7, 5, '.vvvvvvvv. vk......kv v........v'), prop(18, 2, '.yy .y. yy.')], [0, -1, prop(7, 4, '.vvvvvvvv. vk......kv v........v'), prop(19, 1, '.tt .t. tt.')], [prop(7, 5, '.vvvvvvvv. vk......kv v........v')]],
    telescope: [5, [prop(15, 11, '...w ..ty .tk kk.')], [prop(15, 8, '...w ..ty .tk kk.'), sparkle(19, 3)], [prop(15, 8, '...w ..ty .tk kk.'), sparkle(20, 2, 't')], [prop(17, 11, '...w ..ty .tk kk.')]],
  },
  codex: {
    solder: [6, [chip], [chip, needle(16, 8)], [chip, needle(16, 9), sparkle(20, 11)], [chip, prop(20, 9, '.w. w..')], [chip]],
    stack: [5, [tower(1)], [tower(1), prop(18, 9, 'yyyy ywwy kkkk')], [tower(2)], [tower(2), prop(18, 5, 'vvvv vwwv kkkk')], [tower(3), sparkle(20, 5)], [tower(3)]],
    radar: [7, [ring(17, 6)], [ring(17, 6), prop(18, 7, '.y y.')], [ring(17, 6), prop(18, 7, 'yy ..')], [ring(17, 6), prop(18, 7, 'y. .y')], [ring(17, 6), prop(18, 7, 'y. y.')], [ring(17, 6), sparkle(20, 10)]],
    'drone-dock': [6, [prop(15, 16, 'ttttt .kkk.')], [prop(15, 13, 'ttttt .kwk.')], [prop(17, 9, 'ttttt .kwk.')], [prop(17, 5, 'ttttt .kwk.'), sparkle(19, 2)], [prop(15, 10, 'ttttt .kwk.')], [prop(15, 16, 'ttttt .kkk.')]],
  },
  glm: {
    pearl: [5, [prop(17, 15, 'p...p .ppp. ..p..')], [prop(17, 14, 'p...p .pwp. ..p..')], [prop(17, 15, 'p...p .ppp. ..p..'), sparkle(18, 10)], [sparkle(17, 7, 't')], [prop(17, 15, 'p...p .ppp. ..p..')]],
    'fish-school': [6, [fish(1, 4, 'y'), fish(0, 10, 'p')], [fish(5, 3, 'y'), fish(2, 10, 'p')], [fish(10, 2, 'y'), fish(5, 9, 'p')], [fish(15, 3, 'y'), fish(12, 8, 'p')], [fish(19, 4, 'y'), fish(17, 9, 'p')], [fish(19, 10, 'p')]],
    'ink-cloud': [5, [prop(14, 9, '.v. v.v .v.')], [prop(16, 7, '.vv. vvpv .vv.')], [prop(17, 5, '.vpv. vvppv .vpv.')], [prop(18, 4, 'v...v ..p.. .v.v.')], [prop(20, 4, '..v v..')], []],
    'hoop-dive': [6, [ring(17, 9)], [1, -2, ring(17, 9)], [3, -3, ring(16, 10), sparkle(20, 7)], [3, -1, ring(15, 11)], [1, 1, ring(16, 11)], [ring(17, 9)]],
  },
  gemini: {
    'moon-orbit': [6, [ring(3, 13, 'v')], [ring(0, 8, 'v')], [ring(4, 2, 'v')], [ring(12, 0, 'v')], [ring(18, 4, 'v')], [ring(19, 11, 'v')], [ring(14, 16, 'v')], [ring(7, 17, 'v')]],
    eclipse: [5, [sparkle(19, 7)], [prop(17, 6, '.yy. ykkw ykkw .yy.')], [ring(18, 6, 'y')], [prop(19, 6, '.yy. wkkw wkkw .yy.')], [sparkle(20, 7)]],
    spectrum: [7, [prop(17, 7, 'v.. vv. vvv')], [prop(17, 7, 'v.y vvt vvv')], [prop(17, 7, 'v.yy vvtt vvvv')], [prop(17, 7, 'v.yyyy vvtttt vvvvvv')], [prop(17, 7, 'v.yy vvtt vvvv'), sparkle(20, 11, 'p')]],
    'stardust-map': [5, [sparkle(2, 4, 'v')], [sparkle(2, 4, 'v'), prop(5, 3, '..p .p. p..')], [sparkle(2, 4, 'v'), sparkle(8, 0), prop(5, 3, '..p .p. p..')], [sparkle(8, 0), prop(11, 1, '..p...p .p...p. p...p..'), sparkle(19, 1, 't')], [sparkle(19, 1, 't')]],
  },
  free: {
    'seed-plot': [4, [seed], [seed, prop(17, 14, '.t.')], [plant(2)], [plant(3)], [plant(4), sparkle(20, 11)], [plant(4)]],
    bee: [7, [fish(5, 2, 'y')], [fish(11, 1, 'y')], [fish(17, 3, 'y')], [fish(20, 7, 'y')], [fish(17, 11, 'y')], [fish(11, 15, 'y')], [fish(6, 13, 'y')]],
    'mushroom-ring': [5, [prop(4, 16, '.pp. pppp .ww.')], [prop(4, 15, '.pp. pwpp .ww.'), prop(17, 16, '.vv. vvvv .ww.')], [prop(4, 15, '.pp. ppwp .ww.'), prop(17, 15, '.vv. vwvv .ww.'), sparkle(18, 12)], [prop(4, 16, '.pp. pppp .ww.'), prop(17, 16, '.vv. vvvv .ww.')]],
    'watering-can': [5, [prop(15, 12, 't..... tttt.. .twtt. .ttt..')], [prop(15, 10, 't..... tttt.. .twt.t .ttt..'), prop(20, 14, '.t. t..')], [prop(15, 10, 't..... tttt.. .twt.t .ttt..'), prop(20, 16, 't.. .t.')], [plant(3), sparkle(19, 11, 't')], [plant(4)]],
  },
  // Perplexity's owl and Local's workstation (2026-12-15): their own props, drawn on the shared 24 px stage.
  perplexity: {
    'moon-watch': [4, [moon(19, 11)], [moon(19, 8)], [moon(19, 4), sparkle(1, 2, 't')], [0, -1, moon(19, 2), sparkle(1, 2, 't'), sparkle(3, 8)], [moon(19, 2), sparkle(3, 8)], [moon(19, 2)]],
    globe: [6, [globe(0)], [globe(1)], [globe(2)], [globe(0), sparkle(20, 4, 't')], [globe(1)], [globe(2)]],
    'book-stack': [4, [books(1)], [books(2)], [books(3)], [0, -1, books(3), sparkle(19, 7)], [books(3)]],
    quill: [5, [scroll(0), quill(21, 9)], [scroll(1), quill(21, 10)], [scroll(2), quill(20, 11)], [scroll(3), quill(19, 12), sparkle(20, 6)], [scroll(3)]],
  },
  local: {
    'server-rack': [6, [rack(0)], [rack(1)], [rack(2)], [rack(0), sparkle(20, 4, 't')], [rack(1)], [rack(2)]],
    'power-plug': [5, [plug(19)], [plug(18)], [plug(17), sparkle(16, 10)], [0, -1, plug(17), sparkle(18, 2)], [plug(17)]],
    cooldown: [4, [flake(19, 0)], [flake(19, 4)], [flake(18, 8), flake(1, 1)], [flake(19, 12), flake(1, 5)], [sparkle(19, 14, 't'), flake(1, 9)], [sparkle(1, 13, 't')]],
    llama: [6, [llama(19, 0)], [llama(15, 1)], [llama(11, 0)], [llama(7, 1), prop(12, 0, 'p.p ppp .p.')], [llama(3, 0)], [llama(0, 1)]],
  },
};

// Where the 16 px body sits on these 24 px acts. pix() and the centerpiece line every sprite up on its body, so an
// act draws the character at the same size and place as its 16 px marks (2026-12-16: the new acts shrank it).
const AT = [4, 3];

export function addMascotActs(sprites) {
  const names = {};
  for (const [engine, entries] of Object.entries(ACTS)) {
    const base = sprites[`m-${engine}`];
    const prefix = engine === 'claude' ? 'clawd' : engine;
    names[engine] = Object.entries(entries).map(([name, [fps, ...poses]]) => {
      const id = `${prefix}-${name}`;
      const frames = poses.map((pose, i) => {
        const [dx, dy, ...props] = typeof pose[0] === 'number' ? pose : [0, 0, ...pose];
        const cells = Array.from({ length: 24 }, () => Array(24).fill('.'));
        for (const [left, top, rows, ink] of [[AT[0] + dx, AT[1] + dy, base.frames[i % base.frames.length], false], ...props.map((p) => [...p, true])]) {
          rows.forEach((row, y) => [...row].forEach((color, x) => {
            if (color !== '.') cells[top + y][left + x] = ink ? color.toUpperCase() : color;
          }));
        }
        return cells.map((row) => row.join(''));
      });
      sprites[id] = { fps, frames, palette: { ...base.palette, ...PROP_INK }, at: AT };
      return id;
    });
  }
  return names;
}
