import { app, BrowserWindow, clipboard, Menu, Notification, ipcMain, powerMonitor, powerSaveBlocker, protocol, screen, session, shell, systemPreferences } from 'electron';
import { keepVideo, prepare, saveUpload, STORE_MAX, thumb } from './attach.js';
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUSINESSES, readOpenItems } from './attention.js';
import { activityView } from './activity.js';
import { ENGINES, Engine, MODELS, PERMS } from './engine.js';
import { codexModels } from './codex.js';
import { glmConfig, scrubProcessEnv } from './env.js';
import { FILES_MAX, isVideo } from '../renderer/attachments.js';
import { initLog, log } from './log.js';
import { engines as enginesAllowed } from './config.js';
import { RELAY, initPhone, phoneEvent, phoneReconnect, phoneView, renewPhone, setPhone } from './phone.js';
import { addRoutine, doctorNow, fixNow, initRoutines, removeRoutine, routinesView, runNow, setRoutine, speak, stopSpeaking } from './routines.js';
import { TTS_LOADING } from './doctor.js';
import { engineUsage, glmUsage, loadState, saveState, state, usageView } from './state.js';
import { probeLocalNodes } from './local.js';
import { hostApp } from './perplexity.js';
import { micStatus, transcribe } from './transcribe.js';
import { pttActive, pttCancel, pttReady, pttStart, pttStop } from './ptt.js';
import { createStudio } from './studio.js';
import { initTts, renderSpeech, restartTts, ttsLoading, ttsReady } from './tts.js';
import { termClose, termInput, termOpen, termResize, termShutdown } from './terminal.js';

scrubProcessEnv();

const here = path.dirname(fileURLToPath(import.meta.url));
const RENDERER = path.resolve(here, '../renderer');
const ORIGIN = 'hq://app';
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: hq-media:; font-src 'self'; media-src 'self' hq-media:; frame-src hq-media:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.wav': 'audio/wav', '.woff2': 'font/woff2' };

app.setName('HQ');
if (process.env.HQ_TEST_USERDATA) {
  app.setPath('userData', process.env.HQ_TEST_USERDATA);
  app.setAppLogsPath(path.join(process.env.HQ_TEST_USERDATA, 'logs')); // test runs never land in his hq.log (the Doctor reads it)
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'hq', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'hq-media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } },
]);

// Tests only: Chromium switches (fake microphone, WebGL2 off) must be set here, before ready.
if (process.env.HQ_TEST_USERDATA) {
  for (const entry of (process.env.HQ_TEST_SWITCHES ?? '').split('|').filter(Boolean)) {
    const [name, ...value] = entry.split('=');
    app.commandLine.appendSwitch(name, value.join('='));
  }
}

if (!app.requestSingleInstanceLock()) app.quit();

const IDLE_ORB_SECONDS = 180; // no keyboard or mouse this long: the orb rests
const IDLE_POLL_MS = 5000;

let win = null;
let engine = null;
let pendingOpen = null; // chat a notification asked for while the window did not exist yet
let pttAwake = null;    // the power-save blocker held while a take runs
let pttHeld = null;     // a take that finished with no window to receive it: put in the field when one opens

export const studio = createStudio({
  userData: app.getPath('userData'),
  publish: (payload) => win?.webContents.send('studio:items', payload),
  open: (file) => /\.html?$/i.test(file) ? shell.openExternal(pathToFileURL(file).href) : shell.openPath(file),
  show: (file) => shell.showItemInFolder(file),
  copy: (file) => clipboard.writeText(file),
});

export const emit = (channel, payload) => {
  if (win && !win.isDestroyed()) {
    studio.event(channel, payload);
    if (channel !== 'conv:studio-source') win.webContents.send(channel, payload);
  }
  if (channel === 'conv:studio-source') return;
  phoneEvent(channel, payload);
};
const isFocused = () => Boolean(win && !win.isDestroyed() && win.isFocused());

