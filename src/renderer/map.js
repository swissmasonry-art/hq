// The live map (2026-12-12: "visually see ... what's working ... where it's going ... how they all string
// together"): engines on the left, what each is running, the helpers those hand work to, and the rooms the work lands
// in, joined by links that flow in the engine's colour. Asks main (activity.js) every few seconds only while open.
import { hasPix, pix } from './pix.js';
import { CAST, castSprite, pickAct, roomSprite } from './sprites.js';

const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const NS = 'http://www.w3.org/2000/svg';
const ORDER = ['claude', 'glm', 'codex', 'codex-student', 'gemini', 'free', 'perplexity', 'local'];
const NAME = { claude: 'Claude', glm: 'GLM', codex: 'Codex', gemini: 'Gemini', free: 'Free', perplexity: 'Perplexity', local: 'Local', 'codex-student': 'Codex Student' };
const KIND = { chat: 'HQ chat', terminal: 'Terminal', skill: 'Skill run', scheduled: 'Scheduled', remote: 'Remote control', session: 'Session', launch: 'Session', helper: 'Helper', agent: 'Helper' };
const REFRESH_MS = 3000;
const fetchDesktop = () => window.rose.activity();

let panel = null;
let ctx = null;
let timer = 0;
let view = null;
let ro = null;
let shown = '';
let awake = true; // the window can be seen: polling stops while it cannot
let ticket = 0; // the newest poll; an older answer arriving late is dropped

export const isMapOpen = () => Boolean(panel && !panel.hidden);

