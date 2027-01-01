/** Mallas de las afueras: chalés, naves, muelle, parterres y fuentes. */
import * as THREE from 'three';
import { patch } from '../render/materials';
import type { Batcher } from './batch';
import type { Look } from './map';
import { CELL_SIZE, CURB, Style, type Building, type CityPlan, type Rect } from './plan';
import { naveOf } from './suburbs';
import * as Kit from './kit';
import * as Props from './props';

const C = (h: number) => new THREE.Color(h), WHITE = C(0xffffff);
/** Muros y teja de cada pueblo. */
const LOOKS: Record<Look, { walls: number[]; roof: [number, number, number]; doors: number[] }> = {
  piedra: { walls: [0xa9aab4, 0x9a9eaa, 0xb8b6bc, 0x8f949f], roof: [0.3, 0.95, 1.75], doors: [0x4a3222, 0x2f3b33] }, cal: { walls: [0xffffff, 0xfbf7ee, 0xf4f4f0], roof: [1, 1, 1], doors: [0x2a5f9a, 0x2f7f92, 0x356a4c] }, vega: { walls: [0xe0b878, 0xd59a62, 0xe8d2a6, 0xc98a5c], roof: [0.78, 0.84, 0.9], doors: [0x5b3a24, 0x3d5a34] },
};
const pick = <T,>(l: T[], k: number) => l[Math.floor(k * l.length * 0.999)];
const WALLS = [0xf4eee2, 0xeadcc2, 0xe3cdb2, 0xf1e6d6, 0xdcd6ca, 0xe8c9a6, 0xcfd6d2, 0xf0d9c4], DOORS = [0x5b3a24, 0x2f4a3f, 0x2c3b52, 0x6e2b24, 0x3a3a3c];

