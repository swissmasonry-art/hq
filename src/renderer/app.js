import { FILES_MAX, VIDEO_MAX, extOf, imageType, isVideo, sizeLabel, titleFor } from './attachments.js';
import { newQuestionStep, questionFlow } from './question-flow.js';
import { renderMarkdown } from './md.js';
import { autoChanged, closeAuto, initAuto, isAutoOpen, openAuto, openDoctor } from './auto.js';
import { closeDrawer, openDrawer } from './drawer.js';
import { closeMap, initMap, isMapOpen, mapAwake, mapChanged, openMap } from './map.js';
import { claudePlanLine, glmLine, glmMeter, weeklyReset, engineLines, engineMini, engineOut, renderUsageRows, usageLink } from './usage-lines.js';
import { PttMic } from './ptt-mic.js';
import { closeTerminal, showTerminal } from './terminal-view.js';
import { createCenterpiece } from './centerpiece.js';
import { hasPix, pix } from './pix.js';
import { mascotStage } from './clawd.js';
import { createStudio } from './studio.js';
import { CAST, castSprite, pickAct, roomSprite } from './sprites.js';
import { greetingFor, Voice } from './voice.js';
import { initPalette } from './palette.js';

const $ = (id) => document.getElementById(id);
const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

// Quick starts under the composer. A room without its own list gets the default one.
const TILES = {
  home: [
    { label: 'Daily brief', text: "Read my HQ rooms' now.md files and summarize the open items." },
    { label: "What's open here", text: "Summarize the open work in this folder." },
    { label: 'Find a file', text: 'Find the file about ' },
    { label: 'Plan a task', text: 'Help me plan the next steps for ' },
  ],
};
const tilesFor = () => TILES.home;
const initials = (name) => String(name ?? '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

// Engines: the same five doors as the terminal (claude, claude-free, cx, claude-glm, agy).
const ENGINES = [
  ['claude', 'Claude', 'Claude Code on your plan, same as the terminal'],
  ['free', 'Free', 'Claude Code on the $0 free net (OmniRoute), same as claude-free'],
  ['glm', 'GLM', 'Claude Code on GLM (Z.ai plan), same as claude-glm. A chat can move to it and back: same conversation'],
  ['codex', 'Codex', 'Codex on the ChatGPT plan with your ~/.codex setup, same as cx'],
  ['gemini', 'Gemini', 'Gemini on your Google AI Pro plan (Antigravity CLI), same as gem-do. A chat can move to it and back: it gets a digest'],
  ['perplexity', 'Perplexity', 'Use /public for any public task on Computer (code, files, analysis, research) or /models to see the models your plan includes. Other requests use HQ’s local tools.'],
  ['local', 'Local', 'Local fleet: MSI interactive lead, Dell recovery & review, Mac low-load last reserve (capabilities shown honestly).'],
];
const ENGINE_MARK = { claude: 'C', free: 'F', codex: 'X', glm: 'G', gemini: '✦', local: 'L', shell: '$' };
const ENGINE_NAME = { ...Object.fromEntries(ENGINES.map(([id, label]) => [id, label])), shell: 'Shell', perplexity: 'Perplexity', 'codex-student': 'Codex Student' };
// Terminal tabs run the real CLIs in a login shell: same doors as the engines, plus a plain shell.
const TERMS = [['claude', 'Claude', 'claude'], ['free', 'Free', 'claude-free'], ['glm', 'GLM', 'claude-glm'], ['codex', 'Codex', 'cx'], ['gemini', 'Gemini', 'agy'], ['local', 'Local', 'local-do'], ['shell', 'Shell', 'zsh']];
const PERM_LABELS = {
  full: ['Full access', 'Like your terminal: no prompts. Your deny rules and hooks still apply. Click for Cards.'],
  default: ['Cards: asks first', 'HQ asks before every action. Click for Auto.'],
  auto: ['Auto: edits in the folder', 'HQ reads and edits documents in the room on its own; everything else stops on a card. Click for Full access.'],
};
const PERM_NEXT = { full: 'default', default: 'auto', auto: 'full' };
const MAX_TABS = 12;

const COUNT_WORDS = ['Nothing', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const EFFORTS = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra']]; // never max (2026-11-18)
const EFFORT_TIP = 'How hard HQ thinks. Higher: it reasons longer and uses more of your plan.';
const MODELS = [['fable', 'Fable'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']];
const CTX_WARN = 70;
const SEND_IMAGES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const MAX_IMAGE = 20 * 1024 * 1024; // a pasted picture; a picked one goes by its path
const NARROW = 1120;       // under this the right column folds away
const WORK_IN_COLUMN = 1360; // under this "In progress" moves into the right column
const SILENT_MS = 800;   // this long without a delta or a chip, an engine is thinking, not writing
const FLASH_MS = 1600;   // how long a character shows that its chat finished or failed

const S = {
  biz: 'home',
  businesses: [],
  engine: 'claude',      // engine for the next new chat
  chatEngine: new Map(), // convId -> engine of that chat
  picked: new Map(),     // convId -> engine he picked for that chat's next message (the Mac's state must not undo it)
  workers: new Map(),    // convId -> Map(toolId -> engine), for the active team in each conversation
  glmModel: 'glm-5.4',   // from the Mac's state/models.json
  glm: null,             // GLM's own credit windows, or null = unknown
  tabs: [],              // open chats in the strip: [{ id, biz, title }]
  voiceOn: true,
  effort: 'high',
  model: 'opus',
  perm: 'full',
  commands: [],
  attach: [],            // files waiting to leave with the next message: { name, path } or a pasted picture { name, type, data }
  speaking: false,
  found: null,           // search results, in place of the list
  showArchived: false,
  handoff: null,         // chat whose summary opens a new chat
  parent: null,          // the next new chat reports back to this one
  slash: { list: [], at: 0, area: null },
  usage: {},
  usageFresh: false,
  attention: { conversations: [], items: [] },
  cards: [],
  anyRunning: false,
  screen: 'opening',
  activeId: null,
  title: null,
  transcripts: new Map(),
  live: new Map(),       // convId -> 'running' | 'waiting' | 'stopped'
  liveInfo: new Map(),   // convId -> { id, biz, title, state, at }
  runStart: new Map(),   // convId -> when this run began
  ended: new Map(),      // convId -> { status, at }
  lastEventAt: 0,        // last sign of life from any engine
  beat: new Map(),       // convId -> last sign of life from its engine (a delta or a chip)
  sleep: new Set(),      // convIds that stopped on their engine's limit and wait for him
  lists: {},
  lastByBiz: {},
  listLimit: 40,
  cardStep: new Map(),   // cardId -> { index, answers, picked, draft }
  bandCard: null,        // the card on show when a chat has several
  listMore: {},
  measureBand: null,
  micInfo: { ready: false, note: '', access: 'not-determined' },
  micForm: null,         // the composer recording or transcribing
  micFrom: null,         // where the user was when recording started: the text only goes back there
};

const voice = new Voice();
const mic = new PttMic(); // the terminal's push-to-talk engine, run by the main process
mic.onPartial = (text) => { const f = S.micForm; if (f) f.querySelector('.rec-hint').textContent = text.length > 90 ? `…${text.slice(-90)}` : text; };
// The tool ended a take by itself (it failed or quit): the words go in the field, never out unseen.
mic.onEnd = () => { if (S.micForm) stopRecording({ auto: true }); };

// Read-only numbers for the end-to-end test.
window.__rose = { voice: voice.debug, renders: {}, inits: {}, runEnds: [], modes: [] };

/* ---------- engine centerpiece ---------- */

const speechPulse = () => 0.22 + 0.12 * Math.sin(Date.now() / 140);
const rose = createCenterpiece($('clawdCenter'), () =>
  mic.recording ? mic.level : voice.debug.playing ? voice.amp : S.speaking ? speechPulse() : 0);
let windowAwake = true;
function syncCenterpiece() {
  const visible = windowAwake && S.screen !== 'term' && !document.hidden;
  rose.setVisible(visible);
  clawd.pause(!visible || S.screen !== 'chat');
}
window.__rose.rose = () => rose.debug();
window.__rose.open = (id, title) => openConversation(id, title); // tests open a chat without a list row
window.__rose.mic = () => ({ recording: mic.recording, peak: mic.peak, level: mic.level, chunks: mic.chunks.length });

function renderRoseState() {
  const id = S.screen === 'chat' ? S.activeId : null;
  const waiting = id && (S.live.get(id) === 'waiting' || activeCards().length);
  const mode = mic.recording ? 'listen' : voice.debug.playing || S.speaking ? 'speak'
    : waiting ? 'wait' : id && S.live.get(id) === 'running' ? 'think' : 'rest';
  rose.setMode(mode);
  rose.setTired(Boolean(id && S.sleep.has(id)));
  const log = window.__rose.modes;
  if (log.at(-1)?.mode !== mode) log.push({ mode, at: Date.now() });
  document.documentElement.dataset.rose = mode;
}

// Every position comes from the window size: at 1440x900 these are the mockup's numbers.
function layout() {
  const W = innerWidth;
  const H = innerHeight;
  const root = document.documentElement;
  const narrow = W < NARROW;
  root.classList.toggle('narrow', narrow);
  const left = narrow ? 232 : 272;

  const rw = Math.round(Math.max(272, Math.min(330, W * 0.2))); // the right column: Needs you and the Plan rows
  const hw = Math.max(190, Math.min(260, (W - left - (narrow ? 48 : rw + 84)) / 2));
  const cx = narrow ? left + (W - left) / 2 : Math.min(left + (W - left - 32) / 2, W - (rw + 72) - hw);
  const speechTop = H - (narrow ? 190 : 212);
  const top = Math.max(narrow ? 76 : 64, H * 0.152);
  const bottom = speechTop - Math.max(18, H * 0.089);
  const r = Math.max(110, Math.min((bottom - top) / 1.51, (W - left - 40) / 1.7, 430));

  const sideW = Math.max(250, Math.min(360, W * 0.25));
  const sideR = Math.min(H * 0.182, sideW * 0.456);
  const sideY = H * 0.2756;

  root.style.setProperty('--cx', `${cx}px`);
  root.style.setProperty('--hw', `${hw}px`);
  root.style.setProperty('--rw', `${rw}px`);
  root.style.setProperty('--side', `${sideW}px`);
  root.style.setProperty('--state-top', `${sideY + sideR * 1.146}px`);

  rose.setPlaces(
    { x: cx, y: top + r * 0.645, r },
    narrow
      ? { x: W - 52, y: 44, r: 26 }
      : { x: W - 36 - sideW / 2, y: sideY, r: sideR },
  );

  const work = $('work');
  const inColumn = W < WORK_IN_COLUMN;
  if (inColumn && work.parentElement !== $('rightcol')) $('rightcol').prepend(work);
  if (!inColumn && work.parentElement === $('rightcol')) $('opening').append(work);
  if (!narrow) closeNeeds();
  S.measureBand?.();
}

/* ---------- small helpers ---------- */

const pct = (fraction) => `${Math.round(fraction * 100)}%`;
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const daysAgo = (d) => Math.round((new Date(new Date().toDateString()) - new Date(d.toDateString())) / 86400000);

function whenLabel(ms) {
  const d = new Date(ms);
  const days = daysAgo(d);
  if (days === 0) return `Today, ${hhmm(d)}`;
  if (days === 1) return `Yesterday, ${hhmm(d)}`;
  return `${new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' }).format(d)}, ${hhmm(d)}`;
}

function dayLabel(ms) {
  const d = new Date(ms);
  const days = daysAgo(d);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const opts = { day: 'numeric', month: 'long' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return new Intl.DateTimeFormat('en-US', opts).format(d);
}

const biz = (id) => S.businesses.find((b) => b.id === id);
const bizName = (id) => biz(id)?.name ?? id;
const attentionFor = (id) => {
  const a = S.attention;
  const list = id ? a.items.filter((i) => i.biz === id) : a.items;
  const convs = id ? a.conversations.filter((c) => c.biz === id) : a.conversations;
  return list.length + convs.length;
};

/* ---------- opening ---------- */

function tick() {
  const now = new Date();
  const clock = $('clock');
  const time = hhmm(now);
  if (clock.dataset.time !== time) {
    clock.dataset.time = time;
    clock.replaceChildren(time.slice(0, 2), make('i', '', ':'), time.slice(3));
  }
  setText($('greet'), `${greetingFor(now.getHours()).word}.`);
  const date = new Intl.DateTimeFormat('en-US', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  setText($('date'), date.charAt(0).toUpperCase() + date.slice(1));
  // At midnight "today" starts over, even if no answer brings a new reading.
  if (S.dateShown !== date) { if (S.dateShown) refreshAttention(); S.dateShown = date; }
}

function renderBusiness() {
  $('hints').replaceChildren(...tilesFor(S.biz).map((tile) => {
    const btn = make('button', '', tile.label);
    btn.type = 'button';
    btn.dataset.tile = tile.label;
    btn.addEventListener('click', () => fillComposer(tile.text));
    return btn;
  }));
  $('roomSelect').value = S.biz;
  const mark = roomSprite(S.biz);
  $('chatBiz').replaceChildren(...(hasPix(mark) ? [pix(mark, 'biz-pix')] : []), bizName(S.biz));
  $('roomSelect').previousElementSibling?.classList.contains('pix') && $('roomSelect').previousElementSibling.remove();
  if (hasPix(mark)) $('roomSelect').before(pix(mark, 'room-pix'));
  $('chatDir').textContent = biz(S.biz)?.dir ?? '';
}

// Title and detail split at the first colon that ends a phrase: a time like 15:00 is not one.
function splitItem(text) {
  const at = text.search(/:\s/);
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 1).trim()];
}

function needRow(title, detail, full, onClick) {
  const row = make(onClick ? 'button' : 'div', 'need');
  row.title = full;
  row.append(make('span', 'need-title', title));
  if (detail) row.append(make('span', 'need-detail', detail));
  if (onClick) {
    row.type = 'button';
    row.addEventListener('click', onClick);
  }
  return row;
}

// A room's emblem waits while one of its chats is paused on a card for him, works while one runs, rests otherwise.
function roomState(id) {
  const live = [...S.liveInfo.values()].filter((c) => c.biz === id && c.state !== 'stopped');
  return live.some((c) => c.state === 'waiting') ? 'wait' : live.length ? 'work' : 'idle';
}
function renderNeeds() {
  const rows = [
    ...S.attention.conversations.map((c) => ({
      biz: c.biz,
      node: needRow(c.title, c.reason, `${c.title}: ${c.reason}`, () => { setBiz(c.biz); openConversation(c.id, c.title); closeNeeds(); }),
    })),
    ...S.attention.items.map((item) => {
      const show = item.show ?? item.text;
      const [title, detail] = splitItem(show);
      return { biz: item.biz, node: needRow(title, detail, show, () => startOnItem(item.biz, show)) };
    }),
  ];
  const groups = [];
  for (const row of rows) {
    if (groups.at(-1)?.biz !== row.biz) groups.push({ biz: row.biz, nodes: [] });
    groups.at(-1).nodes.push(row.node);
  }
  const nodes = groups.map((g) => {
    const grp = make('div', 'grp');
    const mark = roomSprite(g.biz, roomState(g.biz));
    const logo = hasPix(mark) ? pix(mark, 'grp-pix') : make('span', 'grp-mark', initials(bizName(g.biz)));
    logo.setAttribute('title', bizName(g.biz));
    const items = make('div', 'grp-items');
    items.append(...g.nodes);
    grp.append(logo, items);
    return grp;
  });
  $('needsList').replaceChildren(...(nodes.length ? nodes : [make('div', 'need-empty', 'Nothing pending.')]));

  const n = rows.length;
  $('needsCount').textContent = n ? String(n) : '';
  $('needsToggleCount').textContent = n ? String(n) : '';
  const word = COUNT_WORDS[n] ?? String(n);
  setText($('status'), n === 0 ? 'Nothing pending.' : n === 1 ? 'One thing is waiting on you.' : `${word} things are waiting on you.`);
}

function closeNeeds() {
  $('rightcol').classList.remove('open');
  $('needsToggle').setAttribute('aria-expanded', 'false');
}

// An open item starts a chat about it: its room, its words in the composer; nothing goes out until he sends.
function startOnItem(id, text) {
  setBiz(id);
  closeNeeds();
  if (S.screen === 'chat') { startBlank(); fillComposer(`Work on this: ${text}`, $('chatComposer')); } else fillComposer(`Work on this: ${text}`);
}

function fillComposer(text, form = $('openComposer')) {
  const area = form.querySelector('textarea');
  area.value = text;
  autosize(area);
  renderComposers(); // the send button lights up as if typed
  area.focus();
  area.setSelectionRange(text.length, text.length);
}

function liveConversations() {
  return [...S.liveInfo.values()].filter((c) => c.state !== 'stopped').sort((a, b) => b.at - a.at);
}

// "In progress": only what is really running, with its real state. Nothing else.
function renderWork() {
  const live = liveConversations();
  $('work').hidden = live.length === 0;
  $('workList').replaceChildren(...live.map((c) => {
    const row = make('button', 'work-item');
    row.type = 'button';
    row.title = c.title ?? '';
    row.append(make('span', 'work-title', c.title), make('span', 'work-state', `${bizName(c.biz)} · ${c.state === 'waiting' ? 'Waiting for you' : 'Working'}`));
    if (c.state === 'running') {
      const run = make('span', 'run');
      run.append(make('i'));
      row.append(run);
    }
    row.addEventListener('click', () => { setBiz(c.biz); openConversation(c.id, c.title); closeNeeds(); });
    return row;
  }));
}

function renderUsage() {
  const u = S.usage;
  const known = u.five != null || u.week != null;
  for (const key of ['five', 'week']) {
    const v = u[key];
    for (const bar of document.querySelectorAll(`[data-bar="${key}"]`)) bar.style.width = `${v == null ? 0 : Math.min(100, v * 100)}%`;
    for (const val of document.querySelectorAll(`[data-val="${key}"]`)) val.textContent = v == null ? '–' : pct(v);
  }
  // Under the two gauges, one short line: when the week resets and today's share. The full date is its tooltip.
  const resets = u.weekResetsAt > Date.now()
    ? new Date(u.weekResetsAt).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).replace(':00', '') : null;
  const parts = [resets ? `Resets ${resets}` : 'Reset unknown'];
  if (!known) parts.push('usage unavailable');
  else if (u.todayPct != null) parts.push(`today ${Math.round(u.todayPct)}%`);
  if (known && !S.usageFresh && u.at && Date.now() - u.at > 30 * 60000) parts.push(`read ${hhmm(new Date(u.at))}`);
  const drawMark = ([engine, text, out]) => [engMark(engine, out ? 'sleep' : 'idle'), text];
  for (const line of [$('usageLine'), ...document.querySelectorAll('[data-usage-line]')]) {
    renderUsageRows(line, ['claude', parts.join(' · ')], drawMark);
    line.title = `Week ${weeklyReset(u.weekResetsAt)}`;
  }
  // GLM keeps its own row: its credits, never the Claude plan's numbers.
  const g = S.glm;
  const glmText = glmLine(g);
  const engines = S.attention?.engines;
  if (S.attention?.local) S.local = S.attention.local;
  const allowed = (e) => !S.allowed || S.allowed.has(e); // a Mac set up without an engine shows no row for it
  for (const line of document.querySelectorAll('[data-glm-line]')) {
    renderUsageRows(line, allowed('glm') ? [['glm', `GLM · ${glmText}`, engineOut(engines, 'glm', g), { meter: glmMeter(g) }]] : [], (rows) => rows.map((r) => usageRow(...r)));
  }
  const rows = engineLines({ ...engines, ...(S.local?.configured ? { local: S.local } : {}) }).filter(([e]) => allowed(e));
  for (const box of document.querySelectorAll('[data-engine-lines]')) renderUsageRows(box, rows, (entries) => entries.map((r) => usageRow(...r)));
  const eng = engineFor(S.screen === 'chat' ? S.activeId : null);
  const seat = window.__rose.inits[S.activeId]?.seat;
  const mini = engineMini(S.attention?.engines, eng, Date.now(), seat);
  if (eng === 'glm') $('planMini').textContent = `GLM · ${glmText}`;
  else if (eng !== 'claude' && mini) $('planMini').textContent = mini;
  else $('planMini').textContent = claudePlanLine(u);
}

// One Plan row on the Mac: the engine's character, its name, a pixel meter of its tighter window and a short value.
// A click opens the full line under it (resets, credits, the Usage link); one row open at a time.
function usageRow(e, text, out, details) {
  const m = details?.meter ?? { name: text.split(' · ')[0], used: null, win: null, value: '' };
  const row = make('div', `u-row eng-${e}`);
  row.dataset.name = m.name;
  const head = make('button', 'u-head');
  head.type = 'button';
  head.title = text;
  const meter = make('span', `u-meter${m.used == null ? ' unknown' : m.used >= 0.9 ? ' hot' : ''}`);
  meter.style.setProperty('--cells', String(m.used == null ? 0 : m.used > 0 ? Math.max(1, Math.round(m.used * 10)) : 0));
  meter.append(make('i'));
  const val = make('span', 'u-val num', m.value);
  if (m.win) val.append(make('small', '', m.win));
  head.append(engMark(e, details?.state ?? (out ? 'sleep' : 'idle')), make('span', 'u-name', m.name), meter, val);
  const more = make('div', 'u-more', text);
  const link = usageLink(details);
  if (link) more.append(' ', link);
  const open = S.usageOpen === m.name;
  row.classList.toggle('open', open);
  head.setAttribute('aria-expanded', String(open));
  head.addEventListener('click', () => {
    const now = !row.classList.contains('open');
    for (const r of document.querySelectorAll('.u-row.open')) { r.classList.remove('open'); r.firstChild.setAttribute('aria-expanded', 'false'); }
    for (const r of document.querySelectorAll(`.u-row[data-name="${CSS.escape(m.name)}"]`)) { r.classList.toggle('open', now); r.firstChild.setAttribute('aria-expanded', String(now)); }
    S.usageOpen = now ? m.name : null;
  });
  row.append(head, more);
  return row;
}

const ESC_CANCEL_SECONDS = 3;
const overlayOpen = () => isAutoOpen() || isMapOpen() || !$('drawer').hidden || $('rightcol').classList.contains('open') || !$('effortMenu').hidden || !$('newMenu').hidden;

function closeEffort() {
  $('effortMenu').hidden = true;
  for (const btn of document.querySelectorAll('.effort')) btn.setAttribute('aria-expanded', 'false');
}

// gpt-6.3-astra -> "Astra 6.3"; '' -> "your config"
const codexLabel = (id) => (id ? id.replace(/^gpt-([\d.]+)-(\w+)$/, (_, v, f) => `${f[0].toUpperCase()}${f.slice(1)} ${v}`) : 'your config');

function renderEffort() {
  const name = EFFORTS.find(([id]) => id === S.effort)?.[1] ?? 'High';
  const model = MODELS.find(([id]) => id === S.model)?.[1] ?? 'Fable';
  const eng = engineFor(S.screen === 'chat' ? S.activeId : null);
  for (const btn of document.querySelectorAll('.effort')) {
    // Free, GLM and Gemini run on their own setup; Codex picks its model; Local shows host, model and capability
    btn.disabled = eng !== 'claude' && eng !== 'perplexity' && eng !== 'local' && !(eng === 'codex' && S.codexModels?.length);
    const locInit = window.__rose?.inits?.[S.activeId];
    const locLabel = (locInit?.engine === 'local' && locInit.label) ? locInit.label
      : S.local?.selected ? `${S.local.selected.label} · ${S.local.selected.shortModel} · ${S.local.selected.capability}`
      : S.local?.configured ? 'Local fleet · offline' : 'Local · MSI / Dell / Mac';
    btn.textContent = eng === 'free' ? 'free-net · $0' : eng === 'codex' ? `Codex · ${codexLabel(S.codexModel)}` : eng === 'glm' ? `GLM · ${S.glmModel}` : eng === 'gemini' ? 'Gemini · AI Pro' : eng === 'perplexity' ? 'Perplexity · Computer' : eng === 'local' ? locLabel : `${model} · ${name}`;
    btn.dataset.eng = eng;
    btn.title = EFFORT_TIP;
    btn.setAttribute('aria-label', `How hard HQ thinks: ${name}`);
  }
  if (eng === 'local') {
    const nodes = S.local?.nodes ?? [];
    const items = nodes.map((n) => {
      const txt = `${n.label} (${n.role}) · ${n.available ? `${n.shortModel} · ${n.capability}` : n.why || 'offline'}`;
      const row = make('div', 'effort-item', txt);
      row.setAttribute('aria-disabled', 'true');
      return row;
    });
    const refresh = make('button', 'effort-item', 'Refresh Local fleet status');
    refresh.type = 'button';
    refresh.addEventListener('click', async () => {
      closeEffort();
      S.local = await window.rose.localStatus(true);
      renderEffort();
      renderUsage();
    });
    $('effortMenu').replaceChildren(...items, ...(items.length ? [make('div', 'effort-sep')] : []), refresh);
    return;
  }
  if (eng === 'perplexity') {
    const options = [['Public research', '/public '], ['List available models', '/models'], ['Subscription features', '/features'], ['Use HQ tools', '/local ']];
    $('effortMenu').replaceChildren(...options.map(([label, prefix]) => {
      const item = make('button', 'effort-item', label);
      item.type = 'button';
      item.setAttribute('role', 'menuitem');
      item.addEventListener('click', () => {
        closeEffort();
        const form = $(S.screen === 'chat' ? 'chatComposer' : 'openComposer');
        const draft = form.querySelector('textarea').value;
        fillComposer(['/models', '/features'].includes(prefix) ? prefix : prefix + draft.replace(/^\/(public|local)\s+/, ''), form);
      });
      return item;
    }));
    return;
  }
  if (eng === 'codex') { // his config (Sol at high) or a newer model, e.g. the frontier gpt-6.3-astra (2026-12-11)
    $('effortMenu').replaceChildren(...['', ...(S.codexModels ?? [])].map((id) => {
      const item = make('button', 'effort-item', id ? codexLabel(id) : 'Your config (Sol, high)');
      item.type = 'button';
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', String(id === (S.codexModel ?? '')));
      item.addEventListener('click', () => { S.codexModel = id; window.rose.setCodexModel(id); closeEffort(); renderEffort(); });
      return item;
    }));
    return;
  }
  $('effortMenu').replaceChildren(...MODELS.map(([id, label]) => {
    const item = make('button', 'effort-item', label);
    item.type = 'button';
    item.dataset.model = id;
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', String(id === S.model));
    item.addEventListener('click', () => {
      S.model = id;
      window.rose.setModel(id); // applies from the next message
      closeEffort();
      renderEffort();
    });
    return item;
  }), make('div', 'effort-sep'), ...EFFORTS.map(([id, label]) => {
    const item = make('button', 'effort-item', label);
    item.type = 'button';
    item.dataset.effort = id;
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', String(id === S.effort));
    item.title = EFFORT_TIP;
    item.addEventListener('click', () => {
      S.effort = id;
      window.rose.setEffort(id); // applies from the next message
      closeEffort();
      renderEffort();
    });
    return item;
  }));
}

function toggleEffort(btn) {
  const menu = $('effortMenu');
  const open = menu.hidden;
  closeEffort();
  if (!open) return;
  const r = btn.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(r.left - 10, innerWidth - 120))}px`;
  menu.style.bottom = `${innerHeight - r.top + 8}px`;
  menu.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
}

function renderPerm() {
  const [label, tip] = PERM_LABELS[S.perm] ?? PERM_LABELS.full;
  $('permLabel').textContent = label;
  $('permToggle').dataset.perm = S.perm;
  $('permToggle').setAttribute('aria-pressed', String(S.perm !== 'default'));
  $('permToggle').title = tip;
  $('permMini').textContent = label.split(':')[0];
  $('permMini').classList.toggle('on', S.perm !== 'default');
}

/* ---------- engines and tabs ---------- */

function engineFor(id) { return id ? (S.picked.get(id) ?? S.chatEngine.get(id) ?? 'claude') : S.engine; }
// Who is doing the work right now: the engine main reported with the run, not a pick queued for the next message.
const runEngine = (id) => S.liveInfo.get(id)?.engine ?? S.chatEngine.get(id) ?? engineFor(id);

// What a chat's character is doing, from what really happens to that chat: work while its reply streams, think while
// the run is on and nothing does, wait while a card of his is open, done or oops for a moment after the run ends,
// sleep while it sits at its engine's limit, and idle.
function chatState(id) {
  const st = id ? S.live.get(id) : null;
  if (st === 'waiting') return 'wait';
  if (st === 'running') return Date.now() - (S.beat.get(id) ?? 0) < SILENT_MS ? 'work' : 'think';
  if (id && S.sleep.has(id)) return 'sleep';
  const end = id ? S.ended.get(id) : null;
  if (end && Date.now() - end.at < FLASH_MS) return end.status === 'errore' ? 'oops' : end.status === 'finita' ? 'done' : 'idle';
  return 'idle';
}
const beat = (id) => { S.lastEventAt = Date.now(); S.beat.set(id, S.lastEventAt); };

// The engine's character (its pixel mascot; the plain shell keeps "$"), with its name for screen readers and the
// tooltip (2026-12-12: "instead of the teal G ... the animated character"). At rest it holds its first frame
// and plays its idle on hover; in any other state (chatState) it animates that act (style.css .eng-pix).
const STATE_TIP = { work: ' · working', think: ' · thinking', wait: ' · waiting for you', sleep: ' · at its limit', done: ' · finished', oops: ' · stopped on an error' };
function engMark(e, state = 'idle') {
  const b = make('b', `tab-eng eng-${e}${state === 'oops' ? ' oops' : ''}`);
  const c = CAST[e];
  if (c) b.append(pix(castSprite(e, state), `eng-pix${state === 'idle' ? '' : state === 'sleep' ? ' sleeping' : ' working'}`));
  else b.textContent = ENGINE_MARK[e] ?? '$';
  b.title = `${ENGINE_NAME[e] ?? 'Claude'}${STATE_TIP[state] ?? ''}`;
  b.setAttribute('aria-label', b.title);
  b.dataset.engine = e; // a later change of state swaps the act, not the character
  b.dataset.state = state;
  return b;
}

// The switch cue: one finite run on the element that stays (the pill), only on a real change; Claude keeps its look.
// Reduced motion shows the steady badge at once.
const STILL = matchMedia('(prefers-reduced-motion: reduce)');
const FX = new Set(['codex', 'glm', 'free', 'gemini', 'perplexity', 'local']);
function engineFx(el, e) {
  if (!el || STILL.matches || !FX.has(e) || !el.getClientRects().length) return; // a hidden pill would replay it when shown
  el.classList.remove(...[...FX].map((x) => `fx-${x}`));
  void el.offsetWidth; // restart when picked twice in a row
  el.classList.add(`fx-${e}`);
  el.addEventListener('animationend', () => el.classList.remove(`fx-${e}`), { once: true });
}

function renderEngines() {
  const id = S.screen === 'chat' ? S.activeId : null;
  const current = engineFor(id);
  for (const btn of document.querySelectorAll('.engine')) {
    const e = btn.dataset.engine;
    btn.setAttribute('aria-checked', String(e === current));
    btn.disabled = false; // any chat can move to any engine: Claude, Free and GLM share its session, Codex and Gemini get a handoff
  }
  document.documentElement.dataset.engine = current;
  rose.setEngine(current);
  studio.context(id, current, S.screen === 'chat');
  renderEffort();
  renderUsage();
}

function pickEngine(e) {
  const before = engineFor(S.screen === 'chat' ? S.activeId : null);
  if (S.screen === 'chat' && S.activeId) S.picked.set(S.activeId, e); // applies from the next message
  else { S.engine = e; window.rose.setEngine(e); }
  renderEngines();
  renderTabs();
  const form = $(S.screen === 'chat' ? 'chatComposer' : 'openComposer');
  const area = form.querySelector('textarea');
  if (e === 'perplexity' && !area.value) fillComposer('/public ', form);
  if (e !== 'perplexity' && area.value === '/public ') area.value = '';
  renderComposers();
  if (e !== before) for (const btn of document.querySelectorAll(`.engine[data-engine="${e}"]`)) engineFx(btn, e);
}

function buildEngines() {
  for (const form of [$('openComposer'), $('chatComposer')]) {
    const group = make('div', 'engines');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', 'Engine');
    for (const [e, label, tip] of ENGINES.filter(([id]) => !S.allowed || S.allowed.has(id))) {
      const b = make('button', 'engine');
      b.append(make('span', 'engine-name', label)); // only the picked engine shows its name; the rest are their characters
      if (hasPix(`m-${e}`)) b.prepend(pix(`m-${e}`, 'pill-pix'));
      b.setAttribute('aria-label', label);
      b.type = 'button';
      b.dataset.engine = e;
      b.title = tip;
      b.setAttribute('role', 'radio');
      b.addEventListener('click', () => pickEngine(e));
      group.append(b);
    }
    form.before(group);
  }
}

// Terminal tabs are not saved: their process ends with the app.
const saveTabs = () => window.rose.setTabs(S.tabs.filter((t) => !t.term).map(({ id, biz, title }) => ({ id, biz, title })));
// A tab pushed off the strip by the cap is closed like any other: a terminal's process must not outlive its tab.
const capTabs = (tabs) => { for (const t of tabs.slice(0, Math.max(0, tabs.length - MAX_TABS))) if (t.term) closeTerminal(t.id); return tabs.slice(-MAX_TABS); };

function openTerminal(kind = { claude: 'claude', free: 'free', codex: 'codex', glm: 'glm', gemini: 'gemini' }[S.engine] ?? 'claude') {
  const id = `term-${Date.now().toString(36)}`;
  const label = TERMS.find(([k]) => k === kind)?.[2] ?? kind;
  S.tabs = capTabs([...S.tabs, { id, biz: S.biz, title: `${label} · terminal`, term: kind }]);
  openTab(S.tabs.at(-1));
}

function toggleNewMenu(anchor) {
  const menu = $('newMenu');
  if (!menu.hidden) { menu.hidden = true; return; }
  const item = (label, sub, fn, lead = null) => {
    const b = make('button', 'new-item');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    const name = make('span', 'new-name');
    name.append(...(lead ? [lead] : []), label);
    b.append(name, make('small', '', sub));
    b.addEventListener('click', () => { menu.hidden = true; fn(); });
    return b;
  };
  menu.replaceChildren(
    item('New chat', '⌘T', () => startBlank()),
    make('div', 'effort-sep'),
    ...TERMS.filter(([kind]) => !S.allowed || S.allowed.has(kind)).map(([kind, label, cmd]) => item(`Terminal · ${label}`, cmd, () => openTerminal(kind), engMark(kind))),
  );
  const r = anchor.getBoundingClientRect();
  menu.style.left = `${Math.min(r.left, innerWidth - 240)}px`;
  menu.style.top = `${r.bottom + 6}px`;
  menu.hidden = false;
}

function addTab(id, bizId, title) {
  if (S.tabs.some((t) => t.id === id)) {
    if (title) S.tabs = S.tabs.map((t) => (t.id === id ? { ...t, title } : t));
  } else {
    S.tabs = capTabs([...S.tabs, { id, biz: bizId, title: title || 'Chat' }]);
  }
  saveTabs();
  renderTabs();
}

function openTab(t) {
  if (!t) return;
  if (setBiz(t.biz)) refreshList();
  if (!t.term) { openConversation(t.id, t.title); return; }
  S.activeId = t.id;
  window.rose.setActive(null);
  showScreen('term');
  showTerminal({ id: t.id, kind: t.term, biz: t.biz });
}

// Closing a tab only hides it: a chat that is working keeps working and stays under its room.
function closeTab(id = S.activeId) {
  const at = S.tabs.findIndex((t) => t.id === id);
  if (at < 0) { if (S.screen !== 'opening') showScreen('opening'); return; }
  if (!S.tabs[at].term) studio.forget(id);
  if (S.tabs[at].term) closeTerminal(id); // closing a terminal tab ends its process, like closing a terminal window
  S.tabs = S.tabs.filter((t) => t.id !== id);
  saveTabs();
  if (S.activeId === id) {
    const next = S.tabs[at] ?? S.tabs[at - 1];
    if (next) openTab(next); else showScreen('opening');
  }
  renderTabs();
}

function stepTab(dir) {
  if (!S.tabs.length) return;
  const at = S.tabs.findIndex((t) => t.id === S.activeId);
  openTab(S.tabs[(at + dir + S.tabs.length) % S.tabs.length]);
}

function renderTabs() {
  const nodes = S.tabs.map((t, i) => {
    const st = S.live.get(t.id) ?? 'stopped';
    const e = t.term ?? (st === 'running' ? runEngine(t.id) : engineFor(t.id));
    const tab = make('div', `tab${t.term ? ' is-term' : ''}`);
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String((S.screen === 'chat' || S.screen === 'term') && t.id === S.activeId));
    tab.dataset.state = t.term ? 'term' : st;
    tab.dataset.conv = t.id;
    tab.title = `${t.title} · ${bizName(t.biz)}${i < 9 ? ` · ⌘${i + 1}` : ''}`;
    const open = make('button', 'tab-open');
    open.type = 'button';
    open.append(make('i', 'tab-dot'), engMark(e, t.term ? 'idle' : chatState(t.id)), make('span', 'tab-title', t.title));
    if (t.biz && t.biz !== 'home') open.append(make('small', 'tab-room', bizName(t.biz))); // Home is the default: its name only cost the title room
    open.addEventListener('click', () => openTab(t));
    const x = make('button', 'tab-x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', `Close ${t.title}`);
    x.addEventListener('click', (ev) => { ev.stopPropagation(); closeTab(t.id); });
    tab.append(open, x);
    return tab;
  });
  const plus = make('button', 'tab-new', '+');
  plus.type = 'button';
  plus.title = 'New chat or terminal (⌘T, ⇧⌘T)';
  plus.setAttribute('aria-label', 'New chat or terminal');
  plus.addEventListener('click', (ev) => { ev.stopPropagation(); toggleNewMenu(plus); });
  $('tabs').replaceChildren(...nodes, plus);
  const strip = $('tabs');
  strip.querySelector('.tab[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  strip.classList.toggle('overflow', strip.scrollWidth > strip.clientWidth + 1);
}

function renderRooms() {
  $('roomSelect').replaceChildren(...S.businesses.map((b) => {
    const o = make('option', '', b.name);
    o.value = b.id;
    return o;
  }));
  $('roomSelect').value = S.biz;
}

function renderVoiceToggle() {
  $('voiceLabel').textContent = S.voiceOn ? 'Voice on' : 'Voice off';
  $('voiceToggle').setAttribute('aria-pressed', String(S.voiceOn));
}

/* ---------- business and screens ---------- */

function setBiz(id) {
  if (id === S.biz) return false;
  S.biz = id;
  S.found = null; // search hits belong to the room they were typed in: the next list is the new room's own
  $('convSearch').value = '';
  window.rose.setBusiness(id);
  renderBusiness();
  return true;
}

function playGreeting(count) {
  if (S.voiceOn) voice.greet(count);
}

function switchBusiness(id) {
  if (!setBiz(id)) return;
  playGreeting(attentionFor(id));
  if (S.screen === 'chat') {
    const last = S.lastByBiz[id];
    if (last) openConversation(last.id, last.title);
    else startBlank();
  }
  refreshList();
}

function showScreen(name) {
  S.screen = name;
  $('opening').hidden = name !== 'opening';
  $('chat').hidden = name !== 'chat';
  $('term').hidden = name !== 'term';
  document.documentElement.dataset.screen = name;
  rose.setSide(name === 'chat');
  if (name === 'term') syncCenterpiece();
  closeNeeds();
  closeSlash();
  if (name === 'opening') {
    window.rose.setActive(null);
    S.activeId = null;
    refreshAttention();
    renderList();
    renderBand();
    renderWork();
  }
  renderState();
  renderTabs();
  renderEngines();
  renderCompanion();
  syncCenterpiece();
  followMic();
}

function startBlank({ parent = null } = {}) {
  S.parent = parent;
  $('chatComposer').querySelector('textarea').placeholder = parent ? 'Task for the linked session' : 'Reply to HQ';
  S.activeId = null;
  S.title = null;
  window.rose.setActive(null);
  showScreen('chat');
  renderChat();
  refreshList();
  $('chatComposer').querySelector('textarea').focus();
}

// The window's own notes on a chat: the saved history never has them.
const LOCAL_ITEMS = new Set(['note', 'stat', 'undo', 'report']);
// Whether a live item is one the saved history shows too (same kind and words; a reply still streaming is its start).
const sameItem = (a, b) => Boolean(b) && a.t === b.t
  && (a.t === 'chip' ? a.label === b.label : a.t === 'rose' ? b.text.startsWith(a.text) : a.t === 'user' ? a.text === b.text : a.t === 'divider' ? a.engine === b.engine : false);
// Live items that streamed into a chat the window had never opened are in its saved history too (read after they
// arrived, so they are its end): they go, and what the history cannot hold stays in its place.
function mergeHistory(items, buffered) {
  const live = new Set(buffered.filter((i) => !LOCAL_ITEMS.has(i.t)));
  const rest = [...live];
  const last = rest.at(-1);
  // A reply still streaming is the newest thing in the chat: it stays the item the next words go into, where the
  // saved start of it would be (the session file can be a moment behind).
  const flowing = last?.t === 'rose' && buffered.at(-1) === last;
  if (flowing) rest.pop();
  const base = flowing && sameItem(last, items.at(-1)) ? items.slice(0, -1) : items;
  let drop = 0; // how many of the rest, from the first, the history holds
  for (let j = Math.max(0, base.length - rest.length); j < base.length && drop < rest.length; j++) {
    let n = 0;
    while (n < rest.length && sameItem(rest[n], base[j + n])) n++;
    drop = Math.max(drop, n);
  }
  let k = 0;
  return { items: [...base, ...buffered.filter((i) => (flowing && i === last) || !live.has(i) || k++ >= drop)], flowing };
}

async function openConversation(id, title, from = null) {
  S.activeId = id;
  S.title = title;
  S.lastByBiz[S.biz] = { id, title };
  const known = from?.id === id ? from : (S.lists[S.biz] ?? []).find((c) => c.id === id); // the row it was opened from knows its engine
  if (known?.engine && !S.chatEngine.has(id)) S.chatEngine.set(id, known.engine);
  addTab(id, S.biz, title);
  palette.remember(id, S.biz, title);
  const studioReopened = await window.rose.setActive(id); // this also marks it read, before the list below is asked for
  showScreen('chat');
  // Live events can create the transcript first (window reopened during a run, a chat that ran from the phone or a
  // routine): history still loads once, and what it already holds is not drawn twice.
  const tr = transcript(id);
  if (!tr.loaded) {
    tr.loaded = true;
    renderChat();
    const items = await window.rose.history(id, S.biz);
    const merged = mergeHistory(items, tr.items);
    tr.items = merged.items;
    tr.newMsg = !merged.flowing; // a reply still streaming goes on in its bubble; anything else starts a new one
    tr.engine ??= known?.engine ?? items.findLast((i) => i.t === 'divider')?.engine ?? 'claude'; // where the next divider starts from
  } else if (studioReopened) void window.rose.history(id, S.biz);
  if (S.activeId === id) renderChat();
  refreshList();
  refreshAttention();
}

/* ---------- conversation list ---------- */

async function refreshList() {
  const id = S.biz;
  const { items, more } = await window.rose.listConversations(id, S.listLimit, S.showArchived);
  S.lists[id] = items;
  S.listMore[id] = more;
  for (const c of S.lists[id]) {
    if (c.state !== 'stopped') S.live.set(c.id, c.state);
    if (c.engine && !S.chatEngine.has(c.id)) S.chatEngine.set(c.id, c.engine);
  }
  const active = S.lists[id].find((c) => c.id === S.activeId);
  if (active?.title && S.biz === id) {
    S.title = active.title;
    $('chatTitle').textContent = active.title;
    if (S.tabs.find((t) => t.id === S.activeId)?.title !== active.title) addTab(S.activeId, id, active.title); // the strip keeps up (a chat opened from a notification, a rename)
  }
  if (S.biz === id) renderList();
}

function archivedToggle() {
  const b = make('button', 'conv-more', S.showArchived ? 'Back to conversations' : 'Archived');
  b.type = 'button';
  b.addEventListener('click', () => { S.showArchived = !S.showArchived; refreshList(); });
  return b;
}

async function convMenu(c, row) {
  const picked = await window.rose.convMenu({ id: c.id, pinned: Boolean(c.pinned), archived: S.showArchived });
  if (picked === 'rename') renameInline(c, row);
  else if (picked) refreshList();
}

function renameInline(c, row) {
  row = $('convList').querySelector(`.conv[data-conv="${c.id}"]`) ?? row; // the list may have been drawn again while its menu was open
  if (!row.isConnected) return;
  const input = make('input', 'conv-rename');
  input.value = c.title ?? '';
  input.setAttribute('aria-label', 'New name');
  row.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async (save) => {
    if (done) return;
    done = true;
    const title = input.value.trim();
    if (save && title && title !== c.title) {
      await window.rose.rename({ id: c.id, biz: c.biz, title });
      addTab(c.id, c.biz, title); // the strip keeps the name too
      if (c.id === S.activeId) { S.title = title; $('chatTitle').textContent = title; }
    }
    refreshList();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') { e.stopPropagation(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
}

let searchTimer = 0;
function runSearch() {
  clearTimeout(searchTimer);
  const text = $('convSearch').value.trim();
  if (text.length < 2) { S.found = null; renderList(); return; }
  const biz = S.biz;
  searchTimer = setTimeout(async () => {
    const items = await window.rose.search(biz, text);
    if (biz === S.biz && $('convSearch').value.trim() === text) { S.found = items; renderList(); }
  }, 250);
}

function renderList() {
  if (document.activeElement === $('convList').querySelector('.conv-rename')) return; // a name being typed keeps its box: the list is drawn again once it is set
  const list = S.found ?? S.lists[S.biz] ?? [];
  if (!list.length) {
    $('convList').replaceChildren(make('div', 'conv-empty', S.found ? 'No results.' : S.showArchived ? 'Nothing archived.' : 'No conversations yet.'), ...(S.found ? [] : [archivedToggle()]));
    return;
  }
  const rows = [];
  let day = null;
  for (const c of list) {
    const label = c.pinned ? 'Pinned' : dayLabel(c.at);
    if (label !== day) { rows.push(make('div', 'label', label)); day = label; }
    const row = make('button', 'conv');
    row.type = 'button';
    row.dataset.conv = c.id;
    row.title = c.title ?? '';
    row.dataset.engine = (S.liveInfo.get(c.id)?.engine ?? c.engine) ?? 'claude';
    row.setAttribute('aria-current', String(c.id === S.activeId));
    const st = S.live.get(c.id) ?? c.state;
    const live = st === 'running' || st === 'waiting';
    const name = make('span', 'conv-title');
    name.append(engMark(row.dataset.engine, chatState(c.id)), c.title ?? '');
    row.append(name, make('time', live ? 'live' : '', st === 'running' ? 'Working' : st === 'waiting' ? 'Waiting for you' : hhmm(new Date(c.at))));
    row.addEventListener('click', () => openConversation(c.id, c.title, c));
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); convMenu(c, row); });
    rows.push(row);
  }
  if (S.listMore[S.biz] && !S.found) {
    const more = make('button', 'conv-more', 'Show more');
    more.type = 'button';
    more.addEventListener('click', () => { S.listLimit += 40; refreshList(); });
    rows.push(more);
  }
  if (!S.found) rows.push(archivedToggle());
  $('convList').replaceChildren(...rows);
}

/* ---------- transcript ---------- */

function transcript(id) {
  if (!S.transcripts.has(id)) S.transcripts.set(id, { items: [], newMsg: true });
  return S.transcripts.get(id);
}

function icon(d) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}
const ICON = {
  file: 'M2.5 1.5h4.8l2.2 2.2v6.8h-7z',
  command: 'M2 3l3 3-3 3M6.5 9.5H10',
  search: 'M5.2 8.9a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4zM8 8l2.6 2.6',
  wait: 'M6 10.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM6 3.6V6l1.7 1',
  refused: 'M3 3l6 6M9 3l-6 6',
  close: 'M3.2 3.2l5.6 5.6M8.8 3.2l-5.6 5.6',
  tool: 'M6 1.5l4 2.3v4.4l-4 2.3-4-2.3V3.8z',
  mic: 'M6 1.5a1.7 1.7 0 0 0-1.7 1.7v2.6a1.7 1.7 0 0 0 3.4 0V3.2A1.7 1.7 0 0 0 6 1.5zM2.8 5.6a3.2 3.2 0 0 0 6.4 0M6 8.8v1.7',
};

// Work Claude handed to GLM, Codex or Gemini: that engine's character (busy while it works), what it worked on, its
// answer folded away.
function setDelegate(node, item) {
  node.className = `chip delegate${item.waiting ? ' waiting' : ''}`;
  node.dataset.engine = item.delegate;
  const head = make('div', 'delegate-head');
  head.append(engMark(item.delegate, item.waiting ? 'work' : item.doneAt && Date.now() - item.doneAt < FLASH_MS ? 'done' : 'idle'), make('span', 'delegate-label', item.label));
  node.replaceChildren(head);
  if (item.result) {
    const more = make('details', 'delegate-result');
    more.append(make('summary', '', 'Result'), make('pre', 'mono', item.result));
    node.append(more);
  }
}

// Where a chat moved to another engine: a thin rule with the new engine's character.
function dividerNode(item) {
  const row = make('div', 'engine-divider');
  row.dataset.engine = item.engine;
  row.setAttribute('role', 'separator');
  const label = make('span', 'divider-label');
  label.append(engMark(item.engine), `Continued on ${ENGINE_NAME[item.engine] ?? item.engine}`);
  row.append(label);
  return row;
}

// "Continue on GLM" under a limit note: the same chat picks the turn up on the other plan.
function continueButton(item) {
  const b = make('button', 'auto-btn continue-btn');
  b.append(engMark(item.switchTo), `Continue on ${ENGINE_NAME[item.switchTo]}`);
  b.type = 'button';
  b.dataset.engine = item.switchTo;
  b.disabled = Boolean(item.used);
  b.addEventListener('click', async () => {
    if (isRunning(item.conv)) return;
    item.used = true;
    b.disabled = true;
    const sentAt = Date.now();
    const res = await window.rose.continueOn({ id: item.conv, biz: S.biz, engine: item.switchTo });
    if (!res?.ok) { item.used = false; b.disabled = false; return; }
    S.chatEngine.set(item.conv, item.switchTo);
    S.picked.delete(item.conv);
    if ((S.ended.get(item.conv)?.at ?? 0) < sentAt) { // its run can be over before the Mac answers
      S.live.set(item.conv, 'running');
      S.runStart.set(item.conv, Date.now());
      S.ended.delete(item.conv);
      S.sleep.delete(item.conv);
      S.beat.set(item.conv, Date.now());
    }
    renderEngines();
    renderComposers();
  });
  return b;
}

// Draw only the helpers belonging to the conversation on screen.
function renderCompanion() {
  const live = S.screen === 'chat' ? [...(S.workers.get(S.activeId)?.values() ?? [])] : [];
  rose.companions(live);
  clawd.team(live); // the work strip plays the same scene
}

// A quiet line: "Read <file>". The file name goes in mono, the words stay as the engine sent them.
function setChip(node, label, waiting) {
  const refused = /^(Not edited|Command not run|Command failed)/.test(label);
  const named = /^(Read|Edited|Not edited|Waiting:)\s+(.+)$/.exec(label);
  const kind = refused ? 'refused' : waiting ? 'wait' : /^(Read|Edited)/.test(label) ? 'file' : /^Command/.test(label) ? 'command' : /^Searched/.test(label) ? 'search' : 'tool';
  node.className = `chip${waiting ? ' waiting' : ''}${refused ? ' refused' : ''}`;
  node.replaceChildren(icon(ICON[kind]));
  if (named) node.append(`${named[1]} `, make('span', 'mono', named[2]));
  else node.append(label);
}

function turn(box, who, at, spoken) {
  const last = box.lastElementChild;
  if (who === 'rose' && last?.dataset.who === 'rose') return last.querySelector('.msg');
  const art = make('article', who === 'me' ? 'me' : 'she');
  art.dataset.who = who;
  const head = make('div', 'who');
  if (who === 'rose') {
    const eng = box.dataset.eng || engineFor(S.activeId);
    for (const old of box.querySelectorAll('.mascot')) old.classList.remove('live');
    if (hasPix(`m-${eng}`)) head.append(mascotPix(eng, mascotState(eng)));
  }
  head.append(make('span', who === 'me' ? 'label' : 'label rose', who === 'me' ? 'You' : 'HQ'));
  if (at) head.append(make('time', 'num', hhmm(new Date(at))));
  if (spoken) {
    const mark = make('span', 'voice-mark');
    mark.title = 'Voice message';
    mark.append(icon(ICON.mic));
    head.append(mark);
  }
  const body = make('div', 'msg');
  art.append(head, body);
  box.append(art);
  return body;
}

function paintFailover(node, item) {
  const c = item.chain || {};
  const hops = make('div', 'failover-hops');
  (c.hops || []).forEach((h, i) => {
    if (i > 0) hops.append(make('span', 'failover-arrow', '->'));
    const pill = make('span', `failover-hop ${h.status || 'running'}`);
    pill.append(document.createElement('i'), engMark(h.engine, h.status === 'done' ? 'done' : h.status === 'failed' ? 'oops' : h.status === 'paused' ? 'wait' : 'work'));
    const hostInfo = h.engine === 'local' && h.host ? ` (${h.host}${h.model ? ` · ${h.model}` : ''})` : '';
    const st = h.status === 'failed' && h.reason ? ` · ${h.reason}` : h.status === 'switching' ? ' · switching' : '';
    pill.append(`${ENGINE_NAME[h.engine] ?? h.engine}${hostInfo}${st}`);
    hops.append(pill);
  });
  node.replaceChildren(hops);
  if (c.paused) {
    const p = make('div', 'failover-paused', c.paused.note);
    if (item.switchTo) p.append(continueButton({ switchTo: item.switchTo, conv: item.conv }));
    node.append(p);
  }
  if (c.rundown) node.append(make('div', 'failover-rundown', c.rundown));
  else if (!c.paused && item.switchTo && c.finished) {
    const acts = make('div', 'failover-rundown');
    acts.append(continueButton({ switchTo: item.switchTo, conv: item.conv }));
    node.append(acts);
  }
  return node;
}

function renderItem(item, box) {
  if (item.t === 'divider') { box.dataset.eng = item.engine; box.append(dividerNode(item)); return; }
  if (item.t === 'failover') {
    item.node = paintFailover(make('div', 'failover-timeline'), item);
    turn(box, 'rose', item.at).append(item.node);
    return;
  }
  if (item.t === 'user') {
    const mine = turn(box, 'me', item.at, item.voice);
    if (item.text) mine.append(make('div', 'msg-user', item.text));
    if (item.files?.length) mine.append(filesNode(item.files));
    return;
  }
  const body = turn(box, 'rose', item.at);
  if (item.t === 'chip') {
    item.node = make('div', 'chip');
    if (item.delegate) setDelegate(item.node, item);
    else setChip(item.node, item.label, item.waiting);
    if (item.file) { item.node.dataset.file = item.file; chipItems.set(item.node, item); }
    body.append(item.node);
  } else if (item.t === 'note') {
    const note = make('div', 'msg-note', item.text);
    if (item.switchTo) note.append(continueButton(item));
    body.append(note);
  } else if (item.t === 'undo') {
    body.append(undoButton(item));
  } else if (item.t === 'stat') {
    body.append(make('div', 'msg-stat num', item.text));
  } else if (item.t === 'report') {
    body.append(reportCard(item));
  } else {
    const node = make('div', 'msg-rose');
    node.append(renderMarkdown(item.text));
    item.node = node;
    body.append(node);
  }
}

const chipItems = new WeakMap();

// A linked session finished: its report sits in the chat that started it, the user decides if it goes in.
function reportCard(item) {
  const box = make('div', 'report');
  box.append(make('div', 'label', `Report from: ${item.title}`));
  const text = make('div', 'msg-rose');
  text.append(renderMarkdown(item.text || 'Finished.'));
  const open = make('button', 'auto-btn ghost', 'Open');
  open.type = 'button';
  open.addEventListener('click', () => openConversation(item.child, item.title));
  const pass = make('button', 'auto-btn', 'Pass to HQ');
  pass.type = 'button';
  pass.addEventListener('click', () => {
    if (isRunning(S.activeId)) return;
    pass.disabled = true;
    doSend(`Report from the linked session "${item.title}":\n${item.text}`);
  });
  const acts = make('div', 'acts');
  acts.append(pass, open);
  box.append(text, acts);
  return box;
}

// Two clicks on purpose: it puts files back on disk.
function undoButton(item) {
  const b = make('button', 'undo', item.done ?? 'Undo the file changes');
  b.type = 'button';
  b.disabled = Boolean(item.done);
  let armed = false;
  b.addEventListener('click', async () => {
    if (!armed) { armed = true; b.textContent = 'Sure? I will put the files back as they were'; return; }
    b.disabled = true;
    const res = await window.rose.rewind({ id: item.conv, biz: S.biz, msgId: item.msgId });
    item.done = res.ok ? 'Files put back as they were' : res.note ?? 'Cannot be undone.';
    b.textContent = item.done;
  });
  return b;
}

function nearBottom(box) {
  return box.scrollHeight - box.scrollTop - box.clientHeight < 120;
}

function renderChat() {
  $('chatTitle').textContent = S.title || 'New conversation';
  const box = $('transcript');
  box.replaceChildren();
  const tr = S.activeId ? S.transcripts.get(S.activeId) : null;
  box.dataset.eng = tr?.items.find((i) => i.t === 'divider')?.from ?? tr?.engine ?? engineFor(S.activeId);
  for (const item of tr?.items ?? []) renderItem(item, box);
  if (!tr?.items.length) box.append(make('div', 'empty', S.activeId ? 'Loading the conversation.' : `What are we working on for ${bizName(S.biz)}?`));
  box.scrollTop = box.scrollHeight;
  renderBand();
  renderComposers();
  renderList();
  renderTodos();
  renderCtx();
  renderCompanion();
}

function appendToActive(id, item) {
  if (id !== S.activeId || S.screen !== 'chat') return;
  const box = $('transcript');
  const stick = nearBottom(box);
  box.querySelector('.empty')?.remove();
  renderItem(item, box);
  box.lastElementChild?.classList.add('enter');
  if (stick) box.scrollTop = box.scrollHeight;
}

const dirty = new Set();
let flushTimer = 0;

function flushStream() {
  flushTimer = 0;
  for (const item of dirty) {
    if (!item.node?.isConnected) continue;
    const box = $('transcript');
    const stick = nearBottom(box);
    item.node.replaceChildren(renderMarkdown(item.text));
    window.__rose.renders[item.conv] = (window.__rose.renders[item.conv] ?? 0) + 1;
    if (stick) box.scrollTop = box.scrollHeight;
  }
  dirty.clear();
}

function onDelta({ id, text }) {
  const tr = transcript(id);
  let item = tr.items.at(-1);
  if (tr.newMsg || item?.t !== 'rose') {
    item = { t: 'rose', text: '', conv: id, at: Date.now() };
    tr.items.push(item);
    tr.newMsg = false;
    appendToActive(id, item);
  }
  item.text += text;
  item.conv = id;
  dirty.add(item);
  if (!flushTimer) flushTimer = setTimeout(flushStream, 40);
}

/* ---------- approval card ---------- */

function activeCards() {
  return S.cards.filter((c) => c.convId === S.activeId);
}

// A polite live region: a new card is announced, never read over what he is doing.
const bandLive = make('div', 'sr-only');
bandLive.setAttribute('role', 'status');
bandLive.setAttribute('aria-live', 'polite');
document.body.append(bandLive);

const OTHER_KEY = 'o';
const SKIP_KEY = 's';
const SKIPPED = 'skipped'; // Skip for now: the model gets this answer, never a denial

// Every pending card of this chat can be reached: the pager cycles them, none hides another.
function bandPager(cards, at) {
  const box = make('div', 'band-pager');
  if (cards.length < 2) return box;
  const go = (step) => {
    S.bandCard = cards[(at + step + cards.length) % cards.length].cardId;
    renderBand();
  };
  const prev = make('button', 'pager-btn', '\u2039');
  prev.type = 'button';
  prev.setAttribute('aria-label', 'Previous card');
  prev.addEventListener('click', () => go(-1));
  const next = make('button', 'pager-btn', '\u203a');
  next.type = 'button';
  next.setAttribute('aria-label', 'Next card');
  next.addEventListener('click', () => go(1));
  box.append(prev, make('span', 'band-count', `${at + 1} of ${cards.length}`), next);
  box.setAttribute('aria-label', `Card ${at + 1} of ${cards.length} waiting in this chat`);
  return box;
}

function renderBand() {
  const band = $('band');
  const cards = activeCards();
  if (!cards.length || S.screen !== 'chat') {
    band.hidden = true;
    band.replaceChildren();
    delete band.dataset.card;
    $('chat').classList.remove('has-card');
    S.measureBand = null;
    return;
  }
  const card = cards.find((c) => c.cardId === S.bandCard) ?? cards[0];
  S.bandCard = card.cardId;
  const at = cards.indexOf(card);
  const key = `${card.cardId}:${S.cardStep.get(card.cardId)?.index ?? 0}:${at}/${cards.length}`;
  if (band.dataset.card === key) return;
  const isNew = !band.dataset.card?.startsWith(`${card.cardId}:`) || band.hidden;
  band.dataset.card = key;
  band.hidden = false;
  band.className = `ask ${card.kind}`;
  band.setAttribute('aria-label', card.kind === 'question' ? 'Question from HQ' : 'Approval request');
  $('chat').classList.add('has-card');
  band.replaceChildren();
  S.measureBand = null;

  const head = make('div', 'ask-head');
  const body = make('div', 'ask-body');
  const actions = make('div', 'acts');
  const button = (label, cls, onClick) => {
    const b = make('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  };
  const decide = (decision, answers) => {
    S.cards = S.cards.filter((c) => c.cardId !== card.cardId);
    S.cardStep.delete(card.cardId);
    window.rose.answer({ cardId: card.cardId, decision, answers });
    renderBand();
    renderRoseState();
    renderState();
  };

  if (card.kind === 'question') {
    renderQuestion(card, { head, body, actions, button, decide, pager: bandPager(cards, at) });
    band.append(head, body, actions);
    const step = S.cardStep.get(card.cardId);
    bandLive.textContent = step.index < card.questions.length ? `Question ${step.index + 1} of ${card.questions.length} from HQ.` : 'Review your answers.';
    // Focus moves to the card only when he is not typing somewhere else.
    const typing = document.activeElement?.matches?.('textarea, input') && !band.contains(document.activeElement);
    if (!typing) band.querySelector('.option, .review-answer')?.focus({ preventScroll: true });
    return;
  }

  const deny = button('Deny', 'no', () => decide('deny'));
  deny.dataset.action = 'deny';
  head.append(make('div', 'ask-title band-title', card.title), bandPager(cards, at));
  const dl = make('dl');
  const row = (name, value) => {
    const dd = typeof value === 'string' ? make('dd', '', value) : value;
    dl.append(make('dt', '', name), dd);
    return dd;
  };
  if (card.what) row('What', card.what);
  if (card.file) {
    const dd = make('dd', 'mono path');
    if (card.where) dd.append(make('span', 'dir', `${card.where}/`));
    dd.append(make('span', 'band-file', card.file));
    dd.title = card.full.split('\n')[0];
    row('Where', dd);
  } else if (card.where) {
    row('Where', make('dd', 'mono', card.where));
  }
  let code = null;
  const more = card.full ? button('Show all', 'more', () => {
    fullText.hidden = !fullText.hidden;
    more.textContent = fullText.hidden ? 'Show all' : 'Show less';
    if (!fullText.hidden) fullText.scrollTop = 0;
  }) : null;
  if (more) more.dataset.action = 'more';
  if (card.command) {
    const dd = make('dd', 'cmd');
    code = make('code', 'mono band-detail', card.command.replace(/\s+/g, ' '));
    dd.append(code);
    if (more) dd.append(more);
    row('Command', dd);
  }
  if (card.preview) row('Text', make('dd', 'quiet', card.preview));
  if (card.detail && !card.file && !card.where && !card.command) row('Details', make('dd', 'mono quiet', card.detail));
  if (dl.childElementCount) body.append(dl);
  const fullText = make('pre', 'band-full', card.full ?? '');
  fullText.hidden = true;
  fullText.tabIndex = 0;
  if (more && !code) {
    const line = make('div', 'more-row');
    line.append(more);
    body.append(line);
  }
  if (more) body.append(fullText);

  const approve = button('Approve', 'yes', () => decide('allow'));
  approve.dataset.action = 'approve';
  actions.append(approve, deny);
  if (card.canAlways) {
    const always = button('Always in this chat', 'always', () => decide('always'));
    always.dataset.action = 'always';
    actions.append(always);
  }
  band.append(head, body, actions);
  // A command that fits on its line has nothing more to show.
  if (code && more) {
    S.measureBand = () => {
      const clipped = code.scrollWidth > code.clientWidth + 1;
      code.classList.toggle('clipped', clipped);
      more.hidden = !clipped && fullText.hidden && card.full.trim() === card.command.replace(/\s+/g, ' ').trim();
    };
    S.measureBand();
  }
  if (card.defaultToNo && !(document.activeElement?.matches?.('textarea, input') && !band.contains(document.activeElement))) deny.focus(); // not out of a sentence: its Space would deny
  if (isNew) bandLive.textContent = `Approval request: ${card.title}`;
  const box = $('transcript');
  box.scrollTop = box.scrollHeight;
}

// One question at a time: every option, its preview, Other, Skip for now. Dismiss all is the quiet way out.
function renderQuestion(card, { head, body, actions, button, decide, pager }) {
  const step = S.cardStep.get(card.cardId) ?? newQuestionStep();
  S.cardStep.set(card.cardId, step);
  const flow = questionFlow(card.questions, step, { make, button, render: renderBand, submit: (answers) => decide('allow', answers) });
  const { q, edit, next } = flow;
  const label = make('div', 'ask-step', flow.label);
  if (q?.header) label.append(make('span', 'ask-header', q.header));
  head.append(label, pager);
  body.append(flow.nav);
  if (flow.back) actions.append(flow.back);
  const dismiss = button('Dismiss all', 'dismiss', () => decide('deny'));
  dismiss.dataset.action = 'deny';
  dismiss.title = 'Declines every question on this card';
  if (!q) {
    body.append(flow.review);
    actions.append(flow.send, dismiss);
    return;
  }
  const title = make('div', 'ask-title band-title', q.question);
  title.id = `q-${card.cardId}-${step.index}`;
  body.append(title);

  const options = make('div', 'options');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-labelledby', title.id);
  const picked = new Set(edit.picked);
  let confirm = null;
  q.options.forEach((o, i) => {
    const row = make('div', 'option-row');
    const b = make('button', 'option');
    b.type = 'button';
    b.append(make('span', 'option-key', String(i + 1)), make('span', 'option-label', o.label));
    if (o.description) b.append(make('small', '', o.description));
    b.setAttribute('aria-pressed', String(q.multiSelect ? picked.has(o.label) : !edit.custom && flow.value === o.label));
    b.addEventListener('click', () => {
      if (!q.multiSelect) { next(o.label); return; }
      if (picked.has(o.label)) picked.delete(o.label); else picked.add(o.label);
      edit.picked = [...picked];
      b.setAttribute('aria-pressed', String(picked.has(o.label)));
      confirm.disabled = !picked.size;
    });
    row.append(b);
    if (o.preview) {
      const more = make('details', 'option-preview');
      more.append(make('summary', '', 'Preview'), make('pre', '', o.preview));
      row.append(more);
    }
    options.append(row);
  });

  // Other: his own words as the answer.
  const otherRow = make('div', 'option-row');
  const other = make('button', 'option other');
  other.type = 'button';
  other.append(make('span', 'option-key', 'O'), make('span', 'option-label', 'Other…'), make('small', '', 'Write your own answer'));
  const otherForm = make('form', 'other-form');
  const otherField = make('input');
  otherField.type = 'text';
  otherField.placeholder = 'Your answer, then Enter';
  otherField.setAttribute('aria-label', 'Your own answer');
  otherField.value = edit.draft ?? '';
  otherField.addEventListener('input', () => { edit.draft = otherField.value; });
  otherForm.append(otherField, make('button', 'other-send', 'Answer'));
  otherForm.hidden = edit.draft == null;
  otherForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = otherField.value.trim();
    if (text) next(text, 'other');
  });
  const openOther = () => { otherForm.hidden = false; edit.draft ??= ''; otherField.focus(); };
  other.addEventListener('click', openOther);
  otherRow.append(other, otherForm);
  options.append(otherRow);
  body.append(options);

  if (q.multiSelect) {
    confirm = button('Confirm', 'yes', () => { if (picked.size) next([...picked].join(', '), 'multi'); });
    confirm.disabled = !picked.size;
    actions.append(confirm);
  }
  const skip = button('Skip for now', 'no', () => next(SKIPPED, 'skip'));
  skip.dataset.action = 'skip';
  skip.title = 'Answers this question with "skipped" and goes on (S)';
  actions.append(skip, dismiss);

  // Keys work while the card has focus, never while he types: 1-9 pick, O opens Other, S skips.
  const onKey = (e) => {
    if (e.target.matches('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    const n = Number(e.key);
    if (n >= 1 && n <= q.options.length) { e.preventDefault(); body.querySelectorAll('.option')[n - 1].click(); }
    else if (e.key.toLowerCase() === OTHER_KEY) { e.preventDefault(); openOther(); }
    else if (e.key.toLowerCase() === SKIP_KEY) { e.preventDefault(); skip.click(); }
  };
  for (const el of [head, body, actions]) el.addEventListener('keydown', onKey);
  if (edit.draft != null) requestAnimationFrame(() => otherField.focus());
}

/* ---------- composers ---------- */

function autosize(area) {
  const cap = area.closest('#openComposer') ? 96 : 168;
  area.style.height = 'auto';
  area.style.height = `${Math.min(cap, area.scrollHeight)}px`;
}

function isRunning(id) {
  const st = id ? S.live.get(id) : null;
  return st === 'running' || st === 'waiting';
}

function stopChat() { if (isRunning(S.activeId)) window.rose.stop(S.activeId); }

const clawd = mascotStage(); // the working engine's character walks above the reply box while it works
document.querySelector('.say.chatin').prepend(clawd);

// The character beside the latest reply does what its chat does (typing while it streams, its finish, an error);
// older replies rest on their idle, and so does this one once the chat is over.
const HELD = new Set(['wait', 'done', 'oops', 'sleep']);
// The reply belongs to the engine that wrote it: once the chat runs on another one, that reply rests, and the new
// engine's character shows in the tab, on the strip and at the centerpiece until its own first words arrive.
const mascotState = (eng) => (runEngine(S.activeId) === eng ? chatState(S.activeId) : 'idle');
// At work (work or think) it plays a random act of its cast and moves on to another every few seconds
// (2026-12-15: "keep it completely random"); its other states keep their own pose.
const ACT_MS = 4000;
const atWork = (state) => state === 'work' || state === 'think';
function mascotPix(eng, state, last) {
  const mascot = pix(atWork(state) ? pickAct(eng, last) : castSprite(eng, state), 'mascot');
  mascot.dataset.eng = eng;
  mascot.dataset.state = state;
  if (atWork(state)) mascot.dataset.until = String(Date.now() + ACT_MS);
  return mascot;
}
function renderMascot() {
  for (const old of $('transcript').querySelectorAll('.mascot')) {
    if (!old.classList.contains('live')) continue;
    const next = mascotState(old.dataset.eng);
    if (old.dataset.state === next && !(atWork(next) && Date.now() >= Number(old.dataset.until || 0))) continue;
    old.replaceWith(mascotPix(old.dataset.eng, next, old.dataset.pix));
  }
}
setInterval(() => { if (!document.hidden && isRunning(S.activeId)) renderMascot(); }, ACT_MS);

function renderComposers() {
  const form = $('chatComposer');
  const btn = form.querySelector('.send');
  const running = isRunning(S.activeId);
  const perplexity = engineFor(S.screen === 'chat' ? S.activeId : null) === 'perplexity';
  form.querySelector('textarea').placeholder = perplexity ? '/public any public task: code, files, research · /models' : S.parent ? 'Task for the linked session' : 'Reply to HQ';
  $('openComposer').querySelector('textarea').placeholder = perplexity ? '/public any public task: code, files, research · /models' : 'Ask HQ';
  const state = chatState(S.activeId);
  renderMascot();
  // The strip walks while the chat runs, stands on its finish, its error or its limit, then folds.
  clawd.busy(running || HELD.has(state), S.liveInfo.has(S.activeId) ? runEngine(S.activeId) : engineFor(S.activeId), state);
  rose.setWriting(S.screen === 'chat' && state === 'work');
  btn.setAttribute('aria-label', running ? 'Stop' : 'Send');
  btn.classList.toggle('stop', running);
  btn.classList.toggle('ready', !running && (form.querySelector('textarea').value.trim() !== '' || S.attach.length > 0));
  renderState();
}

// Under the centerpiece: what HQ is doing in this conversation.
function renderState() {
  if (S.screen !== 'chat') return;
  const id = S.activeId;
  const st = id ? S.live.get(id) : null;
  const card = activeCards()[0];
  let now = 'Ready';
  let sub = S.anyRunning ? 'Another conversation is working.' : '';
  if (mic.recording) {
    now = 'Listening';
    sub = clockOf(mic.seconds());
  } else if (S.micForm) {
    now = 'Transcribing';
    sub = '';
  } else if (card || st === 'waiting') {
    now = 'Waiting for you';
    if (card?.kind === 'question') sub = 'It has a question for you.';
    else if (card?.command) sub = 'Paused on the command until you decide.';
    else if (card?.file) sub = 'Paused on the file until you decide.';
    else sub = 'Paused until you decide.';
  } else if (st === 'running') {
    const silent = Date.now() - (S.beat.get(id) ?? 0);
    now = silent > 800 ? 'Thinking' : 'Writing';
    sub = `${Math.floor((Date.now() - (S.runStart.get(id) ?? Date.now())) / 1000)} s`;
  } else if (voice.debug.playing) {
    now = 'Speaking';
  } else if (id && S.ended.has(id)) {
    const end = S.ended.get(id);
    now = { finita: 'Finished', fermata: 'Stopped', errore: 'Error' }[end.status] ?? 'Stopped';
    sub = hhmm(new Date(end.at));
  }
  setText($('stateNow'), now);
  setText($('stateSub'), sub);
  $('stateSub').classList.toggle('long', sub.length > 8);
}

function shortTitle(text) {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= 60) return flat;
  return `${flat.slice(0, 60).replace(/\s+\S*$/, '')}…`;
}

let sending = false; // the Mac is still taking in the last message's files: a second Enter waits
let savingFiles = 0;
const studioQueue = new Map();
const studio = createStudio({ canUse: () => S.screen === 'chat', send: sendStudioNotes });

async function sendStudioNotes(id, text, files, restore) {
  const tab = S.tabs.find((t) => t.id === id && !t.term);
  if (!tab || files.length > FILES_MAX || studioQueue.has(id)) return false;
  const target = { id, biz: tab.biz, title: tab.title };
  if (isRunning(id) || sending || savingFiles) {
    studioQueue.set(id, { text, files, target, restore });
    return 'queued';
  }
  return doSend(text, { target, attachments: files });
}

function flushStudioQueue() {
  if (sending || savingFiles) return;
  const next = [...studioQueue.values()].find(({ target }) => !isRunning(target.id));
  if (!next) return;
  studioQueue.delete(next.target.id);
  doSend(next.text, { target: next.target, attachments: next.files }).then((ok) => {
    if (!ok) next.restore();
  }, next.restore);
}

async function doSend(text, { voice: spoken = false, target = null, attachments = null } = {}) {
  if (savingFiles) { putBack(text, 'Wait for the attachments to finish saving.'); return false; }
  for (const form of [$('openComposer'), $('chatComposer')]) micNote(form, '');
  const picked = attachments ?? S.attach;
  if (!attachments) { S.attach = []; renderTray(); }
  const files = picked.map(({ path, name, type, size }) => ({ path, name, type, size }));
  const id = target?.id ?? (S.screen === 'chat' ? S.activeId : null);
  const biz = target?.biz ?? S.biz;
  const title = target?.title ?? (id ? S.title : shortTitle(titleFor(text, picked.map((a) => a.name))));
  S.lastEventAt = Date.now();
  // An existing chat keeps the engine the Mac has it on unless he picked another one for it here: what the window
  // learned from a list page can be missing (a search hit, a chat opened while Archived is on show, an old Needs row).
  const engine = id ? (S.picked.get(id) ?? S.chatEngine.get(id)) : S.engine;
  const sentAt = Date.now();
  const form = visibleForm();
  if (picked.length) micNote(form, 'Sending…');
  sending = true;
  let res;
  try {
    res = await window.rose.send({ id, biz, text, title, files, voice: spoken, parent: id ? null : S.parent, engine });
  } finally {
    sending = false;
    micNote(form, '');
    setTimeout(flushStudioQueue, 0);
  }
  if (!id) S.parent = null;
  if (!res?.ok) {
    if (attachments) return false;
    const all = [...picked, ...S.attach]; // he may have added files while it was sending
    S.attach = all.slice(0, FILES_MAX);
    for (const a of all.slice(FILES_MAX)) if (a.url) URL.revokeObjectURL(a.url);
    renderTray();
    const cut = all.length > FILES_MAX ? ` Up to ${FILES_MAX} files go with one message: the last ${all.length - FILES_MAX} were taken off.` : '';
    putBack(text, (res?.note ?? (text ? 'The text is in the field: I did not send it.' : 'The files are still attached: nothing was sent.')) + cut);
    return false;
  }
  for (const a of picked) if (a.url) URL.revokeObjectURL(a.url);
  if (res.missing?.length) micNote(visibleForm(), res.missing.length === 1 ? `"${res.missing[0]}" could not be read: it was not sent.` : `${res.missing.length} files could not be read: they were not sent.`);
  const ran = engine ?? S.liveInfo.get(res.id)?.engine; // a chat the window had not learned: the engine the Mac reports
  if (ran) S.chatEngine.set(res.id, ran);
  S.picked.delete(res.id);
  if (!target || S.tabs.some((t) => t.id === res.id)) addTab(res.id, biz, title);
  const tr = transcript(res.id);
  tr.loaded = true; // a chat started here has no older history to fetch
  // Its run can be over before the Mac answers the send (an engine that does not start reports it from inside the
  // send): then the chat is not marked running, and his words sit above what that run left.
  const settled = (S.ended.get(res.id)?.at ?? 0) >= sentAt;
  if (ran && tr.engine && tr.engine !== ran && tr.items.length) { // conv:state usually draws it first; this covers the rest
    const divider = { t: 'divider', engine: ran, from: tr.engine, at: Date.now() };
    tr.items.push(divider);
    if (id && !settled) appendToActive(id, divider);
  }
  if (ran) tr.engine = ran;
  const mine = { t: 'user', text, files: (res.files ?? files.map((f) => f.path)).map(fileOf), at: Date.now(), voice: spoken };
  const under = settled ? tr.items.findIndex((i) => i.at >= sentAt) : -1; // the first of what the run left behind
  if (under < 0) tr.items.push(mine); else tr.items.splice(under, 0, mine);
  tr.newMsg = true;
  if (!settled) {
    S.live.set(res.id, 'running');
    S.runStart.set(res.id, Date.now());
    S.ended.delete(res.id);
    S.sleep.delete(res.id);
    S.beat.set(res.id, Date.now());
  }
  if (id) {
    if (settled && id === S.activeId && S.screen === 'chat') renderChat();
    else if (!settled) appendToActive(id, tr.items.at(-1));
    renderComposers();
    renderList();
  } else {
    S.title = title;
    S.activeId = res.id;
    palette.remember(res.id, S.biz, title);
    S.lastByBiz[S.biz] = { id: res.id, title };
    window.rose.setActive(res.id);
    showScreen('chat');
    renderChat();
    refreshList();
  }
  if (S.screen === 'chat' && S.activeId === res.id) rose.pulse();
  return true;
}

function submit(form) {
  const area = form.querySelector('textarea');
  if (form.id === 'chatComposer' && isRunning(S.activeId)) {
    stopChat();
    return;
  }
  const text = area.value.trim(); // files alone are enough: the Mac adds the words
  if (savingFiles) { micNote(form, 'Wait for the attachments to finish saving.'); return; }
  if (sending || (!text && !S.attach.length)) return;
  area.value = '';
  autosize(area);
  renderComposers();
  sendText(text);
}

const here = () => ({ screen: S.screen, activeId: S.activeId, biz: S.biz });

// Nothing goes to a run in progress, or to another conversation or business.
function blockedFrom(from) {
  return S.screen !== from.screen || S.activeId !== from.activeId || S.biz !== from.biz || (S.screen === 'chat' && isRunning(S.activeId));
}

function putBack(text, note = 'The text is in the field: I did not send it.') {
  const target = visibleForm();
  const area = target.querySelector('textarea');
  area.value = area.value ? `${area.value} ${text}` : text;
  autosize(area);
  renderComposers();
  micNote(target, note);
}

// The one way out for a message, typed or spoken: same run, same cards (no daily cap: operator rule 27, 2026-11-17).
function sendText(text, opts = {}) {
  doSend(text, opts);
}

/* ---------- voice messages ---------- */

const clockOf = (seconds) => `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
const visibleForm = () => (S.screen === 'chat' ? $('chatComposer') : $('openComposer'));
let micTimer = 0;

function micNote(form, text) {
  const note = form.parentElement.querySelector('.mic-note');
  note.textContent = text;
  note.hidden = !text;
}

function renderMic() {
  for (const btn of document.querySelectorAll('.mic')) {
    btn.classList.toggle('off', !S.micInfo.ready);
    btn.title = S.micInfo.ready ? 'Voice message' : S.micInfo.note;
  }
}

async function refreshMic() {
  S.micInfo = await window.rose.micStatus();
  renderMic();
}

function setMicUi(form, stage) {
  const rec = form.querySelector('.rec');
  rec.hidden = !stage;
  if (stage) form.dataset.mic = stage; else delete form.dataset.mic;
  form.querySelector('.rec-time').textContent = stage === 'rec' ? clockOf(mic.seconds()) : '';
  form.querySelector('.rec-hint').textContent = stage === 'rec' ? 'Listening until you click the mic' : stage === 'busy' ? 'Transcribing' : '';
  const btn = form.querySelector('.mic');
  btn.disabled = stage === 'busy';
  btn.setAttribute('aria-label', stage === 'rec' ? 'Stop and send' : 'Voice message');
}

function micFinished(form) {
  clearInterval(micTimer);
  setMicUi(form, null);
  S.micForm = null;
  renderRoseState();
  renderState();
}

function cancelRecording() {
  if (!mic.recording) return;
  const form = S.micForm;
  mic.cancel();
  micFinished(form);
  micNote(form, 'Recording cancelled.');
}

async function stopRecording({ auto = false } = {}) {
  const form = S.micForm;
  const from = S.micFrom;
  clearInterval(micTimer);
  setMicUi(form, 'busy');
  const clip = await mic.stop();
  renderRoseState();
  renderState();
  // Silence never reaches the transcriber: a model tends to invent words for it.
  const res = clip.text != null
    ? (clip.text ? { ok: true, text: clip.text } : { ok: false, reason: 'empty', note: clip.note })
    : clip.wav && clip.peak >= 0.01 ? await window.rose.micTranscribe(clip.wav) : { ok: false, reason: 'empty' };
  micFinished(form);
  if (!res.ok) {
    micNote(visibleForm(), res.note ?? (res.reason === 'empty' ? 'I heard nothing: nothing was sent.' : 'Transcription failed: nothing was sent.'));
    return;
  }
  // A take the tool ended by itself, or one that failed after hearing words, never leaves alone: he reads it first.
  if (clip.reason === 'failed') putBack(res.text, 'Push-to-talk had a problem: what it heard is in the field. I did not send it.');
  else if (auto || blockedFrom(from)) putBack(res.text);
  else sendText(res.text, { voice: true });
}

// A take follows him from screen to screen and room to room: only he ends it.
function followMic() {
  if (!mic.recording || !S.micForm) return;
  const to = visibleForm();
  if (to === S.micForm) return;
  setMicUi(S.micForm, null);
  S.micForm = to;
  setMicUi(to, 'rec');
}

const STILL_LISTENING = 600; // seconds: past this a quiet note says the take is still on, it never stops
function micTick() {
  const form = S.micForm;
  if (!form || !mic.recording) return;
  const s = mic.seconds();
  form.querySelector('.rec-time').textContent = s >= STILL_LISTENING ? `${clockOf(s)} · still listening` : clockOf(s);
}

async function toggleMic(form) {
  if (mic.recording) { stopRecording(); return; }
  if (S.micForm) return;
  S.micForm = form; // taken before the first wait: a double click must not open a second stream
  micNote(form, '');
  await refreshMic();
  if (!S.micInfo.ready) { S.micForm = null; micNote(form, S.micInfo.note); return; }
  const allowed = S.micInfo.access === 'granted' || (S.micInfo.access === 'not-determined' && await window.rose.micAsk());
  if (!allowed) {
    S.micForm = null;
    micNote(form, 'Microphone not allowed: turn it on in System Settings, Privacy & Security, Microphone.');
    return;
  }
  window.rose.speakStop(); // HQ stays quiet while he talks: its voice must not end up in the take
  voice.cancel();
  try {
    await mic.start();
  } catch (err) {
    mic.cancel();
    S.micForm = null;
    micNote(form, err?.message && err.message !== 'push-to-talk' ? err.message : 'Cannot open the microphone: nothing was recorded.');
    return;
  }
  S.micFrom = here();
  setMicUi(form, 'rec');
  micTimer = setInterval(micTick, 250);
  renderRoseState();
  renderState();
}

for (const form of [$('openComposer'), $('chatComposer')]) {
  const area = form.querySelector('textarea');
  form.querySelector('.mic').addEventListener('click', () => toggleMic(form));
  form.querySelector('.attach').addEventListener('click', () => picker.click());
  form.querySelector('.effort').addEventListener('click', (e) => toggleEffort(e.currentTarget));
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(form); });
  area.addEventListener('input', () => { autosize(area); renderComposers(); renderSlash(area); });
  area.addEventListener('paste', (e) => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files); } });
  area.addEventListener('keydown', (e) => {
    if (slashKey(e)) return;
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (!(form.id === 'chatComposer' && isRunning(S.activeId))) submit(form);
    }
  });
}