function notify(conv, text) {
  if (isFocused() || !Notification.isSupported()) return;
  const title = `HQ · ${BUSINESSES[conv.biz]?.name ?? 'Chat'}`;
  // The short sound comes from the window when there is one, so it plays even if macOS mutes the banner.
  const n = new Notification({ title, body: text, silent: Boolean(win) });
  if (!pttActive()) emit('ping'); // no sound into a take
  n.on('click', () => {
    const target = { id: conv.id, biz: conv.biz };
    if (win) { showWindow(); emit('open:conversation', target); } else { pendingOpen = target; showWindow(); }
  });
  n.show();
  log('notification', { conv: conv.id });
}

function notifyPlain(title, body) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body });
  n.on('click', showWindow);
  n.show();
}

// Small sandboxed window: no preload, own session, no sign-ins, nothing allowed.
const viewers = new Set();
function openViewer(target) {
  const text = String(target ?? '');
  let url = null;
  if (/^https?:\/\//i.test(text)) url = text;
  else if (/\.html?$/i.test(text) && allowedFile(text)) url = pathToFileURL(path.resolve(text)).href;
  if (!url) return;
  const view = new BrowserWindow({ width: 1100, height: 800, backgroundColor: '#07080a', webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'hq-viewer' } });
  const { webContents } = view;
  viewers.add(webContents);
  view.on('closed', () => viewers.delete(webContents));
  return view.loadURL(url).catch((err) => log('view.load-error', { code: err?.code }));
}

const PRIVATE_FILES = /\/(\.ssh|\.gnupg|\.aws|\.claude\/secrets|Library\/Keychains|Library\/Application Support\/HQ)(\/|$)|\/(\.env[^/]*|\.netrc|\.npmrc|\.credentials\.json|hosts\.yml|config\.json)$/i;
const allowedFile = (file) => {
  let p;
  try { p = realpathSync(path.resolve(String(file))); } catch { return false; } // real path: a link must not lead around the list
  return p.startsWith(os.homedir() + path.sep) && !PRIVATE_FILES.test(p);
};

async function readPreview(file) {
  if (!allowedFile(file)) return { ok: false, note: 'This file is not shown.' };
  try {
    const p = path.resolve(String(file));
    const { size } = await fs.stat(p);
    if (size > PREVIEW_MAX) return { ok: false, note: 'Too big for a preview.' };
    const bytes = await fs.readFile(p);
    const mime = PREVIEW_IMAGES[path.extname(p).toLowerCase()];
    if (mime) return { ok: true, kind: 'image', mime, bytes };
    if (bytes.includes(0)) return { ok: false, note: 'Not a text file.' };
    return { ok: true, kind: 'text', text: bytes.toString('utf8') };
  } catch {
    return { ok: false, note: 'File not found.' };
  }
}

function createWindow() {
  const area = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1440, area.width),
    height: Math.min(900, area.height),
    minWidth: 900,
    minHeight: 640,
    title: 'HQ',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 20, y: 19 },
    backgroundColor: '#07080a',
    show: false,
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  win.once('ready-to-show', () => win.show());
  win.on('focus', () => {
    // He is looking at the chat that finished while the window was in the background.
    if (engine?.activeId) engine.markSeen(engine.activeId);
    emit('window:focus');
  });
  // The orb stops drawing whenever nobody can see it: window hidden, or nobody at the Mac (WebGL can be costly on an idle display). Any input wakes it within IDLE_POLL_MS.
  let shown = true, away = false;
  const orb = () => { if (win && !win.isDestroyed()) win.webContents.send('window:visible', shown && !away); };
  for (const [event, visible] of [['minimize', false], ['hide', false], ['restore', true], ['show', true]]) {
    win.on(event, () => { shown = visible; orb(); });
  }
  // Test windows (HQ_TEST_USERDATA) keep drawing on an idle Mac, or the morph checks would stall; test/orb-idle.mjs opts in.
  const idleCheck = (!process.env.HQ_TEST_USERDATA || process.env.HQ_ORB_IDLE) && setInterval(() => {
    const now = !pttActive() && powerMonitor.getSystemIdleTime() >= IDLE_ORB_SECONDS;
    if (now !== away) { away = now; orb(); }
  }, IDLE_POLL_MS);
  win.on('closed', () => clearInterval(idleCheck));
  win.on('closed', () => {
    win = null;
    studio.reset();
    pttStop(); // a take running when the window closes ends here; its text waits for the next window
  });
  // Cmd+R would reload the page and drop every streaming view: the window keeps one page for its whole life.
  win.webContents.on('before-input-event', (event, input) => { if (input.meta && input.key.toLowerCase() === 'r') event.preventDefault(); });
  win.webContents.once('did-finish-load', applyMotion);
  win.loadURL(`${ORIGIN}/index.html`);
}

