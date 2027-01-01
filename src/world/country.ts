/** Lo que hay fuera de las ciudades: bosques, campos, granjas, quitamiedos, cantera, embarcadero, manglar y faro. Solo datos. */
import { makeRng, smoothstep, type Rng } from '../core/util';
import type { Shed } from './fill';
import { dist, fbm, frame, hash, signed, toWorld, type Frame, type P } from './geo';
import { STEP } from './land';
import { COVE, LAKE, onCove, QUARRY } from './map';
import { isHilly, isOut, type Edge } from './network';
import { lamp, type CityPlan, type PropAt } from './plan';
import { cliffs, lakeDist, marsh, quarryAt, SEA } from './relief';
import type { House } from './suburbs';

type V3 = [number, number, number];
export type Crop = 'trigo' | 'girasol' | 'surcos' | 'vid' | 'pasto';
export interface Field { f: Frame; w: number; d: number; crop: Crop }
/** Tramo de quitamiedos, pretil o mediana entre dos puntos a cota de calzada. */
export interface Guard { a: V3; b: V3; kind: 'valla' | 'pretil' | 'mediana' }
export interface Wild {
  pines: PropAt[]; rocks: PropAt[]; bushes: PropAt[]; reeds: PropAt[]; mangroves: PropAt[];
  guards: Guard[]; fields: Field[]; crops: Record<Crop, PropAt[]>; hay: PropAt[];
  /** Tablas sobre pilotes: marco en su arranque, ancho, largo y altura. */
  piers: { f: Frame; w: number; l: number; y: number; /** Con barandilla a los lados y al final. */ rail?: boolean }[];
  signs: { f: Frame; y: number; text: string; sub: string; big: boolean }[];
  light: { x: number; z: number; y: number }; scopes: PropAt[];
}
export const emptyWild = (): Wild => ({ pines: [], rocks: [], bushes: [], reeds: [], mangroves: [], guards: [], fields: [], crops: { trigo: [], girasol: [], surcos: [], vid: [], pasto: [] }, hay: [], piers: [], signs: [], light: { x: 0, z: 0, y: 0 }, scopes: [] });

const box = (p: CityPlan, x: number, z: number, r: number, y0: number, y1: number, kind: 'pole' | 'fence' = 'pole') => p.boxes.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, y0, y1, kind });
const S = { x: 0, z: 0, hx: 0, hz: 1, y: 0, up: 0 };

export function country(p: CityPlan) {
  const rng = makeRng(41);
  quarry(p); guards(p); lake(p); mangrove(p); lighthouse(p); summit(p);
  farms(p, rng); forest(p); signs(p);
}

/** Cuánto bosque hay en un punto, de 0 a 1, según el plano aprobado. */
export function wooded(x: number, z: number, h: number): number {
  const o = (cx: number, cz: number, rx: number, rz: number, a: number) => smoothstep(1, a, Math.hypot((x - cx) / rx, (z - cz) / rz));
  const w = Math.max(o(560, -900, 720, 560, 0.45), o(1750, -800, 1150, 620, 0.5), o(3150, -780, 620, 480, 0.5), o(820, 760, 620, 300, 0.45), o(2250, 720, 420, 300, 0.5));
  return w * smoothstep(0.3, 0.5, fbm(x / 330 + 3, z / 330 + 7) + 0.12 * w) * (1 - smoothstep(190, 262, h));
}
const slope = (p: CityPlan, x: number, z: number) => { const L = p.land; return Math.hypot(L.height(x + STEP / 2, z) - L.height(x - STEP / 2, z), L.height(x, z + STEP / 2) - L.height(x, z - STEP / 2)) / STEP; };

