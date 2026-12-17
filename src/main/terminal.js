// Terminal tabs: a real login shell (zsh -il, so nvm, aliases, cx and claude-free are all there) in a PTY,
// with claude / claude-free / cx / claude-glm / agy (Gemini) / nothing typed into it. Everything the terminal does works here as is:
// the TUI, slash commands, mods, statusline. Bytes go straight to xterm.js in the window; nothing is logged.
import os from 'node:os';
import pty from '@lydell/node-pty';
import { childEnv } from './env.js';
import { log } from './log.js';

// claude-glm keeps the Z.ai key inside core/glm.py; agy runs on his Google sign-in, never the free Gemini API key (like gem-do).
const COMMANDS = { claude: 'claude', free: 'claude-free .', codex: 'cx', glm: '~/claude-os-v2/bin/claude-glm .', gemini: 'env -u GEMINI_API_KEY -u GOOGLE_API_KEY -u GOOGLE_GENAI_USE_VERTEXAI agy', shell: '' };
const MAX_TERMS = 12;
const terms = new Map(); // id -> { p, cwd, kind, buffer }
const SCROLLBACK_BYTES = 200_000; // replayed when the window reopens a tab

export function termOpen({ id, cwd, kind }, emit) {
  if (terms.has(id)) return { ok: true, replay: terms.get(id).buffer };
  if (terms.size >= MAX_TERMS || !Object.hasOwn(COMMANDS, kind)) return { ok: false };
  const p = pty.spawn('/bin/zsh', ['-il'], {
    name: 'xterm-256color',
    cols: 100,
    rows: 30,
    cwd: cwd || os.homedir(),
    env: { ...childEnv(), TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'HQ' },
  });
  const t = { p, cwd, kind, buffer: '' };
  terms.set(id, t);
  p.onData((data) => {
    t.buffer = (t.buffer + data).slice(-SCROLLBACK_BYTES);
    emit('term:data', { id, data });
  });
  p.onExit(({ exitCode }) => {
    terms.delete(id);
    emit('term:exit', { id, code: exitCode });
    log('term.exit', { kind, code: exitCode });
  });
  if (COMMANDS[kind]) p.write(`${COMMANDS[kind]}\r`);
  log('term.open', { kind });
  return { ok: true, replay: '' };
}

export function termInput(id, data) {
  if (typeof data === 'string') terms.get(id)?.p.write(data);
}

export function termResize(id, cols, rows) {
  if (Number.isInteger(cols) && Number.isInteger(rows) && cols > 1 && rows > 1) terms.get(id)?.p.resize(Math.min(cols, 500), Math.min(rows, 200));
}

export function termClose(id) {
  const t = terms.get(id);
  if (!t) return;
  terms.delete(id);
  t.p.kill();
}

export const termList = () => [...terms.entries()].map(([id, t]) => ({ id, kind: t.kind }));

export function termShutdown() {
  for (const t of terms.values()) t.p.kill();
  terms.clear();
}
