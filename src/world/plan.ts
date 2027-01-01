/**
 * Plano del mapa: datos puros (sin Three.js).
 * De aquí salen a la vez la geometría, las colisiones, el minimapa, el tráfico y las misiones,
 * así que lo que se ve y lo que choca nunca se desincroniza.
 */
import type { Box } from '../core/collision';
import { within } from '../core/collision';
import { clamp, makeRng, type Rng } from '../core/util';
import { furnishAlleys, type AlleyProps, type StreetProps } from './alleys';
import { CORE, coreBlock } from './core';
import { country, emptyWild, seaPiers, type Wild } from './country';
import { fillBlock, furnishSidewalk, inBuilding, outerWalks, parkCars, type Shed } from './fill';
import { frame, signed, toLocal, toWorld, type Frame, type P } from './geo';
import { Land } from './land';
import { BENJI, COMERCIAL, cove, COVE, FRONT, MANGO, PLAZA, POLIGONO, TELMO, type BlockKind } from './map';
import { Network } from './network';
import { buildOutskirts, type Outskirts } from './outskirts';
import { dock, suburbs, type Church, type Crane, type House } from './suburbs';
import { buildTown, type Block } from './town';

export type { Block };
export interface Rect { x0: number; z0: number; x1: number; z1: number }

export const enum Style { Brick, Concrete, Glass, Stucco, Office, Deco }
/** Tamaño de la celda de ventana (ancho, alto) en metros por estilo. */
export const CELL_SIZE: [number, number][] = [[3.0, 3.3], [3.4, 3.4], [2.6, 3.6], [3.6, 3.1], [3.2, 3.6], [2.8, 3.5]];
export const SHOP_H = 4.6;
export const CURB = 0.15;
export const SIDEWALK = 4;
export const IDENT: Frame = frame(0, 0, 0);

