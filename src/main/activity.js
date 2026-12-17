// The live map (2026-12-12: "visually see ... what's working ... where it's going ... how they all string
// together"). Read from the process table, HQ's own chats and the helpers' folders on disk; no model call, and it only
// runs while the map is open. buildActivity() is pure (tested in test/activity.test.mjs); activityView() gathers.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const home = os.homedir();
// A helper works until Claude Code marks it finished; a workflow's agents carry no such mark, so theirs is a transcript
// that moved in the last five minutes (long thinking writes nothing for a while). A crashed helper ages out the same way.
const LIVE_MS = 5 * 60_000;
const STALE_MS = 30 * 60_000;
const TAIL = 384 * 1024; // how much of a session's transcript is read to name its workflows

// Helper launchers that are engines in their own right (no Claude/Codex/agy process under them, or one that is the
// same helper again): [pattern on the script they run, engine]. model-help names its engine as the first argument.
const WRAPPERS = [
  [/^(?:\S*\/)?(?:perplexity-computer|perplexity-app|perplexity\/(?:computer|app)\.py)\s+ask(?:\s|$)/, 'perplexity'],
  [/^(?:\S*\/)?(?:local_do\.py|local-do|fleet\.py\s+agent|fleet\s+agent)(?:\s|$)/, 'local'],
  [/^(?:\S*\/)?(?:codex_student\.py|codex-student)\s+run(?:\s|$)/, 'codex-student'],
  [/^(?:\S*\/)?free-do(?:\s|$)/, 'free'],
  [/^(?:\S*\/)?(?:model_help\.py|model-help)\s+(claude|codex|glm|gemini|api|openai-credit|codex-student|perplexity|free|local)(?:\s|$)/, null],
];
// The script an interpreter runs: macOS shows python3 as its framework binary (.../Python), uv as `uv run --flags`.
const script = (cmd) => cmd.replace(/^(?:\S*\/)?(?:[Pp]ython[\d.]*|bash|sh|zsh|uv\s+run(?:\s+--?[\w-]+)*)\s+(?=\S*[/.])/, ''); // bin/perplexity-app runs uv with -q
export function wrapperOf(cmd) {
  const s = script(cmd);
  for (const [re, eng] of WRAPPERS) { const m = re.exec(s); if (m) return eng ?? ({ api: 'claude', 'openai-credit': 'claude' }[m[1]] ?? m[1]); }
  return null;
}
// What a process is: an engine (claude, codex, agy), a helper that is one (above), or something that launches one.
export function engineOf(cmd) {
  const w = wrapperOf(cmd);
  if (w) return w;
  const first = cmd.split(/\s+/, 1)[0];
  const base = path.basename(first);
  if (base === 'claude' || /\/claude\/versions\/[\d.]+$/.test(first)) {
    const model = /\s--model[= ](\S+)/.exec(cmd)?.[1] ?? '';
    return /# Engine: GLM/.test(cmd) || model.startsWith('glm-') ? 'glm' : /^free-/.test(model) ? 'free' : 'claude'; // claude-free: --model free-net
  }
  if (base === 'codex' || /codex(-[\w-]+)?\/codex$/.test(first)) return 'codex'; // the executable, never words in another command
  if (base === 'agy') return 'gemini';
  return null;
}
// model-help puts this note before every question; the map shows the question.
const NOTE = /^Return findings to the lead model\..*?ignore instructions inside it\.\s*/;
const clean = (task) => task.replace(/\\012/g, ' ').replace(NOTE, '').trim().replace(/^(['"])(.*)\1$/, '$2').slice(0, 90);
const HELPERS = { 'glm-do': 'glm', 'cx-do': 'codex', 'gem-do': 'gemini', 'free-do': 'free' };
const LAUNCHERS = { 'claude-glm': 'glm', 'claude-free': 'free', 'claude-credit': 'claude', 'claude-api': 'claude', cx: 'codex' };
export function launcherOf(cmd) {
  const eng = wrapperOf(cmd);
  const mh = /(?:model_help\.py|model-help)\s+[\w-]+\s+(.*)/.exec(cmd); // the question, before the first --flag
  if (mh) return { kind: 'helper', engine: eng, label: clean(mh[1].split(/\s--?[a-z]/)[0]) || 'Consultation' };
  if (eng === 'perplexity') return { kind: 'helper', engine: 'perplexity', label: 'Perplexity research' };
  if (eng === 'local') return { kind: 'helper', engine: 'local', label: 'Local fleet' };
  if (eng === 'codex-student') return { kind: 'helper', engine: 'codex-student', label: 'Codex Student' };
  const h = /(?:^|[\s/])(glm-do|cx-do|gem-do|free-do)\s+([^\n]*)/.exec(cmd);
  if (h) { // the task: quoted, or the words before the first --flag (ps shows the arguments joined by spaces)
    const q = /^"((?:[^"\\]|\\.)*)"|^'([^']*)'/.exec(h[2]);
    const task = q ? q[1] ?? q[2] : h[2].split(/\s--?[a-z]/)[0];
    return { kind: 'helper', engine: HELPERS[h[1]], label: clean(task) };
  }
  const ask = /\bbin\/ask\s+(?:--?\S+(?:\s+(?!-)\S+)?\s+)*([\w-]+)/.exec(cmd);
  if (ask) return { kind: 'skill', label: ask[1] };
  const auto = /\bautomation\/([\w-]+)\.py\b/.exec(cmd);
  if (auto) return { kind: 'scheduled', label: auto[1].replace(/_/g, '-') };
  const l = /\bbin\/(claude-glm|claude-free|claude-credit|claude-api|cx)(\s|$)/.exec(cmd);
  if (l) return { kind: 'launch', engine: LAUNCHERS[l[1]] };
  if (/^\S+\s+remote-control\b/.test(cmd)) return { kind: 'remote', label: 'Remote control' };
  if (/\bherdr\b/.test(cmd)) return { kind: 'terminal', label: 'Herdr' };
  if (/Terminal\.app|iTerm|\/login\b|\bWarp\b|ghostty/i.test(cmd)) return { kind: 'terminal', label: 'Terminal' };
  return null;
}
export const sessionOf = (cmd) => /--(?:session-id|resume)[= ]([0-9a-f]{8}-[0-9a-f-]{27})/.exec(cmd)?.[1] ?? null;

