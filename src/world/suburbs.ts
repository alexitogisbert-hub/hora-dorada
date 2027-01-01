/** Fuera del casco: chalés con su parcela, el muelle, cortes de carretera, arboledas y playas. */
import type { Rng } from '../core/util';
import { frame, signed, toWorld, type Frame, type P } from './geo';
import { addBox, addPole, addTurned, CURB, lamp, type CityPlan, type Rect } from './plan';
import { makeBlock } from './town';

/** Chalé: el eje z local mira a su calle. */
export interface House { f: Frame; body: Rect; garage: Rect; floors: number; flat: boolean; tint: number; seed: number; pool: Rect | null; drive: Rect; path: Rect; wall: boolean }
export interface Crane { x: number; z: number; a: number }

export function suburbs(p: CityPlan, rng: Rng) {
  const off = (x: number, z: number) => { const n = p.net.nearest(x, z); return n.d - n.e.w / 2; };
  for (const h of p.out.houses) {
    const f = frame(h.x, h.z, h.a), side = rng.chance(0.5) ? 1 : -1, w = rng.range(9, 11.4), d = rng.range(7.8, 9.6), floors = rng.chance(0.62) ? 2 : 1, x0 = side > 0 ? -9.4 : 9.4 - w, z1 = rng.range(1.5, 3.5);
    const body: Rect = { x0, x1: x0 + w, z0: z1 - d, z1 }, g0 = side > 0 ? body.x1 : body.x0 - 4.2, garage: Rect = { x0: g0, x1: g0 + 4.2, z0: z1 - 6.6, z1: z1 - 0.6 }, road = 13.4;
    const drive: Rect = { x0: garage.x0 + 0.4, x1: garage.x1 - 0.4, z0: garage.z1, z1: road }, px = body.x0 + w * (side > 0 ? 0.32 : 0.68), path: Rect = { x0: px - 0.7, x1: px + 0.7, z0: body.z1, z1: road };
    const pool: Rect | null = rng.chance(0.22) ? { x0: -4, x1: 3.5, z0: -11.6, z1: -8.2 } : null;
    p.houses.push({ f, body, garage, floors, flat: rng.chance(0.24), tint: rng(), seed: rng.int(1, 200), pool, drive, path, wall: rng.chance(0.45) });
    const H = floors * 3.1; addBox(p, body, -1, H, 'wall', f); addBox(p, garage, -1, 2.9, 'wall', f); if (pool) addBox(p, pool, -1, 0.3, 'fence', f);
    // seto o tapia, con hueco para el coche y para la puerta
    const cuts = [[drive.x0 - 0.3, drive.x1 + 0.3], [path.x0 - 0.2, path.x1 + 0.2]].sort((a, b) => a[0] - b[0]), front = 12.2, put = (r: Rect) => { if (r.x1 - r.x0 < 0.3 || r.z1 - r.z0 < 0.3) return; if ([[r.x0, r.z0], [r.x1, r.z1], [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2]].some(([x, z]) => { const [wx, wz] = toWorld(f, x, z); return off(wx, wz) < 0.9 || p.land.fromRoad(wx, wz) > 34; })) return; p.hedges.push({ ...r, f }); addBox(p, r, -1, 1.15, 'fence', f); };
    let x = -10.3; for (const [a, b] of [...cuts, [10.3, 10.3]]) { put({ x0: x, x1: a, z0: front - 0.55, z1: front }); x = b; }
    for (const z of [-10, -3, 4]) put({ x0: -10.3, x1: -9.8, z0: z, z1: z + (z === 4 ? 7.6 : 7) });
    if (rng.chance(0.42)) { const [cx, cz] = toWorld(f, (drive.x0 + drive.x1) / 2, garage.z1 + 4.2); p.parked.push({ x: cx, z: cz, heading: h.a + (rng.chance(0.6) ? Math.PI : 0) }); }
    for (const [tx, tz] of [[side * -7.5, 8.5], [side * 7.6, -8.6], [side * -2, -9.6]] as const) if (rng.chance(0.5) && !(pool && tz < -8 && Math.abs(tx) < 6)) { const [wx, wz] = toWorld(f, tx + rng.range(-0.6, 0.6), tz); if (off(wx, wz) < 2) continue; if (rng.chance(0.2)) p.palms.push({ x: wx, z: wz, r: rng.range(0, 6), s: rng.range(0.75, 1), y: FIELD_Y }); else p.trees.push({ x: wx, z: wz, r: rng.range(0, 6), s: rng.range(0.65, 1), y: FIELD_Y }); addPole(p, wx, wz, 0.22, 4); }
  }
  // cortes de carretera
  for (const e of p.out.ends) if (p.out.bulbs.every(([x, z]) => Math.hypot(x - e.x, z - e.z) > 4)) { addTurned(p, e.x - e.hx * 3, e.z - e.hz * 3, Math.atan2(e.hx, e.hz), e.w / 2 + 1.5, 0.45, 1.3); const b = p.boxes[p.boxes.length - 1], y = p.land.ground(e.x - e.hx * 3, e.z - e.hz * 3); b.y0 += y - 1; b.y1 += y; }
  // caravanas fijas, con su escalón y su sombra
  for (const u of p.out.units) { const f = frame(u.x, u.z, u.a); p.caravans.push({ x: u.x, z: u.z, r: u.a, s: 1, y: FIELD_Y }); addBox(p, { x0: -5.6, x1: 5.6, z0: -2.4, z1: 2.4 }, -1, 3.3, 'wall', f); addBox(p, { x0: -3.6, x1: 0.4, z0: 2.4, z1: 4.4 }, -1, 0.42, 'fence', f); if (u.k % 3) { const [x, z] = toWorld(f, 3.4, 4.2); if (off(x, z) > 1.4) p.parked.push({ x, z, heading: u.a + Math.PI / 2 }); } }
  beach(p, rng);
}
const FIELD_Y = -0.08;

