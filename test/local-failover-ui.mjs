// End-to-end UI verification for first-class Local engine & visible multi-hop failover timeline
// across Desktop renderer and Phone PWA (fake Mac & local wrangler relay, zero tokens).
import assert from 'node:assert/strict';
import { chromium, devices, _electron as electron } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { keyOf, open, seal, tokenOf } from '../src/main/seal.js';

const RELAY_PORT = '8793';
const RELAY = `http://127.0.0.1:${RELAY_PORT}`;
const SECRET = 'localfailoverlocalfailoverlocalfailover1234';
const PIN = 'abcdefgh';
const CONV = '77777777-7777-4777-8777-777777777771';

const localSnap = {
  configured: true,
  ready: true,
  selected: { node: 'msi', label: 'MSI', role: 'lead', host: '100.\x366.20.1', model: 'freenet-msi:qwen3.6-35b-a3b', shortModel: 'Qwen3.6 35B', capability: 'tools', loaded: ['freenet-msi:qwen3.6-35b-a3b'] },
  nodes: [
    { node: 'msi', label: 'MSI', role: 'lead', host: '100.\x366.20.1', available: true, shortModel: 'Qwen3.6 35B', capability: 'tools', loaded: ['freenet-msi:qwen3.6-35b-a3b'], why: 'MSI (lead) ready' },
    { node: 'dell', label: 'Dell', role: 'recovery', host: '100.\x366.20.2', available: true, shortModel: 'Qwen3.5 4B', capability: 'tools', loaded: [], why: 'Dell (recovery) ready' },
    { node: 'mac', label: 'Mac', role: 'reserve', host: '127.0.0.1', available: true, shortModel: 'Qwen3.5 4B', capability: 'tools', loaded: [], why: 'Mac reserve ready' },
  ],
};

// 1. Phone UI verification via local wrangler relay
const relay = spawn('node_modules/.bin/wrangler', ['dev', '--port', RELAY_PORT, '--ip', '127.0.0.1'], { cwd: path.resolve('phone'), stdio: 'ignore', detached: true });
const stopRelay = () => { try { process.kill(-relay.pid, 'SIGTERM'); } catch {} };
process.on('exit', stopRelay);
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(RELAY)).ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 400));
}

const key = await keyOf(SECRET, PIN);
const ws = new WebSocket(`${RELAY.replace(/^http/, 'ws')}/ws?role=mac&t=${await tokenOf(SECRET)}`);
const post = async (data) => ws.send(await seal(key, data, 'mac'));
const ev = (e, p) => post({ e, p });

const lists = {
  home: [{ id: CONV, biz: 'home', title: 'Local & Failover UI', at: Date.now(), state: 'stopped', engine: 'claude' }],
};
const handlers = {
  snapshot: () => ({
    businesses: [{ id: 'home', name: 'Home' }],
    business: 'home',
    engine: 'claude',
    perm: 'full',
    usage: { five: 0.2, week: 0.3, weekResetsAt: Date.now() + 86400e3 },
    attention: { conversations: [], items: [], rooms: [], usage: {}, engines: {}, local: localSnap },
    local: localSnap,
    cards: [],
    live: [],
    health: [],
    caps: ['doctor', 'glm', 'gemini', 'perplexity', 'local', 'failover', 'items'],
  }),
  attention: () => ({ conversations: [], items: [], rooms: [], usage: {}, engines: {}, local: localSnap }),
  list: (biz) => ({ items: lists[biz] ?? [] }),
  history: () => [{ t: 'user', text: 'Run local failover UI test' }],
  seen: () => true,
  send: () => ({ ok: true, id: CONV }),
  continue: () => ({ ok: true }),
};

