// HQ on the phone. All the work happens on the Mac: this page shows it, sends your words back and speaks the answers.
import { Mic } from './mic.js';
import { renderMarkdown } from './md.js';
import { createCenterpiece } from './centerpiece.js';
import { hasPix, pix } from './pix.js';
import { mascotStage } from './clawd.js';
import { CAST, castSprite, roomSprite } from './sprites.js';
import { claudePlanLine, glmLine, engineLines, engineOut, renderUsageRows, usageLink } from './usage-lines.js';
import { FILES_MAX, UPLOAD_MAX, VIDEO_MAX, VIDEO_PART_BYTES, extOf, imageType, isVideo, sizeLabel, titleFor } from './attachments.js';
import { newQuestionStep, questionFlow } from './question-flow.js';
import { keyBits, keyFromBits, open, seal, tokenOf } from './seal.js';
import { closeMap, initMap, isMapOpen, mapAwake, openMap } from './map.js';

const $ = (id) => document.getElementById(id);
const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const btn = (label, cls, onClick) => {
  const b = make('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
};
const short = (t) => { const f = t.replace(/\s+/g, ' ').trim(); return f.length > 60 ? `${f.slice(0, 59)}…` : f; };
const ENGINES = [['claude', 'Claude'], ['free', 'Free'], ['glm', 'GLM'], ['codex', 'Codex'], ['gemini', 'Gemini'], ['perplexity', 'Perplexity'], ['local', 'Local']];
const availableEngines = (caps) => ENGINES.filter(([id]) => !['glm', 'gemini', 'perplexity', 'local'].includes(id) || caps.includes(id));
const ENGINE_MARK = { claude: 'C', free: 'F', glm: 'G', codex: 'X', gemini: '✦', local: 'L' };
const ENGINE_NAME = { ...Object.fromEntries(ENGINES), perplexity: 'Perplexity', local: 'Local', 'codex-student': 'Codex Student' };
// The engine's character (as on the Mac: its pixel mascot doing what its chat does), always with its name for screen
// readers.
const STATE_TIP = { work: ' · working', think: ' · thinking', wait: ' · waiting for you', sleep: ' · at its limit', done: ' · finished', oops: ' · stopped on an error' };
const engBadge = (e, node = make('span'), state = 'idle') => {
  const moving = state !== 'idle' && state !== 'sleep';
  node.className = `eng-badge eng-${e}${state === 'oops' ? ' oops' : ''}`;
  const c = CAST[e];
  node.replaceChildren(c ? pix(castSprite(e, state), `eng-pix${moving ? ' working' : state === 'sleep' ? ' sleeping' : ''}`) : (ENGINE_MARK[e] ?? 'C'));
  node.dataset.state = state;
  node.title = `${ENGINE_NAME[e] ?? 'Claude'}${STATE_TIP[state] ?? ''}`;
  node.setAttribute('aria-label', node.title);
  return node;
};
const SILENT_MS = 800; // this long without a word from a running chat, its character thinks
const FLASH_MS = 1600; // how long a finish, an error and a delegate's cheer stay on screen
const HELD = new Set(['wait', 'done', 'oops', 'sleep']); // on these the strip stands still
const beat = (id) => S.beat.set(id, Date.now());
// What a chat's character does, as on the Mac: typing while its words come, thinking in a quiet stretch, a hand up
// while it waits, asleep when its run stopped at the engine's limit, a cheer or a startle when a run ends.
function chatState(id, listed) {
  const st = id ? (S.live.get(id) ?? listed) : null;
  if (st === 'waiting') return 'wait';
  if (st === 'running') return Date.now() - (S.beat.get(id) ?? 0) < SILENT_MS ? 'work' : 'think';
  if (id && S.sleep.has(id)) return 'sleep';
  const end = id ? S.ended.get(id) : null;
  if (end && Date.now() - end.at < FLASH_MS) return end.status === 'errore' ? 'oops' : end.status === 'finita' ? 'done' : 'idle';
  return 'idle';
}
// The switch cue on the pill that stays: once per real change: Codex (blue sweep), GLM (teal ring), Free (seeds drift off),
// Gemini (a four-point star glints and turns).
const STILL = matchMedia('(prefers-reduced-motion: reduce)');
const FX = new Set(['codex', 'glm', 'free', 'gemini', 'perplexity', 'local']);
function engineFx(el, e) {
  if (!el || STILL.matches || !FX.has(e) || !el.getClientRects().length) return; // a hidden pill would replay it when shown
  el.classList.remove(...[...FX].map((x) => `fx-${x}`));
  void el.offsetWidth;
  el.classList.add(`fx-${e}`);
  el.addEventListener('animationend', () => el.classList.remove(`fx-${e}`), { once: true });
}
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
// Hands-free conversation (only when he turns it on): a pause this long ends a phrase; the shortest phrase,
// the longest before it is cut at that moment (the microphone stays open), the quietest voice.
const TALK = { quietMs: 2500, minMs: 350, maxMs: 120000, floor: 0.09, keepChunks: 160 };
// A take has no limit. It reaches the Mac in pieces the Mac accepts (12 frames, about 2:48 of audio, and whisper
// within 3 minutes): a piece is cut at a pause once it is a minute long, at the latest at two minutes.
const PIECE = { minMs: 60000, maxMs: 120000, quietMs: 700 };
const STILL_LISTENING_MS = 10 * 60 * 1000; // past this a quiet note says it is still listening; it never stops
const BUSY_RETRY_MS = 2000;
const BUSY_TRIES = 90;
const LINK_TRIES = 15; // a piece asked again this often, 2 s apart, while the page dials the Mac again
const PART = 600000; // base64 characters per frame: the relay carries 1.5 MB at most
const HANDS_FREE = 'hq-handsfree';

const S = {
  secret: null, key: null, keyReady: null, pinPending: false, seen: new Map(), ws: null, calls: new Map(), nextId: 1, big: 0, chain: Promise.resolve(), mac: false,
  presence: undefined, quiet: false, macAt: 0, linkWait: true, lastAt: 0, stale: false, closing: new Set(), replyTo: null,
  biz: 'home', engine: 'claude', chatEngine: new Map(), pickedEngine: new Map(), workers: new Map(), itemsEngine: null, caps: [], businesses: [], lists: {}, attention: { conversations: [] }, usage: {}, cards: [], live: new Map(), health: [], beat: new Map(), ended: new Map(), sleep: new Set(),
  screen: 'pair', active: null, activeBiz: null, title: '', items: [], step: new Map(), todos: new Map(), sending: false, drawer: false,
  bandCard: null, doctor: false, canDoctor: false, canFiles: false, loaded: 0, loadGen: 0, reloadAtEnd: null,
  probe: 0, alive: null, dialAt: 0, dialing: false, fails: 0, redial: 0,
  attach: [], // files going with the next message: { id, name, type, size, url, path, state: waiting | sending | ready | failed, reason, done }
};

/* ---------- saved pairing: the PIN is asked once per phone ---------- */

// shortcut: code + PIN stay on this phone in localStorage (iPhone Safari loses IndexedDB keys), so it pairs once;
// whoever holds the unlocked phone can use HQ. "Unpair this phone" here or "New code" on the Mac takes it back.
const PAIR = 'hq-pair';
const loadPair = () => { try { return JSON.parse(localStorage.getItem(PAIR) ?? 'null'); } catch { return null; } };
const savePair = (secret, pin, bits) => { try { localStorage.setItem(PAIR, JSON.stringify({ secret, pin, bits })); } catch { /* private mode: paired for this visit only */ } };
const dropPair = () => { try { localStorage.removeItem(PAIR); localStorage.removeItem('rose'); localStorage.removeItem(LAST); } catch { /* blocked storage */ } };
// The last status the Mac sent, on this phone beside the pairing: the next visit shows it at once (dimmed, with its
// time) while the Mac is reached, and keeps showing it when the Mac is asleep.
const LAST = 'hq-last';
const loadLast = () => { try { return JSON.parse(localStorage.getItem(LAST) ?? 'null'); } catch { return null; } };
const saveLast = () => { try { localStorage.setItem(LAST, JSON.stringify({ at: S.lastAt, businesses: S.businesses, attention: S.attention, usage: S.usage, caps: S.caps })); } catch { /* full or private mode */ } };
const hhmm = (at) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
// The code and PIN ride in the address, so an icon added to the Home Screen pairs itself in its own storage.
const keepInAddress = (secret, pin) => history.replaceState(null, '', `${location.pathname}#k=${secret}&p=${pin}`);

/* ---------- engine centerpiece ---------- */

const mic = new Mic();
const talk = { on: false, starting: false, state: 'off', speechAt: 0, loudAt: 0, noise: 0.03, calmAt: 0, quietSince: 0, timer: 0, speaking: false, queue: 0, buf: '', gen: 0, reply: false, said: new Set(), ctx: null, source: null, play: Promise.resolve(), webPending: 0, phrase: false, inflight: 0, chain: Promise.resolve(), held: false };
// A dictated take: recorded until he taps again, sent to the Mac piece by piece while he talks.
const dict = { on: false, starting: false, finishing: false, startedAt: 0, pieceAt: 0, quietSince: 0, timer: 0, texts: [], failed: 0, pending: 0, queue: Promise.resolve() };
const handsFree = () => { try { return localStorage.getItem(HANDS_FREE) === '1'; } catch { return false; } };
const micListening = () => ['listen', 'hear'].includes(talk.state) || dict.on;
const speechPulse = () => 0.22 + 0.12 * Math.sin(Date.now() / 140);
const speechSamples = new Uint8Array(256);
let rose = null; // the centerpiece starts after the first screen draws
let roseFrame = 0;
function startRose() {
  rose = createCenterpiece($('clawdCenter'), () => {
    if (micListening()) return mic.level;
    if (!talk.source) return speechSynthesis.speaking ? speechPulse() : 0;
    talk.analyser.getByteTimeDomainData(speechSamples);
    let sum = 0;
    for (const sample of speechSamples) sum += ((sample - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(sum / speechSamples.length) * 4);
  });
  placeRose();
  roseForm();
  roseMode();
  roseCompanion();
}

const talking = () => S.screen === 'app' && (S.active != null || S.items.length > 0);
// Scrolled down the rooms: the rose leaves for the corner, as in a chat.
const heroScrolled = () => S.screen === 'app' && !talking() && $('hero').scrollTop > 80;

function placeRose() {
  if (!rose) return;
  const anchor = document.querySelector(S.screen === 'pair' ? '.pair-space' : '.hero-space');
  const spot = document.querySelector('.rose-spot').getBoundingClientRect();
  const a = anchor?.getBoundingClientRect();
  const big = a && a.height > 0 ? a : { left: 0, width: innerWidth, top: 60, height: innerHeight * 0.4 };
  const r = Math.max(90, Math.min(big.height * 0.5, big.width * 0.47, 200));
  const center = { x: big.left + big.width / 2, y: big.top + big.height * 0.47, r };
  const side = { x: spot.left + spot.width / 2, y: spot.top + spot.height / 2, r: 30 };
  rose.setPlaces(center, side, talking() || heroScrolled());
}

function queueRoseLayout() {
  if (roseFrame) return;
  roseFrame = requestAnimationFrame(() => {
    roseFrame = 0;
    placeRose();
  });
}

// The centerpiece shows the open chat's engine or the one selected for a new chat.
function roseForm() {
  const engine = S.active ? S.chatEngine.get(S.active) ?? 'claude' : S.engine;
  document.documentElement.dataset.engine = engine; // the whole page wears the engine's colour (style.css, 2026-12-11)
  rose?.setEngine(engine);
}
// Draw the open conversation's team.
function roseCompanion() {
  const live = [...(S.workers.get(S.active)?.values() ?? [])];
  rose?.companions(live);
  clawd.team(live); // the work strip plays the same scene
}

function roseMode() {
  const state = S.live.get(S.active);
  const waiting = S.active && (state === 'waiting' || S.cards.some((card) => card.convId === S.active));
  const mode = micListening() ? 'listen' : talk.speaking ? 'speak'
    : waiting ? 'wait' : state === 'running' || talk.state === 'send' ? 'think' : 'rest';
  rose?.setMode(mode);
  rose?.setTired(Boolean(S.active && S.sleep.has(S.active)));
}

function show(name) {
  S.screen = name;
  $('pair').hidden = name !== 'pair';
  $('app').hidden = name !== 'app';
  $('app').classList.toggle('talking', talking());
  queueRoseLayout();
}

/* ---------- link ---------- */

const linkUp = () => S.ws?.readyState === WebSocket.OPEN;
const macHere = () => linkUp() && S.mac && !S.quiet; // a send can go out now
const QUIET_MS = 75000;  // the Mac pings every 30 s: this long without a word, it is asleep
const PROBE_MS = 10000;  // the first answer after a connect; a sleeping Mac's socket can look open for minutes
const RETRY_MS = 15000;
const PONG_MS = 3000;   // the relay answers a ping at its edge: no pong this soon, the socket is dead
const ROSE_REST_MS = 60000; // no touch this long: the rose stops drawing until the next touch
const BEAT_MS = 25000;  // a ping this often while the page is in front
const DIAL_MS = 8000;   // a socket still connecting after this long is stuck
const BIG_FRAME = 100000; // a frame this big can take seconds to leave the phone on a slow uplink

// One plain line when the Mac cannot be reached, and why. Nothing during the first seconds of a visit.
function setOffline() {
  const since = S.lastAt ? ` Showing the status from ${hhmm(S.lastAt)}.` : '';
  const note = S.screen === 'pair' ? ''
    : !linkUp() ? (S.linkWait ? '' : 'No connection. Reconnecting…')
      : S.presence === undefined ? ''
        : !S.mac ? `The Mac is asleep or HQ is closed on it.${since} Nothing can be sent until it is back.`
          : S.quiet ? `The Mac is not answering. It may be asleep.${since} Trying again…` : '';
  $('offline').hidden = !note;
  $('offline').textContent = note;
  $('rooms').classList.toggle('stale', S.stale || Boolean(note));
  syncLivePolling();
}

// A call fails with 'offline' (no link or no Mac), 'timeout', 'gone' (the socket died under it) or 'mac'.
function rpc(m, a = [], wait = 25000) {
  if (!linkUp() || !S.mac) return Promise.reject(new Error('offline')); // the relay says no Mac: no 25 s wait for nothing
  const ws = S.ws;
  return new Promise((resolve, reject) => {
    const id = `${PAGE}.${S.nextId++}`; // the Mac's answers reach every open page: only this page's ids match here
    let big = false; // a file or voice part in flight: a ping queued behind it cannot be answered yet
    const settled = () => { if (big) S.big -= 1; big = false; };
    const timer = setTimeout(() => { settled(); S.calls.delete(id); reject(new Error('timeout')); }, wait);
    S.calls.set(id, (msg) => { clearTimeout(timer); settled(); if (msg.lost) reject(new Error('gone')); else if (msg.err) reject(new Error('mac')); else resolve(msg.r); });
    (S.key ? Promise.resolve(S.key) : S.keyReady).then((k) => seal(k, { id, m, a }, 'phone')).then((frame) => {
      if (S.ws !== ws || !S.calls.has(id)) throw new Error('gone'); // never on a newer socket after it was given up
      big = frame.length > BIG_FRAME;
      if (big) S.big += 1;
      ws.send(frame);
    }).catch((err) => { clearTimeout(timer); settled(); S.calls.delete(id); reject(err); });
  });
}
const call = (m, ...a) => rpc(m, a);

async function onFrame(data) {
  if (data[0] === '{') {
    const { presence, denied, ping } = JSON.parse(data);
    if (denied && S.pinPending) { dropPair(); history.replaceState(null, '', location.pathname); lock('Wrong PIN, or an old code: scan the new QR code on the Mac.'); }
    if (ping) heardMac(); // the Mac's own ping, passed on by the relay
    if (presence === undefined) return;
    const was = S.mac;
    Object.assign(S, { presence, mac: presence, quiet: false });
    if (presence) S.macAt = Date.now();
    setOffline();
    if (presence && !was && S.secret) {
      refresh().catch(() => {});
      for (const a of S.attach) if (a.state === 'failed' && a.reason === 'link') retry(a); // cut off by a lost link: again, by itself
    }
    return;
  }
  heardMac();
  const msg = await open(S.key ?? await S.keyReady, data, 'mac', S.seen);
  if (S.pinPending) { S.pinPending = false; savePair(S.secret, S.pin, S.bits); keepInAddress(S.secret, S.pin); } // the Mac answered: the PIN was right
  if (msg.e) onEvent(msg.e, msg.p);
  else S.calls.get(msg.id)?.(msg);
  if (msg.id) S.calls.delete(msg.id);
}

const dialing = () => S.ws && S.ws.readyState <= WebSocket.OPEN;
const PAGE = crypto.randomUUID(); // this page's mark on its socket: the relay drops the old one when it dials again

async function connect() {
  if (!S.secret || S.dialing || dialing()) return; // unpaired, or one socket already: never two
  S.dialing = true;
  let token;
  try { token = await (S.tokenReady ?? tokenOf(S.secret)); } finally { S.dialing = false; }
  if (!S.secret || dialing()) return;
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=phone&t=${token}&s=${PAGE}`);
  Object.assign(S, { ws, dialAt: Date.now(), presence: undefined, mac: false });
  ws.onmessage = (e) => {
    if (S.ws !== ws) return; // a replaced socket's late frames must not run twice
    pong(); // any frame proves the socket alive, not only the relay's pong
    if (e.data !== 'pong') S.chain = S.chain.then(() => onFrame(e.data)).catch(() => {}); // frames stay in order
  };
  ws.onopen = () => { if (S.ws === ws) { S.fails = 0; setOffline(); } };
  ws.onclose = () => { if (S.ws === ws) drop(Math.min(30000, 3000 * 2 ** S.fails++)); };
}

// The socket is gone (closed, or dead without a word): forget it, fail what waited on it, dial again.
function drop(wait = 0) {
  const old = S.ws;
  S.ws = null;
  clearTimeout(S.probe);
  Object.assign(S, { probe: 0, alive: null, mac: false, quiet: false, linkWait: false });
  if (old) { old.onmessage = old.onopen = old.onclose = null; try { old.close(); } catch { /* already gone */ } }
  for (const done of S.calls.values()) done({ lost: true }); // each fails at once and clears its own timer
  S.calls.clear();
  S.big = 0;
  setOffline();
  clearTimeout(S.redial);
  S.redial = setTimeout(connect, wait);
}

// One ping through the relay. On iOS a socket killed in the background can still read OPEN and swallow what is sent.
function probe(then) {
  if (!S.secret || S.screen !== 'app' || document.hidden) return;
  const ws = S.ws;
  if (ws?.readyState === WebSocket.CONNECTING && Date.now() - S.dialAt < DIAL_MS) return; // its presence follows the open
  if (ws?.readyState !== WebSocket.OPEN) { drop(); return; } // none, closed without a close event, or stuck connecting
  if (then) S.alive = then;
  if (S.probe) return; // one ping at a time
  try { ws.send('ping'); } catch { drop(); return; }
  waitPong(ws);
}
// A ping queued behind a big frame (a file or voice part on a slow uplink) cannot be answered until that frame is out,
// and WebKit's bufferedAmount drops only once the whole frame has gone, so it cannot tell slow from dead. While a big
// call waits, its own answer (any frame counts) or its own timeout judges the socket; the next ping after it decides.
function waitPong(ws) {
  S.probe = setTimeout(() => {
    S.probe = 0;
    if (S.ws !== ws) return;
    if (S.big > 0) waitPong(ws);
    else drop();
  }, PONG_MS);
}
function pong() {
  clearTimeout(S.probe);
  S.probe = 0;
  const then = S.alive;
  S.alive = null;
  then?.();
}
// Back in front (app switch, bfcache, network back): prove the socket, then the lists and the open chat again.
const resume = () => probe(() => { if (S.mac) refresh().catch(() => {}); else setOffline(); });

// A word from the Mac: a quiet Mac is back.
function heardMac() {
  S.macAt = Date.now();
  if (!S.quiet) return;
  S.quiet = false;
  setOffline();
  refresh().catch(() => {});
}
setInterval(() => {
  if (!S.quiet && linkUp() && S.mac && S.macAt && Date.now() - S.macAt > QUIET_MS) { S.quiet = true; setOffline(); }
}, 10000);

/* ---------- new chat screen and drawer ---------- */

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Good night' : h < 13 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
const waitingIds = () => new Set(S.cards.map((c) => c.convId));
const answering = new Set(); // cards whose answer is on its way to the Mac
const bizName = (id) => S.businesses.find((b) => b.id === id)?.name ?? id;

const livePanel = $('liveMap');
const main = document.querySelector('.main');
const syncLivePolling = () => mapAwake(S.caps.includes('live') && macHere() && !document.hidden);
function renderLiveButton() {
  const available = S.caps.includes('live');
  $('liveOpen').hidden = $('liveDrawer').hidden = !available;
  $('liveOpen').classList.toggle('on', [...S.live.values()].some((s) => s === 'running' || s === 'waiting'));
  if (!available) closeMap();
}
initMap({
  panel: livePanel, phone: true, fetch: () => rpc('activity', [], PROBE_MS), bizName,
  out: (e) => engineOut(S.attention.engines, e, S.attention.glm),
  openConversation: openChat,
  onClose: () => { main.inert = false; $('liveOpen').focus(); },
});
function showLive() {
  if (!S.caps.includes('live')) return;
  setDrawer(false);
  main.inert = true;
  syncLivePolling();
  openMap();
  livePanel.scrollTop = 0;
  livePanel.querySelector('.map-head button').focus({ preventScroll: true });
}
$('liveOpen').addEventListener('click', showLive);
$('liveDrawer').addEventListener('click', showLive);

// Rooms have no logos: a two-letter mark in the accent colour.
// each room's own little animation (pix.js, 2026-12-11); initials for a room without one
const logo = (id, state = 'idle') => (hasPix(roomSprite(id, state)) ? pix(roomSprite(id, state), 'logo pix-logo')
  : make('span', 'logo mark', bizName(id).split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()));

function renderHero() {
  $('greet').textContent = `${greeting()}.`;
  const wait = waitingIds();
  const needs = S.attention.conversations.filter((c) => wait.has(c.id));
  const unread = S.attention.conversations.length - needs.length;
  const mine = roomsOf().reduce((n, r) => n + r.mine, 0);
  const chats = needs.length === 1 ? 'One chat is waiting for your reply.' : needs.length ? `${needs.length} chats are waiting for your reply.` : '';
  const steps = mine === 1 ? 'One step waits on you.' : mine ? `${mine} steps wait on you.` : '';
  $('status').textContent = [chats, steps].filter(Boolean).join(' ') || (unread === 1 ? 'One chat has finished: it is in the menu.' : unread ? `${unread} chats have finished: they are in the menu.` : 'What shall we do?');
  $('bizPick').replaceChildren(...S.businesses.map((b) => {
    const pick = btn('', '', () => { S.biz = b.id; renderHero(); $('input').focus(); });
    pick.append(logo(b.id), b.name);
    pick.setAttribute('aria-pressed', String(b.id === S.biz));
    return pick;
  }));
  // Built once per set of engines, so a refresh never cuts the switch cue short. GLM and Gemini only when the Mac has them.
  const pick = $('enginePick');
  const engines = availableEngines(S.caps);
  if (pick.dataset.built !== engines.join()) {
    pick.dataset.built = engines.join();
    pick.replaceChildren(...engines.map(([id, label]) => {
      const b = btn(label, `eng eng-${id}`, () => {
        const was = S.engine;
        S.engine = id;
        S.seenEngine = true;
        const area = $('input');
        if (id === 'perplexity' && !area.value) area.value = '/public ';
        if (id !== 'perplexity' && area.value === '/public ') area.value = '';
        renderHero();
        if (id !== was) engineFx(b, id);
      });
      b.dataset.engine = id;
      if (hasPix(`m-${id}`)) b.prepend(pix(`m-${id}`, 'pill-pix'));
      return b;
    }));
  }
  for (const b of pick.children) b.setAttribute('aria-pressed', String(b.dataset.engine === S.engine));
  $('input').placeholder = S.engine === 'perplexity' ? '/public any public task: code, files, research · /models' : 'Ask HQ';
  roseForm();
  $('needs').replaceChildren(...needs.map((c) => {
    const n = btn('', 'need', () => openChat(c.id, c.title, c.biz));
    n.append(logo(c.biz, S.live.get(c.id) === 'waiting' || wait.has(c.id) ? 'wait' : 'idle'), make('b', '', c.title), make('small', '', c.reason));
    return n;
  }));
  $('menu').classList.toggle('alert', S.attention.conversations.some((c) => c.id !== S.active));
  renderRooms();
  renderReply();
  queueRoseLayout(); // the rooms change the space the rose sits in
}

/* ---------- rooms: each room's open items, his steps first; a tap opens one with Mark done and Reply ---------- */

// The Mac's rooms with counts, without what is being closed here; an older Mac build sends only the top lines.
function roomsOf() {
  let rooms = S.attention.rooms;
  if (!rooms) {
    const by = new Map();
    for (const i of S.attention.items ?? []) {
      if (!by.has(i.biz)) by.set(i.biz, { biz: i.biz, name: i.bizName ?? bizName(i.biz), open: 0, mine: 0, items: [] });
      const r = by.get(i.biz);
      r.open += 1;
      r.items.push({ id: null, show: i.show ?? i.text, mine: false });
    }
    rooms = [...by.values()];
  }
  return rooms.map((r) => {
    const gone = r.items.filter((i) => S.closing.has(i.id));
    return { ...r, open: r.open - gone.length, mine: r.mine - gone.filter((i) => i.mine).length, items: r.items.filter((i) => !gone.includes(i)) };
  });
}

function renderRooms() {
  const rooms = roomsOf();
  const open = rooms.filter((r) => r.open > 0).sort((a, b) => b.mine - a.mine); // the rooms waiting on him first
  const clear = rooms.filter((r) => r.open <= 0 && r.biz !== 'home');
  $('rooms').classList.toggle('stale', S.stale || !$('offline').hidden);
  const sig = JSON.stringify([open, clear.map((r) => r.name), S.stale && S.lastAt]);
  if ($('rooms').dataset.sig === sig) return; // the same list: no rebuild, no replayed entrance
  $('rooms').dataset.sig = sig;
  if (!open.length && !clear.length) { $('rooms').replaceChildren(); return; }
  const head = make('div', 'rooms-head');
  head.append(make('span', '', 'Rooms'), make('small', '', S.stale && S.lastAt ? `As of ${hhmm(S.lastAt)}` : ''));
  const cards = open.map((r) => {
    const card = make('section', 'room');
    card.dataset.biz = r.biz;
    const top = make('div', 'room-head');
    const count = make('span', 'room-count');
    count.append(...(r.mine ? [make('em', '', `${r.mine} yours`), ' · '] : []), `${r.open} open`);
    top.append(logo(r.biz), make('b', '', r.name), count);
    card.append(top, ...r.items.map((i) => {
      const row = btn('', `item${i.mine ? ' mine' : ''}`, () => openItem(r, i));
      if (i.id) row.dataset.id = i.id;
      row.append(make('i'), make('span', '', i.show));
      return row;
    }));
    const more = r.open - r.items.length;
    if (more > 0) card.append(make('p', 'room-more', `${more} more in its now.md`));
    return card;
  });
  const rest = clear.length ? [make('p', 'rooms-clear', `Nothing open: ${clear.map((r) => r.name).join(', ')}.`)] : [];
  $('rooms').replaceChildren(head, ...cards, ...rest);
}

let sheetItem = null;
function openItem(room, item) {
  sheetItem = { room, item };
  $('sheetMark').replaceChildren(logo(room.biz));
  $('sheetRoom').textContent = room.name;
  $('sheetText').textContent = item.show;
  $('sheetText').scrollTop = 0;
  $('sheetNote').textContent = macHere() ? '' : 'The Mac is away: Mark done and Reply wait until it is back.';
  $('sheetDone').hidden = !(item.id && S.caps.includes('items'));
  $('sheet').hidden = false;
  $('sheetScrim').hidden = false;
}
function closeSheet() {
  $('sheet').hidden = true;
  $('sheetScrim').hidden = true;
  sheetItem = null;
}

// Mark done waits a few seconds for Undo, then the Mac moves the line from now.md to log.md.
const UNDO_MS = 4000;
let pendingDone = null;
let toastTimer = 0;
let toastUndo = null;
function toast(text, undo = null) {
  clearTimeout(toastTimer);
  toastUndo = undo;
  $('toast').firstChild.textContent = text;
  $('toast').querySelector('.toast-undo').hidden = !undo;
  $('toast').hidden = false;
  toastTimer = setTimeout(hideToast, undo ? UNDO_MS : 6000);
}
function hideToast() { clearTimeout(toastTimer); toastUndo = null; $('toast').hidden = true; }

function markDone() {
  if (!sheetItem) return;
  if (!macHere()) { $('sheetNote').textContent = 'The Mac is away: nothing was closed. Try again when it is back.'; return; }
  const { room, item } = sheetItem;
  closeSheet();
  flushDone();
  S.closing.add(item.id);
  renderHero();
  const timer = setTimeout(() => commitDone(), UNDO_MS);
  pendingDone = { room, item, timer };
  toast(`Marked done: ${short(item.show)}`, () => { clearTimeout(timer); pendingDone = null; S.closing.delete(item.id); renderHero(); });
}
function flushDone() { if (pendingDone) { clearTimeout(pendingDone.timer); commitDone(); } }
async function commitDone() {
  const done = pendingDone;
  pendingDone = null;
  if (!done) return;
  if (toastUndo) hideToast();
  const res = await call('itemDone', { biz: done.room.biz, id: done.item.id }).catch(() => null);
  if (res?.ok) { refreshSoon(); return; }
  S.closing.delete(done.item.id); // still open on the Mac: back in the list, and he is told
  renderHero();
  toast(res?.note ?? 'The Mac did not answer: the item is still open.');
}

// Reply: a new chat in the item's room, the item quoted above the composer; his words go with it.
function replyItem() {
  if (!sheetItem) return;
  const { room, item } = sheetItem;
  closeSheet();
  S.replyTo = { biz: room.biz, name: room.name, show: item.show };
  S.biz = room.biz;
  openChat(null); // renders the reply line and puts the keyboard up, inside his tap
}
function renderReply() {
  const r = S.active ? null : S.replyTo;
  $('replyTo').hidden = !r;
  if (!r) return;
  const p = $('replyTo').firstChild;
  p.replaceChildren(make('b', '', `Reply · ${r.name}: `), r.show);
}

function renderDrawer() {
  const wait = waitingIds();
  const unread = new Set(S.attention.conversations.map((c) => c.id));
  $('chats').replaceChildren(...S.businesses.map((b) => {
    const sec = make('section', 'biz');
    const head = make('div', 'biz-head');
    const plus = btn('', '', () => { S.biz = b.id; openChat(null); });
    plus.innerHTML = PLUS; // static icon, no data
    plus.setAttribute('aria-label', `New chat ${b.name}`);
    head.append(logo(b.id), make('b', '', b.name), plus);
    const rows = (S.lists[b.id] ?? []).slice(0, 15).map((c) => {
      const st = S.live.get(c.id) ?? c.state;
      const kind = st === 'running' ? 'running' : st === 'waiting' || wait.has(c.id) ? 'waiting' : unread.has(c.id) ? 'unread' : '';
      const when = new Date(c.at).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      const state = kind === 'waiting' ? 'wait' : chatState(c.id, c.state);
      const r = btn('', `row ${kind}`, () => openChat(c.id, c.title, b.id));
      r.dataset.conv = c.id; // syncMarks keeps the character and the line under it current
      r.dataset.engine = c.engine ?? 'claude';
      r.dataset.listed = c.state ?? '';
      const text = make('span');
      const name = make('b');
      name.append(engBadge(c.engine ?? 'claude', undefined, state), c.title ?? '');
      text.append(name, make('small', '', kind === 'running' ? (state === 'think' ? 'Thinking…' : 'Working…') : kind === 'waiting' ? 'Waiting for you' : when));
      r.append(text, make('i'));
      r.setAttribute('aria-current', String(c.id === S.active));
      return r;
    });
    sec.append(head, ...(rows.length ? rows : [make('p', 'empty', 'No chats.')]));
    return sec;
  }));
  renderPlan();
  const bad = S.health.filter((c) => ['red', 'yellow'].includes(levelOf(c)));
  $('health').hidden = !bad.length;
  $('health').replaceChildren(...bad.map((c) => make('p', `lv-${levelOf(c)}`, `${c.name}: ${c.note}`)));
}

function renderPlan() {
  const g = S.attention.glm;
  const rows = [
    ['claude', `Claude · ${claudePlanLine(S.usage)}`],
    ...(S.caps.includes('glm') ? [['glm', `GLM · ${glmLine(g)}`, engineOut(null, 'glm', g)]] : []),
    ...engineLines({ ...(S.attention.engines || {}), ...(S.attention.local?.configured ? { local: S.attention.local } : {}) }),
  ];
  renderUsageRows($('plan'), rows, (entries) => entries.map(([e, text, out, details]) => {
    const row = make('div', 'usage-row');
    row.append(engBadge(e, undefined, details?.state ?? (out ? 'sleep' : 'idle')), make('span', '', text));
    const link = usageLink(details);
    if (link) row.append(link);
    return row;
  }));
}

/* ---------- Doctor: the Mac's checks, each with its fix ---------- */

const levelOf = (c) => c.level ?? (c.ok ? 'green' : 'red'); // an older Mac build sends only ok
const LEVEL_WORD = { green: 'OK', yellow: 'Look', red: 'Fix', skip: 'Not checked' };
const FIX_LABEL = { 'rebuild-ptt': 'Rebuild', 'restart-tts': 'Restart voice', 'reconnect-phone': 'Reconnect', 'fix-state-perms': 'Make private' };
const DOCTOR_WAIT = 150000;
const FIX_WAIT = 700000; // a rebuild of push-to-talk can take minutes on a busy Mac

function renderDoctor(note = '') {
  const box = $('doctor');
  box.hidden = !S.doctor;
  if (!S.doctor) return;
  const head = make('div', 'doc-head');
  head.append(make('h2', '', 'Doctor'), btn('Close', 'doc-close', () => { S.doctor = false; renderDoctor(); }));
  const rows = S.health.map((c) => {
    const level = levelOf(c);
    const row = make('div', `doc-row lv-${level}`);
    const dot = make('i');
    dot.setAttribute('aria-label', LEVEL_WORD[level] ?? level);
    const text = make('div');
    text.append(make('b', '', c.name), make('small', '', c.note ?? ''));
    if (c.fix && level !== 'green') text.append(make('small', 'fix', c.fix));
    row.append(dot, text);
    if (c.action && level !== 'green' && S.canDoctor) {
      const fix = btn(FIX_LABEL[c.action] ?? 'Fix', 'doc-fix', async () => {
        fix.disabled = true;
        fix.textContent = 'Working…';
        try {
          const res = await rpc('doctorFix', [c.action], FIX_WAIT);
          S.health = await rpc('doctor', [], DOCTOR_WAIT);
          renderDoctor(res?.note ?? '');
        } catch { renderDoctor('The Mac did not answer.'); }
      });
      row.append(fix);
    }
    return row;
  });
  const run = btn('Check now', 'doc-run', async () => {
    run.disabled = true;
    run.textContent = 'Checking…';
    try { S.health = await rpc('doctor', [], DOCTOR_WAIT); renderDoctor(); renderDrawer(); } catch { renderDoctor('The Mac did not answer.'); }
  });
  run.disabled = !S.canDoctor;
  const parts = [head, ...(rows.length ? rows : [make('p', 'note', 'Never checked.')]), run];
  if (!S.canDoctor) parts.push(make('p', 'note', 'Checks and fixes from the phone need the new HQ build on the Mac.'));
  if (note) parts.push(make('p', 'note', note));
  box.replaceChildren(...parts);
}

function setDrawer(open) {
  S.drawer = open;
  $('app').classList.toggle('drawer-open', open);
  $('drawer').inert = !open;
  $('menu').setAttribute('aria-expanded', String(open));
  if (open) { renderDrawer(); void refreshPlan(); }
}

async function refreshPlan() {
  if (!S.drawer || !S.mac || S.quiet || document.hidden || !linkUp()) return;
  try {
    const { engines, glm, usage } = await call('attention');
    S.attention = { ...S.attention, engines, glm };
    S.usage = usage ?? S.usage;
    renderPlan();
  } catch { /* the next reconnect or drawer open retries */ }
}
setInterval(refreshPlan, 60_000);

async function refreshLists() {
  const ids = S.businesses.map((b) => b.id);
  const res = await Promise.all(ids.map((id) => call('list', id)));
  ids.forEach((id, i) => { S.lists[id] = res[i]?.items ?? []; });
  for (const c of Object.values(S.lists).flat()) if (c.engine) S.chatEngine.set(c.id, c.engine);
  renderDrawer();
  renderEngine();
}

// Once at a time: a return to the app fires visibility, focus and presence together.
let refreshing = null;
const refresh = () => (refreshing ??= refreshNow().finally(() => { refreshing = null; }));
async function refreshNow() {
  let snap;
  try {
    snap = await rpc('snapshot', [], PROBE_MS);
  } catch (err) {
    if (err.message === 'timeout' && linkUp() && S.mac) { // the socket is there, the Mac is not
      S.quiet = true;
      setOffline();
      probe(); // or the socket is dead: then it is dialed again in seconds
      setTimeout(() => { if (S.quiet && linkUp() && S.mac) refresh().catch(() => {}); }, RETRY_MS);
    }
    throw err;
  }
  Object.assign(S, { quiet: false, stale: false, lastAt: Date.now() });
  setOffline();
  const businesses = snap.businesses; // Home first, then the HQ rooms
  if (!S.seenEngine) { S.engine = snap.engine ?? 'claude'; S.seenEngine = true; }
  Object.assign(S, { businesses, attention: snap.attention, usage: snap.usage, cards: snap.cards, health: snap.health ?? [], caps: snap.caps ?? [], canFiles: (snap.caps ?? []).includes('files'), canDoctor: (snap.caps ?? []).includes('doctor') });
  $('attach').hidden = !S.canFiles; // an older Mac build takes no files
  if (!S.seenBiz) { S.biz = snap.business; S.seenBiz = true; }
  S.live = new Map(snap.live.map((c) => [c.id, c.state])); // a run that ended while the phone was away is not running any more
  renderLiveButton();
  syncLivePolling();
  const workers = new Map();
  for (const c of snap.live) {
    if (c.engine) S.chatEngine.set(c.id, c.engine);
    const live = c.delegates ? new Map(c.delegates) : S.workers.get(c.id);
    if (live?.size) workers.set(c.id, live);
  }
  S.workers = workers;
  renderHero();
  renderPlan();
  roseCompanion();
  roseMode();
  renderDoctor();
  saveLast();
  await refreshLists();
  if (S.active) await loadChat();
}

let attentionTimer = 0;
function refreshSoon() {
  clearTimeout(attentionTimer);
  attentionTimer = setTimeout(async () => {
    try {
      S.attention = await call('attention');
      S.usage = S.attention.usage;
      S.lastAt = Date.now();
      saveLast();
      renderHero();
      await refreshLists();
    } catch { /* next change tries again */ }
  }, 400);
}

/* ---------- chat ---------- */

// The saved history replaces what was shown. What streamed in while it loaded stays after it, and so do the
// page's own notes since the last load (a send that did not go, how a run ended): the Mac does not keep those.
async function loadChat() {
  const id = S.active;
  const gen = ++S.loadGen;
  const mark = S.items.length;
  const items = await call('history', id, S.activeBiz);
  if (gen !== S.loadGen || id !== S.active) return; // a newer load started (refresh, run end, the chat opened again): it writes
  const fresh = S.items.slice(mark);
  S.items = [...items, ...S.items.slice(S.loaded, mark).filter((i) => i.local), ...fresh];
  S.loaded = items.length;
  if (!fresh.some((i) => i.t === 'rose')) S.newMsg = true; // the next words start a new bubble, never glue onto a saved answer
  // A run still going: the message it is writing is not saved yet, so the chat loads once more when it ends.
  S.reloadAtEnd = S.live.get(id) === 'running' ? id : null;
  S.itemsEngine ??= S.chatEngine.get(id) ?? items.findLast((i) => i.t === 'divider')?.engine ?? 'claude';
  renderTalk();
}

function openChat(id, title = '', biz = S.biz) {
  if (talk.on) stopSpeaking(); // the old chat's end will never reach this one
  if (id) S.replyTo = null;
  Object.assign(S, { active: id, activeBiz: id ? biz : null, title, items: [], loaded: 0, reloadAtEnd: null, newMsg: true, itemsEngine: null });
  if (talk.on) setTalk(running() ? 'wait' : 'listen');
  setDrawer(false);
  show('app');
  renderTalk();
  if (id) { call('seen', id).catch(() => {}); loadChat().catch(() => { if (id === S.active && !S.items.length) pushItem({ t: 'note', text: 'This chat loads when the Mac is back.' }); }); }
  else $('input').focus();
}

function paintFailoverNode(node, item) {
  const c = item.chain || {};
  const hops = make('div', 'failover-hops');
  (c.hops || []).forEach((h, i) => {
    if (i > 0) hops.append(make('span', 'failover-arrow', '->'));
    const pill = make('span', `failover-hop ${h.status || 'running'}`);
    pill.append(document.createElement('i'), engBadge(h.engine, undefined, h.status === 'done' ? 'done' : h.status === 'failed' ? 'oops' : h.status === 'paused' ? 'wait' : 'work'));
    const hostInfo = h.engine === 'local' && h.host ? ` (${h.host}${h.model ? ` · ${h.model}` : ''})` : '';
    const st = h.status === 'failed' && h.reason ? ` · ${h.reason}` : h.status === 'switching' ? ' · switching' : '';
    pill.append(make('span', '', `${ENGINE_NAME[h.engine] ?? h.engine}${hostInfo}${st}`));
    hops.append(pill);
  });
  node.replaceChildren(hops);
  if (c.paused) {
    const p = make('div', 'failover-paused', c.paused.note);
    if (item.switchTo) p.append(continueBtn({ switchTo: item.switchTo, conv: item.conv }));
    node.append(p);
  }
  if (c.rundown) node.append(make('div', 'failover-rundown', c.rundown));
  else if (!c.paused && item.switchTo && c.finished) {
    const acts = make('div', 'failover-rundown');
    acts.append(continueBtn({ switchTo: item.switchTo, conv: item.conv }));
    node.append(acts);
  }
  return node;
}

const FAIL = /^(Not edited|Command not run|\w+ did not finish:)/;
function itemNode(item) {
  let node;
  if (item.t === 'user') {
    node = make('div', 'me');
    if (item.text) node.append(make('div', 'me-text', item.text));
    if (item.files?.length) node.append(filesNode(item));
  } else if (item.t === 'failover') {
    node = paintFailoverNode(make('div', 'failover-timeline'), item);
  }
  else if (item.t === 'divider') {
    node = make('div', 'divider');
    node.dataset.engine = item.engine;
    node.setAttribute('role', 'separator');
    node.append(engBadge(item.engine), make('span', '', `Continued on ${ENGINE_NAME[item.engine] ?? item.engine}`));
  } else if (item.t === 'note') {
    node = make('div', 'note', item.text);
    if (item.switchTo) node.append(continueBtn(item));
  } else if (item.t === 'chip') {
    node = make('div', 'step');
    node.append(make('i'), ...(item.delegate ? [engBadge(item.delegate, undefined, item.pending ? 'work' : item.doneAt && Date.now() - item.doneAt < FLASH_MS ? 'done' : 'idle')] : []), make('span'));
    paintStep(node, item);
  } else if (item.t === 'think') {
    node = make('details', `think${item.live ? ' live' : ''}`);
    const sum = make('summary');
    const eng = S.active ? S.chatEngine.get(S.active) ?? 'claude' : S.engine;
    if (item.live && CAST[eng]) sum.append(pix(castSprite(eng, 'think'), 'think-pix')); // thinking, while it reasons
    sum.append(make('b', '', item.live ? 'Thinking' : 'Reasoning'), make('span', '', lastLine(item.text)));
    node.append(sum, make('div', '', item.text));
  } else {
    node = make('div', 'she');
    node.append(renderMarkdown(item.text));
  }
  item.node = node;
  return node;
}
// After a usage limit: the same chat picks the turn up on the other plan.
function continueBtn(item) {
  const b = btn(`Continue on ${ENGINE_NAME[item.switchTo]}`, `go eng-${item.switchTo}`, async () => {
    if (item.used || running()) return;
    item.used = true;
    b.disabled = true;
    const res = await call('continue', { id: item.conv, biz: S.activeBiz, engine: item.switchTo }).catch(() => null);
    if (!res?.ok) { item.used = false; b.disabled = false; return; }
    S.live.set(item.conv, 'running');
    S.sleep.delete(item.conv);
    beat(item.conv);
    if (talk.on) talk.reply = true; // hands-free: what the next engine answers is read aloud too
    renderChatState();
    renderEngine();
  });
  b.prepend(engBadge(item.switchTo, undefined, engineOut(S.attention.engines, item.switchTo, S.attention.glm) ? 'sleep' : 'idle')); // the engine it moves to, by its character
  b.disabled = Boolean(item.used);
  return b;
}
function paintStep(node, item) {
  node.className = `step ${item.pending || /^Waiting/.test(item.label) ? 'wait' : FAIL.test(item.label) ? 'fail' : 'done'}`;
  node.lastChild.textContent = item.label;
  const badge = item.delegate && node.querySelector('.eng-badge');
  if (badge && badge.querySelector('.working') && !item.pending) { // done: its character cheers, then rests
    item.doneAt = item.failed ? 0 : Date.now();
    engBadge(item.delegate, badge, item.failed ? 'idle' : 'done');
    setTimeout(() => { if (badge.isConnected && badge.dataset.state === 'done') engBadge(item.delegate, badge); }, FLASH_MS);
  }
}
const lastLine = (t) => t.trim().split('\n').at(-1)?.slice(-140) ?? '';

const running = () => ['running', 'waiting'].includes(S.live.get(S.active));
const dots = make('div', 'dots');
dots.append(make('i'), make('i'), make('i'));
const clawd = mascotStage(); // the working engine's character walks here instead of the three dots
dots.append(clawd);

function renderTalk() {
  $('app').classList.toggle('talking', talking());
  $('title').textContent = S.title || 'New chat';
  renderEngine();
  const box = $('talk');
  box.replaceChildren(...S.items.map(itemNode));
  renderChatState();
  renderBand();
  renderTodos();
  renderHero();
  pinned = true;
  box.scrollTop = box.scrollHeight;
  queueRoseLayout();
}

// The open chat's engine, from the Mac's own record of it (list, live state), never from the picker for new chats.
function renderEngine() {
  const e = S.active ? S.pickedEngine.get(S.active) ?? S.chatEngine.get(S.active) ?? 'claude' : null;
  $('chatEngineWrap').hidden = !e;
  if (e) {
    engBadge(e, $('engBadge'), chatState(S.active));
    const select = $('chatEnginePick');
    const engines = availableEngines(S.caps);
    if (select.dataset.engines !== engines.join()) {
      select.dataset.engines = engines.join();
      select.replaceChildren(...engines.map(([id, name]) => new Option(name, id)));
    }
    select.value = e;
    select.disabled = running();
    const locInit = S.localInits?.get(S.active);
    const locSel = locInit?.label || (S.attention?.local?.selected ? `${S.attention.local.selected.label} · ${S.attention.local.selected.shortModel} · ${S.attention.local.selected.capability}` : null);
    $('input').placeholder = e === 'perplexity' ? '/public any public task: code, files, research · /models' : (e === 'local' && locSel ? `Local (${locSel})` : 'Ask HQ');
  }
  roseForm();
  roseCompanion();
}

$('chatEnginePick').addEventListener('change', () => {
  if (!S.active || running()) return;
  const picked = $('chatEnginePick').value;
  S.pickedEngine.set(S.active, picked);
  const area = $('input');
  if (picked === 'perplexity' && !area.value) area.value = '/public ';
  if (picked !== 'perplexity' && area.value === '/public ') area.value = '';
  renderEngine();
});

// The chat follows new words while he is at the bottom; scrolled up to read, it stays where he is. Judged from his own
// scrolling, not after the chat grew: a whole reply or a picture arriving at once must not end the follow.
let pinned = true;
$('talk').addEventListener('scroll', () => { const b = $('talk'); pinned = b.scrollHeight - b.scrollTop - b.clientHeight < 40; }, { passive: true });
function scrollDown() { if (pinned) $('talk').scrollTop = $('talk').scrollHeight; }
new ResizeObserver(scrollDown).observe($('talk')); // the dock or the keyboard took space

function pushItem(item) {
  S.items.push(item);
  const box = $('talk');
  if (S.items.length === 1) { renderTalk(); return; }
  box.insertBefore(itemNode(item), dots.parentNode === box ? dots : null);
  scrollDown();
}

// A note from this page (not from the Mac): it stays when the chat is loaded again.
const say1 = (text) => pushItem({ t: 'note', text, local: true });

function endThinking() {
  const last = S.items.at(-1);
  if (last?.t !== 'think' || !last.live) return;
  last.live = false;
  last.node.classList.remove('live');
  last.node.querySelector('.think-pix')?.remove(); // the busy loop ends with the thinking
  last.node.querySelector('summary b').textContent = 'Reasoning';
}

function renderChatState() {
  const st = S.live.get(S.active);
  const state = chatState(S.active);
  const busy = running() || HELD.has(state); // the strip walks while it runs, stands on its wait, finish, error or limit, then folds
  $('state').textContent = st === 'waiting' ? 'Waiting for you' : st === 'running' ? (state === 'think' ? 'Thinking…' : 'Working…') : S.sleep.has(S.active) ? 'At its limit' : S.activeBiz ? bizName(S.activeBiz) : bizName(S.biz);
  $('state').classList.toggle('live', Boolean(st && st !== 'stopped'));
  $('sendText').textContent = running() ? 'Stop' : 'Send';
  $('send').classList.toggle('stop', running());
  const box = $('talk');
  const eng = S.active ? S.chatEngine.get(S.active) ?? 'claude' : S.engine;
  dots.classList.add('clawd'); // every engine's character walks here now, not only Claude's
  if (busy) { if (dots.parentNode !== box) box.append(dots); } else dots.remove();
  clawd.busy(busy, eng, state);
  rose?.setWriting(state === 'work');
  box.setAttribute('aria-busy', String(st === 'running')); // VoiceOver reads the finished reply once, not every batch
  roseMode();
}

// The characters follow the clock too (a quiet stretch turns to thinking, a cheer ends), in place: no call to the Mac.
let marksDrawn = '';
function syncMarks() {
  const badge = $('engBadge');
  $('chatEnginePick').disabled = running();
  if (!$('chatEngineWrap').hidden) { const e = S.active ? S.pickedEngine.get(S.active) ?? S.chatEngine.get(S.active) ?? 'claude' : S.engine; if (badge.dataset.state !== chatState(S.active)) engBadge(e, badge, chatState(S.active)); }
  for (const r of $('chats').querySelectorAll('.row[data-conv]')) {
    const st = S.live.get(r.dataset.conv);
    const state = st !== 'running' && r.classList.contains('waiting') ? 'wait' : chatState(r.dataset.conv, r.dataset.listed);
    const b = r.querySelector('.eng-badge');
    if (b && b.dataset.state !== state) engBadge(r.dataset.engine, b, state);
    if (st === 'running') r.querySelector('small').textContent = state === 'think' ? 'Thinking…' : 'Working…'; // the line follows the character
  }
}
setInterval(() => {
  if (document.hidden || S.screen === 'pair') return;
  syncMarks();
  const sig = `${S.screen}|${S.active}|${chatState(S.active)}`;
  if (sig === marksDrawn) return;
  marksDrawn = sig;
  renderChatState();
}, 500);

function renderTodos() {
  const list = S.todos.get(S.active) ?? [];
  const show = list.some((t) => t.status !== 'completed');
  $('todos').hidden = !show;
  if (!show) return;
  const ul = make('ul');
  ul.append(...list.map((t) => make('li', t.status, t.content)));
  $('todos').replaceChildren(ul);
}

const bandLive = make('p', 'sr');
bandLive.setAttribute('role', 'status');
bandLive.setAttribute('aria-live', 'polite');
document.body.append(bandLive);
const SKIPPED = 'skipped'; // Skip for now: the model gets this answer, never a denial

// Every waiting card of this chat can be reached: ‹ 1 of 3 › pages through them.
function bandPager(mine, at) {
  if (mine.length < 2) return null;
  const box = make('div', 'pager');
  const go = (step) => { S.bandCard = mine[(at + step + mine.length) % mine.length].cardId; renderBand(); };
  const prev = btn('\u2039', 'pg', () => go(-1));
  prev.setAttribute('aria-label', 'Previous card');
  const next = btn('\u203a', 'pg', () => go(1));
  next.setAttribute('aria-label', 'Next card');
  box.append(prev, make('span', '', `${at + 1} of ${mine.length}`), next);
  return box;
}

function renderBand() {
  const band = $('band');
  const mine = S.cards.filter((c) => c.convId === S.active);
  const card = mine.find((c) => c.cardId === S.bandCard) ?? mine[0];
  band.hidden = !card || S.screen !== 'app';
  if (band.hidden) { band.replaceChildren(); return; }
  const isNew = S.bandCard !== card.cardId;
  S.bandCard = card.cardId;
  const pager = bandPager(mine, mine.indexOf(card));
  band.setAttribute('aria-label', card.kind === 'question' ? 'Question from HQ' : 'Approval request');
  // The card stays until the Mac has taken the answer: one tapped while the Mac is away is not lost with it.
  const answer = async (decision, answers) => {
    if (answering.has(card.cardId)) return;
    answering.add(card.cardId);
    try {
      const took = await call('answer', { cardId: card.cardId, decision, answers }).catch((err) => err?.message ?? 'offline');
      if (took !== true) {
        say1(took === 'timeout' || took === 'gone' ? 'The Mac did not answer: it may have taken it. The card stays until the Mac confirms.' : 'The Mac did not take the answer: nothing was sent. Answer again when it is back.');
        return;
      }
      S.cards = S.cards.filter((c) => c.cardId !== card.cardId);
      S.step.delete(card.cardId);
      renderBand();
      roseMode();
    } finally {
      answering.delete(card.cardId);
    }
  };
  const acts = make('div', 'acts');
  const body = make('div', 'band-body');
  if (card.kind === 'question') {
    const step = S.step.get(card.cardId) ?? newQuestionStep();
    S.step.set(card.cardId, step);
    const flow = questionFlow(card.questions, step, { make, button: btn, render: renderBand, submit: (answers) => answer('allow', answers) });
    const { q, edit, next } = flow;
    const head = make('div', 'band-head');
    head.append(make('small', '', `${flow.label}${q?.header ? ` · ${q.header}` : ''}`));
    if (pager) head.append(pager);
    body.append(flow.nav);
    if (flow.back) acts.append(flow.back);
    const dismiss = btn('Dismiss all', 'dismiss', () => answer('deny'));
    bandLive.textContent = q ? `${flow.label} from HQ.` : 'Review your answers.';
    if (!q) {
      body.append(flow.review);
      acts.append(flow.send);
      band.replaceChildren(head, body, acts, dismiss);
      return;
    }
    body.append(make('h2', '', q.question));
    const picked = new Set(edit.picked);
    let confirm = null;
    const group = make('div', 'opts');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', q.question);
    for (const o of q.options) {
      const b = btn('', 'opt', () => {
        if (!q.multiSelect) { next(o.label); return; }
        if (picked.has(o.label)) picked.delete(o.label); else picked.add(o.label);
        edit.picked = [...picked];
        b.setAttribute('aria-pressed', String(picked.has(o.label)));
        confirm.disabled = !picked.size;
      });
      b.append(make('b', '', o.label));
      if (o.description) b.append(make('small', '', o.description));
      b.setAttribute('aria-pressed', String(q.multiSelect ? picked.has(o.label) : !edit.custom && flow.value === o.label));
      group.append(b);
      if (o.preview) {
        const more = make('details', 'preview');
        more.append(make('summary', '', 'Preview'), make('pre', '', o.preview));
        group.append(more);
      }
    }
    const other = btn('', 'opt other', () => { form.hidden = false; edit.draft ??= ''; field.focus(); });
    other.append(make('b', '', 'Other…'), make('small', '', 'Write your own answer'));
    const form = make('form', 'other-form');
    const field = make('input');
    field.type = 'text';
    field.placeholder = 'Your answer';
    field.setAttribute('aria-label', 'Your own answer');
    field.value = edit.draft ?? '';
    field.addEventListener('input', () => { edit.draft = field.value; });
    form.append(field, make('button', '', 'Answer'));
    form.hidden = edit.draft == null;
    form.addEventListener('submit', (e) => { e.preventDefault(); if (field.value.trim()) next(field.value.trim(), 'other'); });
    group.append(other, form);
    body.append(group);
    if (q.multiSelect) {
      confirm = btn('Confirm', 'yes', () => { if (picked.size) next([...picked].join(', '), 'multi'); });
      confirm.disabled = !picked.size;
      acts.append(confirm);
    }
    acts.append(btn('Skip for now', '', () => next(SKIPPED, 'skip')));
    band.replaceChildren(head, body, acts, dismiss);
    return;
  }
  const head = make('div', 'band-head');
  head.append(make('h2', '', card.title));
  if (pager) head.append(pager);
  if (card.what) body.append(make('p', '', card.what));
  if (card.file) body.append(make('p', '', `${card.where}/${card.file}`));
  else if (card.where) body.append(make('p', '', card.where));
  if (card.command) body.append(make('code', '', card.command));
  if (card.preview) body.append(make('p', '', card.preview));
  if (card.full) {
    const more = make('details');
    more.append(make('summary', '', 'Show all'), make('pre', '', card.full));
    body.append(more);
  }
  const deny = btn('Deny', 'no', () => answer('deny'));
  acts.append(btn('Approve', 'yes', () => answer('allow')), deny);
  band.replaceChildren(head, body, acts);
  if (card.defaultToNo) deny.focus();
  if (isNew) bandLive.textContent = `Approval request: ${card.title}`;
}

function onEvent(name, p) {
  if (name === 'usage') { S.usage = p; return; }
  if (name === 'card:new') { S.cards.push(p); renderBand(); renderHero(); roseMode(); refreshSoon(); return; }
  if (name === 'card:gone') { S.cards = S.cards.filter((c) => c.cardId !== p.cardId); renderBand(); renderHero(); roseMode(); return; }
  if (name === 'conv:state') {
    if (p.state === 'running') { // a new run: awake again, counting from now
      S.sleep.delete(p.id);
      S.ended.delete(p.id);
      if (S.live.get(p.id) !== 'running') beat(p.id);
    }
    S.live.set(p.id, p.state);
    renderLiveButton();
    if (p.engine) S.chatEngine.set(p.id, p.engine);
    if (p.id === S.active && p.engine) {
      if (S.itemsEngine && S.itemsEngine !== p.engine && S.items.length) pushItem({ t: 'divider', engine: p.engine }); // the chat moved engines
      S.itemsEngine = p.engine;
    }
    if (p.id === S.active) { renderChatState(); renderEngine(); }
    roseMode();
    refreshSoon();
    return;
  }
  if (name === 'conv:todos') { S.todos.set(p.id, p.todos); if (p.id === S.active) renderTodos(); return; }
  if (name === 'conv:chip' && p.delegate && p.waiting) {
    if (!S.workers.has(p.id)) S.workers.set(p.id, new Map());
    S.workers.get(p.id).set(p.toolId, p.delegate);
  } else if (name === 'conv:chip-update') {
    const workers = S.workers.get(p.id);
    if (workers?.delete(p.toolId) && !workers.size) S.workers.delete(p.id);
  } else if (name === 'conv:run-end') {
    S.workers.delete(p.id);
    const intermediate = Boolean(p.auto || p.intermediate);
    S.live.set(p.id, intermediate ? 'running' : 'stopped');
    if (!intermediate && p.switchTo && p.note) S.sleep.add(p.id); else S.sleep.delete(p.id);
    if (!intermediate) S.ended.set(p.id, { status: p.status, at: Date.now(), note: p.note });
  }
  if (name === 'conv:init') {
    S.localInits ??= new Map();
    if (p.engine === 'local') S.localInits.set(p.id, p);
    if (p.local && S.attention) { S.attention.local = p.local; renderHero(); }
    if (p.id === S.active && p.engine === 'local') renderEngine();
    return;
  }
  if (name === 'conv:note') {
    if (p.id === S.active && p.text) pushItem({ t: 'note', text: p.text, local: true });
    return;
  }
  if (name === 'conv:failover') {
    if (p.id === S.active && p.chain) {
      const existing = S.items.findLast((i) => i.t === 'failover' && i.chain?.id === p.chain.id);
      if (existing) {
        existing.chain = p.chain;
        existing.switchTo = p.to;
        if (existing.node) paintFailoverNode(existing.node, existing);
      } else {
        pushItem({ t: 'failover', chain: p.chain, switchTo: p.to, conv: p.id, local: true });
      }
      scrollDown();
    }
    return;
  }
  if (['conv:chip', 'conv:chip-update', 'conv:run-end'].includes(name) && !(name === 'conv:run-end' && (p.auto || p.intermediate)) && p.id === S.active) roseCompanion();
  if (name === 'conv:delta' || name === 'conv:chip') beat(p.id); // every running chat's character follows its own words
  if (p.id !== S.active) return;
  if (name === 'conv:message-start') S.newMsg = true;
  else if (name === 'conv:think') {
    let last = S.items.at(-1);
    if (last?.t !== 'think' || !last.live) { last = { t: 'think', text: '', live: true }; pushItem(last); }
    last.text += p.text;
    last.node.lastChild.textContent = last.text;
    last.node.querySelector('summary span').textContent = lastLine(last.text);
    scrollDown();
  } else if (name === 'conv:delta') {
    endThinking();
    let last = S.items.at(-1);
    if (S.newMsg || last?.t !== 'rose') { last = { t: 'rose', text: '' }; S.newMsg = false; pushItem(last); }
    last.text += p.text;
    last.node.replaceChildren(renderMarkdown(last.text));
    scrollDown();
    sayFeed(p.text);
  } else if (name === 'conv:chip') { endThinking(); pushItem({ t: 'chip', label: p.label, toolId: p.toolId, pending: p.waiting !== false, delegate: p.delegate }); S.newMsg = true; }
  else if (name === 'conv:chip-update') {
    const item = S.items.findLast((i) => i.toolId === p.toolId);
    if (item) { item.label = p.label; item.pending = false; item.failed = p.failed; if (item.node) paintStep(item.node, item); }
  } else if (name === 'conv:run-end') {
    const isIntermediate = Boolean(p.auto || p.intermediate);
    const note = (!p.chain || p.chain.hops?.length <= 1) && p.note ? { t: 'note', text: p.note, local: true, ...(p.switchTo && !isIntermediate ? { switchTo: p.switchTo, conv: p.id } : {}) } : null;
    if (!isIntermediate && p.status === 'errore' && !S.sleep.has(p.id)) rose?.oops?.();
    if (!isIntermediate) {
      endThinking();
      for (const i of S.items) if (i.pending) { i.pending = false; paintStep(i.node, i); }
    }
    if (p.chain && (p.chain.hops?.length > 1 || p.paused || p.rundown)) {
      const existing = S.items.findLast((i) => i.t === 'failover' && i.chain?.id === p.chain.id);
      if (existing) {
        existing.chain = p.chain;
        existing.switchTo = !isIntermediate ? p.switchTo : null;
        if (existing.node) paintFailoverNode(existing.node, existing);
      } else {
        pushItem({ t: 'failover', chain: p.chain, switchTo: !isIntermediate ? p.switchTo : null, conv: p.id, local: true });
      }
    }
    if (S.reloadAtEnd === p.id && !isIntermediate) {
      S.reloadAtEnd = null;
      const after = () => { if (note && p.id === S.active) pushItem(note); };
      loadChat().then(after, after);
    } else if (note) pushItem(note);
    renderChatState();
    if (p.status === 'finita') rose?.pulse(true);
    renderTodos();
    if (!isIntermediate) sayEnd();
    if (p.auto && talk.on) { talk.reply = true; if (!talk.queue) setTalk('wait'); }
    if (!isIntermediate) sendHeld();
  }
}

async function submit(spoken) {
  if (spoken == null && running()) { call('stop', S.active).catch(() => {}); return false; }
  const area = $('input');
  const words = (spoken ?? area.value).trim();
  // What sits in the tray goes with the message, typed or spoken; files alone are enough (the Mac adds the words).
  const mine = [...S.attach];
  if (!words && !mine.length) return false;
  // His words go back in the box, typed or dictated, before anything he typed while it waited (and the box grows).
  const giveBack = () => { area.value = area.value.trim() ? `${words}\n${area.value}` : words; area.dispatchEvent(new Event('input')); };
  if (S.sending) { // another message is still going out with its files (one flag for the whole page)
    if (spoken != null) giveBack();
    say1('Another message is still going out with its files: this one can go once that one has. Your words are in the box.');
    return false;
  }
  if (!macHere()) { // said at once: the words and the files stay where they are
    if (spoken != null) giveBack(); // dictated words were never in the box
    say1(S.quiet ? 'The Mac is not answering, so nothing was sent. Your words are still in the box.' : 'The Mac is asleep or HQ is closed, so nothing was sent. Your words are still in the box.');
    return false;
  }
  const reply = S.active ? null : S.replyTo;
  const text = reply ? `On this open item in ${reply.name} (its now.md): ${reply.show}\n\nMy reply: ${words}` : words;
  S.sending = true;
  if (spoken == null) { area.value = ''; area.style.height = ''; }
  if (spoken == null && mine.length) keepUnsent(words); // uploads can take minutes: iOS may close the page meanwhile
  const unread = (names) => say1(names.length === 1 ? `"${names[0]}" could not be read on the Mac: it was not sent.` : `${names.length} files could not be read on the Mac: they were not sent.`);
  // Where he pressed Send: he may open another chat while the files go up, and it still goes here.
  const to = S.active;
  const engine = to ? S.pickedEngine.get(to) : S.engine;
  const biz = to ? S.activeBiz : reply?.biz ?? S.biz;
  try {
    await Promise.all(mine.map((a) => a.done)); // the last parts finish first
    const kept = mine.filter((a) => S.attach.includes(a)); // taken out of the tray while it waited: not his to send
    const failed = kept.filter((a) => a.state !== 'ready');
    if (failed.length) { // never his words without the files he picked
      giveBack();
      say1(`${failed.length === 1 ? `"${failed[0].name}" did` : `${failed.length} files did`} not reach the Mac, so nothing was sent. Your words and files are still here: tap Retry, or take the file out, then send again.`);
      return false;
    }
    const files = kept.map(({ path, name, type, size }) => ({ path, name, type, size }));
    if (!text && !files.length) return false;
    const names = files.map((f) => f.name);
    const title = short(reply ? `Re: ${reply.show}` : titleFor(text, names));
    // With files the Mac reads and shrinks the pictures before it answers: on a busy Mac that can take a minute.
    const sentAt = Date.now();
    const res = await rpc('send', [{ id: to, biz, text, title: to ? undefined : title, ...(engine ? { engine } : {}), files }], files.length ? 90000 : 25000);
    if (!res?.ok) {
      giveBack();
      if (res?.missing?.length) unread(res.missing);
      else say1(res?.note ?? 'Not started: the Mac already has six jobs running, or the chat no longer exists.');
      return false;
    }
    if (res.missing?.length) unread(res.missing);
    talk.reply = talk.on; // answers are read aloud only in conversation mode
    const ended = S.ended.get(res.id);
    if (!(ended?.at >= sentAt)) {
      S.live.set(res.id, res.state ?? 'running');
      S.sleep.delete(res.id);
      S.ended.delete(res.id);
    }
    if (S.live.get(res.id) === 'running') beat(res.id);
    if (!to && !S.chatEngine.has(res.id)) S.chatEngine.set(res.id, engine);
    else if (engine === S.pickedEngine.get(to)) S.pickedEngine.delete(to);
    S.attach = S.attach.filter((a) => !kept.includes(a));
    keepVideoDraft();
    renderTray();
    for (const a of kept) if (a.url) thumbs.set(a.path, Promise.resolve(a.url)); // the phone's own small copy, also after a reload
    if (S.active !== to) { refreshSoon(); return true; } // he moved on: it went to its own chat, the drawer shows it
    if (!S.active) { Object.assign(S, { active: res.id, activeBiz: biz, title, itemsEngine: S.chatEngine.get(res.id), replyTo: null }); $('title').textContent = S.title; renderEngine(); renderReply(); }
    S.newMsg = true;
    const went = res.files ?? files.map((f) => f.path); // what really went (an older Mac build does not say)
    const showUser = () => pushItem({ t: 'user', text, files: went.map(fileOf) });
    if (S.live.get(res.id) === 'stopped') {
      await loadChat().catch(() => { if (S.active === res.id) showUser(); });
      // Stopped before the engine kept the message (it failed at once): the words come back to the box, not lost.
      if (S.active === res.id && ended?.status !== 'finita' && !(S.items ?? []).some((i) => i.t === 'user' && String(i.text ?? '').trim() === text.trim())) { if (words) giveBack(); showUser(); }
      if (!to && S.active === res.id && ended?.at >= sentAt && ended.note) pushItem({ t: 'note', text: ended.note, local: true });
    } else showUser();
    renderChatState();
    rose?.pulse();
    refreshSoon();
    return true;
  } catch (err) {
    giveBack();
    say1(err?.message === 'gone' ? 'The connection dropped: it may not have been sent. Your words are back in the box.'
      : err?.message === 'timeout' && mine.length ? 'The Mac took too long to answer: it may have been sent. Your words are back in the box.'
        : 'Not started: the Mac is not answering, so nothing was sent. Your words are back in the box.');
    return false;
  } finally {
    S.sending = false;
    keepUnsent('');
  }
}

// His words while their files go up, kept on the phone: if iOS closes the page meanwhile, the next visit puts them back.
const UNSENT = 'hq-unsent';
const VIDEO_DRAFT = 'hq-video-draft';
function keepVideoDraft() {
  try {
    if (S.attach.some((a) => a.video)) sessionStorage.setItem(VIDEO_DRAFT, '1');
    else sessionStorage.removeItem(VIDEO_DRAFT);
  } catch { /* blocked storage */ }
}
function keepUnsent(words) {
  try { if (words) localStorage.setItem(UNSENT, JSON.stringify({ words, at: Date.now() })); else localStorage.removeItem(UNSENT); } catch { /* private mode */ }
}
function restoreUnsent() {
  let kept = null;
  let hadVideos = false;
  try { kept = JSON.parse(localStorage.getItem(UNSENT) ?? 'null'); } catch { /* blocked storage */ }
  try { hadVideos = sessionStorage.getItem(VIDEO_DRAFT) === '1'; sessionStorage.removeItem(VIDEO_DRAFT); } catch { /* blocked storage */ }
  keepUnsent('');
  const area = $('input');
  if (!kept?.words || Date.now() - kept.at > 24 * 3600 * 1000 || area.value.trim()) {
    if (hadVideos) say1('HQ closed before sending the attached video. Pick it again to upload it.');
    return;
  }
  area.value = kept.words;
  say1('A message was still sending when the app closed. Its words are back in the box in case it did not go; its files have to be attached again.');
}

/* ---------- attachments: photos and files go to the Mac, which saves them ---------- */

const fileOf = (p) => ({ path: p, name: p.slice(p.lastIndexOf('/') + 1) });
const trayNodes = new Map(); // attachment id -> its node in the tray
const thumbs = new Map(); // a file's path -> a small copy of it (the phone's own, or the Mac's), for as long as the page lives
let uploadTurn = Promise.resolve(); // one file at a time: the Mac puts one set of parts together at a time
let previewTurn = Promise.resolve(); // one picture decoded at a time: a full-size iPhone photo is about 100 MB decoded
const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

const picUrl = (r) => (r?.ok ? URL.createObjectURL(new Blob([fromB64(r.data)], { type: r.mime })) : '');
// The Mac's small copy of a picture he sent, asked once per path: '' when it has none (a file it did not save, kept
// so it is not asked again), null when it did not answer (asked again on the next render).
function thumbOf(path) {
  if (!thumbs.has(path)) thumbs.set(path, call('thumb', path).then(picUrl, () => { thumbs.delete(path); return null; }));
  return thumbs.get(path);
}
// A sharper copy for the viewer, at most 1600 px (an older Mac answers its small one).
const bigOf = (path) => call('thumb', path, 1600).then(picUrl, () => '');

const fileChip = (f) => {
  const chip = make('span', 'fchip');
  chip.title = f.path;
  chip.append(make('span', 'tray-ext', extOf(f.name).toUpperCase() || 'FILE'), make('span', 'tray-name', f.name));
  return chip;
};

// The files that went with his message: pictures as pictures (a tap shows one full screen), the rest as chips.
function filesNode(item) {
  const box = make('div', 'msg-files');
  const shown = item.files.filter((f) => imageType(f.name));
  const pics = make('div', `pics${shown.length === 1 ? ' solo' : ''}`);
  const chips = make('div', 'fchips');
  for (const f of shown) {
    const img = make('img');
    img.alt = '';
    img.addEventListener('load', scrollDown); // a picture grows the chat when it arrives
    const open = btn('', 'pic', () => { if (img.src) showPicture(img.src, f.name, bigOf(f.path), open); });
    open.setAttribute('aria-label', `Show ${f.name}`);
    open.append(img);
    pics.append(open);
    thumbOf(f.path).then((url) => {
      if (url) { img.src = url; return; }
      if (url !== '') return;
      open.remove(); // the Mac has no picture of it (a file picked on the Mac stays where it was): a chip, as on the Mac
      chips.append(fileChip(f));
      pics.classList.toggle('solo', pics.children.length === 1);
      if (!pics.children.length) pics.remove();
    });
  }
  if (shown.length) box.append(pics);
  chips.append(...item.files.filter((f) => !imageType(f.name)).map(fileChip));
  box.append(chips); // hidden while empty
  return box;
}

// One picture full screen: the small copy at once, a sharper one once it has loaded. A tap or a swipe down closes it;
// pinch zoom is the browser's own.
let viewing = 0; // which opening of the viewer a late sharper copy belongs to
let viewerUrl = ''; // the sharper copy, freed on close
let viewerBack = null; // the picture he opened: focus goes back to it on close (Safari does not focus a tapped button)
function showPicture(src, name, sharper, from) {
  const v = $('viewer');
  const img = v.querySelector('img');
  const n = ++viewing;
  viewerBack = from;
  Object.assign(img, { src, alt: name });
  v.hidden = false;
  v.querySelector('.viewer-x').focus();
  sharper?.then((url) => {
    if (!url) return;
    if (n !== viewing) { URL.revokeObjectURL(url); return; } // closed by then
    viewerUrl = url;
    const big = new Image();
    big.onload = () => { if (n === viewing) img.src = url; }; // one that does not load (HEIC in Chrome) leaves the small one
    big.src = url;
  });
}
function hidePicture() {
  viewing += 1;
  $('viewer').hidden = true;
  if (viewerUrl) URL.revokeObjectURL(viewerUrl);
  viewerUrl = '';
  viewerBack?.focus();
  viewerBack = null;
}
const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;
// While pinch-zoomed a tap is not a close (the app would come back zoomed in); the cross always closes.
$('viewer').addEventListener('click', (e) => { if (!zoomed() || e.target.closest('.viewer-x')) hidePicture(); });
let viewerY = null;
$('viewer').addEventListener('touchstart', (e) => { viewerY = e.touches.length === 1 ? e.touches[0].clientY : null; }, { passive: true });
$('viewer').addEventListener('touchend', (e) => {
  if (viewerY != null && !zoomed() && e.changedTouches[0].clientY - viewerY > 80) hidePicture(); // panning a zoomed picture is not a swipe away
  viewerY = null;
}, { passive: true });
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (isMapOpen()) closeMap();
  else if (!$('viewer').hidden) hidePicture();
  else if (!$('attachMenu').hidden) setAttachMenu(false);
});

function setAttachMenu(open) {
  if (!open && $('attachMenu').contains(document.activeElement)) $('attach').focus();
  $('attachMenu').hidden = !open;
  $('attachScrim').hidden = !open;
  $('attach').setAttribute('aria-expanded', String(open));
  if (open) $('attachMenu').querySelector('.attach-opt').focus(); // the menu sits before the button: VoiceOver starts in it
}
$('attach').addEventListener('click', () => setAttachMenu($('attachMenu').hidden));
$('attachScrim').addEventListener('click', () => setAttachMenu(false));
// iOS opens a picker only from a tap: the click goes straight into the input, nothing awaited on the way.
const PICKERS = { camera: 'pickCamera', photos: 'pickPhotos', files: 'pickFiles' };
for (const row of document.querySelectorAll('.attach-opt')) {
  row.addEventListener('click', () => { setAttachMenu(false); $(PICKERS[row.dataset.pick]).click(); });
}
for (const id of Object.values(PICKERS)) {
  $(id).addEventListener('change', () => { const files = [...$(id).files]; $(id).value = ''; addFiles(files); });
}
// A picture pasted into the composer joins the tray.
$('input').addEventListener('paste', (e) => {
  const pics = [...(e.clipboardData?.files ?? [])].filter((f) => /^image\//.test(f.type));
  if (!pics.length || !S.canFiles) return;
  if (!e.clipboardData.getData('text/plain')) e.preventDefault(); // a picture alone: no text to paste
  addFiles(pics.map((f) => (f.name ? f : new File([f], `pasted.${f.type.split('/')[1] || 'png'}`, { type: f.type }))));
});

// A small copy stays on the phone for the tray and the chat; the full file is on the Mac.
async function small(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, 480 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * k));
    canvas.height = Math.max(1, Math.round(bmp.height * k));
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close(); // the decoded full size, freed now rather than whenever Safari collects it
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
    if (!blob) throw new Error('no blob');
    return URL.createObjectURL(blob);
  } catch {
    return URL.createObjectURL(file);
  }
}

// Each file shows in the tray at once and starts on its way; a picture's preview follows.
function addFiles(files) {
  const canVideo = S.caps.includes('video-files');
  const limit = canVideo ? FILES_MAX : 10; // an older Mac silently cuts off after ten
  for (const file of files) {
    if (S.attach.length >= limit) { say1(`Up to ${limit} files go with one message.${canVideo ? '' : ' Update HQ on the Mac to attach 50.'}`); break; }
    const video = isVideo(file.name, file.type);
    const max = video && canVideo ? VIDEO_MAX : UPLOAD_MAX;
    if (file.size > max) {
      say1(`"${file.name}" is ${sizeLabel(file.size)}. ${video && !canVideo ? 'Update HQ on the Mac to upload videos over 25 MB.' : `The limit is ${max === VIDEO_MAX ? '1 GB' : '25 MB'}.`}`);
      continue;
    }
    const a = { id: crypto.randomUUID(), name: file.name, type: file.type, size: file.size, video, stream: video && canVideo, url: '', path: '', state: 'waiting', reason: '', p: 0, done: null, file };
    S.attach.push(a);
    upload(a);
    if (video || !/^image\//.test(file.type)) continue;
    previewTurn = previewTurn.then(() => (S.attach.includes(a) ? small(file) : '')).then((url) => {
      if (!url) return;
      if (!S.attach.includes(a)) { URL.revokeObjectURL(url); return; }
      a.url = url;
      paintTray(a);
    });
  }
  renderTray();
  keepVideoDraft();
}

// Read one part at a time. The Mac can also acknowledge the parts it already saved before a disconnect.
async function sendFile(a, onPart) {
  const { file } = a;
  const n = Math.max(1, Math.ceil(file.size / VIDEO_PART_BYTES));
  let res = null;
  let i = 0;
  while (i < n) {
    if (!S.attach.includes(a)) return { ok: false, reason: 'removed' }; // taken out of the tray: the rest stays here
    const part = toB64(new Uint8Array(await file.slice(i * VIDEO_PART_BYTES, (i + 1) * VIDEO_PART_BYTES).arrayBuffer()));
    // The last part waits longer: the Mac saves the file then, and converts a HEIC first.
    res = await rpc('file', [{ id: a.id, i, n, name: a.name, type: a.type, part, ...(a.stream ? { size: file.size } : {}) }], i === n - 1 ? 90000 : 60000);
    if (res?.done || res?.path) return res; // saved, now or on an earlier try whose answer was lost
    if (!res?.ok) break;
    i = a.stream && Number.isInteger(res.next) && res.next > i && res.next < n ? res.next : i + 1;
    onPart(i / n);
  }
  return res ?? { ok: false };
}

const LINK = new Set(['offline', 'timeout', 'gone']); // a call that died with the link, not a file the Mac refused
function upload(a) {
  a.state = 'waiting';
  a.done = uploadTurn.then(async () => {
    if (!S.attach.includes(a)) return; // taken back while it waited its turn
    a.state = 'sending';
    paintTray(a, a.stream ? a.p : 0);
    let res;
    try { res = await sendFile(a, (p) => paintTray(a, p)); } catch (err) { res = { ok: false, reason: LINK.has(err?.message) ? 'link' : 'failed' }; }
    if (res?.ok && res.path) { Object.assign(a, { state: 'ready', reason: '', path: res.path, name: res.name ?? a.name, type: res.type ?? a.type, size: res.size ?? a.size }); }
    else {
      Object.assign(a, { state: 'failed', reason: res?.reason ?? 'failed' });
      if (S.attach.includes(a)) {
        fileNote(a.reason);
        if (a.video && !FILE_NOTES[a.reason]) say1(a.reason === 'link'
          ? `Upload interrupted for "${a.name}". Keep HQ open on your phone. It will retry when the Mac reconnects, or you can tap Retry.`
          : `"${a.name}" did not reach the Mac. Tap Retry to upload it again.`);
      }
    }
  }).catch(() => { a.state = 'failed'; }).finally(() => paintTray(a)); // only its own node: focus on the others stays
  uploadTurn = a.done;
  return a.done;
}
const retry = (a) => { if (a.file && a.state === 'failed') { upload(a); paintTray(a); } };
// Why a file did not go through goes into the chat: once for a batch, not once per file.
const FILE_NOTES = {
  full: 'The attachments folder on the Mac is full (2 GB), so nothing more can be saved there. Ask HQ to clear the old files in ~/HQ/_inbox/attachments, then tap Retry.',
  busy: 'The Mac is still taking in files from another phone or tab: tap Retry in a moment.',
};
const noted = new Map();
function fileNote(reason) {
  if (!FILE_NOTES[reason] || Date.now() - (noted.get(reason) ?? 0) < 30000) return;
  noted.set(reason, Date.now());
  say1(FILE_NOTES[reason]);
}
function removeAttach(a) {
  S.attach = S.attach.filter((x) => x !== a); // an upload on its way stops before its next part
  if (a.stream && a.state !== 'ready') a.done?.then(() => call('file', { id: a.id, cancel: true }).catch(() => {}));
  if (a.url) URL.revokeObjectURL(a.url);
  renderTray();
  keepVideoDraft();
}

const ring = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'ring'); s.setAttribute('viewBox', '0 0 36 36'); const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('cx', '18'); c.setAttribute('cy', '18'); c.setAttribute('r', '16'); s.append(c); return s; };
const cross = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const d = document.createElementNS('http://www.w3.org/2000/svg', 'path'); d.setAttribute('d', 'M6.5 6.5l11 11M17.5 6.5l-11 11'); s.append(d); return s; };

// A picture waits as a tile with its progress ring (a tap shows it), another file as a chip with its name;
// the cross takes it back, Retry on a red one tries it again.
function trayItem(a) {
  const pic = !a.video && /^image\//.test(a.type);
  const node = make('div', `tray-item${pic ? ' tile' : ''}`);
  node.title = `${a.name}${a.size ? ` · ${sizeLabel(a.size)}` : ''}`;
  trayNodes.set(a.id, node);
  if (pic) {
    const view = btn('', 'tray-view', () => { if (a.url) showPicture(a.url, a.name, a.file && Promise.resolve(URL.createObjectURL(a.file)), view); });
    view.setAttribute('aria-label', `Show ${a.name}`);
    node.append(view);
  } else node.append(make('span', 'tray-ext', extOf(a.name).toUpperCase() || 'FILE'), make('span', 'tray-name', a.name));
  if (a.video) node.append(make('span', 'tray-progress'));
  node.append(ring());
  const x = btn('', 'tray-x', () => removeAttach(a));
  x.setAttribute('aria-label', `Remove ${a.name}`);
  x.append(cross());
  node.append(x);
  paintTray(a);
  return node;
}

function renderTray() {
  const tray = $('tray');
  tray.hidden = !S.attach.length;
  trayNodes.clear();
  tray.replaceChildren(...S.attach.map(trayItem));
}

// Progress and the preview on the node already on screen: the tiles do not flicker while the parts go out.
function paintTray(a, progress) {
  if (progress != null) a.p = progress;
  const node = trayNodes.get(a.id);
  if (!node) return;
  node.dataset.state = a.state;
  node.style.setProperty('--p', a.p.toFixed(3));
  const percent = node.querySelector('.tray-progress');
  if (percent) percent.textContent = a.state === 'sending' ? `${Math.floor(a.p * 100)}%` : '';
  const view = node.querySelector('.tray-view');
  if (view && a.url && !view.firstChild) { const img = make('img'); img.src = a.url; img.alt = ''; view.append(img); }
  const again = node.querySelector('.tray-retry');
  if (a.state !== 'failed') again?.remove();
  else if (!again) {
    const b = btn('Retry', 'tray-retry', () => retry(a));
    b.setAttribute('aria-label', `Retry ${a.name}`);
    node.querySelector('.tray-x').before(b);
  }
}

/* ---------- conversation mode: you talk, it answers aloud ---------- */

const HEARING = { listen: 'Hands-free · listening', hear: 'Hands-free · listening', send: 'Hands-free · transcribing, keep talking', wait: 'Hands-free · thinking, keep talking', speak: 'Speaking · tap the microphone to interrupt' };
const clock = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function setTalk(state) {
  talk.state = state;
  renderMic();
  roseMode();
}

// One line above the composer says what the microphone is doing; the button says how to end it.
function renderMic() {
  const on = talk.on || dict.on || dict.finishing;
  $('mic').setAttribute('aria-pressed', String(on));
  $('mic').setAttribute('aria-label', talk.on ? 'End the voice conversation' : dict.on ? 'Stop and send' : dict.finishing ? 'Transcribing' : handsFree() ? 'Talk to HQ hands-free' : 'Record a voice message');
  $('handsFree').setAttribute('aria-pressed', String(handsFree()));
  let line = '';
  if (talk.on) line = `${HEARING[talk.state] ?? ''}${talk.held ? ' · will send when HQ finishes' : ''}`;
  else if (dict.on) {
    const ms = Date.now() - dict.startedAt;
    line = `Recording ${clock(ms)}${ms >= STILL_LISTENING_MS ? ' · still listening' : ''} · tap the microphone to send`;
  } else if (dict.finishing) line = dict.pending > 1 ? `Transcribing · ${dict.pending} pieces left` : 'Transcribing…';
  $('hearing').hidden = !line;
  $('hearing').textContent = line;
}

// iOS speaks only after a tap: one silent word inside the tap opens the voice for the whole visit.
function unlockSpeech() {
  try { // the Mac's voice plays through Web Audio, which iOS also opens only inside a tap
    talk.ctx ??= new AudioContext();
    talk.ctx.resume();
    const b = talk.ctx.createBufferSource();
    b.buffer = talk.ctx.createBuffer(1, 1, 22050);
    b.connect(talk.ctx.destination);
    b.start();
  } catch { /* no Web Audio */ }
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance('.');
    u.volume = 0;
    speechSynthesis.speak(u);
  } catch { /* no voice on this phone */ }
}
function pickVoice() {
  const it = (globalThis.speechSynthesis?.getVoices() ?? []).filter((v) => /^en/i.test(v.lang));
  return it.find((v) => /premium|enhanced|siri|neural/i.test(`${v.name} ${v.voiceURI}`)) ?? it.find((v) => /samantha|ava|allison|karen|daniel/i.test(v.name)) ?? it[0] ?? null;
}

// The screen stays on while the microphone is open: a locked phone ends the page's microphone (iOS 16.4+).
let wake = null;
async function keepAwake(on) {
  try {
    if (on && !wake) { wake = await navigator.wakeLock?.request('screen') ?? null; wake?.addEventListener('release', () => { wake = null; }); }
    else if (!on && wake) { const w = wake; wake = null; await w.release(); }
  } catch { wake = null; } // not offered here (older iOS, low power): the phone's own auto-lock applies
}
const micOpen = () => talk.on || dict.on;

async function talkOn() {
  if (talk.starting) return; // a double tap must not open a second microphone
  talk.starting = true;
  unlockSpeech();
  try {
    await mic.start();
  } catch {
    mic.cancel();
    say1('Cannot use the microphone: allow it for HQ in the phone settings.');
    return;
  } finally {
    talk.starting = false;
  }
  Object.assign(talk, { on: true, noise: 0, calmAt: Date.now() + 700, reply: false, phrase: false, held: false }); // first it measures the room
  setTalk(running() ? 'wait' : 'listen');
  clearInterval(talk.timer);
  talk.timer = setInterval(tick, 80);
  keepAwake(true);
}

function talkOff() {
  clearInterval(talk.timer);
  const inPhrase = talk.phrase && talk.loudAt - talk.speechAt >= TALK.minMs;
  Object.assign(talk, { on: false, phrase: false, held: false });
  stopSpeaking();
  // A phrase he was still saying is finished, not dropped.
  if (inPhrase) {
    const clip = mic.stop(); // closes the microphone now: a new take must not be stopped by this one
    talk.inflight += 1;
    talk.chain = talk.chain.then(async () => {
      const { wav, peak } = await clip;
      if (!wav || peak < 0.01) return;
      const res = await hearPiece(wav);
      if (res.ok) sendOrHold(res.text); else if (res.note) say1(res.note);
    }).catch(() => {}).finally(() => { talk.inflight -= 1; });
  } else mic.cancel();
  $('mic').style.removeProperty('--lvl');
  setTalk('off');
  if (!micOpen()) keepAwake(false);
}

function stopSpeaking() {
  talk.gen += 1;
  try { talk.source?.stop(); } catch { /* already over */ }
  talk.source = null;
  talk.play = Promise.resolve();
  talk.webPending = 0;
  try { speechSynthesis.cancel(); } catch { /* no voice */ }
  Object.assign(talk, { speaking: false, queue: 0, buf: '', reply: false, quietSince: 0 });
  talk.said.clear();
}

function speechOver() {
  talk.gen += 1; // late end events of the sentences already spoken change nothing
  Object.assign(talk, { speaking: false, queue: 0, quietSince: 0 });
  talk.said.clear();
  if (talk.on) setTalk(running() || talk.reply ? 'wait' : 'listen');
}


function tick() {
  const now = Date.now();
  $('mic').style.setProperty('--lvl', mic.level.toFixed(2));
  if (talk.speaking) { mic.chunks.length = 0; talk.phrase = false; return; } // the reply voice is not his words
  if (now < talk.calmAt) { talk.noise = Math.max(talk.noise, mic.level); mic.chunks.length = 0; return; } // the room's own noise, a bar too
  if (talk.phrase) talk.noise += (mic.level - talk.noise) * 0.004; // a steady noise slowly stops counting as voice
  const loud = mic.level > Math.max(TALK.floor, talk.noise * 1.8);
  if (loud) {
    if (!talk.phrase) { talk.phrase = true; talk.speechAt = now; }
    talk.loudAt = now;
  } else if (!talk.phrase) {
    talk.noise += (mic.level - talk.noise) * 0.05;
    if (mic.chunks.length > TALK.keepChunks) mic.chunks.splice(0, mic.chunks.length - TALK.keepChunks); // keeps the first syllable
  }
  // Transcribing and thinking go on in the background: he can keep talking, nothing he says is dropped.
  const state = talk.phrase ? 'hear' : talk.inflight ? 'send' : running() || talk.reply ? 'wait' : 'listen';
  if (state !== talk.state) setTalk(state);
  if (talk.phrase && (now - talk.loudAt > TALK.quietMs || now - talk.speechAt > TALK.maxMs)) finishPhrase();
}

async function finishPhrase() {
  const spoke = talk.loudAt - talk.speechAt;
  talk.phrase = false;
  const { wav, peak } = await mic.cut(); // the microphone stays open: what he says next is the next phrase
  if (!talk.on || !wav || spoke < TALK.minMs || peak < 0.01) return;
  talk.inflight += 1;
  talk.chain = talk.chain.then(async () => {
    const res = await hearPiece(wav);
    if (res.ok) sendOrHold(res.text);
    else if (res.note) say1(res.note);
  }).catch(() => say1('Could not hear that: the Mac is not responding.')).finally(() => { talk.inflight -= 1; });
}

// Words that arrive while HQ is still working wait in the field and go out when it finishes.
function sendOrHold(text) {
  if (!running() && !S.sending && !talk.held) { submit(text); return; }
  const area = $('input');
  area.value = area.value ? `${area.value} ${text}` : text;
  talk.held = talk.on; // hands-free sends it when HQ finishes; otherwise it waits for his Send
  renderMic();
}

function sendHeld() {
  if (!talk.held) return;
  talk.held = false;
  const area = $('input');
  const text = area.value.trim();
  area.value = '';
  if (text) submit(text);
  renderMic();
}

/* ---------- a dictated take: recorded until he taps again ---------- */


async function dictateOn() {
  if (dict.starting || dict.on || dict.finishing) return;
  dict.starting = true;
  try {
    await mic.start();
  } catch {
    mic.cancel();
    say1('Cannot use the microphone: allow it for HQ in the phone settings.');
    return;
  } finally {
    dict.starting = false;
  }
  Object.assign(dict, { on: true, from: S.active, startedAt: Date.now(), pieceAt: Date.now(), quietSince: 0, texts: [], failed: 0, pending: 0, queue: Promise.resolve() });
  clearInterval(dict.timer);
  dict.timer = setInterval(dictTick, 200);
  keepAwake(true);
  renderMic();
  roseMode();
}

function dictTick() {
  const now = Date.now();
  $('mic').style.setProperty('--lvl', mic.level.toFixed(2));
  dict.quietSince = mic.level < TALK.floor ? dict.quietSince || now : 0;
  const long = now - dict.pieceAt;
  if ((long >= PIECE.minMs && dict.quietSince && now - dict.quietSince >= PIECE.quietMs) || long >= PIECE.maxMs) cutPiece(false);
  renderMic();
}

// One piece of the take goes to the Mac while he keeps talking; pieces are read one after another, in order.
// The piece joins dict.queue before any wait: a stop tapped while it is still being rendered waits for it too.
function cutPiece(last) {
  dict.pieceAt = Date.now();
  const slot = dict.texts.push('') - 1;
  const clip = last ? mic.stop() : mic.cut(); // takes the samples now, in order
  dict.pending += 1;
  dict.queue = dict.queue.then(async () => {
    const { wav, peak } = await clip;
    if (!wav || peak < 0.01) return; // silence: whisper would only invent words
    const res = await hearPiece(wav);
    if (res.ok) dict.texts[slot] = res.text;
    else if (res.reason !== 'empty') { dict.failed += 1; if (res.note) say1(res.note); }
  }).catch(() => { dict.failed += 1; }).finally(() => { dict.pending -= 1; renderMic(); });
}

// keep: the take ended without his tap (screen locked, microphone lost): the words go in the field, not out.
async function dictateOff({ keep = false } = {}) {
  if (!dict.on) return;
  clearInterval(dict.timer);
  dict.on = false;
  dict.finishing = true;
  if (!micOpen()) keepAwake(false);
  $('mic').style.removeProperty('--lvl');
  renderMic();
  roseMode();
  await cutPiece(true);
  await dict.queue;
  dict.finishing = false;
  renderMic();
  const text = dict.texts.filter(Boolean).join(' ').trim();
  if (!text) { say1(dict.failed ? 'Could not transcribe that: nothing was sent.' : 'I heard nothing: nothing was sent.'); return; }
  if (keep || dict.failed || running() || S.sending || S.active !== dict.from) {
    const area = $('input');
    area.value = area.value ? `${area.value} ${text}` : text;
    area.dispatchEvent(new Event('input'));
    say1(dict.failed ? 'Part of it could not be transcribed: what I heard is in the field.' : keep ? 'The microphone stopped: what you said is in the field.' : S.active !== dict.from ? 'You moved to another chat: your words are in the field.' : 'HQ is still working: your words are in the field.');
    return;
  }
  submit(text);
}

// The wav goes to the Mac in parts; whisper there turns it into text. Nothing leaves your devices but sealed frames.
async function hear(wav) {
  const b64 = toB64(wav);
  const id = crypto.randomUUID();
  const n = Math.ceil(b64.length / PART);
  let res = null;
  for (let i = 0; i < n; i += 1) {
    res = await rpc('hear', [{ id, i, n, part: b64.slice(i * PART, (i + 1) * PART) }], i === n - 1 ? 200000 : 60000);
    if (!res?.ok && !res?.more) break;
  }
  return res ?? { ok: false, reason: 'failed' };
}

// One piece, waiting its turn when the Mac is reading another; every failure says so.
const HEAR_NOTES = { failed: 'The Mac could not transcribe part of that.', audio: 'The Mac did not accept that recording.', busy: 'The Mac stayed busy with another voice message.' };
// One upload at a time from this page, whichever mode sent it: the Mac puts one set of parts together at a time.
let hearTurn = Promise.resolve();
function hearPiece(wav) {
  const mine = hearTurn.then(() => hearOnce(wav));
  hearTurn = mine.catch(() => {});
  return mine;
}

async function hearOnce(wav) {
  for (let tries = 0; ; tries += 1) {
    let res;
    try { res = await hear(wav); } catch (err) { // the link went while it was transcribed: the page dials again within seconds
      if ((err?.message === 'offline' || err?.message === 'gone') && tries < LINK_TRIES) { await new Promise((r) => setTimeout(r, BUSY_RETRY_MS)); continue; } // a slow Mac still fails at once
      return { ok: false, reason: 'failed', note: 'Could not hear that: the Mac is not responding.' };
    }
    if (res?.ok && res.text) return { ok: true, text: res.text };
    if (res?.reason === 'busy' && tries < BUSY_TRIES) { await new Promise((r) => setTimeout(r, BUSY_RETRY_MS)); continue; }
    const reason = res?.reason ?? 'failed';
    return { ok: false, reason, note: reason === 'missing' ? res.note : HEAR_NOTES[reason] };
  }
}

// Replies are spoken a sentence at a time, while they still arrive: speech starts at once.
function nextSentence(buf) {
  const re = /[.!?…](?=\s)|\n/g;
  let m;
  while ((m = re.exec(buf))) {
    const s = buf.slice(0, m.index + 1);
    if (/\p{L}/u.test(s) && !/(^|\s)\d+\.$/.test(s.trim())) return s; // "1." of a list is not a sentence
  }
  return null;
}
const speakable = (s) => s.replace(/`([^`]*)`/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, 'link').replace(/[*_#>|~]/g, ' ').replace(/\s+/g, ' ').trim();

function sayFeed(text) {
  if (!talk.on || !talk.reply) return;
  talk.buf += text;
  for (;;) {
    const fence = talk.buf.indexOf('```');
    if (fence === 0) { // code is for reading, not for listening: skip it once it is closed
      const end = talk.buf.indexOf('```', 3);
      if (end < 0) return;
      talk.buf = talk.buf.slice(end + 3);
      continue;
    }
    const head = fence > 0 ? talk.buf.slice(0, fence) : talk.buf;
    const s = nextSentence(head) ?? (fence > 0 ? head : null);
    if (!s) return;
    talk.buf = talk.buf.slice(s.length);
    say(s);
  }
}

function sayEnd() {
  if (!talk.on) return;
  if (talk.reply) say(talk.buf.replace(/```[\s\S]*?(```|$)/g, ' '));
  talk.buf = '';
  talk.reply = false;
  if (!talk.queue) setTalk('listen');
}

// Each sentence is asked of the Mac (Kokoro) at once and played in order; the phone's own voice only fills in
// when the Mac does not answer.
const SAY_PIECE = 260; // the Mac renders at most 280 characters (SAY_MAX in src/main/phone.js)
const SAY_WAIT_MS = 120000; // pieces queue on one Kokoro worker: wait for it rather than switch voices

// Text longer than SAY_PIECE in pieces, cut after the last comma, semicolon or colon, else a space.
function pieces(text) {
  const out = [];
  let rest = text;
  while (rest.length > SAY_PIECE) {
    const head = rest.slice(0, SAY_PIECE);
    const mark = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(': '));
    const space = head.lastIndexOf(' ');
    const at = mark > SAY_PIECE / 3 ? mark + 1 : space > 0 ? space : SAY_PIECE;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

function say(sentence) {
  const text = speakable(sentence);
  if (!/\p{L}/u.test(text) || /^\s*\|/.test(sentence)) return; // tables stay on screen
  for (const piece of pieces(text)) sayPiece(piece);
}

function sayPiece(text) {
  const gen = talk.gen;
  const audio = rpc('say', [text], SAY_WAIT_MS).catch(() => null);
  talk.queue += 1;
  talk.webPending = (talk.webPending ?? 0) + 1;
  talk.speaking = true;
  talk.quietSince = 0;
  setTalk('speak');
  talk.play = (talk.play ?? Promise.resolve()).then(async () => {
    const res = await audio;
    if (gen !== talk.gen) return;
    if (res?.wav && talk.ctx) await playWav(res.wav, gen);
    else await sayNative(text, gen);
    if (gen !== talk.gen) return;
    talk.webPending -= 1;
    talk.queue -= 1;
    if (talk.queue <= 0) speechOver();
  });
}

async function playWav(b64, gen) {
  try {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const buf = await talk.ctx.decodeAudioData(bytes.buffer);
    if (gen !== talk.gen) return;
    await new Promise((resolve) => {
      const src = talk.ctx.createBufferSource();
      src.buffer = buf;
      if (!talk.analyser) {
        talk.analyser = talk.ctx.createAnalyser();
        talk.analyser.fftSize = speechSamples.length;
        talk.analyser.connect(talk.ctx.destination);
      }
      src.connect(talk.analyser);
      src.onended = () => {
        src.disconnect();
        if (talk.source === src) talk.source = null;
        resolve();
      };
      talk.source = src;
      src.start();
    });
  } catch { /* undecodable: skip the sentence rather than stall the reply */ }
}

function sayNative(text, gen) {
  return new Promise((resolve) => {
    if (gen !== talk.gen) { resolve(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.voice = pickVoice();
    u.rate = 1.05;
    // Safari sometimes never sends the end of a sentence: a voice silent for 900 ms has finished it.
    let quiet = 0;
    const done = () => { clearInterval(watch); resolve(); };
    const watch = setInterval(() => {
      quiet = speechSynthesis.speaking || speechSynthesis.pending ? 0 : quiet || Date.now();
      if (quiet && Date.now() - quiet > 900) done();
    }, 250);
    u.onend = done;
    u.onerror = done;
    talk.said.add(u); // Safari drops the end event of an utterance nobody holds
    speechSynthesis.speak(u);
  });
}

/* ---------- start ---------- */

$('composer').addEventListener('submit', (e) => { e.preventDefault(); submit(); });
$('input').addEventListener('input', (e) => { e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight}px`; });
$('menu').addEventListener('click', () => setDrawer(!S.drawer));
$('scrim').addEventListener('click', () => setDrawer(false));
$('newChat').addEventListener('click', () => { S.replyTo = null; openChat(null); });
$('sheetClose').addEventListener('click', closeSheet);
$('sheetScrim').addEventListener('click', closeSheet);
$('sheetDone').addEventListener('click', markDone);
$('sheetReply').addEventListener('click', replyItem);
$('replyCancel').addEventListener('click', () => { S.replyTo = null; renderReply(); });
$('toast').querySelector('.toast-undo').addEventListener('click', () => { const undo = toastUndo; hideToast(); undo?.(); });
$('hero').addEventListener('scroll', queueRoseLayout, { passive: true });
// The microphone records until it is tapped again. Hands-free (turned on by him) takes turns on pauses instead.
$('mic').addEventListener('click', () => {
  if (dict.finishing) return;
  if (dict.on) { dictateOff(); return; }
  if (talk.on) {
    if (talk.speaking) { stopSpeaking(); setTalk(running() ? 'wait' : 'listen'); return; }
    talkOff();
    return;
  }
  if (handsFree()) talkOn(); else dictateOn();
});
$('handsFree').addEventListener('click', () => {
  const on = !handsFree();
  try { localStorage.setItem(HANDS_FREE, on ? '1' : '0'); } catch { /* private mode: this visit only */ }
  if (!on && talk.on) talkOff();
  renderMic();
});
mic.onInterrupt = (why) => {
  if (why === 'ended') { if (dict.on) dictateOff({ keep: true }); else if (talk.on) talkOff(); say1('The microphone went away (a call, Siri or another app): what you said so far is kept.'); return; }
  mic.ctx?.resume().catch(() => {}); // iOS gives the audio back after a call: pick it up again
  say1('The microphone was interrupted: it picks up again on its own; tap it to stop.');
};
$('doctorOpen').addEventListener('click', () => { setDrawer(false); S.doctor = true; renderDoctor(); });
$('unpair').addEventListener('click', async () => {
  if (!confirm('Unpair this phone from HQ? To get back in, scan the QR code on the Mac again.')) return;
  dropPair();
  history.replaceState(null, '', location.pathname);
  Object.assign(S, { secret: null, pin: null });
  setDrawer(false);
  talkOff();
  S.ws?.close();
  lock();
});
document.addEventListener('click', (e) => {
  const link = e.target.closest?.('a[data-external]');
  if (link) { e.preventDefault(); window.open(link.href, '_blank', 'noopener'); }
});

// A swipe from the left edge opens the drawer, a swipe left closes it.
let touch = null;
document.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1) { touch = null; return; }
  const t = e.touches[0];
  const sc = e.target.closest?.('.md-table, .tray, .biz-pick, .band pre'); // scrolled back to its start, not a swipe
  touch = { x: t.clientX, y: t.clientY, edge: t.clientX < 28 && !(sc && sc.scrollLeft > 0), live: livePanel.scrollTop <= 0 || Boolean(e.target.closest?.('.map-head')) };
}, { passive: true });
document.addEventListener('touchcancel', () => { touch = null; }, { passive: true });
document.addEventListener('touchend', (e) => {
  const t = e.changedTouches[0];
  if (!touch || S.screen !== 'app' || !$('viewer').hidden) return;
  const { x, y, edge, live } = touch;
  touch = null;
  const dx = t.clientX - x, dy = t.clientY - y;
  if (isMapOpen()) {
    if (live && dy > 72 && Math.abs(dx) < 48 && !zoomed()) closeMap();
    return;
  }
  if (Math.abs(dy) < 60 && edge && dx > 60 && !S.drawer) setDrawer(true);
  else if (Math.abs(dy) < 60 && dx < -60 && S.drawer) setDrawer(false);
}, { passive: true });

addEventListener('resize', queueRoseLayout);
if (/iPhone/.test(navigator.userAgent) &&
    (navigator.standalone || matchMedia('(display-mode: standalone)').matches)) {
  document.documentElement.classList.add('iphone-standalone');
}
// iOS ignores interactive-widget: the app fits what the keyboard leaves, and the page never pans.
// A Home Screen app can get the viewport resize before the keyboard is up, or none at all (WebKit 254861, 265578),
// which left the composer under the keyboard until the first keystroke: each focus or viewport event re-measures
// every frame while the keyboard moves.
const vv = window.visualViewport;
if (vv) {
  let full = { w: 0, h: 0 }; // the height with no keyboard at this width: innerHeight can shrink with the keyboard too
  let shown = null;
  const fit = () => {
    if (vv.scale > 1.01) return; // pinch zoom (a picture): the app keeps its size
    const root = document.documentElement;
    const editing = document.activeElement?.matches('textarea, input:not([type="file"])');
    if (full.w !== innerWidth) full = { w: innerWidth, h: 0 };
    full.h = editing ? Math.max(full.h, innerHeight) : Math.max(innerHeight, vv.height);
    const keyboard = Boolean(editing && vv.height > 0 && full.h - vv.height > 100);
    // WebKit can keep reporting a short visual viewport even after the keyboard closes.
    const height = keyboard ? `${Math.floor(vv.height)}px` : '';
    if (height !== shown) {
      shown = height;
      root.classList.toggle('kb', keyboard);
      if (height) root.style.setProperty('--keyboard-height', height);
      else root.style.removeProperty('--keyboard-height');
      queueRoseLayout();
    }
    if (scrollY) scrollTo(0, 0);
  };
  let frame = 0;
  let until = 0;
  const step = () => { fit(); frame = performance.now() < until ? requestAnimationFrame(step) : 0; };
  const settle = () => {
    until = performance.now() + 1500; // the keyboard takes up to a second to land the first time after a launch
    fit();
    frame ||= requestAnimationFrame(step);
  };
  addEventListener('resize', settle);
  addEventListener('pageshow', settle);
  document.addEventListener('focusin', settle);
  document.addEventListener('focusout', settle);
  vv.addEventListener('resize', settle);
  vv.addEventListener('scroll', settle);
  fit();
}
// The phone drops the socket and the microphone in the background: coming back must not show old text.
document.addEventListener('visibilitychange', () => {
  syncLivePolling();
  livePanel.classList.toggle('resting', document.hidden);
  rose?.setVisible(!document.hidden);
  clawd.pause(document.hidden);
  if (document.hidden) { flushDone(); if (dict.on) dictateOff({ keep: true }); if (talk.on) talkOff(); return; }
  resume();
});
// The centerpiece rests after a minute without input. A touch wakes it.
let roseRest = 0;
const restRose = () => {
  livePanel.classList.add('resting');
  if (dict.on || talk.on || talk.speaking || running()) roseRest = setTimeout(restRose, ROSE_REST_MS);
  else rose?.setVisible(false);
};
const roseAwake = () => {
  clearTimeout(roseRest);
  if (!document.hidden) {
    rose?.setVisible(true);
    livePanel.classList.remove('resting');
  }
  roseRest = setTimeout(restRose, ROSE_REST_MS);
};
for (const ev of ['pointerdown', 'keydown', 'scroll']) addEventListener(ev, roseAwake, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) roseAwake(); });
roseAwake();
addEventListener('pageshow', (e) => { if (e.persisted) resume(); });
addEventListener('focus', resume);
addEventListener('online', resume);
addEventListener('offline', () => { if (S.ws) drop(3000); }); // said at once; 'online' dials again
setInterval(() => probe(), BEAT_MS);
const validCode = (code) => /^[\w-]{43}$/.test(code ?? '');

function lock(note = '') {
  closeMap();
  Object.assign(S, { key: null, keyReady: null, tokenReady: null, bits: null, pinPending: false });
  $('pairCode').hidden = Boolean(S.secret);
  $('pairNote').textContent = note;
  $('pairPin').value = '';
  show('pair');
  setOffline();
}

function enter() {
  if (!S.businesses.length) { // the last status from this phone, until the Mac answers
    const last = loadLast();
    if (last?.businesses?.length) Object.assign(S, { businesses: last.businesses, attention: { ...last.attention, conversations: [] }, usage: last.usage ?? {}, caps: last.caps ?? [], lastAt: last.at, stale: true });
  }
  S.linkWait = true;
  setTimeout(() => { S.linkWait = false; setOffline(); }, 3000);
  show('app');
  renderMic();
  renderHero();
  renderDrawer();
  renderLiveButton();
  renderTalk();
  renderTray();
  setOffline();
  if (!S.sending) restoreUnsent();
  if (linkUp()) { if (S.mac) refresh().catch(() => {}); } else connect();
}

// The key: from the bits this phone kept, or derived once (PBKDF2, about a second) while the socket connects.
// The token goes first: the browser's crypto runs one job at a time, and the socket only needs the token.
function pairWith(code, pin) {
  const saved = loadPair();
  const kept = saved?.secret === code && saved?.pin === pin && typeof saved.bits === 'string' ? saved.bits : null;
  Object.assign(S, { secret: code, pin, key: null, bits: kept, pinPending: true }); // confirmed (and saved) on the Mac's first answer
  S.tokenReady = tokenOf(code);
  const bits = kept ? Promise.resolve(kept) : keyBits(code, pin).then((b) => { S.bits = b; return b; });
  S.keyReady = bits.then(keyFromBits).then((k) => { if (S.secret === code && S.pin === pin) S.key = k; return k; });
  enter();
}

$('pair').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = S.secret ?? $('pairCode').value.trim().replace(/^.*#k=/, '').replace(/&.*$/, '');
  const pin = $('pairPin').value.trim().toLowerCase();
  if (!validCode(code) || !/^[a-z2-9]{8}$/.test(pin)) { $('pairNote').textContent = 'Check the code and PIN.'; return; }
  await pairWith(code, pin);
});

// The QR link carries code and PIN: scanning it pairs with no typing. A saved pairing opens straight in.
const link = new URLSearchParams(location.hash.slice(1));
const fromLink = { secret: link.get('k'), pin: (link.get('p') ?? '').toLowerCase() };
const saved = loadPair();
const linkOk = validCode(fromLink.secret) && /^[a-z2-9]{8}$/.test(fromLink.pin);
if (linkOk) await pairWith(fromLink.secret, fromLink.pin);
else if (validCode(saved?.secret) && saved?.pin) await pairWith(saved.secret, saved.pin); // a stale pairing is refused by the Mac and lands on the QR screen
else {
  S.secret = validCode(fromLink.secret) ? fromLink.secret : null; // an old link without the PIN: type it once
  lock();
}
requestAnimationFrame(() => setTimeout(startRose, 0));
