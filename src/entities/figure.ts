/** Persona animada: capturas elegidas por `Motion`, acciones sueltas, pies que pisan de verdad, reacciones con muelles, caídas con física y gestos de la cara. */
import * as THREE from 'three';
import type { ColliderGrid, Ground } from '../core/collision';
import { clamp } from '../core/util';
import { BONES, type Clip, type Motion, type MotionDB, quick } from './motion';
import { Ragdoll, type Obstacle } from './ragdoll';

/** Acción suelta en curso. `hold` la deja en el último fotograma; `manual` la avanza quien la lanzó. */
export interface Shot { name: string; t: number; to: number; speed: number; in: number; out: number; hold: boolean; manual: boolean; done: boolean }
/** Levantarse: dónde está la cadera (m) y hacia dónde apunta la cabeza en el primer fotograma, respecto al punto final. */
const RISE = { levantar_a: { x: -0.15, z: 0.65, head: -0.103 }, levantar_b: { x: 0.56, z: -0.08, head: 1.875 } };
const NB = BONES.length;
/** Extras de un fotograma: mirada, suelo para los pies y si pisa. */
export interface Extra { /** Piernas recogidas en el aire, 0..1. */ tuck?: number; /** Metros que se sostiene la cadera sobre la captura, con los pies donde estaban. */ lift?: number; /** Dedos: 0 relajados, 1 puño; sin definir, los pone la toma. */ fist?: number; look?: { yaw: number; pitch: number; lean: number }; floor?: (x: number, z: number) => number; grounded?: boolean; time?: number }
interface Foot { thigh: THREE.Object3D; calf: THREE.Object3D; foot: THREE.Object3D; toe: THREE.Object3D; bit: number; on: boolean; pitch: number; lx: number; lz: number; ox: number; oz: number; dx: number; dz: number; gy: number; hop: number; fresh: boolean; wx: number; wz: number; A: THREE.Vector3; T: THREE.Vector3; qA: THREE.Quaternion; hinge: THREE.Vector3 }

export class Figure {
  readonly root = new THREE.Group();
  readonly tilt = new THREE.Group();
  readonly mixer: THREE.AnimationMixer;
  readonly act = new Map<string, THREE.AnimationAction>();
  readonly bones = new Map<string, THREE.Object3D>();
  shot: Shot | null = null;
  doll: Ragdoll | null = null;
  private main: THREE.Object3D[]; private hipK: number;
  // postura del mezclador, postura de este fotograma y desfase que se va apagando (giro y velocidad de giro)
  private mix = new Float32Array(NB * 4 + 3); private pose = new Float32Array(NB * 4 + 3); private out = new Float32Array(NB * 4 + 3); private wasPose = new Float32Array(NB * 4 + 3);
  private off = new Float32Array(NB * 3 + 3); private vel = new Float32Array(NB * 3 + 3); private speed = new Float32Array(NB * 3 + 3);
  private from = ''; private playing: THREE.AnimationAction | null = null; private baseT = 0; private pending = 0; private half = 0.1; private young = false; private live = false;
  private feet: Foot[]; private plant = 0; private sink = 0; private sinkV = 0;
  /** Tronco y cabeza sobre muelles: cabeceo, balanceo y giro. */
  private jx = 0; private jz = 0; private jy = 0; private vx = 0; private vz = 0; private vy = 0; private hx = 0; private hz = 0; private hvx = 0; private hvz = 0;
  /** Tobillos y cadera vistos desde la raíz, y sus velocidades: con esto se engancha la marcha al acabar una acción. */
  private feel = new Float32Array(15); private felt = new Float32Array(9); private sensed = 0; private acting = false;
  private fingers: { o: THREE.Object3D; open: THREE.Quaternion; shut: THREE.Quaternion }[] = []; private fist = 0;
  private takes = new Map<string, Clip>(); private hip3 = new Float32Array(3);
  private face: THREE.Mesh | null = null; private soft: Soft | null = null; private blink = 2; private gaze = 0; private gx = 0; private gy = 0;
  /** 0..1: ceño y boca de esfuerzo o de dolor. */
  strain = 0; pain = 0;

