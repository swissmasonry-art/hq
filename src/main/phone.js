// Phone: HQ calls out to the relay, so no port opens on this Mac. Frames are sealed end to end.
// The phone gets the same doors as the window: list, read, send, stop, answer a card. Nothing else.
import { config } from './config.js';
import { randomBytes, randomInt } from 'node:crypto';
import fs from 'node:fs/promises';
import qrcode from 'qrcode-generator';
import { BUSINESSES, closeItem, readOpenItems, roomStatus } from './attention.js';
import { cancelVideo, finishVideo, inside, prepare, saveUpload, startVideo, thumb } from './attach.js';
import { ENGINES } from './engine.js';
import { renderSpeech } from './tts.js';
import { log } from './log.js';
import { FILES_MAX, UPLOAD_MAX, VIDEO_MAX, VIDEO_PART_BYTES, isVideo } from '../renderer/attachments.js';
import { keyOf, open, seal, tokenOf } from './seal.js';
import { engineUsage, glmUsage, saveState, state, usageView } from './state.js';

export const RELAY = String(config().relay || 'https://hq-phone.example.workers.dev').replace(/\/+$/, ''); // Configure the Worker URL with hq-app.json.
const relay = () => (process.env.HQ_TEST_USERDATA && process.env.HQ_PHONE_URL) || RELAY;
const EVENTS = new Set(['conv:state', 'conv:init', 'conv:message-start', 'conv:chip', 'conv:chip-update', 'conv:todos', 'conv:note', 'conv:failover', 'conv:run-end', 'card:new', 'card:gone', 'usage']);
const STREAMS = new Set(['conv:delta', 'conv:think']); // many small pieces: sent in batches
const MAX_RETRY_MS = 60000;
const FLUSH_MS = 150;
const PING_MS = 30000;
const HISTORY_MAX = 80;
const TEXT_MAX = 6000;
const MAX_RUNS = 6;          // replayed or runaway sends must not start processes without end; six parallel chats is plenty
const MAX_BAD_FRAMES = 5;    // wrong PINs in an hour: he gets told. Guessing 8 letters online is hopeless, so no lockout to abuse.
const BAD_WINDOW_MS = 60 * 60 * 1000;
const NOTICE_MS = 10 * 60 * 1000;
const PIN_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0, o, 1, i, l: read off a screen, typed on a phone
const PIN_LENGTH = 8; // a link holder can test PINs offline against one frame: six digits fall in hours
const PART = 600000; // base64 characters per frame: the relay carries 1.5 MB at most
const MAX_PARTS = 12; // a voice message arrives in parts the relay can carry: 12 x 600 KB is about 2 min 49 s
const FILE_PARTS = Math.ceil(VIDEO_MAX / VIDEO_PART_BYTES);
const UPLOAD_SLOTS = 2; // files taken in at once (a phone and a second page)
const UPLOAD_IDLE_MS = 30 * 1000; // a page that went away mid-file must not keep its slot, or its parts in memory
const UPLOAD_BUSY_MS = 10 * 1000; // a slot whose page sent nothing for this long can go to a new file
const VIDEO_IDLE_MS = 15 * 60 * 1000; // allow a backgrounded Safari page to pick up at the last saved part
const UPLOAD_DONE_MS = 15 * 60 * 1000; // a retry after a lost last answer gets the saved file, not a second copy
const SAY_MAX = 280; // about 18 s of speech, under 1 MB once sealed
const PIC_FRAME = 800000; // JPEG bytes that still fit the relay's 1.5 MB frame (base64 twice, once in the seal)
const SAY_WAV_MAX = 840000; // the same for a WAV: 17.5 s of Kokoro at 24 kHz; past it the phone's own voice speaks the piece
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

