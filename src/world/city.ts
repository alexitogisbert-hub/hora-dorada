/** Convierte el plano en mallas: suelo, marcas viales, edificios, mobiliario, mar y mapa de luz. */
import * as THREE from 'three';
import { clamp, makeRng } from '../core/util';
import { U, patch } from '../render/materials';
import { facesOf, isBlank } from './alleys';
import { Batcher, chunkKey, type Batch } from './batch';
import { decalAtlas, placeDecals } from './decals';
import * as Kit from './kit';
import * as Props from './props';
import { homeFront, SHOP_N, shopDoorAt, shopfronts } from './shopfronts';
import * as Tex from './textures';
import {
  CELL_SIZE, CURB, LANDING, PROMENADE, SHOP_H, SIDEWALK, STAIR_GAP, STAIR_LANE, STEPS, STEP_RUN, Style, laneOffset,
  type Building, type CityPlan, type PropAt, type Rect,
} from './plan';

const C = (h: number) => new THREE.Color(h);
const WHITE = C(0xffffff);
type RGB = [number, number, number];

export interface City {
  group: THREE.Group;
  setSignals(phase: (i: number, j: number, axis: 'x' | 'z') => 0 | 1 | 2): void;
  update(dt: number): void;
}

export async function buildCity(plan: CityPlan, tick: (label: string) => Promise<void>): Promise<City> {
  const group = new THREE.Group();
  const rng = makeRng(99);
  const std = (p: Tex.Pbr, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.normalMap, roughnessMap: p.orm, metalnessMap: p.orm, metalness: 1, roughness: 1, vertexColors: true, ...extra });
  /** Igual, con la oclusión del canal R (en las fachadas ese canal marca el vidrio). */
  const pbr = (p: Tex.Pbr, extra: THREE.MeshStandardMaterialParameters = {}) => std(p, { aoMap: p.orm, ...extra });

  await tick('Asfaltando calles');
  U.uNoise.value = Tex.noiseRGB();
  const asphalt = Tex.asphalt();
  const paving = Tex.paving();
  await tick('Levantando fachadas');
  const facades: THREE.MeshStandardMaterial[] = [];
  for (let s = 0; s < 6; s++) {
    facades.push(patch(std(Tex.facadeTexture(s as Style)), s === Style.Office || s === Style.Glass ? 'office' : 'facade'));
    await tick('Levantando fachadas');
  }
  const shopT = shopfronts(), portalT = homeFront();
  const signT = Tex.neonSigns();
  const concrete = Tex.concrete();
  const wornT = Tex.wornPaint();
  const sheet = Tex.paintedMetal();
  await tick('Envejeciendo la ciudad');
  const decalT = decalAtlas();
  const gT = Tex.textSign('Talleres Ródenas', '#ffffff', '#1d4f86');
  const railT = railTexture();
  await tick('Plantando árboles');

  const mats: Record<string, THREE.Material> = {
    paving: patch(pbr(paving), 'ground'),
    lot: patch(pbr(asphalt), 'ground'),
    concrete: patch(pbr(concrete)),
    gravel: patch(pbr(Tex.gravelRoof())),
    grass: patch(pbr(Tex.grass()), 'soil'),
    path: patch(pbr(Tex.dirtPath()), 'soil'),
    paint: patch(new THREE.MeshStandardMaterial({ map: wornT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, roughness: 0.5, vertexColors: true })),
    shop: patch(new THREE.MeshStandardMaterial({ map: shopT.map, emissiveMap: shopT.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.62, roughnessMap: shopT.orm, metalnessMap: shopT.orm, metalness: 1, roughness: 1 }), 'shop'),
    sign: patch(new THREE.MeshStandardMaterial({ map: signT.map, emissiveMap: signT.emissiveMap, emissive: 0xffffff, emissiveIntensity: 3.4, roughness: 0.5 }), 'night'),
    garage: patch(new THREE.MeshStandardMaterial({ map: gT.map, emissiveMap: gT.emissiveMap, emissive: 0xffffff, emissiveIntensity: 3.2, roughness: 0.5 }), 'night'),
    portal: patch(new THREE.MeshStandardMaterial({ map: portalT.map, emissiveMap: portalT.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.62, roughnessMap: portalT.orm, metalnessMap: portalT.orm, metalness: 1, roughness: 1 }), 'shop'),
    metal: patch(std(sheet)),
    decal: patch(new THREE.MeshStandardMaterial({ map: decalT.map, normalMap: decalT.normalMap, roughnessMap: decalT.orm, metalnessMap: decalT.orm, metalness: 1, roughness: 1, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 })),
    rail: patch(new THREE.MeshStandardMaterial({ map: railT, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6, vertexColors: true })),
    hedge: patch(new THREE.MeshStandardMaterial({ map: Tex.leafCard(), color: 0x9fb07a, roughness: 0.9, vertexColors: true, normalMap: concrete.normalMap })),
    warm: patch(new THREE.MeshStandardMaterial({ color: 0x20160c, emissive: 0xffc58a, emissiveIntensity: 1.5 }), 'night'),
  };
  (mats.hedge as THREE.MeshStandardMaterial).map!.wrapS = (mats.hedge as THREE.MeshStandardMaterial).map!.wrapT = THREE.RepeatWrapping;

  const B = new Batcher();
  groundMeshes(plan, B, group, asphalt);
  markings(plan, B);
  chooseHome(plan);
  const roofs: Roofs = { units: [], vents: [], ducts: [], dishes: [], solar: [] };
  for (const b of plan.buildings) building(plan, b, B, rng, roofs);
  garage(plan, B);
  parks(plan, B, group);
  placeDecals(plan, B);
  await tick('Fundiendo geometría');
  B.build(mats, group, {
    paint: { cast: false, order: 1 }, decal: { cast: false, order: 0.5, layer: 1 }, paving: { cast: false }, grass: { cast: false }, path: { cast: false }, lot: { cast: false },
  });
  // las fachadas se guardan con nombre f0..f5
  await tick('Encendiendo farolas');
  const FB = new Batcher();
  for (const b of plan.buildings) facade(b, FB);
  FB.build(Object.fromEntries(facades.map((m, i) => ['f' + i, m])), group, {});

  // ---- instancias
  const metalMat = patch(new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.45, metalness: 0.8 }));
  const furniture = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }));
  const lampGlow = patch(new THREE.MeshStandardMaterial({ color: 0x35302a, emissive: 0xffc07a, emissiveIntensity: 9 }), 'night');
  const lp = Props.lampPost();
  const leafMat = patch(new THREE.MeshStandardMaterial({ map: Tex.leafCard(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.75, vertexColors: true }), 'foliage');
  // piezas de superficie dura: una geometría por modelo, miles de copias
  const kit = patch(std(sheet, { side: THREE.DoubleSide })), K = (list: PropAt[], g: THREE.BufferGeometry, far: number, tints?: number[]) => scatter(group, list, g, kit, true, tints, far);
  K(roofs.units, Kit.rooftopUnit(), 150, [0xffffff, 0xe8e2d4, 0xc9d0d4]); K(roofs.vents, Kit.roofVent(), 150); K(roofs.ducts, Kit.duct(), 150); K(roofs.dishes, Kit.dish(), 150); K(roofs.solar, Kit.solar(), 150);
  const { alley, street } = plan, lamp = Kit.wallLamp(), stop = Kit.busShelter();
  K(alley.doors, Kit.serviceDoor(), 75, [0x3d5a52, 0x6e2b24, 0x47525c, 0x7a6a45]); K(alley.shutters, Kit.shutter(), 75, [0x9aa1a5, 0x5b7280, 0x8a4a35, 0x586b4c]); K(alley.acs, Kit.wallAC(), 75, [0xffffff, 0xe6decb]);
  K(alley.dumpsters, Kit.dumpster(), 90, [0x2f6b46, 0x2c4f7c, 0x8a5a24, 0x4b5054]); K(alley.lamps, lamp.body, 75);
  K(street.cabinets, Kit.cabinet(), 90, [0xffffff, 0xd8d2c0]); K(street.planters, Kit.planter(), 110); K(street.racks, Kit.bikeRack(), 80); K(street.shelters, stop.frame, 200);
  const ad = Tex.adPanel();
  scatter(group, street.shelters, stop.ad, patch(new THREE.MeshStandardMaterial({ map: ad, emissiveMap: ad, emissive: 0xffffff, emissiveIntensity: 2.2, roughness: 0.2 }), 'night'), false);
  scatter(group, street.shelters, stop.glass, patch(new THREE.MeshStandardMaterial({ color: 0x9fb4bb, transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0.2, depthWrite: false })), false);
  scatter(group, street.planters, Props.shrub(), leafMat, true);
  scatter(group, alley.lamps, lamp.head, lampGlow, false);
  scatter(group, plan.lamps, lp.pole, metalMat, true);
  scatter(group, plan.lamps, lp.head, lampGlow, false);
  const bark = Tex.dirtPath();
  const woodMat = patch(new THREE.MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, color: 0x6d5848, roughness: 0.95 }));
  const palmMat = patch(new THREE.MeshStandardMaterial({ map: Tex.palmFrond(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, vertexColors: true }), 'foliage');
  [0, 1, 2].forEach((v) => {
    const t = Props.tree(300 + v), list = plan.trees.filter((_, i) => i % 3 === v);
    scatter(group, list, t.wood, woodMat, true);
    scatter(group, list, t.leaves, leafMat, true);
  });
  const pm = Props.palm();
  scatter(group, plan.palms, pm.wood, woodMat, true);
  scatter(group, plan.palms, pm.leaves, palmMat, true);
  scatter(group, plan.benches, Props.bench(), furniture, true);
  scatter(group, plan.bins, Props.bin(), furniture, true);
  scatter(group, plan.hydrants, Props.hydrant(), furniture, true);
  scatter(group, plan.bollards, Props.bollard(), furniture, true);
  grassTufts(plan, group);

  const signals = trafficSignals(plan, group, metalMat);
  const sea = seaMesh(plan, group);
  U.uLightMap.value = lightMap(plan);
  // las superficies que usan el reflejo no pueden dibujarse dentro de él
  for (const o of group.children) if (o.name === 'paving' || o.name === 'lot') roadMeshes.push(o as THREE.Mesh);

  return {
    group,
    setSignals: signals,
    update(dt) { sea.offset.x += dt * 0.006; sea.offset.y += dt * 0.004; },
  };
}

