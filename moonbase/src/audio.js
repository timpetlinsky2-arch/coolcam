// Procedural Web Audio soundscape. Everything is synthesized: no audio files.
// Realism comes from physical-ish models rather than raw oscillators:
// coloured noise, modal (resonant filter bank) impacts, formant voices,
// convolution reverb and a gentle analogue saturation stage.

const VOWELS = { // formant centres (Hz) for an adult voice
  a: [800, 1150, 2900], e: [400, 2000, 2550], i: [300, 2300, 3000],
  o: [450, 800, 2830], u: [325, 700, 2530], ae: [660, 1700, 2400],
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.intensity = 0;
    this.fear = 0;
    this.inside = true;
    this.nextBreath = 0; this.breathIn = true;
    this.nextBeat = 0; this.nextCreak = 0;
  }

  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    const sr = ctx.sampleRate;

    // master → soft saturation → tape-ish lowpass → compressor → out
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const sat = ctx.createWaveShaper(); sat.curve = this._curve(1.6); sat.oversample = '2x';
    const tape = ctx.createBiquadFilter(); tape.type = 'lowpass'; tape.frequency.value = 9500; tape.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25;
    this.master.connect(sat).connect(tape).connect(comp).connect(ctx.destination);
    // your own body (breath, pulse) bypasses the master, so it stays when the world goes silent
    this.selfBus = this._g(1); this.selfBus.connect(sat);

    // noise colours
    this.white = this._buf(3, () => Math.random() * 2 - 1);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    this.pink = this._buf(4, () => {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      const o = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; return o;
    });
    let br = 0;
    this.brown = this._buf(4, () => { br = (br + 0.02 * (Math.random() * 2 - 1)) / 1.02; return br * 3.5; });
    // vinyl/radio crackle: sparse impulses
    this.crackle = this._buf(3, () => (Math.random() < 0.0016 ? (Math.random() * 2 - 1) : 0) + (Math.random() < 0.02 ? (Math.random() - 0.5) * 0.08 : 0));

    // reverbs: a small, ringing metal hab and a vast, dark space for the cosmic sounds
    this.room = ctx.createConvolver(); this.room.buffer = this._ir(1.6, 2.6, 0.55, sr);
    this.hall = ctx.createConvolver(); this.hall.buffer = this._ir(6.5, 2.0, 0.18, sr);
    this.roomIn = ctx.createGain(); this.hallIn = ctx.createGain();
    const roomOut = ctx.createGain(); roomOut.gain.value = 0.7;
    const hallOut = ctx.createGain(); hallOut.gain.value = 0.9;
    this.roomIn.connect(this.room).connect(roomOut).connect(this.master);
    this.hallIn.connect(this.hall).connect(hallOut).connect(this.master);

    // ---- beds ----
    // tape hiss + faint crackle
    const hiss = this._loop(this.pink);
    const hf = this._f('highpass', 4200, 0.5);
    this.hissGain = this._g(0.018);
    hiss.connect(hf).connect(this.hissGain).connect(this.master);
    const cr = this._loop(this.crackle); const crG = this._g(0.06);
    cr.connect(this._f('bandpass', 2500, 0.6)).connect(crG).connect(this.master);

    // dread drone: brown noise ringing through drifting low resonators, plus a sub
    this.droneGain = this._g(0);
    const dn = this._loop(this.brown);
    this.droneRes = [];
    for (const [f, q] of [[46, 30], [69, 28], [103, 24], [137, 30]]) {
      const bp = this._f('bandpass', f, q);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.02 + Math.random() * 0.05;
      const lg = this._g(f * 0.04); lfo.connect(lg).connect(bp.frequency); lfo.start();
      const g = this._g(4); dn.connect(bp).connect(g).connect(this.droneGain);
      this.droneRes.push(bp);
    }
    const sub = ctx.createOscillator(); sub.frequency.value = 31;
    const subW = ctx.createOscillator(); subW.frequency.value = 0.07;
    const subWG = this._g(1.5); subW.connect(subWG).connect(sub.frequency); subW.start(); sub.start();
    const subG = this._g(0.5); sub.connect(subG).connect(this.droneGain);
    this.droneGain.connect(this.master);
    const dSend = this._g(0.6); this.droneGain.connect(dSend).connect(this.hallIn);
    // tinnitus: a thin, barely-there tone that rises with dread
    this.tinGain = this._g(0);
    const tin = ctx.createOscillator(); tin.frequency.value = 7350; tin.start();
    const tinV = ctx.createOscillator(); tinV.frequency.value = 0.13; const tinVG = this._g(30);
    tinV.connect(tinVG).connect(tin.frequency); tinV.start();
    tin.connect(this.tinGain).connect(this.master);

    // life support: fan rumble, vent air and weak mains harmonics
    this.humGain = this._g(0);
    const fan = this._loop(this.brown);
    const fanF = this._f('lowpass', 240, 0.9); const fanG = this._g(0.9);
    const fanAM = ctx.createOscillator(); fanAM.frequency.value = 0.31; const fanAMG = this._g(0.25);
    fanAM.connect(fanAMG).connect(fanG.gain); fanAM.start();
    fan.connect(fanF).connect(fanG).connect(this.humGain);
    const vent = this._loop(this.pink);
    vent.connect(this._f('bandpass', 1500, 0.7)).connect(this._g(0.12)).connect(this.humGain);
    for (const [f, v] of [[60, 0.05], [120, 0.08], [180, 0.025]]) {
      const o = ctx.createOscillator(); o.frequency.value = f + Math.random() * 0.3; o.start();
      o.connect(this._g(v)).connect(this.humGain);
    }
    this.humGain.connect(this.master);

    // alarm klaxon: two-tone, through a cheap speaker and the room
    this.alarmGain = this._g(0);
    const al = ctx.createOscillator(); al.type = 'square'; al.frequency.value = 660;
    const alL = ctx.createOscillator(); alL.type = 'square'; alL.frequency.value = 1.4;
    const alLG = this._g(150); alL.connect(alLG).connect(al.frequency); alL.start(); al.start();
    const spk = this._f('bandpass', 1300, 1.4);
    al.connect(spk).connect(this.alarmGain);
    this.alarmGain.connect(this.master); this.alarmGain.connect(this._g(0.8)).connect(this.roomIn);

    // tension layer: a rising filtered roar, a slow pulse that quickens, and a
    // pair of high tones a semitone apart that creep in at the very top
    this.tenGain = this._g(0);
    const tn = this._loop(this.pink);
    this.tenF = this._f('bandpass', 200, 2.5);
    tn.connect(this.tenF).connect(this._g(0.5)).connect(this.tenGain);
    const pulse = ctx.createOscillator(); pulse.frequency.value = 49; pulse.start();
    this.pulseAmp = this._g(0);
    this.pulseLfo = ctx.createOscillator(); this.pulseLfo.type = 'square'; this.pulseLfo.frequency.value = 0.8; this.pulseLfo.start();
    const plg = this._g(0.5); this.pulseLfo.connect(plg).connect(this.pulseAmp.gain);
    pulse.connect(this.pulseAmp).connect(this._f('lowpass', 110)).connect(this._g(0.9)).connect(this.tenGain);
    this.highGain = this._g(0);
    for (const f of [1760, 1864.7]) { const o = ctx.createOscillator(); o.frequency.value = f; o.start(); o.connect(this.highGain); }
    this.highGain.connect(this.tenGain);
    this.tenGain.connect(this.master); this.tenGain.connect(this._g(0.4)).connect(this.hallIn);
    this.silent = false;

    this.ready = true;
  }

  // 0..1: how close the next horror is. Drives the tension bed.
  setTension(k) {
    if (!this.ready) return;
    const t = this.now;
    k = Math.max(0, Math.min(1, k));
    this.tenGain.gain.setTargetAtTime(k * k * 0.22, t, 0.6);
    this.tenF.frequency.setTargetAtTime(160 + k * k * 2400, t, 0.8);
    this.pulseLfo.frequency.setTargetAtTime(0.7 + k * 2.6, t, 0.5);
    this.highGain.gain.setTargetAtTime(k > 0.55 ? (k - 0.55) * 0.012 : 0, t, 1);
  }
  // the world drops out; only your breathing and pulse remain
  silence(on, fade = 0.35) {
    if (!this.ready || this.silent === on) return;
    this.silent = on;
    const t = this.now, g = this.master.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    if (on) g.linearRampToValueAtTime(0.025, t + fade);
    else g.linearRampToValueAtTime(0.9, t + 0.05);
  }

  // ---------------------------------------------------------- helpers ----
  _buf(sec, gen) {
    const b = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * sec), this.ctx.sampleRate);
    const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = gen(i); return b;
  }
  _ir(sec, decay, bright, sr) {
    const len = Math.floor(sr * sec), b = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const k = Math.max(0.02, bright * (1 - t) ** 2); // high end dies first
        lp += ((Math.random() * 2 - 1) - lp) * k;
        const early = i < sr * 0.08 && Math.random() < 0.004 ? (Math.random() * 2 - 1) * 2 : 0;
        d[i] = (lp + early) * (1 - t) ** decay;
      }
    }
    return b;
  }
  _curve(k) {
    const n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); }
    return c;
  }
  _g(v = 1) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  _f(type, freq, q = 1) { const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; }
  _loop(buf) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * (buf.duration - 0.1)); return s; }
  _shot(buf, t, dur, rate = 1) {
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const room = buf.duration - dur * rate - 0.1;
    if (room <= 0) s.loop = true;
    s.start(t, room > 0 ? Math.random() * room : Math.random() * buf.duration * 0.5); s.stop(t + dur + 0.05); return s;
  }
  // percussive envelope on a gain node
  _env(g, t0, a, peak, dcy) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dcy);
  }
  // final routing: optional stereo position and reverb sends
  _out(node, { pan = 0, room = this.inside ? 0.35 : 0.05, hall = 0, dry = 1 } = {}) {
    let n = node;
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); n.connect(p); n = p; }
    if (dry) n.connect(dry === 1 ? this.master : this._link(dry, this.master));
    if (room) this._link(room, this.roomIn, n);
    if (hall) this._link(hall, this.hallIn, n);
  }
  _link(v, dest, src) { const g = this._g(v); if (src) src.connect(g); g.connect(dest); return g; }
  get now() { return this.ctx.currentTime; }

  // modal synthesis: an impulse exciting a bank of resonances (metal, hulls, grating)
  _modal(t, modes, { vol = 0.5, exc = 0.006, excFreq = 3000, pan = 0, room, hall = 0, damp = 1 } = {}) {
    const s = this._shot(this.white, t, exc + 0.02);
    const eg = this._g(0); eg.gain.setValueAtTime(1, t); eg.gain.exponentialRampToValueAtTime(0.0001, t + exc);
    const ef = this._f('lowpass', excFreq, 0.7);
    s.connect(ef).connect(eg);
    const sum = this._g(vol);
    for (const [f, q, g, dec] of modes) {
      const bp = this._f('bandpass', f * (0.97 + Math.random() * 0.06), q * damp);
      const mg = this._g(g); eg.connect(bp).connect(mg).connect(sum);
      if (dec) { mg.gain.setValueAtTime(g, t); mg.gain.exponentialRampToValueAtTime(0.0001, t + dec); }
    }
    this._out(sum, { pan, room, hall });
    return sum;
  }

  // formant voice: rough glottal source through vocal-tract resonances
  _voice(t, dur, { f0 = [[0, 200]], vowels = ['a'], scale = 1, vol = 0.3, rasp = 0.3, jitter = 0.04, vib = [6, 0.01],
    drive = 2, pan = 0, room, hall = 0, sub = 0, att = 0.03, rel = 0.25 } = {}) {
    const ctx = this.ctx;
    const src = this._g(1);
    const oscs = [];
    for (const det of [1, 1.013, 0.988]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0[0][1] * det, t);
      for (const [tt, f] of f0) if (tt > 0) o.frequency.linearRampToValueAtTime(f * det, t + tt * dur);
      o.connect(this._link(det === 1 ? 0.6 : 0.3, src)); oscs.push(o);
    }
    if (sub) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0[0][1] * 0.5, t);
      for (const [tt, f] of f0) if (tt > 0) o.frequency.linearRampToValueAtTime(f * 0.5, t + tt * dur);
      o.connect(this._link(sub, src)); oscs.push(o);
    }
    // vocal-fold irregularity: noise and vibrato modulating pitch
    const jn = this._shot(this.brown, t, dur + 0.1, 0.5);
    const jg = this._g(f0[0][1] * jitter * 6); jn.connect(jg);
    const vo = ctx.createOscillator(); vo.frequency.value = vib[0];
    const vg = this._g(f0[0][1] * vib[1]); vo.connect(vg);
    for (const o of oscs) { jg.connect(o.frequency); vg.connect(o.frequency); o.start(t); o.stop(t + dur + 0.1); }
    vo.start(t); vo.stop(t + dur + 0.1);
    // breath / rasp, amplitude-modulated by the voice itself
    if (rasp) { const n = this._shot(this.white, t, dur + 0.1); n.connect(this._link(rasp, src)); }
    // vocal tract: parallel formant filters morphing through the vowel list
    const tract = this._g(1);
    for (let k = 0; k < 3; k++) {
      const bp = this._f('bandpass', VOWELS[vowels[0]][k] * scale, [6, 9, 11][k]);
      bp.frequency.setValueAtTime(VOWELS[vowels[0]][k] * scale, t);
      vowels.forEach((v, i) => i && bp.frequency.linearRampToValueAtTime(VOWELS[v][k] * scale, t + dur * (i / Math.max(1, vowels.length - 1))));
      src.connect(bp).connect(this._link([1, 0.6, 0.35][k], tract));
    }
    const sh = ctx.createWaveShaper(); sh.curve = this._curve(drive);
    const env = this._g(0);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(vol, t + att);
    env.gain.setValueAtTime(vol, t + Math.max(att, dur - rel));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    tract.connect(sh).connect(env);
    this._out(env, { pan, room, hall });
    return env;
  }

  // ---------------------------------------------------------- ambience ----
  setAmbience({ inside, intensity, breathing, hum = inside, fear = 0 }) {
    if (!this.ready) return;
    const t = this.now;
    this.inside = inside; this.intensity = intensity;
    this.fear += (fear - this.fear) * 0.05;
    this.humGain.gain.setTargetAtTime(hum ? 0.06 : 0, t, 0.5);
    this.droneGain.gain.setTargetAtTime(0.02 + intensity * 0.06 + this.fear * 0.04, t, 2);
    this.tinGain.gain.setTargetAtTime(intensity > 0.5 ? (intensity - 0.5) * 0.004 + this.fear * 0.004 : 0, t, 3);
    for (const bp of this.droneRes) bp.Q.setTargetAtTime(24 + intensity * 20, t, 2);
    // suit breathing: real inhale/exhale cycles, faster and ragged with fear
    if (breathing && t > this.nextBreath) {
      const rate = Math.max(0.55, 1 - intensity * 0.25 - this.fear * 0.4);
      const dur = (this.breathIn ? 1.25 : 1.7) * rate * (0.9 + Math.random() * 0.2);
      this._breath(t + 0.02, dur, this.breathIn, 0.6 + this.fear * 0.6);
      this.nextBreath = t + dur + (this.breathIn ? 0.12 : 0.6 * rate + Math.random() * 0.4 * rate);
      this.breathIn = !this.breathIn;
    }
    if (!breathing) this.nextBreath = Math.max(this.nextBreath, t + 0.5);
    // heartbeat once the dread sets in
    if (this.fear > 0.25 && t > this.nextBeat) {
      const bpm = 70 + this.fear * 80;
      this._heart(t + 0.02, Math.min(1, (this.fear - 0.2) * 1.4));
      this.nextBeat = t + 60 / bpm;
    }
    // the hab creaks as it cools in the lunar night
    if (inside && hum !== undefined && t > this.nextCreak) {
      if (this.nextCreak) this.creak(0.12 + intensity * 0.15);
      this.nextCreak = t + 9 + Math.random() * 22 * (1 - intensity * 0.5);
    }
  }

  _breath(t, dur, inhale, vol) {
    const n = this._shot(inhale ? this.pink : this.white, t, dur + 0.1);
    const env = this._g(0);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.05 * vol, t + dur * (inhale ? 0.55 : 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const sum = this._g(1);
    // throat/mouth cavity: an 'h' shaped by a soft vowel, inside a helmet
    const forms = inhale ? [[650, 2, 1], [1750, 4, 0.5], [3100, 5, 0.25]] : [[420, 2, 1], [1150, 3, 0.45], [2600, 5, 0.15]];
    for (const [f, q, g] of forms) {
      const bp = this._f('bandpass', f, q);
      bp.frequency.setValueAtTime(f * (inhale ? 0.92 : 1.05), t); bp.frequency.linearRampToValueAtTime(f * (inhale ? 1.06 : 0.9), t + dur);
      n.connect(bp).connect(this._link(g, sum));
    }
    const lp = this._f('lowpass', inhale ? 3600 : 2400, 0.7);
    sum.connect(lp).connect(env);
    env.connect(this.selfBus);
  }

  _heart(t, vol) {
    for (const [dt, v] of [[0, 1], [0.24, 0.65]]) {
      const o = this.ctx.createOscillator();
      o.frequency.setValueAtTime(62, t + dt); o.frequency.exponentialRampToValueAtTime(38, t + dt + 0.14);
      const g = this._g(0); this._env(g, t + dt, 0.012, 0.22 * vol * v, 0.2);
      o.connect(this._f('lowpass', 120)).connect(g); o.start(t + dt); o.stop(t + dt + 0.3);
      g.connect(this.selfBus);
    }
  }

  setAlarm(on) { if (this.ready) this.alarmGain.gain.setTargetAtTime(on ? 0.05 : 0, this.now, 0.1); }
  setMasterDuck(v) { if (this.ready) this.master.gain.setTargetAtTime(v, this.now, 0.3); }

  // --------------------------------------------------------- UI / radio ----
  beep(freq = 1200, dur = 0.08, vol = 0.08, type = 'square') {
    if (!this.ready) return;
    const t = this.now;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = this._g(0); this._env(g, t, 0.004, vol, dur);
    o.connect(this._f('bandpass', Math.min(freq * 1.5, 3000), 0.8)).connect(g); o.start(t); o.stop(t + dur + 0.05);
    this._out(g, { room: 0.15 });
  }
  chirp() { this.beep(1400, 0.06, 0.06); setTimeout(() => this.beep(1900, 0.08, 0.06), 80); }
  done() { this.beep(880, 0.1, 0.07, 'triangle'); setTimeout(() => this.beep(1320, 0.18, 0.07, 'triangle'), 110); }

  noiseBurst({ freq = 800, q = 1, dur = 0.2, vol = 0.2, type = 'bandpass', attack = 0.005, sweep = null, color = 'pink', pan = 0, room, hall = 0 }) {
    if (!this.ready) return;
    const t = this.now;
    const s = this._shot(this[color] || this.pink, t, attack + dur + 0.05);
    const f = this._f(type, freq, q);
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    const g = this._g(0); this._env(g, t, attack, vol, dur);
    s.connect(f).connect(g);
    this._out(g, { pan, room, hall });
  }

  staticBurst(dur = 0.6, vol = 0.18) {
    if (!this.ready) return;
    const t = this.now;
    this.noiseBurst({ freq: 1900, q: 0.5, dur, vol: vol * 0.8, attack: 0.01, color: 'white', room: 0 });
    const c = this._shot(this.crackle, t, dur); const g = this._g(0); this._env(g, t, 0.005, vol * 6, dur);
    c.connect(this._f('highpass', 900)).connect(g); this._out(g, { room: 0 });
  }

  // ------------------------------------------------------------ foley ----
  step(outside) {
    if (!this.ready) return;
    const t = this.now;
    if (outside) {
      // boot on regolith, heard through the suit: dull body thump + gritty crunch
      const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(85, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      const g = this._g(0); this._env(g, t, 0.006, 0.16, 0.16); o.connect(g); o.start(t); o.stop(t + 0.2);
      this._out(g, { room: 0 });
      for (let i = 0; i < 9; i++) {
        const tt = t + Math.random() * 0.09;
        const s = this._shot(this.white, tt, 0.012); const gg = this._g(0); this._env(gg, tt, 0.001, 0.02 + Math.random() * 0.04, 0.008 + Math.random() * 0.01);
        s.connect(this._f('bandpass', 500 + Math.random() * 900, 1.5)).connect(gg); this._out(gg, { room: 0 });
      }
    } else {
      // boot on the steel deck grating
      this._modal(t, [[210, 18, 1.2, 0.12], [460, 30, 0.6, 0.1], [930, 40, 0.35, 0.08], [1650, 50, 0.25, 0.06], [2870, 60, 0.12, 0.05]],
        { vol: 0.09, exc: 0.012, excFreq: 1800 });
      this.noiseBurst({ freq: 140, q: 0.7, dur: 0.08, vol: 0.08, type: 'lowpass', color: 'brown' });
    }
  }

  airlock() {
    if (!this.ready) return;
    const t = this.now;
    this.clunk(0.6);
    // pressurising: roaring air that thins and rises
    const s = this._shot(this.pink, t, 2.4);
    const f = this._f('bandpass', 400, 0.6); f.frequency.exponentialRampToValueAtTime(3500, t + 2.2);
    const g = this._g(0); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
    s.connect(f).connect(g); this._out(g, { room: 0.5 });
    setTimeout(() => this.clunk(0.4), 2100);
  }

  clunk(vol = 0.5) {
    if (!this.ready) return;
    this._modal(this.now, [[78, 12, 1.5, 0.5], [131, 18, 1, 0.4], [247, 25, 0.5, 0.3], [512, 30, 0.25, 0.2]], { vol: vol * 0.5, exc: 0.02, excFreq: 900, room: 0.6 });
  }

  thud(freq = 60, vol = 0.5) {
    if (!this.ready) return;
    const t = this.now;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(freq * 1.8, t); o.frequency.exponentialRampToValueAtTime(freq * 0.6, t + 0.35);
    const g = this._g(0); this._env(g, t, 0.004, vol * 0.8, 0.5);
    o.connect(g); o.start(t); o.stop(t + 0.6);
    this._out(g, { room: 0.5 });
    this.noiseBurst({ freq: 260, dur: 0.18, vol: vol * 0.4, type: 'lowpass', color: 'brown' });
  }

  // fist (or worse) on the outer hull: muffled metal resonance
  knock(n = 3, vol = 0.6, pan = 0, gap = 0.38) {
    if (!this.ready) return;
    for (let i = 0; i < n; i++) {
      const t = this.now + i * (gap + Math.random() * 0.12);
      this._modal(t, [[96, 14, 1.4, 0.35], [151, 20, 1, 0.3], [238, 26, 0.7, 0.25], [339, 30, 0.45, 0.2], [517, 36, 0.25, 0.15], [802, 40, 0.12, 0.1]],
        { vol: vol * (0.8 + Math.random() * 0.3), exc: 0.015, excFreq: 700, room: 0.8, pan });
    }
  }
  // something heavy walking on the roof: dull, flexing thumps
  roofStep(vol = 0.4, pan = 0) {
    if (!this.ready) return;
    const t = this.now;
    this._modal(t, [[58, 10, 1.6, 0.4], [97, 14, 1, 0.3], [163, 18, 0.5, 0.25], [271, 22, 0.25, 0.2]], { vol, exc: 0.03, excFreq: 400, room: 0.9, pan });
    if (Math.random() < 0.4) setTimeout(() => this.creak(vol * 0.5), 120);
  }
  // a fingernail on glass
  tap(vol = 0.2, pan = 0) {
    if (!this.ready) return;
    this._modal(this.now, [[2650, 40, 1, 0.08], [3910, 50, 0.6, 0.06], [5230, 60, 0.35, 0.05], [890, 20, 0.3, 0.05]], { vol, exc: 0.002, excFreq: 9000, room: 0.4, pan });
  }
  // something mundane that lets you breathe out: a valve venting
  release() {
    if (!this.ready) return;
    this.noiseBurst({ freq: 3800, q: 0.7, dur: 1.1, vol: 0.12, attack: 0.03, sweep: 2500, color: 'white' });
    this.clunk(0.25);
  }

  // a violent impact on the hab wall: the jumpscare hit
  slam(vol = 1, pan = 0) {
    if (!this.ready) return;
    const t = this.now;
    this._modal(t, [[64, 8, 2, 0.9], [113, 12, 1.5, 0.8], [187, 16, 1.1, 0.6], [291, 20, 0.8, 0.5], [446, 26, 0.6, 0.4], [733, 30, 0.4, 0.35], [1190, 36, 0.3, 0.3], [2210, 40, 0.15, 0.2]],
      { vol: vol * 0.9, exc: 0.03, excFreq: 2500, room: 1, pan });
    const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.6);
    const g = this._g(0); this._env(g, t, 0.003, vol * 0.9, 0.7); o.connect(g); o.start(t); o.stop(t + 0.8);
    this._out(g, { room: 0.3 });
    this.noiseBurst({ freq: 3000, q: 0.4, dur: 0.35, vol: vol * 0.25, color: 'white', sweep: 500 });
  }

  // metal contracting in the cold: stick-slip pulses through hull resonances
  creak(vol = 0.2) {
    if (!this.ready) return;
    const t = this.now, dur = 0.6 + Math.random() * 1.4;
    const o = this.ctx.createOscillator(); o.type = 'sawtooth';
    const f0 = 18 + Math.random() * 30;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * (0.6 + Math.random() * 1.2), t + dur * 0.6);
    o.frequency.linearRampToValueAtTime(f0 * (0.5 + Math.random()), t + dur);
    const j = this._shot(this.brown, t, dur); const jg = this._g(f0 * 0.6); j.connect(jg).connect(o.frequency);
    const sum = this._g(0);
    sum.gain.setValueAtTime(0.0001, t); sum.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); sum.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const base = 300 + Math.random() * 400;
    for (const [m, q, gg] of [[1, 20, 1], [1.71, 25, 0.6], [2.83, 30, 0.4], [4.1, 30, 0.2]]) o.connect(this._f('bandpass', base * m, q)).connect(this._link(gg, sum));
    o.start(t); o.stop(t + dur + 0.05);
    this._out(sum, { room: 0.9, pan: Math.random() * 1.6 - 0.8 });
  }

  spark() {
    if (!this.ready) return;
    const t = this.now;
    const c = this._shot(this.crackle, t, 0.4, 2); const g = this._g(0); this._env(g, t, 0.002, 2.5, 0.35);
    c.connect(this._f('highpass', 1500)).connect(g); this._out(g, {});
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 120;
    const og = this._g(0); this._env(og, t, 0.002, 0.04, 0.25);
    o.connect(this._f('bandpass', 2400, 3)).connect(og); o.start(t); o.stop(t + 0.3); this._out(og, {});
  }

  repairTick() {
    if (!this.ready) return;
    this._modal(this.now, [[1900, 30, 1, 0.05], [3100, 40, 0.5, 0.04], [4700, 40, 0.3, 0.03]], { vol: 0.06, exc: 0.003, excFreq: 6000, room: 0.2 });
  }

  // ---------------------------------------------------------- the dark ----
  boom(vol = 0.8) {
    // colossus footfall, felt more than heard: sub drop, ground roar, far echo
    if (!this.ready) return;
    const t = this.now;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(42, t); o.frequency.exponentialRampToValueAtTime(17, t + 2.8);
    const g = this._g(0); this._env(g, t, 0.06, vol, 3.2);
    o.connect(g); o.start(t); o.stop(t + 3.4); this._out(g, { room: 0.2, hall: 0.4 });
    const s = this._shot(this.brown, t, 3.5);
    const lf = this._f('lowpass', 160, 0.7); lf.frequency.exponentialRampToValueAtTime(50, t + 3);
    const sg = this._g(0); this._env(sg, t, 0.08, vol * 0.9, 3.2);
    s.connect(lf).connect(sg); this._out(sg, { hall: 0.6, room: 0.2 });
    // the hab rattles in sympathy
    if (this.inside) setTimeout(() => this.creak(vol * 0.25), 300 + Math.random() * 500);
  }

  groan(vol = 0.35, dur = 6) {
    // vast, slow vocalisation: a voice slowed into infrasound, in a cathedral of nothing
    if (!this.ready) return;
    const t = this.now;
    const b = 28 + Math.random() * 12;
    const vs = [['o', 'a', 'u'], ['u', 'o', 'a', 'o'], ['a', 'o', 'u']][Math.floor(Math.random() * 3)];
    this._voice(t, dur, {
      f0: [[0, b], [0.35, b * 1.4], [0.7, b * 1.1], [1, b * 0.7]], vowels: vs, scale: 0.42, vol: vol * 0.8,
      rasp: 0.5, jitter: 0.08, vib: [1.3, 0.03], drive: 3, sub: 0.8, att: dur * 0.3, rel: dur * 0.4, hall: 1.2, room: 0.1, dry: 1,
    });
    this.rumble(dur, vol * 0.5);
  }

  // crawler shriek: a human-ish scream torn through a too-long throat
  screech(vol = 0.25, pan = 0) {
    if (!this.ready) return;
    const t = this.now, dur = 0.9 + Math.random() * 0.5;
    const p = 420 + Math.random() * 160;
    this._voice(t, dur, {
      f0: [[0, p * 0.7], [0.12, p * 1.6], [0.5, p * 1.4], [1, p * 0.55]], vowels: ['ae', 'a', 'i', 'a'], scale: 1.15 + Math.random() * 0.2,
      vol, rasp: 0.9, jitter: 0.12, vib: [11, 0.04], drive: 5, sub: 0.5, att: 0.02, rel: 0.4, pan, room: 0.4, hall: 0.3,
    });
    // a second throat, out of tune with the first
    this._voice(t + 0.05, dur * 0.85, {
      f0: [[0, p * 1.1], [0.2, p * 2.3], [1, p * 0.9]], vowels: ['i', 'e', 'a'], scale: 1.3,
      vol: vol * 0.45, rasp: 0.6, jitter: 0.15, vib: [7, 0.05], drive: 4, att: 0.03, rel: 0.3, pan: pan * 0.8, room: 0.3,
    });
  }

  growl(vol = 0.2, pan = 0) {
    // wet, rattling exhale from something crouched nearby
    if (!this.ready) return;
    const t = this.now, dur = 0.9 + Math.random() * 0.8;
    this._voice(t, dur, {
      f0: [[0, 48], [0.5, 62], [1, 40]], vowels: ['o', 'a', 'u'], scale: 0.7, vol, rasp: 1.4, jitter: 0.3, vib: [23, 0.15], drive: 4, sub: 0.6,
      att: 0.15, rel: 0.5, pan, room: 0.2,
    });
  }

  // teeth chattering / clicking, like something tasting the air
  chatter(vol = 0.15, pan = 0) {
    if (!this.ready) return;
    let tt = this.now;
    const n = 5 + Math.floor(Math.random() * 9);
    for (let i = 0; i < n; i++) {
      tt += 0.025 + Math.random() * 0.06 + (Math.random() < 0.15 ? 0.15 : 0);
      this._modal(tt, [[2300 + Math.random() * 900, 12, 1, 0.03], [4100, 15, 0.5, 0.02]], { vol: vol * (0.5 + Math.random() * 0.6), exc: 0.002, excFreq: 7000, pan, room: 0.2 });
    }
  }

  // many limbs, fast, on rock
  skitter(vol = 0.15, pan = 0) {
    if (!this.ready) return;
    let tt = this.now;
    for (let i = 0; i < 4; i++) {
      tt += 0.04 + Math.random() * 0.07;
      const s = this._shot(this.white, tt, 0.03); const g = this._g(0); this._env(g, tt, 0.002, vol * (0.6 + Math.random() * 0.5), 0.03);
      s.connect(this._f('bandpass', 700 + Math.random() * 1600, 1.8)).connect(g); this._out(g, { pan, room: 0.1 });
      this._modal(tt, [[3000 + Math.random() * 2000, 14, 1, 0.02]], { vol: vol * 0.3, exc: 0.002, excFreq: 8000, pan, room: 0.1 }); // claw tick
    }
  }

  // horror strings: a shrieking, bowed cluster over a deep hit
  sting(vol = 1) {
    if (!this.ready) return;
    const t = this.now;
    for (const fr of [1046, 1109, 1175, 1245, 1397, 2093]) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(fr * 0.94, t); o.frequency.exponentialRampToValueAtTime(fr, t + 0.08);
      const v = this.ctx.createOscillator(); v.frequency.value = 5.5 + Math.random() * 2;
      const vg = this._g(fr * 0.012); v.connect(vg).connect(o.frequency);
      const g = this._g(0);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035 * vol, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.012 * vol, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      o.connect(this._f('peaking', fr * 2, 2)).connect(this._f('lowpass', 5000, 0.7)).connect(g);
      o.start(t); o.stop(t + 2.3); v.start(t); v.stop(t + 2.3);
      this._out(g, { room: 0.3, hall: 0.5 });
    }
    // bow scrape
    this.noiseBurst({ freq: 2600, q: 2, dur: 1.2, vol: 0.06 * vol, attack: 0.02, color: 'white', hall: 0.4 });
    this.thud(46, 0.6 * vol);
  }

  // ---- dread cues: distinct one-shots for "something is wrong" moments ----
  // Each event gets its own colour instead of the same sting every time.
  cue(name) {
    if (!this.ready) return;
    const names = ['swell', 'braam', 'scrape', 'tapestop', 'cry', 'pulse'];
    if (!name) { // random, never the same twice in a row
      do name = names[Math.floor(Math.random() * names.length)]; while (name === this.lastCue);
    }
    this.lastCue = name;
    this['_' + name]();
  }
  // reversed swell that rushes in and cuts dead
  _swell() {
    const t = this.now, d = 2.4;
    const s = this._shot(this.pink, t, d);
    const f = this._f('bandpass', 180, 1.2); f.frequency.exponentialRampToValueAtTime(2600, t + d);
    const g = this._g(0); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32, t + d); g.gain.setValueAtTime(0.0001, t + d + 0.01);
    s.connect(f).connect(g); this._out(g, { room: 0, hall: 0.15 });
    for (const fr of [65.4, 69.3, 98, 103.8]) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr;
      const og = this._g(0); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.05, t + d); og.gain.setValueAtTime(0.0001, t + d + 0.01);
      o.connect(this._f('lowpass', 500, 1)).connect(og); o.start(t); o.stop(t + d + 0.05); this._out(og, { room: 0 });
    }
    setTimeout(() => this.thud(38, 0.5), d * 1000);
  }
  // huge, low, distorted horn
  _braam() {
    const t = this.now;
    const lp = this._f('lowpass', 180, 2);
    lp.frequency.setValueAtTime(180, t); lp.frequency.exponentialRampToValueAtTime(1300, t + 0.35); lp.frequency.exponentialRampToValueAtTime(220, t + 3.5);
    const sh = this.ctx.createWaveShaper(); sh.curve = this._curve(3);
    const g = this._g(0); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.09); g.gain.exponentialRampToValueAtTime(0.0001, t + 4);
    for (const fr of [41.2, 41.7, 61.7, 82.4, 87.3]) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(fr * 1.03, t); o.frequency.exponentialRampToValueAtTime(fr, t + 0.4);
      o.connect(lp); o.start(t); o.stop(t + 4.1);
    }
    lp.connect(sh).connect(g); this._out(g, { hall: 0.7, room: 0.2 });
  }
  // bowed sheet metal: a slow, singing shriek
  _scrape() {
    const t = this.now, d = 3.2;
    const s = this._shot(this.white, t, d);
    const ex = this._g(0); ex.gain.setValueAtTime(0.0001, t); ex.gain.exponentialRampToValueAtTime(0.5, t + 0.9); ex.gain.linearRampToValueAtTime(0.25, t + 2); ex.gain.exponentialRampToValueAtTime(0.0001, t + d);
    const am = this._shot(this.brown, t, d, 0.3); const amg = this._g(0.4); am.connect(amg).connect(ex.gain); // uneven bow pressure
    s.connect(ex);
    const sum = this._g(0.45);
    for (const [f, q, gg] of [[523, 80, 1], [741, 90, 0.8], [1187, 110, 0.6], [1663, 120, 0.5], [2391, 140, 0.35], [3517, 160, 0.2]]) {
      const bp = this._f('bandpass', f * (0.98 + Math.random() * 0.04), q);
      bp.frequency.linearRampToValueAtTime(f * 0.97, t + d);
      ex.connect(bp).connect(this._link(gg, sum));
    }
    this._out(sum, { hall: 0.6, room: 0.3, pan: Math.random() - 0.5 });
  }
  // the tape drags: everything sags, a tone winds down, then it catches
  _tapestop() {
    const t = this.now;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(0.2, t + 0.5); this.master.gain.setValueAtTime(0.2, t + 0.9); this.master.gain.linearRampToValueAtTime(0.9, t + 1.4);
    const o = this.ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.85);
    const o2 = this.ctx.createOscillator(); o2.type = 'triangle';
    o2.frequency.setValueAtTime(233, t); o2.frequency.exponentialRampToValueAtTime(30, t + 0.85);
    const sh = this.ctx.createWaveShaper(); sh.curve = this._curve(2.5);
    const g = this._g(0); this._env(g, t, 0.02, 0.5, 0.9);
    o.connect(sh); o2.connect(sh); sh.connect(this._f('lowpass', 1800)).connect(g);
    o.start(t); o2.start(t); o.stop(t + 1); o2.stop(t + 1);
    g.connect(this.ctx.destination); // bypasses the ducked master
    this.staticBurst(0.3, 0.1);
  }
  // a scream, very far away, carried across the plain
  _cry() {
    const t = this.now, p = 300 + Math.random() * 120;
    this._voice(t, 2.2, {
      f0: [[0, p], [0.2, p * 1.5], [0.6, p * 1.3], [1, p * 0.5]], vowels: ['a', 'o', 'u'], scale: 1, vol: 0.09,
      rasp: 0.4, jitter: 0.08, vib: [6, 0.04], drive: 2, att: 0.3, rel: 1, hall: 1.6, room: 0, pan: Math.random() * 1.4 - 0.7,
    });
  }
  // your own pulse, suddenly very loud, and a voice that isn't yours
  _pulse() {
    const t = this.now;
    for (let i = 0; i < 3; i++) this._heart(t + i * 0.62, (1 - i * 0.2) * 2.2);
    setTimeout(() => this.whisper(), 900);
  }

  // a voice through a cheap radio: syllables shaped by formants, band-limited and crushed
  radioVoice(dur = 3, vol = 0.12, pitch = 110) {
    if (!this.ready) return;
    let t = this.now;
    const end = t + dur, vk = Object.keys(VOWELS);
    const bus = this._g(vol);
    const hp = this._f('highpass', 380, 0.7), lp = this._f('lowpass', 2900, 0.9);
    const sh = this.ctx.createWaveShaper(); sh.curve = this._curve(4);
    bus.connect(hp).connect(lp).connect(sh);
    this._out(sh, { room: 0.1 });
    while (t < end) {
      const d = 0.09 + Math.random() * 0.22;
      const v = vk[Math.floor(Math.random() * vk.length)];
      const e = this._voice(t, d, { f0: [[0, pitch * (0.9 + Math.random() * 0.25)], [1, pitch * (0.8 + Math.random() * 0.2)]], vowels: [v], vol: 1, rasp: 0.25, jitter: 0.03, vib: [5, 0.01], drive: 1.5, att: 0.02, rel: 0.06, room: 0 });
      e.disconnect(); e.connect(bus);
      t += d + (Math.random() < 0.25 ? 0.18 : 0.02);
    }
    const c = this._shot(this.crackle, this.now, dur); const cg = this._g(0); this._env(cg, this.now, 0.05, 2, dur);
    c.connect(cg).connect(bus);
  }
  // a sharp, involuntary breath in
  gasp(vol = 0.3) {
    if (!this.ready) return;
    const t = this.now, s = this._shot(this.pink, t, 0.5);
    const f = this._f('bandpass', 1400, 1.4); f.frequency.linearRampToValueAtTime(2300, t + 0.35);
    const g = this._g(0); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    s.connect(f).connect(g); g.connect(this.selfBus);
  }
  // claws clicking across the steel deck
  clawStep(vol = 0.2, pan = 0) {
    if (!this.ready) return;
    const t = this.now;
    for (let i = 0; i < 3; i++) this._modal(t + i * (0.03 + Math.random() * 0.03), [[2900 + Math.random() * 800, 30, 1, 0.05], [1450, 25, 0.5, 0.06], [420, 18, 0.4, 0.08]], { vol: vol * (0.6 + Math.random() * 0.5), exc: 0.002, excFreq: 8000, pan, room: 0.4 });
  }
  // something tasting the air, very close
  sniff(vol = 0.2, pan = 0) {
    if (!this.ready) return;
    for (let i = 0; i < 3; i++) setTimeout(() => this.noiseBurst({ freq: 1800 + Math.random() * 600, q: 2.5, dur: 0.12, vol, attack: 0.03, color: 'pink', pan, room: 0.2 }), i * 170);
  }

  // everything at once, as loud as it gets
  jumpscare(vol = 1, pan = 0) {
    if (!this.ready) return;
    // out of the silence, everything at once
    this.silent = false;
    this.master.gain.cancelScheduledValues(this.now); this.master.gain.setValueAtTime(1, this.now);
    this.master.gain.setTargetAtTime(0.9, this.now + 1, 0.5);
    this.slam(vol, pan);
    this.screech(0.6 * vol, pan);
    this.staticBurst(0.5, 0.25 * vol);
    // sub drop under the hit, felt in the chest
    const t = this.now, o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(24, t + 1.2);
    const g = this._g(0); this._env(g, t, 0.005, 0.7 * vol, 1.3); o.connect(g); o.start(t); o.stop(t + 1.4); this._out(g, { hall: 0.3 });
  }

  whisper(pan) {
    // unintelligible speech, close to the ear, from one side
    if (!this.ready) return;
    const side = pan ?? (Math.random() < 0.5 ? -0.85 : 0.85);
    let t = this.now;
    const n = 6 + Math.floor(Math.random() * 6);
    const vk = Object.keys(VOWELS);
    for (let i = 0; i < n; i++) {
      const dur = 0.09 + Math.random() * 0.2;
      if (Math.random() < 0.35) { // sibilant
        const s = this._shot(this.white, t, dur); const g = this._g(0); this._env(g, t, 0.02, 0.025, dur);
        s.connect(this._f('highpass', 4500 + Math.random() * 2000, 1)).connect(g); this._out(g, { pan: side, room: 0.1 });
      }
      const v = VOWELS[vk[Math.floor(Math.random() * vk.length)]];
      const s = this._shot(this.pink, t, dur + 0.05); const g = this._g(0); this._env(g, t, dur * 0.3, 0.07, dur * 0.7);
      const sum = this._g(1);
      for (let k = 0; k < 3; k++) s.connect(this._f('bandpass', v[k], 7 + k * 3)).connect(this._link([1, 0.7, 0.4][k], sum));
      sum.connect(g); this._out(g, { pan: side * (0.8 + Math.random() * 0.2), room: 0.15 });
      t += dur + (Math.random() < 0.3 ? 0.15 : 0.02);
    }
  }

  explosion(vol = 1) {
    if (!this.ready) return;
    const t = this.now;
    this.boom(vol);
    const s = this._shot(this.white, t, 3.6);
    const f = this._f('lowpass', 4000, 0.4); f.frequency.exponentialRampToValueAtTime(90, t + 3.2);
    const g = this._g(0); this._env(g, t, 0.008, vol * 0.7, 3.4);
    s.connect(f).connect(g); this._out(g, { hall: 0.8 });
    const c = this._shot(this.crackle, t + 0.2, 2.5); const cg = this._g(0); this._env(cg, t + 0.2, 0.01, vol * 4, 2.3);
    c.connect(this._f('bandpass', 1200, 0.8)).connect(cg); this._out(cg, { hall: 0.5 });
  }

  rumble(dur = 8, vol = 0.35) {
    if (!this.ready) return;
    const t = this.now;
    const s = this._shot(this.brown, t, dur + 0.2);
    const f = this._f('lowpass', 75, 0.8);
    const g = this._g(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 1.4, t + Math.min(1.5, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g); this._out(g, { hall: 0.5, room: 0.2 });
  }
}
