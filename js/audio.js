// ============================================================
// 糖果奇缘 · WebAudio 合成音效与背景音乐（零外部资源）
// ============================================================

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxOn = true;
    this.musicOn = true;
    this._noiseBuf = null;
    this._musicTimer = null;
    this._musicStep = 0;
    this.musicVolume = 0.045;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.85;
      this.master.connect(this.ctx.destination);
      this._buildNoise();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    if (this.musicOn) this.startMusic();
  }

  _buildNoise() {
    const len = Math.floor(this.ctx.sampleRate * 0.6);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._noiseBuf = buf;
  }

  setSfx(on) { this.sfxOn = !!on; }
  setMusic(on) {
    this.musicOn = !!on;
    if (this.musicOn) { if (this.ctx) this.startMusic(); }
    else this.stopMusic();
  }

  tone(freq, dur = 0.12, type = 'sine', gain = 0.12, delay = 0, endFreq = null) {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + Math.min(0.015, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(now); osc.stop(now + dur + 0.02);
  }

  noise(dur = 0.12, gain = 0.08, freq = 1200, q = 1, delay = 0) {
    if (!this.ctx || !this.master || !this._noiseBuf) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter); filter.connect(g); g.connect(this.master);
    src.start(now); src.stop(now + dur + 0.02);
  }

  play(name, opt = {}) {
    if (!this.sfxOn || !this.ctx) return;
    const combo = opt.combo || 1;
    switch (name) {
      case 'click':
        this.tone(660, 0.06, 'sine', 0.08); break;
      case 'swap':
        this.tone(380, 0.09, 'sine', 0.1, 0, 560); break;
      case 'invalid':
        this.tone(240, 0.13, 'triangle', 0.1, 0, 150);
        this.tone(180, 0.11, 'square', 0.04, 0.04, 120); break;
      case 'match': {
        const base = 440 * Math.pow(2, Math.min(combo - 1, 8) / 7);
        this.tone(base, 0.13, 'triangle', 0.11);
        this.tone(base * 1.25, 0.16, 'sine', 0.09, 0.045);
        if (combo >= 3) this.tone(base * 1.5, 0.2, 'sine', 0.08, 0.09);
        break;
      }
      case 'special_create':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.1, i * 0.045));
        break;
      case 'line':
        this.tone(960, 0.28, 'sawtooth', 0.08, 0, 200);
        this.noise(0.24, 0.07, 2600, 1.4); break;
      case 'bomb':
        this.tone(160, 0.32, 'sine', 0.22, 0, 45);
        this.noise(0.3, 0.14, 420, 0.8);
        this.tone(320, 0.18, 'triangle', 0.06, 0.05, 90); break;
      case 'rainbow':
        [523, 659, 784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.24, 'sine', 0.09, i * 0.055));
        this.noise(0.5, 0.05, 4200, 0.6, 0.05); break;
      case 'ice':
        this.noise(0.14, 0.09, 3400, 2.2);
        this.tone(1480, 0.16, 'sine', 0.07, 0, 980); break;
      case 'snow':
        this.noise(0.16, 0.06, 1800, 0.7); break;
      case 'chain':
        this.tone(1250, 0.12, 'square', 0.04, 0, 900);
        this.tone(1880, 0.1, 'triangle', 0.05, 0.03); break;
      case 'stone':
        this.noise(0.18, 0.12, 320, 0.8);
        this.tone(110, 0.18, 'square', 0.08, 0, 60); break;
      case 'star':
        this.tone(880, 0.18, 'sine', 0.1);
        this.tone(1320, 0.24, 'sine', 0.08, 0.07); break;
      case 'win':
        [523, 659, 784, 1046, 1318].forEach((f, i) => {
          this.tone(f, 0.34, 'triangle', 0.12, i * 0.11);
          this.tone(f * 2, 0.22, 'sine', 0.04, i * 0.11);
        });
        break;
      case 'lose':
        [440, 392, 330, 262].forEach((f, i) => this.tone(f, 0.26, 'triangle', 0.1, i * 0.13));
        break;
      case 'warning':
        this.tone(340, 0.1, 'square', 0.06);
        this.tone(340, 0.1, 'square', 0.06, 0.16); break;
      case 'item':
        this.tone(520, 0.18, 'sine', 0.1, 0, 1180);
        this.tone(780, 0.2, 'triangle', 0.07, 0.08, 1560); break;
      case 'shuffle':
        [392, 494, 587, 494, 659].forEach((f, i) => this.tone(f, 0.09, 'sine', 0.07, i * 0.05)); break;
      case 'unlock':
        [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.09, i * 0.08)); break;
      case 'poison':
        this.tone(220, 0.2, 'sawtooth', 0.06, 0, 110);
        this.noise(0.16, 0.05, 620, 1.8); break;
      case 'poisonSpread':
        this.tone(180, 0.14, 'sine', 0.045, 0, 130); break;
      case 'bubble':
        this.tone(760, 0.1, 'sine', 0.1, 0, 1450);
        this.tone(1180, 0.08, 'sine', 0.05, 0.03, 1680); break;
      case 'gift':
        [659, 880, 1046, 1318].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.09, i * 0.05)); break;
      case 'portal':
        this.tone(320, 0.26, 'sine', 0.09, 0, 1240);
        this.tone(640, 0.22, 'triangle', 0.06, 0.04, 320); break;
      case 'conveyor':
        this.noise(0.1, 0.03, 900, 1.2); break;
      case 'broom':
        this.noise(0.42, 0.1, 2600, 0.8);
        [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.08, i * 0.05)); break;
      case 'energy':
        [587, 740, 880, 1175].forEach((f, i) => this.tone(f, 0.18, 'sine', 0.08, i * 0.06)); break;
      case 'storm':
        this.noise(0.55, 0.12, 1800, 0.6);
        [392, 523, 659, 784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.26, 'sawtooth', 0.06, i * 0.045));
        this.tone(110, 0.45, 'sine', 0.18, 0, 45); break;
      case 'tick':
        this.tone(880, 0.055, 'square', 0.045); break;
      default: break;
    }
  }

  // 轻柔五声音阶循环背景音乐
  startMusic() {
    if (!this.ctx || this._musicTimer || !this.musicOn) return;
    const melody = [523, 587, 659, 784, 659, 587, 523, 440, 523, 659, 784, 880, 784, 659, 587, 523];
    const bass = [131, 147, 165, 175];
    this._musicTimer = setInterval(() => {
      if (!this.musicOn || !this.ctx || this.ctx.state !== 'running') return;
      const i = this._musicStep++;
      const f = melody[i % melody.length];
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(this.musicVolume, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
      osc.connect(g); g.connect(this.master);
      osc.start(now); osc.stop(now + 0.4);
      if (i % 4 === 0) {
        const b = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        b.type = 'sine'; b.frequency.value = bass[Math.floor(i / 4) % bass.length];
        bg.gain.setValueAtTime(0.0001, now);
        bg.gain.exponentialRampToValueAtTime(this.musicVolume * 0.9, now + 0.06);
        bg.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
        b.connect(bg); bg.connect(this.master);
        b.start(now); b.stop(now + 1.25);
      }
    }, 430);
  }

  stopMusic() {
    if (this._musicTimer) { clearInterval(this._musicTimer); this._musicTimer = null; }
  }
}