// ---------------------------------------------------------------- suelo

function roundedRect(r: Rect, R: number): [number, number][] {
  const pts: [number, number][] = [];
  const corner = (cx: number, cz: number, a0: number) => {
    for (let k = 0; k <= 6; k++) { const a = a0 + (k / 6) * (Math.PI / 2); pts.push([cx + Math.cos(a) * R, cz - Math.sin(a) * R]); }
  };
  corner(r.x1 - R, r.z0 + R, 0);
  corner(r.x0 + R, r.z0 + R, Math.PI / 2);
  corner(r.x0 + R, r.z1 - R, Math.PI);
  corner(r.x1 - R, r.z1 - R, Math.PI * 1.5);
  return pts;
}

export const roadMeshes: THREE.Mesh[] = [];

function groundMeshes(p: CityPlan, B: Batcher, group: THREE.Group, asphalt: Tex.Pbr) {
  const { bounds: b, limit: L } = p;
  const road = patch(new THREE.MeshStandardMaterial({ map: asphalt.map, normalMap: asphalt.normalMap, roughnessMap: asphalt.orm, aoMap: asphalt.orm, roughness: 1, normalScale: new THREE.Vector2(0.9, 0.9) }), 'road');
  // plano en varias piezas para que la interpolación de la niebla sea precisa
  const g = new THREE.PlaneGeometry(b.x1 - b.x0, b.z1 - b.z0, 8, 8).rotateX(-Math.PI / 2).translate((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 9, -pos.getZ(i) / 9);
  const m = new THREE.Mesh(g, road);
  m.receiveShadow = true;
  group.add(m);
  roadMeshes.push(m);

  const kerb = C(0xb9b5ac);
  for (const bl of p.blocks) {
    const cx = (bl.x0 + bl.x1) / 2, cz = (bl.z0 + bl.z1) / 2;
    const outer = roundedRect(bl, 4), inner = roundedRect({ x0: bl.x0 + 0.28, z0: bl.z0 + 0.28, x1: bl.x1 - 0.28, z1: bl.z1 - 0.28 }, 3.75);
    B.get('paving', cx, cz).fan(inner, CURB, 1 / 5, WHITE);
    const cb = B.get('concrete', cx, cz);
    outer.forEach((a, i) => {
      const n = (i + 1) % outer.length, q = outer[n], ia = inner[i], iq = inner[n];
      cb.wall(a[0], a[1], q[0], q[1], -0.02, CURB, 0, 0, Math.hypot(q[0] - a[0], q[1] - a[1]) / 2, 0.08, kerb);
      cb.quad([a[0], CURB, a[1]], [q[0], CURB, q[1]], [iq[0], CURB, iq[1]], [ia[0], CURB, ia[1]], [0, 1, 0], [a[0] / 2, a[1] / 2, q[0] / 2, q[1] / 2, iq[0] / 2, iq[1] / 2, ia[0] / 2, ia[1] / 2], kerb);
    });
  }
  const strip = (r: Rect) => {
    const alongX = r.x1 - r.x0 > r.z1 - r.z0;
    const n = Math.ceil((alongX ? r.x1 - r.x0 : r.z1 - r.z0) / 100);
    for (let k = 0; k < n; k++) {
      const q = alongX ? { ...r, x0: r.x0 + ((r.x1 - r.x0) * k) / n, x1: r.x0 + ((r.x1 - r.x0) * (k + 1)) / n } : { ...r, z0: r.z0 + ((r.z1 - r.z0) * k) / n, z1: r.z0 + ((r.z1 - r.z0) * (k + 1)) / n };
      B.get('paving', (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2).flat(q.x0, q.z0, q.x1, q.z1, CURB, 1 / 5, WHITE);
    }
  };
  strip({ x0: b.x0, x1: L.x1, z0: L.z0, z1: b.z0 }); strip({ x0: b.x0, x1: L.x1, z0: b.z1, z1: L.z1 });
  strip({ x0: b.x1, x1: L.x1, z0: b.z0, z1: b.z1 }); strip({ x0: p.seaX, x1: b.x0, z0: L.z0, z1: L.z1 });
  const k = (ax: number, az: number, bx: number, bz: number) => B.get('concrete', (ax + bx) / 2, (az + bz) / 2).wall(ax, az, bx, bz, -0.02, CURB, 0, 0, Math.hypot(bx - ax, bz - az) / 2, 0.08, kerb);
  k(b.x0, b.z0, b.x1, b.z0); k(b.x1, b.z1, b.x0, b.z1); k(b.x1, b.z0, b.x1, b.z1); k(b.x0, b.z1, b.x0, b.z0);
  // muro del malecón y barandilla
  for (let z = L.z0; z < L.z1; z += 40) {
    const z1 = Math.min(L.z1, z + 40), c = B.get('concrete', p.seaX, z + 20);
    c.wall(p.seaX, z, p.seaX, z1, -4, CURB, 0, 0, (z1 - z) / 3, 1.4, C(0x8f8b82));
    c.box(p.seaX, CURB, z, p.seaX + 0.45, CURB + 0.42, z1, 1 / 3, C(0xcfcabd));
    const r = B.get('rail', p.seaX, z + 20), n = (z1 - z) / 1.2;
    r.wall(p.seaX + 0.22, z, p.seaX + 0.22, z1, CURB + 0.42, CURB + 1.12, 0, 0, n, 1, C(0xdfe3e6));
  }
}

function markings(p: CityPlan, B: Batcher) {
  const W = C(0xe8e6df);
  const Y = 0.012;
  const mark = (vertical: boolean, axis: number, off: number, a: number, b: number, w: number, y = Y) => {
    const c = axis + off;
    if (vertical) B.get('paint', c, (a + b) / 2).flat(c - w / 2, a, c + w / 2, b, y, 0.31, W);
    else B.get('paint', (a + b) / 2, c).flat(a, c - w / 2, b, c + w / 2, y, 0.31, W);
  };
  const run = (vertical: boolean) => {
    const R = vertical ? p.roadsX : p.roadsZ, X = vertical ? p.roadsZ : p.roadsX;
    R.forEach((r) => {
      for (let k = 0; k < 8; k++) {
        const a = X[k].c + X[k].w / 2, b = X[k + 1].c - X[k + 1].w / 2;
        const s = a + 6.5, e = b - 6.5;
        if (r.lanes === 2) { mark(vertical, r.c, -0.14, s, e, 0.12); mark(vertical, r.c, 0.14, s, e, 0.12); }
        else for (let q = s; q < e - 2; q += 6.5) mark(vertical, r.c, 0, q, q + 2.8, 0.13);
        if (r.lanes === 2) for (const sd of [-1, 1]) for (let q = s; q < e - 2; q += 7.5) mark(vertical, r.c, sd * 3.75, q, q + 2.6, 0.13);
        for (const sd of [-1, 1]) mark(vertical, r.c, sd * (r.parking ? r.w / 2 - 2.45 : r.w / 2 - 0.35), s, e, 0.11);
        // paso de cebra y línea de detención en ambos extremos
        const n = Math.floor((r.w - 1.2) / 1.05);
        for (let i = 0; i < n; i++) {
          const o = -((n - 1) * 1.05) / 2 + i * 1.05;
          mark(vertical, r.c, o, a + 1.1, a + 4.1, 0.52); mark(vertical, r.c, o, b - 4.1, b - 1.1, 0.52);
        }
        const half = (r.parking ? r.w / 2 - 2.5 : r.w / 2 - 0.4) - 0.3;
        // sentido: circulación por la derecha
        const rightAtEnd = vertical ? -1 : 1;
        mark(vertical, r.c, rightAtEnd * (half / 2 + 0.25), b - 5.5, b - 5.05, half);
        mark(vertical, r.c, -rightAtEnd * (half / 2 + 0.25), a + 5.05, a + 5.5, half);
      }
    });
  };
  run(true); run(false);
  for (const z of p.driftZones) {
    const cx = (z.x0 + z.x1) / 2, cz = (z.z0 + z.z1) / 2;
    B.get('lot', cx, cz).flat(z.x0, z.z0, z.x1, z.z1, CURB + 0.012, 1 / 9, C(0xf4f0ea));
    for (const [za, zb] of [[z.z0 + 0.8, z.z0 + 5.6], [z.z1 - 5.6, z.z1 - 0.8]]) for (let x = z.x0 + 1; x < z.x1; x += 2.7) mark(true, x, 0, za, zb, 0.11, CURB + 0.02);
    for (const r of [13, 21]) for (let k = 0; k < 40; k += 2) {
      const a = (k / 40) * 6.2832, a2 = ((k + 1) / 40) * 6.2832, w = 0.09;
      const q = (t: number, rr: number) => [cx + Math.cos(t) * rr * 1.25, CURB + 0.02, cz + Math.sin(t) * rr * 0.72];
      B.get('paint', cx, cz).quad(q(a, r + w), q(a, r - w), q(a2, r - w), q(a2, r + w), [0, 1, 0], [0, 0, 0.1, 0, 0.1, 0.6, 0, 0.6], C(0xffb43d));
    }
  }
}

// ---------------------------------------------------------------- edificios

const TINTS: Record<number, number[]> = {
  [Style.Brick]: [0xffffff, 0xe6d2c4, 0xc9b7ab, 0xffe6d2, 0xd8d0d0],
  [Style.Concrete]: [0xffffff, 0xe9e4da, 0xcfd3d6, 0xf3e6d2],
  [Style.Glass]: [0xffffff, 0xcfe6ee, 0xe6dcc8, 0xb9cdd8],
  [Style.Stucco]: [0xffffff, 0xffdcb2, 0xf4bfa0, 0xe9d9c9, 0xffeccf, 0xd8dfd0],
  [Style.Office]: [0xffffff, 0xe6d8c4, 0xcfcac4, 0xdfe6ea],
  [Style.Deco]: [0xffffff, 0xf2dfc2, 0xd9cbb9, 0xe9d2ba],
};
const tintOf = (b: Building) => { const t = TINTS[b.style]; return C(t[Math.floor(b.tint * t.length * 0.999)]); };

const faces = (r: Rect): [number, number, number, number][] => [
  [r.x0, r.z1, r.x1, r.z1], [r.x1, r.z0, r.x0, r.z0], [r.x1, r.z1, r.x1, r.z0], [r.x0, r.z0, r.x0, r.z1],
];

function facade(b: Building, B: Batcher) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, out = B.get('f' + b.style, cx, cz), tint = tintOf(b);
  const [cw, ch] = CELL_SIZE[b.style], base = SHOP_H + CURB;
  for (const t of b.tiers) faces(t).forEach(([ax, az, bx, bz], fi) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / cw));
    const u0 = b.seed + fi * 37, v0 = Math.round((t.y0 - base) / ch) + (b.seed % 8), v1 = v0 + Math.round((t.y1 - t.y0) / ch);
    out.wall(ax, az, bx, bz, t.y0, t.y1, u0 / 8, v0 / 8, (u0 + n) / 8, v1 / 8, tint);
  });
}

