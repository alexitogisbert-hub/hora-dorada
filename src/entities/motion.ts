/**
 * Motion matching: en vez de mezclar bucles de andar y correr, busca en una base de capturas reales
 * el fotograma cuya postura y trayectoria futura más se parecen a lo que hace y va a hacer el cuerpo.
 */
import { clamp, wrapAngle } from '../core/util';

/** Huesos guardados en la base, en este orden. */
export const BONES = ['Bip01', 'Bip01_Spine', 'Bip01_Spine1', 'Bip01_Spine2', 'Bip01_Neck', 'Bip01_Head', ...['L', 'R'].flatMap((s) => ['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot', 'Toe0'].map((b) => `Bip01_${s}_${b}`))];
const NB = BONES.length, FPS = 30;
/** Instantes futuros que se comparan, en fotogramas. */
const AHEAD = [8, 16, 28];
/** Características: 6 de trayectoria, 6 de orientación, 6 de pies, 6 de velocidad de pies, 3 de cadera. */
const NF = 27, GROUPS: [number, number, number][] = [[0, 6, 1.1], [6, 12, 1.5], [12, 18, 0.8], [18, 24, 1], [24, 27, 1]];
/** `marks`: en los saltos, fotogramas de flexión, despegue y contacto. */
export interface Clip { name: string; at: number; n: number; loop: boolean; tag: string; marks?: number[]; /** Trota o corre en algún momento: no sirve para andar. */ fast?: boolean }

/** Por encima de esta velocidad, en m/s, una persona deja de andar y trota. */
const PACE = 2.25;

export class MotionDB {
  /** Altura de la cadera del cuerpo capturado (hombre o mujer), en metros. */
  readonly hip: number;
  readonly n: number; readonly clips: Clip[] = []; readonly clipOf: Uint16Array;
  readonly q: Float32Array; readonly r: Float32Array; readonly h: Float32Array; readonly contact: Uint8Array;
  readonly feat: Float32Array; readonly scale = new Float32Array(NF); readonly mean = new Float32Array(NF);
  /** Fotogramas a los que se puede saltar: los finales de toma no, porque se acaban enseguida. */
  private entry: Uint8Array;