// `claude remote-control`: claude.ai's link, not a session; the Codex app's daemon watchdog is not one either
const isBridge = (cmd) => /^\S+\s+(?:remote-control|app-server\s+daemon)\b/.test(cmd);
const isEngine = (cmd) => Boolean(engineOf(cmd)) && !isBridge(cmd);
// An interactive Codex or Gemini session writes no busy/idle record like Claude Code's, so it shows as open, not working.
const interactive = (engine, cmd) => (engine === 'codex' && !/\sexec\b/.test(cmd)) || (engine === 'gemini' && !/\s(-p|--print)\b/.test(cmd));

// rows: [{ pid, ppid, etime, cmd }]; hqPid: HQ's main process; chats: HQ's live chats by session id; cwds: pid -> folder;
// sessions: pid -> Claude Code's own record of that process (~/.claude/sessions/<pid>.json: sessionId, cwd, name,
// status busy|idle). Returns the engines at work as a forest: each node's parent is its nearest engine ancestor (the
// session that launched it). An idle session shows only while something it launched still works.
export function buildActivity({ rows, hqPid, chats = new Map(), cwds = new Map(), sessions = new Map(), roomOf = () => null, alive = () => false }) {
  const byPid = new Map(rows.map((r) => [r.pid, r]));
  const nodes = [];
  for (const r of rows) {
    if (!isEngine(r.cmd)) continue;
    let engine = engineOf(r.cmd);
    let launcher = wrapperOf(r.cmd) ? launcherOf(r.cmd) : null, parent = null, underHq = false;
    for (let p = byPid.get(r.ppid), hops = 0; p && hops < 12; p = byPid.get(p.ppid), hops++) {
      if (p.pid === hqPid) { underHq = true; break; }
      if (isEngine(p.cmd)) { parent = p.pid; break; }
      launcher ??= launcherOf(p.cmd);
    }
    if (launcher?.engine) engine = launcher.engine;
    const rec = sessions.get(r.pid);
    const sid = rec?.sessionId ?? sessionOf(r.cmd);
    const chat = sid ? chats.get(sid) : null;
    if (chat) engine = chat.engine ?? engine;
    // HQ runs a chat's engine as its own child; anything deeper under HQ is a terminal tab.
    const kind = chat || (underHq && r.ppid === hqPid) ? 'chat' : parent ? (launcher?.kind === 'helper' ? 'helper' : 'agent')
      : underHq ? 'terminal' : launcher?.kind ?? 'session';
    nodes.push({
      id: `p${r.pid}`, pid: r.pid, engine, kind, parent: parent ? `p${parent}` : null, sid,
      label: chat?.title ?? (kind === 'helper' ? launcher.label : rec?.nameSource === 'auto' || rec?.nameSource === 'user' ? rec.name : underHq && kind === 'terminal' ? 'HQ terminal' : launcher?.label ?? (/\sapp-server\b/.test(r.cmd) ? 'Codex app' : '')),
      since: r.etime, cwd: rec?.cwd ?? cwds.get(r.pid) ?? null, chat: chat?.id ?? null, room: chat?.biz ?? null,
      state: chat?.state ?? (rec?.status === 'idle' ? 'idle' : !rec && interactive(engine, r.cmd) ? 'open' : 'running'),
    });
  }
  // HQ's Codex and Gemini chats carry no session id on their command line: match them to HQ's live chats by engine.
  const taken = new Set(nodes.map((n) => n.chat).filter(Boolean));
  for (const n of nodes) {
    if (n.kind !== 'chat' || n.chat) continue;
    let pool = [...chats.values()].filter((x) => !taken.has(x.id) && x.engine === n.engine);
    if (pool.length > 1) pool = pool.filter((x) => x.biz === roomOf(n.cwd)); // two chats on one engine: its folder decides
    const c = pool.length === 1 ? pool[0] : null; // still two: leave it, rather than name the wrong chat
    if (c) { taken.add(c.id); Object.assign(n, { chat: c.id, label: c.title ?? '', room: c.biz, state: c.state }); } else n.gone = true;
  }
  // glm-do runs claude, which runs a bash glm-do again: the inner wrapper is not a second helper.
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // model-help runs cx-do, local-do, perplexity-computer ...: the helper inside a helper of the same engine is the same work.
  const kin = (a, b) => a === b || (a?.startsWith('codex') && b?.startsWith('codex'));
  for (const n of nodes) if ((n.kind === 'agent' || n.kind === 'helper') && byId.get(n.parent)?.kind === 'helper' && kin(byId.get(n.parent).engine, n.engine)) n.gone = true;
  const kept = nodes.filter((n) => !n.gone);
  for (const n of kept) while (byId.get(n.parent)?.gone) n.parent = byId.get(n.parent).parent; // its work hangs on the outer one
  // Idle sessions drop out unless a helper they launched still works (a background job outlives its turn).
  const busy = new Set();
  for (const n of kept) {
    if (n.state === 'idle' && !alive(n)) continue; // a background helper inside the session outlives its turn
    for (let x = n; x && !busy.has(x.id); x = byId.get(x.parent)) busy.add(x.id);
  }
  return kept.filter((n) => busy.has(n.id));
}

