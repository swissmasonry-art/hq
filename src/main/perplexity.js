// The account-backed Computer adapter. Only a user-marked public question crosses this boundary.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { childEnv, OS_ROOT } from './env.js';
import { log } from './log.js';

const cli = path.join(OS_ROOT, 'bin/perplexity-computer');
const appCli = path.join(OS_ROOT, 'bin/perplexity-app');
const PURPOSES = new Set(['personal', 'school', 'business']);
// search and research are the Mac app's Pro Search and Deep research: on the plan, no credits.
const APP_MODES = new Set(['search', 'research']);
const MODES = new Set(['light', 'standard', 'high', 'ultra', ...APP_MODES]);
// Tasks the app's Search and Deep research can answer; code and files need Computer's sandbox.
const APP_TASKS = { auto: 'search', lookup: 'search', study: 'search', synthesis: 'research' };
// The account adapter's own signals for code and file work (core/perplexity_routing.py SIGNALS "code", "artifact").
const COMPUTER_WORK = [
  /\b(?:write|debug|fix|refactor|review)\b.{0,60}\b(?:code|script|function|bug|stack trace|regex|sql query)\b/is,
  /\b(?:create|build|generate|produce|export)\b.{0,100}\b(?:csv|xlsx|spreadsheet|pdf|slide deck|chart|dataset|report file|app prototype)\b/is,
];
const EFFORTS = new Set(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
const TASKS = new Set(['auto', 'lookup', 'study', 'technical', 'synthesis', 'audit', 'artifact']);
const HQ_EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
const TOKEN = /^[\w.:-]+$/;
const THREAD_AGE = 23 * 60 * 60 * 1000;
// Who can check a Computer answer: the HQ engines plus the account routes /local knows (api = claude-api).
export const VERIFIERS = ['claude', 'codex', 'glm', 'gemini', 'free', 'local', 'api', 'openai-credit', 'codex-student'];
const USAGE = 'Use /public [personal|school|business] [--task lookup|study|technical|synthesis|audit|artifact] [--mode search|research (the Mac app, no credits) | --mode light|standard|high|ultra | --model ID --effort LEVEL] [--verify ENGINE] then the task: code, files, analysis or research.';

export function publicResearch(message, biz) {
  const mark = /^\/public(?:\s+|$)/i.exec(String(message ?? '').trim());
  if (!mark) return null;
  let question = message.trim().slice(mark[0].length).trim();
  const first = question.split(/\s+/, 1)[0];
  const purpose = PURPOSES.has(first) ? first : biz === 'home' ? 'personal' : 'business';
  if (PURPOSES.has(first)) question = question.slice(first.length).trimStart();
  const options = {};
  while (question.startsWith('--')) {
    const [flag, value] = question.split(/\s+/, 2);
    const key = flag.slice(2);
    if (!['mode', 'model', 'effort', 'verify', 'task'].includes(key) || key in options || !TOKEN.test(value ?? '')) {
      return { error: USAGE };
    }
    options[key] = value;
    question = question.slice(flag.length).trimStart().slice(value.length).trimStart();
  }
  if (!question || options.mode && (options.model || options.effort || !MODES.has(options.mode)) ||
      APP_MODES.has(options.mode) && options.task && !Object.hasOwn(APP_TASKS, options.task) ||
      options.effort && !EFFORTS.has(options.effort) || options.task && !TASKS.has(options.task) || options.verify && !VERIFIERS.includes(options.verify)) {
    return { error: USAGE };
  }
  return { question, purpose, ...options };
}

const LOCAL_ENGINES = new Set(['claude', 'codex', 'glm', 'gemini', 'free', 'local']);
const DELEGATES = {
  'codex-student': 'bin/codex-student',
  'claude-api': 'bin/api-credit and bin/ask --engine api',
  api: 'bin/api-credit and bin/ask --engine api',
  'openai-credit': 'the OpenAI credit route in core/claude_chain.py',
  'codex-seat1': 'the Codex CLI with CODEX_HOME set to ~/.codex and API key variables unset',
  'codex-seat2': 'the Codex CLI with CODEX_HOME set to ~/.codex-seat2 and API key variables unset',
  'gemini-api': 'bin/gemini and its available quota',
};

export function localRequest(text, useDefault = true) {
  if (/^\/(public|models|features|assets|asset)(?:\s|$)/i.test(text.trim())) return null;
  const match = /^\/local(?:\s+|$)/i.exec(text.trim());
  if (!match) return useDefault ? { engine: 'claude', text } : null;
  const task = text.trim().slice(match[0].length).trim();
  const route = task.split(/\s+/, 1)[0];
  const rest = task.slice(route.length).trimStart();
  if (!task || (!rest && (LOCAL_ENGINES.has(route) || Object.hasOwn(DELEGATES, route)))) return null;
  if (LOCAL_ENGINES.has(route)) return { engine: route, text: rest };
  if (Object.hasOwn(DELEGATES, route)) return { engine: 'claude', text: [
    `The user selected the HQ ${route} route. Read the local operator and room rules and use ${DELEGATES[route]} through the existing routing, usage, privacy and spend checks. Report the route that actually served the task.`,
    '', rest,
  ].join('\n') };
  return { engine: 'claude', text: task };
}

// A plain question goes to the Mac app first: Pro Search (synthesis: Deep research) costs no credits. A Computer
// mode, model, effort, or code and file work stays on the account adapter, which also takes a failed plain app run.
export function appMode(request) {
  if (APP_MODES.has(request.mode)) return request.mode;
  if (request.mode || request.model || request.effort) return null;
  if (!request.task && COMPUTER_WORK.some((re) => re.test(request.question))) return null;
  return APP_TASKS[request.task ?? 'auto'] ?? null;
}

// The last answered public turn ({question, answer, at, via}, saved by the chat): the app opens a new session per
// question, so a follow-up carries it as text; so does Computer when the app gave that answer.
export function appQuestion(last, question, now = Date.now()) {
  if (!last?.question || !last.answer || now - last.at >= THREAD_AGE) return question;
  const text = ['Earlier in this chat I asked:', last.question, '', 'You answered:', last.answer, '', 'Follow-up:', question].join('\n');
  return text.length <= 12000 ? text : question; // the app's limit
}

export function computerArgs(request, effort, prior, now = Date.now()) {
  const resume = prior?.id && request.purpose === prior.purpose && now - prior.startedAt < THREAD_AGE;
  const selectedEffort = request.effort ?? (!request.model && HQ_EFFORTS.has(effort) ? effort : null);
  return ['ask', '--purpose', request.purpose,
    ...(request.task ? ['--task', request.task] : []),
    ...(request.mode && !APP_MODES.has(request.mode) ? ['--mode', request.mode] : [
      ...(request.model ? ['--model', request.model] : []),
      ...(selectedEffort ? ['--effort', selectedEffort] : []),
    ]),
    ...(resume ? ['--thread', prior.id] : [])];
}

export function computer(args, input = '', signal, exe = cli) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const child = spawn(exe, args, { env: childEnv(), stdio: ['pipe', 'pipe', 'pipe'], detached: true });
    const group = (sig) => { try { return process.kill(-child.pid, sig); } catch { return false; } };
    let escalation;
    const abort = () => {
      if (group('SIGINT')) escalation = setTimeout(() => group('SIGKILL'), 2000).unref();
    };
    signal?.addEventListener('abort', abort, { once: true });
    let body = '', error = '';
    child.stdout.setEncoding('utf8').on('data', (s) => { body = (body + s).slice(0, 2_000_000); });
    child.stderr.setEncoding('utf8').on('data', (s) => { error = (error + s).slice(0, 2000); });
    child.on('error', reject);
    child.stdin.on('error', () => {}); // an auth or argument failure may close stdin before the question is read
    child.stdin.end(input);
    child.on('close', (code) => {
      signal?.removeEventListener('abort', abort);
      if (escalation && !group(0)) clearTimeout(escalation);
      if (signal?.aborted) return reject(signal.reason);
      let result;
      try { result = JSON.parse(body); } catch { /* adapter gave a local diagnostic */ }
      resolve({ code, result, error: error.trim(), body });
    });
  });
}

export const askApp = (mode, question, signal) => computer(['ask', '--mode', mode], question, signal, appCli);

// launchd jobs have no Accessibility grant and HQ has one: HQ keeps the Mac app driver's host running for them.
export function hostApp(exe = appCli, retry = 60_000) {
  let child = null, stopped = false;
  const start = () => {
    if (stopped) return;
    if (!existsSync(exe)) {
      setTimeout(start, retry).unref();
      return;
    }
    child = spawn(exe, ['serve'], { env: childEnv(), stdio: 'ignore' });
    child.on('error', (error) => log('perplexity.host', { error: error.message }));
    // close also follows a failed spawn (no exit then). Exit 4: no grant (a re-signed build waits for its Allow): much later.
    child.on('close', (code) => { child = null; if (!stopped) setTimeout(start, code === 4 ? retry * 10 : retry).unref(); });
  };
  start();
  return () => { stopped = true; child?.kill(); };
}

export const computerHistory = (run) => run?.perplexityItems ?? [];
