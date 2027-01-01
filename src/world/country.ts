/** Lo que hay fuera de las ciudades: selva, campos, granjas, quitamiedos, mina, embarcaderos, humedales y faros. Solo datos. */
import { makeRng, smoothstep, type Rng } from '../core/util';
import type { Shed } from './fill';
import { fbm, frame, hash, signed, toWorld, type Frame } from './geo';
import { STEP } from './land';
import { PADS, FIELDS, LIGHTS, PIERS, PLACES, QUARRY, LINES } from './map';
import { isHilly, isOut, type Edge } from './network';
import { type CityPlan, type PropAt } from './plan';
import { biome, cliffs, dune, marsh, mesa, quarryAt, SEA, waterAt, type Biome } from './relief';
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
  lights: { x: number; z: number; y: number }[]; scopes: PropAt[];
}
export const emptyWild = (): Wild => ({ pines: [], rocks: [], bushes: [], reeds: [], mangroves: [], guards: [], fields: [], crops: { trigo: [], girasol: [], surcos: [], vid: [], pasto: [] }, hay: [], piers: [], signs: [], lights: [], scopes: [] });

const box = (p: CityPlan, x: number, z: number, r: number, y0: number, y1: number, kind: 'pole' | 'fence' = 'pole') => p.boxes.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, y0, y1, kind });
const S = { x: 0, z: 0, hx: 0, hz: 1, y: 0, up: 0 };

export function country(p: CityPlan) {
  const rng = makeRng(41);
  quarry(p); guards(p); lighthouses(p); summits(p);
  farms(p, rng); forest(p); signs(p);
}

/** Cuánto bosque cerrado hay en un punto, de 0 a 1. */
export function wooded(x: number, z: number, h: number, b: Biome = biome(x, z)): number {
  const c = b.coast * smoothstep(0.25, 0.45, fbm(x / 330 + 3, z / 330 + 7) + 0.2 * b.coast), w = Math.max(b.rain, c);
  return w < 0.02 ? 0 : w * (1 - smoothstep(190, 262, h)) * (1 - mesa(x, z)) * (1 - dune(x, z).k);
}
const slope = (p: CityPlan, x: number, z: number) => { const L = p.land; return Math.hypot(L.height(x + STEP / 2, z) - L.height(x - STEP / 2, z), L.height(x, z + STEP / 2) - L.height(x, z - STEP / 2)) / STEP; };