/** Tejado a cuatro aguas con alero. */
function hip(B: Batcher, r: Rect, y: number, rise: number, eave: number, tone = WHITE) {
  const a = { x0: r.x0 - eave, x1: r.x1 + eave, z0: r.z0 - eave, z1: r.z1 + eave }, w = a.x1 - a.x0, d = a.z1 - a.z0, along = w >= d, run = Math.min(w, d) / 2, H = y + rise, m = B.get('teja', (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2), l = Math.hypot(run, rise), k = 1 / 2.6;
  const R0 = along ? [a.x0 + run, H, (a.z0 + a.z1) / 2] : [(a.x0 + a.x1) / 2, H, a.z0 + run], R1 = along ? [a.x1 - run, H, (a.z0 + a.z1) / 2] : [(a.x0 + a.x1) / 2, H, a.z1 - run], ny = run / l, no = rise / l;
  const P = { a: [a.x0, y, a.z1], b: [a.x1, y, a.z1], c: [a.x1, y, a.z0], d: [a.x0, y, a.z0] }, face = (A: number[], E: number[], T1: number[], T0: number[], n: number[], len: number) => { const u = len * k, v = l * k, i0 = Math.hypot(T0[0] - A[0], T0[2] - A[2]), s = (run / Math.max(len, 0.01)) * u; void i0; m.quad(A, E, T1, T0, n, [0, 0, u, 0, u - s, v, s, v], tone); };
  if (along) { face(P.a, P.b, R1, R0, [0, ny, no], w); face(P.c, P.d, R0, R1, [0, ny, -no], w); face(P.b, P.c, R1, R1, [no, ny, 0], d); face(P.d, P.a, R0, R0, [-no, ny, 0], d); }
  else { face(P.b, P.c, R0, R1, [no, ny, 0], d); face(P.d, P.a, R1, R0, [-no, ny, 0], d); face(P.a, P.b, R1, R1, [0, ny, no], w); face(P.c, P.d, R0, R0, [0, ny, -no], w); }
  const con = B.get('concrete', (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2), e = C(0xe6dfd2); con.flat(a.x0, a.z0, a.x1, a.z1, y, 0.4, e, true); con.box(a.x0, y - 0.12, a.z0, a.x1, y + 0.02, a.z1, 0.4, e, false);
}

/** Tejado a dos aguas: la cumbrera va a lo largo de x y los hastiales, en los extremos. `e`, alero; `along`, cumbrera a lo largo de z. */
function gable(B: Batcher, r: Rect, y: number, rise: number, e: number, wall: THREE.Color, tone = WHITE, along = false) {
  const V = (u: number, h: number, v: number) => (along ? [v, h, u] : [u, h, v]), [u0, u1, v0, v1] = along ? [r.z0, r.z1, r.x0, r.x1] : [r.x0, r.x1, r.z0, r.z1], vm = (v0 + v1) / 2, half = (v1 - v0) / 2, drop = (e * rise) / half, l = Math.hypot(half + e, rise + drop), ny = (half + e) / l, nv = (rise + drop) / l, k = 1 / 2.6, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, m = B.get('teja', cx, cz), con = B.get('concrete', cx, cz), L = (u1 - u0) * k, H = y + rise, flip = along ? -1 : 1;
  for (const s of [1, -1]) { const v = vm + s * (half + e), a = V(s * flip > 0 ? u0 : u1, y - drop, v), b = V(s * flip > 0 ? u1 : u0, y - drop, v), c = V(s * flip > 0 ? u1 : u0, H, vm), d = V(s * flip > 0 ? u0 : u1, H, vm); m.quad(a, b, c, d, V(0, ny, s * nv), [0, 0, L, 0, L, l * k, 0, l * k], tone); con.quad([b[0], b[1] - 0.1, b[2]], [a[0], a[1] - 0.1, a[2]], [d[0], d[1] - 0.1, d[2]], [c[0], c[1] - 0.1, c[2]], V(0, -ny, -s * nv), [0, 0, 1, 0, 1, 1, 0, 1], wall); con.quad([a[0], a[1] - 0.1, a[2]], [b[0], b[1] - 0.1, b[2]], b, a, V(0, 0, s), [0, 0, 1, 0, 1, 0.05, 0, 0.05], wall); }
  for (const s of [1, -1]) { const u = s > 0 ? u1 : u0, a = V(u, y, s * flip > 0 ? v1 : v0), b = V(u, y, s * flip > 0 ? v0 : v1), t = V(u, H, vm), w = (v1 - v0) * 0.4; con.quad(a, b, t, t, V(s, 0, 0), [0, 0, w, 0, w / 2, rise * 0.4, w / 2, rise * 0.4], wall); }
}
/** Cubierta de las casas coloniales, con su chimenea. */
export function townRoof(B: Batcher, b: Building, y: number, wall: THREE.Color) {
  const rise = Math.min(3.2, (b.z1 - b.z0) * 0.2), t = 0.62 + (b.seed % 7) * 0.05; gable(B, b, y, rise, 0.45, wall, new THREE.Color(t, t * 1.12, t * 1.2)); if (b.seed % 3 === 0) return;
  const x = b.x0 + (b.x1 - b.x0) * (b.seed % 2 ? 0.25 : 0.72), z = b.z0 + (b.z1 - b.z0) * 0.3, con = B.get('concrete', x, z); con.box(x - 0.32, y, z - 0.32, x + 0.32, y + rise + 0.9, z + 0.32, 0.5, wall, false); con.box(x - 0.4, y + rise + 0.9, z - 0.4, x + 0.4, y + rise + 1.02, z + 0.4, 0.5, C(0x8f877a));
}
/** La iglesia del casco antiguo, con torre, y las ermitas de los pueblos, con espadaña. */
export function churches(p: CityPlan, B: Batcher) {
  const dark = C(0x1b2026), wood = C(0x4a2e1c);
  for (const c of p.churches) {
    const { nave: n, h, tower: t, top } = naveOf(c), L = c.look && LOOKS[c.look], wall = C(c.big ? 0xe2c79a : L!.walls[0]), stone = C(c.big ? 0xc4a878 : c.look === 'piedra' ? 0x857c6e : 0xd9d0bd), tone = L ? C(0).setRGB(...L.roof) : WHITE, y0 = c.f.y ? -2.6 : -0.1; B.frame = c.f.y === undefined ? { ...c.f, y: CURB } : c.f;
    const con = B.get('concrete', 0, 0), m = B.get('metal', 0, 0), mx = (n.x0 + n.x1) / 2, W = n.x1 - n.x0, D = n.z1 - n.z0;
    for (const [ax, az, bx, bz] of [[n.x0, n.z1, n.x1, n.z1], [n.x1, n.z0, n.x0, n.z0], [n.x1, n.z1, n.x1, n.z0], [n.x0, n.z0, n.x0, n.z1]]) { const l = Math.hypot(bx - ax, bz - az); con.wall(ax, az, bx, bz, y0, h, 0, 0, l * 0.3, (h - y0) * 0.3, wall); }
    gable(B, n, h, W * 0.3, 0.45, wall, tone, true); con.box(n.x0 - 0.12, y0, n.z0 - 0.12, n.x1 + 0.12, 0.9, n.z1 + 0.12, 0.4, stone, false);
    // contrafuertes y ventanas altas
    const k = c.big ? 4 : 2; for (let i = 0; i <= k; i++) for (const s of [-1, 1]) { const z = n.z0 + 0.5 + ((D - 1) * i) / k, x = s < 0 ? n.x0 : n.x1, hit = z > t.z0 - 0.6 && z < t.z1 + 0.6 && s > 0 && c.big; if (c.big && !hit) con.box(Math.min(x, x + s * 0.8), y0, z - 0.45, Math.max(x, x + s * 0.8), h * 0.78, z + 0.45, 0.4, stone); if (i < k) { const w = z + (D - 1) / k / 2; if (c.big && s > 0 && w > t.z0 - 0.9) continue; const a = c.big ? 0.55 : 0.32, lo = h * 0.42, hi = h * 0.74; con.box(x - 0.07, lo - 0.15, w - a - 0.15, x + 0.07, hi + 0.15, w + a + 0.15, 0.4, stone); m.box(x - 0.1, lo, w - a, x + 0.1, hi, w + a, 1, dark); } }
    // portada: puerta con arco de dovelas, óculo y escalón
    const z = n.z1, dw = c.big ? 1.5 : 0.85, dh = c.big ? 4.1 : 2.5, disc = (b: ReturnType<Batcher['get']>, x: number, y: number, zz: number, r: number, col: THREE.Color) => { const q = Array.from({ length: 12 }, (_, i) => { const a = ((i + 0.5) / 12) * 6.2832; return [x + Math.cos(a) * r, y + Math.sin(a) * r, zz]; }); for (let i = 0; i < 5; i++) b.quad(q[i], q[i + 1], q[10 - i], q[11 - i], [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1], col); };
    con.box(mx - dw - 0.45, 0, z, mx + dw + 0.45, dh, z + 0.3, 0.4, stone); disc(con, mx, dh, z + 0.3, dw + 0.45, stone); m.box(mx - dw, 0, z + 0.2, mx + dw, dh, z + 0.34, 1, wood); disc(m, mx, dh, z + 0.34, dw, wood); con.box(mx - dw - 1.2, -0.3, z, mx + dw + 1.2, 0.14, z + 1.5, 0.4, stone); m.box(mx - 0.03, 0.14, z + 0.34, mx + 0.03, dh + dw * 0.9, z + 0.36, 1, dark);
    if (c.big) { disc(con, mx, h * 0.8, z + 0.05, 1.35, stone); disc(m, mx, h * 0.8, z + 0.1, 1.05, dark); con.box(mx - 0.1, h * 0.8 - 1.05, z + 0.1, mx + 0.1, h * 0.8 + 1.05, z + 0.16, 0.4, stone); con.box(mx - 1.05, h * 0.8 - 0.1, z + 0.1, mx + 1.05, h * 0.8 + 0.1, z + 0.16, 0.4, stone); }
    const tx = (t.x0 + t.x1) / 2, tz = (t.z0 + t.z1) / 2, bell = C(0x6f5a2e);
    if (c.big) {
      const b0 = top * 0.72, w = t.x1 - t.x0, q = w * 0.2; con.box(t.x0, y0, t.z0, t.x1, b0, t.z1, 0.3, wall); for (const y of [top * 0.36, b0, top]) con.box(t.x0 - 0.2, y - 0.2, t.z0 - 0.2, t.x1 + 0.2, y + 0.15, t.z1 + 0.2, 0.4, stone);
      for (const x of [t.x0, t.x1 - q]) for (const zz of [t.z0, t.z1 - q]) con.box(x, b0, zz, x + q, top, zz + q, 0.3, wall); con.box(t.x0, top - 1.1, t.z0, t.x1, top, t.z1, 0.3, wall); m.box(tx - 0.5, b0 + 1.9, tz - 0.5, tx + 0.5, b0 + 2.9, tz + 0.5, 1, bell); m.box(tx - 0.72, b0 + 1.6, tz - 0.72, tx + 0.72, b0 + 1.95, tz + 0.72, 1, bell); m.box(t.x0, b0 + 3.1, tz - 0.08, t.x1, b0 + 3.26, tz + 0.08, 1, wood);
      hip(B, t, top + 0.15, 3.4, 0.35); m.box(tx - 0.05, top + 3.4, tz - 0.05, tx + 0.05, top + 5.6, tz + 0.05, 1, dark); m.box(tx - 0.45, top + 4.8, tz - 0.05, tx + 0.45, top + 4.9, tz + 0.05, 1, dark);
      const cy = top * 0.58; disc(con, tx, cy, t.z1 + 0.05, 1, C(0xf2ecdd)); m.box(tx - 0.04, cy, t.z1 + 0.06, tx + 0.04, cy + 0.75, t.z1 + 0.1, 1, dark); m.box(tx, cy - 0.04, t.z1 + 0.06, tx + 0.5, cy + 0.04, t.z1 + 0.1, 1, dark);
    } else {
      const b0 = h + 1.4; con.box(t.x0, 0, t.z0, t.x1, b0, t.z1, 0.3, wall); for (const x of [t.x0, t.x1 - 0.75]) con.box(x, b0, t.z0, x + 0.75, b0 + 1.9, t.z1, 0.3, wall); con.box(t.x0 - 0.12, b0 + 1.9, t.z0 - 0.1, t.x1 + 0.12, b0 + 2.2, t.z1 + 0.1, 0.3, stone); con.box(tx - 0.8, b0 + 2.2, t.z0, tx + 0.8, b0 + 2.7, t.z1, 0.3, wall); m.box(tx - 0.3, b0 + 0.7, tz - 0.26, tx + 0.3, b0 + 1.4, tz + 0.26, 1, bell); m.box(tx - 0.42, b0 + 0.52, tz - 0.34, tx + 0.42, b0 + 0.72, tz + 0.34, 1, bell); m.box(tx - 0.06, b0 + 1.4, tz - 0.06, tx + 0.06, b0 + 1.9, tz + 0.06, 1, dark);
      m.box(tx - 0.035, b0 + 2.7, tz - 0.035, tx + 0.035, b0 + 3.7, tz + 0.035, 1, dark); m.box(tx - 0.28, b0 + 3.3, tz - 0.035, tx + 0.28, b0 + 3.38, tz + 0.035, 1, dark); B.get('paving', 0, 0).flat(-1.6, n.z1 + 0.3, 1.6, 13.5, 0.03, 1 / 5, WHITE);
    }
    B.get('warm', 0, 0).box(mx + dw + 0.7, dh * 0.8, z, mx + dw + 0.9, dh * 0.8 + 0.3, z + 0.2, 1, WHITE, false);
  }
  B.frame = null;
}

export function houses(p: CityPlan, B: Batcher, FB: Batcher) {
  const [cw, ch] = CELL_SIZE[Style.Stucco];
  for (const h of p.houses) {
    const look = h.look && LOOKS[h.look], tone = look ? C(0).setRGB(...look.roof) : WHITE, y0 = h.f.y ? -2.6 : -0.4; // en ladera, los muros bajan hasta el terreno
    B.frame = FB.frame = h.f; const { body: b, garage: g } = h, con = B.get('concrete', 0, 0), wall = pick(look?.walls ?? WALLS, h.tint), col = C(wall), H = h.floors * ch + 0.15, F = FB.get('f' + Style.Stucco, 0, 0), metal = B.get('metal', 0, 0);
    const f4: [number, number, number, number][] = [[b.x0, b.z1, b.x1, b.z1], [b.x1, b.z0, b.x0, b.z0], [b.x1, b.z1, b.x1, b.z0], [b.x0, b.z0, b.x0, b.z1]];
    f4.forEach(([ax, az, bx, bz], i) => { const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / cw)), u = h.seed + i * 13, v = h.seed % 8; F.wall(ax, az, bx, bz, 0.15, H, u / 8, v / 8, (u + n) / 8, (v + h.floors) / 8, col); con.wall(ax, az, bx, bz, y0, 0.15, 0, 0, 4, 0.3, C(0x9d968a)); });
    con.box(g.x0, y0, g.z0, g.x1, 2.7, g.z1, 0.4, col, false);
    metal.box(g.x0 + 0.45, 0, g.z1, g.x1 - 0.45, 2.25, g.z1 + 0.05, 1, C(0xd9d6cd), false); for (let k = 1; k < 5; k++) metal.box(g.x0 + 0.45, k * 0.45 - 0.02, g.z1 + 0.05, g.x1 - 0.45, k * 0.45 + 0.01, g.z1 + 0.06, 1, C(0x8f8c84), false);
    // puerta con marquesina
    const px = (h.path.x0 + h.path.x1) / 2, door = C(pick(look?.doors ?? DOORS, (h.seed % 17) / 17)); con.box(px - 0.72, 0, b.z1, px + 0.72, 2.55, b.z1 + 0.1, 0.4, C(0xe9e4d8), false); metal.box(px - 0.52, 0.1, b.z1 + 0.08, px + 0.52, 2.32, b.z1 + 0.14, 1, door, false); con.box(px - 1.1, 2.7, b.z1, px + 1.1, 2.82, b.z1 + 1.1, 0.4, C(0xe9e4d8)); con.box(px - 0.9, -0.1, b.z1, px + 0.9, 0.12, b.z1 + 0.9, 0.4, C(0xb9b2a4), false);
    B.get('warm', 0, 0).box(px + 0.68, 2, b.z1 + 0.1, px + 0.82, 2.2, b.z1 + 0.2, 1, WHITE, false);
    if (h.flat) { con.box(b.x0 - 0.35, H, b.z0 - 0.35, b.x1 + 0.35, H + 0.3, b.z1 + 0.35, 0.4, C(0xf2eee4)); con.box(g.x0 - 0.2, 2.7, g.z0 - 0.2, g.x1 + 0.2, 2.9, g.z1 + 0.25, 0.4, C(0xf2eee4)); B.get('gravel', 0, 0).flat(b.x0, b.z0, b.x1, b.z1, H + 0.31, 0.2, WHITE); }
    else { hip(B, b, H, 1.9 + (h.seed % 5) * 0.12, 0.55, tone); hip(B, g, 2.7, 1.05, 0.3, tone); const cx = b.x0 + (b.x1 - b.x0) * 0.72, cz = b.z0 + (b.z1 - b.z0) * 0.3; con.box(cx - 0.35, H, cz - 0.3, cx + 0.35, H + 2.7, cz + 0.3, 0.5, col, false); con.box(cx - 0.42, H + 2.7, cz - 0.37, cx + 0.42, H + 2.82, cz + 0.37, 0.5, C(0x8f877a)); }
    const lot = B.get('lot', 0, 0); lot.flat(h.drive.x0, h.drive.z0, h.drive.x1, h.drive.z1 + 0.3, 0.02, 1 / 9, C(0xf0e8dc)); B.get('paving', 0, 0).flat(h.path.x0, h.path.z0, h.path.x1, h.path.z1 + 0.3, 0.02, 1 / 5, WHITE);
    if (h.pool) { const q = h.pool; con.box(q.x0 - 0.7, -0.4, q.z0 - 0.7, q.x1 + 0.7, 0.06, q.z1 + 0.7, 0.4, C(0xe8e0d0), false); B.get('piscina', 0, 0).flat(q.x0, q.z0, q.x1, q.z1, 0.075, 0.3, WHITE); }
  }
  B.frame = FB.frame = null;
}

