// Terminal tabs in the window: one xterm.js per tab, fed by the PTY in the main process (terminal.js).
// Styles need 'unsafe-inline' in the page's CSP: xterm's DOM renderer writes its theme into a <style>.
import { Terminal } from './vendor/xterm.mjs';
import { FitAddon } from './vendor/addon-fit.mjs';

const THEME = {
  background: '#07080a', foreground: '#ECECF1', cursor: '#E8383F', cursorAccent: '#07080a',
  selectionBackground: 'rgba(232, 56, 63, .32)',
  black: '#1B1C21', red: '#E8383F', green: '#7FD6A8', yellow: '#F2C14E', blue: '#8FB4FF', magenta: '#D58CF0', cyan: '#7FD3E0', white: '#D8D9E0',
  brightBlack: '#5A5B66', brightRed: '#FF5A60', brightGreen: '#9BE8BF', brightYellow: '#FFD77A', brightBlue: '#AFC9FF', brightMagenta: '#E4AEF7', brightCyan: '#A3E6F0', brightWhite: '#FFFFFF',
};
// Each engine's tab keeps its own cursor and selection colour; Claude, Free and Shell keep HQ red.
const KIND_THEME = {
  codex: { cursor: '#8FB4FF', selectionBackground: 'rgba(143, 180, 255, .32)' },
  glm: { cursor: '#66D6CF', selectionBackground: 'rgba(102, 214, 207, .32)' },
  gemini: { cursor: '#B18CFF', selectionBackground: 'rgba(177, 140, 255, .32)' },
};
const views = new Map(); // id -> { term, fit, el }
let host = null;
let activeId = null;

window.rose.on('term:data', ({ id, data }) => views.get(id)?.term.write(data));
window.rose.on('term:exit', ({ id }) => views.get(id)?.term.write('\r\n\x1b[2m[process ended: close this tab, or open a new terminal]\x1b[0m\r\n'));

function fitActive() {
  const v = views.get(activeId);
  if (!v || v.el.hidden) return;
  try { v.fit.fit(); } catch { /* hidden or zero size */ }
  window.rose.termResize(activeId, v.term.cols, v.term.rows);
}
addEventListener('resize', () => requestAnimationFrame(fitActive));

export async function showTerminal({ id, kind, biz }) {
  host ??= document.getElementById('termHost');
  for (const [other, v] of views) v.el.hidden = other !== id;
  activeId = id;
  let v = views.get(id);
  if (!v) {
    const el = document.createElement('div');
    el.className = 'term-pane';
    host.append(el);
    const term = new Terminal({ fontFamily: "'DM Mono', Menlo, monospace", fontSize: 13, lineHeight: 1.25, cursorBlink: true, allowTransparency: false, scrollback: 5000, theme: { ...THEME, ...KIND_THEME[kind] }, macOptionIsMeta: true });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    term.onData((data) => window.rose.termInput(id, data));
    v = { term, fit, el };
    views.set(id, v);
    const res = await window.rose.termOpen({ id, kind, biz });
    if (!res?.ok) term.write('\x1b[31mCould not open a terminal (12 at most).\x1b[0m\r\n');
    else if (res.replay) term.write(res.replay);
  }
  requestAnimationFrame(() => { fitActive(); v.term.focus(); });
}

export function closeTerminal(id) {
  const v = views.get(id);
  if (v) { v.term.dispose(); v.el.remove(); views.delete(id); }
  window.rose.termClose(id);
}

export const isTerminalOpen = (id) => views.has(id);
