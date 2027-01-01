/** Escaleras de incendios por las que se sube a las azoteas, en las medidas de su edificio. */
import type { Box } from '../core/collision';
import { clamp, type Rng } from '../core/util';
import { toWorld } from './geo';
import { CURB, type Building, type CityPlan } from './plan';

export const STEP_RUN = 0.32;
export const STEPS = 12;
export const LANDING = 1.3;
export const STAIR_LANE = 1.15;
export const STAIR_GAP = 0.1;

/** Escalera de incendios hasta la azotea, pegada a una cara lateral del edificio. Necesita 2,5 m libres. */
export function addStairs(p: CityPlan, b: Building, side: 1 | -1, rng: Rng) {
  const wallX = side === 1 ? b.x1 : b.x0;
  const H = b.h - CURB;
  const flights = Math.max(2, Math.round(H / 2.9));
  const rise = H / flights;
  const len = STEPS * STEP_RUN + 2 * LANDING;
  const z0 = clamp((b.z0 + b.z1) / 2 - len / 2, b.z0 + 1.5, b.z1 - len - 0.5);
  b.stairs = { side, wallX, z0, flights, rise };
  const laneX = (lane: number): [number, number] => {
    const a = STAIR_GAP + lane * (STAIR_LANE + 0.05);
    return side === 1 ? [wallX + a, wallX + a + STAIR_LANE] : [wallX - a - STAIR_LANE, wallX - a];
  };
  const outer = STAIR_GAP + 2 * STAIR_LANE + 0.05;
  const box = (xa: number, xb: number, za: number, zb: number, y0: number, y1: number, kind: Box['kind']) =>
    p.boxes.push({ x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: Math.min(za, zb), z1: Math.max(za, zb), y0, y1, kind, f: b.f });
  const zA = z0 + LANDING, zB = zA + STEPS * STEP_RUN, zEnd = zB + LANDING;
  for (let f = 0; f < flights; f++) {
    const up = f % 2 === 0;
    const [xa, xb] = laneX(up ? 1 : 0);
    const base = CURB + f * rise;
    for (let s = 0; s < STEPS; s++) {
      const za = up ? zA + s * STEP_RUN : zB - (s + 1) * STEP_RUN;
      const top = base + ((s + 1) * rise) / STEPS;
      box(xa, xb, za, za + STEP_RUN, top - 0.3, top, 'step');
    }
    // barandilla exterior del tramo que da al vacío
    if (up) for (let s = 0; s < STEPS; s += 3) {
      const top = base + ((s + 1) * rise) / STEPS;
      box(wallX + side * outer, wallX + side * (outer + 0.06), zA + s * STEP_RUN, zA + (s + 3) * STEP_RUN, top, top + 1.35, 'fence');
    }
    const topY = CURB + (f + 1) * rise;
    const [la, lb] = up ? [zB, zEnd] : [z0, zA];
    box(wallX, wallX + side * outer, la, lb, topY - 0.16, topY, 'step');
    box(wallX + side * outer, wallX + side * (outer + 0.06), la, lb, topY, topY + 1.05, 'fence');
    const ze = up ? zEnd : z0;
    box(wallX, wallX + side * outer, ze - 0.03, ze + 0.03, topY, topY + 1.05, 'fence');
  }
  // pretil de la azotea, con hueco en el último rellano
  const topUp = (flights - 1) % 2 === 0;
  const [ga, gb] = topUp ? [zB, zEnd] : [z0, zA];
  const t = 0.3, y0 = b.h, y1 = b.h + 0.95;
  const wx = (x: number, s: number): [number, number] => (s > 0 ? [x - t, x] : [x, x + t]);
  const [oxa, oxb] = wx(wallX, side);
  box(oxa, oxb, b.z0, ga, y0, y1, 'fence');
  box(oxa, oxb, gb, b.z1, y0, y1, 'fence');
  const [fxa, fxb] = side === 1 ? [b.x0, b.x0 + t] : [b.x1 - t, b.x1];
  box(fxa, fxb, b.z0, b.z1, y0, y1, 'fence');
  box(b.x0, b.x1, b.z0, b.z0 + t, y0, y1, 'fence');
  box(b.x0, b.x1, b.z1 - t, b.z1, y0, y1, 'fence');
  const [sx, sz] = toWorld(b.f, rng.range(b.x0 + 3, b.x1 - 3), rng.range(b.z0 + 3, b.z1 - 3)); p.footSpots.push({ x: sx, y: b.h, z: sz, kind: 'azotea' });
}
