// Procedural Web Audio soundscape. Everything is synthesized: no audio files.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.intensity = 0;
  }

  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    // shared noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // tape hiss
    const hiss = this._noise(true);
    const hf = ctx.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = 3500;
    this.hissGain = ctx.createGain(); this.hissGain.gain.value = 0.025;
    hiss.connect(hf).connect(this.hissGain).connect(this.master);

    // low drone: detuned oscillators through a slow filter
    this.droneGain = ctx.createGain(); this.droneGain.gain.value = 0.0;
    this.droneFilter = ctx.createBiquadFilter(); this.droneFilter.type = 'lowpass'; this.droneFilter.frequency.value = 180; this.droneFilter.Q.value = 6;
    this.droneOsc = [];
    for (const f of [41.2, 41.7, 61.8, 82.0]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      o.connect(this.droneFilter); o.start(); this.droneOsc.push(o);
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
    const lfoG = ctx.createGain(); lfoG.gain.value = 90;
    lfo.connect(lfoG).connect(this.droneFilter.frequency); lfo.start();
    this.droneFilter.connect(this.droneGain).connect(this.master);

    // interior hum (life support)
    this.humGain = ctx.createGain(); this.humGain.gain.value = 0;
    const hum = ctx.createOscillator(); hum.type = 'triangle'; hum.frequency.value = 60;
    const hum2 = ctx.createOscillator(); hum2.type = 'sine'; hum2.frequency.value = 120;
    const humN = this._noise(true);
    const humNF = ctx.createBiquadFilter(); humNF.type = 'bandpass'; humNF.frequency.value = 400; humNF.Q.value = 0.7;
    const humNG = ctx.createGain(); humNG.gain.value = 0.35;
    hum.connect(this.humGain); hum2.connect(this.humGain); humN.connect(humNF).connect(humNG).connect(this.humGain);
    hum.start(); hum2.start();
    this.humGain.connect(this.master);

    // suit breathing (noise modulated by slow LFO)
    this.breathGain = ctx.createGain(); this.breathGain.gain.value = 0;
    const br = this._noise(true);
    const brF = ctx.createBiquadFilter(); brF.type = 'bandpass'; brF.frequency.value = 900; brF.Q.value = 0.8;
    const brAmp = ctx.createGain(); brAmp.gain.value = 0;
    const brL = ctx.createOscillator(); brL.frequency.value = 0.22;
    const brLG = ctx.createGain(); brLG.gain.value = 0.06;
    brL.connect(brLG).connect(brAmp.gain); brL.start();
    this.breathLfo = brL;
    br.connect(brF).connect(brAmp).connect(this.breathGain).connect(this.master);

    // alarm
    this.alarmGain = ctx.createGain(); this.alarmGain.gain.value = 0;
    const al = ctx.createOscillator(); al.type = 'square'; al.frequency.value = 880;
    const alL = ctx.createOscillator(); alL.type = 'square'; alL.frequency.value = 1.6;
    const alLG = ctx.createGain(); alLG.gain.value = 220;
    alL.connect(alLG).connect(al.frequency); alL.start(); al.start();
    const alF = ctx.createBiquadFilter(); alF.type = 'lowpass'; alF.frequency.value = 2200;
    al.connect(alF).connect(this.alarmGain).connect(this.master);

    this.ready = true;
  }

  _noise(loop = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf; s.loop = loop;
    if (loop) s.start(0, Math.random() * 1.5);
    return s;
  }

  _env(g, t0, a, peak, dcy) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dcy);
  }

  setAmbience({ inside, intensity, breathing, hum = inside }) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.intensity = intensity;
    this.humGain.gain.setTargetAtTime(hum ? 0.05 : 0, t, 0.5);
    this.breathGain.gain.setTargetAtTime(breathing ? 1 : 0, t, 0.4);
    this.breathLfo.frequency.setTargetAtTime(0.22 + intensity * 0.25, t, 1);
    this.droneGain.gain.setTargetAtTime(0.012 + intensity * 0.05, t, 2);
    this.droneFilter.Q.setTargetAtTime(6 + intensity * 10, t, 2);
  }

  setAlarm(on) { if (this.ready) this.alarmGain.gain.setTargetAtTime(on ? 0.035 : 0, this.ctx.currentTime, 0.1); }
  setMasterDuck(v) { if (this.ready) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.3); }

  beep(freq = 1200, dur = 0.08, vol = 0.08, type = 'square') {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = this.ctx.createGain(); this._env(g, t, 0.005, vol, dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  chirp() { this.beep(1400, 0.06, 0.06); setTimeout(() => this.beep(1900, 0.08, 0.06), 80); }
  done() { this.beep(880, 0.1, 0.07, 'triangle'); setTimeout(() => this.beep(1320, 0.18, 0.07, 'triangle'), 110); }

  noiseBurst({ freq = 800, q = 1, dur = 0.2, vol = 0.2, type = 'bandpass', attack = 0.005, sweep = null }) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const s = this._noise();
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    const g = this.ctx.createGain(); this._env(g, t, attack, vol, dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random()); s.stop(t + attack + dur + 0.1);
  }

  step(outside) {
    if (outside) this.noiseBurst({ freq: 350, q: 0.8, dur: 0.16, vol: 0.12, type: 'lowpass' });
    else this.noiseBurst({ freq: 1800, q: 2, dur: 0.06, vol: 0.05 });
  }

  airlock() {
    this.noiseBurst({ freq: 3000, q: 0.5, dur: 1.8, vol: 0.18, attack: 0.2, sweep: 400 });
    this.thud(70, 0.4);
  }

  thud(freq = 60, vol = 0.5) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(freq * 2, t); o.frequency.exponentialRampToValueAtTime(freq * 0.6, t + 0.3);
    const g = this.ctx.createGain(); this._env(g, t, 0.005, vol, 0.45);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.6);
    this.noiseBurst({ freq: 200, dur: 0.1, vol: vol * 0.3, type: 'lowpass' });
  }

  knock(n = 3) { for (let i = 0; i < n; i++) setTimeout(() => this.thud(95, 0.55), i * 420); }

  boom(vol = 0.8) {
    // colossus footfall: sub drop + rumble
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(48, t); o.frequency.exponentialRampToValueAtTime(18, t + 2.5);
    const g = this.ctx.createGain(); this._env(g, t, 0.05, vol, 3.0);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 3.2);
    this.noiseBurst({ freq: 120, q: 0.5, dur: 2.5, vol: vol * 0.5, type: 'lowpass', attack: 0.05 });
  }

  groan(vol = 0.35, dur = 6) {
    // vast, whale-like moan
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 8;
    f.frequency.setValueAtTime(150, t); f.frequency.linearRampToValueAtTime(650, t + dur * 0.4); f.frequency.linearRampToValueAtTime(120, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const base = 38 + Math.random() * 10;
    for (const mul of [1, 1.498, 2.01, 3.2]) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * mul, t);
      o.frequency.linearRampToValueAtTime(base * mul * 1.35, t + dur * 0.45);
      o.frequency.linearRampToValueAtTime(base * mul * 0.8, t + dur);
      o.connect(f); o.start(t); o.stop(t + dur + 0.1);
    }
    f.connect(g).connect(this.master);
  }

  screech(vol = 0.25) {
    this.noiseBurst({ freq: 2400, q: 12, dur: 0.6, vol, sweep: 5200, attack: 0.01 });
    this.noiseBurst({ freq: 900, q: 6, dur: 0.5, vol: vol * 0.7, sweep: 300 });
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(1600, t); o.frequency.exponentialRampToValueAtTime(400, t + 0.5);
    const lf = this.ctx.createOscillator(); lf.frequency.value = 38;
    const lg = this.ctx.createGain(); lg.gain.value = 300; lf.connect(lg).connect(o.frequency); lf.start(t); lf.stop(t + 0.6);
    const g = this.ctx.createGain(); this._env(g, t, 0.01, vol * 0.5, 0.55);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.6);
  }

  sting() {
    // violin-ish dissonant stab
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    for (const fr of [466, 494, 523, 988]) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr;
      const g = this.ctx.createGain(); this._env(g, t, 0.02, 0.05, 1.6);
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fr * 2; f.Q.value = 2;
      o.connect(f).connect(g).connect(this.master); o.start(t); o.stop(t + 1.8);
    }
    this.thud(50, 0.5);
  }

  staticBurst(dur = 0.6, vol = 0.18) { this.noiseBurst({ freq: 2500, q: 0.4, dur, vol, attack: 0.01 }); }

  whisper() {
    for (let i = 0; i < 5; i++) {
      setTimeout(() => this.noiseBurst({ freq: 2200 + Math.random() * 2500, q: 9, dur: 0.25 + Math.random() * 0.3, vol: 0.05, attack: 0.05 }), i * 180 + Math.random() * 120);
    }
  }

  spark() {
    this.noiseBurst({ freq: 4000, q: 1, dur: 0.05, vol: 0.12 });
    setTimeout(() => this.noiseBurst({ freq: 5000, q: 1, dur: 0.04, vol: 0.08 }), 60);
  }

  repairTick() { this.noiseBurst({ freq: 2600, q: 3, dur: 0.05, vol: 0.06 }); }

  explosion(vol = 1) {
    this.boom(vol);
    this.noiseBurst({ freq: 900, q: 0.3, dur: 3.5, vol: vol * 0.6, type: 'lowpass', attack: 0.01, sweep: 120 });
  }

  rumble(dur = 8, vol = 0.35) { this.noiseBurst({ freq: 70, q: 0.6, dur, vol, type: 'lowpass', attack: 1.5 }); }
}