/* ---------- attachments ---------- */

// The paperclip opens the Mac's own panel. A drop or a paste lands in the same tray.
const picker = document.createElement('input');
picker.type = 'file';
picker.multiple = true;
picker.addEventListener('change', () => { const files = [...picker.files]; picker.value = ''; addFiles(files); });

const fileOf = (p) => ({ path: p, name: p.slice(p.lastIndexOf('/') + 1) });
const closeMark = (node) => { const x = icon(ICON.close); node.append(x); return node; };

function renderTray() {
  for (const tray of document.querySelectorAll('.tray')) {
    tray.hidden = !S.attach.length;
    tray.replaceChildren(...S.attach.map(trayItem));
  }
  renderComposers();
}

// A picture waits as a small tile and another file as a chip with its name; either goes away with one click.
function trayItem(a) {
  const chip = make('button', a.url ? 'tile' : 'tray-item');
  chip.type = 'button';
  chip.title = `Remove ${a.name}${a.size ? ` (${sizeLabel(a.size)})` : ''}`;
  chip.setAttribute('aria-label', chip.title);
  if (a.url) {
    const img = make('img');
    img.src = a.url;
    img.alt = '';
    chip.append(img);
  } else {
    chip.append(icon(ICON.file), make('span', 'tray-ext', extOf(a.name).toUpperCase() || 'FILE'), make('span', 'tray-name', a.name));
  }
  closeMark(chip);
  chip.addEventListener('click', () => {
    S.attach = S.attach.filter((x) => x !== a);
    if (a.url) URL.revokeObjectURL(a.url);
    renderTray();
  });
  return chip;
}

const asBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

// A pasted picture is called "image.png": it gets the Mac's screenshot name instead.
function pastedName(file) {
  if (!/^image\.\w+$/i.test(file.name)) return file.name;
  const d = new Date();
  return `Screenshot ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} at ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}.${extOf(file.name)}`;
}

// Save pasted pictures and copy local videos before sending; the chat receives paths for both.
async function addFiles(files) {
  const form = visibleForm();
  for (const file of files) {
    if (S.attach.length + savingFiles >= FILES_MAX) { micNote(form, `Up to ${FILES_MAX} files go with one message.`); break; }
    const at = window.rose.pathFor(file) || '';
    const video = isVideo(file.name, file.type);
    if (at && !video) {
      S.attach.push({ name: file.name, path: at, type: file.type, size: file.size, url: imageType(file.name, file.type) ? URL.createObjectURL(file) : '' });
      continue;
    }
    if (video && file.size > VIDEO_MAX) { micNote(form, `"${file.name}" exceeds the 1 GB video limit.`); continue; }
    if (!at && (!SEND_IMAGES.has(file.type) || file.size > MAX_IMAGE)) {
      micNote(form, 'This file cannot be attached from here: drag it from the Finder.');
      continue;
    }
    const failed = `"${file.name}" could not be saved.`;
    savingFiles += 1;
    try {
      const saved = video ? await window.rose.fileVideo(at, file.type)
        : await window.rose.filePaste({ name: pastedName(file), type: file.type, data: await asBase64(file) });
      if (saved?.ok) S.attach.push({ ...saved, url: video ? '' : URL.createObjectURL(file) });
      else micNote(form, saved?.note ?? failed);
    } catch {
      micNote(form, failed);
    } finally {
      savingFiles -= 1;
    }
  }
  renderTray();
  flushStudioQueue();
}