function forest(p: CityPlan) {
  const L = p.land, W = p.wild, G = 9.2; let k = 0;
  const houses = new Set<number>(); for (const h of p.out.houses) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) houses.add((Math.floor(h.x / 16) + i) * 4096 + Math.floor(h.z / 16) + j);
  const inField = (x: number, z: number) => W.fields.some((q) => { const dx = x - q.f.x, dz = z - q.f.z; return Math.abs(dx * q.f.c - dz * q.f.s) < q.w / 2 + 5 && Math.abs(dx * q.f.s + dz * q.f.c) < q.d / 2 + 5; });
  for (let gx = -560; gx < 4260; gx += G) for (let gz = -1620; gz < 1440; gz += G) {
    k++; const r1 = hash(k, 1), r2 = hash(k, 2), r3 = hash(k, 3), x = gx + (r1 - 0.5) * G * 0.95, z = gz + (r2 - 0.5) * G * 0.95, sea = L.coast(x, z); if (sea < 14) continue;
    const road = L.fromRoad(x, z); if (road < 5.5) continue; if (L.water(x, z) < 5) continue; if (L.inTown(x, z)) continue;
    const y = L.height(x, z), wet = marsh(x, z), d = wooded(x, z, y); let n = 0;
    if (wet > 0.4) { if (y > SEA - 0.6 && r3 < 0.42 * wet && sea > 14) { W.mangroves.push({ x, z, r: r1 * 6.28, s: 0.55 + r2 * 0.45, y: y - 0.1 }); box(p, x, z, 0.3, y - 1, y + 3); } else if (r3 > 0.62) W.reeds.push({ x, z, r: r1 * 6.28, s: 0.8 + r2 * 0.8, y: y - 0.05 }); continue; }
    if (sea < (cliffs(z) > 0.5 ? 20 : 54)) continue;
    // fuera del bosque quedan arboledas y pies sueltos
    const loose = Math.max(0, fbm(x / 120 + 3, z / 120 + 7, 3) - 0.5) * 2.2, want = Math.max(d * 0.86, loose * (road > 26 ? 1 : 0.15), 0.006); if (r3 > want) { if (r3 > 0.93 && road > 7) n = 1; else if (r3 > 0.74 && y > 22 && road > 7) n = 2; else continue; }
    if (p.towns.some((t) => signed(t, x, z) < 20)) continue; if (houses.has(Math.floor(x / 16) * 4096 + Math.floor(z / 16))) continue;
    if (onCove(x, z) || quarryAt(x, z) < 1.12 || (x > 1100 && x < 2560 && inField(x, z))) continue;
    const sl = slope(p, x, z);
    if (n === 2) { if (sl > 0.16 && sl < 1 && y < 255) W.bushes.push({ x, z, r: r1 * 6.28, s: 0.6 + r2 * 1.1, y: y - 0.45 }); continue; } // matorral de ladera, sin colisión
    if (n || sl > 0.95 || y > 268) { if ((sl > 0.55 || y > 200 || r1 < 0.1) && r2 < 0.5) { const s = 0.5 + r1 * 1.7; W.rocks.push({ x, z, r: r2 * 12.6, s, y: y - 0.25 * s }); box(p, x, z, 0.62 * s, y - 1, y + 0.85 * s, 'fence'); } else if (sl < 0.9 && y < 262) W.bushes.push({ x, z, r: r1 * 6.28, s: 0.9 + r2, y: y - 0.45 }); continue; }
    const pine = smoothstep(26, 90, y) * 0.9 + cliffs(z) * 0.5 > hash(k, 4), s = pine ? 0.85 + r2 * 0.75 : 0.95 + r2 * 0.75; (pine ? W.pines : p.trees).push({ x, z, r: r1 * 6.28, s, y: y - 0.12 - sl * 0.25 }); box(p, x, z, pine ? 0.24 : 0.27, y - 1, y + 5);
  }
}