// An engine's character in a state: work, wait, sleep (its engine is at its limit), or still on its idle.
// At work it plays a random act of its cast. Desktop rotates acts between updates.
const mascot = (engine, state, cls = 'map-pix') => {
  const c = CAST[engine];
  if (!c) return make('span', cls);
  const node = pix(state === 'work' ? pickAct(engine) : castSprite(engine, state), `${cls}${state === 'idle' ? '' : state === 'sleep' ? ' sleeping' : ' working'}`, state !== 'idle');
  node.dataset.engine = engine;
  return node;
};
function cycleWorkers() {
  for (const old of panel.querySelectorAll('svg.pix.working[data-engine]')) {
    const next = pix(pickAct(old.dataset.engine, old.dataset.pix), old.getAttribute('class').replace(/^pix\s*|\s*live\b/g, '').trim());
    next.dataset.engine = old.dataset.engine;
    old.replaceWith(next);
  }
}
// "1:02:03" or "12:34" (ps etime) -> "1 h 2 min" / "12 min"
function ran(etime) {
  const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(etime ?? '');
  if (!m) return '';
  const mins = (Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0)) * 60 + Number(m[3]);
  return mins < 1 ? 'just now' : mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60 ? `${mins % 60} min` : ''}`.trim();
}

function card(cls, engine, title, sub, key) {
  const n = make('div', `map-card ${cls}`);
  n.dataset.key = key;
  if (engine) { n.dataset.engine = engine; n.classList.add(`eng-${engine}`); }
  const text = make('div', 'map-text');
  text.append(make('b', '', title || 'Untitled'), ...(sub ? [make('small', '', sub)] : []));
  n.append(text);
  return n;
}

// The graph from activity nodes: engines -> roots -> helpers (child engines, subagents, workflows) -> rooms.
export function graphOf(v) {
  const nodes = v?.nodes ?? [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const rootOf = (n) => { let x = n; for (let i = 0; i < 8 && x.parent && byId.has(x.parent); i++) x = byId.get(x.parent); return x; };
  const roots = nodes.filter((n) => !n.parent || !byId.has(n.parent))
    .sort((a, b) => ORDER.indexOf(a.engine) - ORDER.indexOf(b.engine) || (a.kind === 'chat' ? -1 : 0) - (b.kind === 'chat' ? -1 : 0));
  const helpers = [];
  for (const r of roots) {
    const kids = nodes.filter((n) => n !== r && rootOf(n) === r);
    for (const k of kids) {
      const via = byId.get(k.parent); // Claude -> GLM -> Codex: the Codex card says it came through GLM
      const sub = [NAME[k.engine], via && via !== r ? `via ${NAME[via.engine]}` : null, ran(k.since)].filter(Boolean).join(' · ');
      helpers.push({ key: k.id, from: r.id, engine: k.engine, kind: 'engine', title: k.label || `${NAME[k.engine]} helper`, sub, room: k.room ?? r.room });
    }
    for (const x of [r, ...kids]) {
      for (const [i, h] of (x.helpers ?? []).entries()) helpers.push({ key: `${x.id}-h${i}`, from: r.id, engine: x.engine, kind: 'agent', title: h.label, sub: `Helper${h.model ? ` · ${String(h.model).replace(/^claude-/, '').replace(/-\d.*$/, '')}` : ''}`, room: r.room });
      for (const f of x.flows ?? []) helpers.push({ key: `${x.id}-${f.run}`, from: r.id, engine: x.engine, kind: 'flow', title: f.name, sub: `${f.live.length} working${f.done ? ` · ${f.done} done` : ''}`, phases: f.phases, live: f.live, room: r.room });
    }
  }
  const rooms = [];
  for (const x of [...roots, ...helpers]) if (x.room && !rooms.includes(x.room)) rooms.push(x.room);
  const busy = new Map(ORDER.map((e) => [e, 0]));
  for (const n of nodes) if (n.state !== 'open') busy.set(n.engine, (busy.get(n.engine) ?? 0) + 1);
  return { roots, helpers, rooms, busy };
}

function render() {
  if (!panel || panel.hidden) return;
  const phone = ctx.phone;
  const limits = phone ? ORDER.filter((e) => ctx.out?.(e)) : [];
  const sig = JSON.stringify(phone ? [view?.nodes, limits] : view, (k, x) => (k === 'at' ? undefined : k === 'since' ? ran(x) : x));
  if (sig === shown && panel.childElementCount) { if (!phone) cycleWorkers(); return; }
  shown = sig;
  const g = graphOf(view);
  const flows = g.helpers.filter((h) => h.kind === 'flow').length;
  const head = make('div', 'auto-head map-head');
  const title = make('div');
  const total = g.roots.length;
  title.append(make('h1', '', 'Live'), make('p', 'map-sub', total
    ? `${total} at work · ${g.helpers.length - flows} helper${g.helpers.length - flows === 1 ? '' : 's'}${flows || phone ? ` · ${flows} workflow${flows === 1 ? '' : 's'}` : ''}${!phone && view?.phone?.online ? ' · phone connected' : ''}`
    : phone ? (view ? '0 at work' : '') : 'Nothing is working right now.'));
  const close = make('button', 'auto-btn ghost', 'Close');
  close.type = 'button';
  close.addEventListener('click', closeMap);
  head.append(title, close);

  const stage = make('div', 'map-stage');
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'map-links');
  svg.setAttribute('aria-hidden', 'true');
  const cols = ['Engines', 'Working on', 'Handed to', 'Landing in'].map((t) => {
    const c = make('div', 'map-col');
    c.append(make('div', 'label', t));
    return c;
  });
  const links = []; // [fromKey, toKey, engine, faint]
  const blocks = new Map();
  const roomKey = (id, root) => phone ? `r-${root}-${id}` : `r-${id}`;
  const roomCard = (id, root) => {
    const name = ctx.bizName(id);
    const c = card('map-room', null, name, null, roomKey(id, root));
    const cls = phone ? 'map-pix' : 'map-pix room';
    const sprite = roomSprite(id, 'work');
    const mark = hasPix(sprite) ? pix(sprite, cls, true)
      : make('span', cls, phone ? name.split(/[\s-]+/).map((word) => word[0]).join('').slice(0, 2).toUpperCase() : null);
    mark.setAttribute('aria-hidden', 'true');
    c.prepend(mark);
    return c;
  };

  for (const e of ORDER) {
    const n = g.busy.get(e) ?? 0;
    if (!n && ctx.allowed && !ctx.allowed(e)) continue; // an engine this Mac was set up without, unless it is somehow at work
    const out = !n && (phone ? limits.includes(e) : ctx.out?.(e)); // at its limit: it sleeps until the window or the day resets
    const status = n ? `${n} at work` : out ? 'at its limit' : 'resting';
    const c = card('map-engine', e, NAME[e], status, `e-${e}`);
    if (phone) {
      c.title = `${NAME[e]} · ${status}`;
      c.querySelector('.map-text').classList.add('sr');
      if (n) {
        const badge = make('span', 'map-count', n);
        badge.setAttribute('aria-hidden', 'true');
        c.append(badge);
      }
    }
    c.prepend(mascot(e, n ? 'work' : out ? 'sleep' : 'idle', 'map-pix big'));
    c.classList.toggle('idle', !n);
    cols[0].append(c);
  }
  for (const r of g.roots) {
    const where = r.room ? ctx.bizName(r.room) : '';
    const c = card(`map-root kind-${r.kind}`, r.engine, r.label || KIND[r.kind] || 'Session', [KIND[r.kind] ?? 'Session', r.state === 'open' ? 'open' : null, where, ran(r.since)].filter(Boolean).join(' · '), r.id);
    c.prepend(mascot(r.engine, r.state === 'waiting' ? 'wait' : r.state === 'open' ? 'idle' : 'work'));
    if (r.state === 'waiting') c.append(make('em', 'map-wait', 'Waiting for you'));
    if (r.chat) {
      c.classList.add('go');
      c.tabIndex = 0;
      c.setAttribute('role', 'button');
      const open = () => { closeMap(); ctx.openConversation(r.chat, r.label, r.room); };
      c.addEventListener('click', open);
      c.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') open();
        else if (phone && ev.key === ' ') { ev.preventDefault(); open(); }
      });
    }
    if (phone) {
      const block = make('div', 'map-block');
      block.append(c);
      blocks.set(r.id, block);
      stage.append(block);
    } else cols[1].append(c);
    links.push([`e-${r.engine}`, r.id, r.engine]);
    // The work lands through its helpers when they work in the same room; a direct line would skip their column.
    if (r.room && !g.helpers.some((h) => h.from === r.id && h.room === r.room)) links.push([r.id, roomKey(r.room, r.id), r.engine, true]);
  }
  for (const h of g.helpers) {
    const c = card(`map-helper kind-${h.kind}`, h.engine, h.title, h.sub, h.key);
    if (h.kind === 'flow') {
      c.prepend(make('span', 'map-flow-mark'));
      const ph = make('div', 'map-phases');
      for (const [name, n] of Object.entries(h.phases ?? {})) {
        const chip = make('span', 'map-phase');
        chip.append(make('i'), `${name} ${n}`);
        ph.append(chip);
      }
      c.querySelector('.map-text').append(ph);
      c.title = h.live.map((a) => `${a.phase ? `${a.phase}: ` : ''}${a.label}`).join('\n');
    } else c.prepend(mascot(h.engine, 'work'));
    (phone ? blocks.get(h.from) : cols[2]).append(c);
    links.push([h.from, h.key, h.engine]);
    if (h.room) links.push([h.key, roomKey(h.room, h.from), h.engine, true]);
  }
  if (phone) {
    for (const r of g.roots) {
      const rooms = new Set([r.room, ...g.helpers.filter((h) => h.from === r.id).map((h) => h.room)].filter(Boolean));
      for (const id of rooms) blocks.get(r.id).append(roomCard(id, r.id));
    }
  } else {
    for (const id of g.rooms) cols[3].append(roomCard(id));
  }
  if (!g.roots.length && (!phone || view)) {
    const empty = make('div', 'map-empty');
    if (phone) {
      empty.textContent = 'Everyone is resting. Start a chat and it shows up here, live.';
      stage.append(empty);
    } else {
      const row = make('div', 'map-cast');
      for (const e of ORDER) if (!ctx.allowed || ctx.allowed(e)) row.append(mascot(e, 'idle', 'map-pix big'));
      empty.append(row, make('p', '', 'Everyone is resting. Start a chat, a workflow or a helper and it shows up here, live.'));
      cols[1].append(empty);
    }
  }
  if (phone) {
    cols[0].firstElementChild.remove();
    cols[0].classList.add('map-engines');
    stage.prepend(svg, cols[0]);
  } else {
    for (const c of cols.slice(2)) if (c.children.length === 1) c.append(make('div', 'map-none', '—'));
    stage.append(svg, ...cols);
  }
  const focused = panel.contains(document.activeElement) ? document.activeElement.closest('[data-key]')?.dataset.key : null;
  const closeFocused = phone && panel.contains(document.activeElement);
  panel.replaceChildren(head, stage);
  const keepFocus = focused ? stage.querySelector(`[data-key="${CSS.escape(focused)}"]`) : null;
  if (keepFocus) keepFocus.focus({ preventScroll: Boolean(phone) }); // a redraw keeps the card he tabbed to
  else if (closeFocused) close.focus({ preventScroll: true });
  // The links follow the cards: drawn once laid out, again whenever the panel changes size.
  const draw = () => drawLinks(stage, svg, links);
  requestAnimationFrame(draw);
  ro?.disconnect();
  ro = new ResizeObserver(draw);
  ro.observe(stage);
}

function drawLinks(stage, svg, links) {
  const box = stage.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  svg.setAttribute('width', String(box.width));
  svg.setAttribute('height', String(box.height));
  const at = new Map([...stage.querySelectorAll('[data-key]')].map((n) => [n.dataset.key, n.getBoundingClientRect()]));
  // A chat's line to its room skips the helpers' column: it threads through a gap between their cards, never across one.
  const mids = [...stage.querySelectorAll('.map-helper')].map((n) => n.getBoundingClientRect()).sort((p, q) => p.top - q.top);
  const gaps = mids.length ? [mids[0].top - 8, ...mids.slice(1).map((r, i) => (mids[i].bottom + r.top) / 2), mids.at(-1).bottom + 10].map((y) => y - box.top) : [];
  const curve = (x1, y1, x2, y2) => { const dx = Math.max(24, (x2 - x1) * 0.5); return `C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`; };
  svg.replaceChildren();
  for (const [from, to, engine, faint] of links) {
    const a = at.get(from), b = at.get(to);
    if (!a || !b) continue;
    const x1 = a.right - box.left, y1 = a.top + a.height / 2 - box.top;
    const x2 = b.left - box.left, y2 = b.top + b.height / 2 - box.top;
    let d = `M${x1} ${y1} ${curve(x1, y1, x2, y2)}`;
    if (mids.length && a.right < mids[0].left && b.left > mids[0].right) {
      const want = (y1 + y2) / 2;
      const gy = gaps.reduce((best, y) => (Math.abs(y - want) < Math.abs(best - want) ? y : best));
      const gx1 = mids[0].left - box.left - 6, gx2 = mids[0].right - box.left + 6;
      d = `M${x1} ${y1} ${curve(x1, y1, gx1, gy)} L${gx2} ${gy} ${curve(gx2, gy, x2, y2)}`;
    }
    if (b.top >= a.bottom && a.left < b.right && b.left < a.right) {
      const sx = a.left + a.width / 2 - box.left, sy = a.bottom - box.top;
      const tx = b.left + b.width / 2 - box.left, ty = b.top - box.top;
      const mid = (sy + ty) / 2;
      d = `M${sx} ${sy} C${sx} ${mid} ${tx} ${mid} ${tx} ${ty}`;
    }
    for (const cls of ['map-link', 'map-flow']) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', `${cls} eng-${engine ?? 'claude'}${faint ? ' faint' : ''}`);
      svg.append(p);
    }
  }
}

async function refresh() {
  clearTimeout(timer);
  timer = 0;
  if (!isMapOpen() || !awake) return;
  const mine = ++ticket;
  let got = view;
  try { got = await ctx.fetch(); } catch { /* keep the last view */ }
  if (mine !== ticket || !isMapOpen()) return; // a newer refresh (or a close) owns the panel now
  view = got;
  render();
  if (isMapOpen() && awake) timer = setTimeout(refresh, document.hidden ? REFRESH_MS * 5 : REFRESH_MS);
}

export function initMap(given) {
  ctx = { fetch: fetchDesktop, ...given };
  panel = given.panel ?? document.getElementById('mapPanel');
}
export function openMap() {
  panel.hidden = false;
  if (!view || ctx.phone) render();
  refresh();
}
export function closeMap() {
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  if (ctx.phone) ++ticket;
  clearTimeout(timer);
  timer = 0;
  ro?.disconnect();
  panel.replaceChildren(); // nothing keeps animating behind a closed panel
  ctx.onClose?.();
}
// The window hidden or nobody at the Mac: no polls until it can be seen again, then one at once.
export function mapAwake(on) {
  if (ctx.phone && awake === on) return;
  awake = on;
  if (!on && ctx.phone) ++ticket;
  if (!on) { clearTimeout(timer); timer = 0; } else if (isMapOpen()) refresh();
}
// A chat started or stopped: redraw now instead of at the next tick.
export function mapChanged() { if (isMapOpen()) refresh(); }
