/**
 * Plano de la ciudad: datos puros (sin Three.js).
 * De aquí salen a la vez la geometría, las colisiones, el minimapa, el tráfico y las misiones,
 * así que lo que se ve y lo que choca nunca se desincroniza.
 */
import type { Box } from '../core/collision';
import { clamp, makeRng, smoothstep, type Rng } from '../core/util';
import { furnishAlleys, furnishStreets, type AlleyProps, type StreetProps } from './alleys';

export interface Road { c: number; w: number; lanes: number; parking: boolean }
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export type BlockType = 'R' | 'B' | 'T' | 'P' | 'Z' | 'L' | 'G';
export interface Block extends Rect { i: number; j: number; type: BlockType }

export const enum Style { Brick, Concrete, Glass, Stucco, Office, Deco }
/** Tamaño de la celda de ventana (ancho, alto) en metros por estilo. */
export const CELL_SIZE: [number, number][] = [[3.0, 3.3], [3.4, 3.4], [2.6, 3.6], [3.6, 3.1], [3.2, 3.6], [2.8, 3.5]];
export const SHOP_H = 4.6;
export const CURB = 0.15;
export const SIDEWALK = 4;
export const PROMENADE = 13;

export interface Tier extends Rect { y0: number; y1: number }
export interface Building extends Rect {
  h: number;
  style: Style;
  tint: number;
  tiers: Tier[];
  shop: boolean;
  seed: number;
  ring: boolean;
  stairs: Stairs | null;
}
export interface Stairs {
  /** Cara del edificio donde se apoya: +1 = cara x1, -1 = cara x0. */
  side: 1 | -1;
  wallX: number;
  z0: number;
  flights: number;
  rise: number;
}
export interface PropAt { x: number; z: number; r: number; s: number; y: number }
export interface ParkedSpot { x: number; z: number; heading: number }
export interface FootSpot { x: number; y: number; z: number; kind: 'azotea' | 'callejón' | 'parque' | 'plaza' | 'paseo' }
export interface Junction { i: number; j: number; x: number; z: number; hx: number; hz: number; lights: boolean }

export interface ShopDoor { x: number; z: number; nx: number; nz: number; shop: number }
export interface CityPlan {
  roadsX: Road[];
  roadsZ: Road[];
  blocks: Block[];
  buildings: Building[];
  boxes: Box[];
  junctions: Junction[];
  lamps: PropAt[];
  trees: PropAt[];
  palms: PropAt[];
  benches: PropAt[];
  bins: PropAt[];
  hydrants: PropAt[];
  bollards: PropAt[];
  hedges: Rect[];
  parked: ParkedSpot[];
  footSpots: FootSpot[];
  driftZones: (Rect & { name: string })[];
  garage: { x: number; z: number; building: Rect; h: number };
  /** Puertas de los locales: punto delante de la puerta, normal hacia la calle y número de local. */
  doors: ShopDoor[];
  /** Portal de la casa del jugador; `h` es la orientación al salir. */
  home: ShopDoor & { h: number };
  alley: AlleyProps;
  street: StreetProps;
  bounds: Rect;
  seaX: number;
  /** Rectángulo exterior de la acera perimetral (donde acaba el mundo jugable). */
  limit: Rect;
}

export const STEP_RUN = 0.32;
export const STEPS = 12;
export const LANDING = 1.3;
export const STAIR_LANE = 1.15;
export const STAIR_GAP = 0.1;

const LAYOUT = [
  'RRBPBRRL',
  'RBBBTBRR',
  'PBTTTBBR',
  'BTZTTTBB',
  'BBTTGBPP',
  'RBBTBBPP',
  'RLRBBRRR',
  'RRPRBLRR',
];
const SIZES_X = [84, 72, 92, 78, 88, 72, 84, 76];
const SIZES_Z = [76, 88, 72, 90, 80, 72, 88, 76];
const S = (w: number, lanes: number, parking: boolean) => ({ c: 0, w, lanes, parking });
const st = () => S(13.4, 1, true);
const av = () => S(20.4, 2, true);
const pe = () => S(15.2, 2, false);

/** Separación de cada carril respecto al eje. */
export const laneOffset = (lane: number) => 1.9 + lane * 3.7;

function placeRoads(roads: Road[], sizes: number[]) {
  const total = sizes.reduce((a, b) => a + b, 0) + roads.reduce((a, r) => a + r.w, 0);
  let p = -total / 2;
  roads.forEach((r, i) => {
    r.c = p + r.w / 2;
    p += r.w + (sizes[i] ?? 0);
  });
  return roads;
}