export function sheds(p: CityPlan, B: Batcher) {
  for (const s of p.sheds) {
    B.frame = s.f; const m = B.get('chapa', 0, 0), con = B.get('concrete', 0, 0), metal = B.get('metal', 0, 0), col = C(pick([0xffffff, 0xdfe7ea, 0xbfd0d8, 0xe9e0cc, 0xb9c4b6], s.tint)), mx = (s.x0 + s.x1) / 2, R = s.h + (s.x1 - s.x0) * 0.085, k = 1 / 3;
    con.box(s.x0 - 0.06, 0, s.z0 - 0.06, s.x1 + 0.06, 1.1, s.z1 + 0.06, 0.4, C(0xb5b0a6), false);
    for (const [ax, az, bx, bz] of [[s.x0, s.z1, s.x1, s.z1], [s.x1, s.z0, s.x0, s.z0], [s.x1, s.z1, s.x1, s.z0], [s.x0, s.z0, s.x0, s.z1]]) { const l = Math.hypot(bx - ax, bz - az); m.wall(ax, az, bx, bz, 1.1, s.h, 0, 0, l * k, (s.h - 1.1) * k, col); }
    for (const [z, n] of [[s.z1, 1], [s.z0, -1]]) { const a = [n > 0 ? s.x0 : s.x1, s.h, z], b = [n > 0 ? s.x1 : s.x0, s.h, z], t = [mx, R, z]; m.quad(a, b, t, t, [0, 0, n], [0, 0, (s.x1 - s.x0) * k, 0, ((s.x1 - s.x0) * k) / 2, (R - s.h) * k, ((s.x1 - s.x0) * k) / 2, (R - s.h) * k], col); }
    const L = Math.hypot(mx - s.x0, R - s.h), ny = (mx - s.x0) / L, nx = (R - s.h) / L, e = 0.4, D = s.z1 - s.z0 + 2 * e, roof = C(0xc6ccce);
    m.quad([s.x0 - e, s.h - 0.03, s.z0 - e], [s.x0 - e, s.h - 0.03, s.z1 + e], [mx, R + 0.03, s.z1 + e], [mx, R + 0.03, s.z0 - e], [-nx, ny, 0], [0, 0, D * k, 0, D * k, L * k, 0, L * k], roof); m.quad([s.x1 + e, s.h - 0.03, s.z1 + e], [s.x1 + e, s.h - 0.03, s.z0 - e], [mx, R + 0.03, s.z0 - e], [mx, R + 0.03, s.z1 + e], [nx, ny, 0], [0, 0, D * k, 0, D * k, L * k, 0, L * k], roof);
    const n = s.doors, w = (s.x1 - s.x0) / n; for (let i = 0; i < n; i++) { const x = s.x0 + (i + 0.5) * w; if (i === n - 1) { metal.box(x - 0.6, 0.1, s.z1 + 0.05, x + 0.6, 2.3, s.z1 + 0.12, 1, C(0x3c4a55), false); B.get('warm', 0, 0).box(x - 0.2, 2.7, s.z1 + 0.05, x + 0.2, 2.85, s.z1 + 0.25, 1, WHITE); continue; } metal.box(x - 2.3, 0.1, s.z1 + 0.05, x + 2.3, 4.6, s.z1 + 0.14, 1, C(pick([0x2e5f86, 0x9a3b28, 0x5c6a70, 0x3f6b4c], (s.tint * 7 + i * 0.3) % 1)), false); for (let q = 1; q < 10; q++) metal.box(x - 2.25, q * 0.46, s.z1 + 0.14, x + 2.25, q * 0.46 + 0.05, s.z1 + 0.16, 1, C(0x24282b), false); }
  }
  B.frame = null;
}