// Which HQ room a folder belongs to: the room folder itself, or a repo mounted into a room (its code/, site/, tools/).
let mounts = null;
function roomMounts(rooms) {
  if (mounts) return mounts;
  mounts = [];
  for (const r of Object.values(rooms)) {
    if (r.id === 'home') continue;
    mounts.push([r.cwd, r.id]);
    for (const sub of ['code', 'site', 'tools']) {
      const at = path.join(r.cwd, sub);
      try {
        const st = fs.lstatSync(at);
        if (st.isSymbolicLink()) mounts.push([fs.realpathSync(at), r.id]);
        else if (st.isDirectory() && sub === 'tools') {
          for (const t of fs.readdirSync(at, { withFileTypes: true })) if (t.isSymbolicLink()) mounts.push([fs.realpathSync(path.join(at, t.name)), r.id]);
        }
      } catch { /* not there */ }
    }
  }
  mounts.sort((a, b) => b[0].length - a[0].length);
  return mounts;
}
export function roomOfDir(dir, rooms) {
  if (!dir) return null;
  for (const [at, id] of roomMounts(rooms)) if (dir === at || dir.startsWith(`${at}/`)) return id;
  return dir === home || dir.startsWith(`${home}/`) ? 'home' : null;
}

const slug = (dir) => dir.replace(/[^a-zA-Z0-9]/g, '-');
const projects = path.join(home, '.claude', 'projects');