  constructor(raw: ArrayBuffer) {
    const hl = new DataView(raw).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, hl))) as { n: number; cols: number; clips: [string, number, number, string, number[]?][] };
    const N = (this.n = head.n), lo = new Uint8Array(raw, 4 + hl, N * head.cols), hi = new Uint8Array(raw, 4 + hl + N * head.cols, N * head.cols);
    // cada columna va en segundas diferencias con el signo en el bit bajo
    const col = (c: number, k: number, put: (i: number, v: number) => void) => { let p = 0, d = 0; for (let i = 0; i < N; i++) { const u = lo[c * N + i] | (hi[c * N + i] << 8); d = (d + ((u >>> 1) ^ -(u & 1))) << 16 >> 16; p = (p + d) << 16 >> 16; put(i, p / k); } };
    this.r = new Float32Array(N * 3); this.h = new Float32Array(N * 3); this.q = new Float32Array(N * NB * 4); this.contact = new Uint8Array(N); this.clipOf = new Uint16Array(N); this.entry = new Uint8Array(N); this.feat = new Float32Array(N * NF);
    const feet = new Float32Array(N * 12); let c = 0;
    for (let i = 0; i < 3; i++) col(c++, i < 2 ? 1e5 : 5e4, (f, v) => { this.r[f * 3 + i] = v; });
    for (let i = 0; i < 3; i++) col(c++, 1e4, (f, v) => { this.h[f * 3 + i] = v; });
    for (let i = 0; i < 12; i++) col(c++, 1e4, (f, v) => { feet[f * 12 + i] = v; });
    col(c++, 1, (f, v) => { this.contact[f] = v; });
    for (let b = 0; b < NB; b++) for (let i = 0; i < 3; i++) col(c++, 32767, (f, v) => { this.q[(f * NB + b) * 4 + i] = v; });
    for (let i = 0; i < N * NB; i++) { const o = i * 4, q = this.q; q[o + 3] = Math.sqrt(Math.max(0, 1 - q[o] ** 2 - q[o + 1] ** 2 - q[o + 2] ** 2)); }
    let at = 0; for (const [name, n, loop, tag, marks] of head.clips) { this.clipOf.fill(this.clips.length, at, at + n); this.clips.push({ name, at, n, loop: !!loop, tag, marks }); at += n; }
    for (const c of this.clips) { c.fast = c.name.includes('run'); const v = (f: number) => Math.hypot(this.r[f * 3], this.r[f * 3 + 1]) * FPS; for (let f = c.at; f + 8 < c.at + c.n && !c.fast; f++) { let s = 0; for (let k = 0; k < 9; k++) s += v(f + k); c.fast = s / 9 > PACE; } }
    this.hip = this.clips[0].name.startsWith('f') ? 0.923 : 0.895; this.features(feet);
  }

  /** Toma de una acción concreta (las de la base que no entran en la búsqueda). */
  take(name: string) { return this.clips.find((c) => c.name === name && c.tag === 'accion') ?? null; }
  /** Fotograma siguiente, o -1 si la toma se acaba. */
  next(f: number) { const c = this.clips[this.clipOf[f]]; return f + 1 < c.at + c.n ? f + 1 : c.loop ? c.at : -1; }

  private features(feet: Float32Array) {
    const { n: N, feat: F, r, h } = this;
    for (let f = 0; f < N; f++) {
      const o = f * NF, c = this.clips[this.clipOf[f]], g = this.next(f) < 0 ? f - 1 : f, m = this.next(g); let x = 0, z = 0, a = 0, k = f, j = 0;
      this.entry[f] = c.tag !== 'accion' && (c.loop || f < c.at + c.n - 9) ? 1 : 0;
      for (let t = 1; t <= AHEAD[2]; t++) {
        const s = Math.sin(a), q = Math.cos(a), dx = r[k * 3], dz = r[k * 3 + 1]; x += dx * q + dz * s; z += dz * q - dx * s;
        const nx = this.next(k); a += nx < 0 ? r[k * 3 + 2] * 0.9 ** (t - 1) : r[k * 3 + 2]; if (nx >= 0) k = nx;
        if (t === AHEAD[j]) { F[o + j * 2] = x; F[o + j * 2 + 1] = z; F[o + 6 + j * 2] = Math.sin(a); F[o + 7 + j * 2] = Math.cos(a); j++; }
      }
      // pies (tobillos) y cadera respecto a la raíz; velocidades en el mundo vistas desde la raíz
      const vel = (get: (i: number, k: number) => number, out: number) => { const s = Math.sin(r[g * 3 + 2]), q = Math.cos(r[g * 3 + 2]), X = get(m, 0), Z = get(m, 2); F[out] = (X * q + Z * s + r[g * 3] - get(g, 0)) * FPS; F[out + 1] = (get(m, 1) - get(g, 1)) * FPS; F[out + 2] = (Z * q - X * s + r[g * 3 + 1] - get(g, 2)) * FPS; };
      for (let i = 0; i < 6; i++) F[o + 12 + i] = feet[f * 12 + i];
      vel((i, k) => feet[i * 12 + k], o + 18); vel((i, k) => feet[i * 12 + 3 + k], o + 21); vel((i, k) => h[i * 3 + k], o + 24);
    }
    // normalización por grupos
    for (let i = 0; i < NF; i++) { let s = 0; for (let f = 0; f < N; f++) s += F[f * NF + i]; this.mean[i] = s / N; }
    for (const [a, b, w] of GROUPS) { let s = 0; for (let i = a; i < b; i++) for (let f = 0; f < N; f++) s += (F[f * NF + i] - this.mean[i]) ** 2; this.scale.fill(w / Math.sqrt(s / N / (b - a)), a, b); }
    for (let f = 0; f < N; f++) for (let i = 0; i < NF; i++) F[f * NF + i] = (F[f * NF + i] - this.mean[i]) * this.scale[i];
  }

  /** Coste de un fotograma frente a la consulta; deja de sumar al superar `max`. */
  cost(q: Float32Array, f: number, max = 1e9) { const F = this.feat; let o = f * NF, s = 0; for (let i = 0; i < NF; i += 3) { const a = F[o] - q[i], b = F[o + 1] - q[i + 1], c = F[o + 2] - q[i + 2]; s += a * a + b * b + c * c; if (s > max) return s; o += 3; } return s; }
  /** Diferencia de postura entre dos fotogramas, sin contar hacia dónde van. */
  alike(f: number, g: number) { const F = this.feat; let s = 0; for (let i = 12; i < NF; i++) s += (F[f * NF + i] - F[g * NF + i]) ** 2; return s; }
  private prev(f: number) { const c = this.clips[this.clipOf[f]]; return f > c.at ? f - 1 : c.loop ? c.at + c.n - 1 : f; }
  /** Postura entre dos fotogramas: giros locales de los huesos y posición de la cadera. Curva cúbica: con una recta, las capturas a 30 por segundo se ven a tirones en una pantalla de 60 o más. */
  pose(f: number, g: number, t: number, out: Float32Array, hip: Float32Array) {
    const Q = this.q, t2 = t * t, t3 = t2 * t, wa = -0.5 * t + t2 - 0.5 * t3, wb = 1 - 2.5 * t2 + 1.5 * t3, wc = 0.5 * t + 2 * t2 - 1.5 * t3, wd = 0.5 * (t3 - t2), e = this.prev(f), nx = this.next(g), h = nx < 0 ? g : nx, a = e * NB * 4, b = f * NB * 4, c = g * NB * 4, d = h * NB * 4;
    for (let i = 0; i < NB * 4; i += 4) {
      const bx = Q[b + i], by = Q[b + i + 1], bz = Q[b + i + 2], bw = Q[b + i + 3], side = (o: number, w: number) => (Q[o + i] * bx + Q[o + i + 1] * by + Q[o + i + 2] * bz + Q[o + i + 3] * bw < 0 ? -w : w), A = side(a, wa), C = side(c, wc), D = side(d, wd);
      const x = Q[a + i] * A + bx * wb + Q[c + i] * C + Q[d + i] * D, y = Q[a + i + 1] * A + by * wb + Q[c + i + 1] * C + Q[d + i + 1] * D, z = Q[a + i + 2] * A + bz * wb + Q[c + i + 2] * C + Q[d + i + 2] * D, w = Q[a + i + 3] * A + bw * wb + Q[c + i + 3] * C + Q[d + i + 3] * D, l = 1 / Math.hypot(x, y, z, w);
      out[i] = x * l; out[i + 1] = y * l; out[i + 2] = z * l; out[i + 3] = w * l;
    }
    const H = this.h; for (let i = 0; i < 3; i++) hip[i] = H[e * 3 + i] * wa + H[f * 3 + i] * wb + H[g * 3 + i] * wc + H[h * 3 + i] * wd;
  }
  search(q: Float32Array, best: number, from: number, taste: Float32Array | null, idle: boolean, rest: boolean, calm = false) {
    let at = -1; const skip = from < 0 ? -1 : this.clipOf[from];
    for (let ci = 0; ci < this.clips.length; ci++) {
      const c = this.clips[ci], p = (taste ? taste[ci] : 0) + (rest && c.tag !== 'quieto' ? 1.2 : 0); if (c.tag === 'accion' || (calm && c.fast) || (c.tag === 'giro' && !idle)) continue;
      for (let f = c.at; f < c.at + c.n; f++) { if (!this.entry[f] || (ci === skip && Math.abs(f - from) < 9)) continue; const s = this.cost(q, f, best - p) + p; if (s < best) { best = s; at = f; } }
    }
    return { at, best };
  }
}

