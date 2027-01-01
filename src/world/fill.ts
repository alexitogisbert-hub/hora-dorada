/** Rellena las manzanas de cualquier forma: edificios en fila a lo largo de cada calle, parques, plazas, aparcamientos y naves. */
import { within } from '../core/collision';
import { clamp, type Rng } from '../core/util';
import { centroid, clip, dist, frame, overlap, signed, toLocal, toWorld, type Frame, type P } from './geo';
import { HOME, type BlockKind } from './map';
import type { Edge } from './network';
import { addBox, addPole, addTurned, bollardRow, CURB, lamp, makeBuilding, Style, type Building, type CityPlan, type PropAt, type Rect } from './plan';
import { addStairs } from './stairs';
import { addChurch } from './suburbs';
import type { Block } from './town';

/** Nave industrial: caja de chapa con cubierta a dos aguas a lo largo de su eje z local. */
export interface Shed extends Rect { f: Frame; h: number; tint: number; doors: number }
/** Lado recto de un contorno: sistema local con x a lo largo y z hacia la calle. */
export interface Line { f: Frame; len: number }

/** Simplifica un contorno en lados rectos. Donde la calle es curva, el lado se mete hasta caber en la parcela. */
export function linesOf(q: P[], tol = 1.1): Line[] {
  const n = q.length; if (n < 3) return [];
  const dir = (i: number) => { const a = q[i % n], b = q[(i + 1) % n]; return Math.atan2(b[1] - a[1], b[0] - a[0]); }, turn = (i: number) => { let d = Math.abs(dir(i + n - 1) - dir(i)); if (d > Math.PI) d = 2 * Math.PI - d; return d; };
  let s = 0; for (let i = 1; i < n; i++) if (turn(i) > turn(s)) s = i;
  const v = Array.from({ length: n + 1 }, (_, i) => q[(s + i) % n]), keep = [0, n];
  const split = (a: number, b: number) => {
    const A = v[a], B = v[b], l = dist(A, B) || 1; let w = tol, k = -1;
    for (let i = a + 1; i < b; i++) { const d = l < 2 ? dist(A, v[i]) : Math.abs((B[0] - A[0]) * (v[i][1] - A[1]) - (B[1] - A[1]) * (v[i][0] - A[0])) / l; if (d > w) { w = d; k = i; } }
    if (k > 0) { keep.push(k); split(a, k); split(k, b); }
  };
  split(0, n); keep.sort((a, b) => a - b);
  const o: Line[] = [];
  for (let i = 1; i < keep.length; i++) {
    const A = v[keep[i - 1]], B = v[keep[i]], len = dist(A, B); if (len < 2) continue;
    const tx = (B[0] - A[0]) / len, tz = (B[1] - A[1]) / len; let sag = 0; for (let k = keep[i - 1]; k <= keep[i]; k++) sag = Math.max(sag, (v[k][0] - A[0]) * tz - (v[k][1] - A[1]) * tx);
    o.push({ f: frame(A[0] + tz * sag, A[1] - tx * sag, Math.atan2(-tz, tx)), len });
  }
  return o;
}
export const inBuilding = (b: Building, x: number, z: number) => { const [lx, lz] = toLocal(b.f, x, z); return lx > b.x0 && lx < b.x1 && lz > b.z0 && lz < b.z1; };
const quadOf = (f: Frame, r: Rect): P[] => [toWorld(f, r.x0, r.z0), toWorld(f, r.x1, r.z0), toWorld(f, r.x1, r.z1), toWorld(f, r.x0, r.z1)];
/** Fondo libre desde un punto hacia dentro de la parcela, sin pisar lo ya construido. */
function free(lot: P[], taken: P[][], x: number, z: number, nx: number, nz: number): number {
  if (signed(lot, x + nx * 0.06, z + nz * 0.06) > 0) return 0;
  let best = 200;
  for (const q of [lot, ...taken]) for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], sx = b[0] - a[0], sz = b[1] - a[1], k = nx * sz - nz * sx; if (Math.abs(k) < 1e-9) continue;
    const ax = a[0] - x, az = a[1] - z, t = (ax * sz - az * sx) / k, u = (ax * nz - az * nx) / k; if (t > 0.04 && t < best && u >= -0.001 && u <= 1.001) best = t;
  }
  for (const q of taken) { let c = false; for (let i = 0, j = 3; i < 4; j = i++) if ((q[i][1] > z + nz * 0.1) !== (q[j][1] > z + nz * 0.1) && x + nx * 0.1 < ((q[j][0] - q[i][0]) * (z + nz * 0.1 - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; if (c) return 0; }
  return best;
}

interface Mix { w: [number, number]; d: [number, number]; floors: [number, number]; shop: number; gap: number }
const MIX: Record<string, Mix> = {
  R: { w: [13, 24], d: [12, 16], floors: [2, 5], shop: 0.3, gap: 0.45 }, B: { w: [17, 32], d: [14, 20], floors: [4, 9], shop: 0.8, gap: 0.3 },
  T: { w: [28, 42], d: [22, 30], floors: [11, 20], shop: 1, gap: 0.5 }, S: { w: [38, 60], d: [11, 13], floors: [5, 6], shop: 0, gap: 0.9 }, M: { w: [14, 26], d: [12, 17], floors: [1, 6], shop: 0.45, gap: 0.4 }, H: { w: [26, 40], d: [17, 24], floors: [7, 15], shop: 1, gap: 0.5 }, O: { w: [7, 13], d: [8.5, 12], floors: [1, 3], shop: 0.45, gap: 0.2 },
};
const styles = (t: BlockKind) => (t === 'T' ? [Style.Glass, Style.Glass, Style.Office, Style.Deco] : t === 'R' ? [Style.Brick, Style.Stucco, Style.Stucco, Style.Deco] : t === 'M' ? [Style.Stucco, Style.Stucco, Style.Deco, Style.Concrete] : t === 'H' ? [Style.Stucco, Style.Stucco, Style.Deco] : t === 'S' ? [Style.Concrete, Style.Concrete, Style.Office, Style.Stucco] : t === 'O' ? [Style.Stucco, Style.Stucco, Style.Stucco, Style.Brick] : [Style.Brick, Style.Concrete, Style.Stucco, Style.Office, Style.Deco, Style.Glass]);

export function fillBlock(p: CityPlan, b: Block, rng: Rng) {
  if (b.isle) return isle(p, b);
  if (b.lot.length < 3) return;
  if (b.type === 'P') return park(p, b, rng);
  if (b.type === 'Z') return plaza(p, b);
  if (b.type === 'L') return lot(p, b, rng);
  if (b.type === 'I') return yard(p, b, rng);
  if (b.type === 'C') return church(p, b);
  if (b.type === 'G') return workshop(p, b);
  if (b.type === 'E') { p.greens.push({ q: b.lot, path: false }); return; }
  const m = MIX[b.type] ?? MIX.B, S = styles(b.type), taken: P[][] = [], L = linesOf(b.lot).sort((a, c) => c.len - a.len), before = p.buildings.length; let gaps = 0, climb = false;
  for (const { f, len } of L) {
    const nx = -f.s, nz = -f.c, D: number[] = [], n = Math.floor(len);
    for (let k = 0; k <= n; k++) { const [x, z] = toWorld(f, Math.min(len - 0.05, Math.max(0.05, k)), 0); D.push(free(b.lot, taken, x, z, nx, nz)); }
    const min = b.type === 'O' ? 6 : 8.5; let a = 0;
    while (a < n) {
      while (a < n && D[a] < min) a++;
      let e = a; while (e < n && D[e + 1] >= min) e++;
      let t = a, cut = e - a > 46 && gaps < 2 && rng.chance(m.gap) ? a + Math.floor((e - a) * rng.range(0.35, 0.65)) : -1;
      while (e - t >= m.w[0] * 0.6) {
        if (cut >= 0 && t >= cut) { // paso peatonal al patio
          climb = b.type !== 'T' && b.type !== 'S' && b.type !== 'H' && rng.chance(0.6); const g = climb ? 6 : 4, [ax, az] = toWorld(f, t, -0.5), [bx, bz] = toWorld(f, t + g, -0.5); bollardRow(p, ax, az, bx, bz); gaps++;
          const [sx, sz] = toWorld(f, t + 1.6, -m.d[1] - 2.5); if (D[t + 2] > m.d[1] + 5) p.footSpots.push({ x: sx, z: sz, y: CURB, kind: 'callejón' });
          t += g; cut = -1; continue;
        }
        let w = Math.round(rng.range(m.w[0], m.w[1])), stop = cut >= 0 && cut > t ? cut : e; if (stop - t - w < m.w[0] * 0.75) w = stop - t;
        if (w < m.w[0] * 0.55) { if (stop === cut) { t = cut; continue; } break; }
        let d = rng.range(m.d[0], m.d[1]); for (let k = t; k <= t + w; k++) d = Math.min(d, D[k] - 0.02);
        const r: Rect = { x0: t, x1: t + w, z0: -d, z1: 0 }, q = quadOf(f, r);
        if (d >= min && !taken.some((o) => overlap(o, q, 0.12))) {
          const tall = b.type === 'T' || (!climb && b.type === 'B' && w > 24 && d > 16 && rng.chance(0.16));
          const high = b.town?.tall ?? [9, 16], bd = makeBuilding(p, r, tall ? rng.int(...high) : climb ? rng.int(1, 3) : rng.int(...m.floors), rng.pick(tall ? styles('T') : S), rng, { f, block: b.id, tower: tall, shop: rng.chance(m.shop) }); taken.push(q); if (climb && d > 8.6) addStairs(p, bd, -1, rng); climb = false;
        }
        t += w;
      }
      a = e + 1;
    }
  }
  if (p.buildings.length === before) return plaza(p, b);
  // patio con árboles
  if (b.type !== 'O' && b.type !== 'T' && b.type !== 'H') {
    const box = bounds(b.lot); let q = b.lot; for (const { f } of L) q = clip(q, f.s, f.c, f.x * f.s + f.z * f.c - m.d[1] - 2); if (q.length > 2) {
      p.greens.push({ q, path: false }); const mine: P[] = [];
      for (let k = 0; k < 12; k++) { const x = rng.range(box.x0, box.x1), z = rng.range(box.z0, box.z1); if (signed(q, x, z) > -2 || mine.some((o) => dist(o, [x, z]) < 6)) continue; mine.push([x, z]); p.trees.push({ x, z, r: rng.range(0, 6.28), s: rng.range(0.8, 1.2), y: CURB }); addPole(p, x, z, 0.24, 4); }
    }
  }
}
const bounds = (q: P[]): Rect => ({ x0: Math.min(...q.map((v) => v[0])), x1: Math.max(...q.map((v) => v[0])), z0: Math.min(...q.map((v) => v[1])), z1: Math.max(...q.map((v) => v[1])) });
/** Rectángulo centrado más grande que cabe, girado como el lado más largo. */
function inner(q: P[], margin: number): { f: Frame; hx: number; hz: number } {
  const L = linesOf(q).reduce((a, b) => (b.len > a.len ? b : a)), [cx, cz] = centroid(q), f = frame(cx, cz, L.f.a), ok = (x: number, z: number) => [[1, 1], [1, -1], [-1, -1], [-1, 1], [0, 1], [1, 0], [0, -1], [-1, 0]].every(([a, b]) => signed(q, ...toWorld(f, a * x, b * z)) < -margin);
  let hx = 2, hz = 2; while (ok(hx + 0.5, hz + 0.5)) { hx += 0.5; hz += 0.5; } while (ok(hx + 0.5, hz)) hx += 0.5; while (ok(hx, hz + 0.5)) hz += 0.5; return { f, hx, hz };
}
const ringOf = (x: number, z: number, r: number, n = 28): P[] => Array.from({ length: n }, (_, k): P => { const a = (-k / n) * 2 * Math.PI; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });
function basin(p: CityPlan, x: number, z: number, r: number, obelisk: boolean) {
  p.fountains.push({ x, z, r, obelisk }); const a = r * 1.13, b = r * 0.72;
  addBox(p, { x0: x - a, x1: x + a, z0: z - b, z1: z + b }, 0, 0.75, 'fence'); addBox(p, { x0: x - b, x1: x + b, z0: z - a, z1: z + a }, 0, 0.75, 'fence'); if (obelisk) addPole(p, x, z, 0.9, 9);
}
const bench = (p: CityPlan, x: number, z: number, r: number) => { p.benches.push({ x, z, r, s: 1, y: CURB }); addPole(p, x, z, 0.5, 0.9, 'fence'); };

function park(p: CityPlan, b: Block, rng: Rng) {
  const [cx, cz] = centroid(b.lot), R = -signed(b.lot, cx, cz); if (R < 16) { b.type = 'Z'; return plaza(p, b); } // sin sitio para césped, se queda en plaza
  p.greens.push({ q: b.lot, path: false }); const gates: P[] = [], mine: P[] = [];
  for (const { f, len } of linesOf(b.lot)) {
    const gate = len > 24 ? 3.2 : 0, m = len / 2, T = 0.7;
    for (const [x0, x1] of gate ? [[0, m - gate], [m + gate, len]] : [[0, len]]) { const h = { x0, x1, z0: -T, z1: 0, f }; p.hedges.push(h); addBox(p, h, 0, 1.15, 'fence', f); }
    if (gate) { const A = toWorld(f, m - gate, -0.35), B = toWorld(f, m + gate, -0.35); bollardRow(p, ...A, ...B); gates.push(toWorld(f, m, 0)); }
  }
  const way = (x: number, z: number) => gates.reduce((d, g) => { const l = dist(g, [cx, cz]), t = clamp(((x - cx) * (g[0] - cx) + (z - cz) * (g[1] - cz)) / (l * l), 0, 1); return Math.min(d, Math.hypot(x - cx - (g[0] - cx) * t, z - cz - (g[1] - cz) * t)); }, 1e9);
  for (const g of gates) { const l = dist(g, [cx, cz]), nx = (-(g[1] - cz) / l) * 2.2, nz = ((g[0] - cx) / l) * 2.2; p.greens.push({ q: [[cx - nx, cz - nz], [g[0] - nx, g[1] - nz], [g[0] + nx, g[1] + nz], [cx + nx, cz + nz]], path: true }); }
  p.greens.push({ q: ringOf(cx, cz, 10), path: true }); basin(p, cx, cz, 2.9, false);
  const B = bounds(b.lot); for (let k = 0; k < 46; k++) {
    const x = rng.range(B.x0, B.x1), z = rng.range(B.z0, B.z1); if (signed(b.lot, x, z) > -2.6 || way(x, z) < 3.4 || Math.hypot(x - cx, z - cz) < 12.5 || mine.some((o) => dist(o, [x, z]) < 5)) continue;
    mine.push([x, z]); p.trees.push({ x, z, r: rng.range(0, 6.28), s: rng.range(1, 1.55), y: CURB }); addPole(p, x, z, 0.28, 4);
  }
  for (const g of gates) { const l = dist(g, [cx, cz]), ux = (g[0] - cx) / l, uz = (g[1] - cz) / l, at = (d: number, o: number): P => [cx + ux * d - uz * o, cz + uz * d + ux * o]; for (const s of [-1, 1]) { const q = at(8, s * 3.6); if (l > 20) bench(p, ...q, Math.atan2(cx - q[0], cz - q[1])); } if (l > 22) { const q = at(l * 0.62, 2.9); lamp(p, ...q, Math.atan2(at(l * 0.62, 0)[0] - q[0], at(l * 0.62, 0)[1] - q[1])); } }
  for (let k = 0, n = 0; k < 40 && n < 2; k++) { const x = rng.range(B.x0, B.x1), z = rng.range(B.z0, B.z1); if (signed(b.lot, x, z) < -2 && signed(b.lot, x, z) > -7 && way(x, z) > 5 && !mine.some((o) => dist(o, [x, z]) < 1.6)) { n++; p.footSpots.push({ x, z, y: CURB, kind: 'parque' }); } }
}

function plaza(p: CityPlan, b: Block) {
  const [cx, cz] = centroid(b.lot), R = -signed(b.lot, cx, cz), L = linesOf(b.lot);
  for (const { f, len } of L) { const A = toWorld(f, 0, 0), B = toWorld(f, len, 0); bollardRow(p, ...A, ...B); }
  const big = R > 22; if (R > 9) basin(p, cx, cz, big ? 4.8 : 2.4, big);
  const f = L.length ? L.reduce((a, c) => (c.len > a.len ? c : a)).f : frame(0, 0, 0), g = frame(cx, cz, f.a), ok = (x: number, z: number, m: number) => signed(b.lot, ...toWorld(g, x, z)) < -m;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (const [dx, dz] of [[14, 14], [24, 14], [14, 26], [8.5, 8.5]]) { if (dx === 8.5 && big) continue; if (!ok(dx * sx, dz * sz, 1.6)) continue; const [x, z] = toWorld(g, dx * sx, dz * sz); p.trees.push({ x, z, r: dx + dz, s: big ? 1.15 : 0.95, y: CURB }); addPole(p, x, z, 0.28, 4); }
    const bz = big ? 10 : 5.6, bx = big ? 14 : 6; if (ok(bx * sx, bz * sz, 1)) bench(p, ...toWorld(g, bx * sx, bz * sz), g.a + (sz > 0 ? 0 : Math.PI));
    const [lx, lz] = big ? [9 * sx, 20 * sz] : [10 * sx, 3 * sz]; if (ok(lx, lz, 0.8) && (big || sx === sz)) { const [x, z] = toWorld(g, lx, lz); lamp(p, x, z, Math.atan2(cx - x, cz - z)); }
  }
  for (const [x, z] of b.town?.tiled ? [[7, 9], [-8, -8]] : big ? [[24, 20], [-24, -26]] : []) if (ok(x, z, 1)) { const [wx, wz] = toWorld(g, x, z); p.footSpots.push({ x: wx, z: wz, y: CURB, kind: 'plaza' }); }
}

function lot(p: CityPlan, b: Block, rng: Rng) {
  const { f, hx, hz } = inner(b.lot, 0.4), name = b.town?.lots?.find((n) => p.driftZones.every((z) => z.name !== n)); if (Math.min(hx, hz) < 14 || !name) return b.type === 'L' && Math.min(hx, hz) < 14 ? plaza(p, b) : park(p, b, rng);
  p.driftZones.push({ f, x0: -hx, x1: hx, z0: -hz, z1: hz, name });
  // dos báculos centrales: obstáculos alrededor de los que derrapar
  for (const s of [-1, 1]) { const [x, z] = toWorld(f, s * Math.min(15, hx * 0.45), 0); p.lamps.push({ x, z, r: f.a - (s * Math.PI) / 2, s: 1.25, y: CURB }); addPole(p, x, z, 0.35, 8); }
  const [x, z] = toWorld(f, -hx + 1.5, rng.range(-hz + 4, hz - 4)); p.footSpots.push({ x, z, y: CURB, kind: 'callejón' });
}

/** La iglesia del casco antiguo, mirando a su plaza. */
function church(p: CityPlan, b: Block) {
  const PLAZA = b.town?.set?.find((q) => q.t === 'Z')?.p ?? HOME, { f, hx, hz } = inner(b.lot, 1), a = [0, 1, 2, 3].map((k) => f.a + (k * Math.PI) / 2).sort((u, v) => dist(toWorld(frame(f.x, f.z, u), 0, 20), PLAZA) - dist(toWorld(frame(f.x, f.z, v), 0, 20), PLAZA))[0], odd = Math.abs(Math.sin(a - f.a)) > 0.5, [w, d] = odd ? [hz, hx] : [hx, hz];
  p.churches.push({ f: frame(f.x, f.z, a), s: Math.min(1, w / 9.5, d / 13.5), big: true }); addChurch(p, p.churches[p.churches.length - 1]);
  for (const [u, v] of [[-0.82, 0.8], [-0.82, 0.1], [0.82, -0.3], [0.82, -0.85]]) { const [x, z] = toWorld(frame(f.x, f.z, a), u * w, v * d); if (signed(b.lot, x, z) > -1.2 || p.boxes.slice(-2).some((q) => within(q, x, z, 1.6))) continue; p.trees.push({ x, z, r: u * 9, s: 0.9, y: CURB }); addPole(p, x, z, 0.24, 4); }
}

/** Taller: la nave al fondo de la parcela y el aparcamiento delante. */
function workshop(p: CityPlan, b: Block) {
  const { f, hx, hz } = inner(b.lot, 1), w = Math.min(hx - 1, 27), r: Rect = { x0: -w, x1: w, z0: -hz, z1: -hz + Math.min(17, hz) }, [x, z] = toWorld(f, 0, r.z1 + Math.min(7.5, hz * 0.6));
  p.garages.push({ x, z, f, building: r, h: 7.4, yard: hz - r.z1 }); addBox(p, r, 0, 7.4, 'wall', f);
  const [sx, sz] = toWorld(f, w + 0.6, -hz + 3); if (hx - w > 1) p.footSpots.push({ x: sx, z: sz, y: CURB, kind: 'callejón' });
}

/** Polígono: una nave o dos por parcela, con patio de maniobras delante. */
function yard(p: CityPlan, b: Block, rng: Rng) {
  const { f, hx, hz } = inner(b.lot, 2), n = hx > 34 ? 2 : 1, w = (2 * hx - (n - 1) * 7) / n, front = Math.min(16, hz * 0.55);
  if (Math.min(hx, hz) < 9) return;
  for (let i = 0; i < n; i++) {
    const s: Shed = { f, x0: -hx + i * (w + 7), x1: -hx + i * (w + 7) + w, z0: -hz, z1: hz - front, h: rng.range(7.5, 10.5), tint: rng(), doors: Math.max(2, Math.round(w / 9)) }; p.sheds.push(s); addBox(p, s, 0, s.h, 'wall', f);
    for (let k = 0; k < 2; k++) if (rng.chance(0.55)) { const [x, z] = toWorld(f, rng.range(s.x0 + 3, s.x1 - 3), hz - 3.4); p.parked.push({ x, z, heading: f.a + (rng.chance(0.5) ? 0 : Math.PI) }); }
  }
  const [x, z] = toWorld(f, -hx + 1, hz - 1.5); lamp(p, x, z, f.a + Math.PI / 2); if (n > 1) { const [ax, az] = toWorld(f, -hx + w + 3.5, -hz + 6); p.footSpots.push({ x: ax, z: az, y: CURB, kind: 'callejón' }); }
}

function isle(p: CityPlan, b: Block) {
  const [cx, cz] = centroid(b.kerb), R = -signed(b.kerb, cx, cz), n = Math.round(R / 3.2); p.greens.push({ q: b.lot, path: false });
  basin(p, cx, cz, 3.4, true); for (let k = 0; k < n; k++) { const a = (k / n) * 6.283, x = cx + Math.cos(a) * R * 0.68, z = cz + Math.sin(a) * R * 0.68; p.palms.push({ x, z, r: a * 3, s: 1.05, y: CURB }); addPole(p, x, z, 0.25, 6); }
}

/** Farolas, árboles y mobiliario a lo largo de cada acera. Deja al menos 1,6 m de paso. */
export function furnishSidewalk(p: CityPlan, b: Block, rng: Rng) {
  if (b.isle || b.type === 'D') return;
  const old = b.walk < 3, leafy = !old && (b.type === 'R' || b.type === 'P' || b.type === 'Z' || rng.chance(0.4)), mine: [number, number, number][] = [], S = p.street;
  for (const q of p.footSpots) if (q.x > b.x0 && q.x < b.x1 && q.z > b.z0 && q.z < b.z1) mine.push([q.x, q.z, 1.6]);
  for (const { f, len } of linesOf(b.sharp)) {
    if (len < 14) continue;
    const [mx, mz] = toWorld(f, len / 2, 2), w = p.net.nearest(mx, mz).e.w, clash = (x: number, z: number, r: number) => mine.some((q) => Math.hypot(q[0] - x, q[1] - z) < r + q[2]);
    const put = (list: PropAt[], t: number, off: number, hx: number, hz: number, h: number, s = 1, pole = false) => { const [x, z] = toWorld(f, t, -off); if (clash(x, z, hx)) return false; mine.push([x, z, hx]); list.push({ x, z, r: f.a, s, y: CURB }); pole ? addPole(p, x, z, hz, h) : addTurned(p, x, z, f.a, hx, hz, h); return true; };
    const n = Math.max(1, Math.round((len - 20) / 27)); for (let k = 0; k < n; k++) put(p.lamps, clamp(((k + 0.5) / n) * len, 8, len - 8), old ? 0.45 : 0.75, 0.9, 0.13, 8, 1, true);
    if (old) continue;
    if (w > 18 && len > 40 && rng.chance(0.55)) put(S.shelters, rng.range(14, len - 14), 1.35, 2.1, 0.72, 2.75);
    if (leafy && b.type !== 'L') for (let t = 12; t < len - 11; t += 11.5) put(p.trees, t + 1.5, 0.95, 1.1, 0.2, 4, rng.range(0.72, 0.95), true);
    const odd = (c: number, list: PropAt[], off: number, hx: number, hz: number, h: number) => { if (len > 28 && rng.chance(c)) for (let k = 0; k < 5 && !put(list, rng.range(12, len - 12), off, hx, hz, h); k++); };
    odd(0.55, p.bins, 0.7, 0.3, 0.25, 1); odd(0.35, p.hydrants, 0.6, 0.25, 0.2, 0.8); odd(0.35, S.cabinets, 0.75, 0.6, 0.26, 1.6);
    if (b.type !== 'P') odd(0.45, S.planters, 0.8, 0.8, 0.34, 0.75); odd(0.25, S.racks, 0.85, 0.75, 0.36, 0.95);
  }
}

/** Aceras del borde de la ciudad y paseo marítimo. */
export function outerWalks(p: CityPlan, rng: Rng) {
  const { net } = p, q = { x: 0, z: 0, hx: 0, hz: 1, y: 0 };
  const clear = (x: number, z: number, m = 1.2) => net.close(x, z).every((id) => { const e = net.edges[id]; return e.kind === 'calle' || e.kind === 'avenida' || distTo(e, x, z) > e.w / 2 + m; }), isDock = (x: number, z: number) => p.blocks.some((b) => b.type === 'D' && signed(b.kerb, x, z) < 1);
  for (const e of net.edges) if (e.out) {
    // donde se tocan dos ciudades, la acera de una no puede pisar las calles de la otra
    net.at(e, e.len / 2, 0, q); const gap = p.towns.map((t) => signed(t, q.x, q.z)), other = p.towns.filter((t, i) => gap[i] > Math.min(...gap) && gap[i] < 160), free = (v: P) => other.every((t) => signed(t, ...v) > 0.5);
    // sobre la arena, el paseo queda abierto; donde rompe el mar, lleva muro y pretil
    net.at(e, e.len / 2, e.out.side * (e.w / 2 + e.out.w + 6), q); const front = e.out.w > 6, sea = front && p.land.coast(q.x, q.z) < 12, n = Math.max(2, Math.round(e.len / 5)), h = e.w / 2, W: { i: P; o: P; ok: boolean; hx: number; hz: number }[] = [];
    for (let k = 0; k <= n; k++) { net.at(e, (e.len * k) / n, 0, q); const at = (d: number): P => [q.x - q.hz * d * e.out!.side, q.z + q.hx * d * e.out!.side]; const i = at(h), o = at(h + e.out.w), m = at(h + e.out.w * 0.4); W.push({ i, o, ok: clear(...m) && clear(...i) && clear(...o) && free(m) && free(i) && free(o), hx: q.hx, hz: q.hz }); }
    const good = (k: number) => k >= 0 && k < n && W[k].ok && W[k + 1].ok;
    for (let k = 0; k < n; k++) if (good(k)) p.walks.push({ a: W[k].i, b: W[k + 1].i, c: W[k + 1].o, d: W[k].o, sea, end0: !good(k - 1), end1: !good(k + 1) });
    const at = (k: number, d: number): P => { const v = W[k], t = d / e.out!.w; return [v.i[0] + (v.o[0] - v.i[0]) * t, v.i[1] + (v.o[1] - v.i[1]) * t]; };
    for (let k = 1; k < n; k++) if (good(k) && good(k - 1)) {
      const v = W[k], face = Math.atan2(v.i[0] - v.o[0], v.i[1] - v.o[1]), id = k + e.id * 3;
      if (id % 7 === 0) lamp(p, ...at(k, 0.8), face);
      if (front && id % 3 === 1) { const a = at(k, 4.2); p.palms.push({ x: a[0], z: a[1], r: rng.range(0, 6.28), s: rng.range(0.9, 1.2), y: CURB }); addPole(p, ...a, 0.25, 6); }
      if (front && id % 5 === 2) bench(p, ...at(k, 8.6), face + Math.PI);
      if (front && (k === 6 || k === n - 6)) { const a = at(k, 9.4); p.footSpots.push({ x: a[0], z: a[1], y: CURB, kind: 'paseo' }); }
      if (!front && id % 5 === 3 && !isDock(...at(k, 5))) { const a = at(k, 3); p.trees.push({ x: a[0], z: a[1], r: rng.range(0, 6), s: 0.95, y: CURB }); addPole(p, ...a, 0.2, 4); }
    }
  }
  joinWalks(p);
  // el pretil del paseo cierra el paso al mar
  for (const { c: B, d: A, sea } of p.walks) if (sea) { addBox(p, { x0: 0, x1: dist(A, B), z0: -0.45, z1: 0.6 }, 0, 30, 'fence', frame(A[0], A[1], Math.atan2(-(B[1] - A[1]), B[0] - A[0]))); p.boxes[p.boxes.length - 1].ghost = true; }
  // farolas de las carreteras de fuera
  for (const e of net.edges) if (!e.out && (e.kind === 'ronda' || e.kind === 'barrio' || e.kind === 'carretera')) {
    const step = e.kind === 'ronda' ? 42 : 38; for (let s = step / 2, k = e.id; s < e.len - 6; s += step, k++) { const sd = k % 2 ? 1 : -1; net.at(e, s, sd * (e.w / 2 + 0.9), q); if (!p.lit.some((r) => q.x > r.x0 && q.x < r.x1 && q.z > r.z0 && q.z < r.z1) || (e.kind !== 'barrio' && p.towns.every((t) => signed(t, q.x, q.z) > 130)) || p.towns.some((t) => signed(t, q.x, q.z) < 6) || !clear(q.x, q.z, 0.6)) continue; lamp(p, q.x, q.z, Math.atan2(sd * q.hz, -sd * q.hx), q.y ?? 0); }
  }
}
/** Donde dos aceras de fuera se encuentran en ángulo quedaba una cuña abierta: sus esquinas se llevan al mismo punto. */
function joinWalks(p: CityPlan) {
  const W = p.walks, ends = W.flatMap((w) => [...(w.end0 ? [{ w, k: 0 as const, i: w.a, o: w.d }] : []), ...(w.end1 ? [{ w, k: 1 as const, i: w.b, o: w.c }] : [])]), done = new Set<unknown>();
  for (const A of ends) {
    if (done.has(A)) continue; let B: (typeof ends)[0] | null = null, best = 3;
    for (const q of ends) if (q.w !== A.w && !done.has(q) && dist(A.i, q.i) < best) { best = dist(A.i, q.i); B = q; }
    if (!B) continue; const a = dist(A.i, A.o), b = dist(B.i, B.o), same = Math.abs(a - b) < 1; if (same && dist(A.o, B.o) > 4.5) continue;
    // si se pisan (esquina hacia dentro), no hay hueco que cerrar
    const ux = (A.o[0] - A.i[0]) / a, uz = (A.o[1] - A.i[1]) / a, inward = A.k ? [A.w.a[0] - A.i[0], A.w.a[1] - A.i[1]] : [A.w.b[0] - A.i[0], A.w.b[1] - A.i[1]], m = Math.min(a, b), tip: P = [B.i[0] + ((B.o[0] - B.i[0]) / b) * m, B.i[1] + ((B.o[1] - B.i[1]) / b) * m];
    if ((tip[0] - A.i[0] - ux * m) * inward[0] + (tip[1] - A.i[1] - uz * m) * inward[1] > 0) continue;
    const mid = (u: P, v: P): P => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2], i = mid(A.i, B.i), wide = a > b ? A : B, o = same ? mid(A.o, B.o) : ([i[0] + ((wide.o[0] - i[0]) * m) / Math.max(a, b), i[1] + ((wide.o[1] - i[1]) * m) / Math.max(a, b)] as P);
    for (const q of [A, B]) { const out = same || q !== wide ? o : q.o; if (q.k) { q.w.b = i; q.w.c = out; if (same || q !== wide) q.w.end1 = false; } else { q.w.a = i; q.w.d = out; if (same || q !== wide) q.w.end0 = false; } done.add(q); }
  }
}
function distTo(e: Edge, x: number, z: number) { let d = 1e9; for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); d = Math.min(d, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t)); } return d; }

export function parkCars(p: CityPlan, rng: Rng) {
  const q = { x: 0, z: 0, hx: 0, hz: 1 };
  for (const e of p.net.edges) if (e.parking) for (const side of [-1, 1]) {
    if (e.out && e.out.side === side) continue;
    for (let s = e.sa + 11; s < e.len - e.sb - 11; s += 6.4) if (rng.chance(0.27)) { p.net.at(e, s + rng.range(-0.3, 0.3), side * (e.w / 2 - 1.25), q); p.parked.push({ x: q.x, z: q.z, heading: Math.atan2(q.hx * side, q.hz * side) }); }
  }
}
