/**
 * Física arcade-realista del coche: modelo de bicicleta con neumáticos que saturan
 * (curva tipo Pacejka), transferencia de pesos, caja de cambios automática y suspensión visual.
 * Convenio: adelante = (sin h, cos h) en (x, z); izquierda = (cos h, -sin h); yaw > 0 gira a la izquierda.
 */
import { ColliderGrid, boxToObb, obbContact, type Box, type Contact, type Ground, type Obb } from '../core/collision';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/util';

export interface CarInput { throttle: number; brake: number; steer: number; handbrake: boolean; nitro: boolean }
export interface CarTuning { topSpeed: number; accel: number; grip: number }

/** Cuerpo rígido 2D compartido por el jugador, el tráfico y los coches aparcados. */
export interface Body extends Obb {
  /** Altura del suelo bajo el coche. */
  y?: number; vx: number; vz: number; w: number; mass: number; inertia: number }

export const GEARS = [0.17, 0.31, 0.46, 0.63, 0.81, 1.04];
const G = 9.81, CG_H = 0.5;
const IDLE = 900, REDLINE = 8200;
/** Recorrido de la suspensión, en metros: lo que puede subir la rueda dentro de su hueco y lo que cuelga. */
export const BUMP = 0.06, DROOP = 0.1;

/** `y`: altura a la que va la rueda, que copia los baches; la carrocería cuelga de ella con un muelle. */
export interface WheelState { x: number; z: number; ground: number; y: number }

export class CarPhysics implements Body {
  x = 0; z = 0; heading = 0; vx = 0; vz = 0; w = 0;
  halfL = 2.25; halfW = 0.97; mass = 1350; inertia = 2300;
  /** Cámara de capó (delante, alto) y cuánto se separa la de persecución. */
  eye = { z: 0.72, y: 1.08, back: 0, up: 0 };
  /** Del centro de masas a cada eje, media vía y radio de rueda. */
  front = 1.28; rear = 1.32; track = 0.84; wheelRad = 0.34;
  tuning: CarTuning = { topSpeed: 52, accel: 7.2, grip: 1 };

  steer = 0; rpm = IDLE; gear = 1; reversing = false;
  private shiftT = 0;
  throttle = 0; braking = 0; handbrake = false; nitroOn = false;
  nitro = 1;

  /** Magnitudes derivadas para efectos, sonido y puntuación. */
  forward = 0; lateral = 0; slip = 0; slipAngle = 0; wheelspin = 0;
  drifting = false;
  gLat = 0; gLong = 0;

  y = 0; vy = 0; pitch = 0; roll = 0;
  /** Parte del peso que apoya en el suelo (0 en el aire), inclinación del terreno bajo el coche y golpe del último aterrizaje (m/s). */
  hold = 1; tilt = 0; bank = 0; landed = 0; private airT = 0;
  private vPitch = 0; private vRoll = 0; private wasX = 0; private wasZ = 0; private pushL = 0; private pushT = 0;
  wheels: WheelState[] = [0, 1, 2, 3].map(() => ({ x: 0, z: 0, ground: 0, y: 0 }));
  /** Cuánto se aparta cada rueda de su sitio en la carrocería, siempre entre -DROOP y BUMP. Con esto se dibujan. */
  travel = [0, 0, 0, 0];
  wheelRot = 0;

  get speed() { return Math.hypot(this.vx, this.vz); }
  get kmh() { return this.speed * 3.6; }

  place(x: number, z: number, heading: number, y = 0) {
    this.x = x; this.z = z; this.heading = heading; this.y = y; this.hold = 1; this.tilt = this.bank = this.landed = this.airT = 0; for (const w of this.wheels) w.y = w.ground = y; this.travel.fill(0);
    this.vx = this.vz = this.w = this.steer = this.pitch = this.roll = this.vPitch = this.vRoll = this.vy = this.wasX = this.wasZ = this.pushL = this.pushT = 0;
    this.gear = 1; this.rpm = IDLE; this.reversing = false;
  }

  step(dt: number, inp: CarInput, ground: Ground) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    let vf = this.vx * s + this.vz * c;
    let vl = this.vx * c - this.vz * s;
    const speed = Math.hypot(vf, vl);
    const { topSpeed, accel, grip } = this.tuning, A = this.front, Bz = this.rear, WB = A + Bz;