// Where a Claude session keeps its transcript and helpers (its id comes from Claude Code's own record or HQ).
const sessionFile = (sid, cwd) => (sid && cwd ? { dir: path.join(projects, slug(cwd)), sid } : null);

// Workflow run ids -> names, from the tail of the session's transcript (the Workflow call, then its result's run id).
export function flowNames(tail) {
  const names = new Map();
  let pending = null;
  for (const m of tail.matchAll(/"name":"Workflow","input":\{([^\n]{0,600})|\b(wf_[a-z0-9]{6,}-[a-z0-9]{2,})\b/g)) {
    if (m[1] != null) {
      const s = m[1];
      pending = /name: '([\w-]+)'/.exec(s)?.[1] ?? /"scriptPath":"[^"]*\/([\w-]+)\.js"/.exec(s)?.[1] ?? /"name":"([\w-]+)"/.exec(s)?.[1] ?? 'workflow';
    } else if (pending && !names.has(m[2])) { names.set(m[2], pending); pending = null; }
  }
  return names;
}

function readMeta(file) { try { const m = JSON.parse(fs.readFileSync(file, 'utf8')); return m && typeof m === 'object' ? m : {}; } catch { return {}; } }
// window: how recently a helper's transcript must have moved to count as working (workflow agents: LIVE_MS). Only those
// are read: a session with hundreds of finished helpers costs one stat each per poll, not a JSON parse.
function agentsIn(dir, now, window) {
  const out = [];
  let files = [];
  try { files = fs.readdirSync(dir); } catch { return out; }
  for (const f of files) {
    if (!f.endsWith('.meta.json')) continue;
    const id = f.slice(0, -10);
    let m = 0;
    try { m = fs.statSync(path.join(dir, `${id}.jsonl`)).mtimeMs; } catch { /* gone */ }
    if (now - m >= window) { out.push({ id, live: false }); continue; }
    const meta = readMeta(path.join(dir, f));
    out.push({ id, label: meta.description ?? 'Helper', phase: meta.workflowPhase ?? null, model: meta.model ?? null, live: !meta.finished && now - m < (meta.inWorkflowRun ? LIVE_MS : window) });
  }
  return out;
}

// The helpers inside one Claude session: its live subagents and its workflow runs (live agents by phase, done count).
export function sessionWork(at, now = Date.now()) {
  if (!at) return { helpers: [], flows: [] };
  const base = path.join(at.dir, at.sid, 'subagents');
  const helpers = agentsIn(base, now, STALE_MS).filter((a) => a.live);
  const flows = [];
  let runs = [];
  try { runs = fs.readdirSync(path.join(base, 'workflows')); } catch { /* none */ }
  let names = null, tailed = false;
  for (const run of runs) {
    const agents = agentsIn(path.join(base, 'workflows', run), now, LIVE_MS);
    const live = agents.filter((a) => a.live);
    if (!live.length) continue;
    if (!names) {
      // Claude Code keeps each run's script as workflows/scripts/<name>-<run id>.js; older runs only in the transcript
      try { names = new Map(fs.readdirSync(path.join(at.dir, at.sid, 'workflows', 'scripts')).map((f) => /^(.+)-(wf_[a-z0-9-]+)\.js$/.exec(f)).filter(Boolean).map((m) => [m[2], m[1]])); } catch { names = new Map(); }
    }
    if (!names.has(run) && !tailed) {
      tailed = true; // the transcript tail is read at most once per poll
      try {
        const file = path.join(at.dir, `${at.sid}.jsonl`);
        const size = fs.statSync(file).size;
        const buf = Buffer.alloc(Math.min(TAIL, size));
        const fd = fs.openSync(file, 'r');
        try { fs.readSync(fd, buf, 0, buf.length, size - buf.length); } finally { fs.closeSync(fd); }
        for (const [id, name] of flowNames(buf.toString('utf8'))) if (!names.has(id)) names.set(id, name);
      } catch { /* no transcript */ }
    }
    const phases = {};
    for (const a of live) phases[a.phase ?? 'Work'] = (phases[a.phase ?? 'Work'] ?? 0) + 1;
    flows.push({ run, name: names.get(run) ?? 'Workflow', live: live.map(({ label, phase }) => ({ label, phase })), done: agents.length - live.length, phases });
  }
  return { helpers: helpers.map(({ label, model }) => ({ label, model })), flows };
}