export function createPlan(seed = 7): CityPlan {
  const rng = makeRng(seed);
  const roadsX = placeRoads([pe(), st(), st(), av(), st(), st(), av(), st(), pe()], SIZES_X);
  const roadsZ = placeRoads([pe(), st(), av(), st(), st(), av(), st(), st(), pe()], SIZES_Z);
  const first = <T,>(a: T[]) => a[0];
  const last = <T,>(a: T[]) => a[a.length - 1];
  const bounds: Rect = {
    x0: first(roadsX).c - first(roadsX).w / 2,
    x1: last(roadsX).c + last(roadsX).w / 2,
    z0: first(roadsZ).c - first(roadsZ).w / 2,
    z1: last(roadsZ).c + last(roadsZ).w / 2,
  };

  const plan: CityPlan = {
    roadsX, roadsZ, blocks: [], buildings: [], boxes: [], junctions: [],
    lamps: [], trees: [], palms: [], benches: [], bins: [], hydrants: [], bollards: [], hedges: [],
    parked: [], footSpots: [], driftZones: [],
    garage: { x: 0, z: 0, building: { x0: 0, z0: 0, x1: 0, z1: 0 }, h: 7 }, doors: [], home: { x: 0, z: 0, nx: 0, nz: 1, shop: -1, h: 0 },
    alley: { doors: [], shutters: [], lamps: [], acs: [], dumpsters: [] }, street: { shelters: [], cabinets: [], planters: [], racks: [] },
    bounds, seaX: bounds.x0 - PROMENADE,
    limit: { x0: bounds.x0 - PROMENADE + 0.6, x1: bounds.x1 + SIDEWALK, z0: bounds.z0 - SIDEWALK, z1: bounds.z1 + SIDEWALK },
  };

  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++)
      plan.blocks.push({
        i, j, type: LAYOUT[j][i] as BlockType,
        x0: roadsX[i].c + roadsX[i].w / 2, x1: roadsX[i + 1].c - roadsX[i + 1].w / 2,
        z0: roadsZ[j].c + roadsZ[j].w / 2, z1: roadsZ[j + 1].c - roadsZ[j + 1].w / 2,
      });

  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 9; j++) {
      const corner = (i === 0 || i === 8) && (j === 0 || j === 8);
      plan.junctions.push({ i, j, x: roadsX[i].c, z: roadsZ[j].c, hx: roadsX[i].w / 2, hz: roadsZ[j].w / 2, lights: !corner });
    }

  for (const b of plan.blocks) buildBlock(plan, b, rng);
  buildRing(plan, rng);
  for (const b of plan.blocks) furnishSidewalk(plan, b, rng);
  parkCars(plan, rng);
  plan.alley = furnishAlleys(plan);
  plan.street = furnishStreets(plan);
  return plan;
}

const addBox = (p: CityPlan, r: Rect, y0: number, y1: number, kind: Box['kind']) =>
  p.boxes.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, y0, y1, kind });
const addPole = (p: CityPlan, x: number, z: number, half: number, h: number, kind: Box['kind'] = 'pole') =>
  p.boxes.push({ x0: x - half, x1: x + half, z0: z - half, z1: z + half, y0: 0, y1: h, kind });
const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, z0: r.z0 + d, x1: r.x1 - d, z1: r.z1 - d });

/** Fila de bolardos que cierra el paso a los coches pero no al peatón. */
function bollardRow(p: CityPlan, ax: number, az: number, bx: number, bz: number) {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.round(len / 1.7) - 1);
  for (let k = 1; k <= n; k++) {
    const t = k / (n + 1);
    const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    p.bollards.push({ x, z, r: 0, s: 1, y: CURB });
    addPole(p, x, z, 0.12, 1);
  }
}

