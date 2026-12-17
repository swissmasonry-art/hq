// Attachments, no engine: the text a message carries its files in, the store they are saved under, pictures made
// upright and small for every engine, and what prepare() hands the engine. node test/attach.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomFillSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { FILES_MAX, VIDEO_MAX, VIDEO_PART_BYTES, attachText, extOf, imageType, sizeLabel, splitAttached, titleFor } from '../src/renderer/attachments.js';
import { STORE_MAX, UPLOAD_MAX, inlinePicture, inside, keepVideo, prepare, safeName, saveBytes, saveUpload, thumb } from '../src/main/attach.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-attach-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true })); // a failed run leaves nothing behind either
const store = path.join(tmp, 'store');
const svg = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#1D4ED8"/><circle cx="${w * 0.25}" cy="${h / 2}" r="${h * 0.2}" fill="#E8383F"/></svg>`;
const png = async (w = 300, h = 200) => sharp(Buffer.from(svg(w, h))).png().toBuffer();
const jpg = async (w, h, quality = 95) => sharp(Buffer.from(svg(w, h))).jpeg({ quality }).toBuffer();
const dims = (data) => sharp(Buffer.from(data, 'base64')).metadata(); // a promise: await it
const edgeOf = async (data) => { const m = await dims(data); return Math.max(m.width, m.height); }
const A = '/Users/sam/HQ/_inbox/attachments/2026-11-23/a.jpg';
const B = '/Users/sam/Documents/bid.pdf';

// 1. The text of a message with files, and back again.
assert.equal(attachText('Summarize this', [A, B]), `Summarize this\n\nAttached files:\n- ${A}\n- ${B}`);
assert.equal(attachText('', [A]), `Look at this attachment.\n\nAttached files:\n- ${A}`, 'no words: the files are enough');
assert.equal(attachText('Hello', []), 'Hello');
assert.deepEqual(splitAttached(attachText('Summarize this', [A, B])), { text: 'Summarize this', files: [{ path: A, name: 'a.jpg' }, { path: B, name: 'bid.pdf' }] });
assert.deepEqual(splitAttached(attachText('', [A])), { text: '', files: [{ path: A, name: 'a.jpg' }] }, 'the stand-in words are not shown as his');
assert.deepEqual(splitAttached('Just words'), { text: 'Just words', files: [] });
assert.deepEqual(splitAttached('I wrote: Attached files:\n- not one'), { text: 'I wrote: Attached files:\n- not one', files: [] }, 'no blank line before it: his own words');
assert.deepEqual(splitAttached(`Quotes my last line.\n\nAttached files:\n- ${A}\nand a line of his own`), { text: `Quotes my last line.\n\nAttached files:\n- ${A}\nand a line of his own`, files: [] }, 'a block that is not a clean list stays text');
assert.equal(titleFor('', ['bid.pdf', 'a.jpg']), 'bid.pdf, a.jpg');
assert.equal(titleFor('Price it', ['bid.pdf']), 'Price it');
assert.equal(titleFor('', []), 'Look at this attachment.');
assert.equal(extOf('Photo.JPG'), 'jpg');
assert.equal(extOf('archive.tar.gz'), 'gz');
assert.equal(extOf('README'), '');
assert.equal(imageType('x.PNG', ''), 'image/png');
assert.equal(imageType('x.heic', 'image/heic'), null, 'HEIC is not read inline by any engine: it is converted first');
assert.equal(imageType('x.pdf', 'application/pdf'), null);
assert.equal(sizeLabel(0), '');
assert.equal(sizeLabel(2048), '2 KB');
assert.equal(sizeLabel(3 * 1024 * 1024), '3.0 MB');
assert.equal(sizeLabel(25 * 1024 * 1024), '25 MB');

