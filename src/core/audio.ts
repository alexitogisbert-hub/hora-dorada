/** Todo el sonido se sintetiza con Web Audio: motor, neumáticos, viento, pasos, golpes y avisos. */
import { clamp, clamp01 } from './util';

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private engine!: { o: OscillatorNode[]; lp: BiquadFilterNode; g: GainNode; rumble: GainNode; ng: GainNode };
  private skid!: { g: GainNode; a: BiquadFilterNode; b: BiquadFilterNode };
  private wind!: { g: GainNode; f: BiquadFilterNode };
  private nitro!: { g: GainNode; f: BiquadFilterNode };
  private rain!: GainNode[];
  private wail!: { o: OscillatorNode; o2: OscillatorNode; g: GainNode; f: BiquadFilterNode };
  volume = 0.7;

  /** Debe llamarse desde un gesto del usuario. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5;
    this.master = c.createGain(); this.master.gain.value = this.volume;
    this.master.connect(comp).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // --- motor: orden de encendido + subarmónico + quinta, saturados y filtrados
    const pre = c.createGain(); pre.gain.value = 0.5;
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(512);
    for (let i = 0; i < 512; i++) { const x = i / 256 - 1; curve[i] = Math.tanh(x * 2.6 + 0.25) * 0.8; }
    shaper.curve = curve;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.1;
    const g = c.createGain(); g.gain.value = 0;
    const types: OscillatorType[] = ['sawtooth', 'square', 'sawtooth', 'triangle'], amps = [0.5, 0.36, 0.2, 0.42];
    const o = types.map((t, i) => { const q = c.createOscillator(); q.type = t; const a = c.createGain(); a.gain.value = amps[i]; q.connect(a).connect(pre); q.start(); return q; });
    // aspereza: ruido modulado por el propio motor
    const ng = c.createGain(); ng.gain.value = 0.06;
    const rumble = c.createGain(); rumble.gain.value = 0;
    o[1].connect(rumble.gain);
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 420; nf.Q.value = 0.6;
    this.loop().connect(nf).connect(rumble).connect(ng).connect(pre);
    pre.connect(shaper).connect(lp).connect(g).connect(this.master);
    this.engine = { o, lp, g, rumble, ng };

    // --- neumáticos
    const sg = c.createGain(); sg.gain.value = 0;
    const a = c.createBiquadFilter(); a.type = 'bandpass'; a.Q.value = 5;
    const b = c.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 7;
    const sn = this.loop(); sn.connect(a).connect(sg); sn.connect(b).connect(sg); sg.connect(this.master);
    this.skid = { g: sg, a, b };

    const layer = (type: BiquadFilterType, f0: number, q: number) => {
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = f0; f.Q.value = q;
      const gg = c.createGain(); gg.gain.value = 0; this.loop().connect(f).connect(gg).connect(this.master);
      return { g: gg, f };
    };
    this.wind = layer('bandpass', 500, 0.5);
    this.nitro = layer('highpass', 1800, 0.8);
    this.rain = [layer('bandpass', 1300, 0.35).g, layer('highpass', 5200, 0.4).g];
    // sirena de dos tonos, algo sucia, como sale de un altavoz de bocina
    const wo = c.createOscillator(), wo2 = c.createOscillator(), wf = c.createBiquadFilter(), wg = c.createGain(); wo.type = 'square'; wo2.type = 'sawtooth'; wf.type = 'bandpass'; wf.Q.value = 0.9; wf.frequency.value = 1100; wg.gain.value = 0;
    wo.connect(wf); wo2.connect(wf); wf.connect(wg).connect(this.master); wo.start(); wo2.start(); this.wail = { o: wo, o2: wo2, g: wg, f: wf };
    const city = layer('lowpass', 210, 0.4); city.g.gain.value = 0.055;
  }

  setVolume(v: number) { this.volume = v; if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  suspend(on: boolean) { if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }

  private loop() { const s = this.ctx!.createBufferSource(); s.buffer = this.noise; s.loop = true; s.loopStart = Math.random(); s.start(0, Math.random() * 2); return s; }

  /** Sonidos continuos; se llama en cada fotograma. */
  frame(p: { rpm: number; throttle: number; speed: number; slip: number; nitro: boolean; inCar: boolean; distance: number; rain: number; wet: number }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, set = (a: AudioParam, v: number, k = 0.04) => a.setTargetAtTime(v, t, k);
    const f = (p.rpm / 60) * 2.0, near = p.inCar ? 1 : clamp01(1 - p.distance / 30) * 0.4;
    const [a, b, c, d] = this.engine.o;
    set(a.frequency, f, 0.025); set(b.frequency, f * 0.5, 0.025); set(c.frequency, f * 1.503, 0.025); set(d.frequency, f * 0.25, 0.025);
    set(this.engine.lp.frequency, 260 + p.rpm * 0.11 + p.throttle * (700 + p.rpm * 0.24), 0.05);
    set(this.engine.g.gain, near * (0.075 + p.throttle * 0.1 + (p.rpm / 8200) * 0.05), 0.05);
    set(this.engine.ng.gain, 0.15 + p.throttle * 0.5);
    set(this.skid.g.gain, p.slip * p.slip * 0.42, 0.045);
    set(this.skid.a.frequency, 780 + p.speed * 9 + p.slip * 180); set(this.skid.b.frequency, 1650 + p.speed * 14);
    const v = clamp01(p.speed / 75);
    set(this.wind.g.gain, p.inCar ? v * v * 0.3 : 0.012, 0.1); set(this.wind.f.frequency, 350 + v * 900);
    // la lluvia suena más sorda desde dentro; el agua en los neumáticos se suma al rodar
    set(this.rain[0].gain, p.rain * (p.inCar ? 0.085 : 0.06) + p.wet * v * 0.09, 0.3); set(this.rain[1].gain, p.rain * (p.inCar ? 0.012 : 0.045) + p.wet * v * 0.05, 0.3);
    set(this.nitro.g.gain, p.nitro ? 0.13 : 0, 0.07);
  }

  /** Sirena más cercana: distancia en metros y velocidad a la que se acerca, o null si no suena ninguna. */
  siren(at: { d: number; v: number; time: number } | null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, w = this.wail; w.g.gain.setTargetAtTime(at ? 0.075 / (1 + (at.d / 26) ** 1.6) : 0, t, 0.12); if (!at) return;
    const f = ((at.time * 0.9) % 1 < 0.5 ? 466 : 622) * (1 + clamp(at.v, -60, 60) / 343);
    w.o.frequency.setTargetAtTime(f, t, 0.012); w.o2.frequency.setTargetAtTime(f * 1.004, t, 0.012); w.f.frequency.setTargetAtTime(700 + 1100 * clamp01(1 - at.d / 120), t, 0.2);
  }

  private burst(dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass', delay = 0, endFreq = freq) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
  private tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', delay = 0, endFreq = freq) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }

  step(run: boolean, metal: boolean) {
    const k = run ? 1.35 : 1;
    if (metal) { this.tone(310 + Math.random() * 60, 0.12, 0.03 * k, 'triangle'); this.burst(0.07, 1900, 3, 0.09 * k); }
    this.burst(0.075, 380 + Math.random() * 160, 1.1, 0.26 * k, 'bandpass', 0, 130);
    this.burst(0.05, 2600, 0.8, 0.045 * k, 'bandpass', 0.018);
  }
  land(v: number) { this.burst(0.16, 260, 0.8, clamp(v * 0.05, 0.1, 0.5), 'lowpass', 0, 70); }
  eat() { [0, 0.16, 0.33].forEach((t) => this.burst(0.07, 1300, 1.6, 0.09, 'bandpass', t, 700)); }
  swing() { this.burst(0.16, 700, 0.9, 0.1, 'bandpass', 0, 1500); }
  effort() { this.burst(0.12, 420, 1.4, 0.05, 'bandpass', 0, 260); }
  punch(k: number) { this.burst(0.07, 900, 0.7, 0.34 * k, 'lowpass', 0, 160); this.tone(115, 0.12, 0.3 * k, 'sine', 0, 48); this.burst(0.035, 2600, 1.2, 0.12 * k); }
  thump(v: number) { const k = clamp(v / 18, 0.35, 1); this.burst(0.2, 420, 0.8, 0.6 * k, 'lowpass', 0, 60); this.tone(82, 0.22, 0.42 * k, 'sine', 0, 36); this.burst(0.12, 1500, 1, 0.12 * k, 'bandpass', 0.01); }
  crash(v: number) {
    const k = clamp01(v / 18);
    this.burst(0.5, 520, 0.5, 0.35 + k * 0.6, 'lowpass', 0, 60);
    this.burst(0.28 + k * 0.4, 2700, 0.7, 0.08 + k * 0.3, 'bandpass', 0.01, 900);
    this.tone(88, 0.3, 0.25 + k * 0.3, 'triangle', 0, 34);
    if (k > 0.4) for (let i = 0; i < 6; i++) this.tone(2400 + Math.random() * 3600, 0.1, 0.02, 'sine', 0.06 + Math.random() * 0.35);
  }
  scrape(v: number) { this.burst(0.13, 1700, 2.2, clamp(v * 0.022, 0.03, 0.14)); }
  shift() { this.burst(0.05, 900, 0.8, 0.05); this.burst(0.09, 170, 0.8, 0.14, 'lowpass', 0.02); }
  door() { this.burst(0.09, 320, 0.8, 0.42, 'lowpass', 0, 90); this.tone(125, 0.1, 0.18, 'triangle', 0.01, 60); this.burst(0.03, 2300, 1.5, 0.08, 'bandpass', 0.05); }
  whoosh() { this.burst(0.42, 500, 0.9, 0.22, 'bandpass', 0, 2100); }
  horn(gain: number) { for (const f of [349, 440]) this.tone(f, 0.5, 0.06 * gain, 'sawtooth'); }
  coin() { [988, 1319].forEach((f, i) => this.tone(f, 0.28, 0.085, 'triangle', i * 0.07)); }
  success() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.42, 0.095, 'triangle', i * 0.085)); }
  fail() { [330, 262, 196].forEach((f, i) => this.tone(f, 0.38, 0.09, 'triangle', i * 0.13)); }
  start_() { [440, 660].forEach((f, i) => this.tone(f, 0.2, 0.09, 'square', i * 0.1)); }
  beep(high = false) { this.tone(high ? 1180 : 780, 0.09, 0.055, 'square'); }
  click() { this.tone(660, 0.05, 0.05, 'triangle'); }
  camera() { this.burst(0.05, 3400, 1, 0.16, 'highpass'); this.burst(0.06, 2200, 1, 0.12, 'highpass', 0.09); }
}