// HQ's own Motion setting beats the Mac's Reduce Motion (on since 2026-11-28 to spare the GPU from the old WebGL orb;
// the pixel characters cost next to nothing, and the asleep pause still stops them when nobody looks).
function applyMotion() {
  if (!win || win.isDestroyed() || (process.env.HQ_TEST_USERDATA && !process.env.HQ_TEST_MOTION)) return; // tests drive Reduce Motion themselves (emulateMedia)
  const dbg = win.webContents.debugger;
  try {
    if (!dbg.isAttached()) dbg.attach('1.3');
    dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: state.motion === 'system' ? '' : 'no-preference' }] })
      .catch((err) => log('motion.error', { name: err?.name }));
  } catch (err) { log('motion.error', { name: err?.name }); }
}

function showWindow() {
  if (!win) createWindow();
  else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
}

function serveRenderer() {
  protocol.handle('hq-media', studio.response);
  protocol.handle('hq', async (request) => {
    const url = new URL(request.url);
    const file = path.normalize(path.join(RENDERER, decodeURIComponent(url.pathname)));
    if (url.host !== 'app' || !file.startsWith(RENDERER + path.sep)) return new Response('', { status: 403 });
    try {
      const body = await fs.readFile(file);
      return new Response(body, {
        headers: {
          'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
          'content-security-policy': CSP,
          'x-content-type-options': 'nosniff',
        },
      });
    } catch {
      return new Response('', { status: 404 });
    }
  });
}

function lockDownWebContents() {
  app.on('web-contents-created', (_event, contents) => {
    const block = (event) => { if (!viewers.has(contents)) event.preventDefault(); };
    contents.on('will-navigate', block);
    contents.on('will-frame-navigate', (event) => {
      if (!viewers.has(contents) && !event.isMainFrame && !event.url.startsWith('hq-media://')) event.preventDefault();
    });
    contents.on('will-redirect', block);
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });
  session.fromPartition('hq-viewer').setPermissionRequestHandler((_wc, _perm, callback) => callback(false));
  // Everything is refused, except the microphone alone, for the app's own page.
  const fromApp = (url) => typeof url === 'string' && (url === ORIGIN || url.startsWith(`${ORIGIN}/`));
  session.defaultSession.setPermissionRequestHandler((_wc, perm, callback, details) => {
    const audioOnly = perm === 'media' && details?.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio';
    callback(audioOnly && fromApp(details.requestingUrl));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, perm, origin, details) => perm === 'media' && details?.mediaType === 'audio' && fromApp(origin));
}

// Tests use a fake capture device, which never touches macOS permissions.
const fakeMic = () => Boolean(process.env.HQ_TEST_FAKE_MIC);
const micAccess = () => (fakeMic() ? 'granted' : systemPreferences.getMediaAccessStatus('microphone'));

const EFFORTS = ['low', 'medium', 'high', 'xhigh']; // never max (operator 2026-11-18; settings maxEffortLevel clamps too)
const PREVIEW_MAX = 2 * 1024 * 1024;
const PREVIEW_IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const MAX_IMAGE_BYTES = 28 * 1024 * 1024; // base64 of pasted pictures, several screenshots at most; a picked file goes by its path

// Until he picks a level HQ passes nothing, so his own settings decide. This only shows which.
function userSettings() {
  try { return JSON.parse(readFileSync(path.join(os.homedir(), '.claude/settings.json'), 'utf8')); } catch { return {}; }
}
const settingsEffort = () => (EFFORTS.includes(userSettings().effortLevel) ? userSettings().effortLevel : 'high');
const settingsModel = () => (MODELS.includes(userSettings().model) ? userSettings().model : MODELS[0]);

