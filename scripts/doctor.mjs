// npm run doctor: the same checks as Doctor in HQ, from the terminal. Exit code 1 when a check is red.
// From here macOS judges the terminal's permissions, not HQ's; the phone link, connectors and plan are known inside HQ only.
// state.json is only stat'ed for its mode, never read: it holds the phone pairing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDoctor, runTool, worst } from '../src/main/doctor.js';

const MODELS = path.join(os.homedir(), 'Library', 'Application Support', 'HQ', 'models');
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const MARK = { green: 'ok  ', yellow: 'look', red: 'FIX ', skip: '--  ' };
const VOICE_FLAG = '--voice';
const VOICE_TIMEOUT = 120000;

// The voice check's own process: Kokoro from HQ's model cache (never downloads), prints the WAV size.
if (process.argv.includes(VOICE_FLAG)) {
  const { env } = await import('@huggingface/transformers');
  env.cacheDir = MODELS;
  env.allowRemoteModels = false;
  const { KokoroTTS } = await import('kokoro-js');
  const tts = await KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'cpu' });
  const audio = await tts.generate('Test.', { voice: 'af_heart' });
  console.log(`bytes:${44 + audio.audio.length * 2}`);
  process.exit(0);
}

// onnxruntime aborts while node exits after it ran, so Kokoro runs in a child: only its printed size counts.
async function speakTest() {
  if (!fs.existsSync(MODELS)) return 0;
  const res = await runTool(process.execPath, [fileURLToPath(import.meta.url), VOICE_FLAG], VOICE_TIMEOUT);
  return Number(/bytes:(\d+)/.exec(res.stdout)?.[1] ?? 0);
}

const report = await runDoctor({ inApp: false, packaged: false, speakTest, ttsTimeout: VOICE_TIMEOUT, servers: null, week: null });
for (const c of report.checks) {
  console.log(`${MARK[c.level]} ${c.name}: ${c.note}`);
  if (c.fix && c.level !== 'green') console.log(`      fix: ${c.fix}`);
}
const level = worst(report.checks);
console.log(`\nDoctor: ${level}`);
process.exit(level === 'red' ? 1 : 0);