  constructor(scene: THREE.Object3D, clips: Map<string, THREE.AnimationClip>, private db: MotionDB | null = null) {
    this.root.add(this.tilt); this.tilt.add(scene);
    this.mixer = new THREE.AnimationMixer(scene);
    for (const [n, c] of clips) { const a = this.mixer.clipAction(c); a.play(); a.enabled = false; a.timeScale = 0; a.setEffectiveWeight(0); this.act.set(n, a); }
    scene.traverse((o) => { if (BONES.includes(o.name)) this.bones.set(o.name, o); const m = o as THREE.Mesh; if (m.isMesh && m.morphTargetDictionary?.parpadeo !== undefined) this.face = m; });
    if (!this.face) this.soft = softFace(scene);
    this.main = BONES.map((n) => this.bones.get(n)!); this.hipK = this.main[0].position.y; this.read(this.mix);
    const v = () => new THREE.Vector3();
    this.feet = ['L', 'R'].map((s, i) => ({ thigh: this.bones.get(`Bip01_${s}_Thigh`)!, calf: this.bones.get(`Bip01_${s}_Calf`)!, foot: this.bones.get(`Bip01_${s}_Foot`)!, toe: this.bones.get(`Bip01_${s}_Toe0`)!, bit: 1 << i, on: false, pitch: 0, lx: 0, lz: 0, ox: 0, oz: 0, dx: 0, dz: 0, gy: 0, hop: 0, fresh: true, wx: 0, wz: 0, A: v(), T: v(), qA: new THREE.Quaternion(), hinge: new THREE.Vector3(0, 0, 1) }));
    // eje de la rodilla: el del hueso que más se parece al plano de la pierna en reposo
    scene.updateMatrixWorld(true);
    for (const f of this.feet) { f.thigh.matrixWorld.decompose(a, qt, W); b.setFromMatrixPosition(f.calf.matrixWorld); c.setFromMatrixPosition(f.foot.matrixWorld); n.crossVectors(ac.subVectors(c, a), ab.subVectors(b, a)).applyQuaternion(qt.invert()); const k = ['x', 'y', 'z'] as const, m = k.reduce((p, q) => (Math.abs(n[q]) > Math.abs(n[p]) ? q : p)); f.hinge.set(0, 0, 0)[m] = Math.sign(n[m]) || 1; }
    db?.clips.forEach((c) => { if (c.tag === 'accion') this.takes.set(c.name, c); });
    this.eval(clips.has('quieto') ? 'quieto' : [...clips.keys()][0], 0, 0); // deja las manos relajadas
    for (const t of clips.get('golpe1')?.tracks ?? []) { const o = /Finger/.test(t.name) && /quaternion$/.test(t.name) ? scene.getObjectByName(t.name.split('.')[0]) : null; if (o) this.fingers.push({ o, open: o.quaternion.clone(), shut: new THREE.Quaternion().fromArray(t.values as unknown as number[], 0) }); }
  }

  play(name: string, o: { from?: number; to?: number; speed?: number; in?: number; out?: number; hold?: boolean; manual?: boolean } = {}): Shot {
    const i = o.in ?? 0.12; this.pending = Math.max(0.02, i * 0.7);
    return (this.shot = { name, t: o.from ?? 0, to: o.to ?? (this.takes.has(name) ? this.takes.get(name)!.n / 30 : this.act.get(name)!.getClip().duration), speed: o.speed ?? 1, in: i, out: o.out ?? 0.22, hold: !!o.hold, manual: !!o.manual, done: false });
  }
  stop(fade = 0.2) { if (this.shot) { this.pending = Math.max(0.02, fade * 0.6); this.shot = null; } }
  /** Empujón al tronco: dirección en el mundo y fuerza (1 = puñetazo fuerte). El cuerpo cede y vuelve solo. */
  jolt(x: number, z: number, k: number, twist = 0) { const h = this.root.rotation.y, s = Math.sin(h), c = Math.cos(h), f = x * s + z * c, l = x * c - z * s; this.vx += f * k * 5.5; this.vz -= l * k * 5.5; this.hvx -= f * k * 7; this.hvz += l * k * 7; this.vy += twist * k * 6; }
  /** Las rodillas absorben una caída a `v` m/s. */
  absorb(v: number) { this.sinkV -= clamp(v, 0, 9) * 0.34; this.vx += clamp(v, 0, 9) * 0.35; }

  /** Respiración: el pecho sube y los hombros acompañan, más deprisa cuanto mayor es el esfuerzo (0..1). */
  breath(dt: number, effort: number) { this.air = (this.air + dt * (0.24 + effort * 0.45) * Math.PI * 2) % (Math.PI * 2); this.chest = Math.sin(this.air) * (0.012 + effort * 0.03); }
  private air = 0; private chest = 0;