/** Quitamiedos donde cae el terreno, pretiles en los puentes y mediana en la autopista. */
function guards(p: CityPlan) {
  const L = p.land, W = p.wild, put = (a: V3, b: V3, kind: Guard['kind']) => {
    W.guards.push({ a, b, kind }); const l = Math.hypot(b[0] - a[0], b[2] - a[2]), h = kind === 'valla' ? 0.78 : kind === 'pretil' ? 0.95 : 0.85, t = kind === 'mediana' ? 0.24 : 0.14;
    p.boxes.push({ x0: -0.05, x1: l + 0.05, z0: -t, z1: t, y0: Math.min(a[1], b[1]) - 1.2, y1: Math.max(a[1], b[1]) + h, kind: 'fence', f: frame(a[0], a[2], Math.atan2(-(b[2] - a[2]), b[0] - a[0])) });
  };
  for (const e of p.net.edges) {
    if (!isHilly(e) || e.kind === 'pista') continue; const n = Math.max(2, Math.round(e.len / 8)), at = (k: number, off: number): V3 => { p.net.at(e, (e.len * k) / n, off, S); return [S.x, S.y, S.z]; };
    // la mediana se corta antes del cruce en el que acaba la autopista
    const m0 = p.net.ends(e, e.a) ? e.sa + 7 : 0, m1 = p.net.ends(e, e.b) ? e.len - e.sb - 7 : e.len;
    if (e.kind === 'autopista') for (let k = 0; k < n; k++) if ((e.len * k) / n >= m0 && (e.len * (k + 1)) / n <= m1) put(at(k, 0), at(k + 1, 0), 'mediana');
    for (const sd of [-1, 1]) for (let k = 0; k < n; k++) {
      const m = (e.len * (k + 0.5)) / n, open = m < e.sa + 13 || m > e.len - e.sb - 13, i = e.cum.findIndex((c) => c > m), deck = !!e.deck && (e.deck[i - 1] || e.deck[i]); if (open && !deck) continue;
      const a = at(k, sd * (e.w / 2 - 0.12)), b = at(k + 1, sd * (e.w / 2 - 0.12)), nr = clearOf(p, e, (a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (a[1] + b[1]) / 2); if (!nr) continue; if (deck) { put(a, b, 'pretil'); continue; }
      const far = (q: V3, o: V3) => { const l = Math.hypot(o[0] - q[0], o[2] - q[2]) || 1, nx = (-(o[2] - q[2]) / l) * sd, nz = ((o[0] - q[0]) / l) * sd; return L.height(q[0] + nx * 17, q[2] + nz * 17) - q[1]; }; if (far(a, b) < -3.1 || near(p, e, m, 34)) put(a, b, 'valla');
    }
  }
}
/** ¿Hay un puente a menos de `r` metros siguiendo la carretera? */
const near = (_p: CityPlan, e: Edge, s: number, r: number) => !!e.deck && e.deck.some((d, i) => d && Math.abs(e.cum[i] - s) < r);
/** Que el pretil no caiga dentro de otra calzada a la misma altura (la boca de un ramal). */
function clearOf(p: CityPlan, own: Edge, x: number, z: number, y: number) {
  for (const id of p.net.close(x, z)) if (id !== own.id) { const e = p.net.edges[id]; for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d < e.w / 2 + 0.4 && Math.abs((e.y ? e.y[i - 1] + (e.y[i] - e.y[i - 1]) * t : 0) - y) < 2.5) return false; } }
  return true;
}

function quarry(p: CityPlan) {
  const L = p.land; // saltos en el fondo de la cantera y en las pistas
  for (const [x, z, a, w, l, h] of [[QUARRY.x - 34, QUARRY.z - 6, 1.35, 3.4, 13, 2.7], [QUARRY.x + 34, QUARRY.z + 8, -1.75, 3.4, 13, 2.7], [QUARRY.x + 4, QUARRY.z - 26, 0.1, 2.6, 8, 1.5], [1052, -628, 0.25, 2.8, 10, 1.9], [1330, -610, 2.75, 2.8, 10, 1.9]] as const) {
    const c = Math.cos(a), s = Math.sin(a), y = L.height(x, z) - 0.05; L.kicks.push({ x, z, c, s, w, l, h, y });
    const f = frame(x + s * (l - 0.15), z + c * (l - 0.15), a); p.boxes.push({ x0: -w, x1: w, z0: -0.12, z1: 0.12, y0: y - 1, y1: y + h - 0.45, kind: 'fence', f });
  }
}