let deps = null; // { engine, emit, notifyPlain }
let ws = null;
let key = null;
let retries = 0;
let timer = null;
let flushTimer = null;
let chain = Promise.resolve();
let generation = 0; // the pairing's: a new code or phone off revokes every request in flight
let socketGen = 0;  // the relay socket's: a routine reconnect with the same pairing keeps those requests
let badFrames = [];
let phones = 0;
let noticeAt = 0;
const seen = new Map();
const STARTED = Date.now(); // nothing sealed before this launch counts: a restart empties the seen list
const deltas = new Map(); // `${channel} ${id}` -> text waiting to be sent
const takes = new Map();  // id -> { n, parts, at }
let pairingAbort = new AbortController();
const uploads = new Map(); // id -> parts for a small file, or a disk path and next part for a video
const finished = new Map(); // id -> { at, res: Promise of the answer }: a saved file, for retries of its parts
const thumbing = new Map(); // `${edge} ${path}` -> the copy being made: one encode a time for a picture
let hearing = false;       // one whisper at a time: each one takes gigabytes of memory

const online = () => ws?.readyState === WebSocket.OPEN;
const known = (biz) => Object.hasOwn(BUSINESSES, String(biz));
const pairing = () => {
  state.phone.secret ??= randomBytes(32).toString('base64url');
  if (state.phone.pin?.length !== PIN_LENGTH) state.phone.pin = Array.from({ length: PIN_LENGTH }, () => PIN_LETTERS[randomInt(PIN_LETTERS.length)]).join('');
  return state.phone;
};

// Sealing is async: the chain keeps frames in order.
function post(data) {
  const socket = ws;
  const secretKey = key;
  chain = chain.then(async () => {
    if (ws !== socket || !online()) return;
    const frame = await seal(secretKey, data, 'mac');
    if (ws === socket && online()) socket.send(frame);
  }).catch((err) => log('phone.send-error', { name: err?.name }));
}

function abandonUpload(id) {
  const up = uploads.get(id);
  uploads.delete(id);
  if (up?.temp) return cancelVideo(up.temp).catch((err) => log('phone.file-error', { name: err?.name }));
}

function fileError(err) {
  log('phone.file-error', { name: err?.name });
  return { ok: false, reason: err?.code === 'ENOSPC' ? 'full' : 'save' };
}

function sweepUploads(now = Date.now()) {
  for (const [k, up] of uploads) if (!up.writing && now - up.at > (up.video ? VIDEO_IDLE_MS : UPLOAD_IDLE_MS)) abandonUpload(k);
  for (const [k, done] of finished) if (now - done.at > UPLOAD_DONE_MS) finished.delete(k);
  for (const [k, audio] of takes) if (now - audio.at > UPLOAD_IDLE_MS) takes.delete(k);
}

const attention = () => ({ conversations: deps.engine.waiting(), items: readOpenItems(), rooms: roomStatus(), usage: usageView(), glm: glmUsage(), engines: engineUsage(), ...(deps.local ? { local: deps.local() } : {}) });

