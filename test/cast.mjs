// Every engine's character (2026-12-12): the work strip walks the working engine's own character, the marks in tabs
// and chips are characters (busy while working, idle after), and the Live map opens, draws and empties on close.
// No model call: the events come from the main process. Screenshots in test-output/cast-*.png.
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve(process.env.HQ_SMOKE_SHOTS ?? 'test-output');
fs.mkdirSync(out, { recursive: true });
const userData = (await import('./tmp.mjs')).userData();
const app = await electron.launch({ args: ['.'], env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', HQ_TEST_USERDATA: userData, TMPDIR: process.env.TMPDIR } });
const win = await app.firstWindow();
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
await win.emulateMedia({ reducedMotion: 'no-preference' });
const emit = (channel, payload) => app.evaluate(({ BrowserWindow }, [c, p]) => BrowserWindow.getAllWindows()[0].webContents.send(c, p), [channel, payload]);
const conv = '00000000-0000-4000-8000-0000000ca575';
await win.waitForFunction(() => document.querySelectorAll('#roomSelect option').length > 0);
await win.evaluate((id) => window.__rose.open(id, 'Cast check'), conv);
await win.waitForTimeout(500);
const biz = await win.evaluate(() => document.querySelector('#roomSelect')?.value);

const seen = {};
for (const engine of ['codex', 'glm', 'gemini', 'free', 'perplexity', 'local', 'claude']) {
  await emit('conv:state', { id: conv, biz, engine, state: 'running', at: Date.now(), anyRunning: true });
  await win.waitForTimeout(1400);
  seen[engine] = await win.evaluate(() => {
    const stage = document.querySelector('.clawd-stage');
    return {
      strip: stage?.classList.contains('busy') ? stage.dataset.engine : null,
      guy: Boolean(stage?.querySelector('.clawd-guy svg.pix .pf path')),
      tab: document.querySelector('.tab[aria-selected="true"] .tab-eng .eng-pix.working') ? 'working' : document.querySelector('.tab .tab-eng .eng-pix') ? 'idle' : 'letter',
      live: document.getElementById('mapOpen').classList.contains('on'),
    };
  });
  if (seen[engine].strip !== engine || !seen[engine].guy) errors.push(`${engine} strip: ${JSON.stringify(seen[engine])}`);
  if (seen[engine].tab !== 'working') errors.push(`${engine} tab mark: ${seen[engine].tab}`);
  await win.screenshot({ path: path.join(out, `cast-${engine}.png`) });
}

// A delegate chip: the helper's character works while it waits, cheers when the job is back, then rests.
await emit('conv:chip', { id: conv, toolId: 'cast-t1', label: 'Gemini is working on: Find the venue list', waiting: true, delegate: 'gemini' });
await win.waitForTimeout(400);
const chipBusy = await win.evaluate(() => Boolean(document.querySelector('.chip.delegate[data-engine="gemini"] .eng-pix.working')));
await win.screenshot({ path: path.join(out, 'cast-chip.png') });

// Helpers at work: the strip plays the centerpiece's pair scene, travels, takes turns, holds still with Reduce Motion
// and folds back to the lone character as the helper commands finish (2026-12-15).
const strip = () => win.evaluate(() => {
  const s = document.querySelector('.clawd-stage');
  const canvas = s.querySelector('canvas.clawd-team');
  return { team: s.classList.contains('team'), scene: s.dataset.scene ?? null, helper: s.dataset.helper ?? null, pix: canvas?.dataset.pix ?? null,
    image: canvas?.toDataURL() ?? null, x: Math.round(new DOMMatrixReadOnly(getComputedStyle(s.querySelector('.clawd-guy')).transform).m41),
    height: Math.round(s.getBoundingClientRect().height), rose: window.__rose.rose().scene };
});
const pair = await strip();
if (!pair.team || pair.scene !== 'star-chart' || pair.pix !== 'team-star-chart' || pair.rose !== 'star-chart') errors.push(`strip pair scene: ${JSON.stringify({ ...pair, image: Boolean(pair.image) })}`);
await win.screenshot({ path: path.join(out, 'cast-strip-team.png') });
await emit('conv:chip', { id: conv, toolId: 'cast-t2', label: 'Local is working on: Check the fleet', waiting: true, delegate: 'local' });
const turns = new Set(), spots = new Set(), images = new Set();
for (let i = 0; i < 16; i++) { const s = await strip(); turns.add(s.helper); spots.add(s.x); images.add(s.image); await win.waitForTimeout(500); }
if (!turns.has('gemini') || !turns.has('local')) errors.push(`strip turns: ${[...turns]}`);
if (spots.size < 2) errors.push(`the team scene did not travel: ${[...spots]}`);
if (images.size < 4) errors.push(`the team scene did not animate: ${images.size} frames`);
await win.emulateMedia({ reducedMotion: 'reduce' });
await win.waitForTimeout(300);
const held = [await strip()];
await win.waitForTimeout(900);
held.push(await strip());
if (!held[0].team || held[0].image !== held[1].image || held[0].x !== held[1].x) errors.push('Reduce Motion did not hold the strip team scene');
await win.emulateMedia({ reducedMotion: 'no-preference' });
await emit('conv:chip-update', { id: conv, toolId: 'cast-t2', label: 'Local worked on: Check the fleet', result: 'All three up.' });
await emit('conv:chip-update', { id: conv, toolId: 'cast-t1', label: 'Gemini worked on: Find the venue list', result: 'Twelve venues.' });
await win.waitForTimeout(200);
const chipCheer = await win.evaluate(() => document.querySelector('.chip.delegate[data-engine="gemini"] .eng-pix')?.dataset.pix);
await win.waitForFunction(() => document.querySelector('.chip.delegate[data-engine="gemini"] .eng-pix:not(.working)'), null, { timeout: 5000 }).catch(() => {});
const alone = await strip();
if (alone.team || alone.scene || !(await win.evaluate(() => Boolean(document.querySelector('.clawd-stage .clawd-guy svg.clawd-pix'))))) errors.push(`strip after the helpers: ${JSON.stringify({ ...alone, image: Boolean(alone.image) })}`);
const chipDone = await win.evaluate(() => Boolean(document.querySelector('.chip.delegate[data-engine="gemini"] .eng-pix:not(.working)')));
if (!chipBusy || chipCheer !== 'gemini-done' || !chipDone) errors.push(`delegate chip character: busy ${chipBusy}, cheer ${chipCheer}, rests ${chipDone}`);

// The Live map: all eight engines (map.js ORDER), links drawn, nothing left behind once closed.
await win.click('#mapOpen');
await win.waitForSelector('#mapPanel .map-engine', { timeout: 8000 }).catch(() => errors.push('map did not open'));
await win.waitForTimeout(1500);
const map = await win.evaluate(() => ({
  engines: document.querySelectorAll('#mapPanel .map-engine').length,
  roots: document.querySelectorAll('#mapPanel .map-root').length,
  links: document.querySelectorAll('#mapPanel .map-links path').length,
  sub: document.querySelector('#mapPanel .map-sub')?.textContent,
}));
await win.screenshot({ path: path.join(out, 'cast-map.png') });
await win.keyboard.press('Escape');
await win.waitForTimeout(200);
const closed = await win.evaluate(() => ({ hidden: document.getElementById('mapPanel').hidden, kids: document.getElementById('mapPanel').childElementCount }));
if (map.engines !== 8) errors.push(`map engines: ${JSON.stringify(map)}`);
if (map.roots && !map.links) errors.push(`map has work but no links: ${JSON.stringify(map)}`);
if (!closed.hidden || closed.kids) errors.push(`map after Escape: ${JSON.stringify(closed)}`);

// The new-chat menu: each terminal carries its engine's character.
await win.click('.tab-new').catch(() => errors.push('no + button'));
await win.waitForTimeout(300);
const menuMarks = await win.evaluate(() => [...document.querySelectorAll('.new-item')].filter((b) => b.querySelector('.eng-pix')).length);
await win.screenshot({ path: path.join(out, 'cast-menu.png') });
await win.keyboard.press('Escape');
if (menuMarks < 4) errors.push(`new menu characters: ${menuMarks}`);

await emit('conv:run-end', { id: conv, status: 'fermata', note: null, anyRunning: false });
await win.waitForTimeout(300);
const rested = await win.evaluate(() => ({ strip: document.querySelector('.clawd-stage')?.classList.contains('busy'), live: document.getElementById('mapOpen').classList.contains('on') }));
if (rested.strip || rested.live) errors.push(`after the run: ${JSON.stringify(rested)}`);
console.log(JSON.stringify({ seen, menuMarks, chipBusy, chipCheer, chipDone, strip: { scene: pair.scene, turns: [...turns], spots: spots.size, frames: images.size }, map, closed, rested, errors }, null, 1));
if (errors.length) process.exitCode = 1;
await app.close();
