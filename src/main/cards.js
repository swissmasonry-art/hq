// Turns a tool call into plain English: approval cards and activity chips.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = os.homedir();
const FULL_MAX = 20000;
const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const tilde = (p) => {
  const s = String(p ?? '');
  return s === home || s.startsWith(home + '/') ? `~${s.slice(home.length)}` : s;
};

// In Auto the engine decides alone, and it lets through what you ask for in words.
// So this lists what may pass: anything not named here stops at a card. Wrongly stopping costs one click.
const SAFE_TOOLS = new Set(["ToolSearch", "WebSearch", "mcp__hq__steps"]);
const READ_TOOLS = new Set(['Read', 'Glob', 'Grep']);
const EDIT_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
// sort, uniq, rg, find, sed, env and git are left out on purpose: each can write a file or run something.
const SAFE_COMMAND = /^(ls|pwd|cat|head|tail|wc|grep|date|which|du|df|stat)(\s|$)/;
// Quotes are banned too: one '' inside a word defeats any literal match.
const SHELL_TRICKS = /[;&|$<>`\\\n\r*?~(){}[\]!'"]|\.\.|(^|[\s=])\/|\.env\b/i;
// Connector actions that only read, by exact name. A word list always leaks: get_and_buy starts like a read.
const SAFE_ACTIONS = new Set([
  'get-collection', 'get-inventory-levels', 'get-order', 'get-product', 'get-shop-info', 'list-customers', 'list-orders', 'search_collections', 'search_products',
  'get_draft', 'get_message', 'get_thread', 'list_drafts', 'list_labels', 'search_threads',
  'get_file_metadata', 'list_recent_files', 'read_file_content', 'search_files',
]);
// In Auto it writes documents, not code: a script or a config edited now runs later, behind an innocent card.
const SAFE_EDIT = /\.(md|txt|csv|tsv|html|css|srt|vtt)$/i;
// Files that steer later sessions or hold private data. Case-insensitive: so is this disk.
const PRIVATE_PATH = /(^|\/)(\.claude|\.git|\.github|\.ssh|\.env[^/]*|\.npmrc|\.netrc|node_modules|claude(\.local)?\.md|agents\.md|memoria)(\/|$)/i;
const ROSE_DATA = /Application Support\/HQ\b/i;

const realPath = (p) => {
  try { return fs.realpathSync(p); } catch { return path.join(realPath(path.dirname(p)), path.basename(p)); }
};
const inside = (file, root) => {
  const target = realPath(path.resolve(root, String(file)));
  const base = realPath(root);
  return target === base || target.startsWith(base + path.sep);
};

// The disk folds letters a regex does not: the Kelvin sign opens a file named with k.
const plain = (p) => String(p).normalize('NFKC');

export function isRisky(name, input = {}, cwd = home) {
  if (SAFE_TOOLS.has(name)) return false;
  if (READ_TOOLS.has(name)) {
    const paths = [input.file_path, input.path, name === 'Glob' ? input.pattern : null].filter((p) => p != null);
    return paths.some((p) => PRIVATE_PATH.test(plain(p)) || !(inside(p, cwd) || inside(p, path.join(home, 'HQ'))));
  }
  if (EDIT_TOOLS.has(name)) {
    const p = input.file_path ?? input.notebook_path;
    return !p || PRIVATE_PATH.test(plain(p)) || !SAFE_EDIT.test(plain(p)) || !inside(p, cwd);
  }
  if (name === 'Bash') {
    const command = plain(input.command ?? '').trim();
    return !SAFE_COMMAND.test(command) || SHELL_TRICKS.test(command) || command.split(/\s+/).some((word) => PRIVATE_PATH.test(word));
  }
  const action = /^mcp__.+?__(.+)$/.exec(name)?.[1];
  if (action != null) return !SAFE_ACTIONS.has(action) || JSON.stringify(input).includes('://'); // a URL in the arguments is a way out for data
  return true;
}

// HQ's own file holds the phone pairing: the engine never needs it, in any mode.
export const touchesRoseData = (input = {}) => [input.command, input.file_path, input.path, input.notebook_path].some((v) => ROSE_DATA.test(String(v ?? '')));

// What the side panel needs to show a file chip.
export function chipFile(name, input = {}) {
  const file = input.file_path ?? input.notebook_path;
  if (!file) return {};
  const cut = (t) => String(t ?? '').slice(0, FULL_MAX);
  if (name === 'Edit') return { file, diff: { old: cut(input.old_string), next: cut(input.new_string) } };
  if (name === 'Write') return { file, diff: { old: '', next: cut(input.content) } };
  return { file };
}

export function mcpParts(name) {
  const m = /^mcp__(.+?)__(.+)$/.exec(name);
  if (!m) return null;
  const raw = m[1].replace(/^claude_ai_/i, '').replace(/^plugin_[^_]+_/i, '').replace(/^claude-in-chrome$/i, 'Chrome');
  const service = raw.split('_').filter(Boolean).join(' ').replace(/^./, (c) => c.toUpperCase());
  return { service, action: m[2].replace(/[_-]+/g, ' ') };
}

const full = (text) => {
  const t = String(text ?? '');
  return t.length > FULL_MAX ? `${t.slice(0, FULL_MAX)}\n… ${t.length - FULL_MAX} more characters` : t;
};

// file: always shown whole. detail: clamped in the card. full: what "Mostra tutto" opens, never summarised.
function fileCard(title, filePath, previewText, fullBody) {
  const p = String(filePath ?? '');
  return {
    title,
    file: path.basename(p),
    where: tilde(path.dirname(p)),
    preview: previewText,
    full: full(fullBody ? `${p}\n\n${fullBody}` : p),
  };
}

// what: only the description the engine itself gives, never made up here.
export function describeTool(name, input = {}, opts = {}) {
  const text = clip(opts.description || input.description, 240);
  const what = /^[~/]/.test(text) ? '' : text; // for files the engine sends the path here: that is Where, not a description
  const blocked = opts.blockedPath ? tilde(opts.blockedPath) : '';
  const card = cardFor(name, input, blocked);
  // A Bash card used to carry the description as preview: it is the What row now.
  return { ...card, what, preview: name === 'Bash' ? '' : card.preview };
}

function cardFor(name, input, blocked) {
  const mcp = mcpParts(name);
  if (mcp) {
    const args = Object.entries(input).slice(0, 3).map(([k, v]) => `${k}: ${clip(typeof v === 'string' ? v : JSON.stringify(v), 50)}`);
    return { title: `May I use ${mcp.service}: ${mcp.action}?`, detail: '', preview: clip(args.join(' · '), 220), full: full(JSON.stringify(input, null, 2)) };
  }
  switch (name) {
    case 'Write':
      return fileCard('May I save this file?', input.file_path, quote(input.content), input.content);
    case 'Edit':
      return fileCard('May I edit this file?', input.file_path, quote(input.new_string), `Before:\n${input.old_string ?? ''}\n\nAfter:\n${input.new_string ?? ''}`);
    case 'MultiEdit':
      return fileCard('May I edit this file?', input.file_path, quote(input.edits?.[0]?.new_string), (input.edits ?? []).map((e) => `Before:\n${e.old_string}\n\nAfter:\n${e.new_string}`).join('\n\n'));
    case 'NotebookEdit':
      return fileCard('May I edit this file?', input.notebook_path, quote(input.new_source), input.new_source);
    case 'Bash':
      return { title: 'May I run this command?', detail: full(input.command), command: full(input.command), where: blocked, preview: '', full: full(input.command) };
    case 'Read': case 'Glob': case 'Grep':
      return input.file_path
        ? fileCard('May I read this file?', input.file_path, '', '')
        : { title: 'May I read here?', detail: full(input.path || input.pattern), where: tilde(input.path || input.pattern), preview: '', full: full(input.path || input.pattern) };
    case 'WebFetch':
      return { title: 'May I open this page?', detail: full(input.url), where: full(input.url), preview: '', full: full(input.url) };
    case 'WebSearch':
      return { title: 'May I search the web?', detail: full(input.query), preview: '', full: full(input.query) };
    case 'Skill':
      return { title: `May I use the skill ${clip(input.skill, 60)}?`, detail: '', preview: clip(input.args, 200), full: full(input.args) };
    case 'Agent': case 'Task':
      return { title: 'May I put a helper to work?', detail: '', preview: '', full: full(input.prompt) };
    case 'ExitPlanMode':
      return { title: 'May I go ahead with the plan?', detail: '', preview: clip(input.plan, 220), full: full(input.plan) };
    default:
      return { title: 'May I use this tool?', detail: clip(name, 80), preview: '', full: full(JSON.stringify(input, null, 2)) };
  }
}

function quote(text) {
  const t = clip(text, 180);
  return t ? `“${t}”` : '';
}

export function chipFor(name, input = {}) {
  const mcp = mcpParts(name);
  if (mcp) return mcp.service;
  const file = (p) => path.basename(String(p ?? ''));
  switch (name) {
    case 'Read': return `Read ${file(input.file_path)}`;
    case 'Write': case 'Edit': case 'MultiEdit': return `Edited ${file(input.file_path)}`;
    case 'NotebookEdit': return `Edited ${file(input.notebook_path)}`;
    case 'Bash': return input.description ? `Command: ${clip(input.description, 60)}` : 'Command';
    case 'Skill': return clip(input.skill, 40) || 'Skill';
    case 'Grep': case 'Glob': return input.pattern ? `Searched files: ${clip(input.pattern, 40)}` : 'Searched files';
    case 'WebSearch': return input.query ? `Searched the web: ${clip(input.query, 50)}` : 'Searched the web';
    case 'WebFetch': return input.url ? `Searched the web: ${clip(String(input.url).replace(/^https?:\/\//, ''), 50)}` : 'Searched the web';
    case 'Agent': case 'Task': return input.description ? `Helper: ${clip(input.description, 50)}` : 'Helper';
    default: return null; // internal tools (to-do list, questions) stay quiet
  }
}

// The tool stream reports commands in flight. Recognize explicit launches without interpreting shell code.
const DELEGATES = {
  'glm-do': ['glm', 'GLM'], 'cx-do': ['codex', 'Codex'], 'gem-do': ['gemini', 'Gemini'], 'free-do': ['free', 'Free'], 'local-do': ['local', 'Local'],
  'claude': ['claude', 'Claude'], 'claude-glm': ['glm', 'GLM'], 'claude-free': ['free', 'Free'],
  'codex': ['codex', 'Codex'], 'agy': ['gemini', 'Gemini'],
  'codex-student': ['codex-student', 'Codex Student'], 'perplexity-computer': ['perplexity', 'Perplexity'],
};
const MODEL_HELP = Object.fromEntries([...Object.values(DELEGATES), ['api', 'Claude API'], ['openai-credit', 'OpenAI credit']]
  .map(([id, label]) => [id, [id, label]]));
const DELEGATE_ACTION = { 'codex-student': 'run', 'perplexity-computer': 'ask', codex: 'exec' };

const unquoteShell = (s) => {
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replaceAll("'\\''", "'");
  if (s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1).replace(/\\(["\\])/g, '$1');
  return s;
};

function shellLaunch(input) {
  const outer = String(input ?? '').trim().replace(/^(?:\S*\/)?(?:bash|zsh|sh)\s+-[lc]*c\s+/, '');
  const cmd = outer === String(input ?? '').trim() ? outer : unquoteShell(outer);
  // A token inside a quoted argument is never an executable, even if it follows a semicolon.
  const words = /'(?:[^']*)'|"(?:\\.|[^"\\])*"|&&|\|\||[;|&\n]|[^\s'";|&]+/g;
  let head = true;
  for (const token of cmd.matchAll(words)) {
    const value = token[0];
    if (/^(?:&&|\|\||[;|&\n])$/.test(value)) { head = true; continue; }
    if (value.startsWith('<<') || (head && value.startsWith('#'))) break; // do not read a heredoc or comment as commands
    if (!head) continue;
    const name = path.basename(unquoteShell(value));
    if (/^(?:exec|command|env|bash|zsh|sh|[A-Za-z_][A-Za-z_0-9]*=.*)$/.test(name) || /^[A-Za-z_][A-Za-z_0-9]*=/.test(value)) continue;
    head = false;
    let tail = cmd.slice(token.index + value.length).trimStart();
    if (name === 'model-help') {
      const target = tail.split(/\s/, 1)[0];
      if (Object.hasOwn(MODEL_HELP, target)) return { name, delegate: MODEL_HELP[target], tail: tail.slice(target.length).trimStart() };
    }
    if (!Object.hasOwn(DELEGATES, name)) continue;
    const action = DELEGATE_ACTION[name];
    if (action) {
      if (tail.split(/\s/, 1)[0] !== action) continue;
      tail = tail.slice(action.length).trimStart();
    } else if (!name.endsWith('-do')) {
      const print = /^(?:[^"';&|\n]*?\s)?(?:-p|--print)(?:\s+|=|$)/.exec(tail);
      if (!print) continue;
      tail = tail.slice(print[0].length);
    } else tail = tail.replace(/^--tools\s+/, '');
    return { name, tail };
  }
  return null;
}

export function delegateOf(name, input = {}) {
  if (name !== 'Bash') return null;
  const launch = shellLaunch(input.command);
  if (!launch) return null;
  const { tail, name: launcher } = launch;
  const here = /<<-?\s*['"]?(\w+)['"]?[^\n]*\n([\s\S]*?)\n\s*\1\b/.exec(tail);
  const quoted = /^"((?:[^"\\]|\\.)*)"|^'([^']*)'/.exec(tail);
  const raw = (/^("\$\(cat|<<)/.test(tail) && here ? here[2]
    : quoted ? quoted[1]?.replace(/\\(.)/g, '$1') ?? quoted[2] : tail.split(/(?:^|\s)--?\w|[;&|]/)[0]) ?? '';
  const [engine, label] = launch.delegate ?? DELEGATES[launcher];
  return { engine, label, task: clip(raw.split('\n').map((line) => line.trim()).find(Boolean), 90) };
}

function delegationStates({ engine, label, task = '' }) {
  const work = task || 'a task';
  return { wait: `${label} is working on: ${work}`, done: `${label} worked on: ${work}`,
    fail: `${label} did not finish: ${work}`, delegate: engine };
}

export function commandDelegateChip(command, done, failed, output = '') {
  const delegate = delegateOf('Bash', { command });
  if (!delegate) return null;
  const states = delegationStates(delegate);
  return { label: done ? (failed ? states.fail : states.done) : states.wait, waiting: !done, delegate: states.delegate,
    fail: states.fail, ...(done ? { failed: Boolean(failed), result: String(output ?? '').slice(0, 6000) } : {}) };
}

export function chipStates(name, input = {}) {
  if (name === 'mcp__rose__piano') return null; // shown as the step list, not as a line
  const d = delegateOf(name, input);
  if (d) return delegationStates(d);
  const done = chipFor(name, input);
  if (!done) return null;
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(name)) {
    const file = path.basename(String(input.file_path ?? input.notebook_path ?? ''));
    return { wait: `Waiting: ${file}`, done, fail: `Not edited ${file}` };
  }
  if (name === 'Bash') return { wait: done, done, fail: 'Command not run' };
  return { wait: done, done, fail: done };
}

// AskUserQuestion as a card: every option keeps its preview (the windows show it under the option).
const PREVIEW_MAX = 8000;
export function questionsOf(input) {
  return (input?.questions ?? []).map((q) => ({
    question: String(q.question ?? ''),
    header: q.header,
    multiSelect: Boolean(q.multiSelect),
    options: (q.options ?? []).map((o) => ({ label: o.label, description: o.description, ...(typeof o.preview === 'string' && o.preview ? { preview: o.preview.slice(0, PREVIEW_MAX) } : {}) })),
  }));
}

// For hq.log: how a question card was answered, as counts (the answers themselves are his words, never logged).
export const SKIPPED = 'skipped';
export function answerCounts(answers) {
  const values = Object.values(answers ?? {});
  return { answered: values.length, skipped: values.filter((v) => v === SKIPPED).length };
}
