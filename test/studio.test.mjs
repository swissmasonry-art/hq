import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { byteRange, createStudio, studioPaths } from '../src/main/studio.js';

assert.deepEqual(studioPaths('ffmpeg -i "/tmp/A shot.mov" ~/Design/Take\\ 2.mp4; see `/tmp/logo.svg`.', '/home/test'),
  ['/tmp/A shot.mov', '/home/test/Design/Take 2.mp4', '/tmp/logo.svg']);
assert.deepEqual(studioPaths('Done (/tmp/Final Cut.png), [/tmp/rough.WEBP] and /tmp/index.html!'),
  ['/tmp/Final Cut.png', '/tmp/rough.WEBP', '/tmp/index.html']);
assert.deepEqual(studioPaths('https://example.test/assets/cat.jpg file:///tmp/cat.png //server/clip.mov relative/pic.gif /tmp/.env'), []);
assert.deepEqual(studioPaths('render --url=https://example.test/?path=/tmp/remote.png --out=/tmp/local.png'), ['/tmp/local.png']);
assert.deepEqual(studioPaths('An [image](/tmp/pic.png). Then cp /tmp/pic.png ~/a.jpg.', '/home/test'),
  ['/tmp/pic.png', '/home/test/a.jpg']);
assert.deepEqual(studioPaths(`cp /tmp/source "/tmp/the owner's paint.png"; render --out=/tmp/final.jpg`),
  ["/tmp/the owner's paint.png", '/tmp/final.jpg']);
assert.deepEqual(byteRange('bytes=2-5', 10), { start: 2, end: 5 });
assert.deepEqual(byteRange('bytes=-3', 10), { start: 7, end: 9 });
assert.deepEqual(byteRange('bytes=8-', 10), { start: 8, end: 9 });
assert.equal(byteRange('bytes=10-', 10), false);
assert.equal(byteRange('bytes=1-3,5-8', 10), false);

const out = path.resolve('test-output');
await fs.mkdir(out, { recursive: true });
const dir = await fs.mkdtemp(path.join(out, 'studio-unit-'));
const userData = path.join(dir, 'userdata');
const folder = path.join(dir, 'page');
await fs.mkdir(userData);
await fs.mkdir(folder);
let reads = 0;
const studio = createStudio({ userData, open: () => { reads++; } });
const video = path.join(dir, 'clip.mp4');
const outside = path.join(dir, 'outside.js');
const html = path.join(folder, 'index.html');
const asset = path.join(folder, 'inside.js');
const secret = path.join(userData, 'private.md');
try {
  await Promise.all([
    fs.writeFile(video, '0123456789'), fs.writeFile(outside, 'outside'),
    fs.writeFile(html, '<script src="inside.js"></script>'), fs.writeFile(asset, 'inside'),
    fs.writeFile(secret, 'private'), fs.symlink(outside, path.join(folder, 'link.js')),
    fs.symlink(secret, path.join(folder, 'alias.md')),
  ]);
  const request = (url, options = {}) => studio.response({ method: 'GET', headers: new Headers(), url, ...options });
  assert.equal((await request('hq-media://unknown/clip.mp4')).status, 403);
  studio.track('A');
  studio.history('A', [
    { t: 'rose', text: `The clip is ${video}` }, { t: 'chip', file: html },
    { t: 'rose', text: `See ${secret}; and ${path.join(folder, 'alias.md')}` },
  ]);
  for (let i = 0; i < 80 && studio.list('A').length < 2; i++) await delay(25);
  const [clip, page] = studio.list('A');
  assert.equal(clip.file, video);
  assert.equal(page.file, html);
  await studio.action('B', clip.token, 'open');
  await studio.action('A', 'missing', 'open');
  assert.equal(reads, 0);
  await studio.action('A', clip.token, 'open');
  assert.equal(reads, 1);
  const assetURL = page.url.replace('index.html', '');
  const otherURL = clip.url.replace('clip.mp4', '');
  assert.equal(await (await request(assetURL + 'inside.js')).text(), 'inside');
  for (const bad of ['../outside.js', '%2e%2e/outside.js', '%2e%2e%2foutside.js', 'link.js', 'alias.md']) {
    assert.ok([403, 404].includes((await request(assetURL + bad)).status), bad);
  }
  assert.equal((await request(otherURL + 'outside.js')).status, 403);
  assert.equal((await request(otherURL + 'clip.mp4?version=1')).status, 404);
  const partial = await request(clip.url, { headers: new Headers({ range: 'bytes=2-5' }) });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), 'bytes 2-5/10');
  assert.equal(await partial.text(), '2345');
  const invalid = await request(clip.url, { headers: new Headers({ range: 'bytes=10-' }) });
  assert.equal(invalid.status, 416);
  assert.equal(invalid.headers.get('content-range'), 'bytes */10');
  const head = await request(clip.url, { method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), '10');
  assert.equal(await head.text(), '');
  studio.close('A');
  assert.equal((await request(clip.url)).status, 403);
} finally {
  studio.reset();
  await fs.rm(dir, { recursive: true, force: true });
}
console.log('studio.test: paths, allowlist, traversal and HTTP ranges passed');
