// Pixel characters and room emblems (2026-12-11: "each business to have its own little animation ... make some
// little characters ... animated"). A sprite from sprites.js becomes one small SVG: one <g> per frame, one path per
// colour, and CSS steps through the frames (style.css .pix), so nothing runs in JavaScript. Shared with the phone page.
import { SPRITES, bodyAt } from './sprites.js';

const NS = 'http://www.w3.org/2000/svg';
const cache = new Map(); // sprite id -> frames as [[colour, path d], ...]

function framesOf(id) {
  if (cache.has(id)) return cache.get(id);
  const s = SPRITES[id];
  const frames = s ? s.frames.map((rows) => {
    const byColour = new Map();
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length;) {
        const c = row[x];
        let end = x + 1;
        while (end < row.length && row[end] === c) end++;
        if (c !== '.' && s.palette[c]) byColour.set(s.palette[c], (byColour.get(s.palette[c]) ?? '') + `M${x} ${y}h${end - x}v1h${x - end}z`);
        x = end;
      }
    });
    return [...byColour];
  }) : [];
  cache.set(id, frames);
  return frames;
}

export const hasPix = (id) => Boolean(SPRITES[id]);

// pix('construction') or pix('m-claude', 'mascot'): an <svg class="pix"> that animates while it carries .live.
export function pix(id, cls = '', live = true) {
  const svg = document.createElementNS(NS, 'svg');
  const size = SPRITES[id]?.frames[0]?.length ?? 16;
  const box = size === 24 ? 16 : size; // a 24 px act shows its body at the marks' scale; its props overflow the box
  const [x, y] = bodyAt(id);
  svg.setAttribute('viewBox', `${x} ${y} ${box} ${box}`);
  svg.setAttribute('class', `pix${cls ? ` ${cls}` : ''}${live ? ' live' : ''}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('shape-rendering', 'crispEdges');
  const frames = framesOf(id);
  const n = Math.min(8, frames.length); // the CSS has 2- to 8-frame cycles
  svg.dataset.pix = id; // which sprite it shows (the tests and the console read it)
  svg.dataset.n = String(Math.max(1, n));
  svg.style.setProperty('--dur', `${(n / (SPRITES[id]?.fps || 3)).toFixed(2)}s`);
  frames.slice(0, n).forEach((paths, i) => {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'pf');
    g.style.setProperty('--k', String(i ? -(n - i) / n : 0)); // frame i shows in the i-th slice of each cycle
    for (const [fill, d] of paths) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('fill', fill);
      p.setAttribute('d', d);
      g.append(p);
    }
    svg.append(g);
  });
  return svg;
}
