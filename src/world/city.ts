/** Convierte el plano en mallas: suelo, marcas viales, edificios, mobiliario, mar y mapa de luz. */
import * as THREE from 'three';
import { clamp, makeRng } from '../core/util';
import { U, patch, wearMaterial } from '../render/materials';
import { facesOf, walls } from './alleys';
import { Batcher, Batch } from './batch';
import { LANDING, STAIR_GAP, STAIR_LANE, STEPS, STEP_RUN } from './stairs';
import { decalAtlas, placeDecals } from './decals';
import { area, hash, signed, toWorld } from './geo';
import * as Kit from './kit';
import { HOME, regionOf } from './map';
import { biome } from './relief';
import { caravan, churches, container, dockCranes, greens, houses, launch, parasol, sailboat, sheds, townRoof } from './outside';
import * as Props from './props';
import * as Flora from './flora';
import { markings, roadMeshes, roadSurface, trafficSignals, type SignalFn } from './roads';
import { copias, levantar, materiais } from './rio/montagem';
import { homeFront, SHOP_BASE, SHOP_N, shopDoorAt, shopfronts, shopInfo } from './shopfronts';
import { landMeshes, photo, seaMesh } from './terrain';
import * as Tex from './textures';
import { facadeRelief, type ShopAt } from './windows';
import { hasShowcase, panes, showcase } from './vitrina';
import { malhas, podeAligerar, type Niveis } from './longe';
import { meadow, pine, pineFar, wildMeshes } from './wildMesh';
import { CELL_SIZE, CURB, SHOP_H, Style, type Building, type CityPlan, type PropAt, type Rect } from './plan';

const C = (h: number) => new THREE.Color(h);
const WHITE = C(0xffffff);
type RGB = [number, number, number];

export interface City {
  group: THREE.Group;
  setSignals: (phase: SignalFn, x: number, z: number) => void;
  update(dt: number, cam: THREE.Vector3): void;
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
  const gT = Tex.textSign('Auto Mecânica', '#ffffff', '#1d4f86');
  const railT = railTexture();
  const [grassP, sandP, rockP, leavesP, tileP, sheetP] = await Promise.all(['hierba', 'arena', 'roca', 'hojarasca', 'teja', 'chapa'].map(photo));
  await tick('Plantando árboles');

  const earth = Tex.dirtPath(), sea = seaMesh(plan.land, group);
  const mats: Record<string, THREE.Material> = {
    paving: patch(pbr(paving), 'ground'),
    lot: patch(std(asphalt, { metalnessMap: null, metalness: 0 }), 'road'),
    rodada: wearMaterial(),
    concrete: patch(pbr(concrete)),
    gravel: patch(pbr(Tex.gravelRoof())),
    grass: patch(pbr(Tex.grass()), 'soil'),
    path: patch(pbr(Tex.dirtPath(), { side: THREE.DoubleSide }), 'soil'),
    paint: patch(new THREE.MeshStandardMaterial({ map: wornT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, roughness: 0.5, vertexColors: true })),
    shop: patch(new THREE.MeshStandardMaterial({ map: shopT.map, emissiveMap: shopT.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.62, roughnessMap: shopT.orm, metalnessMap: shopT.orm, metalness: 1, roughness: 1 }), 'shop'),
    sign: patch(new THREE.MeshStandardMaterial({ map: signT.map, emissiveMap: signT.emissiveMap, emissive: 0xffffff, emissiveIntensity: 3.4, roughness: 0.5 }), 'night'),
    garage: patch(new THREE.MeshStandardMaterial({ map: gT.map, emissiveMap: gT.emissiveMap, emissive: 0xffffff, emissiveIntensity: 3.2, roughness: 0.5 }), 'night'),
    portal: patch(new THREE.MeshStandardMaterial({ map: portalT.map, emissiveMap: portalT.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.62, roughnessMap: portalT.orm, metalnessMap: portalT.orm, metalness: 1, roughness: 1 }), 'shop'),
    metal: patch(std(sheet)),
    decal: patch(new THREE.MeshStandardMaterial({ map: decalT.map, normalMap: decalT.normalMap, roughnessMap: decalT.orm, metalnessMap: decalT.orm, metalness: 1, roughness: 1, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 })),
    rail: patch(new THREE.MeshStandardMaterial({ map: railT, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6, vertexColors: true })),
    hedge: patch(new THREE.MeshStandardMaterial({ map: grassP.map, normalMap: grassP.normalMap, color: 0x74905c, roughness: 0.95, vertexColors: true, normalScale: new THREE.Vector2(1.6, 1.6) })),
    teja: patch(new THREE.MeshStandardMaterial({ map: tileP.map, normalMap: tileP.normalMap, roughness: 0.9, vertexColors: true })),
    chapa: patch(new THREE.MeshStandardMaterial({ map: sheetP.map, normalMap: sheetP.normalMap, roughness: 0.42, metalness: 0.35, vertexColors: true })),
    madera: patch(new THREE.MeshStandardMaterial({ map: earth.map, normalMap: earth.normalMap, roughness: 0.85, vertexColors: true })),
    piscina: patch(new THREE.MeshStandardMaterial({ color: 0x2f9fb4, roughness: 0.06, metalness: 0.1 })),
    warm: patch(new THREE.MeshStandardMaterial({ color: 0x20160c, emissive: 0xffc58a, emissiveIntensity: 1.5 }), 'night'),
    ...materiais(),
  };

