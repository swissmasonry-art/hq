// Codex as a second engine: the official @openai/codex-sdk over the ChatGPT.app codex binary,
// on the ChatGPT-plan login and ~/.codex/config.toml (Sol at high, full access), so it behaves like `cx`.
// Sessions are Codex's own rollout files, read-only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Codex } from '@openai/codex-sdk';
import { CODEX_BIN, childEnv } from './env.js';
import { notHis, stripHandoff } from './handoff.js';
import { commandDelegateChip, delegateOf } from './cards.js';
import { splitAttached } from '../renderer/attachments.js';

const CODEX_HOMES = { seat1: path.join(os.homedir(), '.codex'), seat2: path.join(os.homedir(), '.codex-seat2') };
const HEAD_BYTES = 256 * 1024; // enough for the meta line and the first real message
const clients = new Map();
const metaCache = new Map(); // file -> { mtime, meta }

export function codexClient(seat = 'seat1') {
  if (!clients.has(seat)) clients.set(seat, new Codex({ codexPathOverride: CODEX_BIN, env: { ...childEnv(), CODEX_HOME: CODEX_HOMES[seat] } }));
  return clients.get(seat);
}

// 'full' keeps his config (danger-full-access, never ask); Cards keeps writes inside the folder.
// shortcut: the SDK has no approval callback, so Codex never shows cards; move to `codex app-server` for real cards.
export function threadOptions(cwd, mode, model = '') {
  const base = { workingDirectory: cwd, skipGitRepoCheck: true, ...(model ? { model } : {}) }; // '' = ~/.codex/config.toml (Sol)
  return mode === 'full' ? base : { ...base, sandboxMode: 'workspace-write', approvalPolicy: 'never' };
}

function rollouts(dir, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) rollouts(p, out);
    else if (e.name.startsWith('rollout-') && e.name.endsWith('.jsonl')) out.push(p);
  }
  return out;
}

const allRollouts = () => Object.values(CODEX_HOMES).flatMap((dir) => rollouts(path.join(dir, 'sessions')));

// A chat that came over from Claude Code carries a digest in front of its first message: that is not his text.
// Nor is the wrapper Codex puts around each picture sent with it (<image name=[Image #1] path="…"> … </image>).
const IMAGE_TAG = /^<\/?image\b[^>]*>$/;
const userText = (payload) => stripHandoff((payload?.content ?? []).filter((b) => b.type === 'input_text' && !IMAGE_TAG.test(b.text)).map((b) => b.text).join('\n')).trim();
// Codex puts its environment and AGENTS files in user messages too: those are not his words.
const isInjected = (text) => !text || notHis(text) || /^\s*(#\s*AGENTS|# Context from)/.test(text);

function readMeta(file) {
  const { mtimeMs } = fs.statSync(file);
  const hit = metaCache.get(file);
  if (hit?.mtime === mtimeMs) return hit.meta;
  const buf = Buffer.alloc(HEAD_BYTES);
  const fd = fs.openSync(file, 'r');
  let n;
  try { n = fs.readSync(fd, buf, 0, HEAD_BYTES, 0); } finally { fs.closeSync(fd); }
  let meta = null;
  let firstPrompt = '';
  for (const line of buf.toString('utf8', 0, n).split('\n')) {
    let row;
    try { row = JSON.parse(line); } catch { continue; } // the last line may be cut off
    if (row.type === 'session_meta') meta = row.payload;
    else if (!firstPrompt && row.type === 'response_item' && row.payload?.role === 'user') {
      const t = userText(row.payload);
      if (!isInjected(t)) firstPrompt = t;
    }
  }
  const out = meta ? { id: meta.id, cwd: meta.cwd, originator: meta.originator, firstPrompt, at: mtimeMs } : null;
  metaCache.set(file, { mtime: mtimeMs, meta: out });
  return out;
}

// Headless `codex exec` jobs (bin/ask, automation) are plumbing; ours are exec too, so they come in by id.
export function codexList(cwd, ownIds) {
  const out = [];
  for (const file of allRollouts()) {
    let m;
    try { m = readMeta(file); } catch { continue; }
    if (!m || m.cwd !== cwd) continue;
    if (m.originator === 'codex_exec' && !ownIds.has(m.id)) continue;
    out.push({ id: m.id, title: m.firstPrompt, at: m.at, file });
  }
  return out.sort((a, b) => b.at - a.at);
}

export function codexFile(threadId) {
  return allRollouts().find((f) => f.endsWith(`-${threadId}.jsonl`)) ?? null;
}

export function codexHistory(threadId) {
  const file = codexFile(threadId);
  if (!file) return [];
  const items = [];
  const helpers = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (row.type !== 'response_item') continue;
    const p = row.payload ?? {};
    const at = Date.parse(row.timestamp) || null;
    if (p.type === 'message' && p.role === 'user') {
      const t = userText(p);
      if (!isInjected(t)) items.push({ t: 'user', ...splitAttached(t), at });
    } else if (p.type === 'message' && p.role === 'assistant') {
      const t = (p.content ?? []).filter((b) => b.type === 'output_text').map((b) => b.text).join('\n').trim();
      if (t) items.push({ t: 'rose', text: t, at });
    } else if (p.type === 'function_call' || p.type === 'custom_tool_call' || p.type === 'local_shell_call') {
      let command;
      if (p.name === 'exec_command' || p.name === 'shell_command') {
        try {
          const args = JSON.parse(p.arguments);
          command = args.cmd ?? args.command;
        } catch { /* older or incomplete rollout */ }
      }
      const d = delegateOf('Bash', { command });
      if (d) {
        const item = { t: 'chip', label: `${d.label} helper call: ${d.task || 'a task'}`, delegate: d.engine, at };
        items.push(item);
        if (p.call_id) helpers.set(p.call_id, { item, command });
      } else items.push({ t: 'chip', label: p.name === 'apply_patch' ? 'Edited files' : 'Command', at });
    } else if (p.type === 'function_call_output' && helpers.has(p.call_id)) {
      const { item, command } = helpers.get(p.call_id);
      const exit = /^(?:Process exited with code|Exit code:)\s*(-?\d+)\b/m.exec(String(p.output ?? ''));
      if (exit) {
        const { label, result } = commandDelegateChip(command, true, Number(exit[1]) !== 0, p.output);
        Object.assign(item, { label, result });
      }
      helpers.delete(p.call_id);
    }
  }
  return items;
}