const TTS_WAIT_MS = 45000;
// What the Doctor (doctor.js) checks inside HQ: this process's own permissions, voice, phone and state.
function doctorDeps() {
  return {
    inApp: true,
    packaged: app.isPackaged,
    paths: { statePath: path.join(app.getPath('userData'), 'state.json'), logPath: path.join(app.getPath('logs'), 'hq.log') },
    speakTest: async () => {
      for (let waited = 0; ttsLoading() && waited < TTS_WAIT_MS; waited += 1000) await new Promise((r) => setTimeout(r, 1000)); // the voice may still be loading at start
      return ttsReady() ? (await renderSpeech('Test.'))?.length ?? 0 : ttsLoading() ? TTS_LOADING : 0;
    },
    phone: () => { const v = phoneView(); return { on: v.on, online: v.online, relay: RELAY }; },
    servers: state.servers,
    week: usageView().week,
    pttActive,
    restartTts,
    reconnectPhone: phoneReconnect,
  };
}

let latestLocal = null;
const refreshLocal = (fresh = false) => probeLocalNodes({ fresh, deps: engine?.localDeps }).then((s) => { latestLocal = s; return s; }).catch(() => latestLocal);

function attention() {
  return { conversations: engine.waiting(), items: readOpenItems(), usage: usageView(), glm: glmUsage(), engines: engineUsage(), glmModel: glmConfig().model, local: latestLocal };
}

const liveActivity = () => {
  const { on, online } = phoneView();
  return activityView({ hqPid: process.pid, liveChats: engine.liveList(), rooms: BUSINESSES, phone: { on, online } });
};

