/** Lo que convierte una caja con muebles en un local: techos, revestimientos, rótulo, instalaciones, carteles y trastos de mostrador. */
import * as THREE from 'three';
import type { Layout } from '../gameplay/shops';
import { clamp, makeRng } from '../core/util';
import type { Furniture } from './furniture';
import { bevelBox } from './kit';
import { cached, pixels, std, type Room } from './room';
import { t as pt } from './rio/idioma';
import { shopInfo } from './shopfronts';
import * as Tex from './textures';

const B = Math.PI, L = Math.PI / 2;
export type Finish = 'ladrillo' | 'lamas' | 'panel' | 'azulejo';
export type Ceiling = 'placas' | 'vigas' | 'visto' | 'liso';

/** Ladrillo visto a soga, 1 m de lado. */
function brick(painted: boolean): Tex.Pbr {
  const N = 1024, rows = 14, cols = 4, a = Tex.tileNoise(N, 6, 5, 131), b = Tex.tileNoise(N, 80, 2, 132), rng = makeRng(19), tone = [...Array(rows * cols)].map(() => rng.range(-1, 1)), H = N / rows, W = N / cols;
  return pixels(N, 2.6, (x, y) => {
    const r = Math.min(rows - 1, Math.floor(y / H)), q = (x + (r % 2) * W * 0.5) % N, c = Math.floor(q / W), k = y * N + x, t = tone[r * cols + c], w = (a[k] - 0.5) * 7, e = Math.min(q % W, W - (q % W), y % H, H - (y % H)) + w, m = clamp((e - 4) / 4, 0, 1), s = 1 + t * 0.16 + (a[k] - 0.5) * 0.5 + (b[k] - 0.5) * 0.35;
    if (painted) { const p = 0.97 + (a[k] - 0.5) * 0.1 - (1 - m) * 0.09; return [235 * p, 232 * p, 225 * p, m * 0.8 + b[k] * 0.2, 170]; }
    const R = 148 + t * 14, G = 82 + t * 6, U = 62; return [(R * m + 172 * (1 - m)) * s, (G * m + 162 * (1 - m)) * s, (U * m + 148 * (1 - m)) * s, m * 0.75 + b[k] * 0.25, 215 + (1 - m) * 25];
  });
}
/** Placa de fibra mineral de 60 × 60 con su perfil. */
function tileCeiling(): Tex.Pbr {
  const N = 512, a = Tex.tileNoise(N, 60, 2, 141), b = Tex.tileNoise(N, 4, 3, 142);
  return pixels(N, 1.8, (x, y) => { const k = y * N + x, e = Math.min(x, N - x, y, N - y), bar = e < 11, lip = e < 18 && !bar, hole = a[k] > 0.7 ? clamp((a[k] - 0.7) * 9, 0, 1) : 0, q = (bar ? 0.97 : lip ? 0.7 : 0.9 - hole * 0.22) + (b[k] - 0.5) * 0.05; return [240 * q, 238 * q, 232 * q, bar ? 1 : lip ? 0.35 : 0.55 - hole * 0.3, bar ? 110 : 235]; });
}
const sheet = (w: number, h: number) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h); return g; };
/** Material con la imagen que pinte `f`. `glow` la hace luminosa. */
export function print(w: number, h: number, f: (x: CanvasRenderingContext2D, w: number, h: number) => void, glow = 0): THREE.Material {
  const [c, x] = Tex.canvas(w, h); f(x, w, h); const t = Tex.toTexture(c, true, false);
  return glow ? new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(glow, glow, glow) }) : new THREE.MeshStandardMaterial({ map: t, roughness: 0.62 });
}