// A small copy of a picture he sent, for the chat: one address per file, for as long as the window lives.
const thumbs = new Map(); // path -> Promise<string | null>
function thumbUrl(p) {
  if (!thumbs.has(p)) {
    thumbs.set(p, window.rose.fileThumb(p).then((r) => (r?.ok ? URL.createObjectURL(new Blob([r.bytes], { type: r.mime })) : null), () => null));
  }
  return thumbs.get(p);
}

function fileChip(f) {
  const chip = make('button', 'file-chip');
  chip.type = 'button';
  chip.title = `Show ${f.name} in the Finder`;
  chip.setAttribute('aria-label', chip.title);
  chip.append(icon(ICON.file), make('span', 'tray-ext', extOf(f.name).toUpperCase() || 'FILE'), make('span', 'tray-name', f.name));
  chip.addEventListener('click', () => window.rose.fileShow(f.path));
  return chip;
}

// What went with his message: pictures as pictures, the rest as chips. A click shows the file in the Finder.
function filesNode(files) {
  const row = make('div', 'msg-files');
  for (const f of files) {
    if (!imageType(f.name)) { row.append(fileChip(f)); continue; }
    const pic = make('button', 'file-pic loading');
    pic.type = 'button';
    pic.title = `Show ${f.name} in the Finder`;
    pic.setAttribute('aria-label', pic.title);
    pic.addEventListener('click', () => window.rose.fileShow(f.path));
    thumbUrl(f.path).then((url) => {
      if (!url) { pic.replaceWith(fileChip(f)); return; }
      const img = make('img');
      img.src = url;
      img.alt = f.name;
      pic.classList.remove('loading');
      pic.append(img);
    });
    row.append(pic);
  }
  return row;
}

