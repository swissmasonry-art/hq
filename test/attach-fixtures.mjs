// The two files the attachment tests send to a real engine: a picture with known shapes (a red circle and a yellow
// triangle on a blue field, the word PAPRIKA) and a one-line PDF whose secret word is PAPRIKA. Built under test-output/
// the first time, kept after. node test/attach-fixtures.mjs builds them by hand.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600">
  <rect width="900" height="600" fill="#1D4ED8"/>
  <circle cx="230" cy="300" r="150" fill="#E8383F"/>
  <polygon points="600,140 820,470 380,470" fill="#FACC15" stroke="#000" stroke-width="6"/>
  <text x="450" y="560" font-family="Helvetica" font-size="44" fill="#fff" text-anchor="middle">PAPRIKA 7231</text>
</svg>`;

// A one-line PDF, offsets in the xref table.
const LINE = 'BT /F1 24 Tf 72 700 Td (The secret word is PAPRIKA.) Tj ET';
const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
  `<< /Length ${LINE.length} >>\nstream\n${LINE}\nendstream`,
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
];
let pdf = '%PDF-1.4\n';
const offsets = [];
objects.forEach((body, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; });
const xref = pdf.length;
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

// Their paths: { pic, pdf }.
export async function fixtures(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const pic = path.join(dir, 'probe.png');
  const file = path.join(dir, 'probe.pdf');
  if (!fs.existsSync(pic)) await sharp(Buffer.from(SVG)).png().toFile(pic);
  if (!fs.existsSync(file)) fs.writeFileSync(file, pdf);
  return { pic, pdf: file };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { pic, pdf: file } = await fixtures(path.resolve('test-output/attach-probe'));
  console.log(pic, fs.statSync(pic).size, file, fs.statSync(file).size);
}