/** El portal más cercano al punto de salida: la casa del jugador. */
function chooseHome(plan: CityPlan) {
  const X = plan.roadsX[4].c + 30, Z = plan.roadsZ[2].c; let best = 1e9;
  for (const b of plan.buildings) for (const f of facesOf(b)) {
    if (isBlank(plan, b, f) || b.stairs) continue;
    const [ax, az, bx, bz] = f, len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 8)), nx = -(bz - az) / len, nz = (bx - ax) / len;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, d = Math.hypot(x - X, z - Z); if (d < best) { best = d; plan.home = { x: x + nx * 0.75, z: z + nz * 0.75, nx, nz, shop: -1, h: Math.atan2(nx, nz) }; } }
  }
}
const deck: number[] = [];
interface Roofs { units: PropAt[]; vents: PropAt[]; ducts: PropAt[]; dishes: PropAt[]; solar: PropAt[] }

function building(plan: CityPlan, b: Building, B: Batcher, rng: ReturnType<typeof makeRng>, roofs: Roofs) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const con = B.get('concrete', cx, cz), shop = B.get('shop', cx, cz), roof = B.get('gravel', cx, cz), metal = B.get('metal', cx, cz);
  const tint = tintOf(b), stone = C(0xd8d2c6).lerp(tint, 0.6);
  // planta baja: se reparten los locales sin repetir hasta agotar la baraja
  const deal = () => { if (!deck.length) { for (let i = 0; i < SHOP_N * SHOP_N; i++) deck.push(i); for (let i = deck.length - 1; i > 0; i--) { const j = rng.int(0, i); [deck[i], deck[j]] = [deck[j], deck[i]]; } } return deck.pop()!; };
  for (const f of facesOf(b)) {
    const [ax, az, bx, bz] = f, len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 8));
    if (isBlank(plan, b, f)) { // trasera sin escaparates
      con.wall(ax, az, bx, bz, 0, SHOP_H + CURB, 0, 0, len / 2.4, 2, C(0xe2dacd).lerp(tint, 0.35));
      continue;
    }
    for (let i = 0; i < n; i++) {
      const nx = -(bz - az) / len, nz = (bx - ax) / len, H = plan.home, mx = ax + ((bx - ax) * (i + 0.5)) / n, mz = az + ((bz - az) * (i + 0.5)) / n;
      if (Math.hypot(mx + nx * 0.75 - H.x, mz + nz * 0.75 - H.z) < 0.1) { // el portal de casa
        B.get('portal', cx, cz).wall(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, ax + ((bx - ax) * (i + 1)) / n, az + ((bz - az) * (i + 1)) / n, 0, SHOP_H + CURB, 0, 0, 1, 1, WHITE);
        continue;
      }
      const s = deal(), q = 1 / SHOP_N, u = (s % SHOP_N) * q, v = 1 - q - Math.floor(s / SHOP_N) * q, e = 0.0012;
      const p = (t: number) => [ax + (bx - ax) * t, az + (bz - az) * t];
      const [x0, z0] = p(i / n), [x1, z1] = p((i + 1) / n);
      shop.wall(x0, z0, x1, z1, 0, SHOP_H + CURB, u + e, v + e, u + q - e, v + q - e, WHITE);
      const [qx, qz] = p((i + shopDoorAt(s)) / n); plan.doors.push({ x: qx + nx * 0.75, z: qz + nz * 0.75, nx, nz, shop: s });
      // pilastra entre locales
      if (i > 0) con.box(x0 - 0.17, 0, z0 - 0.17, x0 + 0.17, SHOP_H, z0 + 0.17, 0.4, stone, false);
      // toldo
      if (rng.chance(0.4)) awning(B.get('concrete', cx, cz), x0, z0, x1, z1, C(rng.pick([0x9c2b25, 0x23513f, 0x1f3d63, 0xb9812d, 0xd9d2c2])));
    }
  }
  const o = 0.16 + b.tint * 0.17;
  moulding(con, b, SHOP_H + CURB - 0.06, [[0, 0], [o * 0.45, 0.02], [o * 0.6, 0.1], [o, 0.17], [o, 0.29], [o * 0.9, 0.34], [0, 0.36]], stone);
  b.tiers.forEach((t, k) => {
    const last = k === b.tiers.length - 1;
    roof.flat(t.x0, t.z0, t.x1, t.z1, t.y1 + 0.004, 1 / 5, WHITE);
    const T = 0.3, y0 = t.y1, y1 = t.y1 + (last ? 0.95 : 0.7);
    const px = (xa: number, xb: number, za: number, zb: number) => con.box(xa, y0, za, xb, y1, zb, 0.4, stone, false);
    let gap: [number, number] | null = null;
    if (b.stairs) {
      const s = b.stairs, len = STEPS * STEP_RUN;
      gap = (s.flights - 1) % 2 === 0 ? [s.z0 + LANDING + len, s.z0 + 2 * LANDING + len] : [s.z0, s.z0 + LANDING];
    }
    const side = (x0: number, x1: number, isStair: boolean) => {
      if (isStair && gap) { px(x0, x1, t.z0, gap[0]); px(x0, x1, gap[1], t.z1); } else px(x0, x1, t.z0, t.z1);
    };
    side(t.x0, t.x0 + T, b.stairs?.side === -1); side(t.x1 - T, t.x1, b.stairs?.side === 1);
    px(t.x0 + T, t.x1 - T, t.z0, t.z0 + T); px(t.x0 + T, t.x1 - T, t.z1 - T, t.z1);
    if (b.style !== Style.Glass && !b.stairs) {
      const e = o * 1.7; // cornisa moldurada
      moulding(con, t, y0 - 0.55, [[0, 0], [e * 0.25, 0.03], [e * 0.3, 0.14], [e * 0.62, 0.24], [e * 0.7, 0.36], [e, 0.42], [e, 0.56], [e * 0.88, 0.62], [0, 0.66]], stone);
    }
    if (last && !b.stairs) rooftop(t, y0, B, rng, b, roofs);
  });
  if (b.stairs) stairs(b, B);
  if (b.style === Style.Stucco) balconies(b, B, rng);
  if (b.style === Style.Brick && !b.stairs) {
    // bajantes
    for (const [x, z] of [[b.x0 + 0.5, b.z1 + 0.1], [b.x1 - 0.5, b.z0 - 0.1]]) metal.box(x - 0.06, CURB, z - 0.06, x + 0.06, b.h, z + 0.06, 1, C(0x3a3330), false);
  }
  if (!b.ring && b.h > 13 && rng.chance(0.42)) {
    const k = rng.int(0, 7), left = rng.chance(0.5), sx = left ? b.x0 - 0.95 : b.x1 + 0.95, front = rng.chance(0.5) ? b.z0 + 1.2 : b.z1 - 1.2;
    neon.push({ x: sx, z: front, k });
    const s = B.get('sign', cx, cz), u0 = k / 8 + 0.004, u1 = (k + 1) / 8 - 0.004, y0 = 6.2, y1 = 11.4;
    s.wall(sx - 0.65, front + 0.12, sx + 0.65, front + 0.12, y0, y1, u0, 0, u1, 1, WHITE);
    s.wall(sx + 0.65, front - 0.12, sx - 0.65, front - 0.12, y0, y1, u0, 0, u1, 1, WHITE);
    metal.box(sx - 0.67, y0 - 0.02, front - 0.115, sx + 0.67, y1 + 0.02, front + 0.115, 1, C(0x1c1d20));
    for (const y of [7, 10.6]) metal.box(left ? sx : b.x1, y, front - 0.04, left ? b.x0 : sx, y + 0.08, front + 0.04, 1, C(0x1c1d20));
  }
}
const neon: { x: number; z: number; k: number }[] = [];

