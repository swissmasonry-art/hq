// A pretend Mac for the phone page: it joins a local relay (wrangler dev) and answers like ROSE, with no engine and no tokens.
// node test/fake-mac.mjs [relay]   then open <relay>/#k=<SECRET> and type the PIN below.
import { keyOf, open, seal, tokenOf } from '../src/main/seal.js';

const RELAY = process.argv[2] ?? 'http://127.0.0.1:8787';
export const SECRET = 'fakefakefakefakefakefakefakefakefakefake123';
export const PIN = 'abcdefgh';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const now = Date.now();
const legacy = process.argv.includes('--legacy');
const lists = {
  nightlife: [{ id: A, biz: 'nightlife', title: 'Reel Halloween per i club', at: now - 6e5, state: 'stopped', engine: 'claude' }, { id: C, biz: 'nightlife', title: 'Email ad the owner sui contratti', at: now - 9e6, state: 'stopped' }],
  bakery: [{ id: B, biz: 'bakery', title: 'Traduzione sito in tedesco', at: now - 3e6, state: 'stopped', engine: 'codex' }],
};
const nodes = [
  {
    id: 'p101', parent: null, engine: 'claude', kind: 'chat', state: 'waiting', since: '07:45',
    label: lists.nightlife[0].title, chat: A, room: 'nightlife',
    helpers: [{ label: 'Review the opening', model: 'claude-sonnet-4' }],
    flows: [{ run: 'reel-1', name: 'Reel review', live: [{ label: 'Check the beats', phase: 'Review' }, { label: 'Select shots', phase: 'Edit' }], done: 1, phases: { Review: 1, Edit: 1 } }],
  },
  { id: 'p102', parent: 'p101', engine: 'glm', kind: 'helper', state: 'running', since: '02:10', label: 'glm-do · Check the script', room: 'nightlife' },
  { id: 'p103', parent: null, engine: 'codex', kind: 'chat', state: 'running', since: '03:36', label: lists.bakery[0].title, chat: B, room: 'bakery' },
];
const live = new Map(nodes.filter((n) => n.chat).map((n) => [n.chat, { id: n.chat, state: n.state, engine: n.engine }]));
let empty = false;
let cards = [{ cardId: 'k1', convId: A, kind: 'tool', title: 'Vuole modificare un file', what: 'Scrive lo script del reel', where: '~/Nightlife/reels', file: 'script.md', preview: 'Hook: il bar è pieno…' }];
const attention = () => ({ conversations: [...(cards.length ? [{ id: A, biz: 'nightlife', title: lists.nightlife[0].title, reason: 'Aspetta la tua approvazione' }] : []), { id: B, biz: 'bakery', title: lists.bakery[0].title, reason: 'Ha finito, da leggere' }], items: [], usage: { five: 0.12, week: 0.41 }, engines: { gemini: { until: (now + 3600e3) / 1000 } } });
const histories = {
  [A]: [{ t: 'user', text: 'Scrivi lo script per il reel di Halloween' }, { t: 'chip', label: 'Letto nightlife.md' }, { t: 'chip', label: 'Comando: Elenca i reel già fatti' }, { t: 'rose', text: 'Ho letto le regole del brand. Ti propongo **tre hook**:\n\n1. Il bar è pieno, tu no.\n2. Ordina dal telefono.\n3. Niente fila a mezzanotte.' }],
  [B]: [{ t: 'user', text: 'Traduci la home in tedesco' }, { t: 'rose', text: 'Fatto: la home è tradotta. Ho tenuto i nomi dei prodotti in inglese.' }],
  [C]: [{ t: 'user', text: 'Prepara la mail' }, { t: 'rose', text: 'Bozza pronta.' }],
};