export async function loadMotion(url: string): Promise<MotionDB> {
  const r = await fetch(url); if (!r.ok) throw new Error(`No se pudo cargar ${url}`);
  return new MotionDB(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Muelle con amortiguación crítica: tiempo en que recorre la mitad del camino → rapidez. */
export const quick = (half: number) => (2 * Math.LN2) / half;

/** Lo que el cuerpo hace ahora y pretende hacer. Velocidades en m/s, en el mundo. */
export interface Intent { x: number; z: number; vx: number; vz: number; ax: number; az: number; gx: number; gz: number; yaw: number; goal: number; half: number }

/** Reproduce la base siguiendo a un cuerpo. */
export class Motion {
  /** Dónde se dibuja el personaje: sigue a la captura y no se aleja del cuerpo de la física. */
  x = 0; z = 0; yaw = 0;
  /** Ha saltado a otra toma en este paso. */
  jumped = false;
  /** Parado o casi. */
  still = true;
  /** Pies apoyados: bit 0 izquierdo, bit 1 derecho. */
  contact = 3; stepped = false;
  readonly q = new Float32Array(NB * 4); readonly h = new Float32Array(3);
  frame = 0; private t = 0; private due = 0; private rate = 1; private query = new Float32Array(NF); private taste!: Float32Array;

  /** Cuánto hay que alargar la zancada para que los pies avancen lo mismo que el cuerpo. */
  stride = 1;
  /** Última intención recibida y, en depuración, trayectoria prevista (x, z en el mundo). */
  private last: Intent | null = null; readonly path = new Float32Array(6);
  /** Desgaste de cada toma: la misma zancada repetida delata al bucle, así que se va cediendo el sitio. */
  private worn: Float32Array; private stale = 0;

  constructor(readonly db: MotionDB, seed = 0, private every = 0.1) {
    this.worn = new Float32Array(db.clips.length);
    // cada persona prefiere unas tomas: así no andan todas igual
    this.tire = seed ? 0.1 : 0.34;
    if (seed) this.taste = Float32Array.from(db.clips, (c, i) => (c.loop ? (((Math.sin((i + 1) * 12.99 + seed * 78.23) * 43758.5) % 1) + 1) % 1 : 0.1) * 1.6);
    this.taste ??= new Float32Array(db.clips.length); this.own = this.taste.slice(); this.due = seed * 0.037 % every; this.rest();
  }
  private wx = 0; private wz = 0; private own: Float32Array; private tire = 0;
  /** De pie y quieto. */
  rest(offset = 0) { const c = this.db.clips.find((k) => k.tag === 'quieto')!; this.frame = c.at + Math.floor(offset % c.n); this.t = 0; this.sample(); }
  place(x: number, z: number, yaw: number) { this.x = x; this.z = z; this.yaw = yaw; this.rest(this.frame); }
  get clip() { return this.db.clips[this.db.clipOf[this.frame]].name; }

  /** `stiff`: cuánto se aprieta el giro cuando una acción manda sobre la orientación. */
  step(dt: number, it: Intent, stiff = 0) {
    const { db } = this, speed = Math.hypot(it.vx, it.vz), aim = Math.hypot(it.gx, it.gz); this.jumped = false; this.still = speed < 0.45 && aim < 0.3;
    // --- búsqueda: de vez en cuando, al acabarse la toma o si cambia la intención
    this.due -= dt; this.last = it; this.stale += dt;
    const end = db.next(this.frame) < 0, turn = Math.hypot(it.gx - this.wx, it.gz - this.wz) > (aim < PACE ? 0.8 : 1.2); if (turn) this.due = 0; // cambio de intención: se busca ya
    if (this.due <= 0 || end) {
      this.due = this.every; this.ask(it); this.fade(speed);
      const rest = speed < 0.12 && aim < 0.3 && Math.abs(wrapAngle(it.goal - this.yaw)) < 0.35, clip = db.clipOf[this.frame], calm = speed < PACE && aim < PACE && !(aim < 0.3 && db.clips[clip].fast); // al frenar de una carrera aún hacen falta sus tomas
      const now = end ? 1e9 : db.cost(this.query, this.frame) + this.taste[clip] + (rest && db.clips[clip].tag !== 'quieto' ? 1.2 : 0) + (calm && db.clips[clip].fast ? 1.5 : 0), { at } = db.search(this.query, end ? 1e9 : now * 0.86 - 0.12, this.frame, this.taste, speed < 0.6 && aim < 0.3, rest, calm);
      this.wx = it.gx; this.wz = it.gz;
      if (at >= 0) { this.frame = at; this.t = 0; this.jumped = true; this.due = this.every * 2; }
    }
    // --- avance: el ritmo se ajusta a la velocidad real
    const r = db.r, f0 = this.frame * 3, native = Math.hypot(r[f0], r[f0 + 1]) * FPS, k = speed > 0.5 && native > 0.5 ? clamp(speed / native, 0.82, 1.25) : 1;
    this.rate += (k - this.rate) * Math.min(1, dt * 8);
    this.stride += ((speed > 1 && native > 1 ? clamp(speed / (native * this.rate), 0.85, 1.16) : 1) - this.stride) * Math.min(1, dt * 9);
    let left = dt * FPS * this.rate; const was = this.contact;
    while (left > 1e-6) {
      const d = Math.min(left, 1 - this.t), f = this.frame * 3, s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = r[f] * d, dz = r[f + 1] * d;
      this.x += dx * c + dz * s; this.z += dz * c - dx * s; this.yaw += r[f + 2] * d; this.t += d; left -= d;
      if (this.t >= 1 - 1e-6) { const n = db.next(this.frame); if (n < 0) { this.t = 0.999; break; } this.frame = n; this.t = 0; }
    }
    this.contact = db.contact[this.frame]; this.stepped = speed > 0.5 && (this.contact & ~was) !== 0;
    // --- el dibujo no se separa del cuerpo: se corrige más cuanto más se mueve
    const pull = 1 - Math.exp(-dt * (0.25 + Math.min(speed, 6) * 2)); this.x += (it.x - this.x) * pull; this.z += (it.z - this.z) * pull; this.yaw += wrapAngle(it.yaw - this.yaw) * (1 - Math.exp(-dt * (4 + Math.min(speed, 6) * 1.5 + (aim > 0.3 ? 3 : 0) + stiff)));
    const ex = this.x - it.x, ez = this.z - it.z, e = Math.hypot(ex, ez), lim = 0.16; if (e > lim) { this.x = it.x + (ex / e) * lim; this.z = it.z + (ez / e) * lim; }
    this.sample();
  }

  /** Las tomas que llevan un rato sonando pierden preferencia y la recuperan al descansar. */
  private fade(speed: number) {
    const now = this.db.clipOf[this.frame], dt = this.stale, w = this.worn, up = this.db.clips[now].tag !== 'quieto' && speed > 1 ? dt * this.tire : 0; this.stale = 0;
    for (let i = 0; i < w.length; i++) { if (w[i] || i === now) { w[i] = i === now ? Math.min(1.5, w[i] + up) : Math.max(0, w[i] - dt * this.tire * 0.45); this.taste[i] = this.own[i] + w[i]; } }
  }

  /** Engancha con la captura que mejor continúa una postura dada: pies, sus velocidades y la de la cadera, vistos desde la raíz. */
  adopt(pose: Float32Array) {
    const it = this.last; if (!it) return;
    const { db, query: Q } = this, speed = Math.hypot(it.vx, it.vz), aim = Math.hypot(it.gx, it.gz); this.ask(it);
    for (let i = 0; i < 15; i++) Q[12 + i] = (pose[i] - db.mean[12 + i]) * db.scale[12 + i];
    const { at } = db.search(Q, 1e9, -99, this.taste, speed < 0.6 && aim < 0.3, speed < 0.12 && aim < 0.3, speed < PACE && aim < PACE);
    if (at >= 0) { this.frame = at; this.t = 0; this.due = this.every; this.contact = db.contact[at]; this.sample(); }
  }

  /** Con los pies plantados, es el cuerpo el que se coloca sobre ellos y no al revés. */
  lean(dx: number, dz: number, dt: number) { const k = 1 - Math.exp(-dt * 7); this.x += dx * k; this.z += dz * k; }

  /** Consulta: postura actual y trayectoria prevista, vistas desde la raíz. */
  private ask(it: Intent) {
    const { db, query: Q } = this, s = Math.sin(this.yaw), c = Math.cos(this.yaw), y = quick(it.half), o = this.frame * NF;
    for (let i = 12; i < NF; i++) Q[i] = db.feat[o + i];
    const jx = it.vx - it.gx, jz = it.vz - it.gz, kx = it.ax + jx * y, kz = it.az + jz * y, da = wrapAngle(it.goal - it.yaw), a0 = wrapAngle(it.yaw - this.yaw), ya = quick(Math.hypot(it.gx, it.gz) < PACE ? 0.24 : 0.13), y2 = y * y;
    for (let i = 0; i < 3; i++) {
      const t = AHEAD[i] / FPS, e = Math.exp(-y * t), px = e * (-kx / y2 + (-jx - kx * t) / y) + kx / y2 + jx / y + it.gx * t, pz = e * (-kz / y2 + (-jz - kz * t) / y) + kz / y2 + jz / y + it.gz * t;
      const a = a0 + da * (1 - Math.exp(-ya * t) * (1 + ya * t)), set = (k: number, v: number) => { Q[k] = (v - db.mean[k]) * db.scale[k]; };
      this.path[i * 2] = it.x + px; this.path[i * 2 + 1] = it.z + pz;
      set(i * 2, px * c - pz * s); set(i * 2 + 1, px * s + pz * c); set(6 + i * 2, Math.sin(a)); set(7 + i * 2, Math.cos(a));
    }
  }

  /** Postura entre dos fotogramas. */
  private sample() { const n = this.db.next(this.frame); this.db.pose(this.frame, n < 0 ? this.frame : n, this.t, this.q, this.h); }
}