    // --- pedales: S frena si vamos hacia delante y engrana marcha atrás al pararse
    if (this.reversing ? vf > -0.6 && inp.throttle > 0 : vf < 0.6 && inp.brake > 0 && inp.throttle === 0) this.reversing = !this.reversing;
    const gas = this.reversing ? inp.brake : inp.throttle;
    const brk = this.reversing ? inp.throttle : inp.brake;
    this.throttle = damp(this.throttle, gas, 12, dt);
    this.braking = brk;
    this.handbrake = inp.handbrake;

    this.nitroOn = inp.nitro && this.nitro > 0 && !this.reversing && gas > 0;
    if (this.nitroOn) this.nitro = Math.max(0, this.nitro - dt / 4.2);

    // --- caja de cambios
    const vTop = topSpeed * (this.nitroOn ? 1.2 : 1);
    const av = Math.abs(vf);
    this.shiftT = Math.max(0, this.shiftT - dt);
    if (this.reversing) this.gear = 0;
    else {
      if (this.gear === 0) this.gear = 1;
      const hi = GEARS[this.gear - 1] * topSpeed;
      const lo = this.gear > 1 ? GEARS[this.gear - 2] * topSpeed : 0;
      if (this.shiftT === 0 && av > hi * 0.97 && this.gear < 6) { this.gear++; this.shiftT = 0.16; }
      else if (this.shiftT === 0 && this.gear > 1 && av < lo * 0.72) { this.gear--; this.shiftT = 0.12; }
    }
    const gearTop = (this.reversing ? 0.2 : GEARS[this.gear - 1]) * topSpeed;
    const spin = this.wheelspin * 0.35 + (inp.handbrake && gas > 0 ? 0.2 : 0);
    const rpmT = clamp(IDLE + (av / gearTop) * (REDLINE - IDLE) + spin * 3800 + (av < 3 ? gas * 2600 : 0), IDLE, REDLINE + 200);
    this.rpm = damp(this.rpm, this.shiftT > 0 ? rpmT * 0.82 : rpmT, 14, dt);
    const rn = this.rpm / REDLINE;
    const torque = 0.86 + 0.22 * Math.sin(clamp(rn, 0, 1) * Math.PI * 0.85);

    // --- fuerza longitudinal pedida
    let drive = 0;
    if (gas > 0 && this.shiftT === 0) {
      if (this.reversing) drive = -4.5 * this.throttle * clamp(1 - av / 13, 0, 1);
      else {
        drive = accel * torque * this.throttle * Math.max(0, 1 - Math.pow(av / vTop, 2.4));
        if (this.nitroOn) drive += 6.5 * Math.max(0, 1 - Math.pow(av / vTop, 3));
      }
    }
    const dirV = Math.abs(vf) > 0.05 ? Math.sign(vf) : 0;
    const drag = 0.00042 * vf * Math.abs(vf) + dirV * (gas > 0 ? 0.12 : 0.75);

    // --- dirección: menos ángulo cuanta más velocidad, con contravolante asistido
    this.slipAngle = speed > 3 ? Math.atan2(vl, Math.abs(vf)) : 0;
    const mu = 1.28 * grip;
    const latLimit = Math.atan((WB * mu * G * 1.05) / Math.max(vf * vf, 1)) + 0.12;
    const maxSteer = Math.min(0.58, latLimit);
    const slide = smoothstep(0.1, 0.3, Math.abs(this.slipAngle));
    let target = inp.steer * maxSteer;
    if (vf > 4) target += clamp(this.slipAngle * 0.82, -0.6, 0.6) * slide;
    this.steer = damp(this.steer, clamp(target, -0.72, 0.72), inp.steer === 0 && !slide ? 12 : 7.5, dt);

    // --- cargas por eje
    const load = this.mass * G;
    const transfer = clamp((this.gLong * this.mass * CG_H) / WB, -load * 0.22, load * 0.22);
    const Nf = (load * Bz) / WB - transfer;
    const Nr = (load * A) / WB + transfer;

    // --- fuerza lateral de cada eje, en el sistema de la rueda
    const cs = Math.cos(this.steer), ss = Math.sin(this.steer);
    const vlF = vl + this.w * A, vlR = vl - this.w * Bz;
    const fLong = vf * cs + vlF * ss, fLat = -vf * ss + vlF * cs;
    const curve = (a: number) => Math.sin(1.45 * Math.atan(9 * a));
    const aF = Math.atan2(fLat, Math.max(Math.abs(fLong), 2.5));
    const aR = Math.atan2(vlR, Math.max(Math.abs(vf), 2.5));

