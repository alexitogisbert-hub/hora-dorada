/**
 * Colisiones estáticas: cajas (alineadas a los ejes o giradas) dentro de una rejilla espacial.
 * El coche las resuelve como OBB contra caja en 2D; el peatón, como cilindro con altura.
 */

import { toLocal, toWorld, type Frame } from '../world/geo';

/** Altura del suelo; con `y`, no cuenta lo que quede por encima (un puente visto desde abajo). */
export type Ground = (x: number, z: number, y?: number) => number;

export type ColliderKind = 'wall' | 'pole' | 'fence' | 'step';

/** Con `f`, las medidas horizontales van en ese sistema local girado. */
export interface Box {
  f?: Frame;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  y0: number;
  y1: number;
  kind: ColliderKind;
  /** Muro invisible: frena el paso, pero no tapa la vista ni el sol. */
  ghost?: boolean;
}

export interface Obb {
  x: number;
  z: number;
  heading: number;
  halfL: number;
  halfW: number;
}

export interface Contact {
  /** Normal de separación (empuja a A fuera de B). */
  nx: number;
  nz: number;
  depth: number;
  /** Punto de contacto aproximado. */
  px: number;
  pz: number;
}

/** ¿Cae el punto dentro de la caja, con un margen? */
export function within(b: Box, x: number, z: number, r: number): boolean {
  const f = b.f; if (f) { const dx = x - f.x, dz = z - f.z; x = dx * f.c - dz * f.s; z = dx * f.s + dz * f.c; }
  return x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r;
}

const CELL = 16;

export class ColliderGrid {
  private cells = new Map<number, number[]>();
  private stamp: Uint32Array;
  private tick = 1;
  /** Contorno de cada caja en el mundo: x0, z0, x1, z1. */
  private ext: Float32Array;

  constructor(public readonly boxes: Box[]) {
    this.stamp = new Uint32Array(boxes.length);
    const E = (this.ext = new Float32Array(boxes.length * 4));
    boxes.forEach((b, i) => {
      let { x0, z0, x1, z1 } = b;
      if (b.f) {
        const q = [toWorld(b.f, b.x0, b.z0), toWorld(b.f, b.x1, b.z0), toWorld(b.f, b.x1, b.z1), toWorld(b.f, b.x0, b.z1)], xs = q.map((p) => p[0]), zs = q.map((p) => p[1]);
        x0 = Math.min(...xs); x1 = Math.max(...xs); z0 = Math.min(...zs); z1 = Math.max(...zs);
      }
      E[i * 4] = x0; E[i * 4 + 1] = z0; E[i * 4 + 2] = x1; E[i * 4 + 3] = z1;
      for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
        for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
          const k = this.key(cx, cz);
          const list = this.cells.get(k);
          if (list) list.push(i);
          else this.cells.set(k, [i]);
        }
    });
  }

  private key(cx: number, cz: number) {
    return (cx + 2048) * 4096 + (cz + 2048);
  }

  /** Recorre, sin repetir, las cajas que tocan el rectángulo dado. */
  query(x0: number, z0: number, x1: number, z1: number, out: Box[]): Box[] {
    out.length = 0;
    const t = ++this.tick;
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
      for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
        const list = this.cells.get(this.key(cx, cz));
        if (!list) continue;
        for (const i of list) {
          if (this.stamp[i] === t) continue;
          this.stamp[i] = t;
          const E = this.ext, k = i * 4;
          if (E[k + 2] >= x0 && E[k] <= x1 && E[k + 3] >= z0 && E[k + 1] <= z1) out.push(this.boxes[i]);
        }
      }
    return out;
  }

  /** Aparta un punto de las paredes que tenga a menos de `r`, en horizontal (para la cámara). Devuelve cuánto lo ha movido. */
  keepOut(p: { x: number; y: number; z: number }, r: number): number {
    const x0 = p.x, z0 = p.z;
    for (let it = 0; it < 3; it++) {
      let any = false;
      for (const b of this.query(p.x - r, p.z - r, p.x + r, p.z + r, sweepBuf)) {
        if (b.ghost || (b.x1 - b.x0 < 0.6 && b.z1 - b.z0 < 0.6) || p.y > b.y1 + 0.05 || p.y < b.y0 - 0.05) continue;
        const f = b.f, [lx, lz] = f ? toLocal(f, p.x, p.z) : [p.x, p.z]; let dx = lx - Math.max(b.x0, Math.min(b.x1, lx)), dz = lz - Math.max(b.z0, Math.min(b.z1, lz)); const d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d > 1e-6) { const k = (r - d) / d; dx *= k; dz *= k; }
        else { const o = [lx - b.x0, b.x1 - lx, lz - b.z0, b.z1 - lz], m = Math.min(...o), i = o.indexOf(m); dx = i === 0 ? -m - r : i === 1 ? m + r : 0; dz = i === 2 ? -m - r : i === 3 ? m + r : 0; }
        p.x += f ? dx * f.c + dz * f.s : dx; p.z += f ? dz * f.c - dx * f.s : dz; any = true;
      }
      if (!any) break;
    }
    return Math.hypot(p.x - x0, p.z - z0);
  }

  /** Distancia libre a lo largo de un segmento corto (para la cámara). Devuelve 0..1. */
  sweep(ax: number, ay: number, az: number, bx: number, by: number, bz: number, pad: number): number {
    const list = this.query(Math.min(ax, bx) - pad, Math.min(az, bz) - pad, Math.max(ax, bx) + pad, Math.max(az, bz) + pad, sweepBuf);
    const dy = by - ay;
    let best = 1;
    for (const b of list) {
      if (b.ghost || (b.x1 - b.x0 < 0.6 && b.z1 - b.z0 < 0.6)) continue; // postes finos: no tapan la cámara
      let t0 = 0, t1 = 1, ox = ax, oz = az, dx = bx - ax, dz = bz - az;
      if (b.f) { const { c, s } = b.f; [ox, oz] = toLocal(b.f, ax, az); [dx, dz] = [dx * c - dz * s, dx * s + dz * c]; }
      const slab = (o: number, d: number, lo: number, hi: number) => {
        if (Math.abs(d) < 1e-7) {
          if (o < lo || o > hi) t0 = 2;
          return;
        }
        let a = (lo - o) / d, c = (hi - o) / d;
        if (a > c) [a, c] = [c, a];
        if (a > t0) t0 = a;
        if (c < t1) t1 = c;
      };
      slab(ox, dx, b.x0 - pad, b.x1 + pad);
      slab(ay, dy, b.y0 - pad, b.y1 + pad);
      slab(oz, dz, b.z0 - pad, b.z1 + pad);
      if (t0 <= t1 && t0 < best) best = Math.max(0, t0);
    }
    return best;
  }
}
const sweepBuf: Box[] = [];