export interface Tier extends Rect { y0: number; y1: number }
/** Qué hay al otro lado de cada pared: calle, patio o callejón, o el edificio de al lado. */
export type Side = 'calle' | 'patio' | 'medianera';
/** Las medidas van en el sistema local `f`; en el centro coincide con el mundo. */
export interface Building extends Rect {
  f: Frame;
  /** Una por pared, en el orden de `facesOf`. */
  side: Side[];
  h: number;
  style: Style;
  tint: number;
  /** Fachada en tonos pastel, como en Mango Bay. */
  pastel: boolean;
  /** Cubierta de teja a dos aguas, con la cumbrera a lo largo de la calle (San Telmo). */
  tiled: boolean;
  tiers: Tier[];
  /** Escaparates en los bajos. Sin ellos, portal y ventanas. */
  shop: boolean;
  seed: number;
  /** Edificio del centro, con todo el detalle. */
  core: boolean;
  block: number;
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
/** `w` estira la pieza a lo ancho y `c` la tiñe; sin ellos, queda como es. */
export interface PropAt { x: number; z: number; r: number; s: number; y: number; w?: number; c?: number }
export interface ParkedSpot { x: number; z: number; heading: number }
export interface FootSpot { x: number; y: number; z: number; kind: 'azotea' | 'callejón' | 'parque' | 'plaza' | 'paseo' }
export interface Strip extends Rect { f: Frame }
export interface ShopDoor { x: number; z: number; nx: number; nz: number; shop: number }

export interface CityPlan {
  net: Network;
  blocks: Block[];
  /** Contornos de los cascos urbanos, por el eje de su última calle. */
  towns: P[][];
  land: Land;
  out: Outskirts;
  buildings: Building[];
  sheds: Shed[];
  houses: House[];
  churches: Church[];
  cranes: Crane[];
  containers: PropAt[];
  parasols: PropAt[];
  caravans: PropAt[];
  /** Barcos amarrados: veleros y lanchas. */
  sails: PropAt[];
  launches: PropAt[];
  boxes: Box[];
  lamps: PropAt[];
  trees: PropAt[];
  palms: PropAt[];
  benches: PropAt[];
  bins: PropAt[];
  hydrants: PropAt[];
  bollards: PropAt[];
  hedges: Strip[];
  /** Parterres y patios con césped, y caminos de tierra (triangulados al dibujar). */
  greens: { q: P[]; path: boolean }[];
  fountains: { x: number; z: number; r: number; obelisk: boolean }[];
  /** Aceras del borde de la ciudad: polilínea del bordillo y ancho hacia fuera, troceadas donde entra una carretera. */
  walks: { a: P; b: P; c: P; d: P; sea: boolean; end0: boolean; end1: boolean }[];
  parked: ParkedSpot[];
  footSpots: FootSpot[];
  driftZones: (Strip & { name: string })[];
  garage: { x: number; z: number; building: Rect; h: number };
  /** Puertas de los locales: punto delante de la puerta, normal hacia la calle y número de local. */
  doors: ShopDoor[];
  /** Portal de la casa del jugador; `h` es la orientación al salir. */
  home: ShopDoor & { h: number };
  alley: AlleyProps;
  street: StreetProps;
  /** Rectángulo que contiene todo lo jugable. */
  limit: Rect;
  /** Zonas con alumbrado, una por ciudad: cada una tiene su textura de luz nocturna. */
  lit: Rect[];
  /** Campo, monte y costa. */
  wild: Wild;
  /** Dónde se vuelve en sí o se sale libre lejos de casa: el paseo de Mango Bay (1) y la plaza de San Telmo (2). La normal mira a la calzada. */
  away: Record<1 | 2, { x: number; z: number; nx: number; nz: number; h: number }>;
}

export function createPlan(): CityPlan {
  const net = new Network(), blocks: Block[] = [], rng = makeRng(7);
  const kind = (_x: number, _z: number, t: BlockKind, r: number): BlockKind => (t === 'O' ? (r < 0.07 ? 'Z' : 'O') : r < 0.075 ? 'P' : r < 0.1 ? 'Z' : r < 0.135 ? 'L' : t === 'R' ? (r > 0.72 ? 'B' : 'R') : r > 0.9 ? 'T' : t);
  const O = buildTown(net, BENJI, blocks, CORE, kind, (i, j) => CORE.type(i, j));
  const O2 = buildTown(net, POLIGONO, blocks, null, (x, z) => (z > -60 && x > 900 ? 'L' : 'I'));
  // Mango Bay: hoteles frente a la playa, torres detrás y pisos bajos en tonos pastel alrededor
  const O3 = buildTown(net, MANGO, blocks, null, (x, z, t, r) => {
    const d = Math.hypot(x - COVE[0], z - COVE[1]), a = Math.abs(Math.atan2(z - COVE[1], COVE[0] - x));
    if (d < 405) return 'H'; if (d < 650 && a < 0.66) return r < 0.1 ? 'P' : 'T';
    return r < 0.08 ? 'P' : r < 0.1 ? 'Z' : r < 0.125 ? 'L' : r > 0.75 ? 'B' : t;
  });
  const O4 = buildTown(net, COMERCIAL, blocks, null, (x, z, t) => (x > 2900 && z > 480 ? 'L' : t)), O5 = buildTown(net, TELMO, blocks, null, (_x, _z, t, r) => (r < 0.1 ? 'P' : t)), towns = [O, O2, O3, O4, O5];
  const out = buildOutskirts(net, towns, blocks);
  net.finish((_n, es) => es.some((e) => e.kind === 'avenida' && !e.oneway) && !es.some((e) => e.oneway));
  const land = new Land(net, blocks, towns, out);
  const plan: CityPlan = {
    net, blocks, towns, land, out, buildings: [], sheds: [], houses: [], churches: [], cranes: [], containers: [], parasols: [], caravans: [], sails: [], launches: [], boxes: [],
    lamps: [], trees: [], palms: [], benches: [], bins: [], hydrants: [], bollards: [], hedges: [], greens: [], fountains: [], walks: [],
    parked: [], footSpots: [], driftZones: [],
    garage: { x: 0, z: 0, building: { x0: 0, z0: 0, x1: 0, z1: 0 }, h: 7 }, doors: [], home: { x: 0, z: 0, nx: 0, nz: 1, shop: -1, h: 0 },
    alley: { doors: [], shutters: [], lamps: [], acs: [], dumpsters: [] }, street: { shelters: [], cabinets: [], planters: [], racks: [] },
    limit: { x0: -640, x1: 4340, z0: -1680, z1: 1510 }, lit: [{ x0: -640, x1: 1165, z0: -1180, z1: 1180 }, { x0: 2770, x1: 4340, z0: -820, z1: 1290 }, { x0: 1180, x1: 2560, z0: -820, z1: 1290 }], wild: emptyWild(), away: null!,
  };
  for (const b of blocks) if (b.core && b.type !== 'Z') coreBlock(plan, b);
  for (const b of blocks) if (!b.core || b.type === 'Z') fillBlock(plan, b, rng);
  settle(plan);
  dock(plan);
  for (const b of plan.blocks) furnishSidewalk(plan, b, rng);
  outerWalks(plan, rng);
  parkCars(plan, rng);
  { const [x, z] = cove(8, FRONT), n = net.nearest(x, z, (e) => !!e.out), m = net.nearest(...PLAZA), q = { x: 0, z: 0, hx: 0, hz: 1 }, out = ({ e, s }: typeof n, side: number, w: number) => { net.at(e, s, side * (e.w / 2 + w), q); const nx = q.hz * side, nz = -q.hx * side; return { x: q.x, z: q.z, nx, nz, h: Math.atan2(nx, nz) }; }; plan.away = { 1: out(n, n.e.out!.side, 2), 2: out(m, Math.sign(m.off), 1.3) }; }
  seaPiers(plan);
  suburbs(plan, rng);
  plan.alley = furnishAlleys(plan);
  land.index(plan.walks);
  country(plan);
  // fuera los puntos de recogida que caen dentro de una pared
  plan.footSpots = plan.footSpots.filter((s) => !plan.boxes.some((b) => b.y1 > s.y + 0.45 && b.y0 < s.y + 1.7 && within(b, s.x, s.z, 0.35)));
  return plan;
}

/** Decide qué es cada pared: calle, patio o medianera. */
function settle(p: CityPlan) {
  const by = new Map<number, Building[]>(); for (const b of p.buildings) by.has(b.block) ? by.get(b.block)!.push(b) : by.set(b.block, [b]);
  for (const b of p.buildings) {
    const k = p.blocks[b.block], mates = by.get(b.block)!, mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2;
    b.side = ([[mx, b.z1, 0, 1], [mx, b.z0, 0, -1], [b.x1, mz, 1, 0], [b.x0, mz, -1, 0]] as const).map(([x, z, nx, nz]): Side => {
      if (k.town?.name === 'Zona comercial') return 'calle'; // tiendas por los cuatro lados
      const [wx, wz] = toWorld(b.f, x + nx * 1.2, z + nz * 1.2); if (mates.some((o) => o !== b && inBuilding(o, wx, wz))) return 'medianera';
      const [ox, oz] = toWorld(b.f, x + nx * 5, z + nz * 5); return signed(k.lot, ox, oz) > 0.6 ? 'calle' : 'patio';
    });
  }
}

export const addBox = (p: CityPlan, r: Rect, y0: number, y1: number, kind: Box['kind'], f?: Frame) =>
  p.boxes.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, y0, y1, kind, f: f === IDENT ? undefined : f });