function registerIpc() {
  const handle = (channel, fn) => {
    ipcMain.handle(channel, (event, ...args) => {
      if (event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url?.startsWith(`${ORIGIN}/`)) throw new Error('refused');
      return fn(...args);
    });
  };
  handle('snapshot', async () => {
    const open = pendingOpen;
    pendingOpen = null;
    const held = pttHeld;
    pttHeld = null;
    if (!latestLocal) await refreshLocal(false);
    const failovers = Object.fromEntries(Object.entries(state.runs).filter(([, r]) => r.failover).map(([id, r]) => [id, r.failover]));
    return {
    open,
    pttHeld: held,
    businesses: Object.values(BUSINESSES).map(({ id, name, cwd }) => ({ id, name, dir: `~/${path.basename(cwd)}` })),
    business: state.business,
    voice: state.voice,
    effort: state.effort ?? settingsEffort(),
    model: state.model ?? settingsModel(),
    codexModel: state.codexModel ?? '',
    codexModels: codexModels(),
    perm: state.perm,
    engine: state.engine,
    engines: enginesAllowed(), // null = every engine; ~/HQ/_system/hq-app.json can name fewer
    glmModel: glmConfig().model, // shown beside the mic in a GLM chat; never the key
    local: latestLocal,
    failovers,
    tabs: state.tabs,
    commands: state.commands,
    usage: usageView(),
    attention: attention(),
    cards: engine.pendingCards(),
    live: engine.liveList(),
    anyRunning: engine.anyRunning(),
    };
  });
  handle('local:status', (fresh) => refreshLocal(Boolean(fresh)));
  handle('conv:failover', (id) => (typeof id === 'string' ? (state.runs[id]?.failover ?? engine.conversations.get(id)?.chain ?? null) : null));
  handle('attention', attention);
  // The live map: only asked while it is open (renderer/map.js), never on a timer of its own.
  handle('activity:view', liveActivity);
  handle('business:set', (id) => {
    if (!BUSINESSES[id]) return;
    state.business = id;
    saveState();
    log('business', { id });
  });
  handle('voice:set', (on) => {
    state.voice = Boolean(on);
    saveState();
    log('voice', { on: state.voice });
  });
  handle('effort:set', (level) => {
    if (!EFFORTS.includes(level)) return;
    state.effort = level;
    saveState();
    log('effort', { level });
  });
  handle('codexModel:set', (name) => {
    if (name !== '' && !codexModels().includes(name)) return;
    state.codexModel = name;
    saveState();
    log('codexModel', { name: name || 'config' });
  });
  handle('model:set', (name) => {
    if (!MODELS.includes(name)) return;
    state.model = name;
    saveState();
    log('model', { name });
  });
  handle('engine:set', (name) => {
    if (!ENGINES.includes(name)) return;
    state.engine = name;
    saveState();
    log('engine', { name });
  });
  handle('tabs:set', (tabs) => {
    if (!Array.isArray(tabs)) return;
    studio.keep(tabs.filter((tab) => !tab?.term).map((tab) => tab?.id));
    state.tabs = tabs.filter((t) => typeof t?.id === 'string' && BUSINESSES[t.biz]).slice(0, 12).map(({ id, biz, title }) => ({ id, biz, title: String(title ?? '').slice(0, 80) }));
    saveState();
  });
  handle('perm:set', (mode) => {
    if (!PERMS.includes(mode)) return;
    state.perm = mode;
    saveState();
    log('perm', { mode });
  });
  handle('speak:stop', stopSpeaking);
  handle('file:read', readPreview);
  handle('file:video', async (file, type) => {
    if (typeof file !== 'string' || !path.isAbsolute(file) || !isVideo(file, type)) return { ok: false };
    try {
      return { ok: true, ...(await keepVideo(file)), type };
    } catch (err) {
      const note = err?.code === 'ENOSPC' ? 'The Mac’s attachment folder is full.' : err?.code === 'VIDEO_SIZE' ? 'The video exceeds the 1 GB limit.' : 'The video could not be saved.';
      return { ok: false, note };
    }
  });
  handle('file:paste', async ({ name, type, data } = {}) => {
    if (!IMAGE_TYPES.has(type) || typeof data !== 'string' || data.length > MAX_IMAGE_BYTES || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return { ok: false };
    try {
      return { ok: true, ...(await saveUpload(Buffer.from(data, 'base64'), name, type)) };
    } catch (err) {
      return { ok: false, note: err?.code === 'ENOSPC' ? 'The Mac’s attachment folder is full.' : 'The pasted picture could not be saved.' };
    }
  });
  handle('file:thumb', async (file) => (allowedFile(file) ? thumb(file).then((bytes) => ({ ok: true, mime: 'image/jpeg', bytes }), () => ({ ok: false })) : { ok: false }));
  handle('file:show', (file) => { if (allowedFile(file)) shell.showItemInFolder(path.resolve(String(file))); });
  handle('view:open', openViewer);
  handle('connector:retry', (name) => engine.reconnect(String(name)));
  handle('auto:view', () => ({ view: routinesView(), login: app.getLoginItemSettings().openAtLogin, phone: phoneView(), motion: state.motion !== 'system' }));
  handle('phone:set', setPhone);
  handle('phone:renew', renewPhone);
  handle('auto:set', setRoutine);
  handle('auto:add', addRoutine);
  handle('auto:remove', removeRoutine);
  handle('auto:run', runNow);
  handle('doctor:run', doctorNow);
  handle('doctor:fix', (action) => fixNow(action));
  handle('login:set', (on) => app.setLoginItemSettings({ openAtLogin: Boolean(on) }));
  handle('motion:set', (full) => { state.motion = full ? 'full' : 'system'; saveState(); applyMotion(); });
  handle('conv:menu', ({ id, pinned, archived }) => new Promise((resolve) => {
    let picked = null;
    const item = (label, name) => ({ label, click: () => { picked = name; } });
    Menu.buildFromTemplate([item('Rename', 'rename'), item(pinned ? 'Unpin' : 'Pin', 'pin'), item(archived ? 'Unarchive' : 'Archive', 'archive')])
      .popup({ window: win, callback: () => {
        if (picked === 'pin') { if (pinned) delete state.pins[id]; else state.pins[id] = true; saveState(); }
        if (picked === 'archive') { if (archived) delete state.archived[id]; else state.archived[id] = true; saveState(); }
        resolve(picked);
      } });
  }));
  handle('conv:rename', async ({ id, biz, title }) => {
    const clean = String(title ?? '').trim().slice(0, 80);
    if (clean && BUSINESSES[biz]) await engine.rename(id, biz, clean);
  });
  handle('conv:search', (biz, text) => (BUSINESSES[biz] && typeof text === 'string' && text.trim().length > 1 ? engine.search(biz, text.trim()) : []));
  handle('conv:rewind', (payload) => (BUSINESSES[payload?.biz] && payload.id && payload.msgId ? engine.rewind(payload) : { ok: false }));
  // The Mac mic is the terminal's push-to-talk engine; whisper (micStatus) only serves the phone's audio.
  handle('mic:status', () => ({ ...(pttReady() ? { ready: true, note: '' } : micStatus()), access: micAccess() }));
  handle('term:open', ({ id, kind, biz } = {}) => (typeof id === 'string' && BUSINESSES[biz] ? termOpen({ id, kind, cwd: BUSINESSES[biz].cwd }, emit) : { ok: false }));
  handle('term:input', (id, data) => termInput(id, data));
  handle('term:resize', (id, cols, rows) => termResize(id, cols, rows));
  handle('term:close', (id) => termClose(id));
  handle('ptt:start', () => {
    const res = pttStart((channel, payload) => {
      if (['done', 'failed'].includes(payload.phase) && pttAwake != null) { powerSaveBlocker.stop(pttAwake); pttAwake = null; }
      if (!win && payload.phase === 'done' && payload.text) pttHeld = payload.text;
      emit(channel, payload);
    });
    // A long take has no key presses: the Mac must not idle to sleep while he talks.
    if (res.ok && pttAwake == null) pttAwake = powerSaveBlocker.start('prevent-app-suspension');
    return res;
  });
  handle('ptt:stop', pttStop);
  handle('ptt:cancel', pttCancel);
  handle('mic:ask', () => (fakeMic() ? true : systemPreferences.askForMediaAccess('microphone')));
  handle('mic:transcribe', (wav) => transcribe(wav, path.join(app.getPath('userData'), 'audio-tmp')));
  handle('conv:list', (biz, limit, archived) => engine.list(biz, limit, Boolean(archived)));
  handle('studio:list', studio.list);
  handle('studio:action', studio.action);
  handle('conv:history', async (id, biz) => {
    const items = await engine.history(id, biz, { studio: true });
    studio.history(id, items);
    return items.map(({ studioText, studioResult, ...item }) => item);
  });
  handle('conv:active', (id) => {
    engine.activeId = id;
    if (id) engine.markSeen(id);
    return studio.track(id);
  });
  // Files go by their path (prepare checks each one); a pasted picture comes as base64 and is saved first.
  handle('conv:send', async (payload) => {
    if (!BUSINESSES[payload?.biz] || typeof payload.text !== 'string') return { ok: false };
    const images = (Array.isArray(payload.images) ? payload.images : []).filter((i) => IMAGE_TYPES.has(i?.type) && typeof i.data === 'string').slice(0, FILES_MAX);
    const files = (Array.isArray(payload.files) ? payload.files : []).slice(0, FILES_MAX);
    if (!payload.text.trim() && !images.length && !files.length) return { ok: false };
    if (images.reduce((n, i) => n + i.data.length, 0) > MAX_IMAGE_BYTES) return { ok: false, note: 'Too many large pictures at once: send fewer, or drag them from the Finder.' };
    let picked;
    try {
      picked = await prepare({ text: payload.text.trim(), files, images });
    } catch (err) {
      log('attach.error', { name: err?.name });
      return { ok: false, note: err?.code === 'ENOSPC' ? `The attachments folder is full (${STORE_MAX / 2 ** 30} GB): nothing was sent. Older files in ~/HQ/_inbox/attachments need to go.` : 'The files could not be read: nothing was sent.' };
    }
    if (!picked.text) return { ok: false, note: 'The files are no longer where they were: nothing was sent.' };
    // auto is set by Automazioni only, never by the page.
    const res = engine.send({ id: payload.id, biz: payload.biz, text: picked.text, title: payload.title, images: picked.images, voice: Boolean(payload.voice), parent: typeof payload.parent === 'string' ? payload.parent : null, engine: ENGINES.includes(payload.engine) ? payload.engine : payload.id ? null : state.engine });
    if (!res.ok) return res;
    studio.track(res.id);
    return { ...res, files: picked.files, ...(picked.missing.length ? { missing: picked.missing } : {}) }; // what really went, pasted pictures included
  });
  handle('conv:stop', (id) => engine.stop(id));
  // "Continue on GLM / Claude" after a usage limit: the same chat picks the turn up on the other engine.
  handle('conv:continue', (payload) => (BUSINESSES[payload?.biz] && typeof payload.id === 'string' && ENGINES.includes(payload.engine) ? engine.continueOn(payload) : { ok: false }));
  handle('card:answer', (payload) => engine.answer(payload));
  handle('link:open', (url) => {
    let parsed;
    try { parsed = new URL(url); } catch { return; }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return shell.openExternal(parsed.href).catch((err) => log('link.open-error', { code: err?.code }));
  });
}

function buildMenu() {
  const send = (what) => () => emit('menu', what);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'HQ', submenu: [
      { role: 'about', label: 'About HQ' },
      { label: 'Doctor…', click: send('doctor') },
      { type: 'separator' },
      { role: 'hide', label: 'Hide HQ' },
      { role: 'hideOthers' },
      { type: 'separator' },
      { role: 'quit', label: 'Quit HQ' },
    ] },
    { label: 'File', submenu: [
      { label: 'New Chat', accelerator: 'CmdOrCtrl+N', click: send('new') },
      { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: send('new') },
      { label: 'New Terminal', accelerator: 'CmdOrCtrl+Shift+T', click: send('new-term') },
      { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: send('close-tab') },
      { type: 'separator' },
      { label: 'Next Tab', accelerator: 'Ctrl+Tab', click: send('next-tab') },
      { label: 'Previous Tab', accelerator: 'Ctrl+Shift+Tab', click: send('prev-tab') },
      { label: 'Home', accelerator: 'CmdOrCtrl+0', click: send('home') },
    ] },
    { role: 'editMenu' },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'togglefullscreen' }] },
  ]));
}

