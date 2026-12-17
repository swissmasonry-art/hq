import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { userData } from './tmp.mjs';

const dir = userData();
process.env.HOME = dir;
const { geminiRun } = await import('../src/main/gemini.js');
const { computer } = await import('../src/main/perplexity.js');

test('Gemini escalates against a child that holds the pipe after its leader exits', { timeout: 7000 }, async () => {
  const ac = new AbortController();
  let pid;
  const descendant = "process.on('SIGTERM', () => {}); process.stdout.write(JSON.stringify({ pid: process.pid }) + '\\n'); setInterval(() => {}, 1000);";
  const leader = `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(descendant)}], { stdio: 'inherit' });`;
  const result = geminiRun({ bin: process.execPath, args: ['-e', leader], cwd: dir, signal: ac.signal }, (ev) => {
    pid = ev.pid;
    ac.abort();
  });
  try {
    const winner = await Promise.race([result.then(() => 'closed'), sleep(4500, 'still running', { ref: false })]);
    assert.equal(winner, 'closed');
  } finally { if (pid) try { process.kill(pid, 'SIGKILL'); } catch { /* already reaped */ } }
});

test('Perplexity abort waits for a signal-resistant client to exit', { timeout: 7000 }, async () => {
  const ready = path.join(dir, 'ready');
  const ac = new AbortController();
  const script = `process.on('SIGINT', () => {}); require('node:fs').writeFileSync(${JSON.stringify(ready)}, String(process.pid)); setInterval(() => {}, 1000);`;
  const result = computer(['-e', script], '', ac.signal, process.execPath);
  try {
    for (let i = 0; !fs.existsSync(ready) && i < 150; i++) await sleep(20);
    const pid = Number(fs.readFileSync(ready, 'utf8'));
    ac.abort();
    await assert.rejects(result, { name: 'AbortError' });
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  } finally {
    if (fs.existsSync(ready)) try { process.kill(Number(fs.readFileSync(ready, 'utf8')), 'SIGKILL'); } catch { /* already reaped */ }
  }
});