function pier(p: CityPlan, x: number, z: number, a: number, w: number, l: number, y: number) {
  const f = frame(x, z, a); p.wild.piers.push({ f, w, l, y }); p.land.piers.push({ x, z, c: f.c, s: f.s, w: w / 2, l }); p.boxes.push({ x0: -w / 2, x1: w / 2, z0: 0, z1: l, y0: y - 0.25, y1: y, kind: 'fence', f });
}
/** El muelle de Playa Mango y los pantalanes del puerto deportivo, con sus barcos. Por el agua no se sale de ellos. */
export function seaPiers(p: CityPlan) {
  const L = p.land, jetty = (x: number, z: number, a: number, w: number, l: number, y: number, rail: boolean) => {
    pier(p, x, z, a, w, l, y); p.wild.piers[p.wild.piers.length - 1].rail = rail; const f = frame(x, z, a), h = w / 2, wet = [...Array(Math.floor(l)).keys()].find((k) => L.coast(...toWorld(f, 0, k)) < 2) ?? l;
    for (const r of [{ x0: -h - 0.3, x1: -h, z0: wet, z1: l }, { x0: h, x1: h + 0.3, z0: wet, z1: l }, { x0: -h, x1: h, z0: l, z1: l + 0.3 }]) p.boxes.push({ ...r, y0: y - 1, y1: 30, kind: 'fence', f, ghost: true }); return f;
  };
  let x = COVE[0] - 318; while (L.coast(x, COVE[1]) > 44) x++;
  const f = jetty(x, COVE[1], Math.PI / 2, 6, 158, 0, true); for (let s = 14; s < 158; s += 24) for (const e of [-1, 1]) { const [lx, lz] = toWorld(f, e * 2.75, s + (e > 0 ? 12 : 0)); lamp(p, lx, lz, f.a - (e * Math.PI) / 2, 0); }
  const [ex, ez] = toWorld(f, 0, 155); p.wild.scopes.push({ x: ex, z: ez, r: f.a, s: 1, y: 0 }); box(p, ex, ez, 0.2, -1, 1.4); p.footSpots.push({ x: ex - 4, z: ez, y: 0, kind: 'paseo' });
  // La Marina y, más pequeño, el embarcadero de pesca de Cala Chica
  for (let k = 0; k < 7; k++) {
    const px = k < 5 ? 3380 + k * 60 : 1100 + k * 92; let z = 1130; while (L.coast(px, z) > 33) z++; const Y = SEA + 1.2, l = 104, g = jetty(px, z, 0, 2.6, l, Y, false); if (k > 4) { const [ex, ez] = toWorld(g, 0, l - 3); p.footSpots.push({ x: ex, z: ez, y: Y, kind: 'paseo' }); }
    for (let s = 48, n = 0; s < l - 4; s += 7.5) for (const e of [-1, 1]) { n++; const r = hash(k * 31 + n, 9); if (r < 0.18) continue; const sail = r > (k < 5 ? 0.55 : 0.85), [bx, bz] = toWorld(g, e * (sail ? 7.3 : 5.9), s), a = e > 0 ? Math.PI / 2 : -Math.PI / 2; (sail ? p.sails : p.launches).push({ x: bx, z: bz, r: a, s: 0.9 + hash(n, k) * 0.2, y: SEA }); }
  }
}
function lake(p: CityPlan) {
  // embarcadero en la orilla sur, junto a la carretera del lago
  const a0 = Math.PI * 0.62; let r = 0.6; const at = (q: number): P => [LAKE.x + Math.cos(a0) * LAKE.rx * q, LAKE.z + Math.sin(a0) * LAKE.rz * q]; while (lakeDist(...at(r)) < 3.5) r += 0.01;
  const [x, z] = at(r), a = Math.atan2(LAKE.x - x, LAKE.z - z), y = LAKE.y + 0.55; pier(p, x, z, a, 2.6, 34, y); const f = frame(x, z, a), [tx, tz] = toWorld(f, 0, 31.5); pier(p, ...toWorld(frame(tx, tz, a), -7, 0), a, 1.8, 9, y); pier(p, ...toWorld(frame(tx, tz, a), 7, 0), a, 1.8, 9, y); pier(p, ...toWorld(frame(tx, tz, a), -8, 0), a + Math.PI / 2, 2.2, 16, y);
  p.footSpots.push({ x: tx, z: tz, y, kind: 'paseo' });
}
function mangrove(p: CityPlan) {
  // pasarelas en zigzag desde la carretera de la costa
  const Y = SEA + 1.35, path: P[] = [[2822, 962], [2816, 1012], [2856, 1052], [2836, 1100], [2790, 1128]]; for (let i = 1; i < path.length; i++) { const a = path[i - 1], b = path[i]; pier(p, a[0], a[1], Math.atan2(b[0] - a[0], b[1] - a[1]), 2, dist(a, b) + 1, Y); }
  p.footSpots.push({ x: 2790, z: 1127, y: Y, kind: 'paseo' });
}
function lighthouse(p: CityPlan) { const x = 4092, z = -578, y = p.land.height(x, z); p.wild.light = { x, z, y }; box(p, x, z, 3.1, y - 3, y + 26, 'fence'); }
/** Aparcamiento y prismáticos al final de la carretera del pico. */
function summit(p: CityPlan) {
  const e = p.net.edges.filter((q) => q.kind === 'carretera' && p.net.nodes[q.b].es.length === 1 && Math.hypot(q.pts[q.pts.length - 1][0] - 1730, q.pts[q.pts.length - 1][1] + 985) < 40)[0]; if (!e) return;
  p.net.at(e, e.len - 1, 0, S); const { x, z, hx, hz, y } = S; for (const s of [-1, 0, 1]) { const sx = x + hx * 3 - hz * s * 3, sz = z + hz * 3 + hx * s * 3; p.wild.scopes.push({ x: sx, z: sz, r: Math.atan2(hx, hz), s: 1, y: p.land.ground(sx, sz) }); box(p, sx, sz, 0.2, y - 1, y + 1.4); }
  p.footSpots.push({ x: x + hx * 4.5, z: z + hz * 4.5, y: p.land.ground(x + hx * 4.5, z + hz * 4.5), kind: 'paseo' });
}

