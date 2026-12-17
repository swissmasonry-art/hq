import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import vm from 'node:vm';
import { userData } from './tmp.mjs';

const dir = userData();
process.env.HOME = dir;
process.env.HQ_TEST_USERDATA = dir;
process.env.HQ_PHONE_URL = 'http://127.0.0.1:1';
process.env.HQ_ATTACH_DIR = path.join(dir, 'attachments');
const { loadState, state } = await import('../src/main/state.js');
const { handlers, initPhone, phoneReconnect, renewPhone, setPhone } = await import('../src/main/phone.js');
const { keyOf, seal } = await import('../src/main/seal.js');
const { codexList } = await import('../src/main/codex.js');
loadState(dir);

let sent = 0;
const sockets = [];
let failSocket = true;
let retries = 0;
class Socket {
  static OPEN = 1;
  readyState = 1;
  constructor() {
    if (failSocket) { failSocket = false; throw new Error('socket setup failed'); }
    sockets.push(this);
  }
  sent = [];
  send(frame) { this.sent.push(frame); }
  close() { this.readyState = 3; }
}
const until = async (fn) => {
  for (let i = 0; i < 150 && !fn(); i++) await sleep(20);
  assert.ok(fn());
};
const received = [];

test('phone catches a setup failure and retries', async (t) => {
  t.mock.method(globalThis, 'setInterval', () => ({ unref() {} }));
  const set = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...args) => {
    if (ms === 2000) { retries++; return set(fn, 1, ...args); }
    return set(fn, ms, ...args);
  });
  const WebSocket = globalThis.WebSocket;
  globalThis.WebSocket = Socket;
  t.after(() => { globalThis.WebSocket = WebSocket; setPhone(false); });
  state.phone.on = true;
  initPhone({
    emit() {}, notifyPlain() {},
    engine: { liveList: () => [], send: () => { sent++; return { ok: false }; } },
    transcribe: async (audio) => { received.push(audio.toString()); return { ok: true }; },
  });
  await until(() => sockets.length === 1);
  assert.equal(retries, 1);
});

test('phone rejects a previous socket frame that finishes decrypting after Phone Off', async (t) => {
  const WebSocket = globalThis.WebSocket;
  globalThis.WebSocket = Socket;
  t.after(() => { globalThis.WebSocket = WebSocket; setPhone(false); });
  const previousCount = sockets.length;
  setPhone(true);
  await until(() => sockets.length === previousCount + 1);
  const key = await keyOf(state.phone.secret, state.phone.pin);
  const sealed = await seal(key, { id: 1, m: 'send', a: [{ biz: 'home', text: 'test' }] }, 'phone');
  const old = sockets.at(-1);
  const frame = old.onmessage({ data: sealed });
  setPhone(false);
  await frame;
  assert.equal(sent, 0, 'the previous socket was invalidated during decryption');
});

test('a reply started before a routine reconnect goes out on the new socket', async (t) => {
  const WebSocket = globalThis.WebSocket;
  globalThis.WebSocket = Socket;
  const list = handlers.list;
  let release;
  handlers.list = () => new Promise((resolve) => { release = () => resolve({ items: ['late'] }); });
  t.after(() => { globalThis.WebSocket = WebSocket; handlers.list = list; setPhone(false); });
  const before = sockets.length;
  setPhone(true);
  await until(() => sockets.length === before + 1);
  const key = await keyOf(state.phone.secret, state.phone.pin);
  const first = sockets.at(-1);
  const frame = first.onmessage({ data: await seal(key, { id: 7, m: 'list', a: ['home'] }, 'phone') });
  await until(() => Boolean(release));
  phoneReconnect();
  await until(() => sockets.length === before + 2);
  release();
  await frame;
  await until(() => sockets.at(-1).sent.length === 1);
  assert.equal(first.sent.length, 0);
});

test('phone revokes sends while attachments are inspected', async () => {
  fs.mkdirSync(process.env.HQ_ATTACH_DIR, { recursive: true });
  const upload = path.join(process.env.HQ_ATTACH_DIR, 'test.txt');
  fs.writeFileSync(upload, 'hello');
  const sending = handlers.send({ biz: 'home', text: 'test', files: [{ path: upload }] });
  renewPhone();
  assert.equal((await sending).ok, false);
  assert.equal(sent, 0);
});