export const handlers = { // exported for the unit test: the same functions the frames reach
  snapshot: () => {
    state.phone.lastSeen = Date.now();
    saveState();
    return snapshot();
  },
  attention,
  activity: async () => {
    const view = await deps.activity();
    return { ...view, nodes: view.nodes.map(({ pid, sid, cwd, ...node }) => node) };
  },
  failover: (id) => (UUID.test(String(id)) ? (state.runs[id]?.failover ?? deps.engine.conversations.get(id)?.chain ?? null) : null),
  localStatus: async () => (deps.refreshLocal ? await deps.refreshLocal(true) : deps.local?.() ?? null),
  list: (biz) => (known(biz) ? deps.engine.list(biz, 30) : { items: [] }),
  history: async (id, biz) => {
    if (!known(biz) || !UUID.test(String(id))) return [];
    return (await deps.engine.history(id, biz)).slice(-HISTORY_MAX).map(({ t, text, label, engine, delegate, files }) => ({ t, text: text?.slice(0, TEXT_MAX), label, engine, delegate, files }));
  },
  send: async ({ id, biz, text, title, engine, files } = {}) => {
    const mine = generation;
    const list = Array.isArray(files) ? files.slice(0, FILES_MAX) : [];
    if (!known(biz) || typeof text !== 'string' || (!text.trim() && !list.length) || (id != null && !UUID.test(String(id)))) return { ok: false };
    if (deps.engine.liveList().length >= MAX_RUNS) return { ok: false };
    // Only what this Mac saved from the phone (file below): a path from the page alone opens nothing.
    const kept = [];
    const dropped = [];
    for (const f of list) (typeof f?.path === 'string' && (await inside(f.path)) ? kept : dropped).push({ path: f.path, name: typeof f?.name === 'string' ? f.name.slice(0, 120) : 'file', type: f?.type });
    let picked;
    try {
      picked = await prepare({ text: text.trim(), files: kept });
    } catch (err) {
      log('phone.attach-error', { name: err?.name });
      return { ok: false };
    }
    const missing = [...dropped.map((f) => f.name), ...picked.missing]; // a page hears of every file that did not go
    const named = missing.length ? { missing } : {};
    if (!picked.text) return { ok: false, ...named }; // every file was refused and he wrote nothing
    // The pairing and run count can both change while attachments are read.
    if (mine !== generation || deps.engine.liveList().length >= MAX_RUNS) return { ok: false };
    const res = deps.engine.send({ id: id ?? undefined, biz, text: picked.text, title: title == null ? undefined : String(title).slice(0, 80), images: picked.images, phone: true, engine: ENGINES.includes(engine) ? engine : id ? null : state.engine });
    return res.ok ? { ...res, files: picked.files, ...named } : res;
  },
  file: async ({ id, i, n, name = '', type = '', part, size, cancel } = {}) => {
    if (typeof id !== 'string' || !id.length || id.length > 64) return { ok: false, reason: 'file' };
    const { signal } = pairingAbort;
    const now = Date.now();
    sweepUploads(now);
    if (finished.has(id)) return finished.get(id).res;
    const cur = uploads.get(id);
    if (cur?.writing) return { ok: false, reason: 'busy' };
    if (cancel === true) { await abandonUpload(id); return { ok: true }; }
    if (typeof name !== 'string' || typeof type !== 'string' || typeof part !== 'string' || part.length > PART ||
        !Number.isInteger(n) || n < 1 || n > FILE_PARTS || !Number.isInteger(i) || i < 0 || i >= n) return { ok: false, reason: 'file' };
    const video = size !== undefined && isVideo(name, type);
    if (video && (!Number.isSafeInteger(size) || size < 0 || size > VIDEO_MAX)) return { ok: false, reason: 'size' };
    if (!video && n > Math.ceil(UPLOAD_MAX / VIDEO_PART_BYTES)) return { ok: false, reason: 'size' };
    if (cur?.video) {
      if (!video || cur.size !== size || cur.n !== n) return { ok: false, reason: 'file' };
      // A retry starts at part zero. Return the next missing part without writing the same bytes twice.
      if (i < cur.next) { cur.at = now; return { ok: true, more: true, next: cur.next }; }
    } else if (i === 0) uploads.delete(id); // legacy small-file retry starts over
    if (i !== (uploads.get(id)?.next ?? 0) || (cur && i > 0 && cur.n !== n)) {
      if (!cur?.video) abandonUpload(id);
      return { ok: false, reason: 'file' };
    }
    const bytes = video ? Buffer.from(part, 'base64') : null;
    if (video && (n !== Math.max(1, Math.ceil(size / VIDEO_PART_BYTES)) ||
        bytes.length !== Math.min(VIDEO_PART_BYTES, size - i * VIDEO_PART_BYTES))) return { ok: false, reason: 'file' };
    if (i === 0) {
      if (uploads.size >= UPLOAD_SLOTS) {
        const idle = [...uploads].filter(([, up]) => !up.video && now - up.at > UPLOAD_BUSY_MS).sort((a, b) => a[1].at - b[1].at);
        if (!idle.length) return { ok: false, reason: 'busy' };
        uploads.delete(idle[0][0]);
      }
      uploads.set(id, { name, type, video, size, n, next: 0, at: now, parts: [] });
    }
    const up = uploads.get(id);
    try {
      if (video) {
        up.writing = true;
        up.temp ??= await startVideo(size);
        signal.throwIfAborted();
        await fs.appendFile(up.temp, bytes);
        signal.throwIfAborted();
      } else {
        up.parts.push(part);
      }
      up.next++;
      up.at = Date.now();
      if (up.next < n) return { ok: true, more: true, ...(video ? { next: up.next } : {}) };
      uploads.delete(id);
      const save = async () => {
        if (video) return { ok: true, done: true, ...(await finishVideo(up.temp, up.name, signal)), type: up.type };
        const full = Buffer.from(up.parts.join(''), 'base64');
        if (full.length > UPLOAD_MAX) return { ok: false, reason: 'size' };
        return { ok: true, done: true, ...(await saveUpload(full, up.name, up.type, undefined, signal)) };
      };
      const pending = { at: now, res: save().catch(fileError) };
      finished.set(id, pending);
      const result = await pending.res;
      if (!result.ok && finished.get(id) === pending) finished.delete(id);
      return result;
    } catch (err) {
      if (uploads.get(id) === up) await abandonUpload(id);
      else if (up.temp) await cancelVideo(up.temp).catch(() => {});
      return fileError(err);
    } finally {
      up.writing = false;
    }
  },
  // A small picture of a file he sent, for the chat view (480 px), or a sharper one for the full-screen viewer (edge,
  // at most 1600 px): only of what this Mac saved from the phone.
  thumb: async (file, edge) => {
    if (typeof file !== 'string' || !(await inside(file))) return { ok: false };
    const px = Number.isInteger(edge) ? Math.min(Math.max(edge, 480), 1600) : 480;
    const key = `${px} ${file}`;
    if (!thumbing.has(key)) thumbing.set(key, thumb(file, px).finally(() => thumbing.delete(key)));
    // A copy too big for one frame once sealed would be dropped by the relay: the phone keeps the small one.
    return thumbing.get(key).then((bytes) => (bytes.length > PIC_FRAME ? { ok: false } : { ok: true, mime: 'image/jpeg', data: bytes.toString('base64') }), () => ({ ok: false }));
  },
  stop: (id) => deps.engine.stop(id),
  continue: ({ id, biz, engine } = {}) => {
    if (!known(biz) || !UUID.test(String(id)) || !ENGINES.includes(engine)) return { ok: false };
    if (deps.engine.liveList().length >= MAX_RUNS) return { ok: false };
    return deps.engine.continueOn({ id, biz, engine });
  },
  // One sentence in the Mac's Kokoro voice. Long ones stay on the phone's voice: a frame carries 1.5 MB at most.
  say: async (text) => {
    if (typeof text !== 'string' || !text.trim() || text.length > SAY_MAX) return null;
    const wav = await renderSpeech(text);
    return wav && wav.length <= SAY_WAV_MAX ? { wav: wav.toString('base64') } : null; // a longer one would be dropped by the relay without a word
  },
  answer: (payload) => deps.engine.answer(payload),
  doctor: async () => (await deps.doctor())?.checks ?? [],
  doctorFix: (action) => deps.doctorFix(String(action ?? '')),
  seen: (id) => deps.engine.markSeen(id),
  // He marked an open item done: the line moves from the room's now.md to its log.md, and the window's list follows.
  itemDone: ({ biz, id } = {}) => {
    if (!known(biz)) return { ok: false };
    const res = closeItem(biz, id);
    log('phone.item-done', { biz, ok: res.ok });
    if (res.ok) deps.emit('items:changed');
    return { ok: res.ok, note: res.note };
  },
  // A voice message: the parts come in order, the last one starts the local transcription.
  hear: async ({ id, i, n, part } = {}) => {
    if (typeof id !== 'string' || !id.length || id.length > 64 || typeof part !== 'string' || part.length > PART
        || !Number.isInteger(n) || n < 1 || n > MAX_PARTS || !Number.isInteger(i) || i < 0 || i >= n) return { ok: false, reason: 'audio' };
    const now = Date.now();
    sweepUploads(now);
    if (i === 0) {
      if (!takes.has(id) && takes.size >= UPLOAD_SLOTS) return { ok: false, reason: 'busy' };
      takes.set(id, { n, parts: [], at: now });
    }
    const take = takes.get(id);
    if (take?.n !== n || take.parts.length !== i) {
      takes.delete(id);
      return { ok: false, reason: 'audio' };
    }
    take.parts.push(part);
    take.at = now;
    if (i < n - 1) return { ok: true, more: true };
    const audio = Buffer.from(take.parts.join(''), 'base64');
    takes.delete(id);
    if (hearing) return { ok: false, reason: 'busy' };
    hearing = true;
    try { return await deps.transcribe(audio); } finally { hearing = false; }
  },
};