/** Revestimiento de una pared entera o de un tramo. `side`: fondo, izquierda o derecha. */
export function clad(R: Room, side: 'fondo' | 'izq' | 'der', kind: Finish, hex: number, h = R.H, y = 0, a = 0, len = side === 'fondo' ? R.W : R.D) {
  const [x, z, q] = side === 'fondo' ? [a, R.D - 0.006, B] : side === 'izq' ? [-R.W / 2 + 0.006, a || R.D / 2, L] : [R.W / 2 - 0.006, a || R.D / 2, -L];
  if (side !== 'fondo') R.pad[side] = kind === 'lamas' ? 0.034 : kind === 'panel' ? 0.026 : 0.007;
  R.at(x, z, q, () => {
    if (kind === 'ladrillo') { const p = hex === 0xffffff; R.geo(R.own('ladrillo' + p, () => std(cached('ladrillo' + p, () => brick(p)), 1.05)), sheet(len, h).translate(0, y + h / 2, 0)); }
    else if (kind === 'azulejo') R.geo('azulejo', sheet(len, h).translate(0, y + h / 2, 0));
    else if (kind === 'lamas') { R.geo('pintura', sheet(len, h).translate(0, y + h / 2, 0), 0x120f0d); const n = Math.floor(len / 0.1); for (let i = 0; i < n; i++) R.geo('madera', new THREE.BoxGeometry(0.066, h, 0.026).translate(-len / 2 + (i + 0.5) * (len / n), y + h / 2, 0.014), new THREE.Color(hex).multiplyScalar(R.rng.range(0.86, 1.1)).getHex()); }
    else { const n = Math.max(1, Math.round(len / 0.62)), w = len / n; R.box('pintura', hex, len, h, 0.014, 0, y, 0.004, 0.002); for (let i = 0; i < n; i++) { const m = -len / 2 + (i + 0.5) * w, hh = h - 0.22, ww = w - 0.16; for (const s of [-1, 1]) { R.box('pintura', hex, 0.022, hh, 0.014, m + (s * ww) / 2, y + 0.11, 0.016, 0.005); R.box('pintura', hex, ww, 0.022, 0.014, m, y + (s < 0 ? 0.11 : h - 0.13), 0.016, 0.005); } } R.box('pintura', hex, len, 0.04, 0.034, 0, y + h, 0.014, 0.008); }
  });
}