function makeBuilding(p: CityPlan, r: Rect, floors: number, style: Style, rng: Rng, opt: { shop?: boolean; tower?: boolean; ring?: boolean } = {}): Building {
  const ch = CELL_SIZE[style][1];
  const h = SHOP_H + CURB + floors * ch;
  const tiers: Tier[] = [];
  if (opt.tower) {
    const podFloors = rng.int(1, 3);
    const podTop = SHOP_H + CURB + podFloors * ch;
    tiers.push({ ...r, y0: SHOP_H + CURB, y1: podTop });
    const w = Math.min(r.x1 - r.x0, r.z1 - r.z0);
    const in1 = clamp(w * 0.12, 2, 5);
    if (floors > 15 && rng.chance(0.7)) {
      const mid = podTop + Math.floor((floors - podFloors) * rng.range(0.5, 0.75)) * ch;
      tiers.push({ ...inset(r, in1), y0: podTop, y1: mid });
      tiers.push({ ...inset(r, in1 * 1.9), y0: mid, y1: h });
    } else tiers.push({ ...inset(r, in1), y0: podTop, y1: h });
  } else tiers.push({ ...r, y0: SHOP_H + CURB, y1: h });
  const b: Building = {
    ...r, h, style, tint: rng(), tiers, shop: opt.shop ?? true, seed: rng.int(1, 200), ring: !!opt.ring, stairs: null,
  };
  p.buildings.push(b);
  addBox(p, r, 0, tiers[0].y1, 'wall');
  for (let k = 1; k < tiers.length; k++) addBox(p, tiers[k], tiers[k].y0, tiers[k].y1, 'wall');
  return b;
}

function pickStyle(type: BlockType, rng: Rng): Style {
  if (type === 'T') return rng.pick([Style.Glass, Style.Glass, Style.Office, Style.Deco, Style.Concrete]);
  if (type === 'R') return rng.pick([Style.Brick, Style.Brick, Style.Stucco, Style.Stucco, Style.Deco]);
  return rng.pick([Style.Brick, Style.Concrete, Style.Stucco, Style.Office, Style.Deco, Style.Glass]);
}
const pickFloors = (type: BlockType, rng: Rng) =>
  type === 'T' ? rng.int(12, 24) : type === 'R' ? rng.int(2, 5) : rng.int(4, 9);

function buildBlock(p: CityPlan, b: Block, rng: Rng) {
  if (b.type === 'P') return buildPark(p, b, rng);
  if (b.type === 'Z') return buildPlaza(p, b);
  if (b.type === 'L') return buildLot(p, b, rng);
  if (b.type === 'G') return buildGarage(p, b, rng);
  dense(p, inset(b, SIDEWALK), b.type, rng);
}

const ALLEY = 5.6;

function dense(p: CityPlan, r: Rect, type: BlockType, rng: Rng) {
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
      const bd = makeBuilding(p, rect, floors, style, rng, { tower: type === 'T' });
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

function buildPark(p: CityPlan, b: Block, rng: Rng) {
  const r = inset(b, SIDEWALK);
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
  const gate = 3.2;
  const T = 0.7;
  // seto perimetral con entradas en el centro de cada lado
  const hedges: Rect[] = [
    { x0: r.x0, x1: cx - gate, z0: r.z0, z1: r.z0 + T }, { x0: cx + gate, x1: r.x1, z0: r.z0, z1: r.z0 + T },
    { x0: r.x0, x1: cx - gate, z0: r.z1 - T, z1: r.z1 }, { x0: cx + gate, x1: r.x1, z0: r.z1 - T, z1: r.z1 },
    { x0: r.x0, x1: r.x0 + T, z0: r.z0, z1: cz - gate }, { x0: r.x0, x1: r.x0 + T, z0: cz + gate, z1: r.z1 },
    { x0: r.x1 - T, x1: r.x1, z0: r.z0, z1: cz - gate }, { x0: r.x1 - T, x1: r.x1, z0: cz + gate, z1: r.z1 },
  ];
  for (const h of hedges) { p.hedges.push(h); addBox(p, h, 0, 1.15, 'fence'); }
  bollardRow(p, cx - gate, r.z0 + 0.35, cx + gate, r.z0 + 0.35);
  bollardRow(p, cx - gate, r.z1 - 0.35, cx + gate, r.z1 - 0.35);
  bollardRow(p, r.x0 + 0.35, cz - gate, r.x0 + 0.35, cz + gate);
  bollardRow(p, r.x1 - 0.35, cz - gate, r.x1 - 0.35, cz + gate);
  // fuente central
  addBox(p, { x0: cx - 3.4, x1: cx + 3.4, z0: cz - 2.4, z1: cz + 2.4 }, 0, 0.75, 'fence');
  addBox(p, { x0: cx - 2.4, x1: cx + 2.4, z0: cz - 3.4, z1: cz + 3.4 }, 0, 0.75, 'fence');
  for (let k = 0; k < 34; k++) {
    const x = rng.range(r.x0 + 3, r.x1 - 3), z = rng.range(r.z0 + 3, r.z1 - 3);
    if (Math.abs(x - cx) < 4.5 || Math.abs(z - cz) < 4.5 || Math.hypot(x - cx, z - cz) < 13) continue;
    if (p.trees.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 25)) continue;
    p.trees.push({ x, z, r: rng.range(0, 6.28), s: rng.range(1.0, 1.55), y: CURB });
    addPole(p, x, z, 0.28, 4);
  }
  for (const [dx, dz, rot] of [[9, 3.8, 0], [-9, 3.8, 0], [9, -3.8, Math.PI], [-9, -3.8, Math.PI], [3.8, 14, Math.PI / 2], [-3.8, -14, -Math.PI / 2]] as const) {
    p.benches.push({ x: cx + dx, z: cz + dz, r: rot + Math.PI, s: 1, y: CURB });
    addPole(p, cx + dx, cz + dz, 0.5, 0.9, 'fence');
  }
  for (const [dx, dz] of [[4, 20], [-4, -20], [20, -4], [-20, 4]]) lamp(p, cx + dx, cz + dz, Math.atan2(-dx, -dz));
  p.footSpots.push({ x: r.x0 + rng.range(2, 6), y: CURB, z: r.z0 + rng.range(2, 6), kind: 'parque' });
  p.footSpots.push({ x: r.x1 - rng.range(2, 6), y: CURB, z: r.z1 - rng.range(2, 6), kind: 'parque' });
}

