/** El terreno en una malla de alturas (monte, playas, cauces y desmontes de las carreteras) y la altura exacta del suelo en cualquier punto. */
import { lerp as mix, smoothstep } from '../core/util';
import { inside, segDist, signed, smooth, type P } from './geo';
import { COAST, ISLES, LINES, PADS } from './map';
import { isHilly, isOut, type Edge, type Network } from './network';
import type { Outskirts } from './outskirts';
import { channel, FIELD, natural, profile, SEA, waterAt, type Water } from './relief';
import type { Block } from './town';

export { FIELD, SEA };
const CURB = 0.15;
export const STEP = 8, OX = -80, OZ = -120, NX = 664, NZ = 612;
const CELL = 24;
/** Metros de arcén a cada lado que quedan a la altura de la carretera. */
const HARD = 11.5;
type Walk = { a: P; b: P; c: P; d: P };
/** Rampa de salto: marco en su arranque, media anchura, largo y altura. */
export interface Kick { x: number; z: number; c: number; s: number; w: number; l: number; h: number; y: number }

const SHORES: P[][] = [smooth(COAST, true, 6), ...ISLES.map(([x, z, rx, rz, a]) => Array.from({ length: 48 }, (_, k): P => { const t = (k / 48) * 6.28319, q = 1 + 0.07 * Math.sin(t * 3 + x) + 0.05 * Math.sin(t * 5 + z), u = Math.cos(t) * rx * q, v = Math.sin(t) * rz * q; return [x + u * Math.cos(a) - v * Math.sin(a), z + u * Math.sin(a) + v * Math.cos(a)]; }))];
/** Metros tierra adentro, exactos. Para consultas sueltas antes de que haya malla. */
export const ashore = (x: number, z: number) => { let d = -1e9; for (const s of SHORES) d = Math.max(d, -signed(s, x, z)); return d; };

export class Land {
  /** Altura de cada nudo de la malla, metros tierra adentro y si cae dentro de un casco urbano (2), en su borde (1) o fuera (0). */
  readonly h = new Float32Array(NX * NZ); readonly inland = new Float32Array(NX * NZ); readonly town = new Uint8Array(NX * NZ);
  /** Metros hasta la carretera más próxima (con tope). */
  readonly road = new Float32Array(NX * NZ).fill(230);
  /** Metros hasta el agua dulce (con tope); negativo dentro. */
  readonly fresh = new Float32Array(NX * NZ).fill(200);
  /** Costa del continente y de las islas. */
  readonly shores: P[][] = SHORES;
  readonly kicks: Kick[] = [];
  /** Tablas sobre el agua: por ahí sí se puede pasar. */
  readonly piers: { x: number; z: number; c: number; s: number; w: number; l: number }[] = [];
  private cells = new Map<number, { k: Block[]; w: Walk[] }>();
  private walks: Walk[] = [];

