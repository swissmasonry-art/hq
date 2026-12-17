// Reuse Codex's body pixels; only the cap, tassel and study props are new.
export function codexStudentSprites(codex, mini) {
  const palette = { ...codex.palette, k: '#181E39', h: '#394867', y: '#F6C65B', w: '#F1ECDD', t: '#68DECA' };
  const cap = ['....k....', '..kkkkk..', 'kkkkkkkkk', '..hhhhh..'];
  const page = ['wwwwww', 'wccccw', 'wwwwww', 'wcccww', 'wwwwww', 'wwwwww'];
  const pencil = ['.y', 'y.', 'd.'];
  const diploma = ['wwwww', 'wwyww'];
  const book = (open) => open ? ['.wwww.wwww.', 'wwccwwwccww', 'wwwwwwwccww', '.wwwwcwwww.'] : ['.cccc.', 'cwwwwc', 'cwwwwc', '.cccc.'];
  function frame({ pose = 0, dx = 0, dy = 0, capY = 0, swing = 0, props = [] } = {}) {
    const cells = Array.from({ length: 16 }, () => Array(16).fill('.'));
    function draw(x, y, rows) {
      rows.forEach((row, j) => [...row].forEach((pixel, i) => {
        if (pixel !== '.' && cells[y + j]?.[x + i] !== undefined) cells[y + j][x + i] = pixel;
      }));
    }
    // Clear the antenna so the mortarboard sits on the original head.
    draw(dx, dy, codex.frames[pose % codex.frames.length].map((row, y) => y < 4 ? '.'.repeat(16) : row));
    draw(4 + dx, capY, cap);
    draw(12 + dx + swing, capY + 2, ['y', 'y', 'y', 'yy']);
    for (const [x, y, rows] of props) draw(x, y, rows);
    return cells.map((row) => row.join(''));
  }
  const sprite = (fps, poses) => ({ fps, palette, frames: poses.map(frame) });
  const toss = [{}, { capY: -1, dy: -1 }, { capY: -3 }, { capY: -2, swing: 1 }, {}];
  const miniature = (blink) => {
    const cells = mini.frames[blink ? mini.frames.length - 1 : 0].map((row) => [...row]);
    const hat = ['..kk..', 'kkkkkk', '.hhhk.'];
    hat.forEach((row, y) => [...row].forEach((pixel, x) => { if (pixel !== '.') cells[y][x + 1] = pixel; }));
    cells[2][6] = 'y'; cells[3][6] = 'y';
    return cells.map((row) => row.join(''));
  };
  return {
    'm-codex-student': sprite(3, [{}, { swing: 1 }, { pose: 2 }, {}]),
    'codex-student-move': sprite(6, [{}, { dx: 1, dy: -1, capY: -1 }, { dx: 1 }, { dy: -1, capY: -1, swing: 1 }]),
    'codex-student-work': sprite(6, [0, 1, 2, 1].map((i) => ({ props: [[10, 9, page], [11 + i, 9, pencil]] }))),
    'codex-student-think': sprite(3, [{}, { props: [[1, 1, ['t']]] }, { props: [[0, 1, ['t.t']]] }, { swing: 1 }]),
    'codex-student-wait': sprite(2, [{ props: [[0, 2, ['y', 'y', '.', 'y']]] }, { pose: 2 }]),
    'codex-student-sleep': sprite(2, [{ pose: 2 }, { pose: 2, props: [[0, 0, ['ttt', '..t', '.t.', 'ttt']]] }]),
    'codex-student-done': sprite(5, toss),
    'codex-student-oops': sprite(5, [{ dx: -1 }, { dx: 1, swing: 1 }, { props: [[0, 1, ['y', 'y', '.', 'y']]] }, {}]),
    'codex-student-mini': { fps: 3, palette, frames: [miniature(false), miniature(true)] },
    'codex-student-study': sprite(4, [false, true, true, false].map((open, i) => ({ swing: i % 2, props: [[open ? 2 : 5, 11, book(open)]] }))),
    'codex-student-highlight': sprite(5, [0, 1, 2, 3].map((i) => ({ props: [[10, 9, page], [10, 11, ['t'.repeat(i + 1)]], [10 + i, 8, ['yy', 'yt']]] }))),
    'codex-student-notes': sprite(5, [0, 1, 2, 3].map((i) => ({ props: [[10, 9, page], [10, 13, ['c'.repeat(i + 1)]], [11 + i, 11, pencil]] }))),
    // Its diploma comes out, the cap flies higher than at an ordinary finish, a gold spark where it lands.
    'codex-student-graduate': sprite(5, [{ props: [[10, 11, diploma]] }, { capY: -2, props: [[10, 10, diploma]] },
      { capY: -3, swing: 1, props: [[10, 10, diploma], [1, 0, ['.y.', 'yyy', '.y.']]] }, { capY: -1, props: [[10, 11, diploma]] }, {}]),
  };
}