const FARMS = [[1310, 385, 0.9], [1990, 375, 0.35], [1775, 695, 0.35]] as const;
/** Campos de cultivo alrededor de San Telmo, con tres granjas. */
function farms(p: CityPlan, rng: Rng) {
  const L = p.land, W = p.wild, h2 = hash, crops: Crop[] = ['trigo', 'girasol', 'surcos', 'vid', 'trigo', 'pasto'];
  for (let a = 1200; a < 2440; a += 118) for (let b = 140; b < 1060; b += 92) {
    const x = a + h2(a, b) * 14, z = b + h2(b, a) * 10, w = 100 - h2(b, a + 1) * 16, d = 76 - h2(a, b + 5) * 12, f = frame(x, z, 0.06); if (h2(a + 3, b) < 0.18) continue; const hits = (x: number, z: number, m: number) => { const dx = x - f.x, dz = z - f.z; return Math.abs(dx * f.c - dz * f.s) < w / 2 + m && Math.abs(dx * f.s + dz * f.c) < d / 2 + m; };
    if (p.towns.some((t) => signed(t, x, z) < 64) || p.out.houses.some((h) => hits(h.x, h.z, 13)) || FARMS.some(([u, v]) => hits(u, v, 30))) continue;
    let ok = true, lo = 1e9, hi = -1e9; for (let u = -1; u <= 1 && ok; u += 0.25) for (let v = -1; v <= 1; v += 0.25) { const [qx, qz] = toWorld(f, (u * w) / 2, (v * d) / 2), y = L.height(qx, qz); lo = Math.min(lo, y); hi = Math.max(hi, y); if (L.fromRoad(qx, qz) < 7) { ok = false; break; } } if (!ok || hi - lo > 14 || (b > 660 && (wooded(x, z, lo) > 0.2 || L.coast(x, z) < 110))) continue;
    const crop = crops[Math.floor(h2(a, b + 9) * crops.length)]; W.fields.push({ f, w, d, crop }); if (crop === 'surcos') continue;
    if (crop === 'pasto') { for (let k = 0; k < 9; k++) { const [qx, qz] = toWorld(f, rng.range(-w / 2 + 6, w / 2 - 6), rng.range(-d / 2 + 6, d / 2 - 6)), y = L.height(qx, qz); W.hay.push({ x: qx, z: qz, r: rng.range(0, 3), s: 1, y }); box(p, qx, qz, 0.72, y - 0.5, y + 1.4, 'fence'); } continue; }
    const row = crop === 'trigo' ? 1.5 : crop === 'girasol' ? 1.7 : 2.8, st = crop === 'vid' ? 2 : 3; for (let v = -d / 2 + 2; v < d / 2 - 1; v += row) for (let u = -w / 2 + 2; u < w / 2 - 2; u += st) { const [qx, qz] = toWorld(f, u + (crop === 'vid' ? 0 : rng.range(-0.3, 0.3)), v); W.crops[crop].push({ x: qx, z: qz, r: f.a + (crop === 'vid' ? 0 : rng.range(-0.12, 0.12)), s: rng.range(0.88, 1.12), y: L.height(qx, qz) - 0.04 }); }
  }
  // granjas: nave, casa y silo de chapa al lado de una carretera
  for (const [x, z, a] of FARMS) {
    const y = L.height(x, z) + 0.05, f: Frame = { ...frame(x, z, a), y }; const s: Shed = { f, x0: -7, x1: 7, z0: -13, z1: 13, h: 5.6, doors: 2, tint: hash(x, z) } as Shed; p.sheds.push(s); p.boxes.push({ x0: -7, x1: 7, z0: -13, z1: 13, y0: y - 1, y1: y + 6, kind: 'wall', f }); const [qx, qz] = toWorld(f, -9.5, 6); p.footSpots.push({ x: qx, z: qz, y: L.height(qx, qz), kind: 'paseo' });
    const g: Frame = { ...frame(...toWorld(f, 27, 2), a), y: 0 }; g.y = L.height(g.x, g.z) + 0.05; p.houses.push(farmhouse(g, x)); p.boxes.push({ x0: -7, x1: 7, z0: -5, z1: 5, y0: g.y! - 1, y1: g.y! + 5.4, kind: 'wall', f: g }, { x0: 7, x1: 11, z0: -4, z1: 4, y0: g.y! - 1, y1: g.y! + 3, kind: 'wall', f: g });
  }
}
const farmhouse = (f: Frame, k: number): House => ({ f, body: { x0: -7, x1: 7, z0: -5, z1: 5 }, garage: { x0: 7, x1: 11, z0: -4, z1: 4 }, drive: { x0: 7.4, x1: 10.6, z0: 4, z1: 12 }, path: { x0: -0.8, x1: 0.8, z0: 5, z1: 11 }, pool: null, floors: 1, flat: false, tint: hash(k, 3), seed: Math.floor(hash(k, 5) * 200) } as unknown as House);