/** Contenedor de 40 pies con costillas. */
export function container(): THREE.BufferGeometry {
  const L: THREE.BufferGeometry[] = [Kit.tint(new THREE.BoxGeometry(2.36, 2.5, 12.1).translate(0, 1.3, 0), 0xffffff)];
  for (let z = -5.8; z <= 5.8; z += 0.58) for (const s of [-1, 1]) L.push(Kit.tint(new THREE.BoxGeometry(0.05, 2.2, 0.27).translate(s * 1.2, 1.3, z), 0xe2e2e2));
  for (const x of [-1.16, 1.16]) for (const z of [-6.02, 6.02]) L.push(Kit.tint(new THREE.BoxGeometry(0.14, 2.58, 0.14).translate(x, 1.29, z), 0xc4c4c4)); for (const x of [-0.6, 0.6]) L.push(Kit.tint(new THREE.BoxGeometry(0.06, 2.4, 0.06).translate(x, 1.3, 6.1), 0x9a9a9a)); return Props.merged(L);
}
export function dockCranes(p: CityPlan, B: Batcher) {
  for (const c of p.cranes) {
    B.frame = { x: c.x, z: c.z, c: 1, s: 0, a: 0 }; const m = B.get('metal', 0, 0), red = C(0xb8402a), pale = C(0xd8d4ca);
    for (const x of [-5, 5]) for (const z of [-7, 7]) m.box(x - 0.55, CURB, z - 0.55, x + 0.55, 27, z + 0.55, 1, red, false);
    for (const x of [-5, 5]) { m.box(x - 0.4, 9, -7, x + 0.4, 10, 7, 1, red); m.box(x - 0.4, 26, -7, x + 0.4, 27.2, 7, 1, red); }
    for (const z of [-7, 7]) { m.box(-5, 13, z - 0.4, 5, 14, z + 0.4, 1, red); m.box(-34, 27, z * 0.35 - 0.5, 22, 28.6, z * 0.35 + 0.5, 1, red); }
    for (let x = -33; x < 22; x += 5) m.box(x, 27.2, -2.4, x + 0.4, 28, 2.4, 1, red); m.box(-3, 27.2, -1.6, 4, 31, 1.6, 1, pale); m.box(-0.4, 28, -0.4, 0.4, 40, 0.4, 1, red); m.box(-16, 24.4, -1.3, -13.4, 26.9, 1.3, 1, pale);
    for (const x of [-15.4, -14]) m.box(x - 0.05, 14, -0.05, x + 0.05, 25, 0.05, 1, C(0x222222), false); m.box(-15.9, 13.5, -3, -13.5, 14, 3, 1, C(0xd9a02c));
  }
  B.frame = null;
}