    let brakeF = brk * mu * Nf * 0.92, brakeR = brk * mu * Nr * 0.8;
    const DR = mu * Nr * 1.05;
    let FxR = drive * this.mass;
    // trompo de ruedas en arrancada
    const over = Math.abs(FxR) / DR;
    this.wheelspin = damp(this.wheelspin, clamp((over - 0.78) * 2.6, 0, 1) * (speed < 16 || this.nitroOn ? 1 : 0.4), 8, dt);
    FxR = clamp(FxR, -DR * 0.98, DR * 0.98);
    // círculo de fricción: dar gas en curva descarga el lateral trasero
    let latR = Math.sqrt(Math.max(0.12, 1 - Math.pow(clamp((FxR / DR) * 0.8, -0.95, 0.95), 2)));
    latR *= 1 - 0.36 * slide * this.throttle; // el gas mantiene vivo el derrape
    if (inp.handbrake) { latR *= 0.46; brakeR = Math.max(brakeR, mu * Nr * 0.42); }
    let FyF = -mu * Nf * curve(aF) * Math.sqrt(1 - Math.pow(brk * 0.55, 2));
    let FyR = -DR * latR * curve(aR);

    // a poca velocidad el modelo de deslizamiento es inestable: se funde con giro cinemático
    const k = smoothstep(1.5, 6, speed);
    const sgn = clamp(vf * 2, -1, 1);
    let Fx = FxR - drag * this.mass - (brakeF * cs + brakeR) * sgn - FyF * ss * k;
    let Fy = (FyF * cs + FyR) * k;
    // derrape arcade: con gas se conserva parte de la velocidad perdida por el lateral
    if (slide > 0 && gas > 0 && !this.reversing) Fx += Math.abs(Fy) * 0.34 * slide * this.throttle;

    // sin apoyo no hay agarre; en cuesta, el peso tira hacia abajo
    const on = this.hold; Fx = (Fx + drag * this.mass) * on - drag * this.mass * (0.3 + 0.7 * on); Fy *= on; FyF *= on; FyR *= on;
    const ax = Fx / this.mass + G * Math.sin(this.tilt) * on, ay = Fy / this.mass - G * Math.sin(this.bank) * on * k;
    this.w += ((A * FyF * cs - Bz * FyR) / this.inertia) * k * dt;
    this.w -= this.w * (0.9 + slide * 1.1) * dt;
    // límite de trompo: a partir de ~50° el coche deja de cerrarse sobre sí mismo
    const excess = Math.abs(this.slipAngle) - 0.85;
    if (excess > 0 && vf > 0 && this.w * this.slipAngle < 0) this.w -= this.w * Math.min(1, excess * 26 * dt);
    const wMax = 2.7;
    this.w = clamp(this.w, -wMax, wMax);
    const kin = (vf * Math.tan(this.steer)) / WB;
    this.w = lerp(damp(this.w, kin, 14 * on, dt), this.w, k);

    const nvf = vf + ax * dt;
    // frenar nunca invierte el sentido
    vf = (brk > 0 || inp.handbrake || gas === 0) && Math.sign(nvf) !== Math.sign(vf) && drive === 0 ? 0 : nvf;
    vl = lerp(damp(vl, 0, 12 * on, dt), vl + ay * dt, k);

    this.vx = vf * s + vl * c;
    this.vz = vf * c - vl * s;
    this.heading = wrapAngle(this.heading + this.w * dt);
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    this.forward = vf; this.lateral = vl;
    this.slip = clamp(Math.max(Math.abs(aR) - 0.12, 0) * 2.4, 0, 1) * smoothstep(3, 8, speed);
    if (inp.handbrake && speed > 4) this.slip = Math.max(this.slip, 0.45);
    if (brk > 0.8 && speed > 9 && !this.reversing) this.slip = Math.max(this.slip, 0.3);
    this.drifting = Math.abs(this.slipAngle) > 0.2 && speed > 8 && vf > 0;
    this.gLat = damp(this.gLat, ay, 9, dt);
    this.gLong = damp(this.gLong, ax, 9, dt);
    this.wheelRot += (vf / this.wheelRad) * dt;