function forest(p: CityPlan) {
  const L = p.land, W = p.wild, G = 9.2; let k = 0;
  const houses = new Set<number>(); for (const h of p.out.houses) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) houses.add((Math.floor(h.x / 16) + i) * 4096 + Math.floor(h.z / 16) + j);
  const inField = (x: number, z: number) => W.fields.some((q) => { const dx = x - q.f.x, dz = z - q.f.z; return Math.abs(dx * q.f.c - dz * q.f.s) < q.w / 2 + 5 && Math.abs(dx * q.f.s + dz * q.f.c) < q.d / 2 + 5; });
  for (let gx = -40; gx < 5190; gx += G) for (let gz = -40; gz < 4760; gz += G) {
    k++; const r1 = hash(k, 1), r2 = hash(k, 2), r3 = hash(k, 3), x = gx + (r1 - 0.5) * G * 0.95, z = gz + (r2 - 0.5) * G * 0.95, sea = L.coast(x, z); if (sea < 14) continue;
    const road = L.fromRoad(x, z); if (road < 5.5 || L.inTown(x, z)) continue; const shore = L.water(x, z); if (shore < 5) continue;
    const y = L.height(x, z), wet = marsh(x, z), sand = dune(x, z), at = (s: number, d = 0) => ({ x, z, r: r1 * 6.28, s, y: y - d }); let n = 0;
    if (sand.k > 0.25) { if (sand.k < 0.7 && r3 > 0.94 && y > SEA + 0.4 && road > 7) W.bushes.push(at(0.5 + r2 * 0.5, 0.4)); continue; }
    if (wet > 0.4) { // humedal: juncos en la orilla y palmerales en lo seco
      if (y < SEA + 0.5) { if (y > SEA - 0.5 && r3 > 0.6) W.reeds.push(at(0.8 + r2 * 0.8, 0.05)); } else if (r3 > 0.965 && road > 7) { p.palms.push(at(0.8 + r2 * 0.5, 0.05)); box(p, x, z, 0.25, y - 1, y + 5); } else if (r3 > 0.93 && road > 7) { p.trees.push(at(0.8 + r2 * 0.6, 0.12)); box(p, x, z, 0.27, y - 1, y + 5); } continue;
    }
    const b = biome(x, z), d = wooded(x, z, y, b);
    if (sea < (cliffs(x, z) > 0.5 ? 20 : 46)) { if (sea > 30 && r3 > 0.9 && road > 7 && z < 3960 && p.palms.every((q) => Math.abs(q.x - x) > 7 || Math.abs(q.z - z) > 7) && !p.towns.some((t) => signed(t, x, z) < 20)) { p.palms.push(at(0.85 + r2 * 0.5, 0.05)); box(p, x, z, 0.25, y - 1, y + 5); } continue; } // cocoteros
    // selva cerrada junto a la carretera, más clara donde solo se ve de lejos; en el resto, arboledas y pies sueltos
    const deep = 1 - 0.5 * smoothstep(50, 190, road), loose = Math.max(0, fbm(x / 120 + 3, z / 120 + 7, 3) - 0.5) * 2.2 * (1 - 0.75 * b.pampa) * (1 - 0.6 * b.dry), want = Math.max(d * 0.84 * deep, loose * (road > 26 ? 1 : 0.15), 0.006);
    if (r3 > want) { if (r3 > 0.94 + 0.03 * b.pampa && road > 7) n = 1; else if (r3 > 0.9 - 0.16 * b.dry && road > 7 && b.pampa < 0.5) n = 2; else continue; }
    if (houses.has(Math.floor(x / 16) * 4096 + Math.floor(z / 16)) || PADS.some(([a, c, r]) => Math.abs(a - x) < r && Math.abs(c - z) < r && Math.hypot(a - x, c - z) < r) || p.towns.some((t) => signed(t, x, z) < 20) || quarryAt(x, z) < 1.12 || inField(x, z)) continue;
    const sl = slope(p, x, z), m = mesa(x, z);
    if (n === 2) { if (sl < 1 && y < 255) W.bushes.push(at(0.6 + r2 * (b.dry > 0.4 ? 0.7 : 1.1), 0.45)); continue; } // matorral, sin colisión
    if (n || sl > 0.95 || y > 268 || (m > 0.5 && r2 > 0.3)) { if ((sl > 0.55 || y > 200 || m > 0.3 || r1 < 0.1) && r2 < 0.5) { const s = 0.5 + r1 * 1.7; W.rocks.push({ x, z, r: r2 * 12.6, s, y: y - 0.25 * s }); box(p, x, z, 0.85 * s, y - 1, y + 0.95 * s, 'fence'); } else if (sl < 0.9 && y < 262) W.bushes.push(at(0.9 + r2, 0.45)); continue; }
    // palmeras de açaí entre los árboles de la selva; araucarias en la sierra gaucha
    if (b.rain > 0.4 && hash(k, 5) < 0.13) { p.palms.push(at(0.9 + r2 * 0.7, 0.1)); box(p, x, z, 0.25, y - 1, y + 5); continue; }
    const pine = z > 3900 && b.coast > 0.25 && hash(k, 4) < 0.55, s = pine ? 0.9 + r2 * 0.75 : b.rain > 0.5 ? 1.15 + r2 * 0.95 : b.coast > 0.4 ? 1 + r2 * 0.8 : 0.7 + r2 * 0.55; (pine ? W.pines : p.trees).push({ ...at(s), y: y - 0.12 - sl * 0.25 }); box(p, x, z, pine ? 0.24 : 0.27, y - 1, y + 5);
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
  for (const [x, z, a, w, l, h] of [[QUARRY.x - 34, QUARRY.z - 6, 1.35, 3.4, 13, 2.7], [QUARRY.x + 34, QUARRY.z + 8, -1.75, 3.4, 13, 2.7], [QUARRY.x + 4, QUARRY.z - 26, 0.1, 2.6, 8, 1.5]] as const) {
    const c = Math.cos(a), s = Math.sin(a), y = L.height(x, z) - 0.05; L.kicks.push({ x, z, c, s, w, l, h, y });
    const f = frame(x + s * (l - 0.15), z + c * (l - 0.15), a); p.boxes.push({ x0: -w, x1: w, z0: -0.12, z1: 0.12, y0: y - 1, y1: y + h - 0.45, kind: 'fence', f });
  }
}