function signs(p: CityPlan) {
  const put = (x: number, z: number, text: string, sub: string, big = false) => {
    const n = p.net.nearest(x, z, (e) => isOut(e) && e.kind !== 'enlace'); p.net.at(n.e, n.s, 0, S); const t = Math.sign((x - S.x) * -S.hz + (z - S.z) * S.hx) || 1, o = n.e.w / 2 + (big ? 3.4 : 2.2), sx = S.x - S.hz * t * o, sz = S.z + S.hx * t * o, y = p.land.height(sx, sz), a = Math.atan2(-S.hx * t, -S.hz * t); // mira a quien viene por ese lado
    p.wild.signs.push({ f: frame(sx, sz, a), y, text, sub, big }); for (const u of big ? [-2.2, 2.2] : [0]) { const [qx, qz] = toWorld(frame(sx, sz, a), u, 0); box(p, qx, qz, 0.1, y - 1, y + 4.5); }
  };
  put(1370, 60, 'San Telmo', 'Salida · 400 m', true); put(1560, 26, 'I-1  ·  V-2', 'Campos · Costa sur', true); put(2050, 30, 'M-1', 'Sierra · Pico Bunji', true); put(2340, 34, 'Lago Grande', 'V-3 · Las Eras', true); put(2900, 158, 'M-20', 'Costa norte · Faro', true); put(2860, 138, 'Mango Bay', 'Playa · Centro', true); put(3686, -160, 'Mango Bay', 'N-1'); put(3130, 20, 'Palmeral', ''); put(3390, 1036, 'La Marina', 'Puerto deportivo'); put(2760, 498, 'Zona comercial', ''); put(2990, 905, 'Caravanas', ''); put(3170, 300, 'Benji City', 'A-1 · Oeste', true);
  put(2060, 6, 'Benji City', 'A-1 · Oeste', true); put(1580, 22, 'Benji City', 'A-1 · Oeste', true);
  put(1610, -765, 'Mirador del pico', '1 km'); put(3850, -655, 'Faro', '300 m'); put(872, -300, 'Cantera', 'Prohibido el paso'); put(2790, 942, 'Manglar', 'Pasarelas'); put(120, -880, 'Pico Bunji', 'M-1'); put(2800, -222, 'Lago Grande', 'Embarcadero');
  put(1692, 91, 'San Telmo', 'Centro'); put(1300, 352, 'San Telmo', ''); put(1958, 384, 'San Telmo', ''); put(1602, 690, 'San Telmo', ''); put(1530, 755, 'Cala Chica', 'Playa · Embarcadero'); put(1330, 1178, 'Cala Chica', ''); put(1835, 1197, 'Cala Chica', ''); put(2132, 441, 'Las Eras', ''); put(2446, 409, 'Las Eras', ''); put(1830, -775, 'Villa Roca', ''); put(2408, -526, 'Villa Roca', '');
}