/** Moldura corrida: extruye un perfil (saliente, altura) alrededor del rectángulo, con ingletes en las esquinas. */
function moulding(con: Batch, r: Rect, y: number, prof: [number, number][], col: THREE.Color) {
  for (let k = 0; k < prof.length - 1; k++) {
    const [o0, h0] = prof[k], [o1, h1] = prof[k + 1], l = Math.hypot(h1 - h0, o1 - o0) || 1, up = -(o1 - o0) / l, side = (h1 - h0) / l;
    const at = (o: number): Rect => ({ x0: r.x0 - o, x1: r.x1 + o, z0: r.z0 - o, z1: r.z1 + o }), A = faces(at(o0)), E = faces(at(o1));
    A.forEach(([ax, az, bx, bz], i) => {
      const [cx, cz, dx, dz] = E[i], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L, v = k * 0.12;
      con.quad([ax, y + h0, az], [bx, y + h0, bz], [dx, y + h1, dz], [cx, y + h1, cz], [nx * side, up, nz * side], [0, v, L * 0.4, v, L * 0.4, v + 0.1, 0, v + 0.1], col);
    });
  }
}

function awning(con: ReturnType<Batcher['get']>, ax: number, az: number, bx: number, bz: number, col: THREE.Color) {
  const l = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / l, tz = (bz - az) / l, nx = -tz, nz = tx, m = 0.3, d = 1.25;
  const A = [ax + tx * m, az + tz * m], E = [bx - tx * m, bz - tz * m], y0 = 3.02, y1 = 3.62;
  const n = [nx * 0.42, 0.9, nz * 0.42];
  const p = (q: number[], y: number, k: number) => [q[0] + nx * k, y, q[1] + nz * k];
  con.quad(p(A, y0, d), p(E, y0, d), p(E, y1, 0.02), p(A, y1, 0.02), n, [0, 0, 2, 0, 2, 1, 0, 1], col);
  con.quad(p(E, y0, d), p(A, y0, d), p(A, y1, 0.02), p(E, y1, 0.02), [0, -1, 0], [0, 0, 2, 0, 2, 1, 0, 1], col);
  con.quad(p(A, y0 - 0.22, d), p(E, y0 - 0.22, d), p(E, y0, d), p(A, y0, d), [nx, 0, nz], [0, 0, 2, 0, 2, 0.2, 0, 0.2], col);
}

