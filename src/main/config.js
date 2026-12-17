// Optional per-person settings: ~/HQ/_system/hq-app.json, e.g. { "owner": "Sam", "engines": ["claude", "codex"] }.
// Missing file or keys: the owner is the Mac account's name and every engine shows.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FILE = path.join(os.homedir(), 'HQ', '_system', 'hq-app.json');
let cached = null;

export function config() {
  if (cached) return cached;
  try { cached = JSON.parse(fs.readFileSync(FILE, 'utf8')) ?? {}; } catch { cached = {}; }
  return cached;
}
// Whose steps a room's now.md lines are: HQ_OWNER, then the file, then the account name.
export const owner = () => String(process.env.HQ_OWNER || config().owner || os.userInfo().username || '').trim();
export const engines = () => (Array.isArray(config().engines) && config().engines.length ? config().engines.map(String) : null);