  const leafMat = patch(new THREE.MeshStandardMaterial({ map: Tex.leafAtlas(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.75, vertexColors: true }), 'foliage');
  const furniture = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }));
  const kit = patch(std(sheet, { side: THREE.DoubleSide }));
  const B = new Batcher();
  roadSurface(plan, B, group, asphalt, earth, (m) => details.push({ m, far: 1300, near: 0 }));
  landMeshes(plan.land, group, grassP, sandP, rockP, leavesP, (m) => details.push({ m, far: 1700, near: 0 }));
  markings(plan, B);
  chooseHome(plan);
  // Copacabana se dibuja aparte: lo que el generador común ponía ahí se descarta, pero sigue tirando sus dados para que nada más cambie
  const R = plan.rio, fora = (a: { x: number; z: number }) => !R.solar(a.x, a.z); B.mute = R.solar;
  const roofs: Roofs = { units: [], vents: [], ducts: [], dishes: [], solar: [] };
  for (const b of plan.buildings) { B.frame = b.f; building(plan, b, B, rng, roofs); }
  B.frame = null;
  garages(plan, B);
  greens(plan, B, group, (m) => details.push({ m, far: 600, near: 0, at: m.position })); sheds(plan, B); dockCranes(plan, B);
  const late: (() => void)[] = [], flow = wildMeshes(plan, B, (list, g, m, far, cast = false, tints) => late.push(() => scatter(group, list, g, m, cast, tints, far)), (m, far) => { m.geometry.computeBoundingSphere(); group.add(m); details.push({ m, far, near: 0 }); }, rockP, leafMat, sea, kit);
  const FB = new Batcher(); FB.mute = R.solar; houses(plan, B, FB); churches(plan, B);
  placeDecals(plan, B);
  B.mute = null; const sobra = <T>(l: T[], ok: (a: T) => boolean) => { const q = l.filter(ok); l.length = 0; l.push(...q); };
  for (const l of [shopAt, awnings, neon, roofs.units, roofs.vents, roofs.ducts, roofs.dishes, roofs.solar, plan.alley.doors] as { x: number; z: number }[][]) sobra(l, fora); sobra(plan.doors, (d) => !R.solar(d.x - d.nx * 0.75, d.z - d.nz * 0.75));
  await tick('Levantando Copacabana');
  await tick('Fundiendo geometría');
  const COPA = new Batcher(true), solto = levantar(R, COPA); shopAt.push(...solto.lojas); plan.doors.push(...solto.portas);
  for (const q of [B, COPA]) q.build(mats, group, {
    paint: { cast: false, order: 1 }, decal: { cast: false, order: 0.5, layer: 1 }, rodada: { cast: false, receive: false, order: 0.3, layer: 1 }, paving: { cast: false }, grass: { cast: false }, path: { cast: false }, lot: { cast: false }, piscina: { cast: false }, ondas: { cast: false }, manchas: { cast: false }, guarda: { cast: false, order: 2 }, janela: { cast: false }, letra: { cast: false }, letraluz: { cast: false }, 'reboco+': { layer: 1 }, 'concrete+': { layer: 1 }, 'rail+': { layer: 1 }, 'metal+': { layer: 1 },
  }, (m, key) => details.push({ m, far: REACH[key] ?? 1300, near: 0 }));
  // las fachadas se guardan con nombre f0..f5
  await tick('Encendiendo farolas');
  for (const b of plan.buildings) { FB.frame = b.f; facade(b, FB); }
  for (const { b, w, tint } of lobbies) { FB.frame = b.f; FB.get('f' + b.style, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2).wall(...w, tint); }
  FB.frame = null;
  FB.build(Object.fromEntries(facades.map((m, i) => ['f' + i, m])), group, {}, (m) => details.push({ m, far: 1300, near: 0 }));

  // ---- instancias
  const grass = meadow(plan, group);
  for (const f of late) f();
  const metalMat = patch(new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.45, metalness: 0.8 }));
  const lampGlow = patch(new THREE.MeshStandardMaterial({ color: 0x35302a, emissive: 0xffc07a, emissiveIntensity: 9 }), 'night');
  const lp = Props.lampPost();
  // piezas de superficie dura: una geometría por modelo, miles de copias
  const K = (list: PropAt[], g: THREE.BufferGeometry, far: number, tints?: number[]) => scatter(group, list, g, kit, true, tints, far);
  K(roofs.units, Kit.rooftopUnit(), 150, [0xffffff, 0xe8e2d4, 0xc9d0d4]); K(roofs.vents, Kit.roofVent(), 150); K(roofs.ducts, Kit.duct(), 150); K(roofs.dishes, Kit.dish(), 150); K(roofs.solar, Kit.solar(), 150);
  const pane = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.35 })), paneLit = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.35, emissive: 0xffc58a, emissiveIntensity: 0.9 }), 'night');
  facadeRelief(plan, shopAt, (b) => stoneOf(b).getHex(), withBalcony, (list, g, mat, far, cast, size) => scatter(group, list.filter((a) => fora(a) || solto.lojas.some((l) => l.x === a.x && l.z === a.z)), g, mat === 'stone' ? mats.concrete : mat === 'vidrio' ? pane : mat === 'luz' ? paneLit : furniture, cast, undefined, far, size, moldura(g)));
  {
    const canvas = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));
    for (const striped of [true, false]) { const g = awning(striped), own = awnings.filter((a) => (hash(Math.round(a.x * 3), Math.round(a.z * 3)) < 0.5) === striped); scatter(group, own, g.cloth, canvas, true, undefined, 250, 96); scatter(group, own.map((a) => ({ ...a, c: undefined })), g.rest, canvas, true, undefined, 250, 96); }
  }
  { // vitrinas: una por negocio, con su género, y los cristales delante
    const inside = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }), 'vitrina'), glass = patch(new THREE.MeshStandardMaterial({ color: 0x0b0f12, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), 'cristal');
    const at = (f: (a: ShopAt) => boolean) => shopAt.filter(f).map((a) => ({ x: a.x, z: a.z, y: 0, r: a.r, s: 1, w: a.w }));
    for (let k = 0; k < SHOP_N * SHOP_N; k++) { const own = at((a) => a.k === k); if (own.length && hasShowcase(k)) scatter(group, own, showcase(k), inside, false, undefined, 46, undefined, true); }
    for (const d of [0, 1, 2] as const) scatter(group, at((a) => shopInfo(a.k).door === d && hasShowcase(a.k)), panes(d), glass, false, undefined, 46);
  }
  sobra(plan.alley.acs, fora);
  const { alley, street } = plan, lamp = Kit.wallLamp(), stop = Kit.busShelter();
  K(alley.doors, Kit.serviceDoor(), 75, [0x3d5a52, 0x6e2b24, 0x47525c, 0x7a6a45]); K(alley.shutters, Kit.shutter(), 75, [0x9aa1a5, 0x5b7280, 0x8a4a35, 0x586b4c]); K(alley.acs, Kit.wallAC(), 75, [0xffffff, 0xe6decb]);
  K(alley.dumpsters, Kit.dumpster(), 90, [0x2f6b46, 0x2c4f7c, 0x8a5a24, 0x4b5054]); K(alley.lamps, lamp.body, 75);
  K(street.cabinets, Kit.cabinet(), 90, [0xffffff, 0xd8d2c0]); K(street.planters, Kit.planter(), 110); K(street.racks, Kit.bikeRack(), 80); K(street.shelters, stop.frame, 200);
  const ad = Tex.adPanel();
  scatter(group, street.shelters, stop.ad, patch(new THREE.MeshStandardMaterial({ map: ad, emissiveMap: ad, emissive: 0xffffff, emissiveIntensity: 2.2, roughness: 0.2 }), 'night'), false, undefined, 600, 1200);
  scatter(group, street.shelters, stop.glass, patch(new THREE.MeshStandardMaterial({ color: 0x9fb4bb, transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0.2, depthWrite: false })), false, undefined, 600, 1200);
  scatter(group, street.planters, Flora.shrub(77, 0.72, 0.62, 0.3, 26, 1, 0.55), leafMat, true, undefined, 120);
  { lamp.head.computeBoundingBox(); const q = lamp.head.boundingBox!, c = q.getCenter(new THREE.Vector3()), d = q.getSize(new THREE.Vector3()).multiplyScalar(0.84); postes(group, alley.lamps, lamp.head, new THREE.BoxGeometry(d.x, d.y, d.z).translate(c.x, c.y, c.z), lampGlow, false, 700); }
  postes(group, plan.lamps, lp.pole, lp.longe, metalMat, true, 650);
  scatter(group, plan.lamps, lp.head, lampGlow, false, undefined, 900, 1200);
  const barkT = Tex.bark(), woodMat = patch(new THREE.MeshStandardMaterial({ map: barkT.map, normalMap: barkT.normalMap, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.95, vertexColors: true }));
  const palmMat = patch(new THREE.MeshStandardMaterial({ map: Tex.palmFrond(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, vertexColors: true }), 'foliage');
  const form = (f: Flora.Form, leaf: THREE.Material): Shape => ({ near: [[f.near.wood, woodMat], [f.near.leaves, leaf]], mid: [[f.mid.wood, woodMat], [f.mid.leaves, leaf]], far: f.far });
  // cada barrio tiene su especie, como en una ciudad de verdad; dentro, dos portes distintos
  // en la selva y la mata atlántica manda el verde oscuro; en el cerrado, flores de vez en cuando
  const wildKind = (a: PropAt) => { const b = biome(a.x, a.z), h = hash(Math.floor(a.x / 9) + 3, Math.floor(a.z / 9) - 5); return Math.max(b.rain, b.coast) > 0.4 ? (h < 0.34 ? 0 : 1) : h < 0.55 ? 0 : h < 0.86 ? 1 : 2; };
  const streets = plan.trees.filter((a) => plan.land.inTown(a.x, a.z) && !R.quadra(a.x, a.z)), ruas = new Set(streets), wild = plan.trees.filter((a) => !plan.land.inTown(a.x, a.z)), species = (['platano', 'laurel', 'jacaranda'] as const).map((k, i) => [0, 1].map((v) => form(Flora.tree(k, 300 + i * 10 + v), leafMat)));
  lod(group, [...streets, ...wild], species, leafMat, (a) => (ruas.has(a) ? porBairro(a, 3) : wildKind(a)));
  const pineMat = patch(new THREE.MeshStandardMaterial({ map: Tex.pineBranch(), alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.8, vertexColors: true }), 'foliage');
  lod(group, plan.wild.pines, [[0, 1, 2].map((v) => { const t = pine(400 + v); return { mid: [[t.wood, woodMat], [t.leaves, pineMat]], far: pineFar() } as Shape; })], pineMat);
  lod(group, plan.wild.mangroves, [[0, 1].map((v) => form(Flora.tree('mangle', 340 + v), leafMat))], leafMat);
  lod(group, plan.palms, (['datilera', 'washingtonia'] as const).map((k, i) => [0, 1].map((v) => form(Flora.palm(k, 500 + i * 10 + v), palmMat))), palmMat);
  greenery(plan, group, leafMat, earth, mats.concrete);
  lod(group, R.arvores, [[0, 1].map((v) => form(Flora.tree('amendoeira', 360 + v), leafMat))], leafMat, () => 0, 200); lod(group, R.coqueiros, [[0, 1, 2].map((v) => form(Flora.coqueiro(540 + v), palmMat))], palmMat, () => 0, 200);
  copias(R, solto, (l, g, m, far, cast = true, tints, size) => scatter(group, l, g, m === 'liso' ? furniture : m === 'kit' ? kit : m === 'folha' ? leafMat : mats.lona, cast, tints, far, size), { dish: Kit.dish(), solar: Kit.solar(), banco: Props.bench() });
  scatter(group, plan.containers, container(), kit, true, [0xa8432e, 0x2f5f8a, 0x3e6b4a, 0xc2a13c, 0x8a8f94, 0x7a3550], 520);
  scatter(group, plan.parasols, parasol(), kit, true, [0xf4f0e6, 0xd8563c, 0x3f83a8, 0xe8b84a], 260);
  scatter(group, plan.caravans, caravan(), furniture, true, [0xe9ddc4, 0xa9cbc6, 0xe7b8a6, 0xc9d3b0, 0xd9d9d4], 420);
  scatter(group, plan.sails, sailboat(), furniture, true, [0xf6f4ee, 0xdde6ea, 0x8fb0c4], 700); scatter(group, plan.launches, launch(), furniture, true, [0xf6f4ee, 0xe8d9b8, 0xb9d4d2], 420);
  scatter(group, plan.benches, Props.bench(), furniture, true, undefined, 160);
  scatter(group, plan.bins, Props.bin(), furniture, true, undefined, 120);
  scatter(group, plan.hydrants, Props.hydrant(), furniture, true, undefined, 110);
  scatter(group, plan.bollards, Props.bollard(), furniture, true, undefined, 130);
  grassTufts(plan, group);

  const signals = trafficSignals(plan, group, metalMat, (l, g, m, longe) => postes(group, l, g, longe, m, true, 900));
  // una textura de luz por comarca; se sube a la tarjeta la primera vez que se pisa
  const night = plan.lit.map((r, i) => lightMap(plan, solto.luz, r, Math.min(2560, Math.round(Math.max(r.x1 - r.x0, r.z1 - r.z0) * (i < 9 ? 2.5 : 1.8))))), light = (x: number, z: number) => { const n = night[regionOf(x, z)]; if (U.uLightMap.value !== n.t) { U.uLightMap.value = n.t; U.uLmRect.value.copy(n.rect); } }; light(...HOME);
  // de lejos, el relieve y el hormigón van con menos triángulos
  if (await podeAligerar()) for (const d of details) if (!(d.m instanceof THREE.InstancedMesh)) d.niveis = malhas(d.m.name, d.m.geometry) ?? undefined;
  // las superficies que usan el reflejo no pueden dibujarse dentro de él
  for (const o of group.children) if (['paving', 'lot', 'ondas', 'manchas'].includes(o.name)) roadMeshes.push(o as THREE.Mesh);

  // La ciudad no se mueve: sin esto, three repasa las matrices de decenas de miles de mallas en cada fotograma.
  group.updateMatrixWorld(true); const fixed = new Set(group.children.filter((o) => (o as THREE.InstancedMesh).isInstancedMesh || !o.matrixAutoUpdate)), count = group.children.length, alive = group.children.filter((o) => !fixed.has(o));
  group.updateMatrixWorld = (force) => { for (const o of alive) o.updateMatrixWorld(force); for (let k = count; k < group.children.length; k++) group.children[k].updateMatrixWorld(force); };
  return {
    group,
    setSignals: signals,
    update(dt, cam) { light(cam.x, cam.z); grass(cam.x, cam.z, cam.y); sea.offset.x += dt * 0.006; sea.offset.y += dt * 0.004; flow.offset.x -= dt * 0.012; flow.offset.y += dt * 0.02; },
  };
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
/** Playa y norte: rosas, cremas, turquesas y amarillos. */
const PASTEL: Partial<Record<number, number[]>> = {
  [Style.Stucco]: [0xffc9cf, 0xffe3c2, 0xbfe9e2, 0xfff0b8, 0xffffff, 0xffb9a8, 0xcfdcf6, 0xf4d3ea],
  [Style.Deco]: [0xffffff, 0xffd3d6, 0xc6efe8, 0xffeec2, 0xe6dcf4],
  [Style.Concrete]: [0xffffff, 0xffe9d8, 0xdff0ec, 0xfbe3df],
};
/** Ocres, almagres y cremas de los cascos coloniales. */
const EARTH = [0xffe2b0, 0xf0b878, 0xe09a6c, 0xfff0d4, 0xf6cf9a, 0xd98a66, 0xffffff];
const tintOf = (b: Building) => { const t = b.tiled && b.style === Style.Stucco ? EARTH : (b.pastel && PASTEL[b.style]) || TINTS[b.style]; const c = C(t[Math.floor(b.tint * t.length * 0.999)]); return b.pastel && b.style !== Style.Glass && b.style !== Style.Office ? c.multiplyScalar(1.45) : c; };

/** Piedra de cornisas, alféizares y jambas. */
const stoneOf = (b: Building) => C(0xd8d2c6).lerp(tintOf(b), 0.6);
const shopAt: ShopAt[] = [], awnings: PropAt[] = [];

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
  const [X, Z] = HOME; let best = 1e9;
  for (const { b, ax, az, bx, bz } of walls(plan, 'calle')) {
    if (!b.core || b.stairs || !b.shop) continue;
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 8)), nx = -(bz - az) / len, nz = (bx - ax) / len;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, d = Math.hypot(x - X, z - Z); if (d < best) { best = d; plan.home = { x: x + nx * 0.75, z: z + nz * 0.75, nx, nz, shop: -1, h: Math.atan2(nx, nz) }; } }
  }
}
const deck: number[] = [];
interface Roofs { units: PropAt[]; vents: PropAt[]; ducts: PropAt[]; dishes: PropAt[]; solar: PropAt[] }

