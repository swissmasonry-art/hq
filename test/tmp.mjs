// A throwaway userData for one test run. A passing run removes its own; profiles older than a day are removed first.
// Each holds a copy of the voice model, and 91 of them had quietly filled 22 GB of the disk (2026-11-23).
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('test-output');
const DAY = 24 * 3600 * 1000;

export function userData() {
  fs.mkdirSync(out, { recursive: true });
  const now = Date.now();
  for (const name of fs.readdirSync(out)) {
    if (!name.startsWith('userdata-')) continue;
    try {
      const dir = path.join(out, name);
      if (now - fs.statSync(dir).mtimeMs > DAY) fs.rmSync(dir, { recursive: true, force: true });
    } catch { /* a test that is running now holds it */ }
  }
  const dir = fs.mkdtempSync(path.join(out, 'userdata-'));
  process.on('exit', (code) => { if (code === 0) fs.rmSync(dir, { recursive: true, force: true }); }); // a passing run leaves nothing behind (328 MB each); a failed one stays to be read
  return dir;
}