function buildPlaza(p: CityPlan, b: Block) {
  const r = inset(b, SIDEWALK);
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
  bollardRow(p, r.x0, r.z0, r.x1, r.z0);
  bollardRow(p, r.x0, r.z1, r.x1, r.z1);
  bollardRow(p, r.x0, r.z0, r.x0, r.z1);
  bollardRow(p, r.x1, r.z0, r.x1, r.z1);
  addBox(p, { x0: cx - 5.4, x1: cx + 5.4, z0: cz - 3.4, z1: cz + 3.4 }, 0, 0.75, 'fence');
  addBox(p, { x0: cx - 3.4, x1: cx + 3.4, z0: cz - 5.4, z1: cz + 5.4 }, 0, 0.75, 'fence');
  addPole(p, cx, cz, 0.9, 9);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (const [dx, dz] of [[14, 14], [24, 14], [14, 26]]) {
      const x = cx + dx * sx, z = cz + dz * sz;
      p.trees.push({ x, z, r: dx + dz, s: 1.15, y: CURB });
      addPole(p, x, z, 0.28, 4);
    }
    p.benches.push({ x: cx + 14 * sx, z: cz + 10 * sz, r: sz > 0 ? 0 : Math.PI, s: 1, y: CURB });
    addPole(p, cx + 14 * sx, cz + 10 * sz, 0.5, 0.9, 'fence');
    lamp(p, cx + 9 * sx, cz + 20 * sz, Math.atan2(-9 * sx, -20 * sz));
  }
  p.footSpots.push({ x: cx + 24, y: CURB, z: cz + 20, kind: 'plaza' });
  p.footSpots.push({ x: cx - 24, y: CURB, z: cz - 26, kind: 'plaza' });
}

let lotNames = ['Aparcamiento Norte', 'Solar del Puerto', 'Explanada Sur'];

function buildLot(p: CityPlan, b: Block, rng: Rng) {
  const r = inset(b, SIDEWALK);
  p.driftZones.push({ ...r, name: lotNames[p.driftZones.length % lotNames.length] });
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
  // dos báculos centrales: obstáculos alrededor de los que derrapar
  for (const dx of [-15, 15]) {
    p.lamps.push({ x: cx + dx, z: cz, r: dx < 0 ? Math.PI / 2 : -Math.PI / 2, s: 1.25, y: CURB });
    addPole(p, cx + dx, cz, 0.35, 8);
  }
  p.footSpots.push({ x: r.x0 + 1.5, y: CURB, z: rng.range(r.z0 + 4, r.z1 - 4), kind: 'callejón' });
}