function rooftop(t: Rect, y: number, B: Batcher, rng: ReturnType<typeof makeRng>, b: Building, roofs: Roofs) {
  const cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2, metal = B.get('metal', (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2), con = B.get('concrete', (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  const w = t.x1 - t.x0, d = t.z1 - t.z0;
  con.box(cx - 2, y, cz - 1.6, cx + 2, y + 2.8, cz + 1.6, 0.4, C(0xbdb8ae), false);
  // equipos en una rejilla alrededor del casetón, para que no se pisen
  const nx = Math.max(1, Math.floor((w - 4) / 5)), nz = Math.max(1, Math.floor((d - 4) / 4.6)), lists = [roofs.units, roofs.units, roofs.vents, roofs.vents, roofs.ducts, roofs.dishes, roofs.solar, roofs.solar];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = t.x0 + 2 + ((i + 0.5) * (w - 4)) / nx, z = t.z0 + 2 + ((j + 0.5) * (d - 4)) / nz;
    if (!rng.chance(0.42) || (Math.abs(x - cx) < 3.9 && Math.abs(z - cz) < 3) || (b.style === Style.Brick && Math.hypot(x - cx - w * 0.25, z - cz + d * 0.25) < 3.4)) continue;
    rng.pick(lists).push({ x, z, y, r: (rng.int(0, 3) * Math.PI) / 2, s: 1 });
  }
  if (b.style === Style.Brick && rng.chance(0.6)) {
    const m = new THREE.Matrix4(), x = cx + w * 0.25, z = cz - d * 0.25;
    metal.add(new THREE.CylinderGeometry(1.5, 1.5, 3, 14), m.makeTranslation(x, y + 4, z), C(0x6b4a33));
    metal.add(new THREE.ConeGeometry(1.7, 1.1, 14), m.makeTranslation(x, y + 6, z), C(0x4a4d50));
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) metal.box(x + a - 0.08, y, z + c - 0.08, x + a + 0.08, y + 2.6, z + c + 0.08, 1, C(0x3b3d40), false);
  }
  if (b.h > 45) {
    metal.box(cx - 0.12, y + 2.8, cz - 0.12, cx + 0.12, y + 14, cz + 0.12, 1, C(0x9aa0a5), false);
    B.get('warm', (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2).box(cx - 0.2, y + 14, cz - 0.2, cx + 0.2, y + 14.4, cz + 0.2, 1, WHITE);
  }
}

function balconies(b: Building, B: Batcher, rng: ReturnType<typeof makeRng>) {
  const [cw, ch] = CELL_SIZE[Style.Stucco], cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const con = B.get('concrete', cx, cz), rail = B.get('rail', cx, cz), dark = C(0x26282b), slab = C(0xe6dccb);
  faces(b).forEach(([ax, az, bx, bz], fi) => {
    if (b.stairs && ((b.stairs.side === 1 && fi === 2) || (b.stairs.side === -1 && fi === 3))) return;
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / cw)), tx = (bx - ax) / len, tz = (bz - az) / len, nx = -tz, nz = tx;
    for (let c = 0; c < n; c++) {
      if (!rng.chance(0.5)) continue;
      const m = ((c + 0.5) / n) * len, w = 1.15, dep = 0.85;
      for (let y = b.tiers[0].y0; y < b.h - 1; y += ch) {
        const P = (t: number, o: number): [number, number] => [ax + tx * (m + t) + nx * o, az + tz * (m + t) + nz * o];
        const [x0, z0] = P(-w, 0), [x1, z1] = P(w, dep);
        con.box(x0, y + 0.2, z0, x1, y + 0.34, z1, 0.4, slab);
        const [fa, fb] = [P(-w, dep), P(w, dep)], [ba, bb] = [P(-w, 0), P(w, 0)];
        rail.wall(fa[0], fa[1], fb[0], fb[1], y + 0.34, y + 1.32, 0, 0, 2, 1, dark);
        rail.wall(ba[0], ba[1], fa[0], fa[1], y + 0.34, y + 1.32, 0, 0, 0.75, 1, dark);
        rail.wall(fb[0], fb[1], bb[0], bb[1], y + 0.34, y + 1.32, 0, 0, 0.75, 1, dark);
      }
    }
  });
}

