// Records the microphone and turns it into a 16 kHz mono wav. The level drives the rose.
// No time limit here: whoever records cuts it into pieces (cut()) and only the person stops it.
const RATE = 16000;

function toWav(samples) {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at, s) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); out.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, RATE, true); out.setUint32(28, RATE * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  text(36, 'data'); out.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    out.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Uint8Array(out.buffer);
}

export class Mic {
  recording = false;
  level = 0;
  peak = 0;
  startedAt = 0;
  chunks = [];
  stream = null;
  ctx = null;
  onInterrupt = null; // (why) => void: a call, Siri or another app took the audio, or the microphone went away

  async start() {
    this.ctx = new AudioContext(); // before any wait: iPhones start audio only inside the tap
    const resumed = this.ctx.resume();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      await this.ctx.audioWorklet.addModule('mic-worklet.js');
    } catch (err) {
      this.close();
      throw err;
    }
    const source = this.ctx.createMediaStreamSource(this.stream);
    const node = new AudioWorkletNode(this.ctx, 'rose-mic', { numberOfOutputs: 1 });
    this.chunks = [];
    this.peak = 0;
    node.port.onmessage = ({ data }) => {
      this.chunks.push(data);
      let sum = 0;
      for (const v of data) {
        sum += v * v;
        const a = Math.abs(v);
        if (a > this.peak) this.peak = a;
      }
      const target = Math.min(1, Math.sqrt(sum / data.length) * 6);
      this.level += (target - this.level) * 0.25;
    };
    source.connect(node);
    node.connect(this.ctx.destination); // silent: the worklet writes nothing to its output
    const ctx = this.ctx;
    ctx.onstatechange = () => { if (this.recording && this.ctx === ctx && ctx.state !== 'running') this.onInterrupt?.(ctx.state); };
    for (const track of this.stream.getTracks()) track.onended = () => { if (this.recording) this.onInterrupt?.('ended'); };
    await resumed;
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.startedAt = Date.now();
    this.recording = true;
  }

  seconds() {
    return this.recording ? Math.floor((Date.now() - this.startedAt) / 1000) : 0;
  }

  close() {
    this.recording = false;
    this.level = 0;
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  cancel() {
    this.close();
    this.chunks = [];
  }

  async stop() {
    const out = this.cut(); // cut() reads the sample rate before the context closes
    this.close();
    return out;
  }

  // The words so far as a wav; the microphone stays open (the phone's conversation mode).
  async cut() {
    const rate = this.ctx.sampleRate;
    const chunks = this.chunks;
    const peak = this.peak;
    this.chunks = [];
    this.peak = 0;
    const length = chunks.reduce((n, c) => n + c.length, 0);
    if (!length) return { wav: null, peak: 0 };
    const offline = new OfflineAudioContext(1, Math.ceil((length * RATE) / rate), RATE);
    const buffer = offline.createBuffer(1, length, rate);
    const data = buffer.getChannelData(0);
    let at = 0;
    for (const c of chunks) { data.set(c, at); at += c.length; }
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(offline.destination);
    source.start();
    const done = await offline.startRendering();
    return { wav: toWav(done.getChannelData(0)), peak };
  }
}