/** Techo con sus luminarias. */
export function ceiling(R: Room, kind: Ceiling, hex = 0x6b452a) {
  const { W, D, H } = R, r = R.rng;
  if (kind === 'placas') {
    const nx = Math.round(W / 0.6), nz = Math.round(D / 0.6), g = new THREE.PlaneGeometry(W, D), uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * nx, uv.getY(i) * nz);
    R.geo(R.own('placas', () => std(cached('placas', tileCeiling), 1)), g.rotateX(L).translate(0, H - 0.004, D / 2)); const c = (i: number, j: number) => [-W / 2 + ((i + 0.5) * W) / nx, ((j + 0.5) * D) / nz];
    const lit = R.own('panel', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.6, 2.5), toneMapped: false }));
    for (const i of [2, Math.floor(nx / 2), nx - 3]) for (let j = 1; j < nz; j += 3) { const [x, z] = c(i, j); R.geo(lit, new THREE.PlaneGeometry(0.55, 0.55).rotateX(L).translate(x, H - 0.008, z)); for (const s of [-1, 1]) { R.box('pintura', 0xf2f1ee, 0.58, 0.012, 0.018, x, H - 0.012, z + s * 0.28, 0.002); R.box('pintura', 0xf2f1ee, 0.018, 0.012, 0.58, x + s * 0.28, H - 0.012, z, 0.002); } }
    for (const [i, j] of [[4, 3], [nx - 5, 6]]) { const [x, z] = c(i, j); R.geo('pintura', new THREE.PlaneGeometry(0.54, 0.54).rotateX(L).translate(x, H - 0.006, z), 0x2a2b2c); for (let q = 0; q < 4; q++) { const e = 0.52 - q * 0.13; for (const s of [-1, 1]) { R.box('pintura', 0xe9e8e4, e, 0.016, 0.03, x, H - 0.022, z + (s * e) / 2, 0.003); R.box('pintura', 0xe9e8e4, 0.03, 0.016, e, x + (s * e) / 2, H - 0.022, z, 0.003); } } }
  } else if (kind === 'vigas') {
    const n = Math.round(D / 0.95); for (let i = 0; i < n; i++) R.box('madera', new THREE.Color(hex).multiplyScalar(r.range(0.85, 1.1)).getHex(), W, 0.17, 0.13, 0, H - 0.17, ((i + 0.5) * D) / n, 0.012);
    for (const s of [-1, 1]) R.box('madera', hex, 0.1, 0.12, D, s * (W / 2 - 0.05), H - 0.29, D / 2, 0.01);
  } else if (kind === 'visto') {
    // conducto de ventilación con sus bocas, bandeja de cables y carril de focos
    const x = -W / 2 + 1.15, y = H - 0.36; R.geo('metal', new THREE.CylinderGeometry(0.19, 0.19, D, 28).rotateX(L).translate(x, y, D / 2), 0xa9aeb0);
    for (let z = 0.6; z < D; z += 1.15) { R.geo('metal', new THREE.CylinderGeometry(0.203, 0.203, 0.035, 28).rotateX(L).translate(x, y, z), 0x8d9294); R.box('metal', 0x5c6062, 0.012, 0.18, 0.012, x, H - 0.18, z); }
    for (const z of [1.7, 3.9, 6]) { if (z < D) { R.geo('metal', bevelBox(0.05, 0.13, 0.36, 0.008).translate(x + 0.2, y - 0.02, z), 0x7d8284); for (let i = 0; i < 4; i++) R.geo('negro', new THREE.BoxGeometry(0.004, 0.014, 0.32).translate(x + 0.227, y - 0.065 + i * 0.03, z)); } }
    for (const s of [-1, 1]) R.box('metal', 0x6d7173, 0.012, 0.05, D, W / 2 - 0.55 + s * 0.09, H - 0.24, D / 2, 0.002); for (let z = 0.2; z < D; z += 0.3) R.box('metal', 0x6d7173, 0.18, 0.008, 0.02, W / 2 - 0.55, H - 0.235, z, 0.002); for (const [q, c] of [[-0.05, 0x161718], [0, 0x2a2b2c], [0.05, 0x8a2f24]]) R.geo('pintura', new THREE.CylinderGeometry(0.014, 0.014, D, 6).rotateX(L).translate(W / 2 - 0.55 + q, H - 0.215, D / 2), c);
    track(R, 0.35, 0.6, D - 1.2);
  } else {
    const m = 0.09; for (const [w, d, x, z] of [[W, m, 0, D - m / 2], [W, m, 0, m / 2], [m, D, -W / 2 + m / 2, D / 2], [m, D, W / 2 - m / 2, D / 2]]) R.box('pintura', 0xf4f1ea, w, m, d, x, H - m, z, 0.03);
    for (const x of [-2.4, 0, 2.4]) for (let z = 1.1; z < D; z += 1.55) { R.geo('pintura', new THREE.RingGeometry(0.055, 0.075, 24).rotateX(L).translate(x, H - 0.004, z), 0xffffff); R.geo('luz', new THREE.CircleGeometry(0.055, 20).rotateX(L).translate(x, H - 0.003, z)); }
  }
  // detector de humo y cámara de seguridad
  R.cyl('pintura', 0xf3f2ee, 0.055, 0.045, 0.035, 0.9, H - 0.039, 2.3, 20); if (kind !== 'vigas') { R.cyl('pintura', 0xe9e9e6, 0.075, 0.075, 0.03, W / 2 - 0.5, H - 0.034, 0.5, 20); R.geo('negro', new THREE.SphereGeometry(0.058, 18, 10, 0, 7, L, L).translate(W / 2 - 0.5, H - 0.032, 0.5)); }
}
/** Carril con focos orientados a la pared de género. */
export function track(R: Room, x: number, z0: number, z1: number, hex = 0x17181a) {
  const y = R.H - 0.3; R.box('pintura', hex, 0.035, 0.03, z1 - z0, x, y, (z0 + z1) / 2, 0.004); for (const z of [z0 + 0.3, z1 - 0.3]) R.box('pintura', hex, 0.008, 0.28, 0.008, x, y + 0.02, z, 0.001);
  let k = 0; for (let z = z0 + 0.35; z < z1; z += 0.75, k++) { const s = k % 2 ? 1 : -1; R.at(x, z, 0, () => { R.box('pintura', hex, 0.03, 0.06, 0.03, 0, y - 0.06, 0, 0.004); const t = (g: THREE.BufferGeometry) => g.rotateZ(s * 0.7).translate(s * 0.03, y - 0.12, 0); R.geo('pintura', t(new THREE.CylinderGeometry(0.036, 0.042, 0.15, 18, 1, true)), hex); R.geo('pintura', t(new THREE.CircleGeometry(0.036, 18).rotateX(-L).translate(0, 0.075, 0)), hex); R.geo('luz', t(new THREE.CircleGeometry(0.037, 18).rotateX(L).translate(0, -0.06, 0))); }); }
}
/** Rótulo interior, con las mismas letras que la fachada. */
export function sign(R: Room, k: number, x: number, y: number, z: number, ry: number, w: number, bare = false) {
  const s = shopInfo(k), h = w * 0.17; R.at(x, z, ry, () => {
    const mat = print(1024, 174, (c, W, H) => { c.fillStyle = s.bg; c.fillRect(0, 0, W, H); c.fillStyle = s.ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = s.font.replace('{}', '92'); c.fillText(s.name, W / 2, H * (s.sub ? 0.42 : 0.53), W * 0.9); if (s.sub) { c.font = '400 30px Overpass'; c.globalAlpha = 0.85; c.fillText(s.sub, W / 2, H * 0.83, W * 0.8); } }, s.sign === 'pintado' ? 0 : 1.15);
    if (!bare) R.box('pintura', new THREE.Color(s.frame).getHex(), w + 0.05, h + 0.05, 0.05, 0, y - 0.025, 0, 0.008); R.geo(mat, new THREE.PlaneGeometry(w, h).translate(0, y + h / 2, 0.027));
  });
}