/* ---------- / commands ---------- */

function closeSlash() {
  $('slashMenu').hidden = true;
  S.slash = { list: [], at: 0, area: null };
}

function pickSlash(cmd) {
  const { area } = S.slash;
  area.value = `/${cmd.name} `;
  closeSlash();
  autosize(area);
  area.focus();
  renderComposers();
}

function drawSlash() {
  const { list, at, area } = S.slash;
  const menu = $('slashMenu');
  menu.replaceChildren(...list.map((c, i) => {
    const row = make('button', 'slash-item');
    row.type = 'button';
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(i === at));
    row.append(make('span', 'mono', `/${c.name}`), make('small', '', c.description ?? ''));
    row.addEventListener('mousedown', (e) => { e.preventDefault(); pickSlash(c); });
    return row;
  }));
  const r = area.closest('.line').getBoundingClientRect();
  menu.style.left = `${r.left}px`;
  menu.style.width = `${Math.min(r.width, 460)}px`;
  menu.style.bottom = `${innerHeight - r.top + 8}px`;
  menu.hidden = false;
}

function renderSlash(area) {
  const typed = /^\/(\S*)$/.exec(area.value)?.[1];
  if (typed == null) { closeSlash(); return; }
  const low = typed.toLowerCase();
  const list = S.commands.filter((c) => c.name.toLowerCase().includes(low))
    .sort((a, b) => b.name.toLowerCase().startsWith(low) - a.name.toLowerCase().startsWith(low)).slice(0, 8);
  if (!list.length) { closeSlash(); return; }
  S.slash = { list, at: 0, area };
  drawSlash();
}