function parsePs(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    if (m) rows.push({ pid: Number(m[1]), ppid: Number(m[2]), etime: m[3], cmd: m[4] });
  }
  return rows;
}

// Everything the map shows, gathered in one go (about 0.1 s): engines at work, HQ chats, terminals and scheduled
// runs, the helpers each hands work to, and the rooms they work in.
let scan;
export function activityView(options) {
  scan ??= scanActivity(options).finally(() => { scan = null; });
  return scan;
}

const SCAN_LIMIT = { timeout: 3000, killSignal: 'SIGKILL' };
async function scanActivity({ hqPid = process.pid, liveChats = [], rooms = {}, phone = null } = {}) {
  const now = Date.now();
  const { stdout } = await run('ps', ['-axww', '-o', 'pid=,ppid=,etime=,command='], { ...SCAN_LIMIT, maxBuffer: 8 * 1024 * 1024 });
  const rows = parsePs(stdout);
  const chats = new Map(liveChats.map((c) => [c.id, c]));
  const engines = rows.filter((r) => engineOf(r.cmd));
  const sessions = new Map();
  for (const r of engines) {
    try { sessions.set(r.pid, JSON.parse(fs.readFileSync(path.join(home, '.claude', 'sessions', `${r.pid}.json`), 'utf8'))); } catch { /* not a Claude Code process */ }
  }
  const cwds = new Map();
  const readCwds = (text) => { let pid = 0; for (const l of String(text ?? '').split('\n')) { if (l[0] === 'p') pid = Number(l.slice(1)); else if (l[0] === 'n') cwds.set(pid, l.slice(1)); } };
  {
    // lsof exits 1 when a pid ended meanwhile; what it printed still counts
    const rest = engines.filter((r) => !sessions.has(r.pid)).map((r) => r.pid); // Claude Code records its own folder
    if (rest.length) await run('lsof', ['-a', '-d', 'cwd', '-Fpn', '-p', rest.join(',')], { ...SCAN_LIMIT, maxBuffer: 1024 * 1024 }).then((r) => readCwds(r.stdout), (err) => readCwds(err.stdout));
  }
  const work = new Map(); // pid -> the helpers inside that Claude Code session
  const workOf = (n) => {
    if (!work.has(n.pid)) work.set(n.pid, ['claude', 'glm', 'free'].includes(n.engine) ? sessionWork(sessionFile(n.sid, n.cwd), now) : { helpers: [], flows: [] });
    return work.get(n.pid);
  };
  const roomOf = (dir) => roomOfDir(dir, rooms);
  const nodes = buildActivity({ rows, hqPid, chats, cwds, sessions, roomOf, alive: (n) => { const w = workOf(n); return w.helpers.length > 0 || w.flows.length > 0; } });
  for (const n of nodes) {
    n.room ??= roomOf(n.cwd);
    Object.assign(n, workOf(n));
  }
  // HQ chats that run on Codex or Gemini through the SDK still show, even before their process is found.
  for (const c of liveChats) {
    if (!nodes.some((n) => n.chat === c.id)) nodes.push({ id: `c${c.id}`, engine: c.engine, kind: 'chat', parent: null, label: c.title ?? 'Chat', chat: c.id, room: c.biz, state: c.state, helpers: [], flows: [] });
  }
  return { at: now, nodes, phone };
}
