// Gemini as the fifth engine: Google's models (agy picks Gemini 4 Hydrogen at high unless state/models.json
// gemini.model names one) on Google AI Pro through the Antigravity CLI, the same door as bin/gem-do.
// One `agy -p --output-format stream-json` process per turn, resumed by its conversation id: like Codex, Gemini keeps
// its own thread, and a switch to or from it carries a digest (handoff.js). agy reads the rooms' AGENTS.md itself.
// Its saved conversations are read-only here: ~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { splitAttached } from '../renderer/attachments.js';
import { notHis, stripHandoff } from './handoff.js';
import { commandDelegateChip } from './cards.js';

const BRAIN = path.join(os.homedir(), '.gemini/antigravity-cli/brain');

// The first message of a thread says where it runs; agy has its own system prompt and HQ cannot append to it.
const PERSONA_OPEN = '<hq-engine>';
const PERSONA_CLOSE = '</hq-engine>';
export const geminiPersona = () => [
  PERSONA_OPEN,
  'You are Gemini (Google), running inside HQ, the user\'s own window onto his Mac (Mac app and phone page). Replies render as Markdown in a chat view; some are read aloud. Never address the user by name.',
  'House rules: ~/.claude/CLAUDE.md and ~/HQ/CLAUDE.md (folders first: work and files live in ~/HQ rooms; open the room\'s CLAUDE.md and follow its route). They say "Claude": read that as whichever engine runs, you included.',
  PERSONA_CLOSE,
  '',
  '',
].join('\n');
const stripPersona = (t) => String(t ?? '').replace(/^\s*<hq-engine>[\s\S]*?<\/hq-engine>\s*/, '');

// Full access = his terminal (auto-approve everything, like gem-do). Cards and Auto keep the shell restricted.
// shortcut: print mode has no approval callback, so Gemini never shows cards; `agy acp` would give real ones.
export function geminiArgs({ prompt, conversation, mode, model }) {
  return [
    ...(model ? ['--model', model] : []),
    ...(conversation ? ['--conversation', conversation] : []),
    ...(mode === 'full' ? [] : ['--sandbox']),
    '--dangerously-skip-permissions', '--disable-slash-commands', '--output-format', 'stream-json', '-p', prompt,
  ];
}

// One turn: every stdout line is one JSON event for onEvent; anything else (a sign-in prompt, a crash) is kept as the
// error text. Resolves { code, tail } once the process is gone; an abort ends it (TERM, then KILL).
export function geminiRun({ bin, args, cwd, env, signal }, onEvent) {
  return new Promise((resolve) => {
    let tail = '';
    const keep = (s) => { tail = (tail + s).slice(-2000); };
    let child;
    try {
      // its own process group, so a stop also ends the commands agy started (bin/gem-do does the same)
      child = spawn(bin, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    } catch (err) {
      resolve({ code: -1, tail: String(err?.message ?? err) });
      return;
    }
    const group = (sig) => { try { return process.kill(-child.pid, sig); } catch { return false; } };
    let escalation;
    const kill = () => {
      if (group('SIGTERM')) escalation = setTimeout(() => group('SIGKILL'), 3000).unref();
    };
    if (signal?.aborted) kill(); else signal?.addEventListener('abort', kill, { once: true });
    child.stderr.on('data', (b) => keep(String(b)));
    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      let ev;
      try { ev = JSON.parse(line); } catch { keep(`${line}\n`); return; }
      try { onEvent(ev); } catch { /* a bad event must not kill the turn */ }
    });
    child.on('error', (err) => keep(String(err?.message ?? err)));
    child.on('close', (code) => {
      signal?.removeEventListener('abort', kill);
      if (escalation && !group(0)) clearTimeout(escalation);
      resolve({ code: code ?? -1, tail });
    });
  });
}

const short = (s, n = 60) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const unquote = (v) => { const s = String(v ?? ''); try { return s.startsWith('"') ? JSON.parse(s) : s; } catch { return s; } };
const fileOf = (p) => unquote(p?.Path ?? p?.TargetFile ?? p?.AbsolutePath ?? p?.path ?? p?.file_path ?? '');
const EDITS = /^(write_file|edit_file|write_to_file|replace_file_content|multi_replace_file_content|sed_file|notebook_edit)$/;

