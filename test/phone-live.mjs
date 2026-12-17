// Live phone test: the Mac app (throwaway userData) pairs through the deployed relay with a phone page
// in a mobile Chromium, then the phone starts a chat on the free net ($0) and must see the reply.
import { _electron as electron, chromium, devices } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('test-output');
fs.mkdirSync(out, { recursive: true });
const userData = (await import('./tmp.mjs')).userData(); // a fresh profile; day-old ones are cleared
const app = await electron.launch({ ...(process.env.HQ_APP ? { executablePath: process.env.HQ_APP, args: [] } : { args: ['.'] }), env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, TMPDIR: process.env.TMPDIR } });
const mac = await app.firstWindow();
await mac.waitForTimeout(1500);
await mac.evaluate(() => window.rose.phoneSet(true));
let view = null;
for (let i = 0; i < 30 && !view?.online; i++) { await mac.waitForTimeout(500); view = (await mac.evaluate(() => window.rose.autoView())).phone; }
console.log('mac online:', view?.online, 'link host:', view?.link && new URL(view.link).host);

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'] });
const phone = await ctx.newPage();
const errors = [];
phone.on('pageerror', (e) => errors.push(String(e)));
// The QR link carries code and PIN: no typing. Then a reload from the bare page must stay paired.
await phone.goto(view.link);
await phone.waitForSelector('#input', { state: 'visible', timeout: 30000 });
const pinAsked = await phone.isVisible('#pairPin');
await phone.waitForTimeout(2000);
await phone.goto(new URL(view.link).origin + '/');
await phone.waitForSelector('#input', { state: 'visible', timeout: 30000 });
const pinAskedAfterReload = await phone.isVisible('#pairPin');
await phone.waitForTimeout(2500);
await phone.screenshot({ path: path.join(out, 'phone-home.png') });
const rooms = await phone.$$eval('#bizPick button', (b) => b.length);
// The home shows each room's open items from this Mac's real now.md files (a Mac build with roomStatus).
const roomCards = await phone.waitForSelector('#rooms .room', { timeout: 30000 }).then(() => phone.$$eval('#rooms .room', (r) => r.length), () => 0);
await phone.screenshot({ path: path.join(out, 'phone-home-rooms.png') });
await phone.click('#enginePick .eng-free');
await phone.fill('#input', 'HQ-TEST-MARKER. Reply only: ok');
await phone.click('#send');
await phone.waitForSelector('#send.stop', { timeout: 90000 }).catch(() => {}); // a busy Mac starts the chat late
for (let i = 0; i < 180 && (await phone.$('#send.stop')); i++) await phone.waitForTimeout(500); // Stop shows while it works
const reply = await phone.evaluate(() => document.querySelector('#talk, .talk, main')?.innerText ?? '');
const answered = reply.split('HQ-TEST-MARKER. Reply only: ok').slice(1).join(' ').replace(/Working…|Stop|Send/g, '');
await phone.screenshot({ path: path.join(out, 'phone-chat.png') });
console.log(JSON.stringify({ pinAsked, pinAskedAfterReload, rooms, roomCards, gotOk: /\bok\b/i.test(answered), tail: reply.slice(-120), errors }, null, 1));
await browser.close();
await app.close();
