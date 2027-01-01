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

/** Lo mismo sin cantos romos, para lo que se ve de lejos y se repite mucho. */
const plank = (c: number, x0: number, x1: number, y0: number, y1: number, d: number, z = 0) => paint(new THREE.BoxGeometry(x1 - x0, y1 - y0, d + 0.02).translate((x0 + x1) / 2, (y0 + y1) / 2, z + d / 2 - 0.01), c);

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

/** Color de la obra propia de cada pieza añadida; lo blanco toma el de la piedra del edificio. */
const GLASSY = 0x16222a, CURTAIN = 0x6f6a5f;
/** Barandilla de hierro: pasamanos, zócalo y barrotes, por delante y por los dos costados. */
function railing(x0: number, x1: number, y: number, d: number, step: number, sides = true): G[] {
  const q: G[] = [], bar = (w: number, h: number, l: number, x: number, yy: number, z: number) => q.push(paint(new THREE.BoxGeometry(w, h, l).translate(x, yy, z), IRON)), n = Math.round((x1 - x0) / step);
  for (const k of [0.06, 0.98]) { bar(x1 - x0, k > 0.5 ? 0.045 : 0.025, k > 0.5 ? 0.05 : 0.025, (x0 + x1) / 2, y + k, d); if (sides) for (const x of [x0, x1]) bar(0.03, k > 0.5 ? 0.045 : 0.025, d, x, y + k, d / 2); }
  const rod = (x: number, z: number) => q.push(paint(new THREE.CylinderGeometry(0.0105, 0.0105, 0.92, 3, 1, true).translate(x, y + 0.52, z).toNonIndexed(), IRON)); // barrote de tres caras: a esta distancia no se distingue y pesa la mitad
  for (let k = 0; k <= n; k++) rod(x0 + ((x1 - x0) * k) / n, d); if (sides) for (const x of [x0, x1]) for (let z = d - step; z > 0.05; z -= step) rod(x, z);
  return q;
}
/** Mirador: un cuerpo de madera y cristal que vuela 60 cm. Se apila una pieza por planta; va aparte el remate de abajo y el de arriba. */
function bay(cw: number, ch: number) {
  const w = Math.min(cw * 0.45, 1.3), d = 0.6, m = d - 0.02, f: G[] = [plank(W, -w, w, 0, 0.78, d), plank(W, -w, w, ch - 0.34, ch, d), plank(W, -w - 0.05, w + 0.05, 0.76, 0.84, d + 0.06), plank(W, -w - 0.05, w + 0.05, ch - 0.1, ch, d + 0.07)], g: G[] = [];
  for (const x of [-w + 0.05, -w / 3, w / 3, w - 0.05]) f.push(plank(W, x - 0.045, x + 0.045, 0.8, ch - 0.3, 0.09, m - 0.09)); f.push(plank(W, -w, w, ch - 0.95, ch - 0.89, 0.07, m - 0.08)); for (const x of [-w, w]) f.push(plank(W, x - 0.03, x + 0.03, 0.8, ch - 0.3, 0.1));
  for (const k of [-1, 0, 1]) f.push(plank(0xdedede, k * w * 0.66 - w * 0.25, k * w * 0.66 + w * 0.25, 0.16, 0.62, 0.025, d));
  g.push(plank(GLASSY, -w + 0.02, w - 0.02, 0.8, ch - 0.3, d - 0.07)); for (const k of [-1, 1]) g.push(plank(CURTAIN, k > 0 ? w * 0.62 : -w + 0.08, k > 0 ? w - 0.08 : -w * 0.62, 0.84, ch - 0.34, 0.006, d - 0.07));
  const foot = merged([0, 1, 2].map((k) => plank(W, -w + 0.1 * (k + 1), w - 0.1 * (k + 1), -0.17 * (k + 1), -0.17 * k, d - 0.16 * (k + 1)))), cap = merged([plank(W, -w - 0.1, w + 0.1, 0, 0.1, d + 0.12), plank(0x8a8f92, -w, w, 0.1, 0.2, d - 0.05), plank(0x8a8f92, -w + 0.15, w - 0.15, 0.2, 0.3, d - 0.28)]);
  return { frame: merged(f), glass: merged(g), foot, cap };
}
/** Balcón de losa volada, con peto macizo o barandilla. */
function terrace(cw: number, solid: boolean): G {
  const w = cw * 0.44, d = 1.05, q: G[] = [plank(W, -w, w, 0.02, 0.18, d)];
  if (solid) { q.push(plank(0xf2efe8, -w, w, 0.18, 0.92, 0.09, d - 0.09)); for (const x of [-w + 0.04, w - 0.04]) q.push(plank(0xf2efe8, x - 0.04, x + 0.04, 0.18, 0.92, d - 0.06)); q.push(plank(IRON, -w, w, 1.02, 1.07, 0.05, d - 0.07)); for (const k of [-0.9, 0, 0.9]) q.push(plank(IRON, k * w - 0.015, k * w + 0.015, 0.9, 1.04, 0.03, d - 0.06)); } else q.push(...railing(-w + 0.03, w - 0.03, 0.18, d - 0.04, 0.13));
  return merged(q);
}
/** Jardinera colgada del antepecho, con plantas de flor. */
function flowerBox(half: number): G {
  const q: G[] = [plank(0x8a4f34, -half, half, -0.02, 0.17, 0.24, 0.06), plank(IRON, -half + 0.1, -half + 0.13, -0.16, 0, 0.28), plank(IRON, half - 0.13, half - 0.1, -0.16, 0, 0.28)];
  for (let k = 0; k < 22; k++) { const x = (hash(k, 1) * 2 - 1) * (half - 0.06), y = 0.2 + hash(k, 2) * 0.17 - (k % 4 ? 0 : 0.2), z = 0.1 + hash(k, 3) * 0.2 + (k % 4 ? 0 : 0.1); q.push(paint(new THREE.IcosahedronGeometry(k % 3 ? 0.075 : 0.045, 0).rotateX(k).scale(1.1, 0.8, 1).translate(x, y, z), k % 3 ? [0x4d7a35, 0x3c6530][k % 2] : W)); }
  return merged(q.map((g) => (g.index ? g.toNonIndexed() : g)));
}
/** Ménsula de cornisa. */
const corbel = () => merged([plank(W, -0.1, 0.1, 0.2, 0.36, 0.3), plank(W, -0.085, 0.085, 0.07, 0.2, 0.2), plank(W, -0.07, 0.07, 0, 0.07, 0.1)]);
/** Sillares de esquina: largos y cortos, doblando a la otra cara. */
const quoin = (ch: number) => { const q: G[] = [], n = 6, h = ch / n; for (let k = 0; k < n; k++) q.push(plank(W, k % 2 ? -0.34 : -0.56, 0.045, k * h + 0.015, (k + 1) * h - 0.015, 0.045), plank(W, 0, 0.045, k * h + 0.015, (k + 1) * h - 0.015, k % 2 ? 0.045 : 0.045, k % 2 ? -0.5 : -0.3)); return merged(q); };
/** Parasol de oficina: lamas horizontales sobre ménsulas. */
const louvre = (cw: number, ch: number) => { const q: G[] = []; for (let k = 0; k < 4; k++) q.push(paint(new THREE.BoxGeometry(cw, 0.035, 0.17).rotateX(0.5).translate(0, ch * 0.83, 0.16 + k * 0.17), 0xc3c8ca)); for (const x of [-cw / 2, 0]) q.push(plank(0x8b9195, x - 0.02, x + 0.02, ch * 0.815, ch * 0.845, 0.76)); return merged(q); };
/** Costilla vertical de los edificios de cristal. */
const fin = (cw: number, ch: number) => plank(0xb9c0c4, -cw / 2 - 0.035, -cw / 2 + 0.035, 0, ch, 0.42);

