// Web Audio synth — every sound is generated in code. No audio files.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engine = null;
    this.muted = false;
    try {
      this.muted = localStorage.getItem("apexlane_muted") === "1";
    } catch (_) {}
  }

  // Must be called from a user gesture (browser autoplay policy).
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    this.noiseBuf = this._makeNoise();
  }

  setMuted(m) {
    this.muted = m;
    try {
      localStorage.setItem("apexlane_muted", m ? "1" : "0");
    } catch (_) {}
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.03);
  }

  _makeNoise() {
    const len = this.ctx.sampleRate * 1;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  startEngine() {
    if (!this.ctx || this.engine) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    sub.type = "square";
    osc.frequency.value = 55;
    sub.frequency.value = 27.5;
    filt.type = "lowpass";
    filt.frequency.value = 420;
    filt.Q.value = 6;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.3);
    osc.connect(filt);
    sub.connect(filt);
    filt.connect(gain);
    gain.connect(this.master);
    osc.start();
    sub.start();
    this.engine = { osc, sub, filt, gain };
  }

  // speed01: 0..1 normalized speed; boost adds a brighter tone
  updateEngine(speed01, boost) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    const f = 50 + speed01 * 85 + (boost ? 25 : 0);
    this.engine.osc.frequency.setTargetAtTime(f, t, 0.08);
    this.engine.sub.frequency.setTargetAtTime(f / 2, t, 0.08);
    this.engine.filt.frequency.setTargetAtTime(380 + speed01 * 900 + (boost ? 700 : 0), t, 0.1);
  }

  stopEngine() {
    if (!this.engine) return;
    const { osc, sub, gain } = this.engine;
    const t = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, 0.05);
    osc.stop(t + 0.4);
    sub.stop(t + 0.4);
    this.engine = null;
  }

  _tone(freq, dur, type = "sine", vol = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  _noise(dur, vol, filterType, f0, f1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.setValueAtTime(f0, t);
    filt.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur);
  }

  laneChange() {
    this._noise(0.09, 0.08, "bandpass", 2400, 900);
  }
  coin() {
    this._tone(988, 0.08, "square", 0.08);
    this._tone(1319, 0.16, "square", 0.08, null, 0.07);
  }
  nitro() {
    this._noise(0.6, 0.22, "bandpass", 400, 4000);
    this._tone(220, 0.5, "sawtooth", 0.07, 880);
  }
  crash() {
    this._noise(0.9, 0.5, "lowpass", 3000, 120);
    this._tone(110, 0.6, "triangle", 0.35, 30);
  }
  start() {
    [440, 440, 880].forEach((f, i) => this._tone(f, i === 2 ? 0.35 : 0.12, "square", 0.07, null, i * 0.16));
  }
  saved() {
    [660, 880, 1175].forEach((f, i) => this._tone(f, 0.14, "triangle", 0.12, null, i * 0.08));
  }
}