    this.suspension(dt, ground);
  }

  /** Cuatro muelles con amortiguador, uno por rueda, barras estabilizadoras y topes. Los golpes también mueven la carrocería. */
  private suspension(dt: number, ground: Ground) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading), g = this.wheels, v = Math.abs(this.forward);
    const dx = clamp((this.vx - this.wasX) / dt, -160, 160), dz = clamp((this.vz - this.wasZ) / dt, -160, 160); this.wasX = this.vx; this.wasZ = this.vz;
    this.pushL = damp(this.pushL, dx * s + dz * c, 28, dt); this.pushT = damp(this.pushT, dx * c - dz * s, 28, dt);
    let lift = 0, nose = 0, bank = 0, touch = 0; this.landed = 0;
    for (let i = 0; i < 4; i++) {
      const f = i < 2 ? this.front + 0.08 : -this.rear - 0.05, l = i % 2 ? -this.track : this.track, w = g[i];
      w.x = this.x + s * f + c * l; w.z = this.z + c * f - s * l; w.ground = ground(w.x, w.z, this.y);
      // irregularidades del asfalto: milímetros, pero son lo que da vida a la carrocería
      const rough = v > 0.5 ? (Math.sin(w.x * 1.9 + w.z * 0.7) * Math.sin(w.z * 2.3 - w.x * 0.4) + 0.5 * Math.sin(w.x * 5.1 + 2) * Math.sin(w.z * 4.7)) * 0.0065 : 0;
      const corner = this.y - f * this.pitch + l * this.roll, was = w.y; w.y = Math.max(damp(w.y, w.ground + rough, 55, dt), corner - DROOP);
      const speed = this.vy - f * this.vPitch + l * this.vRoll, x = w.y - corner, stop = Math.max(0, Math.abs(x) - 0.04) * Math.sign(x);
      // el muelle empuja, pero lo más que cae el coche es por su peso
      const F = clamp((x * 150 + stop * 900 + (clamp((w.y - was) / dt, -7, 7) - speed) * 9.5) / 4, -G / 4, G * 3); if (w.ground > corner - DROOP) touch++;
      lift += F; nose -= F * f; bank += F * l;
    }
    // reparto de masas (r² de cabeceo y de balanceo) y altura del centro de gravedad, algo exagerada para que se lea
    const on = touch / 4; this.hold = damp(this.hold, on, on < this.hold ? 40 : 18, dt); if (touch) { this.tilt = damp(this.tilt, this.slope(g), 20, dt); this.bank = damp(this.bank, this.camber(g), 20, dt); if (this.airT > 0.18) this.landed = -this.vy; this.airT = 0; } else this.airT += dt;
    this.vy += lift * dt; this.vPitch += (nose / 1.7 + (-this.pushL * 0.62 - (this.pitch - this.tilt) * 20) * on - this.vPitch * 0.6 * (1 - on)) * dt; this.vRoll += (bank / 0.62 + (this.pushT * 1.75 - (this.roll - this.bank) * 75) * on - this.vRoll * 0.6 * (1 - on)) * dt;
    this.y += this.vy * dt;
    // topes: el bastidor no baja del suelo ni se separa demasiado de su inclinación
    const mean = (g[0].ground + g[1].ground + g[2].ground + g[3].ground) / 4 - 0.15; if (this.y < mean) { this.y = mean; if (this.vy < 0) this.vy *= -0.12; }
    const a = 0.22 + (1 - on) * 0.35, b = 0.24 + (1 - on) * 0.3, p0 = this.pitch + this.vPitch * dt, r0 = this.roll + this.vRoll * dt; this.pitch = clamp(p0, this.tilt - a, this.tilt + a); this.roll = clamp(r0, this.bank - b, this.bank + b); if (this.pitch !== p0) this.vPitch *= 0.5; if (this.roll !== r0) this.vRoll *= 0.5;
    this.bumpStops();
  }
  /** Topes de goma: una rueda no entra en la carrocería más que su recorrido. Si aún empuja, levanta y endereza el coche. */
  private bumpStops() {
    const arm = (i: number) => [i < 2 ? this.front + 0.08 : -this.rear - 0.05, i % 2 ? -this.track : this.track], off = (i: number, [f, l]: number[]) => this.wheels[i].y - (this.y - f * this.pitch + l * this.roll);
    for (let it = 0; it < 6; it++) for (let i = 0; i < 4; i++) {
      const a = arm(i), [f, l] = a, pen = off(i, a) - BUMP; if (pen <= 0) continue;
      const m = 1 + (f * f) / 1.7 + (l * l) / 0.62, v = this.vy - f * this.vPitch + l * this.vRoll, k = pen / m, j = Math.max(0, -v) / m;
      this.y += k; this.pitch -= (k * f) / 1.7; this.roll += (k * l) / 0.62; this.vy += j; this.vPitch -= (j * f) / 1.7; this.vRoll += (j * l) / 0.62;
    }
    for (let i = 0; i < 4; i++) this.travel[i] = clamp(off(i, arm(i)), -DROOP, BUMP);
  }
  private slope(g: WheelState[]) { return Math.atan((g[2].y + g[3].y - g[0].y - g[1].y) / 2 / (this.front + this.rear)); }
  private camber(g: WheelState[]) { return Math.atan((g[0].y + g[2].y - g[1].y - g[3].y) / 4 / this.track); }
}