const seen = new Map();
const started = Date.now();
ws.onmessage = async ({ data }) => {
  if (typeof data === 'string' && data[0] === '{') return;
  let req;
  try { req = await open(key, data, 'phone', seen, started); } catch { return; }
  if (!req?.m) return;
  const fn = handlers[req.m];
  if (fn) await post({ id: req.id, r: await fn(...(req.a ?? [])) });
};
await new Promise((r, no) => { ws.onopen = r; ws.onerror = () => no(new Error('local relay failed')); });

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => { console.error('PHONE PAGEERROR:', e); pageErrors.push(String(e)); });
  page.on('console', (m) => { if (m.type() === 'error') console.error('PHONE CONSOLE:', m.text()); });

  await page.goto(`${RELAY}/#k=${SECRET}&p=${PIN}`, { waitUntil: 'load' });
  await page.waitForSelector('#enginePick [data-engine="local"]', { timeout: 15000 });

  // Pick first-class Local engine on new chat
  await page.locator('#enginePick [data-engine="local"]').click();
  await page.waitForFunction(() => document.documentElement.dataset.engine === 'local');
  await page.waitForFunction(() => document.getElementById('clawdCenter')?.dataset.pix === 'm-local');

  // Verify Local fleet appears in Plan panel
  await page.click('#menu');
  await page.waitForSelector('#plan');
  const planText = await page.locator('#plan').textContent();
  assert.match(planText, /Local fleet · MSI \(lead\) · Qwen3\.6 35B · tools/);

  // Open conversation & exercise visible multi-hop failover timeline + Local host info
  await page.locator(`#chats .row[data-conv="${CONV}"]`).click();
  await page.waitForSelector('#talk');
  await ev('conv:state', { id: CONV, state: 'running', engine: 'claude' });
  const chain1 = {
    id: 'chain-1',
    originalEngine: 'claude',
    hops: [
      { engine: 'claude', status: 'failed', reason: 'limite' },
      { engine: 'glm', status: 'switching' },
    ],
    completedCalls: 1,
    paused: null,
    finished: false,
    rundown: null,
  };
  await ev('conv:failover', { id: CONV, from: 'claude', to: 'glm', chain: chain1 });
  await ev('conv:run-end', { id: CONV, status: 'errore', note: 'Claude reached its limit. Continuing on GLM.', switchTo: 'glm', auto: true, intermediate: true, chain: chain1, anyRunning: true });
  // Ensure mascot NEVER flipped to oops during intermediate failover
  assert.equal(await page.locator('#engBadge.oops').count(), 0);
  await page.waitForSelector('.failover-timeline .failover-hop');

  // Final hop switches onto Local (MSI) and completes with ONE rundown
  await ev('conv:state', { id: CONV, state: 'running', engine: 'local' });
  await ev('conv:init', { id: CONV, engine: 'local', host: 'MSI', node: 'msi', role: 'lead', model: 'freenet-msi:qwen3.6-35b-a3b', capability: 'tools', label: 'MSI · Qwen3.6 · lead · tools', local: localSnap });
  const chainDone = {
    id: 'chain-1',
    originalEngine: 'claude',
    hops: [
      { engine: 'claude', status: 'failed', reason: 'limite' },
      { engine: 'glm', status: 'failed', reason: 'accesso' },
      { engine: 'local', host: 'MSI', model: 'Qwen3.6 35B', status: 'done' },
    ],
    completedCalls: 1,
    paused: null,
    finished: true,
    rundown: 'Failover rundown: Claude [limite] -> GLM [accesso] -> Local (MSI) [done] · 1 completed call preserved',
  };
  await ev('conv:failover', { id: CONV, from: 'glm', to: null, finished: true, rundown: chainDone.rundown, chain: chainDone });
  await ev('conv:run-end', { id: CONV, status: 'finita', rundown: chainDone.rundown, chain: chainDone, auto: false, intermediate: false, anyRunning: false });
  await ev('conv:state', { id: CONV, state: 'stopped', engine: 'local' });

  await page.waitForSelector('#talk .failover-rundown');
  const phoneTimeline = await page.locator('#talk .failover-timeline').textContent();
  assert.match(phoneTimeline, /Claude.*GLM.*Local \(MSI/);
  assert.match(phoneTimeline, /Failover rundown:.*1 completed call preserved/);
  assert.equal(await page.locator('#talk .failover-rundown').count(), 1, 'exactly one rundown card on phone');
  assert.match(await page.locator('#input').getAttribute('placeholder'), /MSI · Qwen3\.6/);

  // Ambiguous write pause rendering on phone
  const chainPaused = {
    id: 'chain-2',
    originalEngine: 'claude',
    hops: [{ engine: 'claude', status: 'paused', reason: 'temporaneo' }],
    completedCalls: 1,
    paused: { tool: 'Edit', label: 'Edit invoice.json', engine: 'claude', note: 'Paused before automatic switch: "Edit invoice.json" on Claude did not confirm completion.' },
    finished: true,
    rundown: 'Failover paused: Claude [paused] · 1 completed call preserved',
  };
  await ev('conv:failover', { id: CONV, from: 'claude', to: 'glm', paused: chainPaused.paused, finished: true, rundown: chainPaused.rundown, chain: chainPaused });
  await ev('conv:run-end', { id: CONV, status: 'errore', paused: chainPaused.paused, switchTo: 'glm', auto: false, intermediate: false, rundown: chainPaused.rundown, chain: chainPaused, anyRunning: false });
  await page.waitForSelector('#talk .failover-paused');
  assert.match(await page.locator('#talk .failover-paused').textContent(), /Paused before automatic switch.*Edit invoice\.json/);
  assert.deepEqual(pageErrors, []);
} finally {
  await browser.close().catch(() => {});
  ws.close();
  stopRelay();
}

