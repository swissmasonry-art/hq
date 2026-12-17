// The orb rests when nobody is at the Mac: run while the Mac has had no keyboard or mouse for 3+ minutes (idle > 180 s), then frames must stop. Asserts nothing when someone is using the Mac.
import { _electron as electron } from 'playwright';
const userData = (await import('./tmp.mjs')).userData();
const app = await electron.launch({ args: ['.'], env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, HQ_ORB_IDLE: '1', TMPDIR: process.env.TMPDIR } });
const w = await app.firstWindow();
await w.waitForFunction(() => window.__rose?.rose, null, { timeout: 60000 });
const idle = Number((await import("node:child_process")).execSync("ioreg -c IOHIDSystem | awk '/HIDIdleTime/ {print int($NF/1000000000); exit}'"));
const f = async () => (await w.evaluate(() => window.__rose.rose())).frames;
await w.waitForTimeout(8000);
const a = await f(); await w.waitForTimeout(3000); const b = await f();
console.log(JSON.stringify({ idle, framesA: a, framesB: b, stopped: a === b }));
if (idle > 200 && a !== b) process.exitCode = 1;
await app.close();
