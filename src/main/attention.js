// The folders HQ opens: Home (~) plus every HQ room, read from ~/HQ at launch. Open items come from each room's now.md.
// The only write: closeItem, when he marks an item done on the phone (the line moves from now.md to log.md).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { owner } from './config.js';

const home = os.homedir();
const HQ = path.join(home, 'HQ');
const NAMES = { os: 'OS', ai: 'AI' };
const title = (slug) => slug.split('-').map((w) => NAMES[w] ?? (w[0].toUpperCase() + w.slice(1))).join(' ');

function readRooms() {
  const rooms = { home: { id: 'home', name: 'Home', cwd: home, now: null } };
  let dirs = [];
  try { dirs = fs.readdirSync(HQ, { withFileTypes: true }); } catch { return rooms; }
  for (const d of dirs) {
    if (!d.isDirectory() || d.name.startsWith('_') || d.name.startsWith('.')) continue;
    const cwd = path.join(HQ, d.name);
    if (!fs.existsSync(path.join(cwd, 'CLAUDE.md'))) continue; // a room is a folder with a contract
    rooms[d.name] = { id: d.name, name: title(d.name), cwd, now: path.join(cwd, 'now.md') };
  }
  return rooms;
}

// Kept under its old name: engine, phone and window all key folders by it.
export const BUSINESSES = readRooms();

const OPEN_LINE = /^\s*[-*]\s+(?:\[ \]\s+(?:\d{4}-\d{2}-\d{2}:?\s+)?|\d{4}-\d{2}-\d{2}:?\s+)(.+?)\s*$/;
const MAX_ITEMS_PER_ROOM = 3; // the home screen shows the top of each list, not the whole file

export function parseNow(text) {
  const items = [];
  for (const line of text.split('\n')) {
    const m = OPEN_LINE.exec(line);
    if (m) items.push(m[1]);
  }
  return items;
}

// A short name for one open line, stable while the line is unchanged: the phone sends it back to close that line.
export const itemId = (line) => createHash('sha1').update(line).digest('hex').slice(0, 12);
// His step: the line starts with his name (after a date), or names him in capitals ("… the owner: yes/no …").
// The name is the owner's (config.js): his Mac account name unless ~/HQ/_system/hq-app.json says otherwise.
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const who = () => esc(owner() || 'owner');
export const isMine = (line) => new RegExp(`^(?:[\\d-]{10}\\s+(?:[\\d:]{5}\\s+)?)?(?:\\*\\*)?${who()}\\b`, 'i').test(line) || new RegExp(`\\b${who().toUpperCase()}\\b`).test(line);

// What the window shows of a line: no owner tag, no name (HQ never shows or says it), no markdown marks.
// The raw line stays in `text` for the routines, which read who owns what.
export function tidyItem(line) {
  return line
    .replace(new RegExp(`^(?:${who()}|claude|codex|glm)\\b(?:,\\s*(?:by|in|about)\\b[^:,]{0,40})?[:,]\\s*`, 'i'), '') // "the owner: …", "Claude, by 2026-11-26: …", "the owner, …"
    .replace(new RegExp(`\\s*\\((?:[^()]|\\([^()]*\\))*\\b${who()}\\b(?:[^()]|\\([^()]*\\))*\\)`, 'gi'), '') // "(2026-11-08 "Approve all")"
    .replace(new RegExp(`\\b${who()}'s\\b`, 'gi'), 'your').replace(new RegExp(`\\b${who()}\\b`, 'gi'), 'you')
    .replace(/\*\*|`/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/^\S+/, (w) => (/[/.]/.test(w) ? w : w[0].toUpperCase() + w.slice(1))); // a path keeps its case
}

const PHONE_ITEMS = 4;       // per room on the phone: his steps first
const PHONE_TEXT_MAX = 1500; // a few lines hold several steps; the phone shows three lines and the rest on a tap

// Each room on the phone: how many lines are open, how many are his, and the top of the list (his first).
export function roomStatus() {
  const out = [];
  for (const biz of Object.values(BUSINESSES)) {
    if (!biz.now) continue;
    let text = '';
    try { text = fs.readFileSync(biz.now, 'utf8'); } catch { /* room without now.md */ }
    const lines = parseNow(text).map((line) => ({ id: itemId(line), show: tidyItem(line).slice(0, PHONE_TEXT_MAX), mine: isMine(line) }));
    const items = [...lines.filter((i) => i.mine), ...lines.filter((i) => !i.mine)].slice(0, PHONE_ITEMS);
    out.push({ biz: biz.id, name: biz.name, open: lines.length, mine: lines.filter((i) => i.mine).length, items });
  }
  return out;
}

// He marked an open item done on the phone: the line leaves now.md and a dated line opens log.md (newest first),
// as the rooms close items by hand. A line that changed since the phone read it is left alone.
export function closeItemIn(nowFile, logFile, id, when = new Date()) {
  const lines = fs.readFileSync(nowFile, 'utf8').split('\n');
  const at = lines.findIndex((line) => { const m = OPEN_LINE.exec(line); return m && itemId(m[1]) === id; });
  if (at < 0) return { ok: false, note: 'That item changed on the Mac: nothing was closed.' };
  const [line] = lines.splice(at, 1);
  const show = tidyItem(OPEN_LINE.exec(line)[1]);
  const day = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`;
  const entry = `- ${day} Closed from the phone: ${show.length > 300 ? `${show.slice(0, 299)}…` : show} -> now.md`;
  let log = '';
  try { log = fs.readFileSync(logFile, 'utf8'); } catch { /* no log yet */ }
  const rows = log ? log.split('\n') : ['# Log', ''];
  const first = rows.findIndex((r) => /^\s*-?\s*\d{4}-\d{2}-\d{2}\b/.test(r)); // the newest entry
  rows.splice(first < 0 ? rows.length : first, 0, entry);
  fs.writeFileSync(`${nowFile}.hq-tmp`, lines.join('\n'));
  fs.renameSync(`${nowFile}.hq-tmp`, nowFile); // a reader never sees half a file
  fs.writeFileSync(`${logFile}.hq-tmp`, rows.join('\n'));
  fs.renameSync(`${logFile}.hq-tmp`, logFile);
  return { ok: true, show };
}

export function closeItem(biz, id) {
  const room = BUSINESSES[biz];
  if (!room?.now || typeof id !== 'string' || !/^[0-9a-f]{12}$/.test(id)) return { ok: false };
  try { return closeItemIn(room.now, path.join(room.cwd, 'log.md'), id); } catch { return { ok: false, note: 'The room\'s now.md could not be changed.' }; }
}

export function readOpenItems() {
  const out = [];
  for (const biz of Object.values(BUSINESSES)) {
    if (!biz.now) continue;
    let text = '';
    try { text = fs.readFileSync(biz.now, 'utf8'); } catch { /* room without now.md */ }
    for (const line of parseNow(text).slice(0, MAX_ITEMS_PER_ROOM)) out.push({ biz: biz.id, bizName: biz.name, text: line, show: tidyItem(line) });
  }
  return out;
}