function stairs(b: Building, B: Batcher) {
  const s = b.stairs!, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const m = B.get('metal', cx, cz), r = B.get('rail', cx, cz), col = C(0x7a3d2a), dark = C(0x51301f);
  const X = (o: number) => s.wallX + s.side * o;
  const zA = s.z0 + LANDING, zB = zA + STEPS * STEP_RUN, zE = zB + LANDING, out = STAIR_GAP + 2 * STAIR_LANE + 0.08;
  for (let f = 0; f < s.flights; f++) {
    const up = f % 2 === 0, o0 = STAIR_GAP + (up ? STAIR_LANE + 0.05 : 0), base = CURB + f * s.rise;
    for (let k = 0; k < STEPS; k++) {
      const z = up ? zA + k * STEP_RUN : zB - (k + 1) * STEP_RUN, y = base + ((k + 1) * s.rise) / STEPS;
      m.box(X(o0), y - 0.05, z - 0.02, X(o0 + STAIR_LANE), y, z + STEP_RUN + 0.02, 1, col);
    }
    // zancas y barandillas inclinadas
    const ya = base + (up ? 0 : s.rise), yb = base + (up ? s.rise : 0);
    for (const o of [o0, o0 + STAIR_LANE]) {
      const x = X(o);
      for (const nn of [-1, 1]) m.quad([x, ya - 0.12, zA], [x, yb - 0.12, zB], [x, yb + 0.14, zB], [x, ya + 0.14, zA], [nn, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], dark);
      m.quad([x, yb - 0.12, zB], [x, ya - 0.12, zA], [x, ya + 0.14, zA], [x, yb + 0.14, zB], [1, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], dark);
    }
    const xo = X(up ? o0 + STAIR_LANE : o0 + STAIR_LANE);
    r.quad([xo, ya + 0.1, zA], [xo, yb + 0.1, zB], [xo, yb + 1.1, zB], [xo, ya + 1.1, zA], [s.side, 0, 0], [0, 0, 3.4, 0, 3.4, 1, 0, 1], dark);
    const y = CURB + (f + 1) * s.rise, [la, lb] = up ? [zB, zE] : [s.z0, zA];
    m.box(X(0), y - 0.12, la, X(out), y, lb, 1, col);
    r.wall(X(out), la, X(out), lb, y, y + 1.05, 0, 0, 1.2, 1, dark);
    const ze = up ? zE - 0.02 : s.z0 + 0.02;
    r.wall(X(0), ze, X(out), ze, y, y + 1.05, 0, 0, 2.2, 1, dark);
    if (f === s.flights - 1 || f % 2 === 0) for (const o of [0.12, out - 0.06]) m.box(X(o) - 0.04, CURB, ze - 0.04, X(o) + 0.04, y, ze + 0.04, 1, dark, false);
  }
}

function railTexture() {
  const [c, x] = Tex.canvas(128);
  x.clearRect(0, 0, 128, 128); x.fillStyle = '#fff';
  x.fillRect(0, 0, 128, 10); x.fillRect(0, 112, 128, 7);
  for (let i = 0; i < 8; i++) x.fillRect(i * 16 + 6, 0, 4, 128);
  return Tex.toTexture(c, true);
}

function garage(p: CityPlan, B: Batcher) {
  const { building: g, h } = p.garage, cx = (g.x0 + g.x1) / 2, cz = (g.z0 + g.z1) / 2;
  const con = B.get('concrete', cx, cz), metal = B.get('metal', cx, cz), warm = B.get('warm', cx, cz);
  con.box(g.x0, 0, g.z0, g.x1, h, g.z1, 0.33, C(0xb7b2aa), false);
  con.box(g.x0 - 0.25, h - 0.5, g.z0 - 0.25, g.x1 + 0.25, h + 0.4, g.z1 + 0.25, 0.4, C(0x3b3f45));
  const n = 5, w = (g.x1 - g.x0) / n;
  for (let i = 0; i < n; i++) {
    const x = g.x0 + w * (i + 0.5), z = g.z1;
    metal.box(x - w * 0.4, CURB, z, x + w * 0.4, 4.3, z + 0.07, 1, C(0x2a2d31), false);
    if (i % 2 === 0) { // puerta abierta: interior iluminado
      warm.wall(x - w * 0.36, z + 0.09, x + w * 0.36, z + 0.09, CURB, 4, 0, 0, 1, 1, WHITE);
      metal.box(x - w * 0.36, 3.3, z + 0.08, x + w * 0.36, 4, z + 0.12, 1, C(0x50555b));
      metal.box(x - 1.9, 0.9, z + 0.1, x + 1.9, 1.05, z + 0.12, 1, C(0x18191b));
      for (const s of [-1.6, 1.6]) metal.box(x + s - 0.1, CURB, z + 0.1, x + s + 0.1, 3, z + 0.13, 1, C(0x18191b));
    } else for (let k = 0; k < 9; k++) metal.box(x - w * 0.37, 0.3 + k * 0.44, z + 0.07, x + w * 0.37, 0.34 + k * 0.44, z + 0.1, 1, C(0x5b6067));
  }
  B.get('garage', cx, cz).wall(cx - 9, g.z1 + 0.32, cx + 9, g.z1 + 0.32, 4.7, 7.2, 0, 0, 1, 1, WHITE);
  B.get('lot', cx, cz).flat(g.x0, g.z1, g.x1, g.z1 + 17, CURB + 0.012, 1 / 9, C(0xf4f0ea));
}