function slashKey(e) {
  const { list } = S.slash;
  if (!list.length) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    S.slash.at = (S.slash.at + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length;
    drawSlash();
  } else if (e.key === 'Enter' || e.key === 'Tab') {
    pickSlash(list[S.slash.at]);
  } else if (e.key === 'Escape') {
    closeSlash();
  } else return false;
  e.preventDefault();
  return true;
}

/* ---------- tasks, context ---------- */

function renderTodos() {
  const tr = S.activeId ? S.transcripts.get(S.activeId) : null;
  const todos = (tr?.todos ?? []).filter(() => tr.todos.some((t) => t.status !== 'completed'));
  const tasks = tr?.tasks ?? [];
  const box = $('todoBox');
  box.hidden = !todos.length && !tasks.length;
  box.replaceChildren(
    ...todos.map((t) => make('div', `todo ${t.status}`, t.status === 'in_progress' ? t.activeForm ?? t.content : t.content)),
    ...tasks.map(taskRow),
  );
}

const KIND = { local_workflow: 'Workflow', workflow: 'Workflow', local_agent: 'Agent', local_bash: 'Shell', monitor: 'Monitor' };
const ago = (ms) => (ms < 60e3 ? 'just started' : ms < 3600e3 ? `${Math.floor(ms / 60e3)} min` : `${Math.floor(ms / 3600e3)} h ${Math.floor((ms % 3600e3) / 60e3)} min`);