  private read(p: Float32Array) { this.main.forEach((b, i) => b.quaternion.toArray(p, i * 4)); this.main[0].position.toArray(p, NB * 4); }
  private write(p: Float32Array) { this.main.forEach((b, i) => b.quaternion.fromArray(p, i * 4)); this.main[0].position.fromArray(p, NB * 4); }
  /** El mezclador no reescribe los huesos que no cambian: hay que devolverles su valor antes de avanzar. */
  private eval(name: string, t: number, dt: number) {
    const a = this.act.get(name)!; this.write(this.mix);
    if (this.playing !== a) { if (this.playing) { this.playing.enabled = false; this.playing.setEffectiveWeight(0); } a.enabled = true; a.setEffectiveWeight(1); this.playing = a; }
    a.time = Math.min(t, a.getClip().duration - 1e-3); this.mixer.update(dt); this.read(this.mix);
  }

  update(dt: number, base: string | Motion, x: Extra = {}) {
    let s = this.shot;
    if (s) {
      if (!s.manual) s.t += dt * s.speed;
      // el final de la toma ya se funde con lo siguiente
      if (!s.hold && !s.manual && s.to - s.t < s.out * s.speed * 0.6) { s.done = true; this.pending = Math.max(0.05, s.out * 0.5); this.shot = s = null; }
      else if (s.t > s.to) s.t = s.to;
    }
    // acaba una acción: se sigue por la captura que mejor continúa la postura en que ha quedado el cuerpo
    if (!s && this.acting && this.sensed > 1 && typeof base !== 'string') base.adopt(this.feel);
    if (!s) this.sensed = 0; this.acting = !!s;
    const take = s ? this.takes.get(s.name) : undefined, m = !s && typeof base !== 'string' ? base : null, name = s ? s.name : m ? '' : (base as string);
    // --- postura de origen
    if (m) { this.pose.set(m.q); this.pose[NB * 4] = m.h[0] * 100; this.pose[NB * 4 + 1] = (m.h[1] * this.hipK) / m.db.hip; this.pose[NB * 4 + 2] = m.h[2] * 100; }
    else if (take) { const f = clamp(s!.t * 30, 0, take.n - 1.001), i = Math.floor(f), h = this.hip3; this.db!.pose(take.at + i, take.at + i + 1, f - i, this.pose, h); this.pose[NB * 4] = h[0] * 100; this.pose[NB * 4 + 1] = (h[1] * this.hipK) / this.db!.hip; this.pose[NB * 4 + 2] = h[2] * 100; }
    else { if (name !== this.from) this.baseT = 0; this.baseT += dt; this.eval(name, s ? s.t : x.time ?? this.baseT % this.act.get(name)!.getClip().duration, dt); this.pose.set(this.mix); }
    if (this.live) {
      if (this.pending) this.shift(this.pending, dt); else if (name !== this.from) this.shift(0.12, dt); else if (m?.jumped) this.shift(0.085, dt);
    }
    this.pending = 0; this.from = name; this.settle(dt); this.write(this.out);
    this.root.updateWorldMatrix(true, false);
    if (x.look) this.bend(dt, x.look, s ? 0.35 : 1);
    if (x.fist !== undefined) { this.fist += (x.fist - this.fist) * Math.min(1, dt * 7); for (const f of this.fingers) f.o.quaternion.slerpQuaternions(f.open, f.shut, this.fist); }
    if (s && dt > 0) this.sense(dt);
    if (x.floor) this.ground(dt, x.floor, x.grounded !== false && !(s && FREE.includes(s.name)), m, x.tuck ?? 0, x.lift ?? 0); else { this.plant = 0; this.feet.forEach((f) => { f.on = false; f.fresh = true; }); }
  }

  /** Mide la postura de la acción en curso como la mide la base: desde la raíz y en metros. */
  private sense(dt: number) {
    const r = this.root, s = Math.sin(r.rotation.y), c = Math.cos(r.rotation.y), k = this.db ? (this.db.hip * 100) / this.hipK : 1, w = this.felt, F = this.feel; this.main[0].updateWorldMatrix(true, true);
    [this.feet[0].foot, this.feet[1].foot, this.main[0]].forEach((b, i) => {
      V.setFromMatrixPosition(b.matrixWorld); const o = i * 3, vx = (V.x - w[o]) / dt, vy = (V.y - w[o + 1]) / dt, vz = (V.z - w[o + 2]) / dt; w[o] = V.x; w[o + 1] = V.y; w[o + 2] = V.z;
      if (i < 2) { const x = V.x - r.position.x, z = V.z - r.position.z; F[o] = x * c - z * s; F[o + 1] = (V.y - r.position.y) * k; F[o + 2] = x * s + z * c; }
      F[6 + o] = vx * c - vz * s; F[7 + o] = clamp(vy, -3, 3); F[8 + o] = vx * s + vz * c;
    });
    this.sensed++;
  }

