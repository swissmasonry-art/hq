// The phone's voice message, end to end on this Mac with no model: the real phone.js behind a local relay,
// a pretend phone sending a 16 kHz wav in parts, the real whisper turning it into text.
// Needs `cd phone && npx wrangler dev --port 8787 --ip 127.0.0.1` running. node test/phone-hear.test.mjs <wav>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rose-hear-'));
process.env.HQ_TEST_USERDATA = dir;
process.env.HQ_PHONE_URL = 'http://127.0.0.1:8787';
const { initLog } = await import('../src/main/log.js');
const { loadState, state } = await import('../src/main/state.js');
const { initPhone } = await import('../src/main/phone.js');
const { transcribe } = await import('../src/main/transcribe.js');
const { keyOf, open, seal, tokenOf } = await import('../src/main/seal.js');

initLog(dir);
loadState(dir);
const secret = 'hearhearhearhearhearhearhearhearhearhear123';
const pin = 'hjkmnpqr';
Object.assign(state.phone, { on: true, secret, pin });
const engine = { waiting: () => [], liveList: () => [], pendingCards: () => [] };
initPhone({ engine, emit() {}, notifyPlain() {}, transcribe: (audio) => transcribe(audio, path.join(dir, 'audio-tmp')) });

const key = await keyOf(secret, pin);
const seen = new Map();
const ws = new WebSocket(`ws://127.0.0.1:8787/ws?role=phone&t=${await tokenOf(secret)}`);
const waiting = new Map();
let mac = false;
ws.onmessage = async ({ data }) => {
  if (data[0] === '{') { if (JSON.parse(data).presence) mac = true; return; }
  const msg = await open(key, data, 'mac', seen);
  waiting.get(msg.id)?.(msg.r);
};
await new Promise((r) => { ws.onopen = r; });
for (let i = 0; i < 50 && !mac; i += 1) await new Promise((r) => setTimeout(r, 200));
assert.ok(mac, 'the Mac side joined the relay');

let next = 1;
const call = (m, ...a) => new Promise((resolve) => { const id = next++; waiting.set(id, resolve); seal(key, { id, m, a }, 'phone').then((f) => ws.send(f)); });

const b64 = fs.readFileSync(process.argv[2]).toString('base64');
const PART = 40000; // small on purpose: several parts
const n = Math.ceil(b64.length / PART);
let res;
for (let i = 0; i < n; i += 1) res = await call('hear', { id: 'take-1', i, n, part: b64.slice(i * PART, (i + 1) * PART) });
console.log(`parts ${n}, answer`, res);
assert.equal(res.ok, true);
assert.match(res.text, /reel/i);

const skipped = await call('hear', { id: 'take-2', i: 1, n: 3, part: 'AAAA' });
assert.equal(skipped.ok, false, 'a part out of order is refused');
const bad = await call('hear', { id: 'take-3', i: 0, n: 1, part: Buffer.from('not audio').toString('base64') });
assert.equal(bad.ok, false, 'not a wav: refused');
console.log('phone-hear ok');
fs.rmSync(dir, { recursive: true, force: true });
process.exit(0);