const snapshot = () => ({
    businesses: Object.values(BUSINESSES).map(({ id, name }) => ({ id, name })),
    business: state.business,
    engine: state.engine,
    perm: state.perm,
    usage: usageView(),
    attention: attention(),
    cards: deps.engine.pendingCards(),
    live: deps.engine.liveList(),
    ...(deps.local ? { local: deps.local() } : {}),
    failovers: Object.fromEntries(Object.entries(state.runs).filter(([, r]) => r.failover).slice(-25).map(([id, r]) => [id, r.failover])),
    health: state.doctor?.checks ?? [],
    caps: ['doctor', 'glm', 'gemini', 'perplexity', 'local', 'failover', 'items', 'files', 'video-files', 'live'],
});

// The relay counts sockets, so even a silent listener shows up here.
function onRelayNote(frame) {
  let count;
  try { ({ phones: count } = JSON.parse(frame)); } catch { return; }
  if (!Number.isInteger(count)) return;
  const now = Date.now();
  if (count > phones && (count > 1 || now - noticeAt > NOTICE_MS)) { // a second phone is always news
    noticeAt = now;
    log('phone.joined', { count });
    deps.notifyPlain('HQ · Phone', 'A phone connected. If it was not you: New code, in Routines.');
  }
  phones = count;
}

