// Attachments on the Mac. A file he picks stays where it is and goes by its path. A picture he pastes, or a file from the
// phone, is saved under ~/HQ/_inbox/attachments/<day>/: never in the app's own folder, which the engines may not read.
// Pictures also go inline, shrunk to what the models read and turned the right way up, to the engines that read them.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { log } from './log.js';
import { FILES_MAX, UPLOAD_MAX, VIDEO_MAX, attachText, extOf, imageType, isVideo } from '../renderer/attachments.js';

export const store = () => process.env.HQ_ATTACH_DIR || path.join(os.homedir(), 'HQ', '_inbox', 'attachments');
export { UPLOAD_MAX };
export const STORE_MAX = 2 * 1024 * 1024 * 1024; // everything in the store together: nothing is deleted by itself, so it must stop somewhere
const EDGE = 1600; // px on the long edge: Claude reads no more than 1568, so more only costs upload time
const INLINE_MAX = 5 * 1024 * 1024; // the API's limit per picture, measured on the base64 text (4/3 of the bytes)
const base64Size = (bytes) => Math.ceil(bytes / 3) * 4;
const PIXEL_MAX = 64e6; // a 48 MP phone photo is 48.8 MP; past it a picture costs gigabytes to open
const INLINE_TOTAL = 18 * 1024 * 1024; // all the pictures of one message: the whole request to Claude may be 32 MB
const TYPE_OF_FORMAT = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const ODD_PICTURE = /\.(heic|heif|avif|tiff?|bmp|psd|ico|jxl)$/i; // pictures no engine reads inline
// HEIC and HEIF by their bytes: WebKit labels a file by its extension, Android often sends no type at all.
const isHeif = (bytes) => /^ftyp(heic|heix|mif1|hevc|mif2)/.test(bytes.toString('latin1', 4, 12));
const run = promisify(execFile);
const stemOf = (name) => (name.lastIndexOf('.') > 0 ? name.slice(0, name.lastIndexOf('.')) : name);

// A name that is only a name: the last part of a path, no control characters, never empty.
export function safeName(name, fallback = 'file') {
  const last = String(name ?? '').normalize('NFC').split(/[/\\]/).pop();
  const clean = last.replace(/[:\u0000-\u001f\u007f]/g, '_').replace(/^\.+/, '').trim();
  const ext = /\.[A-Za-z0-9]{1,5}$/.exec(clean)?.[0] ?? ''; // a long name keeps its kind: engines and the chat go by it
  return (clean.length > 120 ? clean.slice(0, 120 - ext.length) + ext : clean) || fallback;
}

const dayFolder = (dir) => {
  const day = new Date();
  return path.join(dir, `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`);
};

const reserved = new Map(); // staged video path -> full declared size
const PARTIAL_VIDEO = /^\.hq-video-[0-9a-f-]{36}\.part$/;
const ABANDONED_MS = 15 * 60 * 1000;
let storeTurn = Promise.resolve();
function changeStore(task) {
  const run = storeTurn.then(task);
  storeTurn = run.catch(() => {});
  return run;
}

export async function used(dir = store()) {
  dir = path.resolve(dir);
  let total = 0;
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true }).catch((err) => {
    if (err.code !== 'ENOENT') throw err;
    return [];
  });
  for (const e of entries) {
    if (!e.isFile()) continue;
    const file = path.join(e.parentPath, e.name);
    if (reserved.has(file)) { total += reserved.get(file); continue; }
    const stat = await fs.stat(file).catch((err) => {
      if (err.code !== 'ENOENT') throw err;
    });
    if (!stat) continue;
    if (PARTIAL_VIDEO.test(e.name) && Date.now() - stat.mtimeMs > ABANDONED_MS) await fs.rm(file, { force: true });
    else total += stat.size;
  }
  return total;
}

async function roomFor(dir, size) {
  if ((await used(dir)) + size > STORE_MAX) throw Object.assign(new Error('the attachments folder is full'), { code: 'ENOSPC' });
}