// shortcut: the SDK reports no percent for agents or workflows, so the bar is indeterminate; upgrade if it ever sends counts.
function taskRow(t) {
  const label = typeof t === 'string' ? t : t.label; // older payloads were plain descriptions
  const row = make('div', 'task');
  const meta = typeof t === 'string' ? '' : [KIND[t.kind] ?? 'Task', ago(Date.now() - t.startedAt), t.tools ? `${t.tools} tool calls` : ''].filter(Boolean).join(' · ');
  const bar = make('div', 'task-bar');
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-label', label);
  bar.setAttribute('aria-valuetext', meta || 'running');
  bar.append(make('span'));
  row.append(make('div', 'task-label', label), bar, make('div', 'task-meta', [meta, t.summary].filter(Boolean).join(' — ')));
  return row;
}
setInterval(() => { if (S.activeId && S.transcripts.get(S.activeId)?.tasks?.length) renderTodos(); }, 15e3); // keeps the elapsed time fresh

function renderCtx() {
  const pct = S.activeId ? S.transcripts.get(S.activeId)?.ctx : null;
  $('ctxMini').textContent = pct == null ? '' : `Context ${Math.round(pct)}%`;
  const note = $('ctxNote');
  note.hidden = !(pct >= CTX_WARN) || isRunning(S.activeId);
  if (note.hidden) return;
  const compact = make('button', '', 'Compact');
  compact.type = 'button';
  compact.addEventListener('click', () => { note.hidden = true; doSend('/compact'); });
  const fresh = make('button', 'ghost', 'New with summary');
  fresh.type = 'button';
  fresh.addEventListener('click', () => {
    note.hidden = true;
    const chat = S.activeId;
    S.handoff = chat;
    Promise.resolve(doSend('Write a summary of this conversation in at most 12 lines: goal, status, decisions, files touched, next step. Only the summary.'))
      .then((ok) => { if (ok === false && S.handoff === chat) S.handoff = null; }, () => {}); // not sent: nothing waits for its answer
  });
  note.replaceChildren(make('div', 'limit-text', `This chat is ${Math.round(pct)}% full.`), compact, fresh);
}

function openSummary(id, status) {
  S.handoff = null;
  const last = transcript(id).items.findLast((i) => i.t === 'rose');
  if (status !== 'finita' || !last) return;
  if (S.screen !== 'chat' || S.activeId !== id) return; // he moved on to another chat: nothing of his there is replaced
  startBlank();
  const area = $('chatComposer').querySelector('textarea');
  area.value = `Picking up from a previous chat. Summary:\n${last.text}\n\nNow: `;
  autosize(area);
  area.focus();
}

/* ---------- live events ---------- */

async function refreshAttention() {
  const { usage, glm, glmModel, ...attention } = await window.rose.attention();
  S.attention = attention;
  S.usage = usage;
  S.glm = glm ?? null;
  // the GLM model updates daily (state/models.json); a window open since before the change must not keep the old name
  if (glmModel && glmModel !== S.glmModel) { S.glmModel = glmModel; renderEffort(); }
  renderNeeds();
  renderUsage();
}

window.rose.on('conv:init', (init) => {
  window.__rose.inits[init.id] = init;
  if (init.local) S.local = init.local;
  if (S.activeId === init.id && (init.seat || init.engine === 'local')) { renderEffort(); renderUsage(); }
});
window.rose.on('conv:message-start', ({ id }) => { transcript(id).newMsg = true; });
window.rose.on('conv:delta', (d) => { beat(d.id); onDelta(d); syncStates(); }); // the first word turns think into work at once
window.rose.on('conv:chip-update', ({ id, toolId, label, result, failed }) => {
  beat(id);
  const workers = S.workers.get(id);
  if (workers?.delete(toolId)) {
    if (!workers.size) S.workers.delete(id);
    if (id === S.activeId) renderCompanion();
  }
  const item = transcript(id).items.findLast((i) => i.toolId === toolId);
  if (!item) return;
  item.label = label;
  item.waiting = false;
  if (result != null) item.result = result;
  if (item.node) {
    if (item.delegate) {
      item.doneAt = failed ? 0 : Date.now(); // a returned result gets a cheer
      setDelegate(item.node, item);
      setTimeout(() => { if (item.node.isConnected) setDelegate(item.node, item); }, FLASH_MS);
    } else setChip(item.node, label, false);
  }
});
window.rose.on('conv:chip', ({ id, label, toolId, waiting, file, diff, delegate }) => {
  beat(id);
  if (delegate && waiting) {
    if (!S.workers.has(id)) S.workers.set(id, new Map());
    S.workers.get(id).set(toolId, delegate);
    if (id === S.activeId) renderCompanion();
  }
  const tr = transcript(id);
  const item = { t: 'chip', label, toolId, waiting, file, diff, delegate, at: Date.now() };
  tr.items.push(item);
  tr.newMsg = true;
  appendToActive(id, item);
});
window.rose.on('conv:state', (c) => {
  S.live.set(c.id, c.state);
  S.liveInfo.set(c.id, c);
  S.anyRunning = c.anyRunning;
  if (c.state === 'running') S.sleep.delete(c.id);
  if (c.state !== 'stopped' && !S.runStart.has(c.id)) S.runStart.set(c.id, Date.now());
  renderWork();
  renderRoseState();
  if (c.biz === S.biz) {
    const known = (S.lists[c.biz] ?? []).find((x) => x.id === c.id);
    if (known) { known.state = c.state; known.at = c.at; if (c.engine) known.engine = c.engine; renderList(); } else refreshList();
  }
  if (c.engine) {
    const tr = S.transcripts.get(c.id);
    if (tr?.engine && tr.engine !== c.engine && tr.items.length) { // the chat moved (his pick, or a limit handed it over)
      const item = { t: 'divider', engine: c.engine, from: tr.engine, at: Date.now() };
      tr.items.push(item);
      appendToActive(c.id, item);
    }
    if (tr) tr.engine = c.engine;
    const moved = S.chatEngine.get(c.id) !== c.engine;
    S.chatEngine.set(c.id, c.engine);
    if (moved && c.id === S.activeId) renderEngines();
  }
  if (c.id === S.activeId) renderComposers(); // after the engine is known: the work strip walks that engine's character
  renderTabs();
  refreshAttention();
  renderLiveDot();
  mapChanged();
});
function upsertFailover(id, { chain, switchTo = null }) {
  if (!chain) return;
  const tr = transcript(id);
  const existing = tr.items.findLast((it) => it.t === 'failover' && it.chain?.id === chain.id);
  if (existing) {
    existing.chain = chain;
    if (switchTo !== undefined) existing.switchTo = switchTo;
    if (existing.node) paintFailover(existing.node, existing);
  } else {
    const item = { t: 'failover', chain, switchTo, conv: id, at: Date.now(), node: null };
    tr.items.push(item);
    appendToActive(id, item);
  }
}