function buildGarage(p: CityPlan, b: Block, rng: Rng) {
  const r = inset(b, SIDEWALK);
  const splitZ = (r.z0 + r.z1) / 2 + 2;
  const bd: Rect = { x0: r.x0 + 6, x1: r.x1 - 6, z0: r.z0, z1: r.z0 + 17 };
  p.garage = { x: (bd.x0 + bd.x1) / 2, z: bd.z1 + 7.5, building: bd, h: 7.4 };
  addBox(p, bd, 0, p.garage.h, 'wall');
  const south: Rect = { ...r, z0: splitZ + 6 };
  const mid = (south.x0 + south.x1) / 2;
  makeBuilding(p, { ...south, x1: mid - ALLEY / 2 }, rng.int(4, 7), Style.Office, rng);
  makeBuilding(p, { ...south, x0: mid + ALLEY / 2 }, rng.int(5, 8), Style.Brick, rng);
  bollardRow(p, mid - ALLEY / 2, south.z0 + 0.4, mid + ALLEY / 2, south.z0 + 0.4);
  bollardRow(p, mid - ALLEY / 2, south.z1 - 0.4, mid + ALLEY / 2, south.z1 - 0.4);
  p.footSpots.push({ x: mid + 1, y: CURB, z: (south.z0 + south.z1) / 2, kind: 'callejón' });
}

/** Anillo exterior: edificios que cierran el mapa por tres lados y paseo marítimo al oeste. */
function buildRing(p: CityPlan, rng: Rng) {
  const { bounds: B, limit: L } = p;
  const D = 26;
  const fill = (a: number, b: number, make: (a: number, b: number) => Rect) => {
    let q = a;
    while (q < b - 1) {
      let w = rng.range(24, 38);
      if (b - q - w < 20) w = b - q;
      const far = rng.chance(0.25);
      makeBuilding(p, make(q, q + w), far ? rng.int(10, 16) : rng.int(3, 8), pickStyle('B', rng), rng, { ring: true });
      q += w;
    }
  };
  fill(p.seaX, L.x1 + D, (a, b) => ({ x0: a, x1: b, z0: L.z0 - D, z1: L.z0 }));
  fill(p.seaX, L.x1 + D, (a, b) => ({ x0: a, x1: b, z0: L.z1, z1: L.z1 + D }));
  fill(L.z0, L.z1, (a, b) => ({ x0: L.x1, x1: L.x1 + D, z0: a, z1: b }));
  // barrera del mar: alta para que nada pueda saltarla
  addBox(p, { x0: p.seaX - 8, x1: L.x0, z0: L.z0 - D, z1: L.z1 + D }, 0, 30, 'fence');

  for (let z = B.z0 + 10; z < B.z1 - 6; z += 17) {
    p.palms.push({ x: B.x0 - 4.2, z, r: rng.range(0, 6.28), s: rng.range(0.9, 1.2), y: CURB });
    addPole(p, B.x0 - 4.2, z, 0.25, 6);
    lamp(p, B.x0 - 0.8, z + 8.5, Math.PI / 2);
    if (rng.chance(0.6)) {
      p.benches.push({ x: B.x0 - 9.6, z: z + 8, r: -Math.PI / 2, s: 1, y: CURB });
      addPole(p, B.x0 - 9.6, z + 8, 0.5, 0.9, 'fence');
    }
  }
  for (let x = B.x0 + 16; x < B.x1 - 6; x += 32) {
    lamp(p, x, B.z0 - 0.8, 0);
    lamp(p, x + 14, B.z1 + 0.8, Math.PI);
  }
  for (let z = B.z0 + 16; z < B.z1 - 6; z += 32) lamp(p, B.x1 + 0.8, z, -Math.PI / 2);
  p.footSpots.push({ x: L.x0 + 1.4, y: CURB, z: B.z0 + 40, kind: 'paseo' });
  p.footSpots.push({ x: L.x0 + 1.4, y: CURB, z: B.z1 - 60, kind: 'paseo' });
}

/** r: orientación del brazo (hacia la calzada). */
function lamp(p: CityPlan, x: number, z: number, r: number) {
  p.lamps.push({ x, z, r, s: 1, y: CURB });
  addPole(p, x, z, 0.13, 8);
}

