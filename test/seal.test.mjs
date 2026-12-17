// The phone's kept key bits make the same key as keyOf: a frame sealed with one opens with the other.
import assert from 'node:assert/strict';
import { keyBits, keyFromBits, keyOf, open, seal } from '../src/main/seal.js';

const SECRET = 'testtesttesttesttesttesttesttesttesttest123';
const bits = await keyBits(SECRET, 'abcdefgh');
assert.match(bits, /^[\w-]{43}$/, '256 bits, base64url');
const mac = await keyOf(SECRET, 'abcdefgh');
const phone = await keyFromBits(bits);
assert.deepEqual((await open(phone, await seal(mac, { m: 'x' }, 'mac'), 'mac', new Map())).m, 'x');
assert.deepEqual((await open(mac, await seal(phone, { m: 'y' }, 'phone'), 'phone', new Map())).m, 'y');
await assert.rejects(open(await keyFromBits(await keyBits(SECRET, 'abcdefgk')), await seal(mac, { m: 'x' }, 'mac'), 'mac', new Map()), 'another PIN opens nothing');
// The replay list holds each frame's 16-character IV, never the frame (a file part seals to about 800 KB).
const part = await seal(mac, { id: 3, part: 'x'.repeat(600000) }, 'phone');
const ivSeen = new Map();
await open(mac, part, 'phone', ivSeen);
assert.deepEqual([...ivSeen.keys()].map((k) => k.length), [16]);
await assert.rejects(open(mac, part, 'phone', ivSeen), /stale/);
// The same frame spelled another way (a space, a newline, +/ for -_) decodes to the same bytes: still a replay.
const respelled = [` ${part}`, `${part.slice(0, 5)}\n${part.slice(5)}`, part.replace(/-/g, '+').replace(/_/g, '/')];
for (const f of respelled) await assert.rejects(open(mac, f, 'phone', ivSeen), /stale/, JSON.stringify(f.slice(0, 8)));

console.log('seal ok');
