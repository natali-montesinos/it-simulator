// Synthesized sound effects (no audio files), made with the Web Audio API.

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
const MUTE_KEY = 'itsim-muted';

export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
  }

  // Call inside a user gesture (browsers only start audio after one).
  unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) {
      try {
        this.ctx = new AC({ latencyHint: 'interactive' });
      } catch (_) {
        this.ctx = new AC();
      }
      const c = this.ctx;
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp);
      comp.connect(c.destination);
      const len = c.sampleRate * 2;
      this.white = c.createBuffer(1, len, c.sampleRate);
      const d = this.white.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  setMuted(m) {
    this.muted = m;
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  get ok() {
    return !!this.ctx && !this.muted;
  }

  _env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  _tone(type, f, t, dur, peak, fEnd, attack = 0.005) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (fEnd) o.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
    const g = c.createGain();
    this._env(g, t, attack, peak, dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
  }

  _noise(t, dur, peak, type, f, q, fEnd, attack = 0.003) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.white;
    const flt = c.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(f, t);
    if (fEnd) flt.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
    flt.Q.value = q;
    const g = c.createGain();
    this._env(g, t, attack, peak, dur);
    s.connect(flt);
    flt.connect(g);
    g.connect(this.master);
    s.start(t, Math.random() * 1.5);
    s.stop(t + attack + dur + 0.05);
  }

  get now() {
    return this.ctx.currentTime;
  }

  play(name) {
    if (typeof this[name] === 'function' && name !== 'play') this[name]();
  }

  click() {
    if (!this.ok) return;
    this._tone('sine', 900, this.now, 0.045, 0.07);
  }

  hover() {
    if (!this.ok) return;
    this._tone('sine', 1500, this.now, 0.025, 0.02);
  }

  step() {
    if (!this.ok) return;
    this._noise(this.now, 0.05, 0.05, 'lowpass', 420 + Math.random() * 120, 0.8);
  }

  blip(voice = 1) {
    if (!this.ok) return;
    this._tone('triangle', (330 + Math.random() * 60) * voice, this.now, 0.035, 0.035);
  }

  note() {
    if (!this.ok) return;
    const t = this.now;
    for (let i = 0; i < 4; i++) this._noise(t + i * 0.06, 0.045, 0.06, 'highpass', 3200 + i * 300, 0.7);
  }

  tick(minutes = 1) {
    if (!this.ok) return;
    const t = this.now;
    const n = Math.min(8, 2 + Math.floor(Math.log2(1 + minutes)));
    for (let i = 0; i < n; i++) this._tone('square', i % 2 ? 1700 : 2100, t + i * 0.09, 0.012, 0.025);
  }

  chime() {
    if (!this.ok) return;
    const t = this.now;
    [72, 76, 79, 84].forEach((m, i) => this._tone('triangle', midi(m), t + i * 0.09, 0.35, 0.12));
  }

  fail() {
    if (!this.ok) return;
    const t = this.now;
    [67, 63, 60].forEach((m, i) => this._tone('triangle', midi(m), t + i * 0.16, 0.32, 0.1));
  }

  buzz() {
    if (!this.ok) return;
    this._tone('square', 150, this.now, 0.22, 0.05, 120);
  }

  plug() {
    if (!this.ok) return;
    const t = this.now;
    this._noise(t, 0.05, 0.25, 'bandpass', 1800, 1.5);
    this._tone('sine', 140, t, 0.08, 0.15, 90);
  }

  whir() {
    if (!this.ok) return;
    const t = this.now;
    this._tone('sawtooth', 70, t, 1.6, 0.03, 180, 0.4);
    this._noise(t, 1.8, 0.05, 'bandpass', 600, 2, 2400, 0.5);
  }

  feed() {
    if (!this.ok) return;
    const t = this.now;
    this._noise(t, 0.6, 0.07, 'bandpass', 1200, 1.2, 2600, 0.05);
    for (let i = 0; i < 3; i++) this._tone('square', 300, t + 0.1 + i * 0.16, 0.02, 0.025);
  }

  phone() {
    if (!this.ok) return;
    const t = this.now;
    // dial tone blips, then a little hold-music phrase
    for (let i = 0; i < 2; i++) this._tone('sine', 440, t + i * 0.35, 0.22, 0.05);
    [72, 74, 76, 79, 76, 74].forEach((m, i) => this._tone('triangle', midi(m), t + 0.8 + i * 0.18, 0.16, 0.05));
  }

  typing() {
    if (!this.ok) return;
    const t = this.now;
    for (let i = 0; i < 9; i++) this._noise(t + i * 0.07 + Math.random() * 0.03, 0.025, 0.08, 'highpass', 2500, 0.8);
  }

  rummage() {
    if (!this.ok) return;
    const t = this.now;
    for (let i = 0; i < 3; i++) this._noise(t + i * 0.11, 0.08, 0.05, 'bandpass', 900 + Math.random() * 600, 1);
  }

  door() {
    if (!this.ok) return;
    const t = this.now;
    this._tone('sawtooth', 210, t, 0.5, 0.018, 260, 0.1);
    this._noise(t + 0.45, 0.1, 0.1, 'lowpass', 300, 1);
  }
}
