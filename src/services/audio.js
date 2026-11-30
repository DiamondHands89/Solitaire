// Procedural sound via WebAudio: no audio files to ship or license.
// The palette is "crystal and velvet": soft felt taps for cards, glass-bell
// chimes (inharmonic partials) for foundation plays, and a shimmering delay
// tail on everything.

const PENTATONIC = [0, 2, 4, 7, 9];
const noteFreq = (semitonesFromA4) => 440 * Math.pow(2, semitonesFromA4 / 12);

export class Sfx {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.6;
      const delay = this.ctx.createDelay(1);
      delay.delayTime.value = 0.19;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.3;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.28;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 4200;
      this.master.connect(this.ctx.destination);
      this.master.connect(delay);
      delay.connect(lp);
      lp.connect(fb);
      fb.connect(delay);
      lp.connect(wet);
      wet.connect(this.ctx.destination);
      // One second of white noise for taps and swishes.
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  tone(freq, dur, { type = 'sine', vol = 0.15, attack = 0.004, glide = 0, delay = 0 } = {}) {
    if (!this.enabled || !this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (glide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * glide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise(dur, { vol = 0.1, freq = 2000, q = 1, type = 'bandpass', delay = 0, sweep = 0 } = {}) {
    if (!this.enabled || !this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (sweep) f.frequency.exponentialRampToValueAtTime(freq * sweep, t0 + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.02);
  }

  /** Glass bell: a fundamental plus inharmonic partials with fast decay. */
  bell(freq, { vol = 0.08, delay = 0, dur = 0.9 } = {}) {
    const nyquist = (this.ctx?.sampleRate || 44100) / 2 - 500;
    [[1, 1, 1], [2.76, 0.55, 0.45], [5.4, 0.3, 0.22], [8.93, 0.18, 0.1]].forEach(([m, d, v]) => {
      if (freq * m < nyquist) this.tone(freq * m, dur * d, { vol: vol * v, delay });
    });
  }

  place() {
    this.noise(0.05, { vol: 0.12, freq: 2600, q: 0.8 });
    this.tone(150, 0.06, { type: 'sine', vol: 0.06, glide: 0.6 });
  }

  flip() {
    this.noise(0.08, { vol: 0.07, freq: 3200, q: 0.7, type: 'highpass', sweep: 1.6 });
  }

  draw() {
    this.noise(0.09, { vol: 0.08, freq: 1800, q: 0.6, sweep: 2.2 });
  }

  recycle() {
    for (let i = 0; i < 6; i++) this.noise(0.04, { vol: 0.05, freq: 2200 + i * 150, q: 1, delay: i * 0.03 });
  }

  deal() {
    for (let i = 0; i < 14; i++) this.noise(0.035, { vol: 0.05, freq: 2400 + (i % 3) * 300, q: 1.2, delay: i * 0.045 });
  }

  /** Foundation play: chimes climb the scale as the foundations fill. */
  found(count = 0) {
    const step = Math.min(count, 51);
    const deg = step % PENTATONIC.length;
    const oct = Math.floor(step / PENTATONIC.length) % 3;
    this.bell(noteFreq(PENTATONIC[deg] + 12 * oct + 3), { vol: 0.07 });
  }

  invalid() {
    this.tone(170, 0.12, { type: 'triangle', vol: 0.05, glide: 0.8 });
  }

  hint() {
    [0, 7, 12].forEach((s, i) => this.bell(noteFreq(s + 10), { vol: 0.04, delay: i * 0.06, dur: 0.5 }));
  }

  loupe() {
    this.tone(880, 0.6, { vol: 0.04, glide: 1.5 });
    this.bell(noteFreq(19), { vol: 0.04, delay: 0.1 });
  }

  coin() {
    this.bell(noteFreq(22), { vol: 0.05, dur: 0.4 });
    this.bell(noteFreq(27), { vol: 0.05, dur: 0.5, delay: 0.07 });
  }

  click() {
    this.tone(1100, 0.04, { vol: 0.035 });
  }

  stuck() {
    this.tone(330, 0.5, { type: 'triangle', vol: 0.06, glide: 0.5 });
    this.tone(247, 0.6, { vol: 0.05, glide: 0.5, delay: 0.12 });
  }

  win() {
    const seq = [0, 4, 7, 12, 16, 19, 24, 28, 31];
    seq.forEach((s, i) => this.bell(noteFreq(s + 3), { vol: 0.07, delay: i * 0.085, dur: 1.2 }));
    this.noise(1.6, { vol: 0.025, freq: 6000, q: 0.5, type: 'highpass', delay: 0.2 });
  }
}