const cornersA = new Float64Array(8);
const cornersB = new Float64Array(8);

function corners(o: Obb, out: Float64Array) {
  const s = Math.sin(o.heading), c = Math.cos(o.heading);
  // adelante = (s, c); izquierda = (c, -s)
  const fx = s * o.halfL, fz = c * o.halfL, lx = c * o.halfW, lz = -s * o.halfW;
  out[0] = o.x + fx + lx; out[1] = o.z + fz + lz;
  out[2] = o.x + fx - lx; out[3] = o.z + fz - lz;
  out[4] = o.x - fx - lx; out[5] = o.z - fz - lz;
  out[6] = o.x - fx + lx; out[7] = o.z - fz + lz;
}

function inside(px: number, pz: number, o: Obb, eps: number) {
  const s = Math.sin(o.heading), c = Math.cos(o.heading);
  const dx = px - o.x, dz = pz - o.z;
  return Math.abs(dx * s + dz * c) <= o.halfL + eps && Math.abs(dx * c - dz * s) <= o.halfW + eps;
}

/** Test SAT entre dos cajas orientadas. Devuelve el contacto de mínima penetración o null. */
export function obbContact(a: Obb, b: Obb, out: Contact): Contact | null {
  const dx = a.x - b.x, dz = a.z - b.z;
  const r = Math.hypot(a.halfL, a.halfW) + Math.hypot(b.halfL, b.halfW);
  if (dx * dx + dz * dz > r * r) return null;
  corners(a, cornersA);
  corners(b, cornersB);
  let depth = Infinity, nx = 0, nz = 0;
  for (let k = 0; k < 4; k++) {
    const h = k < 2 ? a.heading : b.heading;
    const ax = k % 2 ? Math.cos(h) : Math.sin(h);
    const az = k % 2 ? -Math.sin(h) : Math.cos(h);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let i = 0; i < 8; i += 2) {
      const pa = cornersA[i] * ax + cornersA[i + 1] * az;
      const pb = cornersB[i] * ax + cornersB[i + 1] * az;
      if (pa < a0) a0 = pa;
      if (pa > a1) a1 = pa;
      if (pb < b0) b0 = pb;
      if (pb > b1) b1 = pb;
    }
    const d1 = b1 - a0; // empujar A en +eje
    const d2 = a1 - b0; // empujar A en -eje
    if (d1 <= 0 || d2 <= 0) return null;
    if (d1 < depth) { depth = d1; nx = ax; nz = az; }
    if (d2 < depth) { depth = d2; nx = -ax; nz = -az; }
  }
  let px = 0, pz = 0, n = 0;
  for (let i = 0; i < 8; i += 2) {
    if (inside(cornersA[i], cornersA[i + 1], b, 0.02)) { px += cornersA[i]; pz += cornersA[i + 1]; n++; }
    if (inside(cornersB[i], cornersB[i + 1], a, 0.02)) { px += cornersB[i]; pz += cornersB[i + 1]; n++; }
  }
  if (n) { px /= n; pz /= n; } else { px = a.x - nx * a.halfW; pz = a.z - nz * a.halfW; }
  out.nx = nx; out.nz = nz; out.depth = depth; out.px = px; out.pz = pz;
  return out;
}

export function boxToObb(b: Box, out: Obb): Obb {
  out.x = (b.x0 + b.x1) / 2;
  out.z = (b.z0 + b.z1) / 2;
  out.heading = 0;
  if (b.f) { [out.x, out.z] = toWorld(b.f, out.x, out.z); out.heading = b.f.a; }
  out.halfL = (b.z1 - b.z0) / 2;
  out.halfW = (b.x1 - b.x0) / 2;
  return out;
}