window.rose.on('conv:failover', ({ id, to, chain }) => {
  upsertFailover(id, { chain, switchTo: to });
});

window.rose.on('conv:run-end', ({ id, status, note, undo, stats, anyRunning, switchTo, auto, intermediate, paused, rundown, chain }) => {
  window.__rose.runEnds.push({ id, status, auto: Boolean(auto), intermediate: Boolean(intermediate) });
  S.anyRunning = anyRunning;
  const isIntermediate = Boolean(auto || intermediate);
  S.live.set(id, isIntermediate ? 'running' : 'stopped');
  renderLiveDot();
  mapChanged();
  if (!isIntermediate) {
    S.runStart.delete(id);
    S.ended.set(id, { status, at: Date.now() });
  }
  // Out of engines with the request still open: it sleeps at the limit until he continues it or writes again.
  if (note && switchTo && !isIntermediate) S.sleep.add(id); else S.sleep.delete(id);
  const info = S.liveInfo.get(id);
  if (info) info.state = isIntermediate ? 'running' : 'stopped';
  flushStream();
  if (!isIntermediate && S.workers.delete(id)) renderCompanion();
  if (chain && (chain.hops?.length > 1 || paused || rundown)) {
    upsertFailover(id, { chain, switchTo: !isIntermediate ? switchTo : null });
  } else if (note) {
    const item = { t: 'note', text: note, at: Date.now(), ...(switchTo && !isIntermediate ? { switchTo, conv: id } : {}) };
    transcript(id).items.push(item);
    appendToActive(id, item);
  }
  if (stats && !isIntermediate) {
    const item = { t: 'stat', text: `${Math.round(stats.ms / 1000)} s · ${Math.round(stats.tokens / 1000)}k tokens`, at: Date.now() };
    transcript(id).items.push(item);
    appendToActive(id, item);
  }
  if (undo) {
    const item = { t: 'undo', msgId: undo, conv: id, at: Date.now() };
    transcript(id).items.push(item);
    appendToActive(id, item);
  }
  renderWork();
  renderRoseState();
  if (status === 'finita' && id === S.activeId) rose.pulse(true);
  if (!isIntermediate && status === 'errore' && id === S.activeId && !S.sleep.has(id)) rose.oops(); // at a limit or mid-switch, never flash oops
  if (id === S.activeId) { renderComposers(); renderTodos(); renderCtx(); }
  if (!isIntermediate) refreshList();
  if (!isIntermediate && S.handoff === id) openSummary(id, status);
  if (!isIntermediate) flushStudioQueue();
});
window.rose.on('conv:report', ({ parent, id, title, text }) => {
  const item = { t: 'report', title, text, child: id, at: Date.now() };
  transcript(parent).items.push(item);
  appendToActive(parent, item);
});
window.rose.on('conv:todos', ({ id, todos }) => { transcript(id).todos = todos; if (id === S.activeId) renderTodos(); });
window.rose.on('conv:tasks', ({ id, tasks }) => { transcript(id).tasks = tasks; if (id === S.activeId) renderTodos(); });
window.rose.on('conv:context', ({ id, pct }) => { transcript(id).ctx = pct; if (id === S.activeId) renderCtx(); });
window.rose.on('conv:note', ({ id, text }) => { // a note from the Mac itself: the saved chat never has it
  const item = { t: 'note', text, at: Date.now() };
  transcript(id).items.push(item);
  appendToActive(id, item);
});
window.rose.on('commands', (list) => { S.commands = list; });
window.rose.on('speak', (on) => { S.speaking = on; renderRoseState(); });
window.rose.on('speak:audio', ({ wav, last }) => voice.enqueue(wav, last));
window.rose.on('speak:stop', () => voice.cancel());
voice.onSpeechEnd = () => { S.speaking = false; renderRoseState(); };
window.rose.on('auto:changed', autoChanged);
window.rose.on('items:changed', refreshAttention); // an item closed from the phone leaves the Needs list
window.rose.on('card:new', (card) => {
  S.cards.push(card);
  renderBand();
  renderRoseState();
  renderState();
});
window.rose.on('card:gone', ({ cardId }) => {
  S.cards = S.cards.filter((c) => c.cardId !== cardId);
  S.cardStep.delete(cardId);
  renderBand();
  renderRoseState();
  renderState();
});
window.rose.on('usage', (u) => {
  S.usage = u;
  S.usageFresh = true;
  renderUsage();
});
window.rose.on('window:focus', () => {
  refreshAttention();
  refreshList();
  refreshMic();
});
window.rose.on('window:visible', (on) => { windowAwake = on; document.documentElement.classList.toggle('asleep', !on); mapAwake(on); syncCenterpiece(); });
function openFromMain({ id, biz: bizId }) {
  setBiz(bizId);
  const known = S.lists[bizId]?.find((c) => c.id === id);
  openConversation(id, known?.title ?? S.title);
}
window.rose.on('open:conversation', openFromMain);
window.rose.on('ping', () => voice.ping());

/* ---------- start ---------- */

document.addEventListener('visibilitychange', syncCenterpiece);
document.addEventListener('click', (e) => {
  const link = e.target.closest?.('a[data-external]');
  if (link) {
    e.preventDefault();
    if (e.metaKey) window.rose.viewOpen(link.href); else window.rose.openExternal(link.href);
  }
  const chip = e.target.closest?.('.chip[data-file]');
  if (chip) openDrawer(chipItems.get(chip));
  if ($('rightcol').classList.contains('open') && !e.target.closest?.('#rightcol, #needsToggle')) closeNeeds();
  if (!e.target.closest?.('.effort, #effortMenu')) closeEffort();
  if (!e.target.closest?.('#newMenu, .tab-new')) $('newMenu').hidden = true;
  if (!e.target.closest?.('#slashMenu')) closeSlash();
});
const SHORTCUTS = {
  n: () => startBlank(),
  j: () => toggleAuto(),
  l: () => toggleMap(),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n, () => openTab(n === 9 ? S.tabs.at(-1) : S.tabs[n - 1])])),
  '.': () => { if (mic.recording) stopRecording(); else stopChat(); },
};
document.addEventListener('keydown', (e) => {
  if (e.metaKey && !e.shiftKey && !e.altKey && !e.ctrlKey && SHORTCUTS[e.key]) {
    e.preventDefault();
    SHORTCUTS[e.key]();
    return;
  }
  if (e.key !== 'Escape') return;
  window.rose.speakStop();
  const hadOverlay = overlayOpen();
  closeDrawer();
  closeAuto();
  closeMap();
  closeNeeds();
  closeEffort();
  $('newMenu').hidden = true;
  // Esc closes what is open first. On its own it cancels a take only in its first seconds; later it stops it into the field.
  if (!mic.recording || hadOverlay) return;
  if (mic.seconds() < ESC_CANCEL_SECONDS) cancelRecording(); else stopRecording({ auto: true });
});

function toggleVoice() {
  S.voiceOn = !S.voiceOn;
  window.rose.setVoice(S.voiceOn);
  if (!S.voiceOn) voice.cancel();
  renderVoiceToggle();
}
$('voiceToggle').addEventListener('click', toggleVoice);
function cyclePerm() {
  S.perm = PERM_NEXT[S.perm] ?? 'full';
  window.rose.setPerm(S.perm); // applies from the next message
  renderPerm();
}
$('permToggle').addEventListener('click', cyclePerm);
function toggleAuto() { if (isAutoOpen()) closeAuto(); else { closeMap(); openAuto(); } }
$('autoOpen').addEventListener('click', toggleAuto);
function toggleMap() { if (isMapOpen()) closeMap(); else { closeAuto(); openMap(); } }
$('mapOpen').addEventListener('click', toggleMap);
// The Live button breathes while anything works, so the map is worth a look.
function renderLiveDot() { $('mapOpen').classList.toggle('on', S.anyRunning || [...S.live.values()].some((st) => st === 'running')); }
// Twice a second the characters catch up with their chats: work turns into think after a silence, and a finish or an
// error gives way to rest. Nothing is redrawn while every state is the same.
let statesDrawn = '';
function syncStates() {
  const sig = JSON.stringify([S.screen === 'chat' ? chatState(S.activeId) : '', S.tabs.map((t) => chatState(t.id)), (S.found ?? S.lists[S.biz] ?? []).map((c) => chatState(c.id))]);
  if (sig === statesDrawn) return;
  statesDrawn = sig;
  syncMarks('#tabs');
  syncMarks('#convList');
  renderComposers();
  renderNeeds();
}
// The strip and the list keep their nodes (a name being typed, the scroll place, a hover, a mark mid-frame): a
// change of state only swaps the character's mark, in place.
function syncMarks(scope) {
  for (const host of document.querySelectorAll(`${scope} [data-conv]`)) {
    const mark = host.querySelector('.tab-eng');
    const state = chatState(host.dataset.conv);
    if (mark && mark.dataset.state !== state) mark.replaceWith(engMark(S.liveInfo.get(host.dataset.conv)?.engine ?? mark.dataset.engine, state));
  }
}
setInterval(syncStates, 500);
$('convSearch').addEventListener('input', runSearch);
addEventListener('dragover', (e) => e.preventDefault());
// Files dragged over the window: the tray says where they land. (Nested elements fire enter and leave in pairs.)
let dragging = 0;
addEventListener('dragenter', (e) => { if (![...(e.dataTransfer?.types ?? [])].includes('Files')) return; dragging += 1; document.documentElement.classList.add('dropping'); });
addEventListener('dragleave', () => { if (--dragging <= 0) { dragging = 0; document.documentElement.classList.remove('dropping'); } });
addEventListener('drop', (e) => {
  e.preventDefault();
  dragging = 0;
  document.documentElement.classList.remove('dropping');
  if (e.dataTransfer?.files.length) addFiles(e.dataTransfer.files);
});
$('home').addEventListener('click', () => showScreen('opening'));
$('newConv').addEventListener('click', () => startBlank());
$('linkBtn').addEventListener('click', () => { if (S.activeId) startBlank({ parent: S.activeId }); });
$('needsToggle').addEventListener('click', () => {
  const open = $('rightcol').classList.toggle('open');
  $('needsToggle').setAttribute('aria-expanded', String(open));
});
$('roomSelect').addEventListener('change', (e) => switchBusiness(e.target.value));
const MENU = { doctor: () => openDoctor(), 'new-term': () => openTerminal(), new: () => startBlank(), 'close-tab': () => closeTab(), 'next-tab': () => stepTab(1), 'prev-tab': () => stepTab(-1), home: () => showScreen('opening') };
const palette = initPalette({ S, ENGINES, TERMS, PERM_NEXT, PERM_LABELS, hints: TILES.home, bizName, whenLabel, engineFor,
  openConversation, setBiz, switchBusiness, pickEngine, startBlank, toggleMap, toggleAuto, openDoctor, toggleVoice, cyclePerm,
  stopChat, isRunning, closeTab, backToStart: MENU.home, fillComposer: (text) => fillComposer(text, visibleForm()), openTerminal,
  toggleStudio: () => studio.toggle(),
});
window.rose.on('menu', (what) => started.finally(() => MENU[what]?.())); // a menu pick in the first seconds waits for start(), whose first screen would hide it
addEventListener('resize', layout);

async function start() {
  layout();
  const snap = await window.rose.snapshot();
  S.biz = snap.business;
  S.businesses = snap.businesses;
  S.voiceOn = snap.voice;
  S.effort = snap.effort;
  S.model = snap.model;
  S.codexModel = snap.codexModel ?? '';
  S.codexModels = snap.codexModels ?? [];
  S.perm = snap.perm;
  S.engine = snap.engine ?? 'claude';
  if (Array.isArray(snap.engines)) S.allowed = new Set([...snap.engines, 'shell']); // a person without GLM or Gemini never sees them
  S.glmModel = snap.glmModel || S.glmModel;
  S.glm = snap.attention?.glm ?? null;
  S.tabs = (snap.tabs ?? []).map((t) => ({ ...t, title: t.title || 'Chat' }));
  S.commands = snap.commands;
  S.usage = snap.usage;
  S.attention = snap.attention;
  S.cards = snap.cards;
  S.anyRunning = snap.anyRunning;
  for (const c of snap.live) {
    S.live.set(c.id, c.state);
    S.liveInfo.set(c.id, c);
    if (c.delegates?.length) S.workers.set(c.id, new Map(c.delegates));
  }
  document.documentElement.dataset.screen = 'opening';
  tick();
  setInterval(tick, 5000);
  setInterval(() => {
    if (windowAwake && !document.hidden && document.querySelector('.plan .usage-line')?.getClientRects().length) {
      refreshAttention().catch(() => {});
    }
  }, 60_000);
  setInterval(renderRoseState, 100);
  setInterval(renderState, 500);
  buildEngines();
  renderRooms();
  renderBusiness();
  renderTabs();
  renderEngines();
  renderVoiceToggle();
  renderEffort();
  renderPerm();
  initMap({ bizName, out: (e) => engineOut(S.attention?.engines, e, S.glm), allowed: (e) => !S.allowed || S.allowed.has(e), openConversation: (id, title, room) => { if (room && room !== S.biz) setBiz(room); openConversation(id, title); } });
  renderLiveDot();
  initAuto({
    businesses: S.businesses,
    biz: () => S.biz,
    openConversation: (id, bizId, title) => { setBiz(bizId); openConversation(id, title); },
  });
  renderNeeds();
  renderUsage();
  renderWork();
  renderRoseState();
  refreshList();
  refreshMic();
  if (!snap.attention?.engines) setTimeout(() => refreshAttention().catch(() => {}), 1500); // the Mac's first engine reading lands after this snapshot
  if (snap.open) openFromMain(snap.open);
  else playGreeting(attentionFor(null));
  if (snap.pttHeld) putBack(snap.pttHeld, 'Your voice message from before the window closed is in the field.');
}

const started = start();