function building(plan: CityPlan, b: Building, B: Batcher, rng: ReturnType<typeof makeRng>, roofs: Roofs) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const con = B.get('concrete', cx, cz), shop = B.get('shop', cx, cz), roof = B.get('gravel', cx, cz), metal = B.get('metal', cx, cz);
  const tint = tintOf(b), stone = stoneOf(b);
  // planta baja: se reparten los locales sin repetir hasta agotar la baraja
  const deal = () => { if (!deck.length) { for (let i = 0; i < SHOP_BASE; i++) deck.push(i); for (let i = deck.length - 1; i > 0; i--) { const j = rng.int(0, i); [deck[i], deck[j]] = [deck[j], deck[i]]; } } return deck.pop()!; };
  const F = b.f, out = (x: number, z: number): [number, number] => toWorld(F, x, z);
  facesOf(b).forEach(([ax, az, bx, bz], fi) => {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 8));
    if (b.side[fi] !== 'calle') { // trasera o medianera, sin escaparates: el vecino rara vez la tapa entera
      con.wall(ax, az, bx, bz, 0, SHOP_H + CURB, 0, 0, len / 2.4, 2, C(0xe2dacd).lerp(tint, 0.35));
      return;
    }
    if (!b.shop) { lobby(b, B, fi, [ax, az, bx, bz], tint, stone, plan); return; }
    for (let i = 0; i < n; i++) {
      const nx = -(bz - az) / len, nz = (bx - ax) / len, H = plan.home, mx = ax + ((bx - ax) * (i + 0.5)) / n, mz = az + ((bz - az) * (i + 0.5)) / n;
      const [ox, oz] = out(mx + nx * 0.75, mz + nz * 0.75);
      if (Math.hypot(ox - H.x, oz - H.z) < 0.1) { // el portal de casa
        B.get('portal', cx, cz).wall(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, ax + ((bx - ax) * (i + 1)) / n, az + ((bz - az) * (i + 1)) / n, 0, SHOP_H + CURB, 0, 0, 1, 1, WHITE);
        continue;
      }
      const s = deal(), q = 1 / SHOP_N, u = (s % SHOP_N) * q, v = 1 - q - Math.floor(s / SHOP_N) * q, e = 0.0012;
      const p = (t: number) => [ax + (bx - ax) * t, az + (bz - az) * t];
      const [x0, z0] = p(i / n), [x1, z1] = p((i + 1) / n);
      shop.wall(x0, z0, x1, z1, 0, SHOP_H + CURB, u + e, v + e, u + q - e, v + q - e, WHITE);
      { const [x, z] = out((x0 + x1) / 2, (z0 + z1) / 2); shopAt.push({ x, z, r: F.a + Math.atan2(nx, nz), k: s, w: len / n / 8 }); }
      const [qx, qz] = p((i + shopDoorAt(s)) / n); { const [wx, wz] = out(qx + nx * 0.75, qz + nz * 0.75), [vx, vz] = out(qx + nx * 1.25, qz + nz * 1.25), shut = plan.buildings.some((o) => o !== b && Math.abs(o.f.x - wx) < 90 && Math.abs(o.f.z - wz) < 90 && signed([toWorld(o.f, o.x0, o.z0), toWorld(o.f, o.x1, o.z0), toWorld(o.f, o.x1, o.z1), toWorld(o.f, o.x0, o.z1)], vx, vz) < 0.3); if (!shut) plan.doors.push({ x: wx, z: wz, nx: nx * F.c + nz * F.s, nz: nz * F.c - nx * F.s, shop: s }); }
      if (shopInfo(s).goods !== 'cerrado' && shopInfo(s).goods !== 'tapado') { // el rótulo es un cajón que sobresale, no pintura en el muro
        const box = shopInfo(s).sign === 'cajon', X0 = box ? 40 : 20, d = shopInfo(s).sign === 'pintado' ? 0.07 : 0.15, Y = (v: number) => ((475 - v) / 475) * (SHOP_H + CURB), U = (a: number) => u + (a / 800) * q, V = (a: number) => v + (1 - a / 475) * q, at = (a: number, o: number): [number, number] => { const t = (i + a / 800) / n; return [ax + (bx - ax) * t + nx * o, az + (bz - az) * t + nz * o]; }, top = box ? 14 : 8, [ex, ez] = at(X0, d), [fx, fz] = at(800 - X0, d), [hx, hz] = at(X0, 0), [jx, jz] = at(800 - X0, 0), rim = new THREE.Color(shopInfo(s).frame).lerp(C(0x808080), 0.15);
        shop.wall(ex, ez, fx, fz, Y(88), Y(top), U(X0), V(88), U(800 - X0), V(top), WHITE);
        con.wall(hx, hz, ex, ez, Y(88), Y(top), 0, 0, 0.1, 0.3, rim); con.wall(fx, fz, jx, jz, Y(88), Y(top), 0, 0, 0.1, 0.3, rim);
        con.quad([hx, Y(88), hz], [jx, Y(88), jz], [fx, Y(88), fz], [ex, Y(88), ez], [0, -1, 0], [0, 0, 3, 0, 3, 0.1, 0, 0.1], rim); con.quad([ex, Y(top), ez], [fx, Y(top), fz], [jx, Y(top), jz], [hx, Y(top), hz], [0, 1, 0], [0, 0, 3, 0, 3, 0.1, 0, 0.1], rim);
      }
      // pilastra entre locales
      if (i > 0) con.box(x0 - 0.17, 0, z0 - 0.17, x0 + 0.17, SHOP_H, z0 + 0.17, 0.4, stone, false);
      // toldo
      if (rng.chance(0.4)) { const a = shopAt[shopAt.length - 1]; awnings.push({ x: a.x, z: a.z, y: 0, r: a.r, s: 1, w: a.w, c: rng.pick([0x9c2b25, 0x23513f, 0x1f3d63, 0xb9812d, 0xd9d2c2]) }); }
    }
  });
  const o = 0.16 + b.tint * 0.17;
  const fine = b.core, trim = B.get('concrete+', cx, cz);
  moulding(trim, b, SHOP_H + CURB - 0.06, fine ? [[0, 0], [o * 0.45, 0.02], [o * 0.6, 0.1], [o, 0.17], [o, 0.29], [o * 0.9, 0.34], [0, 0.36]] : [[0, 0], [o, 0.12], [o, 0.3], [0, 0.36]], stone);
  b.tiers.forEach((t, k) => {
    const last = k === b.tiers.length - 1; if (b.tiled) { townRoof(B, b, t.y1, tint); return; }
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
      moulding(trim, t, y0 - 0.55, fine ? [[0, 0], [e * 0.25, 0.03], [e * 0.3, 0.14], [e * 0.62, 0.24], [e * 0.7, 0.36], [e, 0.42], [e, 0.56], [e * 0.88, 0.62], [0, 0.66]] : [[0, 0], [e * 0.4, 0.2], [e, 0.42], [e, 0.6], [0, 0.66]], stone);
    }
    // impostas: marcan la primera planta y la última, o cada tres
    if (!b.stairs && (b.style === Style.Brick || b.style === Style.Deco || b.style === Style.Concrete)) { const ch = CELL_SIZE[b.style][1], rows = Math.round((t.y1 - t.y0) / ch), each = b.seed % 3; for (let q = 1; q < rows; q++) if (each === 0 ? q === rows - 1 : each === 1 ? q === 1 || q === rows - 1 : q % 3 === 0) moulding(trim, t, t.y0 + q * ch - 0.07, [[0, 0], [0.09, 0.03], [0.12, 0.09], [0.12, 0.15], [0, 0.18]], stone); }
    if (last && !b.stairs) rooftop(t, y0, B, rng, b, roofs);
  });
  if (b.stairs) stairs(b, B);
  if (b.style === Style.Stucco) balconies(b, B, rng);
  if (b.style === Style.Brick && !b.stairs) {
    // bajantes
    for (const [x, z] of [[b.x0 + 0.5, b.z1 + 0.1], [b.x1 - 0.5, b.z0 - 0.1]]) B.get('metal+', cx, cz).box(x - 0.06, CURB, z - 0.06, x + 0.06, b.h, z + 0.06, 1, C(0x3a3330), false);
  }
  if ((b.core || (b.shop && b.side[2] === 'calle' && b.side[3] === 'calle')) && b.h > 13 && rng.chance(0.42)) {
    const k = rng.int(0, 7), left = rng.chance(0.5), sx = left ? b.x0 - 0.95 : b.x1 + 0.95, front = rng.chance(0.5) ? b.z0 + 1.2 : b.z1 - 1.2;
    { const [x, z] = out(sx, front); neon.push({ x, z, k }); }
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

/** Toldo de brazos de un local de 8 m: lona abombada por su peso, a rayas o lisa, con faldón de ondas, barra de carga y los dos brazos. `cloth` toma el color de cada copia; `rest`, no. */
function awning(striped: boolean) {
  const d = 1.3, y0 = 3.0, y1 = 3.66, h = 3.66, n = 30, pale = C(0xe9e2d2), iron = C(0x2c2e30), cloth = new Batch(), rest = new Batch(), prof = [[0.03, y1], [0.45, y1 - 0.17], [0.9, y1 - 0.4], [d, y0]], F = [0, 0, 1, 0, 1, 1, 0, 1], X = (i: number) => (i / n) * 2 * h - h;
  const own = (i: number): [Batch, THREE.Color] => (striped && i % 2 ? [rest, pale] : [cloth, WHITE]), dim = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
  for (let i = 0; i < n; i += striped ? 1 : n) {
    const a = X(i), e = X(striped ? i + 1 : n), [q, c] = own(i);
    for (let k = 0; k < 3; k++) { const [o0, h0] = prof[k], [o1, h1] = prof[k + 1], L = Math.hypot(o1 - o0, h1 - h0); q.quad([a, h1, o1], [e, h1, o1], [e, h0, o0], [a, h0, o0], [0, (o1 - o0) / L, (h0 - h1) / L], F, c); q.quad([e, h1 - 0.012, o1], [a, h1 - 0.012, o1], [a, h0 - 0.012, o0], [e, h0 - 0.012, o0], [0, -1, 0], F, dim(c, 0.5)); }
  }
  for (let i = 0; i < n; i++) { // faldón: cada onda, un trapecio que cae algo suelto
    const a = X(i), b = X(i + 1), m = (b - a) * 0.22, k = d + 0.015, [q, c] = own(i);
    q.quad([a + m, y0 - 0.25, k + 0.02], [b - m, y0 - 0.25, k + 0.02], [b, y0 - 0.17, k], [a, y0 - 0.17, k], [0, 0, 1], F, c); q.quad([a, y0 - 0.17, k], [b, y0 - 0.17, k], [b, y0, d], [a, y0, d], [0, 0.1, 1], F, c); q.quad([b, y0 - 0.2, k - 0.01], [a, y0 - 0.2, k - 0.01], [a, y0, d - 0.01], [b, y0, d - 0.01], [0, 0, -1], F, dim(c, 0.6));
  }
  rest.quad([-h, y0 - 0.045, d - 0.05], [h, y0 - 0.045, d - 0.05], [h, y0 - 0.045, d], [-h, y0 - 0.045, d], [0, -1, 0], F, iron);
  for (const t of [-h + 0.5, h - 0.5]) for (const s of [-1, 1]) rest.quad([t, y1 - 0.5, 0.02], [t, y1 - 0.56, 0.02], [t, y0 - 0.045, d - 0.03], [t, y0 + 0.015, d - 0.03], [s, 0, 0], F, iron);
  rest.quad([-h, y1 - 0.06, 0.16], [h, y1 - 0.06, 0.16], [h, y1 + 0.1, 0.16], [-h, y1 + 0.1, 0.16], [0, 0, 1], F, pale); rest.quad([-h, y1 + 0.1, 0.16], [h, y1 + 0.1, 0.16], [h, y1 + 0.1, 0], [-h, y1 + 0.1, 0], [0, 1, 0], F, pale);
  return { cloth: cloth.geometry(), rest: rest.geometry() };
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
    { const [wx, wz] = toWorld(b.f, x, z); rng.pick(lists).push({ x: wx, z: wz, y, r: b.f.a + (rng.int(0, 3) * Math.PI) / 2, s: 1 }); }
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

/** Bajos de viviendas: zócalo, ventanas y un portal. */
function lobby(b: Building, B: Batcher, fi: number, [ax, az, bx, bz]: [number, number, number, number], tint: THREE.Color, stone: THREE.Color, plan: CityPlan) {
  const len = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / len, tz = (bz - az) / len, nx = -tz, nz = tx, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, con = B.get('concrete', cx, cz), [cw] = CELL_SIZE[b.style], n = Math.max(1, Math.round(len / cw)), u = b.seed + fi * 11 + 5, v = b.seed % 8;
  con.wall(ax, az, bx, bz, 0, 1.05, 0, 0, len / 2.4, 0.45, stone); con.wall(ax, az, bx, bz, 4.4, SHOP_H + CURB, 0, 0, len / 2.4, 0.15, stone);
  lobbies.push({ b, w: [ax, az, bx, bz, 1.05, 4.4, u / 8, v / 8, (u + n) / 8, (v + 1) / 8], tint });
  // portal donde no parte una ventana por la mitad
  const t = fi === 0 || len > 9 ? (Math.floor(n / 2) + (n % 2 ? 0.5 : 0)) * (len / n) : -1; if (t < 0) return; const P = (d: number, o: number): [number, number] => [ax + tx * (t + d) + nx * o, az + tz * (t + d) + nz * o];
  const slab = (d0: number, d1: number, y0: number, y1: number, o: number, m: Batch, c: THREE.Color) => { const [x0, z0] = P(d0, -0.02), [x1, z1] = P(d1, o); m.box(x0, y0, z0, x1, y1, z1, 0.4, c, false); };
  slab(-1.05, 1.05, 0, 3.15, 0.09, con, stone); slab(-0.98, 0.98, 3.15, 3.32, 0.7, con, stone); const [wx, wz] = toWorld(b.f, ...P(0, 0.1)); plan.alley.doors.push({ x: wx, z: wz, y: CURB, r: b.f.a + Math.atan2(nx, nz), s: 1.08 });
}
const lobbies: { b: Building; w: [number, number, number, number, number, number, number, number, number, number]; tint: THREE.Color }[] = [];

const withBalcony = new Set<string>();
function balconies(b: Building, B: Batcher, rng: ReturnType<typeof makeRng>) {
  const [cw, ch] = CELL_SIZE[Style.Stucco], cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const con = B.get('concrete+', cx, cz), rail = B.get('rail+', cx, cz), dark = C(0x26282b), slab = C(0xe6dccb);
  faces(b).forEach(([ax, az, bx, bz], fi) => {
    if (b.side[fi] === 'medianera' || (b.stairs && ((b.stairs.side === 1 && fi === 2) || (b.stairs.side === -1 && fi === 3)))) return;
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / cw)), tx = (bx - ax) / len, tz = (bz - az) / len, nx = -tz, nz = tx;
    for (let c = 0; c < n; c++) {
      if (!rng.chance(b.core ? 0.5 : b.side[fi] !== 'calle' ? 0.1 : b.pastel && b.h > 24 ? 0.72 : 0.42)) continue;
      withBalcony.add(`${b.seed},${b.f.x | 0},${b.x0 | 0},${fi},${c}`);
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

function garages(p: CityPlan, B: Batcher) { for (const g of p.garages) { B.frame = g.f; garage(g, B); } B.frame = null; }
function garage({ building: g, h, yard }: CityPlan['garages'][number], B: Batcher) {
  const cx = (g.x0 + g.x1) / 2, cz = (g.z0 + g.z1) / 2;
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
  B.get('lot', cx, cz).flat(g.x0, g.z1, g.x1, g.z1 + yard, CURB + 0.012, 1 / 9, C(0xf4f0ea));
}

/** Hierba de los parques: corros densos y calvas, más alta junto al borde, nunca sobre los paseos. */
function grassTufts(p: CityPlan, group: THREE.Group) {
  const forms = [Flora.tuft(0.75, 0.3, 1), Flora.tuft(0.5, 0.46, 2)], mat = patch(new THREE.MeshStandardMaterial({ map: Tex.grassBlades(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9, vertexColors: true }), 'foliage'), rng = makeRng(8);
  for (const b of p.blocks) if (b.type === 'P') {
    const paths = p.greens.filter((g) => g.path && g.q.some(([x, z]) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)), lists: PropAt[][] = [[], []], n = Math.min(3600, area(b.lot) * 0.85);
    for (let k = 0; k < n; k++) {
      const x = rng.range(b.x0 + 4, b.x1 - 4), z = rng.range(b.z0 + 4, b.z1 - 4), e = signed(b.lot, x, z); if (e > -0.9) continue;
      const patchy = 0.5 + 0.28 * Math.sin(x * 0.31 + Math.sin(z * 0.17) * 2) + 0.28 * Math.sin(z * 0.37 + Math.sin(x * 0.13) * 2.3), edge = clamp(1 + (e + 0.9) / 2.5, 0, 1); if (rng() > patchy * 0.9 + edge * 0.6 + 0.06) continue;
      if (paths.some((g) => signed(g.q, x, z) < 0.3)) continue;
      const tall = rng() < 0.12 + edge * 0.3 + patchy * 0.12; lists[tall ? 1 : 0].push({ x, z, r: rng.range(0, 6.2), s: rng.range(0.55, 1.15) * (0.75 + patchy * 0.4), y: CURB, w: rng.range(0.8, 1.3) });
    }
    lists.forEach((l, i) => { if (!l.length) return; const m = instances(l, forms[i], mat, [0xffffff, 0xe4f0c8, 0xf2e6b4, 0xd2e6c0]); m.receiveShadow = true; m.layers.set(1); group.add(m); details.push({ m, far: 150, near: 0 }); });
  }
}

// ---------------------------------------------------------------- instancias

const dummy = new THREE.Object3D();
/** `grow`: cada árbol con su porte, su inclinación y su verde; el pie no se mueve, así que la colisión del tronco sigue valiendo. */
function instances(list: PropAt[], g: THREE.BufferGeometry, mat: THREE.Material, tints?: number[], grow = false) {
  const m = new THREE.InstancedMesh(g, mat, list.length), c = new THREE.Color();
  list.forEach((a, i) => {
    dummy.position.set(a.x, a.y, a.z); dummy.rotation.set(0, a.r, 0); dummy.scale.set(a.s * (a.w ?? 1), a.s, a.s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); if (a.c !== undefined) m.setColorAt(i, c.set(a.c));
    if (grow) {
      const h = hash(a.x, a.z), q = hash(a.z, a.x), e = hash(a.x + 7, a.z); dummy.rotation.set((h - 0.5) * 0.13, a.r, (q - 0.5) * 0.13); dummy.scale.set(a.s * (0.84 + 0.34 * q), a.s * (0.82 + 0.46 * e), a.s * (0.84 + 0.34 * h)); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      if ((mat as THREE.MeshStandardMaterial).alphaTest) m.setColorAt(i, c.setRGB(0.82 + 0.42 * h, 0.86 + 0.24 * e, 0.72 + 0.4 * q));
    }
    // color y desgaste propios de cada copia, derivados de su posición
    if (tints) { const h = Math.abs(Math.sin(a.x * 12.9898 + a.z * 78.233) * 43758.5453) % 1; m.setColorAt(i, c.set(tints[Math.floor(h * tints.length)]).multiplyScalar(0.82 + ((h * 37) % 1) * 0.3)); }
  });
  m.computeBoundingSphere();
  return m;
}
/** Piezas que solo se dibujan entre dos distancias (`near` y `far`, en metros). */
interface Detail { m: THREE.Mesh; far: number; near: number; /** Lote grande que la sustituye de lejos. */ up?: THREE.Mesh; /** Centro en el mundo, si la geometría no está ya en su sitio. */ at?: THREE.Vector3; /** La misma malla con menos triángulos según se aleja. */ niveis?: Niveis; /** Copias pegadas a una pared: las molduras solo dan sombra si les da la luz; los interiores de escaparate solo se ven desde delante. */ frente?: PropAt[] }
const details: Detail[] = [];
/** Metros a los que deja de dibujarse cada material: lo que ya no se distingue o se come la bruma. */
const REACH: Record<string, number> = { 'concrete+': 210, 'rail+': 210, 'metal+': 210, rodada: 130, decal: 240, rail: 380, paint: 430, piscina: 480, path: 480, hedge: 520, warm: 600, metal: 650, 'reboco+': 230, guarda: 420, letra: 260, rede: 160, cobogo: 700, lona: 260, grass: 750, sign: 800, lot: 800, paving: 900, ondas: 900, manchas: 900, gravel: 900 };
/** ¿Alguna copia mira hacia ahí? `x`, `z` van desde la copia. */
const mira = (l: PropAt[], x: number, z: number, punto: number, min: number) => l.some((a) => (x - a.x * punto) * Math.sin(a.r) + (z - a.z * punto) * Math.cos(a.r) > min);
/** `luz`: hacia el sol o la luna. */
export function cullDetails(cam: THREE.Vector3, k: number, luz: THREE.Vector3) {
  for (const { m, far, near, up, at, niveis, frente } of details) { if ((m.userData.tapa = !!up && (up.visible || up.userData.tapa))) { m.visible = false; continue; } const s = m instanceof THREE.InstancedMesh ? m.boundingSphere! : m.geometry.boundingSphere!, d = (at ?? s.center).distanceTo(cam) - s.radius; m.visible = d < far * k && (!near || d >= near * k); if (m.userData.sombra) m.castShadow = d < m.userData.sombra && (!frente || mira(frente, luz.x, luz.z, 0, -0.05)); if (frente && m.visible && !m.userData.sombra) m.visible = mira(frente, cam.x, cam.z, 1, 0); if (niveis && m.visible) { const q = niveis[0].g.boundingBox!.distanceToPoint(cam); for (const n of niveis) if (q >= n.d) m.geometry = n.g; } }
}
/** Un lote mayor no debe llevar más lejos lo que contiene: pasado `far` desde su centro, mandan los lotes pequeños. */
const aCentro = (m: THREE.Mesh, far: number, lado: number) => Math.max(LOD_TREE + 60, far + lado * 0.7 - (m as THREE.InstancedMesh).boundingSphere!.radius);
const sectors = (list: PropAt[], size: number) => { const by = new Map<string, PropAt[]>(); for (const a of list) { const k = `${Math.floor(a.x / size)},${Math.floor(a.z / size)}`; by.has(k) ? by.get(k)!.push(a) : by.set(k, [a]); } return by.values(); };
/** Triángulos a partir de los cuales una pieza va en lotes pequeños: en uno grande, las copias que quedan fuera de plano cuestan más que la orden que ahorran. */
const PESADA = 170;
/** Relieve pegado a la fachada que compensa agrupar por orientación. */
function moldura(g: THREE.BufferGeometry) { g.computeBoundingBox(); const b = g.boundingBox!; return b.max.z < 0.4 && b.min.z > -0.1 && (g.index ?? g.attributes.position).count > 500; }
/** Reparte instancias por sectores para que se descarten fuera de cámara. */
function scatter(group: THREE.Group, list: PropAt[], g: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, tints?: number[], far = 0, size = far < 60 || (g.index ?? g.attributes.position).count > PESADA * 3 ? 48 : far >= 250 ? 192 : 96, frente = false) {
  g.computeBoundingSphere(); const small = far > 0 && far < 600, sombra = 30 + 20 * g.boundingSphere!.radius; // más allá, la sombra de una pieza de ese tamaño ya no se distingue
  // por orientación, para que un lote entero pueda quedar de espaldas
  const caras = frente ? [0, 1, 2, 3].map((k) => list.filter((a) => (Math.round(a.r / (Math.PI / 2)) & 3) === k)) : [list];
  for (const cara of caras) for (const l of sectors(cara, small ? size : Math.max(size, 400))) { const m = instances(l, g, mat, tints); m.castShadow = cast; m.receiveShadow = cast || small; group.add(m); if (far) { if (small) { m.layers.set(1); if (cast) m.userData.sombra = sombra; } details.push({ m, far, near: 0, frente: frente ? l : undefined }); } }
}
/** Farolas y semáforos: modelo entero de cerca y, más allá, un trazo sencillo en lotes de 200, 400 y 800 m. */
function postes(group: THREE.Group, list: PropAt[], g: THREE.BufferGeometry, longe: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, far: number) {
  const put = (l: PropAt[], q: THREE.BufferGeometry, near: number, to: number, sombra: boolean, up?: THREE.Mesh) => { const m = instances(l, q, mat); m.castShadow = sombra; m.receiveShadow = sombra; group.add(m); details.push({ m, far: near ? aCentro(m, to, 200) : to, near, up }); return m; };
  for (const todo of sectors(list, 800)) { const topo = put(todo, longe, LOD_TREE, far, false); for (const all of sectors(todo, 400)) { const up = put(all, longe, LOD_TREE, far, false, topo); for (const l of sectors(all, 200)) { put(l, g, 0, LOD_TREE, cast, up); put(l, longe, LOD_TREE, far, false, up); } } }
}
/** Una planta en sus tres detalles; `near` y `far` son opcionales. */
interface Shape { near?: [THREE.BufferGeometry, THREE.Material][]; mid: [THREE.BufferGeometry, THREE.Material][]; far: THREE.BufferGeometry | null }
/** Metros desde el borde del sector: detalle entero, malla media y, más allá, pocas tarjetas. */
const LOD_NEAR = 4, LOD_TREE = 105;
const porBairro = (a: PropAt, n: number) => { const h = hash(Math.floor(a.x / 160) + 3, Math.floor(a.z / 160) - 5); return n === 3 ? (h < 0.42 ? 0 : h < 0.8 ? 1 : 2) : Math.min(n - 1, Math.floor(h * n)); };
/** `kinds[especie][porte]`: la especie va por barrios de 160 m y el porte, por ejemplar. */
function lod(group: THREE.Group, list: PropAt[], kinds: Shape[][], lowMat: THREE.Material, kindAt = (a: PropAt) => porBairro(a, kinds.length), trozo = 80) {
  const seedAt = (a: PropAt, n: number) => Math.floor(hash(a.z * 1.7, a.x + 11) * n) % n;
  const put = (own: PropAt[], g: THREE.BufferGeometry, mat: THREE.Material, near: number, far: number, cast: boolean, up?: THREE.Mesh) => { const m = instances(own, g, mat, undefined, true); m.castShadow = cast; m.receiveShadow = true; group.add(m); details.push({ m, far: near === LOD_TREE ? aCentro(m, far, trozo) : far, near, up }); return m; };
  kinds.forEach((seeds, k) => {
    const low = seeds[0].far;
    for (const grande of sectors(list.filter((a) => kindAt(a) === k), 640)) {
      // las copas lejanas son las mismas tarjetas en lotes cada vez mayores: 80, 160, 320 y 640 m
      const topo = low ? put(grande, low, lowMat, LOD_TREE, 1400, false) : undefined;
      for (const all of sectors(grande, 320)) { const todo = low ? put(all, low, lowMat, LOD_TREE, 1400, false, topo) : undefined;
      for (const meio of trozo < 160 ? sectors(all, 160) : [all]) { const up = low && meio !== all ? put(meio, low, lowMat, LOD_TREE, 1400, false, todo) : todo; for (const l of sectors(meio, trozo)) {
        seeds.forEach((s, v) => { const own = l.filter((a) => seedAt(a, seeds.length) === v); if (!own.length) return; for (const [g, mat] of s.near ?? []) put(own, g, mat, 0, LOD_NEAR, true, up); for (const [g, mat] of s.mid) put(own, g, mat, s.near ? LOD_NEAR : 0, low ? LOD_TREE : 420, true, up); });
        if (low) put(l, low, lowMat, LOD_TREE, 1400, false, up);
      } } }
    }
  });
}
/** Alcorques, matas al pie de los árboles del parque y hojas que rompen el borde de los setos. */
function greenery(p: CityPlan, group: THREE.Group, leafMat: THREE.Material, earth: Tex.Pbr, stone: THREE.Material) {
  const lawns = p.greens.filter((g) => !g.path), rng = makeRng(41), pits: PropAt[] = [], clumps: PropAt[][] = [[], []], tufts = new Map<number, PropAt[]>();
  for (const t of p.trees) {
    if (t.y !== CURB) continue; const b = p.blocks.find((q) => t.x > q.x0 - 2 && t.x < q.x1 + 2 && t.z > q.z0 - 2 && t.z < q.z1 + 2);
    if (b?.type !== 'P' && !lawns.some((g) => signed(g.q, t.x, t.z) < 0.5)) { pits.push({ ...t, r: 0, s: 1 }); continue; }
    if (b?.type === 'P') for (let i = 0, n = rng.int(0, 4); i < n; i++) { const a = rng.range(0, 6.28), d = rng.range(0.7, 2.6), x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; if (signed(b.lot, x, z) > -1 || p.greens.some((g) => g.path && signed(g.q, x, z) < 0.5)) continue; clumps[rng.int(0, 1)].push({ x, z, y: CURB - 0.03, r: a * 3, s: rng.range(0.45, 1.05) }); }
  }
  // el marco sigue la alineación de la calle más cercana
  for (const t of pits) { const b = p.blocks.find((q) => t.x > q.x0 - 2 && t.x < q.x1 + 2 && t.z > q.z0 - 2 && t.z < q.z1 + 2); if (!b) continue; let best = 1e9; b.kerb.forEach((q, i) => { const n = b.kerb[(i + 1) % b.kerb.length], l = Math.hypot(n[0] - q[0], n[1] - q[1]); if (l < 2) return; const u = clamp(((t.x - q[0]) * (n[0] - q[0]) + (t.z - q[1]) * (n[1] - q[1])) / (l * l), 0, 1), d = Math.hypot(q[0] + (n[0] - q[0]) * u - t.x, q[1] + (n[1] - q[1]) * u - t.z); if (d < best) { best = d; t.r = Math.atan2(-(n[1] - q[1]), n[0] - q[0]); } }); }
  const pit = Flora.treePit(), soil = patch(pbrSoil(earth)); scatter(group, pits, pit.frame, stone, false, undefined, 90); scatter(group, pits, pit.soil, soil, false, undefined, 90);
  scatter(group, clumps[0], Flora.shrub(81, 0.55, 0.6, 0.5, 22, 1), leafMat, true, undefined, 110); scatter(group, clumps[1], Flora.shrub(82, 0.5, 0.75, 0.5, 20, 2), leafMat, true, undefined, 110);
  for (const h of p.hedges) { const w = h.x1 - h.x0, d = h.z1 - h.z0, along = w >= d, L = along ? w : d, n = Math.max(1, Math.round(L / 0.85)), deep = Math.round(Math.min(w, d) * 10) / 10; for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * L, [x, z] = toWorld(h.f, along ? h.x0 + t : (h.x0 + h.x1) / 2, along ? (h.z0 + h.z1) / 2 : h.z0 + t); (tufts.get(deep) ?? tufts.set(deep, []).get(deep)!).push({ x, z, y: (h.f.y ?? 0) + 1.15, r: h.f.a + (along ? 0 : Math.PI / 2) + (i % 2) * Math.PI, s: 0.94 + hash(x, z) * 0.12 }); } }
  for (const [deep, l] of tufts) scatter(group, l, Flora.hedgeTuft(91, deep), leafMat, false, undefined, 46);
}
const pbrSoil = (t: Tex.Pbr) => new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, color: 0x8a6f58, roughness: 1 });

// ---------------------------------------------------------------- luz nocturna de cada ciudad en una textura

function lightMap(p: CityPlan, extra: { x: number; z: number; r: number; c: RGB; k: number }[], L: Rect, N: number): { t: THREE.Texture; rect: THREE.Vector4 } {
  const m = 34;
  const x0 = L.x0 - m, z0 = L.z0 - m, W = L.x1 - L.x0 + 2 * m, D = L.z1 - L.z0 + 2 * m;
  const [c, x] = Tex.canvas(N);
  x.fillStyle = '#04050a'; x.fillRect(0, 0, N, N);
  x.globalCompositeOperation = 'lighter';
  const sx = N / W, sz = N / D;
  const blob = (wx: number, wz: number, r: number, [cr, cg, cb]: RGB, k: number) => {
    const px = (wx - x0) * sx, pz = (wz - z0) * sz, R = r * sx; if (px < -R || pz < -R || px > N + R || pz > N + R) return; const g = x.createRadialGradient(px, pz, 0, px, pz, R);
    for (let i = 0; i <= 8; i++) { const t = i / 8, f = k * Math.pow(1 - t * t, 2) / (1 + 3 * t * t); g.addColorStop(t, `rgb(${cr * f | 0},${cg * f | 0},${cb * f | 0})`); }
    x.fillStyle = g; x.fillRect(px - R, pz - R, R * 2, R * 2);
  };
  for (const l of p.lamps) blob(l.x + Math.sin(l.r) * Props.LAMP_ARM * l.s, l.z + Math.cos(l.r) * Props.LAMP_ARM * l.s, 15 * l.s, [255, 172, 92], 0.52);
  const rng = makeRng(3);
  for (const l of p.alley.lamps) blob(l.x + Math.sin(l.r) * 0.8, l.z + Math.cos(l.r) * 0.8, 7, [255, 176, 96], 0.42);
  for (const l of p.street.shelters) blob(l.x, l.z, 5, [200, 222, 255], 0.3);
  for (const { ax, az, bx, bz, b } of walls(p, 'calle')) {
    if (!b.shop) continue;
    const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len;
    const velho = p.rio.solar(ax - nx, az - nz) && p.rio.solar(bx - nx, bz - nz); for (let t = 4; t < len; t += 8) { const c: RGB = rng.chance(0.3) ? [190, 220, 255] : [255, 196, 130]; if (!velho) blob(ax + ((bx - ax) * t) / len + nx * 1.2, az + ((bz - az) * t) / len + nz * 1.2, 6, c, 0.24); }
  }
  for (const n of neon) { const q = new THREE.Color(Tex.SIGNS[n.k][1]); blob(n.x, n.z, 11, [q.r * 255, q.g * 255, q.b * 255], 0.55); }
  for (const h of p.houses) { const [wx, wz] = toWorld(h.f, (h.path.x0 + h.path.x1) / 2, h.body.z1 + 1.6); blob(wx, wz, 7, [255, 190, 120], 0.34); }
  for (const l of extra) blob(l.x, l.z, l.r, l.c, l.k);
  for (const g of p.garages) for (const d of [-18, 0, 18]) blob(...toWorld(g.f, d, g.building.z1 + 4), 15, [70, 190, 255], 0.5);
  x.globalCompositeOperation = 'source-over';
  const t = Tex.toTexture(c, false, false);
  t.flipY = false; t.needsUpdate = true;
  return { t, rect: new THREE.Vector4(x0, z0, 1 / W, 1 / D) };
}
export { roadMeshes };