  constructor(private net: Network, private blocks: Block[], private towns: P[][], private out: Outskirts) {
    const { h, road, fresh } = this, flat = new Float32Array(NX * NZ).fill(230);
    /** Recorre los nudos a menos de `R` metros de un tramo de carretera, con su distancia y la posición a lo largo de él. */
    const around = (a: P, b: P, R: number, f: (k: number, d: number, t: number) => void) => {
      const i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0]) - R - OX) / STEP)), i1 = Math.min(NX - 1, Math.floor((Math.max(a[0], b[0]) + R - OX) / STEP)), j0 = Math.max(0, Math.ceil((Math.min(a[1], b[1]) - R - OZ) / STEP)), j1 = Math.min(NZ - 1, Math.floor((Math.max(a[1], b[1]) + R - OZ) / STEP)), dx = b[0] - a[0], dz = b[1] - a[1], q = dx * dx + dz * dz || 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const ex = OX + i * STEP - a[0], ez = OZ + j * STEP - a[1], t = Math.max(0, Math.min(1, (ex * dx + ez * dz) / q)); f(j * NX + i, Math.hypot(ex - dx * t, ez - dz * t), t); }
    };
    const near = (to: Float32Array, e: Edge) => { for (let i = 1; i < e.pts.length; i++) around(e.pts[i - 1], e.pts[i], 215, (k, d) => { d -= e.w / 2; if (d < to[k]) to[k] = d; }); };
    for (const e of net.edges) if (!e.out && isOut(e) && !isHilly(e)) near(flat, e);
    road.set(flat);
    // las sierras se apartan de las carreteras, salvo de las que están para subirlas
    const pass = new Float32Array(NX * NZ).fill(230); for (const e of net.edges) if (isHilly(e) && !e.high && !LINES[e.line]?.steep) near(pass, e);
    /** Distancia con signo a unos contornos (positiva dentro), con tope. */
    const field = (to: Float32Array, rings: P[][], R: number) => {
      to.fill(R); for (const q of rings) for (let i = 0; i < q.length; i++) around(q[i], q[(i + 1) % q.length], R, (k, d) => { if (d < to[k]) to[k] = d; });
      for (let j = 0; j < NZ; j++) { const z = OZ + j * STEP, odd = new Uint8Array(NX); for (const q of rings) { const xs: number[] = []; for (let i = 0, n = q.length - 1; i < q.length; n = i++) { const a = q[i], b = q[n]; if ((a[1] > z) !== (b[1] > z)) xs.push(((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]); } xs.sort((a, b) => a - b); for (let c = 0; c + 1 < xs.length; c += 2) for (let i = Math.max(0, Math.ceil((xs[c] - OX) / STEP)); i < NX && OX + i * STEP < xs[c + 1]; i++) odd[i] = 1; } for (let i = 0; i < NX; i++) if (!odd[i]) to[j * NX + i] *= -1; }
    };
    const dry = new Float32Array(NX * NZ), wet: Water[] = []; field(this.inland, this.shores, 280); field(dry, towns, 260);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = OX + i * STEP, z = OZ + j * STEP, k = j * NX + i, sea = this.inland[k], dt = (dry[k] = -dry[k]), water = waterAt(x, z);
      this.town[k] = dt < -14 ? 2 : dt < 14 ? 1 : 0; fresh[k] = water.d; if (water.d < 26) wet[k] = water; h[k] = natural(x, z, { sea, flat: flat[k], town: dt, road: pass[k], water });
    }
    profile(net, this.height, (x, z) => { let d = 1e9; for (const t of towns) d = Math.min(d, signed(t, x, z)); return d; }, this.coast);

    // desmontes y terraplenes: junto a la carretera el terreno copia su altura y luego vuelve al monte
    const sum = new Float32Array(NX * NZ), wy = new Float32Array(NX * NZ), low = new Float32Array(NX * NZ).fill(1e9), under = new Float32Array(NX * NZ).fill(1e9), nd = new Float32Array(NX * NZ).fill(1e9), R = 170;
    for (const e of net.edges) if (isHilly(e)) { const mine = new Map<number, { d: number; y: number; end: boolean }>(); for (let i = 1; i < e.pts.length; i++) {
      const y0 = e.y![i - 1], y1 = e.y![i], deck = !!e.deck && (e.deck[i - 1] || e.deck[i]);
      around(e.pts[i - 1], e.pts[i], deck ? 60 : R, (k, d, t) => {
        d -= e.w / 2; if (d < road[k]) road[k] = d; if (deck) return; const y = y0 + (y1 - y0) * t; if (d < HARD) { const m = mine.get(k), end = (i === 1 && t === 0) || (i === e.pts.length - 1 && t === 1); if (!m) mine.set(k, { d, y, end }); else if (d < m.d) { m.d = d; m.y = y; m.end = end; } }
        const w = 1 / (Math.max(0, d) + 2) ** 4; sum[k] += w; wy[k] += w * y;
      }); }
      // al lado de la carretera manda la más próxima; si otra pasa por debajo, la más baja
      for (const [k, m] of mine) { const d = m.d + (m.end ? 5 : 0); if (d < nd[k]) { nd[k] = d; low[k] = m.y; } if (m.d < 9 && !m.end) under[k] = Math.min(under[k], m.y); }
    }
    for (let k = 0; k < h.length; k++) {
      if (!sum[k]) continue;
      // las calles llanas también tiran del terreno hacia su cota
      const f = Math.min(flat[k], Math.max(0, dry[k])); if (f < R) { const w = 1 / (Math.max(0, f) + 2) ** 4; sum[k] += w; if (f < HARD) { if (f < nd[k]) low[k] = 0; if (f < 9) under[k] = Math.min(under[k], 0); } }
      if (low[k] < 1e8) { h[k] = Math.min(low[k], under[k]) + FIELD * 2.4; continue; }
      const y = wy[k] / sum[k], d = road[k], b = Math.min(Math.max(16, Math.abs(h[k] - y) * 2), R - HARD - 6), t = smoothstep(HARD, HARD + b, d); if (this.inland[k] > 6) h[k] = mix(y - 0.1, h[k], t);
    }
    // en los pueblos de ladera cada casa tiene su explanada, a la altura de la calle
    const pad = new Float32Array(NX * NZ).fill(1e9), py = new Float32Array(NX * NZ);
    for (const q of out.houses) if (q.high) {
      const e = q.high, fx = q.x + Math.sin(q.a) * 13, fz = q.z + Math.cos(q.a) * 13; let b = 1e9; for (let i = 1; i < e.pts.length; i++) { const u = e.pts[i - 1], v = e.pts[i], dx = v[0] - u[0], dz = v[1] - u[1], t = Math.max(0, Math.min(1, ((fx - u[0]) * dx + (fz - u[1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(fx - u[0] - dx * t, fz - u[1] - dz * t); if (d < b) { b = d; q.y = e.y![i - 1] + (e.y![i] - e.y![i - 1]) * t; } }
      around([q.x, q.z], [q.x, q.z], 34, (k, d) => { if (d < pad[k]) { pad[k] = d; py[k] = q.y!; } });
    }
    for (let k = 0; k < h.length; k++) if (pad[k] < 34 && low[k] > 1e8) h[k] = mix(py[k] - 0.1, h[k], smoothstep(13, 34, pad[k]));
    // explanadas de los campos de fútbol y demás: a la altura que tenga el centro
    for (const [x, z, r] of PADS) { if (this.zone(x, z)) continue; const y = Math.max(FIELD, this.height(x, z)); around([x, z], [x, z], r + 46, (k, d) => { if (low[k] > 1e8 && pad[k] > 20) h[k] = mix(y, h[k], Math.max(smoothstep(r + 4, r + 46, d), smoothstep(40, HARD, road[k]) * 0.999)); }); }
    // el cauce manda sobre los terraplenes de los puentes
    wet.forEach((w, k) => { if (h[k] > SEA) h[k] = Math.min(h[k], channel(w, Math.max(h[k], 0))); });
  }

  /** Interpola con los mismos triángulos que dibuja la malla. */
  private lerp(a: ArrayLike<number>, x: number, z: number): number {
    const u = Math.max(0, Math.min(NX - 1.001, (x - OX) / STEP)), v = Math.max(0, Math.min(NZ - 1.001, (z - OZ) / STEP)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * NX + i;
    if (a === this.h && this.flip(k)) return g > f ? a[k] + (a[k + NX] - a[k]) * g + (a[k + NX + 1] - a[k + NX]) * f : a[k] + (a[k + 1] - a[k]) * f + (a[k + NX + 1] - a[k + 1]) * g;
    return f + g < 1 ? a[k] + (a[k + 1] - a[k]) * f + (a[k + NX] - a[k]) * g : a[k + NX + 1] + (a[k + NX] - a[k + NX + 1]) * (1 - f) + (a[k + 1] - a[k + NX + 1]) * (1 - g);
  }
  /** Cada cuadro de la malla se parte por la diagonal con menos desnivel: las crestas salen limpias y no en dientes de sierra. */
  flip = (k: number) => Math.abs(this.h[k] - this.h[k + NX + 1]) < Math.abs(this.h[k + 1] - this.h[k + NX]);
  height = (x: number, z: number) => this.lerp(this.h, x, z);
  /** Metros hasta la orilla; negativo en el agua. */
  coast = (x: number, z: number) => this.lerp(this.inland, x, z);
  /** Lo mismo, pero solo para cortar el paso: donde la arena que se ve llega más allá que el dato general. */
  limite: Float32Array = this.inland;
  private passo = (x: number, z: number) => this.lerp(this.limite, x, z);
  /** Metros hasta el agua dulce; negativo dentro. */
  water = (x: number, z: number) => this.lerp(this.fresh, x, z);
  /** Devuelve a tierra lo que se mete en el agua, salvo que vaya por un muelle. */
  confine(o: { x: number; z: number; vx: number; vz: number }) {
    const push = (f: (x: number, z: number) => number, d: number) => { const gx = f(o.x + 4, o.z) - f(o.x - 4, o.z), gz = f(o.x, o.z + 4) - f(o.x, o.z - 4), l = Math.hypot(gx, gz) || 1, nx = gx / l, nz = gz / l; o.x += nx * d; o.z += nz * d; const v = o.vx * nx + o.vz * nz; if (v < 0) { o.vx -= nx * v; o.vz -= nz * v; } };
    const dry = () => this.piers.some((q) => { const dx = o.x - q.x, dz = o.z - q.z, f = dx * q.s + dz * q.c; return f > -1 && f < q.l + 0.1 && Math.abs(dx * q.c - dz * q.s) < q.w + 0.1; });
    const c = this.passo(o.x, o.z) + 5; if (c < 0 && !dry()) push(this.passo, -c);
    { const w = this.water(o.x, o.z); if (w < 0.5 && !this.paved(o.x, o.z) && !dry()) push(this.water, 0.5 - w); }
  }
  fromRoad = (x: number, z: number) => this.lerp(this.road, x, z);
  private zone(x: number, z: number) { const i = Math.round((x - OX) / STEP), j = Math.round((z - OZ) / STEP); return i < 0 || j < 0 || i >= NX || j >= NZ ? 0 : this.town[j * NX + i]; }
  inTown = (x: number, z: number) => { const t = this.zone(x, z); return t === 2 || (t === 1 && this.towns.some((q) => inside(q, x, z))); };

  /** Índice de manzanas y aceras. Se llama cuando el plano está completo. */
  index(walks: Walk[] = this.walks) {
    this.walks = walks; this.cells.clear();
    const put = (x0: number, z0: number, x1: number, z1: number, f: (c: { k: Block[]; w: Walk[] }) => void) => { for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) { const k = i * 4096 + j; let c = this.cells.get(k); if (!c) this.cells.set(k, (c = { k: [], w: [] })); f(c); } };
    for (const b of this.blocks) put(b.x0, b.z0, b.x1, b.z1, (c) => c.k.push(b));
    for (const w of walks) { const q = [w.a, w.b, w.c, w.d], xs = q.map((p) => p[0]), zs = q.map((p) => p[1]); put(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), (c) => c.w.push(w)); }
  }
  /** Manzana en la que cae un punto. */
  block(x: number, z: number): Block | null { const c = this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)); if (c) for (const b of c.k) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && inside(b.kerb, x, z)) return b; return null; }

  /** Altura de la calzada (o tablero) bajo un punto: la más alta que no supere `y`. */
  paved(x: number, z: number, y = 1e9): { y: number } | null {
    let top = -1e9, cap = -1e9;
    for (const id of this.net.close(x, z)) {
      const e = this.net.edges[id]; let near = (e.w * e.w) / 4, h = NaN, end = false; // de cada calzada cuenta el tramo más próximo
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), ex = x - a[0] - dx * t, ez = z - a[1] - dz * t;
        const d = ex * ex + ez * ez; if (d < near) { near = d; end = (i === 1 && t === 0) || (i === e.pts.length - 1 && t === 1); h = e.y ? e.y[i - 1] + (e.y[i] - e.y[i - 1]) * t : 0; }
      }
      if (h < y + 1.4) { if (end) cap = Math.max(cap, h); else if (h > top) top = h; }
    }
    if (top < -1e8) top = cap; // la punta redondeada de un tramo solo cuenta si no hay calzada que siga
    for (const { p: [bx, bz], e } of this.out.bulbs) if ((x - bx) ** 2 + (z - bz) ** 2 < 81) { const h = e.y ? e.y[e.y.length - 1] : 0; if (h > top && h < y + 1.4) top = h; }
    return top > -1e8 ? ((HIT.y = top), HIT) : null;
  }

  /** Altura del suelo: calzada, manzanas y aceras a CURB con el bordillo suavizado, y el terreno en lo demás. Con `y`, no cuenta lo que quede por encima (un puente visto desde abajo). */
  ground = (x: number, z: number, y?: number): number => {
    const c = this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL));
    if (c) {
      for (const b of c.k) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) { const d = signed(b.kerb, x, z); if (d < 0) return CURB * smoothstep(0, -0.3, d); }
      for (const w of c.w) if (inside([w.a, w.b, w.c, w.d], x, z)) return CURB * smoothstep(0, 0.3, segDist(x, z, w.a, w.b));
    }
    if (this.inTown(x, z)) return 0;
    const r = this.paved(x, z, y); if (r) return r.y;
    const g = this.height(x, z);
    for (const k of this.kicks) { const dx = x - k.x, dz = z - k.z, f = dx * k.s + dz * k.c, l = dx * k.c - dz * k.s; if (f > 0 && f < k.l && Math.abs(l) < k.w) return Math.max(g, k.y + k.h * (f / k.l) ** 1.35); }
    return g;
  };
}
const HIT = { y: 0 };