  // ------------------------------------------------------- transiciones con inercia
  /** Cambio de toma: el salto entre la postura dibujada y la nueva se convierte en un desfase que se apaga conservando la velocidad. */
  private shift(half: number, dt: number) {
    const { out, pose, off, vel, speed } = this; this.half = half; this.young = true;
    for (let i = 0; i < NB; i++) { qa.fromArray(out, i * 4); qb.fromArray(pose, i * 4).invert(); rotvec(qa.multiply(qb), va); for (let k = 0; k < 3; k++) { const v = clamp(speed[i * 3 + k], -14, 14); off[i * 3 + k] = va.getComponent(k) + v * dt; vel[i * 3 + k] = v; } }
    for (let k = 0; k < 3; k++) { const v = clamp(speed[NB * 3 + k], -400, 400); off[NB * 3 + k] = out[NB * 4 + k] - pose[NB * 4 + k] + v * dt; vel[NB * 3 + k] = v; }
  }
  private settle(dt: number) {
    const { out, pose, off, vel, speed, wasPose } = this, y = quick(this.half), e = Math.exp(-y * dt), first = this.young, idt = dt > 1e-4 ? 1 / dt : 0;
    // en el segundo fotograma ya se sabe a qué velocidad va la toma nueva: se resta del desfase
    if (this.after && !first && idt) { for (let i = 0; i < NB; i++) { qa.fromArray(pose, i * 4); qc.fromArray(wasPose, i * 4).invert(); rotvec(qa.multiply(qc), va); for (let k = 0; k < 3; k++) vel[i * 3 + k] -= clamp(va.getComponent(k) * idt, -14, 14); } for (let k = 0; k < 3; k++) vel[NB * 3 + k] -= clamp((pose[NB * 4 + k] - wasPose[NB * 4 + k]) * idt, -400, 400); }
    for (let i = 0; i < NB; i++) {
      qb.fromArray(pose, i * 4);
      for (let k = 0; k < 3; k++) { const j = i * 3 + k; if (!first) { const w = vel[j] + off[j] * y; off[j] = e * (off[j] + w * dt); vel[j] = e * (vel[j] - w * y * dt); } }
      const a = off[i * 3], b = off[i * 3 + 1], c = off[i * 3 + 2], l = Math.hypot(a, b, c);
      if (l > 1e-4) { qa.setFromAxisAngle(va.set(a / l, b / l, c / l), l); qb.premultiply(qa); }
      // velocidad con la que se mueve el hueso, para la próxima transición
      if (idt && this.live) { qc.fromArray(out, i * 4).invert(); rotvec(qc.premultiply(qb), va); speed[i * 3] = va.x * idt; speed[i * 3 + 1] = va.y * idt; speed[i * 3 + 2] = va.z * idt; }
      qb.toArray(out, i * 4);
    }
    for (let k = 0; k < 3; k++) { const j = NB * 3 + k, p = NB * 4 + k; if (!first) { const w = vel[j] + off[j] * y; off[j] = e * (off[j] + w * dt); vel[j] = e * (vel[j] - w * y * dt); } const n = pose[p] + off[j]; if (idt && this.live) speed[j] = (n - out[p]) * idt; out[p] = n; }
    this.after = first && dt > 0; if (this.after) wasPose.set(pose); if (dt > 0) this.young = false; this.live = true;
  }
  private after = false;