async function onFrame(frame, mine, socket) {
  const pairingAt = generation;
  const current = () => mine === socketGen && ws === socket && pairingAt === generation;
  const paired = () => pairingAt === generation; // a reply goes out on whichever socket is up when it is ready
  if (!current() || typeof frame !== 'string') return;
  if (frame[0] === '{') { onRelayNote(frame); return; }
  let msg;
  try {
    msg = await open(key, frame, 'phone', seen, STARTED);
  } catch (err) {
    if (!paired()) return;
    if (err.message === 'stale') { log('phone.stale-frame'); return; }
    log('phone.bad-frame'); // not sealed with this code and PIN: dropped
    if (online()) ws.send('{"denied":1}');
    const now = Date.now();
    badFrames = [...badFrames.filter((at) => now - at < BAD_WINDOW_MS), now];
    if (badFrames.length >= MAX_BAD_FRAMES) {
      badFrames = [];
      log('phone.bad-pins');
      deps.notifyPlain('HQ · Phone', 'Someone is trying wrong PINs. If it was not you: New code, in Routines.');
    }
    return;
  }
  if (!paired()) return;
  const fn = Object.hasOwn(handlers, msg?.m) ? handlers[msg.m] : null;
  if (!fn) return;
  if (msg.m !== 'file' || msg.a?.[0]?.i === 0) log('phone.call', { m: msg.m }); // one line per file, not per part
  try {
    const r = await fn(...(msg.a ?? []));
    if (paired()) post({ id: msg.id, r });
  } catch (err) {
    log('phone.call-error', { m: msg.m, name: err?.name });
    if (paired()) post({ id: msg.id, err: true });
  }
}