const POSTERS: Record<Layout, [string, string, string][]> = {
  bar: [['VERMUT', 'de grifo, con aceituna', '#b5321f'], ['Jueves', 'arroz al horno', '#1f4a5a'], ['Noche de jazz', 'viernes, 22 h', '#2a1c3c']],
  farmacia: [['Protege tu piel', 'pregunta por tu fototipo', '#e8a24a'], ['Tensión arterial', 'mídela aquí', '#2f7f95'], ['Vacuna de la gripe', 'desde octubre', '#3f8a5c']],
  comida: [['De la huerta', 'recogido esta mañana', '#4c7a34'], ['Pan de masa madre', 'cada dos horas', '#8a5426'], ['Temporada', 'higos · uva · granada', '#6a2a4a']],
  libros: [['Club de lectura', 'martes, 19 h', '#23405a'], ['Feria del libro', 'del 3 al 12', '#9a4a24'], ['Cuentacuentos', 'sábados por la mañana', '#2f5a44']],
  ropa: [['Nueva temporada', 'lino y algodón', '#b7a58a'], ['Rebajas', 'hasta el 50 %', '#a3202a'], ['Arreglos', 'en 48 horas', '#33414f']],
  zapatos: [['Hechos a mano', 'en Elche', '#5b3a24'], ['Segundo par', 'a mitad de precio', '#a3202a'], ['Tu talla', 'del 35 al 47', '#2d3a4a']],
  aparatos: [['Clase A', 'gasta menos', '#1d7a45'], ['Instalación', 'incluida', '#14233f'], ['Plan renove', 'te recogemos el viejo', '#b5641f']],
  flores: [['Ramos', 'por encargo', '#7a3458'], ['Riego', 'una vez por semana', '#3e6a48'], ['Bodas', 'pide presupuesto', '#b08a5a']],
};
/** Cartel de papel: composición sencilla de color, forma y letra. */
function poster(R: Room, i: number, [t, sub, col]: [string, string, string], w: number, x: number, y: number, z: number, ry: number, framed: boolean) {
  const h = w * 1.4, m = print(512, 716, (c, W, H) => {
    const g = c.createLinearGradient(0, 0, W * 0.3, H); g.addColorStop(0, col); g.addColorStop(1, `#${new THREE.Color(col).multiplyScalar(0.55).getHexString()}`); c.fillStyle = g; c.fillRect(0, 0, W, H); const r = makeRng(i * 31 + 7); c.save(); c.globalAlpha = 0.9;
    if (i % 3 === 0) { c.fillStyle = 'rgba(255,240,214,.92)'; c.beginPath(); c.arc(W * 0.5, H * 0.4, 150, 0, 7); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(W * 0.6, H * 0.44, 120, 0, 7); c.fill(); } else if (i % 3 === 1) for (let k = 0; k < 9; k++) { c.fillStyle = `hsla(${r.range(20, 60)},70%,${r.range(60, 86)}%,.8)`; c.beginPath(); c.ellipse(W / 2 + Math.cos(k * 0.7) * 96, H * 0.4 + Math.sin(k * 0.7) * 96, 74, 26, k * 0.7, 0, 7); c.fill(); } else for (let k = 0; k < 7; k++) { c.fillStyle = `rgba(255,${200 + k * 7},${150 + k * 12},${0.2 + k * 0.09})`; c.fillRect(56 + k * 58, H * 0.6 - r.range(80, 300), 44, 340); }
    c.restore(); c.fillStyle = '#fbf4e4'; c.textAlign = 'left'; c.font = '400 84px "Abril Fatface"'; c.fillText(pt(t), 40, H - 118, W - 80); c.font = '400 34px Overpass'; c.fillText(pt(sub), 42, H - 60, W - 84); c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(0, H * 0.33, W, 2); c.fillRect(0, H * 0.66, W, 2);
  });
  R.at(x, z, ry, () => { if (framed) R.box('madera', 0x2a1f18, w + 0.05, h + 0.05, 0.025, 0, y - 0.025, 0, 0.005); R.geo(m, new THREE.PlaneGeometry(w, h).translate(0, y + h / 2, framed ? 0.015 : 0.004)); if (!framed) for (const s of [-1, 1]) R.box('pintura', 0xe8dfb8, 0.05, 0.02, 0.001, s * (w / 2 - 0.03), y + h - 0.012, 0.0055, 0.0002); });
}

