/** Centro de Benji City: la retícula original, con las mismas manzanas de siempre. */
import type { Box } from '../core/collision';
import { clamp, makeRng, type Rng } from '../core/util';
import type { BlockKind } from './map';
import { addBox, bollardRow, CURB, inset, makeBuilding, SIDEWALK, Style, type Building, type CityPlan, type Rect } from './plan';
import type { Block, CoreGrid } from './town';

export const STEP_RUN = 0.32;
export const STEPS = 12;
export const LANDING = 1.3;
export const STAIR_LANE = 1.15;
export const STAIR_GAP = 0.1;

const XS = [-384.5, -286.2, -200.8, -91.9, 3, 104.4, 193.3, 294.2, 384.5], ZS = [-382.5, -292.2, -187.3, -98.4, 5, 101.9, 190.8, 292.2, 382.5];
/** Tipo de cada manzana del centro y semilla de sus edificios, por columna y fila. */
const KEPT: Record<string, [BlockKind, number]> = {
  '2,1': ['B', 3561308936], '3,1': ['B', 2041872808], '4,1': ['T', 2417943690],
  '1,2': ['B', 2899168066], '2,2': ['T', 3275238948], '3,2': ['T', 556072677], '4,2': ['T', 3963439515], '5,2': ['B', 3707674727],
  '1,3': ['T', 3188568851], '2,3': ['Z', 4132534206], '3,3': ['T', 4132534206], '4,3': ['T', 3876769418], '5,3': ['T', 2357333290],
  '1,4': ['B', 702438468], '2,4': ['T', 2342180690], '3,4': ['T', 1454580232], '4,4': ['G', 566979774], '5,4': ['B', 2966440060],
  '2,5': ['B', 1416698732], '3,5': ['T', 4192229900], '4,5': ['B', 3304629442],
};
export const CORE: CoreGrid & { type(i: number, j: number): BlockKind } = {
  xs: XS, zs: ZS, wx: [15, 13.4, 13.4, 20.4, 13.4, 13.4, 20.4, 13.4, 15], wz: [15, 13.4, 20.4, 13.4, 13.4, 20.4, 13.4, 13.4, 15],
  has: (i, j) => `${i},${j}` in KEPT, type: (i, j) => KEPT[`${i},${j}`][0],
};

export function coreBlock(p: CityPlan, b: Block) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, key = Object.keys(KEPT).find((k) => { const [i, j] = k.split(',').map(Number); return cx > XS[i] && cx < XS[i + 1] && cz > ZS[j] && cz < ZS[j + 1]; })!, rng = makeRng(KEPT[key][1]);
  if (b.type === 'G') buildGarage(p, b, rng); else dense(p, inset(b, SIDEWALK), b.type, rng, b.id);
}

function pickStyle(type: BlockKind, rng: Rng): Style {
  if (type === 'T') return rng.pick([Style.Glass, Style.Glass, Style.Office, Style.Deco, Style.Concrete]);
  if (type === 'R') return rng.pick([Style.Brick, Style.Brick, Style.Stucco, Style.Stucco, Style.Deco]);
  return rng.pick([Style.Brick, Style.Concrete, Style.Stucco, Style.Office, Style.Deco, Style.Glass]);
}
const pickFloors = (type: BlockKind, rng: Rng) =>
  type === 'T' ? rng.int(12, 24) : type === 'R' ? rng.int(2, 5) : rng.int(4, 9);

const ALLEY = 5.6;

