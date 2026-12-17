import { randomUUID } from 'node:crypto';
import { constants, watch } from 'node:fs';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Readable } from 'node:stream';
import os from 'node:os';
import path from 'node:path';

const run = promisify(execFile);
const TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  avif: 'image/avif', heic: 'image/heic', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/mp4',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac',
  html: 'text/html', htm: 'text/html', pdf: 'application/pdf', md: 'text/markdown',
};
const ASSETS = { ...TYPES, css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf' };
const ext = (file) => path.extname(file).slice(1).toLowerCase();
const kindOf = (file) => {
  const suffix = ext(file);
  if (!Object.hasOwn(TYPES, suffix)) return null;
  return { md: 'md', html: 'html', htm: 'html', pdf: 'pdf' }[suffix] ?? TYPES[suffix].split('/')[0];
};
const LIMIT = 2 * 1024 ** 3;
const SNAPSHOT_MAX = 25 * 1024 ** 2;
const SETTLE = 2000;
const EXPECTED = 10 * 60_000;
const RECENT = 5 * 60_000; // made in the last few minutes: the pane may open by itself for it
const INSIDE = (dir, file) => file === dir || file.startsWith(dir + path.sep);
const PRIVATE = /\/(\.ssh|\.gnupg|\.aws|\.claude\/secrets|Library\/Keychains|Library\/Application Support\/HQ)(\/|$)|\/(\.env[^/]*|\.netrc|\.npmrc|\.credentials\.json|hosts\.yml|config\.json)(\/|$)/i;
const ROOT = path.join(os.tmpdir(), 'hq-studio');
const PAGE_CSP = "sandbox allow-scripts; default-src 'none'; script-src hq-media: 'unsafe-inline'; style-src hq-media: 'unsafe-inline'; img-src hq-media: data: blob:; media-src hq-media: data: blob:; font-src hq-media: data:; connect-src hq-media:; base-uri 'none'; form-action 'none'; frame-src 'none'; frame-ancestors hq://app";
const SEALED_CSP = "sandbox; default-src 'none'";

const extensions = Object.keys(TYPES).join('|');
const pathStart = String.raw`(?:~\/|\/(?!\/))`;
const scan = new RegExp(String.raw`(?:^|[\s"'\x60([{=<>;,|:])(?:(["'\x60])(${pathStart}(?:(?!\1)[^\r\n])*?\.(?:${extensions}))\1|(${pathStart}(?:\\ |(?![ \t]+${pathStart})[^\r\n"'\x60<>|;])*?\.(?:${extensions}))(?=$|[\s"'\x60)\]}<>;:,!?|#]|\.(?![\w/])))`, 'gim');
export function studioPaths(text, home = os.homedir()) {
  const hits = new Set();
  const localText = String(text ?? '').replace(/\b[a-z][\w+.-]*:\/\/[^\s"'`<>()[\]]+/gi, ' ');
  for (const match of localText.matchAll(scan)) {
    const file = (match[2] ?? match[3]).replaceAll('\\ ', ' ');
    if (file.includes('://') || file.includes('\0')) continue;
    hits.add(path.normalize(file.startsWith('~/') ? path.join(home, file.slice(2)) : file));
  }
  return [...hits];
}

export function byteRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || !size) return false;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start <= end && start < size ? { start, end } : false;
}

function rawParts(url) {
  const match = /^hq-media:\/\/([\w-]+)\/([^?#]*)(?:\?([^#]*))?(?:#.*)?$/.exec(url);
  if (!match) return null;
  try {
    const parts = match[2].split('/').map(decodeURIComponent);
    if (parts.some((p) => !p || p === '.' || p === '..' || /[/\\\0]/.test(p))) return null;
    return { token: match[1], parts, query: new URLSearchParams(match[3]) };
  } catch { return null; }
}

function watchFile(file, changed) {
  try {
    const watcher = watch(file, changed);
    watcher.on('error', () => watcher.close());
    return watcher;
  } catch { return null; }
}

export function createStudio({ userData, publish = () => {}, open = () => {}, show = () => {}, copy = () => {} }) {
  const chats = new Map();
  const tokens = new Map();
  const blockedRoots = [path.resolve(userData)];
  fs.realpath(userData).then((real) => blockedRoots.push(real), () => {});
  let temp;
  const tempDir = () => temp ??= fs.mkdir(ROOT, { recursive: true, mode: 0o700 }).then(() => fs.mkdtemp(path.join(ROOT, 'view-')));
  const permitted = (file) => path.isAbsolute(file) && !PRIVATE.test(file) && !blockedRoots.some((dir) => INSIDE(dir, file));

  async function fileInfo(file, root) {
    if (!permitted(file)) return null;
    try {
      const real = await fs.realpath(file);
      if (!permitted(real) || (root && !INSIDE(root, real))) return null;
      const stat = await fs.stat(real);
      return stat.isFile() && stat.size < LIMIT ? { real, stat } : null;
    } catch { return null; }
  }

  const urlOf = (item) => `hq-media://${item.token}/${encodeURIComponent(path.basename(item.file))}`;
  const list = (id) => [...(chats.get(id)?.items.values() ?? [])].map((item) => ({
    token: item.token, file: item.file, displayPath: item.file.startsWith(os.homedir() + path.sep) ? '~' + item.file.slice(os.homedir().length) : item.file, kind: item.kind, size: item.size, writing: item.writing, missing: item.missing,
    revision: item.revision, recent: Date.now() - item.stillSince < RECENT, versions: item.versions.length, latestVersion: item.captured === item.revision ? item.versions.length : 0, url: urlOf(item),
  }));
  function notify(chat) {
    if (chat.closed || chat.notice) return;
    chat.notice = setTimeout(() => {
      chat.notice = null;
      publish({ id: chat.id, items: list(chat.id) });
    }, 40);
  }

  async function snapshot(item, info) {
    if (item.kind !== 'image' || info.stat.size >= SNAPSHOT_MAX || item.captured === item.revision) return;
    const heic = ext(item.file) === 'heic';
    const dest = path.join(await tempDir(), `${item.token}-${item.revision}.${heic ? 'png' : ext(item.file)}`);
    if (heic) await run('/usr/bin/sips', ['-s', 'format', 'png', info.real, '--out', dest], { timeout: 15_000 });
    else await fs.copyFile(info.real, dest);
    const after = await fileInfo(item.file);
    if (item.closed || !after || signature(after) !== signature(info)) {
      await fs.rm(dest, { force: true });
      if (!item.closed) item.dirty = true;
      return;
    }
    item.versions.push(dest);
    item.captured = item.revision;
  }

  const signature = ({ stat, real }) => `${real}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
  async function refresh(item, rewatch = false) {
    if (item.closed) return;
    if (rewatch) { item.watcher?.close(); item.watcher = null; }
    item.dirty = true;
    if (item.refreshing) return;
    item.refreshing = true;
    try {
      while (item.dirty && !item.closed) {
        item.dirty = false;
        clearTimeout(item.settle);
        const info = await fileInfo(item.file);
        if (item.closed) break;
        item.missing = !info;
        if (!info) { item.writing = false; notify(item.chat); continue; }
        const sig = signature(info);
        if (sig !== item.signature) {
          item.signature = sig;
          item.stillSince = Date.now();
          item.size = info.stat.size;
          item.revision++;
        }
        if (!item.watcher) {
          const watcher = watchFile(item.file, (event) => refresh(item, event === 'rename'));
          if (item.closed) { watcher?.close(); break; }
          item.watcher = watcher;
        }
        const remaining = SETTLE - (Date.now() - item.stillSince);
        item.writing = remaining > 0;
        if (item.writing) item.settle = setTimeout(() => refresh(item), remaining);
        else await snapshot(item, info).catch(() => {});
        notify(item.chat);
      }
    } finally { item.refreshing = false; }
  }

  function trackFolder(item) {
    const { chat } = item;
    const dir = path.dirname(item.file);
    let folder = chat.folders.get(dir);
    if (!folder) {
      folder = { items: new Set(), known: null, watcher: null };
      chat.folders.set(dir, folder);
      const onChange = (event, name) => {
        if (chat.closed || !folder.items.size) return;
        if (!name) {
          for (const member of folder.items) refresh(member, true);
          return;
        }
        const file = path.join(dir, name);
        const existing = chat.items.get(file);
        if (existing) refresh(existing, event === 'rename');
        if (folder.known && [...folder.items].some((member) => member.kind === 'image' || member.kind === 'video') && event === 'rename' && !folder.known.has(name) && kindOf(file)) {
          folder.known.add(name);
          if (!existing) discover(chat, [file]);
        }
      };
      folder.watcher = watchFile(dir, onChange);
    }
    folder.items.add(item);
    if (!folder.baseline && ['image', 'video'].includes(item.kind)) {
      folder.baseline = fs.readdir(dir).then((names) => { folder.known = new Set(names); }, () => { folder.baseline = null; });
    }
    item.folder = folder;
  }

  function add(chat, file, info) {
    const item = { chat, file, kind: kindOf(file), token: randomUUID(), versions: [], writing: true, size: info.stat.size, revision: 1,
      assetRoot: path.dirname(info.real), signature: signature(info), stillSince: Math.min(info.stat.mtimeMs, Date.now()) };
    chat.items.set(file, item);
    tokens.set(item.token, item);
    trackFolder(item);
    refresh(item);
    notify(chat);
  }

  function discover(chat, files) {
    for (const file of files) {
      if (chat.items.size >= 200 || chat.pending.size >= 400) break;
      if (!permitted(file) || !kindOf(file) || chat.items.has(file) || chat.pending.has(file) || chat.removed.has(file)) continue;
      chat.pending.set(file, Date.now() + EXPECTED);
    }
    if (chat.pending.size && !chat.poll && !chat.checking) void checkPending(chat);
  }

  async function checkPending(chat) {
    chat.poll = null;
    chat.checking = true;
    const batch = [...chat.pending];
    const found = await Promise.all(batch.map(async ([file, until]) => [file, until, await fileInfo(file)]));
    chat.checking = false;
    if (chat.closed) return;
    for (const [file, until, info] of found) {
      if (info && chat.items.size < 200 && !chat.removed.has(file)) add(chat, file, info);
      if (info || Date.now() >= until) chat.pending.delete(file);
    }
    if (chat.pending.size) chat.poll = setTimeout(() => checkPending(chat), 500);
  }

  function track(id) {
    if (typeof id !== 'string' || !id || chats.has(id)) return;
    chats.set(id, { id, items: new Map(), pending: new Map(), folders: new Map(), removed: new Set(), text: '' });
    return true;
  }
  function history(id, items) {
    const chat = chats.get(id);
    if (!chat) return;
    for (const item of items) {
      if (item.t === 'rose') discover(chat, studioPaths(item.text));
      if (item.t === 'chip') discover(chat, candidates(item));
    }
  }
  function candidates({ file, label, result, studioText, studioResult }) {
    return [...(typeof file === 'string' ? [path.normalize(file.startsWith('~/') ? path.join(os.homedir(), file.slice(2)) : file)] : []),
      ...studioPaths(label), ...studioPaths(result), ...studioPaths(studioText), ...studioPaths(studioResult)];
  }
  function event(channel, payload) {
    const chat = chats.get(payload?.id);
    if (!chat) return;
    if (channel === 'conv:delta') {
      chat.text = (chat.text + (payload.text ?? '')).slice(-64_000);
      chat.scan ??= setTimeout(() => { chat.scan = null; discover(chat, studioPaths(chat.text)); }, 180);
    } else if (['conv:message-start', 'conv:chip', 'conv:run-end'].includes(channel)) {
      clearTimeout(chat.scan);
      chat.scan = null;
      discover(chat, studioPaths(chat.text));
      chat.text = '';
    }
    if (['conv:chip', 'conv:chip-update', 'conv:studio-source'].includes(channel)) discover(chat, candidates(payload));
  }

  function remove(item) {
    item.closed = true;
    clearTimeout(item.settle);
    item.watcher?.close();
    item.folder.items.delete(item);
    if (!item.folder.items.size) {
      item.folder.watcher?.close();
      item.chat.folders.delete(path.dirname(item.file));
    }
    item.chat.items.delete(item.file);
    item.chat.removed.add(item.file);
    tokens.delete(item.token);
    for (const file of item.versions) fs.rm(file, { force: true }).catch(() => {});
    if (item.preview) item.preview.then((file) => fs.rm(file, { force: true }), () => {}).catch(() => {});
    notify(item.chat);
  }
  function close(id) {
    const chat = chats.get(id);
    if (!chat) return;
    chat.closed = true;
    for (const clock of [chat.notice, chat.poll, chat.scan]) clearTimeout(clock);
    for (const item of chat.items.values()) remove(item);
    chats.delete(id);
  }

  function thumbnail(item, info) {
    if (item.previewRevision === item.revision) return item.preview;
    item.preview?.then((file) => fs.rm(file, { force: true }), () => {}).catch(() => {});
    item.previewRevision = item.revision;
    item.preview = tempDir().then(async (dir) => {
      const dest = path.join(dir, `${item.token}-${item.revision}.png`);
      if (item.kind === 'pdf') {
        const scratch = await fs.mkdtemp(path.join(dir, 'pdf-'));
        try {
          await run('/usr/bin/qlmanage', ['-t', '-s', '1600', '-o', scratch, info.real], { timeout: 15_000 });
          await fs.rename(path.join(scratch, path.basename(info.real) + '.png'), dest);
        } finally { await fs.rm(scratch, { recursive: true, force: true }); }
      } else await run('/usr/bin/sips', ['-s', 'format', 'png', info.real, '--out', dest], { timeout: 15_000 });
      return dest;
    });
    return item.preview;
  }

  async function response(request) {
    const entry = rawParts(request.url);
    const item = tokens.get(entry?.token);
    if (!item || !['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 403 });
    const primary = entry.parts.length === 1 && entry.parts[0] === path.basename(item.file);
    if (!primary && item.kind !== 'html') return new Response(null, { status: 403 });
    const version = entry.query.get('version');
    let file = primary ? (version === null ? item.file : item.versions[Number(version) - 1]) : path.join(item.assetRoot, ...entry.parts);
    let mime = file && Object.hasOwn(ASSETS, ext(file)) && ASSETS[ext(file)];
    if (!mime) return new Response(null, { status: 404 });
    let handle;
    try {
      const root = version === null && item.kind === 'html' ? item.assetRoot : undefined;
      const info = await fileInfo(file, root);
      if (!info || item.closed) return new Response(null, { status: 404 });
      file = info.real;
      if (primary && version === null && (item.kind === 'pdf' || ext(item.file) === 'heic')) {
        file = await thumbnail(item, info);
        mime = 'image/png';
      }
      if (item.closed) return new Response(null, { status: 404 });
      handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size >= LIMIT || item.closed) return new Response(null, { status: 404 });
      const range = byteRange(request.headers.get('range'), stat.size);
      const headers = {
        'content-type': mime, 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        'access-control-allow-origin': '*', 'x-dns-prefetch-control': 'off', 'content-security-policy': mime === 'text/html' && primary ? PAGE_CSP.replaceAll('hq-media:', `hq-media://${item.token}`) : SEALED_CSP,
      };
      if (mime === 'text/html' && !primary) return new Response(null, { status: 403 });
      if (range === false) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${stat.size}` } });
      headers['content-length'] = String(range ? range.end - range.start + 1 : stat.size);
      if (range) headers['content-range'] = `bytes ${range.start}-${range.end}/${stat.size}`;
      const body = request.method === 'HEAD' ? null : Readable.toWeb(handle.createReadStream(range ?? {}));
      if (body) handle = null;
      return new Response(body, { status: range ? 206 : 200, headers });
    } catch { return new Response(null, { status: 404 }); }
    finally { await handle?.close().catch(() => {}); }
  }

  async function action(id, token, name) {
    const item = tokens.get(token);
    if (!item || item.chat.id !== id) return;
    if (name === 'remove') { remove(item); return; }
    const info = await fileInfo(item.file);
    if (!info || item.closed) return;
    if (name === 'show') show(info.real);
    if (name === 'open') return open(info.real);
    if (name === 'copy') copy(item.file);
    if (name === 'markdown' && item.kind === 'md' && info.stat.size <= 4 * 1024 ** 2) return fs.readFile(info.real, 'utf8').catch(() => null);
  }
  return {
    list, track, history, event, response, action, close,
    keep(ids) { for (const id of chats.keys()) if (!ids.includes(id)) close(id); },
    reset() {
      for (const id of chats.keys()) close(id);
      temp?.then((dir) => fs.rm(dir, { recursive: true, force: true })).catch(() => {});
      temp = null;
    },
  };
}
