// Builds build/icon.icns (and the phone's icons via phone/build.sh) from Clawd's own sprite (2026-12-12:
// "instead of the rose, it becomes the Claude mascot"): pixel-exact on the near-black tile, a warm glow behind him and
// a soft shadow under his feet, normal macOS padding. Also renders the stills shown when WebGL2 is missing for the
// Codex crystal and the GLM medusa from the real WebGL forms.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { SPRITES } from '../src/renderer/sprites.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'build');
const electron = path.join(root, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const master = path.join(out, 'icon-1024.png');
fs.mkdirSync(out, { recursive: true });

// Clawd's standing frame, cropped to his body, centred on the tile.
export function clawdIconSvg(size = 1024) {
  const { palette, frames } = SPRITES['m-claude'];
  const rows = frames[0];
  const lit = rows.map((r, y) => [...r].some((c) => c !== '.') ? y : -1).filter((y) => y >= 0);
  const top = lit[0], h = lit.at(-1) - top + 1, w = rows[0].length;
  const px = Math.floor(size * 0.56 / w);
  const ox = Math.round((size - w * px) / 2), oy = Math.round(size * 0.52 - (h * px) / 2);
  const cells = [];
  rows.forEach((r, y) => [...r].forEach((c, x) => {
    if (palette[c]) cells.push(`<rect x="${ox + x * px}" y="${oy + (y - top) * px}" width="${px}" height="${px}" fill="${palette[c]}"/>`);
  }));
  const tile = size * 0.8, t0 = (size - tile) / 2, rad = tile * 0.225;
  const feet = oy + h * px;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">
<defs>
  <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17171c"/><stop offset="1" stop-color="#0a0a0d"/></linearGradient>
  <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#d97757" stop-opacity=".52"/><stop offset=".55" stop-color="#d97757" stop-opacity=".1"/><stop offset="1" stop-color="#d97757" stop-opacity="0"/></radialGradient>
  <radialGradient id="shadow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#000" stop-opacity=".7"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
  <clipPath id="clip"><rect x="${t0}" y="${t0}" width="${tile}" height="${tile}" rx="${rad}"/></clipPath>
</defs>
<rect x="${t0}" y="${t0}" width="${tile}" height="${tile}" rx="${rad}" fill="url(#tile)" shape-rendering="geometricPrecision"/>
<g clip-path="url(#clip)" shape-rendering="geometricPrecision">
  <ellipse cx="${size / 2}" cy="${oy + (h * px) / 2}" rx="${size * 0.42}" ry="${size * 0.36}" fill="url(#glow)"/>
  <ellipse cx="${size / 2}" cy="${feet + px * 0.4}" rx="${w * px * 0.42}" ry="${px * 0.9}" fill="url(#shadow)"/>
</g>
<rect x="${t0 + 1}" y="${t0 + 1}" width="${tile - 2}" height="${tile - 2}" rx="${rad}" fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="2" shape-rendering="geometricPrecision"/>
${cells.join('')}
</svg>`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await sharp(Buffer.from(clawdIconSvg(1024))).png().toFile(master);

  // The other engines' forms (Codex crystal, GLM medusa) get their stills from the real WebGL renderer.
  const img = path.join(root, 'src/renderer/assets/img');
  execFileSync(electron, [path.join(root, 'scripts/render-forms.cjs'), img, 'crystal', 'medusa'], {
    env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', TMPDIR: process.env.TMPDIR ?? '/tmp' },
    stdio: 'inherit',
  });
  for (const name of ['crystal-still.png', 'medusa-still.png']) execFileSync('sips', ['-z', '1000', '1000', path.join(img, name)], { stdio: 'ignore' });

  const set = path.join(out, 'icon.iconset');
  fs.rmSync(set, { recursive: true, force: true });
  fs.mkdirSync(set);
  for (const size of [16, 32, 128, 256, 512]) {
    // Small sizes are rendered straight from the vector, so his pixels stay crisp instead of a blurred downscale.
    for (const [scale, name] of [[1, `icon_${size}x${size}.png`], [2, `icon_${size}x${size}@2x.png`]]) {
      await sharp(Buffer.from(clawdIconSvg(size * scale))).png().toFile(path.join(set, name));
    }
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(out, 'icon.icns')]);
  fs.rmSync(set, { recursive: true, force: true });
  console.log('icon ok', fs.statSync(path.join(out, 'icon.icns')).size);
}