function disconnect() {
  clearTimeout(timer);
  const old = ws;
  ws = null;
  old?.close();
}

function retry() {
  timer = setTimeout(connect, Math.min(MAX_RETRY_MS, 2000 * 2 ** retries++));
}

async function connect() {
  disconnect();
  const mine = ++socketGen;
  const pairingAt = generation;
  if (!state.phone.on || !relay()) return;
  try {
    const { secret, pin } = pairing();
    const fresh = await keyOf(secret, pin);
    const token = await tokenOf(secret);
    if (mine !== socketGen || pairingAt !== generation) return;
    key = fresh;
    const socket = new WebSocket(`${relay().replace(/^http/, 'ws')}/ws?role=mac&t=${token}`);
    ws = socket;
    socket.onopen = () => {
      if (ws !== socket) return;
      retries = 0;
      log('phone.online');
      deps.emit('auto:changed');
    };
    socket.onmessage = (e) => onFrame(e.data, mine, socket);
    socket.onerror = () => {};
    socket.onclose = () => {
      if (ws !== socket) return;
      ws = null;
      deps.emit('auto:changed');
      retry();
    };
  } catch (err) {
    log('phone.connect-error', { name: err?.name });
    if (mine === socketGen) retry();
  }
}

function revokePairing() {
  generation++;
  disconnect();
  pairingAbort.abort();
  pairingAbort = new AbortController();
  for (const [id, up] of uploads) if (!up.writing) abandonUpload(id);
  uploads.clear();
  finished.clear();
  takes.clear();
  deltas.clear();
}

function flush() {
  clearTimeout(flushTimer);
  flushTimer = null;
  for (const [k, text] of deltas) { const [e, id] = k.split(' '); post({ e, p: { id, text } }); }
  deltas.clear();
}

export function phoneEvent(channel, payload) {
  if (!online()) return;
  if (STREAMS.has(channel)) {
    const k = `${channel} ${payload.id}`;
    deltas.set(k, (deltas.get(k) ?? '') + payload.text);
    flushTimer ??= setTimeout(flush, FLUSH_MS);
    return;
  }
  if (!EVENTS.has(channel)) return;
  flush(); // text first: a chip or the end must not overtake the words before it
  const { diff, ...rest } = payload ?? {};
  post({ e: channel, p: rest });
}

export function initPhone(given) {
  deps = given;
  setInterval(() => {
    sweepUploads();
    if (online()) ws.send('{"ping":1}');
  }, PING_MS).unref();
  connect();
}

export function phoneReconnect() { connect(); }

export function phoneView() {
  const on = state.phone.on;
  if (!relay()) return { ready: false, on, online: false };
  if (!on) return { ready: true, on, online: false };
  const { secret, pin, lastSeen } = pairing();
  const link = `${relay()}/#k=${secret}&p=${pin}`; // the PIN rides along: scanning pairs with no typing
  const qr = qrcode(0, 'M');
  qr.addData(link);
  qr.make();
  return { ready: true, on, online: online(), link, pin, lastSeen, qr: qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true }) };
}

export function setPhone(on) {
  state.phone.on = Boolean(on);
  if (!state.phone.on) revokePairing();
  saveState();
  log('phone', { on: state.phone.on });
  connect();
}

// A lost phone: the new code opens a new room, the old one stays empty for good.
export function renewPhone() {
  revokePairing();
  state.phone.secret = null;
  state.phone.pin = null;
  pairing();
  saveState();
  log('phone.renew');
  connect();
}