export function greens(p: CityPlan, B: Batcher, group: THREE.Group, each: (m: THREE.Mesh) => void) {
  p.greens.forEach((g, i) => { const x = g.q[0][0], z = g.q[0][1]; B.get(g.path ? 'path' : 'grass', x, z).poly(g.q, CURB + (g.path ? 0.02 + (i % 5) * 0.002 : 0.01), 1 / 4, WHITE); });
  const stone = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })), water = patch(new THREE.MeshStandardMaterial({ color: 0x1c3a42, roughness: 0.05, metalness: 0.2 })), made = new Map<number, ReturnType<typeof Props.fountain>>();
  const ob = Props.merged([new THREE.CylinderGeometry(0.42, 0.78, 8.6, 4).rotateY(Math.PI / 4).translate(0, 5.2, 0), new THREE.ConeGeometry(0.42, 0.8, 4).rotateY(Math.PI / 4).translate(0, 9.9, 0), Props.boxAt(1.9, 1.2, 1.9, 0, 0.5, 0)].map((q) => Kit.tint(q, 0xc9c4b8)));
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, z: number) => { const q = new THREE.Mesh(g, m); q.position.set(x, CURB, z); q.castShadow = q.receiveShadow = true; group.add(q); g.computeBoundingSphere(); each(q); };
  for (const f of p.fountains) { let q = made.get(f.r); if (!q) made.set(f.r, (q = Props.fountain(f.r))); put(q.stone, stone, f.x, f.z); put(q.water, water, f.x, f.z); if (f.obelisk) put(ob, stone, f.x, f.z); }
  for (const h of p.hedges) { B.frame = h.f; B.get('hedge', (h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2).box(h.x0, h.f.y ? -1.6 : -0.1, h.z0, h.x1, 1.15, h.z1, 0.9, WHITE, false); }
  B.frame = null;
}
/** Casa móvil: 11 × 4,6 m, con faldón, porche de madera y toldo. El eje z mira a la calle. */
export function caravan(): THREE.BufferGeometry {
  const t = (g: THREE.BufferGeometry, h: number) => Kit.tint(g, h), L = [t(Props.boxAt(11, 0.6, 4.5, 0, 0.3, 0), 0x8f887c), t(Props.boxAt(11.2, 2.3, 4.8, 0, 1.75, 0), 0xffffff), t(Props.boxAt(11.24, 0.28, 4.84, 0, 1.15, 0), 0xb9a48a)];
  const roof = new THREE.CylinderGeometry(0, 2.9, 0.75, 4, 1).rotateY(Math.PI / 4).scale(2.84, 1, 1.28).translate(0, 3.27, 0); L.push(t(roof, 0xd2d4d2), t(Props.boxAt(11.6, 0.08, 5.2, 0, 2.92, 0), 0xe8e6df));
  for (const z of [1, -1]) for (const x of z > 0 ? [-4.5, 1.9, 4.2] : [-4, -0.6, 3.2]) L.push(t(Props.boxAt(1.5, 0.95, 0.05, x, 2, z * 2.42), 0xf2efe6), t(Props.boxAt(1.34, 0.8, 0.07, x, 2, z * 2.43), 0x1d272c));
  L.push(t(Props.boxAt(0.95, 2, 0.08, -1.6, 1.62, 2.42), 0x6b5a48), t(Props.boxAt(4, 0.12, 2, -1.6, 0.5, 3.4), 0x9a7c58), t(Props.boxAt(1.4, 0.24, 0.5, -1.6, 0.2, 4.6), 0x8a6e4e), t(new THREE.BoxGeometry(4.2, 0.05, 2.3).rotateX(0.14).translate(-1.6, 2.72, 3.5), 0xc9563c)); for (const x of [-3.5, 0.3]) for (const z of [2.6, 4.3]) L.push(t(Props.boxAt(0.1, 2.6, 0.1, x, 1.3, z), 0xd8d2c4));
  return Props.merged(L);
}
/** Casco de barco: eslora, manga y francobordo; la proa mira a +z. */
function hull(l: number, w: number, h: number, col: number): THREE.BufferGeometry {
  const N = 14, M = 6, pos: number[] = [], idx: number[] = []; for (let i = 0; i <= N; i++) { const t = i / N, b = (w / 2) * Math.min(1, 1.16 * (1 - t ** 3.2) * (0.86 + 0.5 * t * (1 - t))), d = 0.55 * (1 - t ** 4), y = h * (1 + 0.35 * t * t); for (let j = 0; j <= M; j++) { const a = (j / M) * Math.PI; pos.push(-Math.cos(a) * b, Math.sin(a) > 0.01 ? y - (y + d) * Math.sin(a) ** 0.6 : y, -l / 2 + l * t + (j === 0 || j === M ? 0 : -0.06 * l * t * Math.sin(a))); } }
  const W = M + 1; for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * W + j; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); } for (let j = 1; j < M; j++) idx.push(0, j + 1, j); for (let i = 0; i < N; i++) { const a = i * W, b = a + M, c = a + W, e = c + M; idx.push(a, c, b, b, c, e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const q = g.toNonIndexed(); q.computeVertexNormals(); q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((q.attributes.position.count) * 2), 2)); return Kit.tint(q, col);
}
export function sailboat(): THREE.BufferGeometry {
  const t = (g: THREE.BufferGeometry, h: number) => Kit.tint(g, h); return Props.merged([hull(9.6, 2.9, 1, 0xffffff), t(Props.boxAt(1.7, 0.5, 3.6, 0, 1.3, 0.3), 0xf4f2ec), t(Props.boxAt(1.74, 0.2, 2.9, 0, 1.36, 0.3), 0x20282e), t(Props.cylAt(0.07, 0.09, 11.5, 0, 6.6, 0.9, 8), 0xdfe3e4), t(Props.cylAt(0.06, 0.06, 4.6, 0, 0, 0, 8).rotateX(Math.PI / 2).translate(0, 2.3, -1.5), 0xdfe3e4), t(Props.cylAt(0.17, 0.17, 4.2, 0, 0, 0, 8).rotateX(Math.PI / 2).translate(0, 2.5, -1.5), 0x2f5f8a), t(Props.boxAt(0.02, 11.9, 0.02, 0, 0, 0).rotateX(0.34).translate(0, 6.7, 2.8), 0x7d8488), t(Props.boxAt(2.1, 0.03, 0.03, 0, 8, 0.9), 0xdfe3e4)]);
}
export function launch(): THREE.BufferGeometry {
  const t = (g: THREE.BufferGeometry, h: number) => Kit.tint(g, h); return Props.merged([hull(6.8, 2.4, 0.85, 0xffffff), t(Props.boxAt(1.9, 0.1, 3.4, 0, 0.9, -1.2), 0xb58f62), t(Props.boxAt(1.5, 0.55, 0.5, 0, 1.2, 0.5), 0xf0eee8), t(new THREE.BoxGeometry(1.7, 0.6, 0.05).rotateX(-0.5).translate(0, 1.68, 0.72), 0x2a3a42), t(Props.boxAt(1.5, 0.45, 0.5, 0, 1.12, -2.3), 0xc9563c), t(Props.boxAt(0.5, 0.45, 0.5, -0.45, 1.12, -0.5), 0xc9563c), t(Props.boxAt(0.5, 0.45, 0.5, 0.45, 1.12, -0.5), 0xc9563c), t(Props.boxAt(0.4, 0.9, 0.5, 0, 0.9, -3.55), 0x23282c)]);
}
export const parasol = () => { const c = new THREE.ConeGeometry(1.55, 0.5, 10, 1, true).translate(0, 2.3, 0), t = (g: THREE.BufferGeometry, h: number) => Kit.tint(g, h), L = [t(c, 0xffffff), t(Props.cylAt(0.03, 0.03, 2.4, 0, 1.2, 0, 6), 0xd8d2c4)]; for (const x of [-1.1, 1.1]) { L.push(t(new THREE.BoxGeometry(0.65, 0.08, 1.35).translate(x, 0.34, 0.5), 0xece6d8), t(new THREE.BoxGeometry(0.65, 0.08, 0.75).rotateX(0.75).translate(x, 0.58, -0.42), 0xece6d8)); for (const z of [-0.1, 1]) L.push(t(new THREE.BoxGeometry(0.6, 0.32, 0.05).translate(x, 0.16, z), 0xb8ab94)); } return Props.merged(L); };