function beach(p: CityPlan, rng: Rng) {
  // Playa Norte y Playa Larga, la cala de Mango Bay y la costa de La Marina
  const L = p.land; for (const [x0, x1, z0, z1, n] of [[-560, 700, -1050, 1200, 9000], [3880, 4330, 170, 800, 5200], [3120, 4280, 960, 1290, 3200]]) for (let k = 0; k < n; k++) {
    const x = rng.range(x0, x1), z = rng.range(z0, z1), d = L.coast(x, z); if (d < 6 || d > 60 || L.inTown(x, z) || L.fromRoad(x, z) < 20 || p.towns.some((t) => signed(t, x, z) < 20)) continue;
    if ((x0 < 0 && z > -330 && z < 230) || L.piers.some((q) => { const dx = x - q.x, dz = z - q.z, f = dx * q.s + dz * q.c; return f > -6 && f < q.l + 2 && Math.abs(dx * q.c - dz * q.s) < q.w + 4; })) continue;
    if (d > 38 ? k % 4 : k % 3 || p.parasols.some((q) => Math.hypot(q.x - x, q.z - z) < 7)) continue;
    if (d > 38) { if (p.palms.some((q) => Math.hypot(q.x - x, q.z - z) < 9)) continue; p.palms.push({ x, z, r: rng.range(0, 6), s: rng.range(0.9, 1.35), y: L.height(x, z) - 0.05 }); addPole(p, x, z, 0.25, 6); }
    else if (d > 13 && d < 32) p.parasols.push({ x, z, r: rng.range(0, 6), s: rng.range(0.9, 1.05), y: L.height(x, z) });
  }
}

/** Muelle de carga entre la ronda del casco antiguo y el mar. */
export function dock(p: CityPlan) {
  const q = { x: 0, z: 0, hx: 0, hz: 1 }, line: P[] = [];
  for (const e of p.net.edges) if (e.out) for (let s = 0; s <= e.len; s += 6) { p.net.at(e, s, e.out.side * (e.w / 2 + e.out.w - 0.05), q); if (q.x < -470 && q.z > 398 && q.z < 552) line.push([q.x, q.z]); }
  if (line.length < 4) return; line.sort((a, b) => a[1] - b[1]);
  const Q = -603, sharp: P[] = [[Q, line[0][1]], ...[[Q, line[line.length - 1][1]] as P], ...line.slice().reverse()], b = makeBlock(p.blocks.length, 'D', sharp, 1); b.kerb = sharp; p.blocks.push(b);
  const a = line[0][1], z1 = line[line.length - 1][1]; addBox(p, { x0: Q - 1, x1: Q + 0.5, z0: a - 6, z1: z1 + 6 }, -4, 0.9, 'fence');
  for (let r = 0; r < 3; r++) for (let k = 0; k < 9; k++) {
    const x = Q + 20 + r * 3.1 + (r === 2 ? 5 : 0), z = a + 12 + k * 13.4; if (z > z1 - 8 || (k % 4 === 3 && r < 2) || signed(b.kerb, x + 1.5, z + 6.5) > -1.5 || signed(b.kerb, x + 1.5, z - 6.5) > -1.5) continue;
    const n = 1 + ((k * 7 + r * 5) % 3); for (let y = 0; y < n; y++) p.containers.push({ x, z, r: 0, s: 1, y: CURB + y * 2.6 }); p.boxes.push({ x0: x - 1.24, x1: x + 1.24, z0: z - 6.1, z1: z + 6.1, y0: 0, y1: CURB + n * 2.6, kind: 'wall' });
  }
  for (const t of [0.3, 0.72]) { const z = a + (z1 - a) * t; p.cranes.push({ x: Q + 8, z, a: 0 }); for (const [dx, dz] of [[-5, -7], [5, -7], [-5, 7], [5, 7]]) p.boxes.push({ x0: Q + 8 + dx - 0.6, x1: Q + 8 + dx + 0.6, z0: z + dz - 0.6, z1: z + dz + 0.6, y0: 0, y1: 20, kind: 'wall' }); }
  for (const t of [0.12, 0.5, 0.9]) lamp(p, Q + 15.6, a + (z1 - a) * t, -Math.PI / 2);
  p.footSpots.push({ x: Q + 14, z: a + (z1 - a) * 0.55, y: CURB, kind: 'callejón' });
}