test('phone assembles two voice uploads independently and expires partial audio', async (t) => {
  const part = (id, i, text) => handlers.hear({ id, i, n: 2, part: Buffer.from(text).toString('base64') });
  assert.equal((await part('a', 0, 'aaa')).more, true);
  assert.equal((await part('b', 0, 'bbb')).more, true);
  assert.equal((await part('a', 1, 'ccc')).ok, true);
  assert.equal((await part('b', 1, 'ddd')).ok, true);
  assert.deepEqual(received, ['aaaccc', 'bbbddd']);
  await part('expires', 0, 'aaa');
  t.mock.method(Date, 'now', () => 2e12);
  assert.equal((await part('expires', 1, 'ccc')).ok, false);
  await part('revoked', 0, 'aaa');
  renewPhone();
  assert.equal((await part('revoked', 1, 'ccc')).ok, false);
});

test('phone cancels a video which is still reserving space when its pairing changes', async () => {
  const saving = handlers.file({ id: 'video', i: 0, n: 1, size: 3, name: 'sample.mov', part: 'YWJj' });
  renewPhone();
  assert.equal((await saving).ok, false);
  const files = fs.readdirSync(process.env.HQ_ATTACH_DIR, { recursive: true });
  assert.ok(files.every((file) => !/sample\.mov|\.part$/.test(file)));
});

let sessionWork;
test('Live Map shares an in-flight scan and bounds both commands', async (t) => {
  const calls = [];
  const ps = Promise.withResolvers();
  const exec = () => {};
  exec[promisify.custom] = (bin, _args, opts) => {
    calls.push([bin, opts]);
    return bin === 'ps' ? ps.promise : Promise.resolve({ stdout: '' });
  };
  const execFile = childProcess.execFile;
  childProcess.execFile = exec;
  t.after(() => { childProcess.execFile = execFile; syncBuiltinESMExports(); });
  syncBuiltinESMExports();
  const activity = await import('../src/main/activity.js');
  sessionWork = activity.sessionWork;
  const first = activity.activityView();
  const second = activity.activityView();
  ps.resolve({ stdout: '123 1 0:30 agy -p --output-format stream-json' });
  await Promise.all([first, second]);
  assert.deepEqual(calls.map(([name]) => name), ['ps', 'lsof']);
  for (const [, options] of calls) assert.ok(options.timeout > 0);
});

for (const reader of ['Codex', 'Activity']) test(`${reader} closes its transcript descriptor when reading fails`, (t) => {
  const root = reader === 'Codex' ? path.join(dir, '.codex', 'sessions') : dir;
  const file = path.join(root, reader === 'Codex' ? 'rollout-test.jsonl' : 's1.jsonl');
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(file, '{}');
  if (reader === 'Activity') {
    const agents = path.join(root, 's1', 'subagents', 'workflows', 'wf_test');
    fs.mkdirSync(agents, { recursive: true });
    fs.writeFileSync(path.join(agents, 'agent-test.jsonl'), '{}');
    fs.writeFileSync(path.join(agents, 'agent-test.meta.json'), JSON.stringify({ description: 'test' }));
  }
  let fd;
  const open = fs.openSync;
  const read = fs.readSync;
  t.mock.method(fs, 'openSync', (name, ...args) => {
    const opened = open(name, ...args);
    if (name === file) fd = opened;
    return opened;
  });
  t.mock.method(fs, 'readSync', (opened, ...args) => {
    if (opened === fd) throw new Error('read failed');
    return read(opened, ...args);
  });
  try {
    if (reader === 'Codex') codexList(dir, new Set());
    else sessionWork({ dir: root, sid: 's1' });
    assert.ok(fd >= 0);
    assert.throws(() => fs.fstatSync(fd), { code: 'EBADF' });
  } finally { if (fd >= 0) try { fs.closeSync(fd); } catch { /* already closed */ } }
});

test('failed preview and external link promises are handled', async () => {
  const source = fs.readFileSync('src/main/main.js', 'utf8');
  const viewer = source.slice(source.indexOf('function openViewer'), source.indexOf('const PRIVATE_FILES'));
  const link = source.slice(source.indexOf("  handle('link:open'"), source.indexOf('\n}', source.indexOf("  handle('link:open'")));
  let handled = 0;
  const rejects = () => {
    const promise = Promise.reject(new Error('failed navigation'));
    promise.catch(() => {});
    return { catch: (fn) => { handled++; return promise.catch(fn); } };
  };
  const context = {
    URL, viewers: new Set(), log() {},
    BrowserWindow: class { webContents = {}; on() {} loadURL() { return rejects(); } isDestroyed() { return false; } destroy() {} },
    shell: { openExternal: rejects },
    handle: (_channel, fn) => fn('https://example.test'),
  };
  vm.runInNewContext(viewer + '\nopenViewer("https://example.test");\n' + link, context);
  assert.equal(handled, 2);
});