  // ------------------------------------------------------- tronco y mirada
  private bend(dt: number, l: { yaw: number; pitch: number; lean: number }, k: number) {
    // muelles poco amortiguados: el tronco cede a los golpes y la cabeza va detrás
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.vx += (-150 * this.jx - 13 * this.vx) * h; this.vz += (-150 * this.jz - 13 * this.vz) * h; this.vy += (-130 * this.jy - 12 * this.vy) * h; this.jx += this.vx * h; this.jz += this.vz * h; this.jy += this.vy * h;
      this.hvx += (-110 * this.hx - 9 * this.hvx) * h; this.hvz += (-110 * this.hz - 9 * this.hvz) * h; this.hx += this.hvx * h; this.hz += this.hvz * h;
    }
    this.root.getWorldQuaternion(R); Ri.copy(R).invert();
    const turn = (n: string, x: number, y: number, z: number) => {
      if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 0.002) return;
      const b = this.bones.get(n)!; b.parent!.updateWorldMatrix(true, false); b.parent!.matrixWorld.decompose(V, P, W); T.copy(R).multiply(D.setFromEuler(E.set(x, y, z, 'YXZ'))).multiply(Ri);
      b.quaternion.copy(D.copy(P).invert().multiply(T).multiply(P).multiply(b.quaternion));
    };
    const jx = clamp(this.jx, -0.6, 0.6), jz = clamp(this.jz, -0.5, 0.5), jy = clamp(this.jy, -0.7, 0.7), a = l.lean * k;
    const br = this.chest; if (br) { turn('Bip01_L_Clavicle', 0, 0, br * 0.9); turn('Bip01_R_Clavicle', 0, 0, -br * 0.9); }
    turn('Bip01_Spine1', a * 0.5 + jx * 0.45 - br, jy * 0.5, jz * 0.45); turn('Bip01_Spine2', a * 0.5 + jx * 0.55, l.yaw * 0.16 * k + jy * 0.5, jz * 0.55);
    turn('Bip01_Neck', br * 0.7 + l.pitch * 0.35 * k - a * 0.5 + this.hx * 0.5, l.yaw * 0.34 * k, this.hz * 0.5); turn('Bip01_Head', l.pitch * 0.5 * k - a * 0.3 + this.hx * 0.5, l.yaw * 0.5 * k, this.hz * 0.5);
  }

  // ------------------------------------------------------- pies
  /** Clava en el suelo el pie que apoya, lo adapta a bordillos y cuestas, ajusta la zancada a la velocidad y baja la cadera si no llega. */
  private ground(dt: number, floor: (x: number, z: number) => number, on: boolean, m: Motion | null, tuck: number, lift: number) {
    const base = this.root.position.y, h = this.root.rotation.y, sh = Math.sin(h), ch = Math.cos(h), long = m ? m.stride - 1 : 0, hip = this.main[0]; this.plant += ((on ? 1 : 0) - this.plant) * Math.min(1, dt * (on ? 20 : 11)); let low = 0;
    hip.updateWorldMatrix(true, false); V.setFromMatrixPosition(hip.matrixWorld); const px = V.x, pz = V.z;
    for (const f of this.feet) {
      f.toe.updateWorldMatrix(true, false); f.A.setFromMatrixPosition(f.foot.matrixWorld); f.T.setFromMatrixPosition(f.toe.matrixWorld); f.foot.matrixWorld.decompose(V, f.qA, W);
      // zancada: el pie se adelanta o se retrasa respecto a la cadera en la misma proporción que la velocidad
      if (long) { const go = ((f.A.x - px) * sh + (f.A.z - pz) * ch) * long, gx = go * sh, gz = go * ch; f.A.x += gx; f.A.z += gz; f.T.x += gx; f.T.z += gz; f.wx = gx; f.wz = gz; } else f.wx = f.wz = 0;
      const step = on && (m ? (m.contact & f.bit) !== 0 : f.T.y - base < 0.06);
      const dx0 = f.dx, dz0 = f.dz; let tx = 0, tz = 0;
      if (step && !f.on && !f.fresh && Math.hypot(f.ox, f.oz) < 0.06) { f.on = true; f.lx = f.T.x + f.dx; f.lz = f.T.z + f.dz; f.ox = f.oz = 0; }
      else if (f.on && (!step || Math.hypot(f.lx - f.T.x, f.lz - f.T.z) > 0.24)) { f.on = false; f.ox = dx0; f.oz = dz0; }
      f.fresh = false;
      if (f.on) { tx = f.lx - f.T.x; tz = f.lz - f.T.z; }
      const e = Math.exp(-dt * 11); f.ox *= e; f.oz *= e; f.dx = tx + (f.on ? 0 : f.ox); f.dz = tz + (f.on ? 0 : f.oz);
      // el pie que va por el aire no roza el suelo, y el que se suelta lejos de su sitio vuelve dando un pasito, no arrastrando
      f.hop += ((f.on || !on ? 0 : clamp(Math.max((Math.hypot(f.ox, f.oz) - 0.02) * 0.45, m && !step ? 0.045 - (f.T.y - base) : 0), 0, 0.08)) - f.hop) * (1 - Math.exp(-dt * 24));
      // altura del suelo bajo el talón y la punta: el pie que avanza ya sube para el siguiente escalón
      const ga = floor(f.A.x + f.dx, f.A.z + f.dz), gt = floor(f.T.x + f.dx, f.T.z + f.dz), g = Math.max(ga, gt), d = on ? clamp(g - base, -0.42, 0.42) : 0; f.gy += (d - f.gy) * (1 - Math.exp(-dt * (d > f.gy ? 26 : 15)));
      // en cuesta, la suela sigue la pendiente; un bordillo no cuenta
      const rise = (floor(f.A.x + f.dx + sh * 0.2, f.A.z + f.dz + ch * 0.2) - ga) * 5; f.pitch += ((on && Math.abs(rise) < 0.6 ? Math.atan(rise) : 0) - f.pitch) * (1 - Math.exp(-dt * 14)); if (Math.abs(f.pitch) < 1e-3) f.pitch = 0;
      low = Math.min(low, f.gy);
    }
    // cadera: baja con el pie más hundido y amortigua las recepciones
    const n = Math.max(1, Math.ceil(dt / 0.012)), q = dt / n; for (let i = 0; i < n; i++) { this.sinkV += ((low - this.sink) * 210 - this.sinkV * 23) * q; this.sink += this.sinkV * q; } this.sink = clamp(this.sink, -0.55, 0.05);
    if (m?.still) m.lean((this.feet[0].dx + this.feet[1].dx) / 2, (this.feet[0].dz + this.feet[1].dz) / 2, dt);
    const w = this.plant; if (w < 0.02 && tuck < 0.01) return;
    hip.position.y += (this.sink + lift) * w * 100;
    for (const f of this.feet) {
      f.thigh.updateWorldMatrix(true, false); f.calf.updateWorldMatrix(false, false); f.foot.updateWorldMatrix(false, false);
      if (f.pitch) { f.qA.premultiply(q1.setFromAxisAngle(n3.set(-ch, 0, sh), f.pitch * w)); }
      // en el aire las piernas se recogen, una más que la otra
      const up = tuck * (f.bit === 1 ? 0.17 : 0.1), fw = tuck * (f.bit === 1 ? 0.24 : 0.13);
      V.set(f.A.x - f.wx * (1 - w) + f.dx * w + fw * sh, f.A.y + (f.gy + f.hop) * w + up, f.A.z - f.wz * (1 - w) + f.dz * w + fw * ch); reach(f, V);
    }
  }

  /** Parpadeo, mirada y gestos. */
  gesture(dt: number, seed = Math.random) {
    const f = this.face, b = this.soft; if (!f && !b) return;
    if ((this.blink -= dt) < -0.17) this.blink = 1.6 + seed() * 3.6 + (seed() < 0.15 ? -1.5 : 0);
    // baja más deprisa de lo que sube
    const u = -this.blink / 0.17, shut = this.blink < 0 ? (u < 0.4 ? u / 0.4 : 1 - ((u - 0.4) / 0.6) ** 1.5) : 0;
    if ((this.gaze -= dt) < 0) { this.gaze = 0.5 + seed() * 2.4; const wide = seed() < 0.4; this.gx = (seed() - 0.5) * (wide ? 1 : 0.24); this.gy = (seed() - 0.6) * (wide ? 0.5 : 0.16); }
    if (b) { // peatones: huesos de los párpados y de los ojos
      const k = Math.min(1, dt * 30), out = this.doll?.settled ? 1 : 0; b.x += (this.gx * 0.38 - b.x) * k; b.y += (this.gy * 0.3 - b.y) * k;
      const lid = Math.max(LID - b.y * 0.7, shut, out, this.pain * 0.8); b.lids.forEach((l) => l.o.position.copy(l.p).addScaledVector(l.down, lid)); b.eyes.forEach((e) => e.o.quaternion.copy(e.q).premultiply(q1.setFromAxisAngle(e.up, b.x)).premultiply(q2.setFromAxisAngle(e.side, -b.y)));
      b.brow += (Math.max(this.strain, this.pain) - b.brow) * Math.min(1, dt * 9); b.brows.forEach((l) => l.o.position.copy(l.p).addScaledVector(l.down, b.brow * 0.55)); b.jaw.forEach((l) => l.o.position.copy(l.p).addScaledVector(l.down, Math.max(this.pain * 0.8, this.strain * 0.25, out * 0.3)));
      this.pain = Math.max(0, this.pain - dt * 1.1); this.strain = Math.max(0, this.strain - dt * 0.8); return;
    }
    const d = f!.morphTargetDictionary!, m = f!.morphTargetInfluences!;
    const go = (n: string, v: number, k: number) => { const i = d[n]; if (i !== undefined) m[i] += (v - m[i]) * Math.min(1, dt * k); };
    const out = this.doll?.settled ? 1 : 0;
    m[d.parpadeo] = Math.max(0.16 - this.gy * 0.4, shut, out, this.pain * 0.75);
    go('izq', Math.max(0, this.gx), 30); go('der', Math.max(0, -this.gx), 30); go('arriba', Math.max(0, this.gy), 30); go('abajo', Math.max(0, -this.gy), 30);
    go('sonrisa', this.strain + this.pain > 0.05 ? 0 : 0.14, 3); go('ceno', Math.max(this.strain, this.pain) * 0.9, 9); go('entornar', this.strain * 0.6 + 0.04, 9); go('mueca', Math.max(this.pain, this.strain * 0.7), 12); go('boca', Math.max(this.pain * 0.45, this.strain * 0.16, out * 0.12), 12);
    this.pain = Math.max(0, this.pain - dt * 1.1); this.strain = Math.max(0, this.strain - dt * 0.8);
  }

  // ------------------------------------------------------------- caídas
  fall(grid: ColliderGrid, ground: Ground, vel: THREE.Vector3, spin: THREE.Vector3, tone = 1) {
    if (this.doll) { this.doll.push(vel); return; }
    this.root.updateWorldMatrix(true, true); this.shot = null;
    this.doll = new Ragdoll(this.bones, grid, ground, vel, spin, tone); this.pain = 1;
  }
  /** Avanza la caída. El grupo raíz sigue a la cadera. */
  stepDoll(dt: number, cars: Obstacle[], floor: (x: number, z: number) => number) {
    const d = this.doll!, was = d.settled; d.step(dt, cars); if (was) return;
    const p = d.p[0]; this.root.position.set(p.x, Math.min(p.y, Math.max(floor(p.x, p.z), p.y - 0.9)), p.z); this.root.updateWorldMatrix(true, false); d.pose();
  }
  /** Deja la caída y empieza a levantarse. Devuelve dónde quedará de pie y mirando hacia dónde. */
  rise(speed = 1): { x: number; z: number; heading: number; time: number } {
    const d = this.doll!, l = d.lying(), n = l.prone ? 'levantar_a' : 'levantar_b', r = RISE[n], hip = this.main[0], heading = l.head - r.head, s = Math.sin(heading), k = Math.cos(heading);
    const x = l.x - (r.x * k + r.z * s), z = l.z - (r.z * k - r.x * s);
    hip.getWorldPosition(V); hip.getWorldQuaternion(R);
    this.root.position.x = x; this.root.position.z = z; this.root.rotation.y = heading; this.tilt.rotation.set(0, 0, 0); this.root.updateWorldMatrix(true, true);
    this.doll = null; const shot = this.play(n, { speed, in: 0.01, out: 0.45 });
    hip.parent!.worldToLocal(V); hip.position.copy(V); hip.quaternion.copy(hip.parent!.getWorldQuaternion(P).invert().multiply(R));
    this.read(this.out); this.speed.fill(0); this.pending = 0.2; this.from = ''; this.sink = this.sinkV = 0;
    return { x, z, heading, time: (shot.to - shot.t) / speed };
  }
  /** Vuelve de golpe a estar de pie (al reaparecer). */
  reset() { this.doll = null; this.shot = null; this.live = false; this.pending = 0; this.off.fill(0); this.vel.fill(0); this.sink = this.sinkV = 0; this.jx = this.jy = this.jz = this.vx = this.vy = this.vz = this.hx = this.hz = this.hvx = this.hvz = 0; for (const f of this.feet) { f.on = false; f.fresh = true; f.dx = f.dz = f.ox = f.oz = f.gy = f.hop = 0; } this.pain = this.strain = 0; this.tilt.rotation.set(0, 0, 0); }
}
export const clampYaw = (a: number) => clamp(a, -1.15, 1.15);
/** Párpado en reposo: 0 es la mirada fija y abierta del modelo original. */
const LID = 0.22;
interface Soft { lids: Slide[]; brows: Slide[]; jaw: Slide[]; eyes: { o: THREE.Object3D; q: THREE.Quaternion; up: THREE.Vector3; side: THREE.Vector3 }[]; x: number; y: number; brow: number }
interface Slide { o: THREE.Object3D; p: THREE.Vector3; down: THREE.Vector3 }
/** Huesos de la cara de los peatones, con sus ejes expresados en el espacio de la cabeza. */
function softFace(scene: THREE.Object3D): Soft | null {
  scene.updateMatrixWorld(true); const s: Soft = { lids: [], brows: [], jaw: [], eyes: [], x: 0, y: 0, brow: 0 };
  scene.traverse((o) => {
    const n = o.name; if (!/^Bip01_(\w?EyeBlinkTop|[LR]Eye|MJaw|[LR]InnerEyebrow|MMiddleEyebrow)$/.test(n)) return;
    const q = o.parent!.getWorldQuaternion(new THREE.Quaternion()).invert(), to = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(q);
    if (/Eye$/.test(n)) s.eyes.push({ o, q: o.quaternion.clone(), up: to(0, 1, 0), side: to(-1, 0, 0) });
    else (/Blink/.test(n) ? s.lids : /Jaw/.test(n) ? s.jaw : s.brows).push({ o, p: o.position.clone(), down: /Blink/.test(n) ? to(0, -1.15, 0.16) : to(0, -1, 0) });
  });
  return s.lids.length ? s : null;
}
/** Acciones en las que los pies no pisan el suelo o lo hacen de rodillas. */
const FREE = ['levantar_a', 'levantar_b', 'salir', 'aire'];
/** Giro como vector eje × ángulo, por el camino corto. */
function rotvec(q: THREE.Quaternion, out: THREE.Vector3) { const s = q.w < 0 ? -1 : 1, l = Math.hypot(q.x, q.y, q.z), k = l < 1e-6 ? 2 * s : (2 * Math.atan2(l, q.w * s) * s) / l; return out.set(q.x * k, q.y * k, q.z * k); }
/** Dobla muslo y rodilla para que el tobillo llegue a un punto, sin cambiar hacia dónde apunta la rodilla ni el pie. */
function reach(f: Foot, to: THREE.Vector3) {
  f.thigh.matrixWorld.decompose(a, qt, W); f.calf.matrixWorld.decompose(b, qk, W); c.setFromMatrixPosition(f.foot.matrixWorld); f.thigh.parent!.matrixWorld.decompose(va, qp, W);
  if (c.distanceToSquared(to) < 1e-7 && !f.pitch) return;
  // estirar la pierna más que en la captura cuesta cada vez más: nunca llega de golpe al tope
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c), was = a.distanceTo(c), room = Math.max(1e-4, (l1 + l2) * 0.994 - was); let d = Math.max(0.25, a.distanceTo(to)); if (d > was) d = was + room * (1 - Math.exp(-(d - was) / room));
  ab.subVectors(b, a).normalize(); ac.subVectors(c, a).normalize(); n.crossVectors(ac, ab);
  // la rodilla solo gira sobre su eje: con la pierna casi estirada el plano que forman los huesos no es fiable y se invertía
  hinge.copy(f.hinge).applyQuaternion(qt); const open = n.length(), back = n.dot(hinge) < 0 ? -1 : 1, t = clamp((open - 0.02) / 0.1, 0, 1); if (open > 1e-6) n.multiplyScalar((back * t) / open); n.addScaledVector(hinge, 1 - t).normalize();
  const angA = Math.acos(clamp(ab.dot(ac), -1, 1)) * back, inner = Math.acos(clamp(-ab.dot(cb.subVectors(c, b).normalize()), -1, 1)), angB = back < 0 ? 2 * Math.PI - inner : inner;
  const wantA = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), wantB = Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
  const r1 = q1.setFromAxisAngle(n, wantA - angA), r2 = q2.setFromAxisAngle(n, wantB - angB), aim = q3.setFromUnitVectors(ac, cb.subVectors(to, a).normalize());
  // la rodilla gira lo que le falta además de lo que arrastra el muslo
  qk.premultiply(r2).premultiply(r1).premultiply(aim); qt.premultiply(r1).premultiply(aim);
  f.thigh.quaternion.copy(q1.copy(qp).invert().multiply(qt)); f.calf.quaternion.copy(q1.copy(qt).invert().multiply(qk)); f.foot.quaternion.copy(q1.copy(qk).invert().multiply(f.qA));
}
const hinge = new THREE.Vector3(), n3 = new THREE.Vector3(), V = new THREE.Vector3(), W = new THREE.Vector3(), R = new THREE.Quaternion(), Ri = new THREE.Quaternion(), P = new THREE.Quaternion(), T = new THREE.Quaternion(), D = new THREE.Quaternion(), E = new THREE.Euler();
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), va = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3(), cb = new THREE.Vector3();
const qt = new THREE.Quaternion(), qk = new THREE.Quaternion(), qp = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