function parks(p: CityPlan, B: Batcher, group: THREE.Group) {
  const stone = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
  const water = patch(new THREE.MeshStandardMaterial({ color: 0x1c3a42, roughness: 0.05, metalness: 0.2 }));
  const fountain = (x: number, z: number, r: number) => {
    const f = Props.fountain(r);
    for (const [g, m] of [[f.stone, stone], [f.water, water]] as const) {
      const q = new THREE.Mesh(g, m); q.position.set(x, CURB, z); q.castShadow = q.receiveShadow = true; group.add(q);
    }
  };
  for (const b of p.blocks) {
    const r = { x0: b.x0 + SIDEWALK, x1: b.x1 - SIDEWALK, z0: b.z0 + SIDEWALK, z1: b.z1 - SIDEWALK };
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    if (b.type === 'P') {
      B.get('grass', cx, cz).flat(r.x0, r.z0, r.x1, r.z1, CURB + 0.01, 1 / 4, WHITE);
      const path = B.get('path', cx, cz);
      path.flat(cx - 2.3, r.z0, cx + 2.3, r.z1, CURB + 0.022, 1 / 4, WHITE);
      path.flat(r.x0, cz - 2.3, cx - 2.3, cz + 2.3, CURB + 0.022, 1 / 4, WHITE); path.flat(cx + 2.3, cz - 2.3, r.x1, cz + 2.3, CURB + 0.022, 1 / 4, WHITE);
      const ring: [number, number][] = [];
      for (let k = 0; k < 40; k++) { const a = (k / 40) * 6.2832; ring.push([cx + Math.cos(a) * 10, cz - Math.sin(a) * 10]); }
      path.fan(ring, CURB + 0.028, 1 / 4, WHITE);
      fountain(cx, cz, 2.9);
    }
    if (b.type === 'Z') {
      fountain(cx, cz, 4.8);
      const ob = new THREE.Mesh(Props.merged([new THREE.CylinderGeometry(0.42, 0.78, 8.6, 4).rotateY(Math.PI / 4).translate(0, 5.2, 0), new THREE.ConeGeometry(0.42, 0.8, 4).rotateY(Math.PI / 4).translate(0, 9.9, 0), Props.boxAt(1.9, 1.2, 1.9, 0, 0.5, 0)].map((g) => { const n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.62), 3)); return g; })), stone);
      ob.position.set(cx, CURB, cz); ob.castShadow = true; group.add(ob);
    }
  }
  for (const h of p.hedges) B.get('hedge', (h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2).box(h.x0, CURB, h.z0, h.x1, 1.15, h.z1, 0.9, C(0xffffff), false);
}