app.whenReady().then(() => {
  initLog(app.getPath('logs'));
  loadState(app.getPath('userData'));
  engineUsage(); // the first reading starts now, so the Plan panel has it by the first look
  // A quit or crash during transcription leaves the voice on disk: never keep it past a launch.
  fs.rm(path.join(app.getPath('userData'), 'audio-tmp'), { recursive: true, force: true }).catch(() => {});
  log('app.start', { version: app.getVersion(), packaged: app.isPackaged });
  app.setAboutPanelOptions({ applicationName: 'HQ', applicationVersion: app.getVersion(), version: '', credits: '', copyright: '' });
  initTts({ emit, cacheDir: path.join(app.getPath('userData'), 'models'), voice: () => state.ttsVoice });
  engine = new Engine({ emit, notify, isFocused, speak });
  initRoutines({ engine, emit, notifyPlain, doctorDeps });
  initPhone({ engine, emit, notifyPlain, activity: liveActivity, transcribe: (audio) => transcribe(audio, path.join(app.getPath('userData'), 'audio-tmp')), doctor: doctorNow, doctorFix: fixNow, local: () => latestLocal, refreshLocal });
  powerMonitor.on('resume', phoneReconnect);
  serveRenderer();
  lockDownWebContents();
  registerIpc();
  buildMenu();
  createWindow();
  setTimeout(() => engine.resumeInterrupted(), 60_000); // chats a crash or restart cut off mid-turn carry on
  if (!process.env.HQ_TEST_USERDATA) stopPerplexityHost = hostApp(); // launchd jobs reach the Perplexity app through HQ
  log('app.ready');
});

let stopPerplexityHost = null;
app.on('second-instance', showWindow);
app.on('activate', showWindow);
// Conversations keep running with the window closed, as on any Mac app.
app.on('window-all-closed', () => {});
app.on('before-quit', () => {
  studio.reset();
  stopPerplexityHost?.();
  termShutdown();
  pttCancel();
  stopSpeaking();
  engine?.shutdown();
  log('app.quit');
});