/** Carpintería de un local de 8 m: pies derechos, travesaño y antepecho. `door` = puerta a la izquierda, al centro o a la derecha. */
function shopFrame(door: 0 | 1 | 2): G {
  const px = (v: number) => v / 100 - 4, y = (v: number) => 4.75 - v / 100, q: G[] = [], at = (x0: number, x1: number, top: number, bottom: number, d: number, c = W) => q.push(slab(c, px(x0), px(x1), y(bottom), y(top), d));
  const bays = door === 1 ? [[26, 284], [341, 459], [516, 774]] : door === 0 ? [[26, 144], [160, 456], [472, 774]] : [[26, 326], [342, 640], [656, 774]];
  at(8, 792, 97, 111, 0.13); at(8, 25, 111, 474, 0.11); at(775, 792, 111, 474, 0.11);
  for (let i = 0; i < 2; i++) at(bays[i][1] + 1, bays[i + 1][0] - 1, 111, 474, 0.11);
  bays.forEach(([a, b], i) => { if (i === door) return; at(a, b, 424, 436, 0.17); at(a, b, 436, 474, 0.07, 0xb8b8b8); });
  return merged(q);
}

const BLOOM = [0xc8324a, 0xe9e4ee, 0xd8642c, 0xb65a9e, 0xe2b23a];
type Look = 'liso' | 'mirador' | 'terraza' | 'frances' | 'parasol' | 'costilla';
/** Rasgo que distingue a cada edificio. Pesa el barrio (manzanas de unos 220 m) para que las calles tengan parecido de familia. */
function lookOf(b: Building): Look {
  const zone = hash(Math.floor(b.f.x / 220) + 11, Math.floor(b.f.z / 220) - 7), h = hash(b.seed, 11) * 0.55 + zone * 0.45;
  if (b.style === Style.Brick) return h < 0.36 ? 'frances' : h < 0.6 ? 'mirador' : 'liso';
  if (b.style === Style.Deco) return h < 0.5 ? 'mirador' : h < 0.66 ? 'frances' : 'liso';
  if (b.style === Style.Concrete) return h < 0.62 ? 'terraza' : 'liso';
  if (b.style === Style.Office) return h < 0.5 ? 'parasol' : 'liso';
  return b.style === Style.Glass && h < 0.45 ? 'costilla' : 'liso';
}
export interface ShopAt { x: number; z: number; r: number; k: number; w: number }
type Put = (list: PropAt[], g: G, mat: 'stone' | 'liso' | 'vidrio' | 'luz', far: number, cast: boolean, size?: number) => void;
/** Reparte las piezas por las fachadas que dan a la calle. `tint` es el color de la piedra de cada edificio. */
export function facadeRelief(plan: CityPlan, shops: ShopAt[], tint: (b: Building) => number, balcony: Set<string>, put: Put) {
  const faces = (r: Rect): [number, number, number, number][] => [[r.x0, r.z1, r.x1, r.z1], [r.x1, r.z0, r.x0, r.z0], [r.x1, r.z1, r.x1, r.z0], [r.x0, r.z0, r.x0, r.z1]], CLOTH = [0x9c2b25, 0x23513f, 0xb9812d, 0xe2d9c6, 0x2a4a72], BLIND = [0xece7da, 0xdcd6c8, 0xa9a69b, 0x77877a, 0x93745a];
  for (const s of [Style.Brick, Style.Concrete, Style.Glass, Style.Stucco, Style.Office, Style.Deco]) {
    const K = kitOf(s), [cw, ch] = CELL_SIZE[s], base: PropAt[] = [], leaves: PropAt[] = [], blinds: PropAt[][] = K.blinds.map(() => []), cloth: PropAt[] = [];
    const bays: PropAt[] = [], feet: PropAt[] = [], caps: PropAt[] = [], solid: PropAt[] = [], open: PropAt[] = [], juliet: PropAt[] = [], boxes: PropAt[] = [], corbels: PropAt[] = [], quoins: PropAt[] = [], ribs: PropAt[] = [];
    for (const b of plan.buildings) {
      if (b.style !== s) continue; const col = tint(b), lona = CLOTH[b.seed % CLOTH.length], blind = BLIND[(b.seed >> 2) % BLIND.length], habit = hash(b.seed, 3) * 0.45, look = lookOf(b);
      for (const t of b.tiers) faces(t).forEach(([ax, az, bx, bz], fi) => {
        if (b.side[fi] !== 'calle' || (b.stairs && ((b.stairs.side === 1 && fi === 2) || (b.stairs.side === -1 && fi === 3)))) return;
        const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / cw)), tx = (bx - ax) / L, tz = (bz - az) / L, rows = Math.round((t.y1 - t.y0) / ch), r = b.f.a + Math.atan2(-tz, tx), v0 = Math.round((t.y0 - SHOP_H - 0.15) / ch) + (b.seed % 8);
        // carácter del edificio: lo que vuela se ve de lejos, así que sube hasta arriba; el detalle menudo se queda en los primeros pisos
        const put2 = (l: PropAt[], along: number, y: number, c?: number, w = L / n / cw) => { const [x, z] = toWorld(b.f, ax + tx * along, az + tz * along); l.push({ x, z, y: y + (b.f.y ?? 0), r, s: 1, w, c }); };
        const last = t === b.tiers[b.tiers.length - 1], free = !b.stairs, cols = new Set<number>(), paintw = [0xf0ece2, 0x5b6f63, 0x7a5240, 0xd8dcd8][b.seed & 3];
        if (free && rows > 1) {
          if (look === 'mirador' && n > 2) for (let c = 1; c < n - 1; c++) if (n % 2 ? c === (n - 1) / 2 || (n > 8 && (c === 2 || c === n - 3)) : c === n / 2 || c === n / 2 - 1) { cols.add(c); const d = ((c + 0.5) / n) * L; for (let q = 0; q < rows - 1; q++) put2(bays, d, t.y0 + q * ch, paintw); put2(feet, d, t.y0, paintw); put2(caps, d, t.y0 + (rows - 1) * ch, paintw); }
          if (look === 'terraza') for (let c = 0; c < n; c++) if ((c + (b.seed & 1)) % (n > 7 ? 3 : 2) === 0) { cols.add(c); for (let q = rows > 3 ? 0 : 1; q < rows; q++) put2(b.seed & 2 ? solid : open, ((c + 0.5) / n) * L, t.y0 + q * ch, col); }
          if (look === 'frances') for (let c = 0; c < n; c++) for (let q = 0; q < rows; q++) { const y = t.y0 + q * ch; if (y < TOP && (q === 0 || (c + q + b.seed) % 3)) put2(juliet, ((c + 0.5) / n) * L, y); }
          if (look === 'parasol') for (let q = 0; q < rows; q++) { if (t.y0 + q * ch > TOP + 20) break; for (let c = 0; c < n; c++) put2(ribs, ((c + 0.5) / n) * L, t.y0 + q * ch); }
          if (look === 'costilla') for (let q = 0; q < rows; q++) { if (t.y0 + q * ch > TOP + 20) break; for (let c = 0; c < n; c++) put2(ribs, ((c + 0.5) / n) * L, t.y0 + q * ch); }
          if ((s === Style.Brick || s === Style.Deco) && (b.seed >> 3) % 2 === 0) for (let q = 0; q < rows && t.y0 + q * ch < TOP; q++) { put2(quoins, L, t.y0 + q * ch, col, 1); }
          if (last && !b.tiled && t.y1 < TOP + 14 && s !== Style.Glass && s !== Style.Office && s !== Style.Concrete) for (let k = 0, m = Math.round(L / 0.95); k < m; k++) put2(corbels, ((k + 0.5) / m) * L, t.y1 - 0.5, col, 1);
        }
        for (let q = 0; q < rows; q++) {
          const y = t.y0 + q * ch; if (y > TOP) break;
          for (let c = 0; c < n; c++) {
            const d = ((c + 0.5) / n) * L, [x, z] = toWorld(b.f, ax + tx * d, az + tz * d), a: PropAt = { x, z, y: y + (b.f.y ?? 0), r, s: 1, w: L / n / cw, c: col }, h = hash(b.seed * 7 + fi * 31 + c, q * 13 + 5);
            base.push(a); if (cols.has(c) && look === 'mirador' && q < rows - 1) continue;
            if (s === Style.Stucco ? !balcony.has(`${b.seed},${b.f.x | 0},${b.x0 | 0},${fi},${c}`) && h < 0.3 : s === Style.Brick && look !== 'frances' && h > 0.6 && h < 0.72) boxes.push({ ...a, y: a.y + (s === Style.Stucco ? 0.5 : 0.66), c: BLOOM[(b.seed + c) % BLOOM.length] });
            if (s === Style.Stucco && shutterOpen[(7 - ((v0 + q) % 8)) * 8 + ((b.seed + fi * 37 + c) % 8)]) leaves.push({ ...a, c: undefined });
            if (blinds.length && h < habit) blinds[h < habit * 0.5 ? 0 : 1].push({ ...a, c: blind }); else if (K.awning && h > 0.94) cloth.push({ ...a, c: lona });
            if (h > 0.4 && h < 0.43 && s !== Style.Glass && s !== Style.Office) plan.alley.acs.push({ x: x + Math.sin(r) * 0.02 - Math.cos(r) * cw * 0.3, z: z + Math.cos(r) * 0.02 + Math.sin(r) * cw * 0.3, y: a.y + 0.25, r, s: 0.9 });
          }
        }
      });
    }
    const B = bay(cw, ch); put(bays, B.frame, 'liso', 190, true, 96); for (const lit of [false, true]) put(bays.filter((a) => hash(Math.round(a.x * 3) + Math.round(a.y), Math.round(a.z * 3)) < 0.3 === lit).map((a) => ({ ...a, c: undefined })), B.glass, lit ? 'luz' : 'vidrio', 190, false, 96); put(feet, B.foot, 'liso', 150, false, 96); put(caps, B.cap, 'liso', 190, true, 96);
    const hole = HOLE[s]; put(solid, terrace(cw, true), 'liso', 230, true, 96); put(open, terrace(cw, false), 'liso', 130, true, 96); put(quoins, quoin(ch), 'stone', 75, false, 96); put(corbels, corbel(), 'stone', 75, true, 96); if (hole) { put(juliet, merged(railing((hole[0] / 128 - 0.5) * cw - 0.09, (hole[1] / 128 - 0.5) * cw + 0.09, ((128 - hole[3]) / 128) * ch - 0.05, 0.19, 0.12)), 'liso', 70, false, 96); put(boxes, flowerBox(((hole[1] - hole[0]) / 256) * cw - 0.03), 'liso', 60, false, 96); }
    put(ribs, s === Style.Glass ? fin(cw, ch) : louvre(cw, ch), 'liso', 120, true, 96);
    if (K.stone) put(base, K.stone, 'stone', 75, true); if (K.metal) put(base.map((a) => ({ ...a, c: undefined })), K.metal, 'liso', 60, false);
    if (K.leaf) put(leaves, K.leaf, 'liso', 65, true); K.blinds.forEach((g, i) => put(blinds[i], g, 'liso', 60, false)); if (K.awning) put(cloth, K.awning, 'liso', 90, true);
  }
  for (const d of [0, 1, 2] as const) put(shops.filter((q) => shopInfo(q.k).door === d).map((q) => ({ x: q.x, z: q.z, y: 0, r: q.r, s: 1, w: q.w, c: new THREE.Color(shopInfo(q.k).frame).getHex() })), shopFrame(d), 'liso', 85, true);
}