function pier(p: CityPlan, x: number, z: number, a: number, w: number, l: number, y: number) {
  const f = frame(x, z, a); p.wild.piers.push({ f, w, l, y }); p.land.piers.push({ x, z, c: f.c, s: f.s, w: w / 2, l }); p.boxes.push({ x0: -w / 2, x1: w / 2, z0: 0, z1: l, y0: y - 0.25, y1: y, kind: 'fence', f });
}
/** Embarcaderos de tablas: salen de la orilla más próxima a cada punto, hacia el agua, con alguna lancha amarrada. */
export function seaPiers(p: CityPlan) {
  const L = p.land; for (const [x0, z0, l, sea] of PIERS) {
    const d = sea ? L.coast : L.water; let x = x0, z = z0, a = 0;
    for (let k = 0; k < 60; k++) { const q = d(x, z), gx = d(x + 4, z) - d(x - 4, z), gz = d(x, z + 4) - d(x, z - 4), g = Math.hypot(gx, gz) || 1; a = Math.atan2(-gx / g, -gz / g); if (Math.abs(q - 3.5) < 0.4) break; x -= (gx / g) * (q - 3.5) * 0.7; z -= (gz / g) * (q - 3.5) * 0.7; }
    const level = sea ? SEA : waterAt(x + Math.sin(a) * 8, z + Math.cos(a) * 8).y, Y = level + 1.15, f = frame(x, z, a); pier(p, x, z, a, 2.6, l, Y); pier(p, ...toWorld(f, -6, l - 1.1), a + Math.PI / 2, 2.2, 12, Y);
    const [ex, ez] = toWorld(f, 0, l - 3); p.footSpots.push({ x: ex, z: ez, y: Y, kind: 'paseo' });
    for (let s = 14, n = 0; s < l - 6; s += 9) for (const e of [-1, 1]) if (hash(x0 + n++, s) > 0.45) { const [bx, bz] = toWorld(f, e * 3.4, s); p.launches.push({ x: bx, z: bz, r: a + (e > 0 ? 0 : Math.PI), s: 0.8 + hash(n, s) * 0.2, y: level }); }
  }
}
function lighthouses(p: CityPlan) { for (const [x, z] of LIGHTS) { const y = p.land.height(x, z); p.wild.lights.push({ x, z, y }); box(p, x, z, 3.1, y - 3, y + 26, 'fence'); } }
/** Prismáticos al final de las carreteras que suben a un mirador. */
function summits(p: CityPlan) {
  for (const e of p.net.edges) if (LINES[e.line]?.bare && LINES[e.line].shut && e.kind === 'carretera' && p.net.nodes[e.b].es.length === 1) {
    p.net.at(e, e.len - 1, 0, S); const { x, z, hx, hz } = S; for (const s of [-1, 1]) { const sx = x + hx * 3 - hz * s * 3, sz = z + hz * 3 + hx * s * 3, y = p.land.ground(sx, sz); p.wild.scopes.push({ x: sx, z: sz, r: Math.atan2(hx, hz), s: 1, y }); box(p, sx, sz, 0.2, y - 1, y + 1.4); }
    p.footSpots.push({ x: x + hx * 4.5, z: z + hz * 4.5, y: p.land.ground(x + hx * 4.5, z + hz * 4.5), kind: 'paseo' });
  }
}

