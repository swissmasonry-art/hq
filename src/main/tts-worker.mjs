// Kokoro-82M (Apache 2.0) on the CPU, in its own Electron utility process so the window never stutters.
// fp32 measured 2x faster than real time on this Intel i7 (q8 was 3x slower). Model cache: userData/models.
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let tts = null;

// 16-bit mono WAV from Kokoro's float samples: the format every player here decodes.
function wav(samples, rate) {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + samples.length * 2, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return out;
}

process.parentPort.on('message', async ({ data }) => {
  try {
    if (data.type === 'init') {
      env.cacheDir = data.cacheDir;
      tts = await KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'cpu' });
      await tts.generate('Ready.', { voice: data.voice }); // the first run is the slow one: pay it now
      process.parentPort.postMessage({ type: 'ready' });
    } else if (data.type === 'say') {
      const audio = await tts.generate(data.text, { voice: data.voice, speed: data.speed ?? 1 });
      process.parentPort.postMessage({ type: 'audio', id: data.id, wav: wav(audio.audio, audio.sampling_rate) });
    }
  } catch (err) {
    process.parentPort.postMessage({ type: 'error', id: data.id ?? null, message: String(err?.message ?? err).slice(0, 200) });
  }
});
