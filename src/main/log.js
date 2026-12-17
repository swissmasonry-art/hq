// Events only. Never prompts, replies, file contents or secrets.
import fs from 'node:fs';
import path from 'node:path';

let file = null;

export function initLog(dir) {
  fs.mkdirSync(dir, { recursive: true });
  file = path.join(dir, 'hq.log');
  try {
    if (fs.statSync(file).size > 1_000_000) fs.renameSync(file, `${file}.1`);
  } catch { /* first run */ }
}

export function log(event, data) {
  if (!file) return;
  const line = `${new Date().toISOString()} ${event}${data ? ' ' + JSON.stringify(data) : ''}\n`;
  try { fs.appendFileSync(file, line); } catch { /* logging must never break the app */ }
}