// Publish under the day's folder without overwriting a file with the same name.
async function publish(folder, name, size, save) {
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  const ext = name.slice(stemOf(name).length);
  let file = path.join(folder, name);
  for (let n = 2; ; n++) {
    try {
      await save(file);
      return { path: file, name: path.basename(file), size };
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
    file = path.join(folder, `${stemOf(name)}-${n}${ext}`);
  }
}

export function saveBytes(bytes, name, dir = store(), signal) {
  return changeStore(async () => {
    await roomFor(dir, bytes.length);
    return publish(dayFolder(dir), safeName(name), bytes.length, (file) => {
      signal?.throwIfAborted();
      return fs.writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
    });
  });
}

export function startVideo(size, dir = store()) {
  return changeStore(async () => {
    if (!Number.isSafeInteger(size) || size < 0 || size > VIDEO_MAX) throw Object.assign(new Error('the video is over 1 GB'), { code: 'VIDEO_SIZE' });
    await roomFor(dir, size);
    const folder = dayFolder(path.resolve(dir));
    await fs.mkdir(folder, { recursive: true, mode: 0o700 });
    const temp = path.join(folder, `.hq-video-${randomUUID()}.part`);
    await fs.writeFile(temp, '', { flag: 'wx', mode: 0o600 });
    reserved.set(temp, size);
    return temp;
  });
}

async function discardVideo(temp) {
  try { await fs.rm(temp, { force: true }); } finally { reserved.delete(temp); }
}

export const cancelVideo = (temp) => changeStore(() => discardVideo(temp));

export function finishVideo(temp, name, signal) {
  return changeStore(async () => {
    const size = reserved.get(temp);
    try {
      if ((await fs.stat(temp)).size !== size) throw new Error('incomplete video');
      return await publish(path.dirname(temp), safeName(name, 'video'), size, (file) => {
        signal?.throwIfAborted();
        return fs.link(temp, file);
      });
    } finally {
      await discardVideo(temp);
    }
  });
}

export async function keepVideo(file, dir = store()) {
  const stat = await fs.stat(file);
  if (!stat.isFile()) throw new Error('video path is not a file');
  const { size } = stat;
  if (await inside(file, dir)) return { path: file, name: path.basename(file), size };
  const temp = await startVideo(size, dir);
  try {
    await fs.copyFile(file, temp);
    await fs.chmod(temp, 0o600);
  } catch (err) {
    await cancelVideo(temp);
    throw err;
  }
  return finishVideo(temp, path.basename(file));
}

// HEIC is the iPhone's own picture format, and sharp's build has no decoder for it: macOS's own sips makes the JPEG then.
async function throughSips(bytes, ext) {
  const base = path.join(os.tmpdir(), `hq-${randomUUID()}`);
  const src = `${base}.${ext || 'img'}`;
  const out = `${base}.jpg`;
  await fs.writeFile(src, bytes, { mode: 0o600 });
  try {
    await run('/usr/bin/sips', ['-s', 'format', 'jpeg', src, '--out', out], { timeout: 60000 });
    return await fs.readFile(out);
  } finally {
    await fs.rm(src, { force: true });
    await fs.rm(out, { force: true });
  }
}

// Upright (a phone's sideways tag applied), on white, without its metadata.
async function reencode(bytes, { edge = null, quality, ext } = {}) {
  const make = async (input) => {
    const img = sharp(input, { limitInputPixels: PIXEL_MAX }).rotate().flatten({ background: '#FFFFFF' });
    return (edge ? img.resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true }) : img).jpeg({ quality }).toBuffer();
  };
  try {
    return await make(bytes);
  } catch (err) {
    if (typeof bytes === 'string' || /pixel limit/.test(err?.message)) throw err;
    return make(await throughSips(bytes, ext)); // sharp cannot open it (HEIC, most likely)
  }
}

// The picture as the engines read it inline. One that already fits (a screenshot, a small photo) goes exactly as it is;
// the rest comes out upright, at most EDGE px on the long edge, as a JPEG. null when even that is over the API's limit:
// the API would refuse the whole message, and the session would carry the refused picture into every later turn.
export async function inlinePicture(file) {
  const meta = await sharp(file).metadata();
  const raw = await fs.readFile(file);
  const type = TYPE_OF_FORMAT[meta.format];
  const upright = !meta.orientation || meta.orientation === 1;
  if (type && upright && !(meta.pages > 1) && meta.width <= EDGE && meta.height <= EDGE && base64Size(raw.length) <= INLINE_MAX) return { type, data: raw.toString('base64') };
  for (const quality of [85, 70, 50]) {
    const jpeg = await reencode(raw, { edge: EDGE, quality, ext: path.extname(file).slice(1) });
    if (base64Size(jpeg.length) <= INLINE_MAX) return { type: 'image/jpeg', data: jpeg.toString('base64') };
  }
  return null;
}