// One agy tool step -> the chip the window already draws. null = no chip (its own step list goes to the plan view).
// The stream names tools write_file, edit_file, read_file...; the saved transcript keeps write_to_file, view_file...
export function geminiChip(name, params = {}, done = false, output = '') {
  const p = params ?? {};
  if (/^(update_steps|manage_task|finish|wait|wait_5_seconds|ask_question|ask_permission|ask_custom_permission|list_permissions)$/.test(name)) return null;
  if (name === 'run_command') {
    const cmd = unquote(p.CommandLine ?? p.command);
    const failed = done && /Command exited with code (?!0\b)\d+/.test(String(output ?? ''));
    return commandDelegateChip(cmd, done, failed, output) ?? { label: failed ? `Command failed: ${short(cmd)}` : `Command: ${short(cmd)}`, waiting: !done };
  }
  if (EDITS.test(name)) {
    const file = fileOf(p);
    return { label: done ? `Edited ${path.basename(file || 'file')}` : `Waiting: ${path.basename(file || 'file')}`, waiting: !done, ...(file ? { file } : {}), edit: true };
  }
  if (/^(read_file|view_file)$/.test(name)) return { label: `Read ${path.basename(fileOf(p) || 'a file')}`, waiting: !done };
  if (/^(list_dir|find_by_name|grep_search)$/.test(name)) return { label: p.query || p.Query ? `Searched: ${short(unquote(p.query ?? p.Query))}` : 'Looked through files', waiting: !done };
  if (name === 'search_web') return { label: `Searched the web: ${short(unquote(p.query ?? p.Query), 50)}`, waiting: !done };
  if (name === 'read_url_content') return { label: `Read ${short(unquote(p.Url ?? p.url).replace(/^https?:\/\//, ''), 50)}`, waiting: !done };
  if (name === 'call_mcp_tool') return { label: `${unquote(p.ServerName ?? p.server ?? 'connector')}: ${unquote(p.ToolName ?? p.tool ?? 'tool')}`, waiting: !done };
  if (name === 'generate_image') return { label: 'Made an image', waiting: !done };
  if (/subagent/.test(name)) return { label: 'Helper', waiting: !done };
  if (/^browser_|_browser_|browser$/.test(name)) return { label: 'Used the browser', waiting: !done };
  return { label: short(String(name).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())), waiting: !done };
}

// agy's own step list -> the window's plan view.
export const geminiTodos = (steps) => (steps ?? []).map((s) => ({ content: String(s.title ?? s.text ?? ''), status: s.status === 'done' || s.status === 'completed' ? 'completed' : s.status === 'in_progress' ? 'in_progress' : 'pending' }));

export const geminiTranscript = (id, dir = BRAIN) => path.join(dir, id, '.system_generated/logs/transcript.jsonl');

// His words without agy's wrapper, the HQ persona or a digest.
const requestOf = (content) => {
  const m = /<USER_REQUEST>\n?([\s\S]*?)\n?<\/USER_REQUEST>/.exec(String(content ?? ''));
  return stripHandoff(stripPersona(m ? m[1] : '')).trim();
};

// The saved conversation, read-only, as the window's history rows.
export function geminiHistory(id, dir = BRAIN) {
  let text = '';
  try { text = fs.readFileSync(geminiTranscript(id, dir), 'utf8'); } catch { return []; }
  const items = [];
  for (const line of text.split('\n')) {
    let row;
    try { row = JSON.parse(line); } catch { continue; } // the last line may be cut off mid-write
    const at = Date.parse(row.created_at) || null;
    if (row.type === 'USER_INPUT') {
      const t = requestOf(row.content);
      if (t && !notHis(t)) items.push({ t: 'user', ...splitAttached(t), at }); // "<hq-continue>" is HQ's, not his
    } else if (row.type === 'PLANNER_RESPONSE') {
      if (String(row.content ?? '').trim()) items.push({ t: 'rose', text: String(row.content).trim(), at });
      for (const call of row.tool_calls ?? []) {
        const chip = geminiChip(call.name, Object.fromEntries(Object.entries(call.args ?? {}).map(([k, v]) => [k, unquote(v)])), true);
        if (chip) items.push({ t: 'chip', label: chip.label, at, ...(chip.file ? { file: chip.file } : {}), ...(chip.delegate ? { delegate: chip.delegate } : {}) });
      }
    }
  }
  return items;
}
