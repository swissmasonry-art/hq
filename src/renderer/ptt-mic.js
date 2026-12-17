// The Mac's mic button drives the terminal's push-to-talk engine (src/main/ptt.js), not a browser recorder.
// Same shape as Mic in mic.js, so the composer code stays as it was.
export class PttMic {
  recording = false;
  level = 0;   // feeds the rose: a pulse on every new word
  peak = 0;
  chunks = [];
  partial = '';
  onPartial = null; // (text) => void
  onEnd = null;     // (reason) => void: the take ended without a stop from here (the tool failed or quit)
  #started = 0;
  #waiter = null;
  #last = { text: '' };

  constructor() {
    window.rose.on('ptt', (e) => this.#on(e));
    setInterval(() => { this.level *= 0.86; }, 50);
  }

  #on(e) {
    if (e.partial != null && e.partial !== this.partial) {
      this.partial = e.partial;
      this.level = 0.6;
      this.onPartial?.(e.partial);
    }
    if (e.phase !== 'done' && e.phase !== 'failed') return;
    this.#last = e.phase === 'done' ? { text: e.text ?? '', peak: 1, reason: e.reason } : { text: '', note: e.note, reason: 'failed' };
    const wasRecording = this.recording;
    this.recording = false;
    const waiter = this.#waiter;
    this.#waiter = null;
    if (waiter) waiter(this.#last);
    else if (wasRecording && !e.cancelled) this.onEnd?.(this.#last.reason);
  }

  async start() {
    const res = await window.rose.pttStart();
    if (!res?.ok) throw new Error(res?.note ?? 'push-to-talk');
    Object.assign(this, { recording: true, partial: '', peak: 1 });
    this.#started = Date.now();
    this.#last = { text: '' };
  }

  seconds() { return this.recording ? Math.floor((Date.now() - this.#started) / 1000) : 0; }

  stop() {
    if (!this.recording) return Promise.resolve(this.#last);
    this.recording = false; // the final pass runs now: a second stop, Cmd+. or Esc must not touch this take
    return new Promise((resolve) => { this.#waiter = resolve; window.rose.pttStop(); });
  }

  cancel() {
    this.recording = false;
    this.#waiter = null;
    window.rose.pttCancel();
  }
}