// A small JPEG for the chat view (the history on the window and on the phone). Two at a time: a chat full of
// 48 MP photos must not open them all at once.
let thumbing = 0;
const thumbQueue = [];
export async function thumb(file, edge = 480) {
  if (isVideo(file)) throw new Error('no thumbnail for video');
  while (thumbing >= 2) await new Promise((wake) => thumbQueue.push(wake));
  thumbing += 1;
  try {
    const input = (await fs.stat(file)).size > UPLOAD_MAX ? file : await fs.readFile(file);
    return await reencode(input, { edge, quality: 80, ext: path.extname(file).slice(1) });
  } finally {
    thumbing -= 1;
    thumbQueue.shift()?.();
  }
}

// A file from the phone. A picture no engine reads (HEIC, TIFF...) is saved upright as a JPEG instead.
export async function saveUpload(bytes, name, type, dir = store(), signal) {
  const safe = safeName(name);
  if (isVideo(safe, type)) return { ...(await saveBytes(bytes, safe, dir, signal)), type };
  const heif = isHeif(bytes);
  const picture = /^image\//.test(type ?? '') || ODD_PICTURE.test(safe) || heif;
  try {
    if (picture && (heif || !imageType(safe, type))) return { ...(await saveBytes(await reencode(bytes, { quality: 92, ext: extOf(safe) }), `${stemOf(safe)}.jpg`, dir, signal)), type: 'image/jpeg' };
  } catch {
    /* not a picture sharp or sips can open: it is kept as it came */
  }
  return { ...(await saveBytes(bytes, safe, dir, signal)), type: imageType(safe, type) ?? type ?? '' };
}

// The path as he knows it (a link stays a link), once the file behind it is really there.
const realFile = async (p) => {
  if (typeof p !== 'string' || !path.isAbsolute(p)) return null;
  try {
    return (await fs.stat(await fs.realpath(p))).isFile() ? path.resolve(p) : null;
  } catch {
    return null;
  }
};

// True for a file really inside the folder (a link must not lead out of it).
export async function inside(file, dir = store()) {
  try {
    const [f, d] = await Promise.all([fs.realpath(String(file)), fs.realpath(dir)]);
    return f.startsWith(d + path.sep);
  } catch {
    return false;
  }
}

// What the engine gets for a message with attachments: his words with every file's path under them, and each picture inline.
// A file that cannot be read is left out; one that is not a picture simply goes by its path.
export async function prepare({ text, files = [], images = [] }, dir = store()) {
  const paths = [];
  const inline = [];
  const missing = [];
  let inlineBytes = 0;
  // Past INLINE_TOTAL a picture goes by its path only (every engine can open it there): the message must still go.
  const addInline = async (file) => {
    const pic = await inlinePicture(file).catch(() => null);
    if (pic && inlineBytes + pic.data.length * 0.75 <= INLINE_TOTAL) {
      inlineBytes += pic.data.length * 0.75;
      inline.push(pic);
    }
  };
  for (const f of files.slice(0, FILES_MAX)) {
    const real = await realFile(f?.path);
    if (!real) {
      missing.push(typeof f?.name === 'string' ? f.name.slice(0, 120) : typeof f?.path === 'string' ? path.basename(f.path) : 'file');
      continue;
    }
    paths.push(real);
    if (!isVideo(real, f.type) && (imageType(real, f.type) || ODD_PICTURE.test(real))) await addInline(real);
  }
  for (const img of images.slice(0, Math.max(0, FILES_MAX - paths.length))) {
    if (typeof img?.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(img.data)) {
      missing.push(img?.name ?? 'image'); // not the bytes of a picture: it is not in the message
      continue;
    }
    try {
      const saved = await saveUpload(Buffer.from(img.data, 'base64'), img.name || 'image', img.type, dir);
      paths.push(saved.path);
      await addInline(saved.path);
    } catch (err) {
      if (err?.code === 'ENOSPC') throw err; // the store is full: the caller tells him, nothing goes half-way
      log('attach.save-error', { name: err?.name });
      missing.push(img.name ?? 'image'); // not saved: it is not in the message
    }
  }
  return { text: attachText(text, paths), files: paths, images: inline.filter(Boolean), missing };
}