export const addPole = (p: CityPlan, x: number, z: number, half: number, h: number, kind: Box['kind'] = 'pole') =>
  p.boxes.push({ x0: x - half, x1: x + half, z0: z - half, z1: z + half, y0: 0, y1: h, kind });
/** Obstáculo centrado en un punto y girado. */
export const addTurned = (p: CityPlan, x: number, z: number, a: number, hx: number, hz: number, h: number, kind: Box['kind'] = 'fence') => addBox(p, { x0: -hx, x1: hx, z0: -hz, z1: hz }, 0, h, kind, frame(x, z, a));
export const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, z0: r.z0 + d, x1: r.x1 - d, z1: r.z1 - d });

/** Fila de bolardos que cierra el paso a los coches pero no al peatón. */
export function bollardRow(p: CityPlan, ax: number, az: number, bx: number, bz: number) {
  const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.7) - 1);
  for (let k = 1; k <= n; k++) {
    const t = k / (n + 1), x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    p.bollards.push({ x, z, r: 0, s: 1, y: CURB });
    addPole(p, x, z, 0.12, 1);
  }
}
/** r: orientación del brazo (hacia la calzada). */
export function lamp(p: CityPlan, x: number, z: number, r: number, y = CURB) {
  p.lamps.push({ x, z, r, s: 1, y });
  addPole(p, x, z, 0.13, 8 + y);
}

export function makeBuilding(p: CityPlan, r: Rect, floors: number, style: Style, rng: Rng, opt: { shop?: boolean; tower?: boolean; f?: Frame; block: number }): Building {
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
  const f = opt.f ?? IDENT, b: Building = { ...r, f, side: [], h, style, tint: rng(), tiers, shop: opt.shop ?? true, seed: rng.int(1, 200), core: f === IDENT, block: opt.block, pastel: p.blocks[opt.block].town?.name === 'Mango Bay', tiled: p.blocks[opt.block].town === TELMO, stairs: null };
  p.buildings.push(b);
  addBox(p, r, 0, tiers[0].y1, 'wall', f);
  for (let k = 1; k < tiers.length; k++) addBox(p, tiers[k], tiers[k].y0, tiers[k].y1, 'wall', f);
  return b;
}
export { toLocal, toWorld };