const key = await keyOf(SECRET, PIN);
const seen = new Map();
const started = Date.now();
let ws;
const post = async (data) => ws.send(await seal(key, data, 'mac'));
const ev = (e, p) => post({ e, p });
const state = (id, status, engine = 'claude') => {
  const update = { id, state: status, engine };
  if (status === 'stopped') live.delete(id); else live.set(id, update);
  return ev('conv:state', update);
};
process.on('message', async (message) => {
  if (message !== 'rest') return;
  empty = true;
  for (const { id, engine } of live.values()) await state(id, 'stopped', engine);
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function fakeRun(id, text) {
  await state(id, 'running');
  await wait(500);
  for (const t of ['L’utente vuole ', 'una risposta breve. ', 'Prima controllo i file del business,\n', 'poi rispondo in italiano.']) { await ev('conv:think', { id, text: t }); await wait(250); }
  await ev('conv:todos', { id, todos: [{ content: 'Leggere le regole', status: 'completed' }, { content: 'Scrivere la risposta', status: 'in_progress' }] });
  await ev('conv:chip', { id, toolId: 't1', label: 'Letto now.md' });
  await wait(700);
  await ev('conv:chip-update', { id, toolId: 't1', label: 'Letto now.md' });
  await ev('conv:chip', { id, toolId: 't2', label: 'Comando: Controlla i reel di oggi' });
  await wait(900);
  await ev('conv:chip-update', { id, toolId: 't2', label: 'Comando: Controlla i reel di oggi' });
  await ev('conv:message-start', { id });
  const reply = `Ho capito: "${text.slice(0, 40)}". Ecco cosa ho trovato. Oggi sono usciti tre reel. Il migliore è quello delle 18.`;
  for (const w of reply.match(/.{1,12}/g)) { await ev('conv:delta', { id, text: w }); await wait(80); }
  await ev('conv:todos', { id, todos: [{ content: 'Leggere le regole', status: 'completed' }, { content: 'Scrivere la risposta', status: 'completed' }] });
  await ev('conv:run-end', { id, status: 'finita', note: null });
  await state(id, 'stopped');
}

const handlers = {
  snapshot: () => ({ businesses: [{ id: 'bakery', name: 'Bakery' }, { id: 'nightlife', name: 'Nightlife' }], business: 'nightlife', usage: attention().usage, attention: attention(), cards, live: legacy ? [] : [...live.values()], health: [], caps: legacy ? [] : ['live'] }),
  activity: () => ({ at: Date.now(), nodes: empty ? [] : nodes, phone: { on: true, online: true } }),
  attention,
  list: (biz) => ({ items: lists[biz] ?? [] }),
  history: (id) => histories[id] ?? [],
  seen: () => true,
  stop: () => true,
  answer: ({ cardId }) => { const c = cards.find((x) => x.cardId === cardId); cards = cards.filter((x) => x.cardId !== cardId); if (c) setTimeout(() => ev('card:gone', { cardId, convId: c.convId }), 50); return true; },
  send: ({ id, biz, text }) => { const nid = id ?? crypto.randomUUID(); if (!id) { lists[biz].unshift({ id: nid, biz, title: text.slice(0, 60), at: Date.now(), state: 'running' }); histories[nid] = []; } setTimeout(() => fakeRun(nid, text), 100); return { ok: true, id: nid }; },
  hear: ({ i, n, part }) => (i < n - 1 ? { ok: true, more: true } : { ok: true, text: `Prova a voce, ${Math.round((part.length * 3) / 4 / 32000)} secondi` }),
};

function connect() {
  tokenOf(SECRET).then((token) => {
    ws = new WebSocket(`${RELAY.replace(/^http/, 'ws')}/ws?role=mac&t=${token}`);
    ws.onopen = () => console.log(`fake mac online: ${RELAY}/#k=${SECRET}  PIN ${PIN}`);
    ws.onclose = () => setTimeout(connect, 1000);
    ws.onmessage = async ({ data }) => {
      if (data[0] === '{') return;
      let msg;
      try { msg = await open(key, data, 'phone', seen, started); } catch { ws.send('{"denied":1}'); return; }
      const fn = handlers[msg.m];
      if (!fn) return;
      console.log('call', msg.m);
      post({ id: msg.id, r: await fn(...(msg.a ?? [])) });
    };
  });
}
connect();
