/**
 * Relieve de las fachadas que se ven de cerca: marcos, alféizares, dinteles, pilastras, persianas, toldos y la carpintería
 * de los locales. Cada pieza encaja con el hueco que ya dibuja la textura, se instancia y solo existe a unos metros.
 * Medidas de los huecos en píxeles de su celda (128 × 128), como en `textures.ts`.
 */
import * as THREE from 'three';
import { bevelBox } from './kit';
import { hash, toWorld } from './geo';
import { merged } from './props';
import { shopInfo } from './shopfronts';
import { shutterOpen } from './textures';
import { CELL_SIZE, SHOP_H, Style, type Building, type CityPlan, type PropAt, type Rect } from './plan';

type G = THREE.BufferGeometry;
/** Por encima de esta altura basta con la textura. */
const TOP = 25;
const paint = (g: G, c: number) => { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
/** Caja apoyada en la pared: x e y son el rectángulo en metros y d lo que sobresale. */
/** Las UV de las piezas van en metros: se llevan a la escala del hormigón de las cornisas. */
const slab = (c: number, x0: number, x1: number, y0: number, y1: number, d: number, z = 0) => paint(bevelBox(x1 - x0, y1 - y0, d + 0.04, Math.min(0.014, d * 0.3), (x0 + x1) / 2, (y0 + y1) / 2, z + d / 2 - 0.02), c);

const W = 0xffffff, IRON = 0x33363a;
/** Hueco de la ventana de cada estilo: x0, x1, arriba, abajo. */
const HOLE: Partial<Record<Style, [number, number, number, number]>> = { [Style.Brick]: [34, 94, 27, 103], [Style.Concrete]: [16, 112, 26, 98], [Style.Stucco]: [41, 87, 22, 114], [Style.Deco]: [31, 97, 12, 94] };

interface Kit { stone: G | null; metal: G | null; leaf: G | null; blinds: G[]; awning: G | null }
function kitOf(s: Style): Kit {
  const [cw, ch] = CELL_SIZE[s], X = (p: number) => (p / 128 - 0.5) * cw, Y = (p: number) => ((128 - p) / 128) * ch;
  const at = (c: number, x0: number, x1: number, top: number, bottom: number, d: number, z = 0) => slab(c, X(x0), X(x1), Y(bottom), Y(top), d, z);
  const stone: G[] = [], metal: G[] = [], leaf: G[] = [];
  if (s === Style.Brick) stone.push(at(W, 27, 101, 103, 109, 0.15), at(0xe9e2d6, 29, 99, 15, 27, 0.06), at(W, 27, 101, 12.5, 15.5, 0.1));
  if (s === Style.Concrete) { stone.push(at(W, 12, 116, 98, 103, 0.17), at(0xf0eee9, 12, 116, 21, 26, 0.1), at(0xf0eee9, 12, 16, 26, 98, 0.1), at(0xf0eee9, 112, 116, 26, 98, 0.1)); metal.push(at(IRON, 77, 80, 27, 97, 0.05)); }
  if (s === Style.Stucco) { stone.push(at(W, 36, 41, 17, 115, 0.06), at(W, 87, 92, 17, 115, 0.06), at(W, 36, 92, 17, 22, 0.06), at(W, 33, 95, 13.5, 17, 0.12), at(W, 0, 128, 121, 126, 0.06)); for (const [a, b] of [[13, 36], [92, 115]]) { leaf.push(at(0x3f5a4b, a, b, 20, 114, 0.045, 0.02)); for (let k = 0; k < 8; k++) leaf.push(paint(new THREE.BoxGeometry(X(b - 3) - X(a + 3), Y(0) - Y(7), 0.02).rotateX(-0.35).translate((X(a) + X(b)) / 2, Y(28.5 + k * 11), 0.068), 0x4a6a58)); } }
  if (s === Style.Office) { stone.push(at(W, 0, 128, 98, 102, 0.14), at(0xf0ece4, 0, 128, 18, 22, 0.09)); metal.push(at(IRON, 62, 65, 24, 96, 0.06), at(IRON, 0, 2, 24, 96, 0.06)); }
  if (s === Style.Glass) metal.push(at(0xa4adb4, 0, 4, 0, 128, 0.11), at(0x8b949b, 4, 128, 96, 99, 0.06));
  if (s === Style.Deco) stone.push(at(W, 0, 13, 0, 128, 0.14), at(W, 115, 128, 0, 128, 0.14), at(0xf1e6cf, 26, 102, 94, 99, 0.12), at(0xf1e6cf, 28, 100, 8, 12, 0.07));
  const blinds: G[] = [], h = HOLE[s];
  if (h && s !== Style.Stucco) for (const f of [0.3, 0.62]) { const n = Math.round(((h[3] - h[2]) * f) / 5), q: G[] = [at(0xd8d8d4, h[0], h[1], h[2], h[2] + 4, 0.07)]; for (let k = 0; k < n; k++) q.push(paint(new THREE.BoxGeometry(X(h[1] - 1) - X(h[0] + 1), Y(0) - Y(4.3), 0.03).translate((X(h[0]) + X(h[1])) / 2, Y(h[2] + 6.4 + k * 5), 0.02), W)); blinds.push(merged(q)); }
  let awning: G | null = null;
  if (h && (s === Style.Stucco || s === Style.Brick)) { // lona inclinada con faldón
    const x0 = X(h[0] - 6), x1 = X(h[1] + 6), y = Y(h[2] - 2), d = 0.75, drop = 0.55, w = x1 - x0, L = Math.hypot(d, drop), a = Math.atan2(drop, d);
    awning = merged([paint(new THREE.BoxGeometry(w, 0.025, L).rotateX(a).translate((x0 + x1) / 2, y - drop / 2, d / 2), W), paint(new THREE.BoxGeometry(w, 0.16, 0.02).translate((x0 + x1) / 2, y - drop - 0.07, d), W), slab(IRON, x0, x1, y - 0.04, y + 0.05, 0.09)]);
  }
  const j = (l: G[]) => (l.length ? merged(l) : null); return { stone: j(stone), metal: j(metal), leaf: j(leaf), blinds, awning };
}

/** Carpintería de un local de 8 m: pies derechos, travesaño y antepecho. `door` = puerta a la izquierda, al centro o a la derecha. */
function shopFrame(door: 0 | 1 | 2): G {
  const px = (v: number) => v / 100 - 4, y = (v: number) => 4.75 - v / 100, q: G[] = [], at = (x0: number, x1: number, top: number, bottom: number, d: number, c = W) => q.push(slab(c, px(x0), px(x1), y(bottom), y(top), d));
  const bays = door === 1 ? [[26, 284], [341, 459], [516, 774]] : door === 0 ? [[26, 144], [160, 456], [472, 774]] : [[26, 326], [342, 640], [656, 774]];
  at(8, 792, 97, 111, 0.13); at(8, 25, 111, 474, 0.11); at(775, 792, 111, 474, 0.11);
  for (let i = 0; i < 2; i++) at(bays[i][1] + 1, bays[i + 1][0] - 1, 111, 474, 0.11);
  bays.forEach(([a, b], i) => { if (i === door) return; at(a, b, 424, 436, 0.17); at(a, b, 436, 474, 0.07, 0xb8b8b8); });
  return merged(q);
}

export interface ShopAt { x: number; z: number; r: number; k: number; w: number }
type Put = (list: PropAt[], g: G, mat: 'stone' | 'liso', far: number, cast: boolean) => void;
/** Reparte las piezas por las fachadas que dan a la calle. `tint` es el color de la piedra de cada edificio. */
export function facadeRelief(plan: CityPlan, shops: ShopAt[], tint: (b: Building) => number, put: Put) {
  const faces = (r: Rect): [number, number, number, number][] => [[r.x0, r.z1, r.x1, r.z1], [r.x1, r.z0, r.x0, r.z0], [r.x1, r.z1, r.x1, r.z0], [r.x0, r.z0, r.x0, r.z1]], CLOTH = [0x9c2b25, 0x23513f, 0xb9812d, 0xe2d9c6, 0x2a4a72], BLIND = [0xece7da, 0xdcd6c8, 0xa9a69b, 0x77877a, 0x93745a];
  for (const s of [Style.Brick, Style.Concrete, Style.Glass, Style.Stucco, Style.Office, Style.Deco]) {
    const K = kitOf(s), [cw, ch] = CELL_SIZE[s], base: PropAt[] = [], leaves: PropAt[] = [], blinds: PropAt[][] = K.blinds.map(() => []), cloth: PropAt[] = [];
    for (const b of plan.buildings) {
      if (b.style !== s) continue; const col = tint(b), lona = CLOTH[b.seed % CLOTH.length], blind = BLIND[(b.seed >> 2) % BLIND.length], habit = hash(b.seed, 3) * 0.45;
      for (const t of b.tiers) faces(t).forEach(([ax, az, bx, bz], fi) => {
        if (b.side[fi] !== 'calle' || (b.stairs && ((b.stairs.side === 1 && fi === 2) || (b.stairs.side === -1 && fi === 3)))) return;
        const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / cw)), tx = (bx - ax) / L, tz = (bz - az) / L, rows = Math.round((t.y1 - t.y0) / ch), r = b.f.a + Math.atan2(-tz, tx), v0 = Math.round((t.y0 - SHOP_H - 0.15) / ch) + (b.seed % 8);
        for (let q = 0; q < rows; q++) {
          const y = t.y0 + q * ch; if (y > TOP) break;
          for (let c = 0; c < n; c++) {
            const d = ((c + 0.5) / n) * L, [x, z] = toWorld(b.f, ax + tx * d, az + tz * d), a: PropAt = { x, z, y: y + (b.f.y ?? 0), r, s: 1, w: L / n / cw, c: col }, h = hash(b.seed * 7 + fi * 31 + c, q * 13 + 5);
            base.push(a);
            if (s === Style.Stucco && shutterOpen[(7 - ((v0 + q) % 8)) * 8 + ((b.seed + fi * 37 + c) % 8)]) leaves.push({ ...a, c: undefined });
            if (blinds.length && h < habit) blinds[h < habit * 0.5 ? 0 : 1].push({ ...a, c: blind }); else if (K.awning && h > 0.94) cloth.push({ ...a, c: lona });
            if (h > 0.4 && h < 0.43 && s !== Style.Glass && s !== Style.Office) plan.alley.acs.push({ x: x + Math.sin(r) * 0.02 - Math.cos(r) * cw * 0.3, z: z + Math.cos(r) * 0.02 + Math.sin(r) * cw * 0.3, y: a.y + 0.25, r, s: 0.9 });
          }
        }
      });
    }
    if (K.stone) put(base, K.stone, 'stone', 75, true); if (K.metal) put(base.map((a) => ({ ...a, c: undefined })), K.metal, 'liso', 60, false);
    if (K.leaf) put(leaves, K.leaf, 'liso', 65, true); K.blinds.forEach((g, i) => put(blinds[i], g, 'liso', 60, false)); if (K.awning) put(cloth, K.awning, 'liso', 90, true);
  }
  for (const d of [0, 1, 2] as const) put(shops.filter((q) => shopInfo(q.k).door === d).map((q) => ({ x: q.x, z: q.z, y: 0, r: q.r, s: 1, w: q.w, c: new THREE.Color(shopInfo(q.k).frame).getHex() })), shopFrame(d), 'liso', 85, true);
}