const short = (s, n = 60) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// One Codex item -> the chip the window already knows how to draw. null = no chip.
export function codexChip(item, done) {
  switch (item.type) {
    case 'command_execution': {
      const failed = Number.isInteger(item.exit_code) ? item.exit_code !== 0 : item.status === 'failed';
      const delegate = commandDelegateChip(item.command, done, failed, item.aggregated_output);
      if (delegate) return delegate;
      const cmd = short(String(item.command ?? '').replace(/^\/bin\/(ba|z)sh -lc /, ''));
      if (!done) return { label: `Command: ${cmd}`, waiting: true };
      return { label: item.exit_code === 0 || item.status === 'completed' ? `Command: ${cmd}` : `Command failed: ${cmd}`, waiting: false };
    }
    case 'file_change': {
      const files = (item.changes ?? []).map((c) => c.path);
      const file = files[0];
      return { label: files.length > 1 ? `Edited ${files.length} files` : `Edited ${path.basename(file ?? 'file')}`, waiting: !done, ...(file ? { file } : {}) };
    }
    case 'mcp_tool_call': return { label: `${item.server}: ${item.tool}`, waiting: !done };
    case 'web_search': return { label: `Searched: ${short(item.query)}`, waiting: !done };
    default: return null;
  }
}

// Images reach Codex as local files: written under the app's own folder, removed after the turn.
export function codexInput(text, images, dir) {
  if (!images.length) return { input: text, cleanup: () => {} };
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const staging = fs.mkdtempSync(path.join(dir, 'turn-'));
  const cleanup = () => fs.rmSync(staging, { recursive: true, force: true });
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
  try {
    const files = images.map((img, i) => {
      const p = path.join(staging, `${i}.${ext[img.type] ?? 'png'}`);
      fs.writeFileSync(p, Buffer.from(img.data, 'base64'), { mode: 0o600 });
      return { type: 'local_image', path: p };
    });
    return { input: [{ type: 'text', text }, ...files], cleanup };
  } catch (err) {
    cleanup();
    throw err;
  }
}

// The Codex models HQ offers beside "your config": the newest listed version of each family in Codex's own list
// (~/.codex/models_cache.json, refreshed by the CLI), frontier (astra) first. 2026-12-11: gpt-6.3-astra.
const SLUG = /^gpt-(\d+(?:\.\d+)*)-([a-z]+)$/;
const newer = (a, b) => { // [6, 3] beats [6, 2, 9]; [6, 1] beats [6]
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return false;
};
export function codexModels() {
  let models = [];
  try { models = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.codex/models_cache.json'), 'utf8')).models ?? []; } catch { return []; }
  const newest = new Map();
  for (const m of models) {
    const hit = m?.visibility === 'list' && SLUG.exec(m.slug ?? '');
    if (!hit) continue;
    const v = hit[1].split('.').map(Number);
    const cur = newest.get(hit[2]);
    if (!cur || newer(v, cur.v)) newest.set(hit[2], { v, slug: m.slug });
  }
  const order = ['astra', 'sol', 'terra', 'luna'];
  return [...newest.entries()].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)).map(([, x]) => x.slug);
}