// 2. Names: only a name, nothing that walks out of the folder.
assert.equal(safeName('../../etc/passwd'), 'passwd');
assert.equal(safeName('C:\\photos\\IMG_01.heic'), 'IMG_01.heic');
assert.equal(safeName('report: final.pdf'), 'report_ final.pdf');
assert.equal(safeName('.hidden'), 'hidden');
assert.equal(safeName('  '), 'file');
assert.equal(safeName(`bad\u0000name\n.jpg`), 'bad_name_.jpg');
assert.equal(safeName('x'.repeat(300) + '.pdf').length, 120);
assert.ok(safeName('x'.repeat(300) + '.pdf').endsWith('.pdf'), 'a long name keeps its kind');
assert.ok(safeName('x'.repeat(300)).length === 120, 'a long name with no kind is only cut');

// 3. The store: a folder per day, nothing overwritten.
const one = await saveBytes(Buffer.from('one'), 'note.txt', store);
const two = await saveBytes(Buffer.from('two'), 'note.txt', store);
assert.equal(fs.readFileSync(one.path, 'utf8'), 'one');
assert.equal(fs.readFileSync(two.path, 'utf8'), 'two');
assert.equal(two.name, 'note-2.txt');
assert.match(one.path, /\/store\/\d{4}-\d{2}-\d{2}\//);
assert.equal(fs.statSync(one.path).mode & 0o777, 0o600);
assert.equal(fs.statSync(path.dirname(one.path)).mode & 0o777, 0o700);

// 4. What the engines read inline.
const small = path.join(tmp, 'small.png');
fs.writeFileSync(small, await png());
const plain = await inlinePicture(small);
assert.equal(plain.type, 'image/png', 'a picture that fits goes as it is: a screenshot keeps its sharp text');
assert.equal(plain.data, fs.readFileSync(small).toString('base64'));
const big = path.join(tmp, 'big.jpg');
fs.writeFileSync(big, await jpg(4032, 3024));
const shrunk = await inlinePicture(big);
assert.equal(shrunk.type, 'image/jpeg');
assert.equal(await edgeOf(shrunk.data), 1600, 'the long edge ends at 1600 px');
assert.ok(shrunk.data.length * 0.75 < 400 * 1024, 'a phone photo is a few hundred KB, not megabytes');
const sideways = path.join(tmp, 'sideways.jpg'); // 900 x 600 on disk, tagged as held upright: the circle must end up on top
await sharp(Buffer.from(svg(900, 600))).jpeg().withMetadata({ orientation: 6 }).toFile(sideways);
const upright = await inlinePicture(sideways);
{ const m = await dims(upright.data);
  assert.deepEqual([m.width, m.height], [600, 900], 'the phone\'s sideways tag is applied'); }
const tall = path.join(tmp, 'tall.png'); // a small PNG that is only tall because of its tag
await sharp(Buffer.from(svg(900, 600))).png().withMetadata({ orientation: 6 }).toFile(tall);
assert.equal((await inlinePicture(tall)).type, 'image/jpeg', 'a tagged picture is re-encoded even when it fits');
const heic = path.join(tmp, 'photo.heic'); // sharp cannot open HEIC: sips does
execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', big, '--out', heic], { stdio: 'ignore' });
const fromHeic = await inlinePicture(heic);
assert.equal(fromHeic.type, 'image/jpeg');
assert.equal(await edgeOf(fromHeic.data), 1600);
// The API's 5 MB per picture is measured on the base64 text: a 4 MB picture that fits in pixels is still too big as it is.
const noise = (w, h) => { const raw = Buffer.alloc(w * h * 3); randomFillSync(raw); return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer(); };
const heavyPng = path.join(tmp, 'heavy.png');
fs.writeFileSync(heavyPng, await noise(1160, 1160));
assert.ok(fs.statSync(heavyPng).size > 3.75 * 1024 * 1024 && fs.statSync(heavyPng).size < 4.5 * 1024 * 1024, 'under the old byte limit, over the base64 one');
const fitted = await inlinePicture(heavyPng);
assert.equal(fitted.type, 'image/jpeg', 'it is re-encoded');
assert.ok(fitted.data.length <= 5 * 1024 * 1024, `the base64 text is within 5 MB: ${fitted.data.length}`);
const thumbBytes = await thumb(big);
assert.equal(await edgeOf(thumbBytes.toString('base64')), 480, 'the chat view gets a small copy');

// 5. A file from the phone, or a pasted picture: saved, and converted when no engine reads it.
const photo = await saveUpload(await jpg(400, 300), 'IMG_0001.JPG', 'image/jpeg', store);
assert.equal(photo.name, 'IMG_0001.JPG');
assert.equal(imageType(photo.name, photo.type), 'image/jpeg');
assert.ok(photo.path.startsWith(store + path.sep));
const converted = await saveUpload(fs.readFileSync(heic), 'IMG_0002.HEIC', 'image/heic', store);
assert.equal(converted.name, 'IMG_0002.jpg', 'HEIC is kept as a JPEG the engines can open');
assert.equal(converted.type, 'image/jpeg');
assert.equal(await edgeOf(fs.readFileSync(converted.path).toString('base64')), 4032, 'the saved copy keeps its full size');
const noName = await saveUpload(fs.readFileSync(heic), 'IMG_0003', '', store); // no type, no telling name: known by its bytes
assert.equal(noName.name, 'IMG_0003.jpg', 'HEIC is known by its bytes');
assert.equal(noName.type, 'image/jpeg');
const doc = await saveUpload(Buffer.from('%PDF-1.4'), 'bid.pdf', 'application/pdf', store);
assert.equal(fs.readFileSync(doc.path, 'utf8'), '%PDF-1.4', 'a file that is not a picture is kept byte for byte');
const pasted = await saveUpload(await png(), 'Screenshot 2026-11-23 at 22.41.10.png', 'image/png', store);
assert.equal(pasted.type, 'image/png');
const same = await saveUpload(Buffer.from('%PDF-1.4'), '../bid.pdf', '', store);
assert.equal(same.name, 'bid-2.pdf', 'a path in a name is folded into the name, and the first bid.pdf stays');
const broken = await saveUpload(Buffer.from('not a picture at all'), 'scan.tiff', 'image/tiff', store);
assert.equal(fs.readFileSync(broken.path, 'utf8'), 'not a picture at all', 'one that cannot be opened is still kept as it came');

// 6. Only what the store holds counts as the phone's.
assert.equal(await inside(photo.path, store), true);
assert.equal(await inside(path.join(store, '..', 'elsewhere.txt'), store), false);
assert.equal(await inside(tmp, store), false);

// 7. prepare(): his words with the paths under them, each picture inline, a missing file named.
const pdf = path.join(tmp, 'bid.pdf');
fs.writeFileSync(pdf, '%PDF-1.4 bid');
const picked = await prepare({ text: 'Price this', files: [{ path: big, name: 'big.jpg', type: 'image/jpeg' }, { path: pdf, name: 'bid.pdf' }, { path: '/nowhere/gone.txt', name: 'gone.txt' }] }, store);
assert.equal(picked.text, `Price this\n\nAttached files:\n- ${big}\n- ${pdf}`);
assert.deepEqual(picked.files, [big, pdf]);
assert.equal(picked.images.length, 1, 'the picture, not the PDF');
assert.deepEqual(picked.missing, ['gone.txt']);
const withPaste = await prepare({ text: '', files: [], images: [{ name: 'Screenshot 1.png', type: 'image/png', data: (await png()).toString('base64') }] }, store);
assert.equal(withPaste.text, `Look at this attachment.\n\nAttached files:\n- ${withPaste.files[0]}`);
assert.ok(withPaste.files[0].startsWith(store), 'a pasted picture is saved where the engine can open it again');
assert.equal(withPaste.images[0].type, 'image/png');
assert.deepEqual(withPaste.missing, []);
const many = Array.from({ length: FILES_MAX + 3 }, (_, i) => ({ path: pdf, name: `f${i}.pdf` }));
assert.equal(FILES_MAX, 50);
assert.equal(splitAttached((await prepare({ text: 'x', files: many }, store)).text).files.length, 50, 'fifty files go with one message');
assert.equal((await prepare({ text: 'x', files: [], images: [{ name: 'x.png', type: 'image/png', data: 'not base64 !!' }] }, store)).missing.length, 1, 'bytes that are not base64 are not saved');
assert.equal(UPLOAD_MAX, 25 * 1024 * 1024);
// Five pictures that each fit as they are (about 3.7 MB of noise): past 18 MB together the rest goes by its path only.
const noisy = [];
for (let i = 0; i < 5; i++) {
  const file = path.join(tmp, `n${i}.png`);
  fs.writeFileSync(file, await noise(1130, 1130));
  noisy.push({ path: file, name: `n${i}.png`, type: 'image/png' });
}
assert.ok(fs.statSync(noisy[0].path).size > 3.6 * 1024 * 1024, 'each is a big picture that still fits');
const heavy = await prepare({ text: 'x', files: noisy }, store);
assert.equal(heavy.files.length, 5, 'every picture is in the message');
assert.equal(heavy.images.length, 4, 'past 18 MB a picture goes by its path only');
assert.ok(heavy.images.every((i) => i.type === 'image/png'), 'and the ones inline went as they are');

// 8. The phone's own handlers in plain Node (no relay): two pages at once, the two slots, a page that went away mid-file,
//    a full store, the cap on runs, one small copy of a picture.
const { handlers, initPhone } = await import('../src/main/phone.js');
const dayFolder = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const phoneStore = path.join(tmp, 'phone');
process.env.HQ_ATTACH_DIR = phoneStore;
const answers = []; // what liveList() answers, call by call
let lastMessage;
let sent = 0;
const activity = { at: 1, nodes: [{ id: 'p123', pid: 123, sid: 'session-id', cwd: '/private/room', engine: 'codex', label: 'Check attachments' }] };
initPhone({
  activity: async () => activity,
  engine: { waiting: () => [], pendingCards: () => [], liveList: () => answers.shift() ?? [], send: (message) => { lastMessage = message; sent += 1; return { ok: true, id: '11111111-1111-4111-8111-111111111111' }; } },
  emit() {}, notifyPlain() {}, transcribe: async () => ({ ok: false, reason: 'failed' }),
});
assert.deepEqual(await handlers.activity(), { at: 1, nodes: [{ id: 'p123', engine: 'codex', label: 'Check attachments' }] });
// 'bbb' is 4 base64 characters with no padding, as the parts of a real file are.
const part = (id, i, n, name = `${id}.txt`, bytes = Buffer.from('bbb')) => handlers.file({ id, i, n, name, type: name.endsWith('.png') ? 'image/png' : 'text/plain', part: bytes.toString('base64') });
assert.equal((await part('a', 0, 3)).more, true);
assert.equal((await part('b', 0, 3)).more, true, 'a second page starts its own file');
assert.equal((await part('c', 0, 1)).reason, 'busy', 'a third file at once waits');
assert.equal((await part('a', 2, 3)).reason, 'file', 'a part out of order is refused');
assert.equal((await part('b', 1, 3)).more, true, 'and the other page keeps its parts');
const savedB = await part('b', 2, 3, 'b.txt');
assert.equal(savedB.ok, true, JSON.stringify(savedB));
assert.equal(fs.readFileSync(path.join(phoneStore, dayFolder(), 'b.txt'), 'utf8'), 'bbbbbbbbb', 'every byte of every part');
assert.equal((await part('e', 0, 2)).more, true);
assert.equal((await part('h', 0, 2)).more, true);
assert.equal((await part('f', 0, 1)).reason, 'busy', 'a slot taken is a slot taken');
const now = Date.now;
Date.now = () => now() + 31 * 1000;
assert.equal((await part('d', 0, 1, 'd.txt', Buffer.from('ddd'))).ok, true, 'a page that went away mid-file frees its slot after 30 s');
Date.now = now;
// One id per file across the page's retries: part 0 starts it over, a part of a saved file gets the saved file back.
const inDay = (re) => fs.readdirSync(path.join(phoneStore, dayFolder())).filter((f) => re.test(f));
const chunk = Buffer.alloc(VIDEO_PART_BYTES, 123);
const clip = { id: 'video', size: chunk.length + 3, name: 'iPhone.MOV', type: '' };
const videoPart = (i, bytes, meta = clip) => handlers.file({ ...meta, i, n: Math.ceil(meta.size / VIDEO_PART_BYTES), part: bytes.toString('base64') });
assert.equal((await videoPart(0, chunk, { ...clip, id: 'too-big', size: VIDEO_MAX + 1 })).reason, 'size');
assert.equal((await videoPart(0, chunk, { ...clip, id: 'max', size: VIDEO_MAX })).next, 1, 'a 1 GiB file may start');
await handlers.file({ id: 'max', cancel: true });
assert.equal((await videoPart(0, chunk)).next, 1);
assert.deepEqual(inDay(/^iPhone/), [], 'a partial video is never published');
const [partial] = inDay(/^\.hq-video/);
assert.equal(fs.statSync(path.join(phoneStore, dayFolder(), partial)).size, VIDEO_PART_BYTES, 'the first part is already on disk');
assert.equal((await videoPart(0, chunk)).next, 1, 'a reconnect continues at the first missing part');
const video = await videoPart(1, Buffer.from('end'));
assert.deepEqual([video.ok, video.name, video.size], [true, 'iPhone.MOV', clip.size]);
assert.deepEqual(fs.readFileSync(video.path), Buffer.concat([chunk, Buffer.from('end')]));
assert.deepEqual(inDay(/^\.hq-video/), []);
assert.deepEqual(await videoPart(1, Buffer.from('end')), video, 'a lost last reply cannot save twice');
assert.equal((await handlers.send({ biz: 'home', text: '', files: [video] })).ok, true);
assert.equal(splitAttached(lastMessage.text).files[0].path, video.path);
assert.deepEqual(lastMessage.images, [], 'video stays a file path');
sent = 0;
const local = path.join(tmp, 'local.hevc');
fs.writeFileSync(local, 'local video bytes');
const keptVideo = await keepVideo(local, store);
assert.equal(await inside(keptVideo.path, store), true, 'the Mac picker keeps a copy in the dated store');
assert.deepEqual(fs.readFileSync(keptVideo.path), fs.readFileSync(local));
assert.equal((await part('r', 0, 2, 'r.txt', Buffer.from('rrr'))).more, true);
assert.equal((await part('r', 0, 2, 'r.txt', Buffer.from('sss'))).more, true, 'a retry starts the file over');
const savedR = await part('r', 1, 2, 'r.txt', Buffer.from('ttt'));
assert.deepEqual([savedR.ok, savedR.done, savedR.name], [true, true, 'r.txt']);
assert.equal(fs.readFileSync(savedR.path, 'utf8'), 'sssttt', 'only the parts of the last attempt');
assert.deepEqual(await part('r', 1, 2, 'r.txt', Buffer.from('ttt')), savedR, 'the last part again: the saved file, done');
assert.deepEqual(await part('r', 0, 2, 'r.txt', Buffer.from('sss')), savedR, 'the whole file again: the saved file, done');
assert.deepEqual(inDay(/^r(-\d+)?\.txt$/), ['r.txt'], 'never a second copy');
// Two slots: one idle past 10 s goes to a new file; two that got parts in the last 10 s mean busy.
assert.equal((await part('x', 0, 3)).more, true);
assert.equal((await part('y', 0, 3)).more, true);
assert.equal((await part('z', 0, 3)).reason, 'busy', 'both slots got a part just now');
Date.now = () => now() + 11 * 1000;
assert.equal((await part('y', 1, 3)).more, true);
assert.equal((await part('z', 0, 3)).more, true, 'the slot idle past 10 s goes to the new file');
assert.equal((await part('x', 1, 3)).reason, 'file', 'the file it held starts over');
assert.equal((await part('w', 0, 3)).reason, 'busy');
assert.equal((await part('y', 2, 3)).ok, true, 'the other file was never touched');
Date.now = () => now() + 16 * 60 * 1000;
assert.equal((await part('q', 0, 1)).ok, true); // part 0 of any file sweeps the old ones
assert.equal((await part('r', 0, 1, 'r.txt')).name, 'r-2.txt', 'after 15 minutes a saved file is forgotten');
Date.now = now;
const savedPic = await part('pic', 0, 1, 'p.png', await png());
assert.equal(savedPic.ok, true);
const [t1, t2, t3] = await Promise.all([handlers.thumb(savedPic.path), handlers.thumb(savedPic.path), handlers.thumb('/etc/hosts')]);
assert.equal(t1.ok && t2.ok, true, 'two asks for one small copy both get it');
assert.equal(t1.data, t2.data);
assert.deepEqual(t3, { ok: false }, 'nothing outside the store');
const wide = await part('wide', 0, 1, 'w.png', await png(3000, 2000));
const edges = await Promise.all([handlers.thumb(wide.path), handlers.thumb(wide.path, 1600), handlers.thumb(wide.path, 99999)]);
assert.deepEqual(await Promise.all(edges.map((t) => edgeOf(t.data))), [480, 1600, 1600], 'the viewer gets a sharper copy, never past 1600 px');
const sparse = (dir) => { const f = path.join(dir, 'big.bin'); fs.writeFileSync(f, ''); fs.truncateSync(f, STORE_MAX); return f; }; // sparse: the full size, no disk
sparse(phoneStore);
await assert.rejects(saveBytes(Buffer.from('x'), 'n.txt', phoneStore), (err) => err.code === 'ENOSPC', 'nothing more is saved past 2 GB');
assert.equal((await part('g', 0, 1)).reason, 'full', 'the page is told the store is full');
fs.rmSync(path.join(phoneStore, 'big.bin'));
sparse(store);
await assert.rejects(prepare({ text: '', images: [{ name: 'x.png', type: 'image/png', data: (await png()).toString('base64') }] }, store), (err) => err.code === 'ENOSPC', 'a pasted picture too');
fs.rmSync(path.join(store, 'big.bin'));
answers.push([], Array(6).fill({}));
assert.deepEqual(await handlers.send({ biz: 'home', text: 'x', files: [{ path: savedB.path, name: 'b.txt' }] }), { ok: false });
assert.equal(sent, 0, 'six runs started while the file was checked: a seventh does not');
answers.push([], []);
const gone = await handlers.send({ biz: 'home', text: 'x', files: [{ path: savedB.path, name: 'b.txt' }, { path: '/nowhere/g.txt', name: 'g.txt' }] });
assert.deepEqual(gone, { ok: true, id: '11111111-1111-4111-8111-111111111111', files: [savedB.path], missing: ['g.txt'] }, 'the reply names what went and what did not');
assert.equal(sent, 1);
assert.deepEqual(await handlers.send({ biz: 'home', text: 'x', files: [{ path: savedB.path, name: 'b.txt' }] }), { ok: true, id: '11111111-1111-4111-8111-111111111111', files: [savedB.path] });
assert.deepEqual(await handlers.send({ biz: 'home', text: '', files: [{ path: '/nowhere/g.jpg', name: 'g.jpg' }, { path: '/nowhere/h', name: { x: 1 } }] }), { ok: false, missing: ['g.jpg', 'file'] }, 'every file refused: the page still hears which');
assert.equal(sent, 2);

// 9. The Inbox guard does not count the app's own attachment store as a file with no home.
process.env.HOME = tmp;
const { initRoutines, runNow } = await import('../src/main/routines.js');
const { loadState, state } = await import('../src/main/state.js');
fs.mkdirSync(path.join(tmp, 'userdata'));
loadState(path.join(tmp, 'userdata'));
let banners = 0;
initRoutines({ engine: {}, emit() {}, notifyPlain: () => { banners += 1; } });
for (const f of ['attachments/2026-11-24/a.txt', 'attachments/2026-11-24/b.pdf', 'notes.md']) fs.mkdirSync(path.dirname(path.join(tmp, 'HQ', '_inbox', f)), { recursive: true}), fs.writeFileSync(path.join(tmp, 'HQ', '_inbox', f), 'x');
await runNow('inbox');
assert.equal(state.routineLog[0].note, '1 files', 'only the loose file counts');
assert.equal(banners, 0, 'and no banner for the store');

console.log('attach: ok');
process.exit(0); // the phone's ping timer would keep this process alive
