/** Paredes ciegas: las que dan a callejones y patios, sin escaparate. Datos puros, compartidos por mallas, decals y props. */
import { makeRng } from '../core/util';
import { CURB, SIDEWALK, type Building, type CityPlan, type PropAt } from './plan';

export interface Blank { ax: number; az: number; bx: number; bz: number; b: Building }
export type Face = [number, number, number, number];
export const isBlank = (p: CityPlan, b: Building, [ax, az, bx, bz]: Face): boolean => {
  if (b.ring) return false;
  const x = (ax + bx) / 2, z = (az + bz) / 2, k = p.blocks.find((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
  if (!k || k.type === 'G') return false;
  return ax === bx ? Math.min(x - k.x0, k.x1 - x) > SIDEWALK + 1 : Math.min(z - k.z0, k.z1 - z) > SIDEWALK + 1;
};
export const facesOf = (b: { x0: number; x1: number; z0: number; z1: number }): Face[] => [[b.x0, b.z1, b.x1, b.z1], [b.x1, b.z0, b.x0, b.z0], [b.x1, b.z1, b.x1, b.z0], [b.x0, b.z0, b.x0, b.z1]];
export const blankFaces = (p: CityPlan): Blank[] => p.buildings.flatMap((b) => facesOf(b).filter((f) => isBlank(p, b, f)).map(([ax, az, bx, bz]) => ({ ax, az, bx, bz, b })));

export interface AlleyProps { doors: PropAt[]; shutters: PropAt[]; lamps: PropAt[]; acs: PropAt[]; dumpsters: PropAt[] }
/** Reparte puertas, persianas, apliques, aparatos de aire y contenedores. Los contenedores chocan (van a `boxes`). */
export function furnishAlleys(p: CityPlan): AlleyProps {
  const rng = makeRng(313), out: AlleyProps = { doors: [], shutters: [], lamps: [], acs: [], dumpsters: [] };
  for (const f of blankFaces(p)) {
    const L = Math.hypot(f.bx - f.ax, f.bz - f.az), tx = (f.bx - f.ax) / L, tz = (f.bz - f.az) / L, nx = -tz, nz = tx, r = Math.atan2(nx, nz), s = f.b.stairs;
    const stairSide = !!s && Math.abs(f.ax - s.wallX) < 0.01 && f.ax === f.bx;
    const touching = p.buildings.some((q) => q !== f.b && q.x0 < f.ax + tx * L / 2 + nx * 1.5 && q.x1 > f.ax + tx * L / 2 + nx * 1.5 && q.z0 < f.az + tz * L / 2 + nz * 1.5 && q.z1 > f.az + tz * L / 2 + nz * 1.5);
    if (touching) continue; // medianera
    const at = (t: number, y: number, o = 0): PropAt => ({ x: f.ax + tx * t + nx * o, z: f.az + tz * t + nz * o, y, r, s: 1 });
    for (let t = 3; t < L - 2; t += 6.5) {
      const k = rng(), z = at(t, 0).z, x = at(t, 0).x;
      if (stairSide && z > s!.z0 - 1.5 && z < s!.z0 + 8) continue;
      if (k < 0.34) { out.doors.push(at(t, CURB)); out.lamps.push(at(t, 3.05)); } else if (k < 0.55) out.shutters.push(at(t, CURB)); else if (k < 0.8 && !stairSide) {
        const c = at(t, CURB, 0.75);
        const near = p.footSpots.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 2.6) || p.bollards.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 2.4) || p.buildings.some((q) => q.stairs && Math.abs(c.x - q.stairs.wallX) < 5.2 && c.z > q.stairs.z0 - 3 && c.z < q.stairs.z0 + 9);
        if (!near) { out.dumpsters.push(c); const ex = Math.abs(tx) * 0.95 + Math.abs(nx) * 0.55, ez = Math.abs(tz) * 0.95 + Math.abs(nz) * 0.55; p.boxes.push({ x0: c.x - ex, x1: c.x + ex, z0: c.z - ez, z1: c.z + ez, y0: 0, y1: CURB + 1.3, kind: 'fence' }); }
      }
      void x;
      if (!stairSide && rng.chance(0.55)) out.acs.push(at(t + 2.4, rng.range(3.9, 4.3)));
    }
  }
  return out;
}

export interface StreetProps { shelters: PropAt[]; cabinets: PropAt[]; planters: PropAt[]; racks: PropAt[] }
/** Mobiliario grande de acera. Deja al menos 1,6 m de paso y no tapa bocas de callejón ni puntos de misión. */
export function furnishStreets(p: CityPlan): StreetProps {
  const rng = makeRng(717), out: StreetProps = { shelters: [], cabinets: [], planters: [], racks: [] };
  const clash = (x: number, z: number, r: number) => [p.lamps, p.trees, p.benches, p.bins, p.hydrants, p.bollards, out.shelters, out.cabinets, out.planters, out.racks].some((l) => l.some((q) => Math.abs(q.x - x) < r + 0.35 && Math.abs(q.z - z) < r + 0.35)) || p.footSpots.some((q) => Math.hypot(q.x - x, q.z - z) < r + 2);
  for (const b of p.blocks) {
    if (b.type === 'L') continue;
    const sides = [{ x: b.x0, z: b.z0, dx: 1, dz: 0, len: b.x1 - b.x0, r: Math.PI, w: p.roadsZ[b.j].w }, { x: b.x0, z: b.z1, dx: 1, dz: 0, len: b.x1 - b.x0, r: 0, w: p.roadsZ[b.j + 1].w }, { x: b.x0, z: b.z0, dx: 0, dz: 1, len: b.z1 - b.z0, r: -Math.PI / 2, w: p.roadsX[b.i].w }, { x: b.x1, z: b.z0, dx: 0, dz: 1, len: b.z1 - b.z0, r: Math.PI / 2, w: p.roadsX[b.i + 1].w }];
    for (const s of sides) {
      const nx = -Math.sin(s.r), nz = -Math.cos(s.r); // hacia dentro
      /** hx: semiancho a lo largo de la acera; hz: semifondo. */
      const put = (list: PropAt[], off: number, hx: number, hz: number, h: number) => {
        for (let k = 0; k < 6; k++) {
          const t = rng.range(12, s.len - 12), x = s.x + s.dx * t + nx * off, z = s.z + s.dz * t + nz * off;
          if (clash(x, z, Math.max(hx, 0.6))) continue;
          list.push({ x, z, r: s.r, s: 1, y: CURB });
          const ex = s.dx ? hx : hz, ez = s.dx ? hz : hx;
          p.boxes.push({ x0: x - ex, x1: x + ex, z0: z - ez, z1: z + ez, y0: 0, y1: CURB + h, kind: 'fence' });
          return;
        }
      };
      if (s.w > 20 && rng.chance(0.7)) put(out.shelters, 1.35, 2.1, 0.72, 2.6);
      if (rng.chance(0.4)) put(out.cabinets, 0.75, 0.6, 0.26, 1.45);
      if (b.type !== 'P' && rng.chance(0.5)) put(out.planters, 0.8, 0.78, 0.34, 0.6);
      if (rng.chance(0.3)) put(out.racks, 0.85, 0.75, 0.36, 0.8);
    }
  }
  return out;
}
