// Plays the greeting clips (macOS say, generated once into assets/voice) through Web Audio; the analyser feeds the rose.
const FILES = ['good-morning', 'good-afternoon', 'good-evening', 'good-night', 'systems', 'none', 'one', 'several'];

export const greetingFor = (hour) => {
  if (hour < 5) return { word: 'Good night', file: 'good-night' };
  if (hour < 13) return { word: 'Good morning', file: 'good-morning' };
  if (hour < 18) return { word: 'Good afternoon', file: 'good-afternoon' };
  return { word: 'Good evening', file: 'good-evening' };
};

export class Voice {
  debug = { started: 0, ended: 0, cancelled: 0, clips: [], lastSequence: [], playing: false, maxAmp: 0 };
  amp = 0;
  token = 0;
  source = null;
  buffers = new Map();

  constructor() {
    this.ctx = new AudioContext();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.connect(this.ctx.destination);
    this.samples = new Uint8Array(this.analyser.fftSize);
    this.ready = Promise.all(FILES.map(async (name) => {
      const res = await fetch(`assets/voice/${name}.wav`);
      this.buffers.set(name, await this.ctx.decodeAudioData(await res.arrayBuffer()));
    }));
    setInterval(() => this.sample(), 33);
  }

  sample() {
    if (!this.debug.playing) { this.amp *= 0.8; return; }
    this.analyser.getByteTimeDomainData(this.samples);
    let sum = 0;
    for (const v of this.samples) sum += ((v - 128) / 128) ** 2;
    const rms = Math.sqrt(sum / this.samples.length);
    this.amp += (Math.min(1, rms * 4) - this.amp) * 0.5;
    if (this.amp > this.debug.maxAmp) this.debug.maxAmp = this.amp;
  }

  queue = [];
  decoding = Promise.resolve();
  onSpeechEnd = null;

  // Kokoro sentences from the main process, played in order through the analyser (the rose follows the voice).
  enqueue(bytes, last = false) {
    const token = this.token;
    const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    this.decoding = this.decoding.then(async () => {
      const buf = await this.ctx.decodeAudioData(data).catch(() => null);
      if (token !== this.token) return;
      if (buf) this.queue.push({ buf, last });
      else if (last) this.onSpeechEnd?.();
      if (!this.draining) this.drain(token);
    });
  }

  async drain(token) {
    this.draining = true;
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.debug.playing = true;
    while (this.queue.length && token === this.token) {
      const { buf, last } = this.queue.shift();
      this.debug.clips.push('kokoro');
      await new Promise((resolve) => {
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.analyser);
        src.onended = resolve;
        this.source = src;
        src.start();
      });
      if (last && token === this.token) this.onSpeechEnd?.();
    }
    this.draining = false;
    if (token === this.token) { this.debug.playing = false; this.source = null; }
  }

  cancel() {
    this.queue = [];
    this.draining = false;
    this.token += 1;
    if (this.debug.playing) this.debug.cancelled += 1;
    this.debug.playing = false;
    if (this.source) {
      this.source.onended = null;
      try { this.source.stop(); } catch { /* already over */ }
      this.source = null;
    }
  }

  async greet(openCount, hour = new Date().getHours()) {
    const count = openCount === 0 ? 'none' : openCount === 1 ? 'one' : 'several';
    await this.play([greetingFor(hour).file, 'systems', count]);
  }

  async play(names) {
    this.cancel();
    const token = this.token;
    await this.ready;
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (token !== this.token) return;
    this.debug.started += 1;
    this.debug.lastSequence = names;
    this.debug.playing = true;
    for (const name of names) {
      await new Promise((resolve) => {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers.get(name);
        src.connect(this.analyser);
        src.onended = resolve;
        this.source = src;
        this.debug.clips.push(name);
        src.start();
      });
      if (token !== this.token) return;
    }
    this.source = null;
    this.debug.playing = false;
    this.debug.ended += 1;
  }

  // A short two-note sound for notifications, generated here: no file, no network.
  ping() {
    const t = this.ctx.currentTime;
    for (const [freq, at] of [[880, 0], [1320, 0.09]]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t + at);
      gain.gain.exponentialRampToValueAtTime(0.12, t + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.16);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t + at);
      osc.stop(t + at + 0.18);
    }
  }
}
