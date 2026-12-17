// Renders the greeting clips in src/renderer/assets/voice with Kokoro (the same voice HQ speaks with).
// node scripts/make-voice.mjs [voice]   (default af_heart). No names: he asked not to be called by name.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'src/renderer/assets/voice');
env.cacheDir = path.join(os.homedir(), 'Library/Application Support/HQ/models');
const voice = process.argv[2] ?? 'af_heart';
const LINES = {
  'good-morning': 'Good morning.',
  'good-afternoon': 'Good afternoon.',
  'good-evening': 'Good evening.',
  'good-night': 'Working late, I see.',
  systems: 'Everything is up and running.',
  none: 'Nothing needs you right now.',
  one: 'One thing needs you.',
  several: 'A few things need you.',
};
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' });
fs.mkdirSync(dir, { recursive: true });
for (const [name, text] of Object.entries(LINES)) {
  const audio = await tts.generate(text, { voice });
  audio.save(path.join(dir, `${name}.wav`));
  console.log(name, (audio.audio.length / audio.sampling_rate).toFixed(2), 's');
}
