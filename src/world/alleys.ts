/** Fachadas y paredes ciegas: las que dan a callejones y patios, sin escaparate. Datos puros, compartidos por mallas, decals y props. */
import { makeRng } from '../core/util';
import { toLocal, toWorld } from './geo';
import { addTurned, CURB, type Building, type CityPlan, type PropAt, type Side } from './plan';

export type Face = [number, number, number, number];
export const facesOf = (b: { x0: number; x1: number; z0: number; z1: number }): Face[] => [[b.x0, b.z1, b.x1, b.z1], [b.x1, b.z0, b.x0, b.z0], [b.x1, b.z1, b.x1, b.z0], [b.x0, b.z0, b.x0, b.z1]];
export interface Wall { ax: number; az: number; bx: number; bz: number; b: Building; i: number }
/** Paredes de un tipo, en coordenadas del mundo. */
export const walls = (p: CityPlan, side: Side): Wall[] => p.buildings.flatMap((b) => facesOf(b).flatMap(([ax, az, bx, bz], i) => { if (b.side[i] !== side) return []; const A = toWorld(b.f, ax, az), B = toWorld(b.f, bx, bz); return [{ ax: A[0], az: A[1], bx: B[0], bz: B[1], b, i }]; }));

export interface AlleyProps { doors: PropAt[]; shutters: PropAt[]; lamps: PropAt[]; acs: PropAt[]; dumpsters: PropAt[] }
/** Reparte puertas, persianas, apliques, aparatos de aire y contenedores. Los contenedores chocan (van a `boxes`). */
export function furnishAlleys(p: CityPlan): AlleyProps {
  const rng = makeRng(313), out: AlleyProps = { doors: [], shutters: [], lamps: [], acs: [], dumpsters: [] };
  const spots = new Map<number, { x: number; z: number }[]>(), key = (x: number, z: number) => Math.floor(x / 40) * 4096 + Math.floor(z / 40);
  for (const q of [...p.footSpots, ...p.bollards]) { const k = key(q.x, q.z); spots.has(k) ? spots.get(k)!.push(q) : spots.set(k, [q]); }
  const crowded = (x: number, z: number) => { for (const i of [-3, 3]) for (const j of [-3, 3]) if (spots.get(key(x + i, z + j))?.some((q) => Math.hypot(q.x - x, q.z - z) < 2.6)) return true; return false; };
  // delante de una fachada a la calle puede haber una puerta
  const shops = [...walls(p, 'calle')], inFront = (x: number, z: number) => shops.some((w) => { const L = Math.hypot(w.bx - w.ax, w.bz - w.az), tx = (w.bx - w.ax) / L, tz = (w.bz - w.az) / L, dx = x - w.ax, dz = z - w.az, t = dx * tx + dz * tz, o = dz * tx - dx * tz; return t > -0.6 && t < L + 0.6 && o > 0 && o < 2.2; });
  const climbs = p.buildings.filter((b) => b.stairs);
  for (const f of walls(p, 'patio')) {
    const L = Math.hypot(f.bx - f.ax, f.bz - f.az), tx = (f.bx - f.ax) / L, tz = (f.bz - f.az) / L, nx = -tz, nz = tx, r = Math.atan2(nx, nz), s = f.b.stairs;
    const stairSide = !!s && f.i === (s.side === 1 ? 2 : 3), core = f.b.core;
    const at = (t: number, y: number, o = 0): PropAt => ({ x: f.ax + tx * t + nx * o, z: f.az + tz * t + nz * o, y, r, s: 1 });
    for (let t = 3; t < L - 2; t += 6.5) {
      const k = core ? rng() : rng() * 1.5, z = toLocal(f.b.f, at(t, 0).x, at(t, 0).z)[1];
      if (stairSide && z > s!.z0 - 1.5 && z < s!.z0 + 8) continue;
      if (k < 0.34) { out.doors.push(at(t, CURB)); out.lamps.push(at(t, 3.05)); } else if (k < 0.55) out.shutters.push(at(t, CURB)); else if (k < 0.8 && !stairSide) {
        const c = at(t, CURB, 0.75);
        const near = crowded(c.x, c.z) || inFront(c.x, c.z) || climbs.some((q) => { const [x, z] = toLocal(q.f, c.x, c.z); return Math.abs(x - q.stairs!.wallX) < 5.2 && z > q.stairs!.z0 - 3 && z < q.stairs!.z0 + 9; });
        if (!near) { out.dumpsters.push(c); addTurned(p, c.x, c.z, c.r, 0.95, 0.55, CURB + 1.3); }
      }
      if (!stairSide && rng.chance(0.55)) out.acs.push(at(t + 2.4, rng.range(3.9, 4.3)));
    }
  }
  return out;
}

export interface StreetProps { shelters: PropAt[]; cabinets: PropAt[]; planters: PropAt[]; racks: PropAt[] }
