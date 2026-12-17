// A turn cut off by a crash or restart is picked up once on the next launch: recent ones only, never twice within
// RESUME_GAP. Throwaway HOME, no model call (send is stubbed). node test/resume.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-resume-'));
process.env.HOME = home;
const { Engine, RESUME_WINDOW, RESUME_GAP, RESUME_TEXT } = await import('../src/main/engine.js');
const { loadState, state } = await import('../src/main/state.js');
loadState(fs.mkdtempSync(path.join(home, 'userdata-')));
const now = Date.now();
state.runs = {
  fresh: { biz: 'home', title: 'A', engine: 'claude', status: 'in_corso', startedAt: now - 60_000 },
  old: { biz: 'home', title: 'B', engine: 'claude', status: 'in_corso', startedAt: now - RESUME_WINDOW - 1000 },
  looped: { biz: 'home', title: 'C', engine: 'glm', status: 'in_corso', startedAt: now - 60_000, lastResume: now - RESUME_GAP + 60_000 },
  done: { biz: 'home', title: 'D', engine: 'claude', status: 'finita', startedAt: now - 60_000 },
};
const engine = new Engine({ emit: () => {}, notify: () => {}, isFocused: () => true, speak: () => {} });
assert.deepEqual(engine.interrupted, ['fresh'], 'only a recent cut-off turn not resumed in the last RESUME_GAP');
assert.equal(state.runs.old.reason, 'interrotta', 'every cut-off turn is still marked interrupted');
const sent = [];
engine.send = (msg) => { sent.push(msg); return { ok: true, id: msg.id }; };
engine.resumeInterrupted();
assert.deepEqual(sent, [{ id: 'fresh', biz: 'home', text: RESUME_TEXT, title: 'A' }]);
assert.ok(state.runs.fresh.lastResume >= now, 'the resume is stamped so a crash loop cannot repeat it');
engine.resumeInterrupted();
assert.equal(sent.length, 1, 'once per launch');
console.log('resume ok');