function furnishSidewalk(p: CityPlan, b: Block, rng: Rng) {
  const sides: { a: [number, number]; d: [number, number]; len: number; out: number }[] = [
    { a: [b.x0, b.z0], d: [1, 0], len: b.x1 - b.x0, out: Math.PI },
    { a: [b.x0, b.z1], d: [1, 0], len: b.x1 - b.x0, out: 0 },
    { a: [b.x0, b.z0], d: [0, 1], len: b.z1 - b.z0, out: -Math.PI / 2 },
    { a: [b.x1, b.z0], d: [0, 1], len: b.z1 - b.z0, out: Math.PI / 2 },
  ];
  const leafy = b.type === 'R' || b.type === 'P' || b.type === 'Z' || rng.chance(0.4);
  sides.forEach((s, si) => {
    const nx = -Math.sin(s.out), nz = -Math.cos(s.out); // hacia dentro de la manzana
    const at = (t: number, off: number): [number, number] => [s.a[0] + s.d[0] * t + nx * off, s.a[1] + s.d[1] * t + nz * off];
    const n = 3;
    for (let k = 0; k < n; k++) {
      const t = 13 + ((s.len - 26) * (k + (si % 2 ? 0.25 : 0))) / (n - 0.75);
      const [x, z] = at(Math.min(t, s.len - 10), 0.75);
      lamp(p, x, z, s.out);
    }
    if (leafy && b.type !== 'L') for (let t = 18; t < s.len - 14; t += 11.5) {
      const [x, z] = at(t + 1.5, 0.95);
      if (p.lamps.some((l) => Math.abs(l.x - x) + Math.abs(l.z - z) < 2.6)) continue;
      p.trees.push({ x, z, r: rng.range(0, 6.28), s: rng.range(0.72, 0.95), y: CURB });
      addPole(p, x, z, 0.2, 4);
    }
    const put = (list: PropAt[], t: number, off: number, half: number, h: number) => {
      const [x, z] = at(t, off);
      if (p.trees.some((l) => Math.abs(l.x - x) + Math.abs(l.z - z) < 1.6) || p.lamps.some((l) => Math.abs(l.x - x) + Math.abs(l.z - z) < 1.2)) return;
      list.push({ x, z, r: s.out, s: 1, y: CURB });
      addPole(p, x, z, half, h, 'fence');
    };
    if (rng.chance(0.6)) put(p.bins, rng.range(12, s.len - 12), 0.7, 0.25, 1);
    if (rng.chance(0.35)) put(p.hydrants, rng.range(12, s.len - 12), 0.6, 0.2, 0.8);
  });
}

function parkCars(p: CityPlan, rng: Rng) {
  const edge = (r: Road) => r.w / 2 - 1.25;
  for (let i = 0; i < 9; i++) if (p.roadsX[i].parking)
    for (let j = 0; j < 8; j++) for (const side of [-1, 1]) {
      const a = p.roadsZ[j].c + p.roadsZ[j].w / 2 + 11, b = p.roadsZ[j + 1].c - p.roadsZ[j + 1].w / 2 - 11;
      for (let z = a; z < b; z += 6.4) if (rng.chance(0.3))
        p.parked.push({ x: p.roadsX[i].c + side * edge(p.roadsX[i]), z: z + rng.range(-0.3, 0.3), heading: side > 0 ? Math.PI : 0 });
    }
  for (let j = 0; j < 9; j++) if (p.roadsZ[j].parking)
    for (let i = 0; i < 8; i++) for (const side of [-1, 1]) {
      const a = p.roadsX[i].c + p.roadsX[i].w / 2 + 11, b = p.roadsX[i + 1].c - p.roadsX[i + 1].w / 2 - 11;
      for (let x = a; x < b; x += 6.4) if (rng.chance(0.3))
        p.parked.push({ x: x + rng.range(-0.3, 0.3), z: p.roadsZ[j].c + side * edge(p.roadsZ[j]), heading: side > 0 ? Math.PI / 2 : -Math.PI / 2 });
    }
}

/** Altura del suelo: calzada a 0, manzanas y aceras a CURB con un bordillo suavizado. */
export function makeGround(p: CityPlan) {
  const R = 4;
  return (x: number, z: number): number => {
    const B = p.bounds;
    const outD = Math.max(B.x0 - x, x - B.x1, B.z0 - z, z - B.z1);
    if (outD > 0) return CURB * smoothstep(0, 0.3, outD);
    let i = 0, j = 0;
    while (i < 7 && x > p.roadsX[i + 1].c) i++;
    while (j < 7 && z > p.roadsZ[j + 1].c) j++;
    const b = p.blocks[j * 8 + i];
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const qx = Math.abs(x - cx) - (b.x1 - b.x0) / 2 + R, qz = Math.abs(z - cz) - (b.z1 - b.z0) / 2 + R;
    const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - R;
    return CURB * smoothstep(0, -0.3, d);
  };
}
