/** El terreno: colinas, playas y fondo marino en una malla de alturas, y la altura exacta del suelo en cualquier punto. */
import { smoothstep } from '../core/util';
import { fbm, inside, resample, segDist, signed, smooth, type P } from './geo';
import { COAST, EAST, PEAKS } from './map';
import type { Network } from './network';
import type { Outskirts } from './outskirts';
import type { Block } from './town';

const CURB = 0.15;
export const SEA = -1.6;
/** Nivel del campo junto a las carreteras. */
export const FIELD = -0.05;
export const STEP = 8, OX = -760, OZ = -1560, NX = 308, NZ = 371;
const CELL = 24;
type Walk = { a: P; b: P; c: P; d: P };

export class Land {
  /** Altura de cada nudo de la malla, metros tierra adentro y si cae dentro de un casco urbano (2), en su borde (1) o fuera (0). */
  readonly h = new Float32Array(NX * NZ); readonly inland = new Float32Array(NX * NZ); readonly town = new Uint8Array(NX * NZ);
  /** Metros hasta la carretera más próxima (con tope). */
  readonly road = new Float32Array(NX * NZ).fill(230);
  readonly shore: P[] = smooth(COAST, true, 6);
  private cells = new Map<number, { k: Block[]; w: Walk[] }>();
  private walks: Walk[] = [];

  constructor(private net: Network, private blocks: Block[], private towns: P[][], private out: Outskirts) {
    const { road } = this;
    for (const e of net.edges) if (!e.out && (e.kind === 'ronda' || e.kind === 'carretera' || e.kind === 'barrio')) for (const [x, z] of resample(e.pts, 8)) {
      const i0 = Math.max(0, Math.ceil((x - 215 - OX) / STEP)), i1 = Math.min(NX - 1, Math.floor((x + 215 - OX) / STEP)), j0 = Math.max(0, Math.ceil((z - 215 - OZ) / STEP)), j1 = Math.min(NZ - 1, Math.floor((z + 215 - OZ) / STEP));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(OX + i * STEP - x, OZ + j * STEP - z) - e.w / 2; if (d < road[j * NX + i]) road[j * NX + i] = d; }
    }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = OX + i * STEP, z = OZ + j * STEP, k = j * NX + i, sea = -signed(this.shore, x, z), dr = road[k]; let dt = 1e9; for (const t of towns) dt = Math.min(dt, signed(t, x, z));
      this.inland[k] = sea; this.town[k] = dt < -14 ? 2 : dt < 14 ? 1 : 0;
      if (sea < 42) { this.h[k] = sea < 0 ? SEA + Math.max(-6, sea * 0.07) : SEA + (FIELD - SEA) * smoothstep(0, 1, sea / 42) * (0.35 + 0.65 * (sea / 42)); if (sea > 0) this.h[k] += (fbm(x / 13, z / 13, 3) - 0.45) * 0.35 * smoothstep(0, 20, sea) * smoothstep(10, 30, Math.min(dr, dt)); continue; }
      let y = FIELD; const near = Math.min(dr, dt);
      y += (fbm(x / 26, z / 26, 3) - 0.35) * 1.3 * smoothstep(14, 46, near) * smoothstep(42, 70, sea);
      const m = smoothstep(26, 210, dr) * smoothstep(30, 240, dt) * smoothstep(60, 260, sea);
      if (m > 0) { let H = 30 * fbm(x / 230 + 9, z / 230 + 4, 4); for (const [px, pz, ph, pr] of PEAKS) { const q = Math.hypot(x - px, z - pz) / pr; if (q < 2.6) { const r = 1 - Math.abs(2 * fbm(x / 190 + px, z / 190 + pz, 4) - 1); H += ph * Math.exp(-q * q) * (0.55 + 0.75 * r * r); } } y += H * m; }
      this.h[k] = y;
    }
  }

  /** Interpola con los mismos triángulos que dibuja la malla. */
  private lerp(a: ArrayLike<number>, x: number, z: number): number {
    const u = Math.max(0, Math.min(NX - 1.001, (x - OX) / STEP)), v = Math.max(0, Math.min(NZ - 1.001, (z - OZ) / STEP)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * NX + i;
    return f + g < 1 ? a[k] + (a[k + 1] - a[k]) * f + (a[k + NX] - a[k]) * g : a[k + NX + 1] + (a[k + NX] - a[k + NX + 1]) * (1 - f) + (a[k + 1] - a[k + NX + 1]) * (1 - g);
  }
  height = (x: number, z: number) => this.lerp(this.h, x, z);
  /** Metros hasta la orilla; negativo en el agua. */
  coast = (x: number, z: number) => this.lerp(this.inland, x, z);
  /** Devuelve a la zona jugable lo que se mete en el mar o cruza la valla. */
  confine(o: { x: number; z: number; vx: number; vz: number }, m: number) {
    const hit = (nx: number, nz: number, d: number) => { o.x += nx * d; o.z += nz * d; const v = o.vx * nx + o.vz * nz; if (v < 0) { o.vx -= nx * v; o.vz -= nz * v; } };
    if (o.x > EAST - m) hit(-1, 0, o.x - EAST + m);
    const c = this.coast(o.x, o.z) + 5; if (c < 0) { const gx = this.coast(o.x + 4, o.z) - this.coast(o.x - 4, o.z), gz = this.coast(o.x, o.z + 4) - this.coast(o.x, o.z - 4), l = Math.hypot(gx, gz) || 1; hit(gx / l, gz / l, -c); }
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

  /** Altura del suelo: calzada a 0, manzanas y aceras a CURB con el bordillo suavizado, y el terreno en lo demás. */
  ground = (x: number, z: number): number => {
    const c = this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL));
    if (c) {
      for (const b of c.k) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) { if (x > b.x0 + 14 && x < b.x1 - 14 && z > b.z0 + 14 && z < b.z1 - 14 && b.core) return CURB; const d = signed(b.kerb, x, z); if (d < 0) return CURB * smoothstep(0, -0.3, d); }
      for (const w of c.w) if (inside([w.a, w.b, w.c, w.d], x, z)) return CURB * smoothstep(0, 0.3, segDist(x, z, w.a, w.b));
    }
    if (this.inTown(x, z)) return 0;
    for (const id of this.net.close(x, z)) { const e = this.net.edges[id], r = e.w / 2; for (let i = 1; i < e.pts.length; i++) if (segDist(x, z, e.pts[i - 1], e.pts[i]) < r) return 0; }
    for (const [bx, bz] of this.out.bulbs) if ((x - bx) ** 2 + (z - bz) ** 2 < 81) return 0;
    return this.height(x, z);
  };
}
