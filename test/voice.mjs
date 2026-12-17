// Voice: Kokoro loads in its own process, a voice-flagged reply (free net, $0) is spoken through the window.
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('test-output');
const userData = (await import('./tmp.mjs')).userData(); // a fresh profile; day-old ones are cleared
const app = await electron.launch({ ...(process.env.HQ_APP ? { executablePath: process.env.HQ_APP, args: [] } : { args: ['.'] }), env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
await win.waitForTimeout(1200);
await win.screenshot({ path: path.join(out, 'red-opening-1s.png') });
await win.waitForTimeout(3500);
await win.screenshot({ path: path.join(out, 'red-home.png') });
const log = () => { try { return fs.readFileSync(path.join(userData, 'logs', 'hq.log'), 'utf8'); } catch { return ''; } };
const before = log().length;
for (let i = 0; i < 60 && !log().slice(before).includes('tts.ready'); i++) await win.waitForTimeout(500);
const readyAfterStart = log().slice(before).includes('tts.ready');
const res = await win.evaluate(() => window.rose.send({ biz: 'home', engine: 'free', voice: true, title: 'HQ-TEST-MARKER voice', text: 'HQ-TEST-MARKER. Reply with exactly this sentence: The rose is red and the voice is new.' }));
let clips = [];
for (let i = 0; i < 120 && !clips.includes('kokoro'); i++) { await win.waitForTimeout(500); clips = await win.evaluate(() => window.__rose.voice.clips.slice()); }
await win.waitForTimeout(1500);
console.log(JSON.stringify({ sent: res.ok, ttsReady: readyAfterStart, kokoroPlayed: clips.includes('kokoro'), clips: clips.slice(-6), ttsErrors: log().slice(before).split('\n').filter((l) => /tts\.(error|exit)/.test(l)).slice(0, 3) }, null, 1));
await app.close();