function dense(p: CityPlan, r: Rect, type: BlockKind, rng: Rng, block: number) {
  const W = r.x1 - r.x0;
  const cols: [number, number][] = [];
  const alleysX: [number, number][] = [];
  if (W > 74 && type !== 'T') {
    // tres columnas: un callejón y una medianera
    const usable = W - ALLEY;
    const a = usable * rng.range(0.28, 0.36), c = usable * rng.range(0.28, 0.36), m = usable - a - c;
    if (rng.chance(0.5)) {
      cols.push([r.x0, r.x0 + a], [r.x0 + a + ALLEY, r.x0 + a + ALLEY + m], [r.x0 + a + ALLEY + m, r.x1]);
      alleysX.push([r.x0 + a, r.x0 + a + ALLEY]);
    } else {
      cols.push([r.x0, r.x0 + a], [r.x0 + a, r.x0 + a + m], [r.x0 + a + m + ALLEY, r.x1]);
      alleysX.push([r.x0 + a + m, r.x0 + a + m + ALLEY]);
    }
  } else {
    const a = (W - ALLEY) * rng.range(0.42, 0.58);
    cols.push([r.x0, r.x0 + a], [r.x0 + a + ALLEY, r.x1]);
    alleysX.push([r.x0 + a, r.x0 + a + ALLEY]);
  }
  const midZ = (r.z0 + r.z1) / 2 + rng.range(-5, 5);
  const gapZ = type === 'T' ? 9 : ALLEY + rng.range(0, 5);
  const rows: [number, number][] = [[r.z0, midZ - gapZ / 2], [midZ + gapZ / 2, r.z1]];

  const alley = alleysX[0];
  const wantsStairs = type !== 'T' && rng.chance(type === 'R' ? 0.75 : 0.4);
  const stairCell = wantsStairs ? [rng.int(0, 1), rng.int(0, 1)] : null;

  cols.forEach((c, ci) =>
    rows.forEach((row, ri) => {
      const rect = { x0: c[0], x1: c[1], z0: row[0], z1: row[1] };
      const touchesAlley = c[1] === alley[0] ? 1 : c[0] === alley[1] ? -1 : 0;
      const hasStairs = stairCell && touchesAlley && (touchesAlley === 1 ? 0 : 1) === stairCell[0] && ri === stairCell[1];
      const style = hasStairs ? rng.pick([Style.Brick, Style.Stucco, Style.Concrete]) : pickStyle(type, rng);
      const floors = hasStairs ? rng.int(1, 3) : pickFloors(type, rng);
      const bd = makeBuilding(p, rect, floors, style, rng, { tower: type === 'T', block });
      if (hasStairs) addStairs(p, bd, touchesAlley as 1 | -1, rng);
      void ci;
    }),
  );

  // bolardos en las bocas de los callejones
  bollardRow(p, alley[0], r.z0 + 0.4, alley[1], r.z0 + 0.4);
  bollardRow(p, alley[0], r.z1 - 0.4, alley[1], r.z1 - 0.4);
  bollardRow(p, r.x0 + 0.4, rows[0][1], r.x0 + 0.4, rows[1][0]);
  bollardRow(p, r.x1 - 0.4, rows[0][1], r.x1 - 0.4, rows[1][0]);

  const ax = (alley[0] + alley[1]) / 2;
  p.footSpots.push({ x: ax + (rng.chance(0.5) ? 1.6 : -1.6) * 0.5, y: CURB, z: midZ + rng.range(-1, 1), kind: 'callejón' });
}

function addStairs(p: CityPlan, b: Building, side: 1 | -1, rng: Rng) {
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
    p.boxes.push({ x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: Math.min(za, zb), z1: Math.max(za, zb), y0, y1, kind });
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
  p.footSpots.push({ x: rng.range(b.x0 + 3, b.x1 - 3), y: b.h, z: rng.range(b.z0 + 3, b.z1 - 3), kind: 'azotea' });
}

function buildGarage(p: CityPlan, b: Block, rng: Rng) {
  const r = inset(b, SIDEWALK);
  const splitZ = (r.z0 + r.z1) / 2 + 2;
  const bd: Rect = { x0: r.x0 + 6, x1: r.x1 - 6, z0: r.z0, z1: r.z0 + 17 };
  p.garage = { x: (bd.x0 + bd.x1) / 2, z: bd.z1 + 7.5, building: bd, h: 7.4 };
  addBox(p, bd, 0, p.garage.h, 'wall');
  const south: Rect = { ...r, z0: splitZ + 6 };
  const mid = (south.x0 + south.x1) / 2;
  makeBuilding(p, { ...south, x1: mid - ALLEY / 2 }, rng.int(4, 7), Style.Office, rng, { block: b.id });
  makeBuilding(p, { ...south, x0: mid + ALLEY / 2 }, rng.int(5, 8), Style.Brick, rng, { block: b.id });
  bollardRow(p, mid - ALLEY / 2, south.z0 + 0.4, mid + ALLEY / 2, south.z0 + 0.4);
  bollardRow(p, mid - ALLEY / 2, south.z1 - 0.4, mid + ALLEY / 2, south.z1 - 0.4);
  p.footSpots.push({ x: mid + 1, y: CURB, z: (south.z0 + south.z1) / 2, kind: 'callejón' });
}

