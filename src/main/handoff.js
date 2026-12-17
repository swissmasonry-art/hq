// Moving a chat between engines. Claude, Free and GLM share one Claude Code session, so a switch among them resumes
// it as it is. Codex and Gemini each keep their own thread: crossing between these families hands the new side a
// digest of what happened elsewhere, the way bin/baton does between the terminals. Pure functions: the engine reads
// the sessions, these shape them.

export const FAMILY = (e) => (['codex', 'gemini', 'perplexity', 'local'].includes(e) ? e : 'claude');
export const ENGINE_NAMES = { claude: 'Claude', free: 'Free', glm: 'GLM', codex: 'Codex', gemini: 'Gemini', perplexity: 'Perplexity', local: 'Local' };

const PRIVATE_CONTEXT_RE = /(?:Continuing from|~\/HQ\/|\/Users\/|tool_result|tool_use|\b(?:diff --git|@@ -\d+,\d+|\+\+\+ b\/|traceback|exception)\b|\b(?:invoice|estimate|customer)\b)/i;

export function isPrivateContext({ biz = null, text = '', items = [], segments = [], images = [], privateFree = false, hadTools = false } = {}) {
  if (privateFree) return { private: true, why: 'private chat' };
  if (hadTools) return { private: true, why: 'tool outputs present' };
  if (Array.isArray(items) && items.some((it) => it?.type === 'tool' || it?.chip || it?.kind === 'tool')) {
    return { private: true, why: 'tool outputs in conversation' };
  }
  if (Array.isArray(images) && images.length > 0) return { private: true, why: 'attachments present' };
  if (Array.isArray(segments) && segments.length > 0) return { private: true, why: 'prior engine context present' };
  if (biz && biz !== 'home') return { private: true, why: `private room (${biz})` };
  if (text && PRIVATE_CONTEXT_RE.test(String(text))) return { private: true, why: 'copied workspace/tool context' };
  return { private: false, why: 'unprivileged prompt' };
}
const name = (e) => ENGINE_NAMES[e] ?? 'Claude';

// The chat's engines in order: [{ engine, at }]. Chats from before this have none: their one engine is the first.
export function withSegment(run, engine, at) {
  const segs = run?.segments?.length ? run.segments : run?.engine ? [{ engine: run.engine, at: 0 }] : [];
  return segs.at(-1)?.engine === engine ? segs : [...segs, { engine, at }];
}

// Where the handoff to `family` starts: right after it last held the chat (it never did: from the beginning).
export function handoffSince(segments, family) {
  let since = 0;
  segments.forEach((s, i) => { if (FAMILY(s.engine) === family) since = segments[i + 1]?.at ?? Infinity; });
  return since;
}

const OPEN = '<hq-handoff';
const CLOSE = '</hq-handoff>';
const clip = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const DIGEST_MAX = 10000;

// What the other side did, for the first message on this side: the exchanges (newest kept when long), files, open task.
export function digestOf(items, from, since = 0) {
  const lines = [];
  const files = new Set();
  const attached = new Set();
  let ask = '';
  let at = 0;
  for (const it of items) {
    at = it.at ?? at; // a row without a time belongs with the row before it
    if (at < since) continue;
    if (it.t === 'user') {
      const mine = (it.files ?? []).map((f) => f.path);
      mine.forEach((p) => attached.add(p));
      lines.push(`User: ${clip(it.text || `sent ${mine.length} file(s)`, 1200)}`);
      ask = it.text || mine.join(', ');
    }
    else if (it.t === 'rose') lines.push(`${name(it.by ?? from)}: ${clip(it.text, 1200)}`); // by: rows merged from several engines
    else if (it.t === 'chip' && it.file) files.add(it.file);
  }
  if (!lines.length) return '';
  const kept = [];
  let size = 0;
  for (const line of lines.reverse()) {
    if (size + line.length > DIGEST_MAX && kept.length) break;
    kept.unshift(line);
    size += line.length + 1;
  }
  return [
    `${OPEN} from="${name(from)}">`,
    `This chat continues here from ${name(from)}. What happened there${kept.length < lines.length ? ' (latest part)' : ''}, oldest first:`,
    '',
    ...kept,
    '',
    ...(files.size ? [`Files touched: ${[...files].slice(-30).join(', ')}`] : []),
    ...(attached.size ? [`Files he attached (on disk, open them as needed): ${[...attached].slice(-20).join(', ')}`] : []),
    ...(ask ? [`Open task: ${clip(ask, 600)}`] : []),
    CLOSE,
    '',
    '',
  ].join('\n');
}

// His message without the digest in front of it (the digest is for the engine, not the chat).
export const stripHandoff = (text) => String(text ?? '').replace(/^\s*<hq-handoff[^>]*>[\s\S]*?<\/hq-handoff>\s*/, '');

// Not his words: what the CLI adds around a turn (its own notes, slash commands, task notifications, Codex's picture
// wrappers) and HQ's own markers open with a tag and close with one too, or are the one tag. A message of his that begins with a tag (a snippet, then his
// question) goes on after it, so it stays in the chat (2026-12-12; three weeks of sessions: 548 such openings, all
// of them the CLI's).
export const notHis = (text) => /^\s*<[\w:.-]+(?:\s[^<>]*)?>(?:[\s\S]*>\s*)?$/.test(text) || /^\s*<\/[\w:.-]+>\s*$/.test(text) || /^Caveat: The messages below/.test(text);

// The message that picks a turn up on the other plan after a usage limit (hidden from the chat: it starts with "<").
// The request rides along: an engine that failed before it saved his message (a signed-out agy or Codex) leaves no
// "request above" for the next one to find (2026-12-01).
export const continueText = (from, request = '', completedCalls = []) => {
  const doneNote = completedCalls?.length
    ? `\nCompleted calls already finished cleanly (preserve these results; do not repeat side effects unless needed): ${completedCalls.map((c) => `${c.name}${c.label ? ` (${c.label})` : ''}`).join(', ')}.`
    : '';
  return `<hq-continue>${name(from)} stopped before it finished (a usage limit, a sign-in or switched off). Pick up the last request and finish it.${doneNote}${request ? `\nThe request:\n${request}` : ''}</hq-continue>`;
};

// One history from the Claude session and the Codex thread, in time order, with a divider where the engine changed.
export function mergeHistory(lists, segments = []) {
  const rows = [];
  lists.forEach((list, src) => {
    let at = 0;
    list.forEach((it, i) => { at = it.at ?? at; rows.push({ it, at, src, i }); });
  });
  segments.slice(1).forEach((s, i) => rows.push({ it: { t: 'divider', engine: s.engine, from: segments[i].engine, at: s.at }, at: s.at, src: -1, i }));
  rows.sort((a, b) => a.at - b.at || a.src - b.src || a.i - b.i);
  return rows.map((r) => r.it);
}