function grassTufts(p: CityPlan, group: THREE.Group) {
  const g = Props.merged([0, 1].map((k) => new THREE.PlaneGeometry(0.75, 0.36).translate(0, 0.17, 0).rotateY((k * Math.PI) / 2)));
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  const mat = patch(new THREE.MeshStandardMaterial({ map: Tex.grassBlades(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9 }), 'foliage');
  const rng = makeRng(8);
  for (const b of p.blocks) if (b.type === 'P') {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, list: PropAt[] = [];
    for (let k = 0; k < 2600; k++) {
      const x = rng.range(b.x0 + 5, b.x1 - 5), z = rng.range(b.z0 + 5, b.z1 - 5);
      if (Math.abs(x - cx) < 2.7 || Math.abs(z - cz) < 2.7 || Math.hypot(x - cx, z - cz) < 10.4) continue;
      list.push({ x, z, r: rng.range(0, 3.1), s: rng.range(0.7, 1.35), y: CURB });
    }
    const m = instances(list, g, mat); m.receiveShadow = true; m.layers.set(1); group.add(m);
  }
}

// ---------------------------------------------------------------- instancias

const dummy = new THREE.Object3D();
function instances(list: PropAt[], g: THREE.BufferGeometry, mat: THREE.Material, tints?: number[]) {
  const m = new THREE.InstancedMesh(g, mat, list.length), c = new THREE.Color();
  list.forEach((a, i) => {
    dummy.position.set(a.x, a.y, a.z); dummy.rotation.set(0, a.r, 0); dummy.scale.setScalar(a.s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
    // color y desgaste propios de cada copia, derivados de su posición
    if (tints) { const h = Math.abs(Math.sin(a.x * 12.9898 + a.z * 78.233) * 43758.5453) % 1; m.setColorAt(i, c.set(tints[Math.floor(h * tints.length)]).multiplyScalar(0.82 + ((h * 37) % 1) * 0.3)); }
  });
  m.computeBoundingSphere();
  return m;
}
/** Piezas pequeñas que solo se dibujan de cerca (y nunca en el reflejo). */
const details: { m: THREE.InstancedMesh; far: number }[] = [];
export function cullDetails(cam: THREE.Vector3, k: number) {
  for (const { m, far } of details) { const s = m.boundingSphere!; m.visible = s.center.distanceTo(cam) - s.radius < far * k; }
}
/** Reparte instancias por sectores para que se descarten fuera de cámara. */
function scatter(group: THREE.Group, list: PropAt[], g: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, tints?: number[], far = 0) {
  const by = new Map<string, PropAt[]>();
  for (const a of list) { const k = far ? `${Math.floor(a.x / 48)},${Math.floor(a.z / 48)}` : chunkKey(a.x, a.z); by.has(k) ? by.get(k)!.push(a) : by.set(k, [a]); }
  for (const l of by.values()) { const m = instances(l, g, mat, tints); m.castShadow = cast; m.receiveShadow = cast; group.add(m); if (far) { m.layers.set(1); details.push({ m, far }); } }
}

function trafficSignals(p: CityPlan, group: THREE.Group, metal: THREE.Material): City['setSignals'] {
  const { pole, heads } = Props.trafficLight();
  const list: PropAt[] = [], who: { i: number; j: number; axis: 'x' | 'z' }[] = [];
  for (const j of p.junctions) {
    if (!j.lights) continue;
    // [dirección de avance, eje]; solo donde existe la calle de llegada
    for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      if ((dz === 1 && j.j === 0) || (dz === -1 && j.j === 8) || (dx === 1 && j.i === 0) || (dx === -1 && j.i === 8)) continue;
      const rx = -dz, rz = dx; // derecha del conductor
      const x = j.x - dx * (j.hx + 5.6) + rx * (j.hx + 0.7), z = j.z - dz * (j.hz + 5.6) + rz * (j.hz + 0.7);
      list.push({ x, z, r: Math.atan2(-dx, -dz), s: 1, y: CURB });
      who.push({ i: j.i, j: j.j, axis: dx ? 'x' : 'z' });
    }
  }
  scatter(group, list, pole, metal, true);
  const lens = new THREE.CircleGeometry(1, 14);
  const m = new THREE.InstancedMesh(lens, new THREE.MeshBasicMaterial({ toneMapped: false }), list.length * heads.length * 3);
  const e = new THREE.Object3D(), root = new THREE.Object3D(); root.add(e);
  let n = 0;
  for (const a of list) {
    root.position.set(a.x, a.y, a.z); root.rotation.y = a.r;
    for (const [x, y, z, r] of heads) for (let k = 0; k < 3; k++) {
      e.position.set(x, y + (1 - k) * r * 2.75, z); e.scale.setScalar(r); root.updateMatrixWorld(true); m.setMatrixAt(n++, e.matrixWorld);
    }
  }
  const on: RGB[] = [[9, 0.5, 0.25], [8, 4.2, 0.3], [0.4, 7, 2.2]], off: RGB[] = [[0.09, 0.01, 0.01], [0.08, 0.05, 0.01], [0.01, 0.07, 0.03]];
  const c = new THREE.Color();
  m.frustumCulled = false;
  group.add(m);
  return (phase) => {
    let q = 0;
    for (const w of who) {
      const s = phase(w.i, w.j, w.axis); // 0 rojo, 1 ámbar, 2 verde
      for (let h = 0; h < heads.length; h++) for (let k = 0; k < 3; k++) m.setColorAt(q++, c.setRGB(...(k === s ? on[k] : off[k])));
    }
    m.instanceColor!.needsUpdate = true;
  };
}

function seaMesh(p: CityPlan, group: THREE.Group) {
  const N = 256, a = Tex.tileNoise(N, 6, 5, 201);
  const data = new Uint8Array(N * N * 4), m1 = N - 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (a[y * N + ((x - 1) & m1)] - a[y * N + ((x + 1) & m1)]) * 7, dy = (a[((y - 1) & m1) * N + x] - a[((y + 1) & m1) * N + x]) * 7, l = 1 / Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    data[i] = (dx * l * 0.5 + 0.5) * 255; data[i + 1] = (dy * l * 0.5 + 0.5) * 255; data[i + 2] = (l * 0.5 + 0.5) * 255; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.repeat.set(150, 170); t.needsUpdate = true;
  const mat = patch(new THREE.MeshStandardMaterial({ color: 0x0c2a33, roughness: 0.16, metalness: 0.1, normalMap: t, normalScale: new THREE.Vector2(0.7, 0.7) }));
  const g = new THREE.PlaneGeometry(2200, 2600, 12, 12).rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.position.set(p.seaX - 1100, -1.6, 0); group.add(m);
  void PROMENADE;
  return t;
}

// ---------------------------------------------------------------- luz nocturna de toda la ciudad en una textura

function lightMap(p: CityPlan): THREE.Texture {
  const N = 2048, m = 34, L = p.limit;
  const x0 = L.x0 - m, z0 = L.z0 - m, W = L.x1 - L.x0 + 2 * m, D = L.z1 - L.z0 + 2 * m;
  const [c, x] = Tex.canvas(N);
  x.fillStyle = '#04050a'; x.fillRect(0, 0, N, N);
  x.globalCompositeOperation = 'lighter';
  const sx = N / W, sz = N / D;
  const blob = (wx: number, wz: number, r: number, [cr, cg, cb]: RGB, k: number) => {
    const px = (wx - x0) * sx, pz = (wz - z0) * sz, R = r * sx, g = x.createRadialGradient(px, pz, 0, px, pz, R);
    for (let i = 0; i <= 8; i++) { const t = i / 8, f = k * Math.pow(1 - t * t, 2) / (1 + 3 * t * t); g.addColorStop(t, `rgb(${cr * f | 0},${cg * f | 0},${cb * f | 0})`); }
    x.fillStyle = g; x.fillRect(px - R, pz - R, R * 2, R * 2);
  };
  for (const l of p.lamps) blob(l.x + Math.sin(l.r) * Props.LAMP_ARM * l.s, l.z + Math.cos(l.r) * Props.LAMP_ARM * l.s, 15 * l.s, [255, 172, 92], 0.52);
  const rng = makeRng(3);
  for (const l of p.alley.lamps) blob(l.x + Math.sin(l.r) * 0.8, l.z + Math.cos(l.r) * 0.8, 7, [255, 176, 96], 0.42);
  for (const l of p.street.shelters) blob(l.x, l.z, 5, [200, 222, 255], 0.3);
  for (const b of p.buildings) for (const f of faces(b)) {
    if (isBlank(p, b, f)) continue;
    const [ax, az, bx, bz] = f, len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len;
    for (let t = 4; t < len; t += 8) blob(ax + ((bx - ax) * t) / len + nx * 1.2, az + ((bz - az) * t) / len + nz * 1.2, 6, rng.chance(0.3) ? [190, 220, 255] : [255, 196, 130], 0.24);
  }
  for (const n of neon) { const q = new THREE.Color(Tex.SIGNS[n.k][1]); blob(n.x, n.z, 11, [q.r * 255, q.g * 255, q.b * 255], 0.55); }
  const g = p.garage; for (const d of [-22, 0, 22]) blob(g.x + d, g.z - 4, 15, [70, 190, 255], 0.5);
  x.globalCompositeOperation = 'source-over';
  const t = Tex.toTexture(c, false, false);
  t.flipY = false; t.needsUpdate = true;
  U.uLmRect.value.set(x0, z0, 1 / W, 1 / D);
  return t;
}

export const junctionLane = laneOffset;
export const clampToWorld = (p: CityPlan, x: number, z: number, m: number): [number, number] => [clamp(x, p.limit.x0 + m, p.limit.x1 - m), clamp(z, p.limit.z0 + m, p.limit.z1 - m)];
