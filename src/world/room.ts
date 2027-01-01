/** Taller de interiores: materiales, piezas básicas y muebles con los que se montan tiendas y casa. Unidades en metros. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Box } from '../core/collision';
import { clamp, makeRng, type Rng } from '../core/util';
import { bevelBox, tint } from './kit';
import { merged } from './props';
import { emPt, t } from './rio/idioma';
import * as Tex from './textures';

type G = THREE.BufferGeometry;
export type MatName = 'pared' | 'suelo' | 'madera' | 'pintura' | 'metal' | 'tela' | 'piedra' | 'azulejo' | 'cristal' | 'luz' | 'negro' | 'envase' | 'vidrio' | 'fresco' | 'lomo' | 'precio';
export type Floor = 'cemento' | 'laminado' | 'parque' | 'espiga' | 'baldosa' | 'damero' | 'hidraulico' | 'terrazo';

/** Envases en español y en portugués. */
const packTex: THREE.Texture[] = [];
let spineTex: THREE.Texture | undefined, priceTex: THREE.Texture | undefined;
const maps = new Map<string, Tex.Pbr>();
export const cached = (k: string, f: () => Tex.Pbr) => { let m = maps.get(k); if (!m) maps.set(k, (m = f())); return m; };
/** Materiales fotoescaneados (Poly Haven, CC0): clave del material → archivo y metros que abarca. */
const SCANS: Record<string, [string, number]> = { 's-espiga': ['espiga', 3.4], 's-parque': ['parque', 1.7], 's-laminado': ['laminado', 1.7], 's-damero': ['damero', 2.4], 's-cemento': ['cemento', 3], 's-terrazo': ['terrazo', 2], ladrillofalse: ['ladrillo', 1.4], ladrillotrue: ['ladrillo_blanco', 1.8], veta: ['madera', 1.2], yeso: ['yeso', 2] };
const size = new WeakMap<Tex.Pbr, number>();
/** Los descarga una vez. Si alguno falla, se usa la versión dibujada por el juego. */
export async function loadScans(base: string) {
  const L = new THREE.TextureLoader(), get = async (f: string, srgb: boolean) => { const t = await L.loadAsync(`${base}${f}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  await Promise.all(Object.entries(SCANS).map(async ([k, [f, m]]) => { if (maps.has(k)) return; try { const [map, normalMap, orm] = await Promise.all([get(f + '_c', true), get(f + '_n', false), get(f + '_r', false)]), p = { map, normalMap, orm }; size.set(p, m); maps.set(k, p); } catch { /* queda la dibujada */ } }));
}
export const std = (m: Tex.Pbr | null, metres: number, o: THREE.MeshStandardMaterialParameters = {}) => {
  metres = (m && size.get(m)) || metres;
  const set = (t: THREE.Texture) => { const q = t.clone(); q.repeat.set(1 / metres, 1 / metres); q.needsUpdate = true; return q; };
  return new THREE.MeshStandardMaterial({ ...(m ? { map: set(m.map), normalMap: set(m.normalMap), roughnessMap: set(m.orm), aoMap: null } : {}), roughness: 1, metalness: 0, ...o });
};
/** Textura a partir de una función que pinta color, altura y rugosidad por píxel. */
export function pixels(N: number, bump: number, f: (x: number, y: number) => [number, number, number, number, number]): Tex.Pbr {
  const [c, x] = Tex.canvas(N), [co, o] = Tex.canvas(N), a = x.createImageData(N, N), b = o.createImageData(N, N), h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, [r, g, l, q, u] = f(i, j); a.data.set([r, g, l, 255], k * 4); h[k] = q; b.data.set([255, clamp(u, 0, 255), 0, 255], k * 4); }
  x.putImageData(a, 0, 0); o.putImageData(b, 0, 0);
  return { map: Tex.toTexture(c, true), normalMap: Tex.toTexture(Tex.normalFromHeight(h, N, bump), false), orm: Tex.toTexture(co, false) };
}
/** Madera: veta a lo largo de X, en tablas de `w` px con juntas, tono propio y largo irregular. */
export function wood(N: number, rows: number, len: number, base: [number, number, number], vary: number, seed: number, rough = 120): Tex.Pbr {
  const n = Tex.tileNoise(N, 4, 5, seed), fine = Tex.tileNoise(N, 64, 2, seed + 1), rng = makeRng(seed), H = N / rows;
  const tone = [...Array(rows * 8)].map(() => rng.range(-1, 1)), off = [...Array(rows)].map(() => rng.range(0, 1)), sh = tone.map(() => [rng.int(0, N - 1), rng.int(0, N - 1)]);
  return pixels(N, 1.5, (x, y) => {
    const r = Math.floor(y / H), u = ((x / N + off[r]) % 1) * len, p = Math.floor(u), id = r * 8 + p, e = Math.min((y % H) / H, 1 - (y % H) / H) * H, el = (Math.min(u % 1, 1 - (u % 1)) * N) / len, gap = rows > 1 ? Math.min(1, Math.min(e, el) / 1.6) : 1;
    // veta: ruido estirado y anillos deformados
    const sx = Math.floor(x * 0.18 + sh[id][0]) % N, sy = (y * 3 + sh[id][1]) % N, g = n[sy * N + sx], ring = Math.sin((y / H) * 9 + g * 16 + tone[id] * 5) * 0.5 + 0.5, f = fine[y * N + (Math.floor(x * 0.25) % N)];
    const k = (1 + tone[id] * vary) * (0.8 + ring * 0.16 + (f - 0.5) * 0.3 + (g - 0.5) * 0.25) * (0.35 + 0.65 * gap);
    return [base[0] * k, base[1] * k, base[2] * k * (1 - tone[id] * vary * 0.4), gap * 0.7 + f * 0.12, rough + (f - 0.5) * 70 + (1 - gap) * 90];
  });
}
/** Espiga: tablillas a 45 grados. */
function herring(N: number): Tex.Pbr {
  const src = wood(N, 1, 1, [148, 112, 76], 0.02, 91), im = (src.map.image as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, N, N).data, rng = makeRng(8), tone = [...Array(64)].map(() => rng.range(0.78, 1.16)), W = N / 8;
  return pixels(N, 1.3, (x, y) => {
    // dos familias de tablillas perpendiculares escalonadas
    const a = Math.floor(x / W), b = Math.floor(y / W), d = (((a - b) % 4) + 4) % 4, along = d < 2, u = along ? x + (d === 0 ? 0 : 0) : y, v = along ? y % W : x % W, id = along ? (b * 7 + Math.floor((x - b * W + 8 * N) / (2 * W)) * 3) % 64 : (a * 5 + 31 + Math.floor((y - (a + 1) * W + 8 * N) / (2 * W)) * 11) % 64;
    const end = along ? (((x - b * W) % (2 * W)) + 2 * W) % (2 * W) : (((y - (a - 2) * W) % (2 * W)) + 2 * W) % (2 * W), gap = Math.min(1, Math.min(v, W - v, end, 2 * W - end) / 1.5), k = tone[id] * (0.42 + 0.58 * gap), q = ((Math.floor(v * 1.5 + id * 37) % N) * N + (Math.floor(u + id * 91) % N)) * 4;
    return [im[q] * k, im[q + 1] * k, im[q + 2] * k, gap, 96 + (1 - gap) * 90 + (im[q] - 120) * 0.3];
  });
}
function tiles(N: number, n: number, col: (i: number, j: number, u: number, v: number) => [number, number, number], rough: number, seed = 5): Tex.Pbr {
  const a = Tex.tileNoise(N, 8, 4, seed), W = N / n;
  return pixels(N, 1.6, (x, y) => { const u = (x % W) / W, v = (y % W) / W, e = Math.min(u, 1 - u, v, 1 - v) * W, g = Math.min(1, e / 2.2), c = col(Math.floor(x / W), Math.floor(y / W), u, v), s = 0.9 + (a[y * N + x] - 0.5) * 0.24; return [c[0] * s * g + 128 * (1 - g), c[1] * s * g + 122 * (1 - g), c[2] * s * g + 112 * (1 - g), g, rough + (1 - g) * 120 + (a[y * N + x] - 0.5) * 60]; });
}
/** Yeso: liso o con manchas de humedad y desconchones. */
function plaster(bad: boolean): Tex.Pbr {
  const N = 1024, a = Tex.tileNoise(N, 3, 6, 71), b = Tex.tileNoise(N, 90, 2, 72), c = Tex.tileNoise(N, 9, 4, 73);
  return pixels(N, bad ? 1.6 : 0.5, (x, y) => {
    const k = y * N + x, q = 1 + (a[k] - 0.5) * (bad ? 0.22 : 0.05) + (b[k] - 0.5) * 0.05;
    if (!bad) return [236 * q, 235 * q, 232 * q, b[k] * 0.4 + a[k] * 0.3, 215];
    const peel = clamp((a[k] * 0.7 + c[k] * 0.4 - 0.66) * 14, 0, 1), damp = clamp((c[k] * 0.6 + a[k] * 0.5 - 0.6) * 3, 0, 1), P = [222 * q, 212 * q, 188 * q], U = [168 + b[k] * 26, 150 + b[k] * 22, 124 + b[k] * 20], s = 1 - damp * 0.24;
    return [(P[0] + (U[0] - P[0]) * peel) * s, (P[1] + (U[1] - P[1]) * peel) * s * (1 - damp * 0.02), (P[2] + (U[2] - P[2]) * peel) * s * (1 - damp * 0.12), 0.6 - peel * 0.4 + b[k] * 0.1, 225];
  });
}
const fabric = () => { const N = 256; return pixels(N, 1.4, (x, y) => { const w = Math.sin((x / N) * Math.PI * 128) * Math.sin((y / N) * Math.PI * 128) * 0.5 + 0.5, q = 214 + w * 38; return [q, q, q, w, 238]; }); };
const marble = () => { const N = 1024, a = Tex.tileNoise(N, 3, 6, 61), b = Tex.tileNoise(N, 5, 5, 62); return pixels(N, 0.15, (x, y) => { const k = y * N + x, v = Math.pow(1 - Math.abs(a[k] - 0.5) * 2, 14), w = Math.pow(1 - Math.abs(b[k] - 0.5) * 2, 26) * 0.6, q = 236 - v * 92 - w * 60 + (b[k] - 0.5) * 16; return [q, q * 0.99, q * 0.97 + v * 6, 0.5, 44 + v * 30]; }); };
/** Solera de cemento fratasado: manchas anchas, marcas de llana y alguna grieta. */
function screed(): Tex.Pbr {
  const N = 1024, a = Tex.tileNoise(N, 2, 6, 81), b = Tex.tileNoise(N, 7, 4, 82), c = Tex.tileNoise(N, 120, 2, 83), d = Tex.tileNoise(N, 4, 5, 84);
  return pixels(N, 0.7, (x, y) => { const k = y * N + x, sweep = Math.sin((Math.hypot(x - 300, y - 420) + a[k] * 260) * 0.09) * 0.5 + 0.5, cr = Math.abs(d[k] - 0.5) < 0.0016 ? 1 : 0, q = (0.84 + (a[k] - 0.5) * 0.5 + (b[k] - 0.5) * 0.16 + (c[k] - 0.5) * 0.05 + sweep * 0.02) * (1 - cr * 0.3); return [152 * q, 148 * q, 140 * q, 0.6 + c[k] * 0.06 + sweep * 0.05 - cr * 0.5, 178 - (a[k] - 0.5) * 120]; });
}
/** Marcas y productos inventados. */
const MEDS = ['Dolorex', 'Calmavit', 'Tosilán', 'Dermasol', 'Gastrín', 'Oculina', 'Vitamar C', 'Rinofrés', 'Articul', 'Hidraplus'], FOOD = ['Galletas', 'Arroz', 'Café', 'Cacao', 'Pasta', 'Té verde', 'Lentejas', 'Azúcar', 'Harina', 'Tomate', 'Muesli', 'Sal marina'];
/** Envases, 8 × 4: 0–9 de farmacia, 10–21 de comida (a todo color) y 22–31 neutros, que se tiñen. */
function packs(): THREE.Texture {
  const [c, x] = Tex.canvas(2048), r = makeRng(77), W = 256, H = 512;
  for (let k = 0; k < 32; k++) {
    x.save(); x.beginPath(); x.rect((k % 8) * W, Math.floor(k / 8) * H, W, H); x.clip(); x.translate((k % 8) * W, Math.floor(k / 8) * H);
    if (k < 10) { const h = [205, 160, 28, 40, 280, 190, 22, 130, 352, 212][k], col = `hsl(${h},62%,42%)`; x.fillStyle = '#f7f8f6'; x.fillRect(0, 0, W, H); x.fillStyle = col; if (k % 3 === 0) { x.fillRect(0, H * 0.6, W, H); x.beginPath(); x.ellipse(W / 2, H * 0.62, W * 0.75, 60, 0, 0, 7); x.fill(); } else if (k % 3 === 1) x.fillRect(0, 0, W, H * 0.36); else { x.fillRect(0, 0, 44, H); x.fillRect(0, H - 70, W, 70); } x.fillStyle = `hsla(${h + 30},70%,60%,.8)`; x.beginPath(); x.arc(W * 0.7, H * 0.74, 38, 0, 7); x.fill();
      x.fillStyle = k % 3 === 1 ? '#fff' : `hsl(${h},60%,24%)`; x.font = '800 50px Overpass'; x.fillText(t(MEDS[k]), k % 3 === 2 ? 58 : 20, k % 3 === 1 ? 116 : 190, 184); x.fillStyle = '#5b6468'; x.font = '600 21px Overpass'; x.fillText(t(['20 comprimidos', '500 mg', 'jarabe 200 ml', 'crema SPF 50'][k % 4]), k % 3 === 2 ? 58 : 22, 240, 180); for (let i = 0; i < 3; i++) x.fillRect(k % 3 === 2 ? 58 : 22, 262 + i * 13, 120 - i * 22, 4); }
    else if (k < 22) { const q = k - 10, h = [34, 8, 22, 350, 48, 96, 78, 200, 42, 4, 30, 205][q], g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `hsl(${h},${q % 4 === 3 ? 25 : 68}%,${q % 3 ? 44 : 80}%)`); g.addColorStop(1, `hsl(${h},66%,${q % 3 ? 28 : 62}%)`); x.fillStyle = g; x.fillRect(0, 0, W, H);
      for (let i = 0; i < 22; i++) { x.fillStyle = `hsla(${h + r.range(-24, 24)},72%,${r.range(38, 78)}%,.85)`; x.beginPath(); x.ellipse(r.range(20, W - 20), r.range(H * 0.62, H * 0.92), r.range(16, 34), r.range(10, 22), r.range(0, 3), 0, 7); x.fill(); } x.fillStyle = 'rgba(253,248,234,.95)'; x.beginPath(); x.ellipse(W / 2, H * 0.32, 112, 76, 0, 0, 7); x.fill(); x.fillStyle = `hsl(${h},70%,24%)`; x.textAlign = 'center'; x.font = '400 50px Lobster'; x.fillText(t(FOOD[q]), W / 2, H * 0.34, 196); x.font = '600 20px Overpass'; x.fillText(['500 g', '1 kg', '250 g'][q % 3], W / 2, H * 0.42); x.textAlign = 'left'; }
    else { const v = r.int(222, 250), n = (q: number) => `rgb(${q},${q},${q})`; x.fillStyle = n(v); x.fillRect(0, 0, W, H); x.fillStyle = n(r.pick([120, 60, 170])); if (k % 4 === 0) x.fillRect(0, H * 0.34, W, H * 0.24); else if (k % 4 === 1) { x.beginPath(); x.arc(W / 2, H * 0.4, 74, 0, 7); x.fill(); } else if (k % 4 === 2) x.fillRect(24, H * 0.24, W - 48, 10); x.fillStyle = n(40); x.font = '700 42px "Josefin Sans"'; x.fillText(['norte', 'LUMO', 'kadre', 'Ona', 'VELT'][k % 5], 28, H * 0.2, 200); for (let i = 0; i < 4; i++) x.fillRect(28, H * 0.86 + i * 13, r.range(60, 180), 5); for (let i = 0; i < 16; i++) x.fillRect(180 + i * 3.4, H * 0.72, r.range(1, 2.8), 40); }
    const e = x.createLinearGradient(0, 0, W, 0); e.addColorStop(0, 'rgba(0,0,0,.3)'); e.addColorStop(0.03, 'rgba(255,255,255,.12)'); e.addColorStop(0.06, 'rgba(0,0,0,0)'); e.addColorStop(0.95, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(0,0,0,.3)'); x.fillStyle = e; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(0, H - 5, W, 5); x.fillRect(0, 0, W, 3); x.restore();
  }
  return Tex.toTexture(c, true);
}
const TITLES = ['La marea baja', 'Cartas a Nadia', 'El faro', 'Tierra de nadie', 'Trece lunas', 'Atlas de sal', 'Los inquilinos', 'Verano corto', 'El relojero', 'Nieve en mayo', 'Mapas', 'La casa azul', 'Ceniza', 'Puerto viejo', 'Historia del pan', 'Un lugar aparte'];
/** 32 lomos de libro con título, autor y sello. El canto superior sale de la última fila de píxeles (papel). */
function spines(): THREE.Texture {
  const [c, x] = Tex.canvas(2048, 1024), r = makeRng(88), W = 64, H = 1024;
  for (let k = 0; k < 32; k++) {
    const h = r.pick([4, 12, 24, 34, 44, 96, 150, 172, 200, 214, 224, 350]), light = r.chance(0.3), col = r.chance(0.16) ? '#1b1a19' : light ? `hsl(${h},${r.int(12, 34)}%,${r.int(74, 88)}%)` : `hsl(${h},${r.int(28, 62)}%,${r.int(20, 40)}%)`, ink = light ? `hsl(${h},40%,18%)` : r.pick(['#efe3c2', '#f4f1e8', '#d8b25a']);
    x.save(); x.translate(k * W, 0); x.beginPath(); x.rect(0, 0, W, H); x.clip(); x.fillStyle = col; x.fillRect(0, 0, W, H); if (k % 3 === 0) { x.fillStyle = ink; for (const y of [70, 84, 880, 894]) x.fillRect(0, y, W, 4); } else if (k % 3 === 1) { x.fillStyle = `hsla(${h + 180},45%,50%,.8)`; x.fillRect(0, 0, W, 150); }
    x.save(); x.translate(W / 2, 170); x.rotate(Math.PI / 2); x.fillStyle = ink; x.textBaseline = 'middle'; x.font = [`400 40px "Abril Fatface"`, '700 38px "Josefin Sans"', '400 46px "Bebas Neue"', '800 34px Overpass'][k % 4]; x.fillText(TITLES[k % 16], 0, 2, 430); x.font = '400 24px Overpass'; x.globalAlpha = 0.85; x.fillText(['R. Alcina', 'M. Ferrer', 'J. Oliver', 'C. Bru', 'P. Sanz'][k % 5], 480, 2, 190); x.restore(); x.fillStyle = ink; x.beginPath(); x.arc(W / 2, 950, 11, 0, 7); x.fill();
    const e = x.createLinearGradient(0, 0, W, 0); e.addColorStop(0, 'rgba(0,0,0,.55)'); e.addColorStop(0.25, 'rgba(255,255,255,.1)'); e.addColorStop(0.7, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(0,0,0,.55)'); x.fillStyle = e; x.fillRect(0, 0, W, H); x.restore();
  }
  x.fillStyle = '#e4dcc6'; x.fillRect(0, H - 14, 2048, 14); return Tex.toTexture(c, true);
}
/** Tira de precios del canto de una balda, 1 m. */
function prices(): THREE.Texture { const [c, x] = Tex.canvas(1024, 40), r = makeRng(5); x.fillStyle = '#d9dad7'; x.fillRect(0, 0, 1024, 40); for (let a = 10; a < 980; a += r.range(96, 150)) { x.fillStyle = r.chance(0.18) ? '#f3cf2e' : '#fdfdfb'; x.fillRect(a, 3, 78, 34); x.fillStyle = '#1a1a1a'; x.font = '800 24px Overpass'; x.fillText(`${r.int(1, 19)},${r.pick(['95', '50', '20', '99'])}`, a + 6, 27); x.fillRect(a + 62, 8, 10, 3); x.fillRect(a + 62, 14, 8, 3); } return Tex.toTexture(c, true); }
const FLOORS: Record<Floor, [() => Tex.Pbr, number]> = {
  cemento: [screed, 5.2], laminado: [() => wood(1024, 8, 2, [176, 142, 104], 0.09, 21, 128), 1.6], parque: [() => wood(1024, 10, 2, [128, 92, 62], 0.13, 22, 104), 1.8], espiga: [() => herring(1024), 1.3],
  baldosa: [() => tiles(512, 4, () => [206, 198, 184], 70), 1.4], damero: [() => tiles(512, 4, (i, j) => ((i + j) % 2 ? [38, 36, 35] : [216, 208, 192]), 60), 1.4],
  terrazo: [() => { const a = Tex.tileNoise(512, 90, 2, 9); return tiles(512, 3, (_i, _j, u, v) => { const q = 196 + (a[(Math.floor(v * 170) % 512) * 512 + (Math.floor(u * 170) % 512)] - 0.5) * 90; return [q, q, q * 0.98]; }, 60); }, 1.2],
  hidraulico: [() => tiles(512, 2, (_i, _j, u, v) => { const x = Math.abs(u - 0.5) * 2, y = Math.abs(v - 0.5) * 2, r = Math.hypot(x, y), s = x + y; return r < 0.34 ? [152, 62, 44] : s < 0.82 ? [222, 208, 180] : Math.abs(s - 1) < 0.17 ? [58, 78, 92] : r > 1.12 ? [152, 62, 44] : [206, 176, 122]; }, 88), 0.8],
};

/** Un tono claro y sin apenas color no es madera: es lacado. */
const HS = { h: 0, s: 0, l: 0 }, TC = new THREE.Color(), pale = (hex: number) => { TC.setHex(hex).getHSL(HS, THREE.SRGBColorSpace); return HS.l > 0.6 && HS.s < 0.2; };
export interface Spot { x: number; z: number; r: number; label: string; act: string }

export class Room {
  readonly group = new THREE.Group();
  readonly boxes: Box[] = [];
  readonly spots: Spot[] = [];
  readonly mats: Record<MatName, THREE.Material>;
  readonly rng: Rng;
  /** Grosor del revestimiento de cada pared lateral: lo que se cuelgue va por delante. */
  readonly pad = { izq: 0, der: 0 };
  /** Con etiquetas de precio en las baldas. */
  tags = false;
  private minor = new Set<THREE.Material>();
  private extra = new Map<string, THREE.Material>();
  private lists = new Map<THREE.Material, G[]>();
  private M = new THREE.Matrix4();

  constructor(readonly W: number, readonly D: number, readonly H: number, o: { wall: number; floor: Floor; bad?: boolean; seed?: number; tile?: number }) {
    this.rng = makeRng(o.seed ?? 3);
    const [ff, fm] = FLOORS[o.floor], w = cached('veta', () => wood(1024, 1, 1, [214, 200, 184], 0, 31, 140));
    this.mats = {
      pared: std(cached(o.bad ? 'yesoMalo' : 'yeso', () => plaster(!!o.bad)), o.bad ? 6.7 : 2.2, { color: o.wall }), suelo: std(cached('s-' + o.floor, ff), fm), madera: std(w, 0.9, { vertexColors: true }),
      pintura: std(null, 1, { vertexColors: true, roughness: 0.52 }), metal: std(null, 1, { vertexColors: true, roughness: 0.32, metalness: 0.9 }), tela: std(cached('tela', fabric), 0.16, { vertexColors: true }), piedra: std(cached('marmol', marble), 1.4, { vertexColors: true }),
      azulejo: std(cached('azulejo', () => tiles(512, 5, () => [236, 234, 228], 40)), 0.55, { color: o.tile ?? 0xffffff }), cristal: new THREE.MeshStandardMaterial({ color: 0xa8c4c4, transparent: true, opacity: 0.16, roughness: 0.04, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }),
      luz: new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.6, 3), toneMapped: false }), negro: std(null, 1, { color: 0x0a0b0c, roughness: 0.12, metalness: 0.2 }),
      envase: std(null, 1, { map: (packTex[+emPt()] ??= packs()), vertexColors: true, roughness: 0.42 }),
      vidrio: std(null, 1, { vertexColors: true, roughness: 0.06, metalness: 0.15, envMapIntensity: 1.8 }), fresco: std(null, 1, { vertexColors: true, roughness: 0.4 }), lomo: std(null, 1, { map: (spineTex ??= spines()), vertexColors: true, roughness: 0.6 }), precio: std(null, 1, { map: (priceTex ??= prices()), roughness: 0.45 }),
    };
  }
  /** Coloca lo que dibuje `f` girado y desplazado. Giros de 90 grados si lleva obstáculos. */
  at(x: number, z: number, ry: number, f: () => void, y = 0) { const old = this.M.clone(); this.M.multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); f(); this.M.copy(old); return this; }
  /** Material propio de esta sala, creado una sola vez. */
  own(k: string, f: () => THREE.Material) { let m = this.extra.get(k); if (!m) this.extra.set(k, (m = f())); return m; }
  /** Añade geometría. Sin `hex`, los colores por vértice que ya traiga se conservan. */
  geo(mat: MatName | THREE.Material, g: G, hex?: number) { if (mat === 'madera' && hex !== undefined && pale(hex)) mat = 'pintura'; const m = typeof mat === 'string' ? this.mats[mat] : mat; if ((m as THREE.MeshStandardMaterial).vertexColors) { if (hex !== undefined || !g.attributes.color) tint(g, hex ?? 0xffffff); } else g.deleteAttribute('color'); g.applyMatrix4(this.M); const l = this.lists.get(m); if (l) l.push(g); else this.lists.set(m, [g]); return this; }
  /** Caja biselada apoyada en `y`. */
  box(mat: MatName | THREE.Material, hex: number, w: number, h: number, d: number, x = 0, y = 0, z = 0, b = 0.008) { return this.geo(mat, bevelBox(w, h, d, b, x, y + h / 2, z), hex); }
  soft(mat: MatName, hex: number, w: number, h: number, d: number, x: number, y: number, z: number, r: number, seg = 4) { return this.geo(mat, new RoundedBoxGeometry(w, h, d, seg, r).translate(x, y + h / 2, z), hex); }
  cyl(mat: MatName, hex: number, r0: number, r1: number, h: number, x = 0, y = 0, z = 0, seg = 18) { return this.geo(mat, new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y + h / 2, z), hex); }
  /** Obstáculo (en coordenadas del grupo actual). */
  solid(x0: number, z0: number, x1: number, z1: number, h: number, y0 = 0) {
    const a = new THREE.Vector3(x0, 0, z0).applyMatrix4(this.M), b = new THREE.Vector3(x1, 0, z1).applyMatrix4(this.M);
    this.boxes.push({ x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z), y0, y1: y0 + h, kind: 'wall' }); return this;
  }
  spot(x: number, z: number, r: number, label: string, act: string) { const p = new THREE.Vector3(x, 0, z).applyMatrix4(this.M); this.spots.push({ x: p.x, z: p.z, r, label, act }); return this; }
  /** Funde un modelo con lo demás de su mismo material: sirve para repetirlo muchas veces sin coste de dibujo. `small`: género menudo, algo ladeado y sin sombra propia. */
  stamp(o: THREE.Object3D, x: number, y: number, z: number, ry = 0, s: number | [number, number, number] = 1, small = false) {
    const M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(small ? this.rng.range(-0.4, 0.4) : 0, ry, 0, 'YXZ')), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s)); o.updateMatrixWorld(true);
    o.traverse((q) => { const m = q as THREE.Mesh; if (!m.isMesh) return; const g = new THREE.BufferGeometry(), src = m.geometry; for (const k of ['position', 'normal', 'uv']) { const a = src.attributes[k], f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); } if (src.index) g.setIndex(src.index); if (small) this.minor.add(m.material as THREE.Material); this.geo(m.material as THREE.Material, g.applyMatrix4(m.matrixWorld).applyMatrix4(M)); });
    return this;
  }
  add(o: THREE.Object3D, x: number, y: number, z: number, ry = 0, s = 1) {
    const g = new THREE.Group(); g.add(o); g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(s); g.updateMatrix(); g.matrix.premultiply(this.M); g.matrix.decompose(g.position, g.quaternion, g.scale);
    g.traverse((q) => { const m = q as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; } }); this.group.add(g); return g;
  }
  light(hex: number, k: number, x: number, y: number, z: number, dist = 7) { const l = new THREE.PointLight(hex, k, dist, 1.7); l.position.set(x, y, z).applyMatrix4(this.M); this.group.add(l); return l; }
  /** Foco de techo con sombra. */
  lamp(hex: number, k: number, x: number, z: number, shadow = false, angle = 1.15) {
    const l = new THREE.SpotLight(hex, k, 9, angle, 0.7, 1.5); l.position.set(x, this.H - 0.25, z); l.target.position.set(x, 0, z + 0.01); l.castShadow = shadow; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.02; l.shadow.camera.near = 0.2; l.shadow.radius = 4; this.group.add(l, l.target); return l;
  }

  /** Suelo, techo, paredes, zócalo y la fachada con puerta y ventanas. La calle queda en z < 0. */
  shell(doorX: number, windows: [number, number][], o: { ceiling?: number; skirt?: number; frame?: number; sill?: number; rough?: boolean } = {}) {
    const { W, D, H } = this, x = W / 2, plane = (mat: MatName, w: number, h: number, m: THREE.Matrix4) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h); this.geo(mat, g.applyMatrix4(m)); };
    const rot = (a: number, b: number, X: number, Y: number, Z: number) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a, b, 0, 'YXZ')).setPosition(X, Y, Z);
    plane('suelo', W, D, rot(-Math.PI / 2, 0, 0, 0, D / 2));
    const ceil = std(null, 1, { color: o.ceiling ?? 0xe9e6df, roughness: 0.95 }); this.geo(ceil, new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2).translate(0, H, D / 2));
    plane('pared', W, H, rot(0, Math.PI, 0, H / 2, D)); plane('pared', D, H, rot(0, Math.PI / 2, -x, H / 2, D / 2)); plane('pared', D, H, rot(0, -Math.PI / 2, x, H / 2, D / 2));
    // fachada: paños entre huecos
    const DW = 1.02, DH = 2.2, sill = o.sill ?? 0.55, top = 2.5, fr = o.frame ?? 0x2b2622, holes = [...windows.map(([c, w]) => ({ a: c - w / 2, b: c + w / 2, y0: sill, y1: top })), { a: doorX - DW / 2, b: doorX + DW / 2, y0: 0, y1: DH }].sort((p, q) => p.a - q.a);
    const wall = (a: number, b: number, y0: number, y1: number) => { if (b - a > 0.01 && y1 - y0 > 0.01) { plane('pared', b - a, y1 - y0, rot(0, 0, (a + b) / 2, (y0 + y1) / 2, 0)); } };
    let c = -x; for (const h of holes) { wall(c, h.a, 0, H); wall(h.a, h.b, 0, h.y0); wall(h.a, h.b, h.y1, H); c = h.b; } wall(c, x, 0, H);
    for (const h of holes) { const w = h.b - h.a, m = (h.a + h.b) / 2, d = h.y0 === 0;
      for (const e of [h.a, h.b]) this.box('madera', fr, 0.07, h.y1 - h.y0 + 0.07, 0.24, e, h.y0, -0.06); this.box('madera', fr, w + 0.14, 0.07, 0.24, m, h.y1, -0.06);
      if (!d) { this.box('madera', fr, w + 0.2, 0.05, 0.34, m, h.y0 - 0.05, 0.0); const n = Math.max(1, Math.round(w / 1.1)); for (let i = 1; i < n; i++) this.box('madera', fr, 0.05, h.y1 - h.y0, 0.06, h.a + (w * i) / n, h.y0, -0.08); this.geo('cristal', new THREE.PlaneGeometry(w, h.y1 - h.y0).translate(m, (h.y0 + h.y1) / 2, -0.08)); }
      else { this.box('madera', fr, 0.12, DH, 0.05, h.a + 0.1, 0, -0.09); this.box('madera', fr, 0.12, DH, 0.05, h.b - 0.1, 0, -0.09); this.box('madera', fr, w, 0.42, 0.05, m, 0, -0.09); this.box('madera', fr, w, 0.14, 0.05, m, DH - 0.14, -0.09); this.geo('cristal', new THREE.PlaneGeometry(w, DH).translate(m, DH / 2, -0.09)); this.cyl('metal', 0xc9a45c, 0.013, 0.013, 0.34, h.a + 0.12, 0.95, 0.0, 8); this.box('metal', 0xc9a45c, 0.03, 0.03, 0.09, h.a + 0.12, 0.97, -0.04); }
    }
    // zócalo
    const sk = o.skirt ?? 0xf0ede6; this.box('pintura', sk, W, 0.1, 0.018, 0, 0, D - 0.009, 0.004); for (const s of [-1, 1]) this.box('pintura', sk, 0.018, 0.1, D, s * (x - 0.009), 0, D / 2, 0.004);
    // límites y techo para la cámara
    this.solid(-x - 0.7, -0.7, x + 0.7, 0, H); this.solid(-x - 0.7, D, x + 0.7, D + 0.7, H); this.solid(-x - 0.7, 0, -x, D, H); this.solid(x, 0, x + 0.7, D, H); this.solid(-x, 0, x, D, 0.5, H);
    this.spot(doorX, 0.6, 0.95, 'para salir', 'salir');
    return this;
  }

  // ---------------------------------------------------------------- muebles sencillos
  /** Estantería contra la pared (frente a +Z) con lo que ponga `fill` en cada balda. */
  shelves(w: number, h: number, d: number, n: number, hex: number, mat: MatName, fill: (y: number, w: number, d: number) => void, y0 = 0.12) {
    for (const s of [-1, 1]) this.box(mat, hex, 0.03, h, d, s * (w / 2 - 0.015), 0, 0); this.box(mat, hex, w, h, 0.015, 0, 0, -d / 2 + 0.008); this.box(mat, hex, w, 0.03, d, 0, h - 0.03, 0);
    for (let i = 0; i < n; i++) { const y = y0 + ((h - y0 - 0.1) * i) / n; this.box(mat, hex, w - 0.06, 0.025, d - 0.02, 0, y, 0.005); if (this.tags) { const g = new THREE.PlaneGeometry(w - 0.07, 0.036), uv = g.attributes.uv as THREE.BufferAttribute, o = this.rng.range(0, 1); for (let v = 0; v < 4; v++) uv.setX(v, uv.getX(v) * (w - 0.07) + o); this.geo('precio', g.translate(0, y + 0.01, d / 2 + 0.002)); } fill(y + 0.025, w - 0.1, d - 0.06); }
    return this.solid(-w / 2, -d / 2, w / 2, d / 2, h);
  }
  /** Hilera de productos: cajas neutras que se tiñen, de farmacia, de comida (con botes entre medias) o libros. */
  row(y: number, w: number, d: number, o: { w: [number, number]; h: [number, number]; gap?: number; cols: number[]; deep?: number; kind?: 'caja' | 'med' | 'comida' | 'libro' }) {
    const r = this.rng, K = o.kind ?? 'caja', book = K === 'libro', from = K === 'med' ? 0 : K === 'comida' ? 10 : 22, to = K === 'med' ? 9 : K === 'comida' ? 21 : 31, lum = () => new THREE.Color().setScalar(r.range(0.82, 1)).getHex();
    for (let x = -w / 2; x < w / 2 - o.w[1];) {
      const q = r.range(...o.w), h = r.range(...o.h), c = K === 'caja' ? r.pick(o.cols) : lum(), n = book ? 1 : r.int(2, 4), cell = book ? r.int(0, 31) : r.int(from, to), can = !book && K !== 'caja' && r.chance(0.3), u0 = book ? cell / 32 : (cell % 8) / 8, us = book ? 1 / 32 : 1 / 8, v0 = book ? 0 : 1 - (Math.floor(cell / 8) + 1) / 4, vs = book ? 1 : 1 / 4;
      for (let i = 0; i < n && x < w / 2 - q; i++) {
        const deep = o.deep ?? Math.min(d, q * 1.4), z = r.range(-0.012, 0.012) + (book ? 0 : (d - deep) * 0.3);
        if (can) { const g = new THREE.CylinderGeometry(q / 2, q / 2, h, 16, 1), uv = g.attributes.uv as THREE.BufferAttribute; for (let v = 0; v < uv.count; v++) { const side = v < 34; uv.setXY(v, u0 + us * (side ? Math.abs(((uv.getX(v) * 2 + 0.5) % 2) - 1) * 0.86 + 0.07 : 0.5), v0 + vs * (side ? uv.getY(v) : 0.98)); } this.geo('envase', g.rotateY(r.range(-0.5, 0.5)).translate(x + q / 2, y + h / 2, z), c); this.geo(K === 'med' ? 'pintura' : 'metal', new THREE.CylinderGeometry(q * 0.46, q * 0.47, 0.018, 16).translate(x + q / 2, y + h + 0.008, z), K === 'med' ? 0xf2f2ee : 0xc9a84a); }
        else {
          const g = new THREE.BoxGeometry(q, h, deep), uv = g.attributes.uv as THREE.BufferAttribute; for (let v = 0; v < uv.count; v++) { const f = v >= 16 && v < 20, top = book && v >= 8 && v < 12; uv.setXY(v, u0 + us * (f ? uv.getX(v) : 0.1), top ? 0.004 : v0 + vs * (f ? (book ? 0.02 + uv.getY(v) * 0.98 : uv.getY(v)) : book ? 0.05 : 0.96)); }
          const lean = book && r.chance(0.05) ? r.range(0.08, 0.2) : 0; if (lean) g.translate(-q / 2, h / 2, 0).rotateZ(lean).translate(q / 2, -h / 2, 0); else if (!book) g.rotateY(r.range(-0.05, 0.05));
          this.geo(book ? 'lomo' : 'envase', g.translate(x + q / 2 + lean * h, y + h / 2, z), c); x += lean * h;
        }
        x += q + (o.gap ?? 0.006);
      }
      if (r.chance(book ? 0.012 : 0.06)) x += q;
    }
  }
  /** Botellas de vidrio con etiqueta. */
  bottles(y: number, w: number, z = 0) {
    const r = this.rng; for (let x = -w / 2 + 0.05; x < w / 2 - 0.05; x += r.range(0.082, 0.105)) {
      const h = r.range(0.25, 0.33), c = r.pick([0x16281a, 0x2a1408, 0x6d3c12, 0xaebbb6, 0x0e1a14, 0x9a5c14, 0x1f0d0a, 0x3a5a48]), R = r.range(0.033, 0.04), tall = r.chance(0.5), sh = tall ? 0.66 : 0.54, zz = z + r.range(-0.015, 0.015), dn = r.range(-0.7, 0.7);
      this.geo('vidrio', new THREE.LatheGeometry([[0, 0], [R * 0.94, 0], [R, 0.008], [R, h * sh], [R * 0.86, h * (sh + 0.06)], [R * 0.4, h * (sh + 0.15)], [R * 0.36, h * 0.93], [R * 0.42, h * 0.935], [R * 0.42, h * 0.95]].map(([a, b]) => new THREE.Vector2(a, b)), 14).translate(x, y, zz), c);
      this.cyl('pintura', r.pick([0x1b1b1b, 0x7a1616, 0xb8923a, 0xd9d6cc]), R * 0.44, R * 0.42, h * 0.1, x, y + h * 0.92, zz, 12);
      const cell = r.int(22, 31), g = new THREE.CylinderGeometry(R * 1.015, R * 1.015, h * 0.27, 14, 1, true, dn - 1.1, 2.2), uv = g.attributes.uv as THREE.BufferAttribute; for (let v = 0; v < uv.count; v++) uv.setXY(v, ((cell % 8) + 0.06 + uv.getX(v) * 0.88) / 8, 1 - (Math.floor(cell / 8) + 0.05 + (1 - uv.getY(v)) * 0.6) / 4); this.geo('envase', g.translate(x, y + h * 0.34, zz), r.pick([0xf0e4c4, 0xe2cf98, 0xd8e0d8, 0xc8503a, 0xf6f3ea]));
    }
  }
  /** Fruta u hogaza: esfera deformada con color irregular. */
  lump(hex: number, r0: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, crust = 0) {
    const r = this.rng, g = new THREE.SphereGeometry(r0, 13, 9), p = g.attributes.position as THREE.BufferAttribute, col = new Float32Array(p.count * 3), a = new THREE.Color(hex).multiplyScalar(r.range(0.86, 1.08)), b = new THREE.Color(crust || hex).multiplyScalar(crust ? 1 : 0.62), c = new THREE.Color(), s = r.range(0, 9);
    for (let i = 0; i < p.count; i++) { const X = p.getX(i) / r0, Y = p.getY(i) / r0, Z = p.getZ(i) / r0, n = Math.sin(X * 5 + s) * Math.sin(Z * 6 + s * 2) * Math.sin(Y * 4 + s); const k = crust ? clamp(Math.sin((X + Y * 0.3) * 11 + s) * 2 - 0.9, 0, 1) * clamp(Y * 2, 0, 1) : clamp(Math.abs(Y) ** 6 + n * 0.35, 0, 1), d = crust ? 1 + k * 0.05 + n * 0.05 : 1 - (Y > 0.94 ? 0.12 : 0); p.setXYZ(i, X * r0 * d * sx, Y * r0 * d * sy, Z * r0 * d * sz); c.lerpColors(a, b, k); if (Y < -0.3) c.multiplyScalar(1 + (Y + 0.3) * 0.5); col.set([c.r, c.g, c.b], i * 3); }
    g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return this.geo('fresco', g.rotateY(crust ? r.range(-0.2, 0.2) : r.range(0, 6)).rotateX(crust ? 0 : r.range(-0.5, 0.5)).translate(x, y, z));
  }
  /** Mostrador con encimera; el cliente se queda en +Z. */
  counter(w: number, d: number, h: number, hex: number, top: MatName, topHex: number, act: string | null) {
    this.box('negro', 0, w - 0.06, 0.09, d - 0.1); this.box('madera', hex, w, h - 0.13, d, 0, 0.09, 0, 0.012); for (let i = 0; i < Math.round(w / 0.6); i++) this.box('madera', hex, w / Math.round(w / 0.6) - 0.08, h - 0.28, 0.02, -w / 2 + (w / Math.round(w / 0.6)) * (i + 0.5), 0.14, d / 2 + 0.008, 0.006); this.box(top, topHex, w + 0.08, 0.045, d + 0.1, 0, h - 0.045, 0.01, 0.012);
    this.solid(-w / 2, -d / 2, w / 2, d / 2, h); if (act) this.spot(0, d / 2 + 0.75, 1.15, act, 'comprar'); return this;
  }
  till(x: number, y: number) { this.box('pintura', 0x26282b, 0.3, 0.09, 0.3, x, y, 0); this.at(x, -0.02, 0, () => { this.geo('pintura', bevelBox(0.32, 0.22, 0.025, 0.006).rotateX(0.25).translate(0, y + 0.24, 0), 0x17191b); }); return this; }
  stool(hex: number) { this.cyl('metal', 0x9da2a5, 0.21, 0.22, 0.02); this.cyl('metal', 0x9da2a5, 0.026, 0.026, 0.7); this.soft('tela', hex, 0.36, 0.08, 0.36, 0, 0.7, 0, 0.038); this.geo('metal', new THREE.TorusGeometry(0.15, 0.01, 6, 20).rotateX(Math.PI / 2).translate(0, 0.28, 0), 0x9da2a5); return this.solid(-0.15, -0.15, 0.15, 0.15, 0.78); }
  /** Silla de madera. Mira a +Z. */
  chair(hex: number) { for (const [x, z] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) this.box('madera', hex, 0.035, z < 0 ? 0.86 : 0.45, 0.035, x, 0, z); this.box('madera', hex, 0.42, 0.03, 0.42, 0, 0.44, 0, 0.01); for (const y of [0.58, 0.7, 0.82]) this.box('madera', hex, 0.36, 0.05, 0.018, 0, y, -0.19); return this.solid(-0.2, -0.2, 0.2, 0.2, 0.8); }
  table(w: number, d: number, h: number, hex: number, round = false) { if (round) { this.cyl('madera', hex, w / 2, w / 2, 0.03, 0, h - 0.03, 0, 28); this.cyl('metal', 0x2a2c2e, 0.03, 0.03, h - 0.03); this.cyl('metal', 0x2a2c2e, 0.2, 0.22, 0.02); } else { this.box('madera', hex, w, 0.035, d, 0, h - 0.035, 0, 0.01); for (const s of [-1, 1]) for (const t of [-1, 1]) this.box('madera', hex, 0.05, h - 0.035, 0.05, s * (w / 2 - 0.05), 0, t * (d / 2 - 0.05)); } return this.solid(-w / 2, -d / 2, w / 2, d / 2, h); }
  /** Lámpara colgante con luz. */
  pendant(x: number, z: number, drop: number, hex: number, k = 0) { const y = this.H - drop; this.cyl('pintura', 0x111111, 0.004, 0.004, drop, x, y, z, 5); this.geo('metal', new THREE.LatheGeometry([[0.025, 0.2], [0.04, 0.16], [0.13, 0.06], [0.17, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 22).translate(x, y, z), hex); this.geo('luz', new THREE.SphereGeometry(0.05, 12, 8).translate(x, y + 0.05, z)); (this.mats.metal as THREE.MeshStandardMaterial).side = THREE.DoubleSide; if (k) this.light(0xffc890, k, x, y - 0.1, z, 6); return this; }
  frame(w: number, h: number, x: number, y: number, z: number, ry: number, tex: THREE.Texture, hex = 0x2a1d14) { this.at(x, z, ry, () => { this.box('madera', hex, w + 0.06, h + 0.06, 0.03, 0, y - 0.03, 0); this.geo(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), new THREE.PlaneGeometry(w, h).translate(0, y + h / 2, 0.018)); }); return this; }

  /** Oscurecimiento suave del suelo alrededor de lo que se apoya en él y al pie de las paredes. */
  private contact() {
    const pos: number[] = [], rect: number[] = [], m = 0.55;
    for (const b of this.boxes) {
      if (b.y0 > 0 || b.z0 < -0.1) continue; const x = this.W / 2, x0 = Math.max(-x, b.x0 - m), x1 = Math.min(x, b.x1 + m), z0 = Math.max(0, b.z0 - m), z1 = Math.min(this.D, b.z1 + m);
      for (const [a, c] of [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]]) { pos.push(a, 0.018, c); rect.push(b.x0, b.z0, b.x1, b.z1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('rect', new THREE.Float32BufferAttribute(rect, 4));
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      vertexShader: 'attribute vec4 rect; varying vec4 r; varying vec2 p; void main(){ r = rect; p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec4 r; varying vec2 p; void main(){ vec2 d = max(max(r.xy - p, p - r.zw), 0.); float l = length(d); gl_FragColor = vec4(0., 0., 0., .62 * exp(-l * 7.5) * (1.0 - smoothstep(.3, .55, l))); }' }));
    mesh.renderOrder = 1; this.group.add(mesh);
  }

  /** Lo que no necesita proyectar sombra: suelo, luces y género menudo, que ya oscurece la oclusión. */
  private get flat(): THREE.Material[] { const m = this.mats; return [m.luz, m.suelo, m.fresco, m.lomo, m.precio, m.envase]; }
  finish(): this {
    this.contact();
    for (const [mat, l] of this.lists) { const m = new THREE.Mesh(merged(l), mat), see = (mat as THREE.Material).transparent; m.castShadow = !see && !this.flat.includes(mat) && !this.minor.has(mat); m.receiveShadow = !see; this.group.add(m); }
    this.lists.clear(); return this;
  }
}
export const roomEnv = (r: THREE.WebGLRenderer) => { const p = new THREE.PMREMGenerator(r), t = p.fromScene(new RoomEnvironment(), 0.04).texture; p.dispose(); return t; };