// 2. Desktop Electron UI verification: Local pill, accent, effort host label, and visible failover timeline
const userData = (await import('./tmp.mjs')).userData();
const elec = await electron.launch({
  args: ['.'],
  env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, TMPDIR: process.env.TMPDIR },
});
try {
  const win = await elec.firstWindow();
  await win.waitForTimeout(1500);
  await win.waitForSelector('.engine[data-engine="local"]');
  const desk = await win.evaluate(async () => {
    const pill = document.querySelector(`.engine[data-engine="local"]`);
    pill.click();
    await new Promise((r) => setTimeout(r, 850));
    return {
      theme: document.documentElement.dataset.engine,
      checked: pill.getAttribute('aria-checked'),
      accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase(),
      effort: document.querySelector('.effort')?.textContent ?? '',
    };
  });
  assert.equal(desk.theme, 'local');
  assert.equal(desk.checked, 'true');
  assert.ok(['#f2b657', 'rgb(242, 182, 87)'].includes(desk.accent), `unexpected accent ${desk.accent}`);
  assert.match(desk.effort, /Local|MSI|Qwen/);

  // Verify real IPC preload -> renderer failover timeline & single rundown on Desktop
  const err = [];
  win.on('pageerror', (e) => err.push(String(e)));
  const desktopConv = 'desktop-failover-conv';
  await win.evaluate((id) => window.__rose.open(id, 'Desktop Failover'), desktopConv);
  const sendIpc = (ch, p) => elec.evaluate(({ BrowserWindow }, { ch, p }) => {
    BrowserWindow.getAllWindows()[0].webContents.send(ch, p);
  }, { ch, p });
  await sendIpc('conv:state', { id: desktopConv, biz: 'home', engine: 'claude', title: 'Desktop Failover', state: 'running', at: Date.now(), anyRunning: true });
  const deskChain = {
    id: 'dchain-1',
    originalEngine: 'claude',
    hops: [
      { engine: 'claude', status: 'failed', reason: 'limite' },
      { engine: 'glm', status: 'failed', reason: 'accesso' },
      { engine: 'local', host: 'MSI', model: 'Qwen3.6 35B', status: 'done' },
    ],
    completedCalls: 2,
    paused: null,
    finished: true,
    rundown: 'Failover rundown: Claude [limite] -> GLM [accesso] -> Local (MSI) [done] · 2 completed calls preserved',
  };
  await sendIpc('conv:failover', { id: desktopConv, from: 'glm', to: null, finished: true, rundown: deskChain.rundown, chain: deskChain });
  await sendIpc('conv:run-end', { id: desktopConv, status: 'finita', rundown: deskChain.rundown, chain: deskChain, auto: false, intermediate: false, anyRunning: false });
  await win.waitForSelector('.failover-timeline .failover-rundown');
  const timelineTxt = await win.locator('.failover-timeline').textContent();
  assert.match(timelineTxt, /Claude.*GLM.*Local \(MSI/);
  assert.match(timelineTxt, /2 completed calls preserved/);
  assert.equal(await win.locator('.failover-rundown').count(), 1);
  assert.deepEqual(err, []);
} finally {
  await elec.close().catch(() => {});
  fs.rmSync(userData, { recursive: true, force: true });
}

console.log('local & multi-hop UI tests ok');