const contact: Contact = { nx: 0, nz: 0, depth: 0, px: 0, pz: 0 };
const boxObb: Obb = { x: 0, z: 0, heading: 0, halfL: 0, halfW: 0 };
const nearby: Box[] = [];

export interface Hit { impact: number; px: number; pz: number; nx: number; nz: number; kind: Box['kind'] | 'car' }

/** Impulso en el punto de contacto. b = null significa obstáculo inamovible. */
function applyImpulse(a: Body, b: Body | null, ct: Contact, restitution: number, friction: number): number {
  const rax = ct.px - a.x, raz = ct.pz - a.z;
  let vx = a.vx + a.w * raz, vz = a.vz - a.w * rax;
  let rbx = 0, rbz = 0;
  if (b) {
    rbx = ct.px - b.x; rbz = ct.pz - b.z;
    vx -= b.vx + b.w * rbz; vz -= b.vz - b.w * rbx;
  }
  const vn = vx * ct.nx + vz * ct.nz;
  if (vn >= 0) return 0;
  const inv = (nx: number, nz: number) => {
    const ta = nx * raz - nz * rax;
    let m = 1 / a.mass + (ta * ta) / a.inertia;
    if (b) { const tb = nx * rbz - nz * rbx; m += 1 / b.mass + (tb * tb) / b.inertia; }
    return m;
  };
  const push = (jx: number, jz: number) => {
    a.vx += jx / a.mass; a.vz += jz / a.mass; a.w += (jx * raz - jz * rax) / a.inertia;
    if (b) { b.vx -= jx / b.mass; b.vz -= jz / b.mass; b.w -= (jx * rbz - jz * rbx) / b.inertia; }
  };
  const j = (-(1 + restitution) * vn) / inv(ct.nx, ct.nz);
  push(ct.nx * j, ct.nz * j);
  const tx = -ct.nz, tz = ct.nx;
  const vt = vx * tx + vz * tz;
  const jt = clamp(-vt / inv(tx, tz), -friction * j, friction * j);
  push(tx * jt, tz * jt);
  return -vn;
}

/** Saca el cuerpo de cualquier obstáculo fijo. Devuelve el golpe más fuerte. */
export function collideStatic(a: Body, grid: ColliderGrid, onHit?: (h: Hit) => void): number {
  let worst = 0;
  const r = Math.hypot(a.halfL, a.halfW);
  for (let iter = 0; iter < 4; iter++) {
    let any = false;
    for (const b of grid.query(a.x - r, a.z - r, a.x + r, a.z + r, nearby)) {
      const y = a.y ?? 0; if (b.y1 < y + 0.38 || b.y0 > y + 1.3) continue;
      const ct = obbContact(a, boxToObb(b, boxObb), contact);
      if (!ct) continue;
      any = true;
      a.x += ct.nx * (ct.depth + 0.002);
      a.z += ct.nz * (ct.depth + 0.002);
      const imp = applyImpulse(a, null, ct, 0.18, 0.25);
      if (imp > 0.8 && onHit) onHit({ impact: imp, px: ct.px, pz: ct.pz, nx: ct.nx, nz: ct.nz, kind: b.kind });
      if (imp > worst) worst = imp;
    }
    if (!any) break;
  }
  a.w = clamp(a.w, -5, 5);
  return worst;
}

export function collideBodies(a: Body, b: Body, onHit?: (h: Hit) => void): number {
  if (Math.abs((a.y ?? 0) - (b.y ?? 0)) > 2) return 0; // uno pasa por encima del otro
  const ct = obbContact(a, b, contact);
  if (!ct) return 0;
  const t = b.mass / (a.mass + b.mass);
  a.x += ct.nx * ct.depth * t; a.z += ct.nz * ct.depth * t;
  b.x -= ct.nx * ct.depth * (1 - t); b.z -= ct.nz * ct.depth * (1 - t);
  const imp = applyImpulse(a, b, ct, 0.25, 0.3);
  a.w = clamp(a.w, -5, 5); b.w = clamp(b.w, -5, 5);
  if (imp > 0.8 && onHit) onHit({ impact: imp, px: ct.px, pz: ct.pz, nx: ct.nx, nz: ct.nz, kind: 'car' });
  return imp;
}