/** Campos de cultivo por comarcas, cada una con su granja. */
function farms(p: CityPlan, rng: Rng) {
  const L = p.land, W = p.wild, h2 = hash;
  // la granja, en el sitio despejado junto a una carretera más próximo al punto del plano
  const FARMS = FIELDS.map(({ farm: [x, z] }): [number, number, number] => { for (let r = 0; r < 260; r += 10) for (let k = 0; k < Math.max(1, r / 6); k++) { const a = (k * 37.7) / Math.max(1, r / 6), u = x + Math.cos(a) * r, v = z + Math.sin(a) * r, d = L.fromRoad(u, v); if (d < 24 || d > 46 || L.fromRoad(u + 34, v) < 16 || L.water(u, v) < 60 || L.coast(u, v) < 90 || slope(p, u, v) > 0.12 || p.towns.some((t) => signed(t, u, v) < 60) || p.out.houses.some((h) => Math.hypot(h.x - u, h.z - v) < 60)) continue; return [u, v, 0.1]; } return [x, z, 0.1]; });
  for (const F of FIELDS) for (let a = F.x0; a < F.x1; a += 118) for (let b = F.z0; b < F.z1; b += 92) {
    const x = a + h2(a, b) * 14, z = b + h2(b, a) * 10, w = 100 - h2(b, a + 1) * 16, d = 76 - h2(a, b + 5) * 12, f = frame(x, z, 0.06); if (h2(a + 3, b) < 0.18) continue; const hits = (x: number, z: number, m: number) => { const dx = x - f.x, dz = z - f.z; return Math.abs(dx * f.c - dz * f.s) < w / 2 + m && Math.abs(dx * f.s + dz * f.c) < d / 2 + m; };
    if (p.towns.some((t) => signed(t, x, z) < 64) || p.out.houses.some((h) => hits(h.x, h.z, 13)) || FARMS.some(([u, v]) => hits(u, v, 30)) || PADS.some(([u, v, r]) => hits(u, v, r)) || L.coast(x, z) < 110 || marsh(x, z) > 0.1 || L.water(x, z) < 62) continue;
    let ok = true, lo = 1e9, hi = -1e9; for (let u = -1; u <= 1 && ok; u += 0.25) for (let v = -1; v <= 1; v += 0.25) { const [qx, qz] = toWorld(f, (u * w) / 2, (v * d) / 2), y = L.height(qx, qz); lo = Math.min(lo, y); hi = Math.max(hi, y); if (L.fromRoad(qx, qz) < 7) { ok = false; break; } } if (!ok || hi - lo > 14) continue;
    const crop = F.crops[Math.floor(h2(a, b + 9) * F.crops.length)]; W.fields.push({ f, w, d, crop }); if (crop === 'surcos') continue;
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

/** Una señal con su nombre en cada carretera que entra en un sitio del plano, y los carteles grandes de la autopista. */
function signs(p: CityPlan) {
  const put = (e: Edge, s: number, dir: 1 | -1, text: string, sub: string, big: boolean) => {
    p.net.at(e, s, 0, S); const hx = S.hx * dir, hz = S.hz * dir, o = e.w / 2 + (big ? 3.4 : 2.2), x = S.x - hz * o, z = S.z + hx * o, y = p.land.height(x, z), f = frame(x, z, Math.atan2(-hx, -hz)); if (Math.abs(y - (S.y ?? 0)) > 3 || p.wild.signs.some((q) => Math.hypot(q.f.x - x, q.f.z - z) < 30)) return;
    p.wild.signs.push({ f, y, text, sub, big }); for (const u of big ? [-2.2, 2.2] : [0]) { const [qx, qz] = toWorld(f, u, 0); box(p, qx, qz, 0.1, y - 1, y + 4.5); }
  };
  for (const e of p.net.edges) {
    const name = LINES[e.line]?.name; if (!name || !isOut(e) || e.len < 60) continue; const big = e.kind === 'autopista', inn = (q: (typeof PLACES)[number], s: number) => { p.net.at(e, s, 0, S); return ((S.x - q.x) / (q.rx * 1.06)) ** 2 + ((S.z - q.z) / (q.rz * 1.06)) ** 2 < 1; };
    for (const q of PLACES) if (q.big && Math.min(q.rx, q.rz) < 330) for (let s = 8, was = inn(q, 0); s <= e.len; s += 8) { const now = inn(q, s); if (now !== was) put(e, Math.max(20, Math.min(e.len - 20, now ? s - 14 : s + 6)), now ? 1 : -1, q.name, name, big); was = now; }
  }
}