/** Instalaciones, carteles y trastos: busca los huecos libres de las paredes y los llena. */
export function outfit(R: Room, layout: Layout, k: number, doorX: number, f: Furniture) {
  const { W, D } = R, x = W / 2, r = makeRng(k * 17 + 5), boxes = R.boxes.slice(), hit = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) => boxes.some((b) => b.y0 < y1 && b.y1 > y0 && b.x0 < x1 && b.x1 > x0 && b.z0 < z1 && b.z1 > z0);
  // tramos de pared lateral sin muebles entre las alturas dadas
  const gap = (w: number, y0: number, y1: number, z0 = 0.7, z1 = D - 0.4) => { for (const s of doorX > 0 ? [-1, 1] : [1, -1]) for (let z = z0 + w / 2; z < z1 - w / 2; z += 0.1) { const a = s * x, b = s * (x - 0.3); if (!hit(Math.min(a, b) + 0.01, z - w / 2, Math.max(a, b) - 0.01, z + w / 2, y0, y1)) { boxes.push({ x0: Math.min(a, b), x1: Math.max(a, b), z0: z - w / 2 - 0.12, z1: z + w / 2 + 0.12, y0, y1, kind: 'wall' }); return { x: s * (x - 0.004 - R.pad[s < 0 ? 'izq' : 'der']), z, q: -s * L, s }; } } return null; };
  // salida, felpudo, horario y tirador
  R.at(doorX, 0.012, 0, () => { R.box('pintura', 0xe8e8e4, 0.42, 0.17, 0.035, 0, 2.34, 0.02, 0.006); R.geo(R.own('salida', () => print(256, 100, (c) => { c.fillStyle = '#0f7a43'; c.fillRect(0, 0, 256, 100); c.fillStyle = '#eafff2'; c.font = '800 44px Overpass'; c.fillText(pt('SALIDA'), 72, 66); c.beginPath(); c.moveTo(20, 50); c.lineTo(44, 28); c.lineTo(44, 42); c.lineTo(62, 42); c.lineTo(62, 58); c.lineTo(44, 58); c.lineTo(44, 72); c.fill(); }, 1.5)), new THREE.PlaneGeometry(0.4, 0.156).translate(0, 2.425, 0.039)); });
  R.geo('tela', new THREE.BoxGeometry(1.25, 0.014, 0.8).translate(doorX, 0.007, 0.62), 0x2b2a29); R.geo('pintura', new THREE.BoxGeometry(1.29, 0.01, 0.84).translate(doorX, 0.005, 0.62), 0x111111);
  // puerta del almacén
  const pv = gap(0.98, 0, 2.1, D - 2.4, D - 0.42) ?? gap(0.98, 0, 2.1, 2.4); if (pv) R.at(pv.x, pv.z, pv.q, () => { const c = layout === 'bar' || layout === 'libros' ? 0x4a3020 : 0xd9d6ce; for (const s of [-1, 1]) R.box('pintura', c, 0.07, 2.12, 0.05, s * 0.46, 0, 0.02, 0.006); R.box('pintura', c, 0.99, 0.07, 0.05, 0, 2.09, 0.02, 0.006); R.box('pintura', new THREE.Color(c).multiplyScalar(0.92).getHex(), 0.86, 2.08, 0.03, 0, 0.005, 0.006, 0.003); for (const [y, h] of [[0.18, 0.75], [1.08, 0.85]]) R.box('pintura', c, 0.62, h, 0.012, 0, y, 0.025, 0.006); R.cyl('metal', 0xb9bec1, 0.024, 0.024, 0.008, 0.35, 1.0, 0.03, 14); R.box('metal', 0xb9bec1, 0.12, 0.018, 0.018, 0.3, 1.0, 0.06, 0.005); R.box('metal', 0xc6cbce, 0.8, 0.2, 0.004, 0, 0.03, 0.024, 0.001);
    R.geo(R.own('privado', () => print(256, 96, (c2) => { c2.fillStyle = '#23262a'; c2.fillRect(0, 0, 256, 96); c2.fillStyle = '#f1eee6'; c2.font = '600 46px "Josefin Sans"'; c2.textAlign = 'center'; c2.fillText(pt('Privado'), 128, 64); })), new THREE.PlaneGeometry(0.2, 0.075).translate(0, 1.62, 0.033)); });
  // extintor con su placa
  const ex = gap(0.34, 0, 1.75); if (ex) R.at(ex.x, ex.z, ex.q, () => { R.cyl('pintura', 0xb3170f, 0.068, 0.068, 0.36, 0, 0.72, 0.09, 20); R.geo('pintura', new THREE.SphereGeometry(0.068, 20, 8, 0, 7, 0, L).scale(1, 0.7, 1).translate(0, 1.08, 0.09), 0xb3170f); R.cyl('metal', 0x2a2b2c, 0.022, 0.026, 0.06, 0, 1.11, 0.09, 12); R.box('pintura', 0x141414, 0.03, 0.025, 0.13, 0, 1.16, 0.11, 0.004); R.geo('pintura', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.02, 1.13, 0.09], [0.1, 1.08, 0.1], [0.088, 0.9, 0.12], [0.076, 0.78, 0.12]].map((p) => new THREE.Vector3(...(p as [number, number, number])))), 14, 0.009, 6), 0x141414); R.box('pintura', 0xf0ece0, 0.09, 0.12, 0.002, 0, 0.84, 0.159, 0.0005);
    R.geo(R.own('extintor', () => print(128, 128, (c) => { c.fillStyle = '#b3170f'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#fff'; c.fillRect(48, 44, 26, 62); c.fillRect(54, 30, 14, 16); c.fillRect(66, 30, 30, 8); c.font = '800 16px Overpass'; })), new THREE.PlaneGeometry(0.21, 0.21).translate(0, 1.6, 0.004)); });
  // aire acondicionado, cuadro eléctrico y enchufes
  const ac = gap(1.1, 2.62, 3.05, 2); if (ac && layout !== 'bar') R.at(ac.x, ac.z, ac.q, () => { R.soft('pintura', 0xf4f4f1, 0.95, 0.3, 0.2, 0, 2.68, 0.1, 0.045); R.geo('pintura', new THREE.BoxGeometry(0.84, 0.03, 0.05).rotateX(0.5).translate(0, 2.7, 0.185), 0x2a2c2e); R.box('pintura', 0xe4e4e0, 0.84, 0.05, 0.012, 0, 2.695, 0.2, 0.003); R.geo('luz', new THREE.BoxGeometry(0.02, 0.004, 0.002).translate(0.36, 2.78, 0.201)); });
  for (let i = 0; i < 2; i++) { const e = gap(0.24, 0.2, 0.42); if (e) R.at(e.x, e.z, e.q, () => { R.box('pintura', 0xf2f0ea, 0.16, 0.085, 0.012, 0, 0.27, 0.004, 0.003); for (const s of [-1, 1]) R.geo('pintura', new THREE.CylinderGeometry(0.024, 0.024, 0.002, 16).rotateX(L).translate(s * 0.038, 0.312, 0.011), 0xcfccc4); }); }
  R.at(doorX + (doorX < 0 ? 0.72 : -0.72), 0.004, 0, () => { R.box('pintura', 0xf2f0ea, 0.085, 0.085, 0.012, 0, 1.1, 0.004, 0.003); R.box('pintura', 0xfaf9f5, 0.045, 0.055, 0.014, 0, 1.115, 0.006, 0.003); });
  // carteles
  const P = POSTERS[layout]; for (let i = 0; i < 3; i++) { const w = i ? 0.44 : 0.62, g = gap(w + 0.12, 1.35, 1.4 + w * 1.4); if (g) poster(R, i + k, P[i], w, g.x, 1.4, g.z, g.q, layout === 'bar' || layout === 'libros' || i === 0); }
  const ck = gap(0.42, 2.12, 2.5, D - 3.4) ?? gap(0.42, 2.12, 2.5); if (ck) R.at(ck.x, ck.z, ck.q, () => R.stamp(f.get('reloj'), 0, 2.3, 0.004, 0, 1.05));
  // rincones: planta, papelera y cajas de reparto
  const spot = (w: number, z0 = 0.5) => { for (const s of doorX > 0 ? [-1, 1] : [1, -1]) for (const z of [z0, D - 0.45, 1.6, 3.2, 4.6]) { const a = s * (x - w / 2 - 0.05); if (Math.abs(a - doorX) > 1.1 && !hit(a - w / 2, z - w / 2, a + w / 2, z + w / 2, 0, 1)) { R.solid(a - w / 2, z - w / 2, a + w / 2, z + w / 2, 0.7); boxes.push(R.boxes[R.boxes.length - 1]); return { x: a, z }; } } return null; };
  if (layout !== 'flores') { const p = spot(0.46); if (p) { R.cyl('pintura', [0xb7b0a4, 0x2c2e30, 0xa3563a][k % 3], 0.21, 0.16, 0.36, p.x, 0, p.z, 28); R.add(f.get('planta'), p.x, 0.18, p.z, r.range(0, 6), 1.05); } }
  if (layout !== 'bar') { const c = spot(0.56, D - 0.5); if (c) { R.stamp(f.get('carton'), c.x, 0.01, c.z, r.pick([0.1, 1.5, 1.7]), 1); R.stamp(f.get('carton'), c.x + 0.02, 0.35, c.z, r.pick([0.3, 1.3, 3]), 0.82); } }
  const b = spot(0.34, 0.45); if (b) { R.cyl('metal', 0x8e9396, 0.13, 0.12, 0.46, b.x, 0, b.z, 24); R.geo('pintura', new THREE.TorusGeometry(0.13, 0.012, 8, 24).rotateX(L).translate(b.x, 0.46, b.z), 0x1b1c1e); R.geo('negro', new THREE.CircleGeometry(0.12, 20).rotateX(-L).translate(b.x, 0.43, b.z)); }
}
/** Lo que se acumula en cualquier mostrador. `x0` y `x1` marcan el tramo libre de la encimera. */
export function clutter(R: Room, h: number, x: number, kind: Layout, f: Furniture) {
  const r = R.rng; R.at(x, 0, 0, () => {
    // datáfono, bote de bolis, tarjetas y bandeja de cambio
    R.geo('pintura', bevelBox(0.075, 0.03, 0.155, 0.01).rotateX(0.18).translate(0, h + 0.03, 0.14), 0x1b1d20); R.geo('luz', new THREE.PlaneGeometry(0.055, 0.045).rotateX(-L + 0.18).translate(0, h + 0.056, 0.1)); for (let i = 0; i < 9; i++) R.geo('pintura', new THREE.BoxGeometry(0.013, 0.004, 0.011).rotateX(0.18).translate(-0.018 + (i % 3) * 0.018, h + 0.044 - Math.floor(i / 3) * 0.003, 0.145 + Math.floor(i / 3) * 0.017), 0xb9bdc0);
    R.cyl('metal', 0x3a3d40, 0.036, 0.034, 0.1, 0.2, h, -0.12, 18); for (let i = 0; i < 5; i++) R.geo('pintura', new THREE.CylinderGeometry(0.004, 0.004, 0.15, 6).rotateZ(r.range(-0.25, 0.25)).rotateX(r.range(-0.2, 0.2)).translate(0.2, h + 0.1, -0.12), r.pick([0x1f3f8a, 0x8a1f1f, 0x222222, 0xd8a21c]));
    R.box('cristal', 0, 0.1, 0.07, 0.05, -0.16, h, 0.14, 0.003); for (let i = 0; i < 6; i++) R.geo('pintura', new THREE.BoxGeometry(0.086, 0.05, 0.001).translate(-0.16, h + 0.03, 0.125 + i * 0.004), 0xf4f0e4); R.cyl('metal', 0xb9bec1, 0.07, 0.06, 0.012, 0.34, h, 0.1, 24);
    if (kind !== 'comida') R.stamp(f.get('maceta'), -0.72, h, -0.1, r.range(0, 6), 0.75);
    // montón de bolsas de papel
    if (kind !== 'bar') { for (let i = 0; i < 7; i++) R.geo('pintura', new THREE.BoxGeometry(0.26, 0.004, 0.32).rotateY(r.range(-0.04, 0.04)).translate(-0.42, h + 0.003 + i * 0.0045, 0), [0xc7a476, 0xbf9a6a][i % 2]); }
    else { R.box('metal', 0xaeb3b6, 0.11, 0.13, 0.11, -0.4, h, 0.08, 0.008); R.geo('pintura', new THREE.BoxGeometry(0.09, 0.03, 0.09).translate(-0.4, h + 0.135, 0.08), 0xfbfaf5); }
  });
}
