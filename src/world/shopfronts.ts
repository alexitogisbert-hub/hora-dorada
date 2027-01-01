/** Locales de planta baja: negocios de barrio con su rótulo, su escaparate y su interior. Medidas en centímetros. */
import * as THREE from 'three';
import { makeRng } from '../core/util';
import { canvas, toTexture } from './textures';

/** Celdas por lado del atlas; cada una es un local de 8 × 4,75 m. */
export const SHOP_N = 6;
/** Locales de la primera entrega; los de Río van detrás y solo salen en Río. */
export const SHOP_BASE = 25;
type X = CanvasRenderingContext2D;
type Goods = 'cafe' | 'bar' | 'libros' | 'farmacia' | 'fruta' | 'pan' | 'gafas' | 'herramientas' | 'ropa' | 'pelo' | 'flores' | 'bicis' | 'pisos' | 'aparatos' | 'comedor' | 'vino' | 'lavadoras' | 'zapatos' | 'moviles' | 'cerrado' | 'tapado';
/** Rótulo pintado, cajón de luz o letras sueltas iluminadas. */
type Sign = 'pintado' | 'cajon' | 'letras';
interface Shop { name: string; sub?: string; font: string; size: number; sign: Sign; bg: string; ink: string; frame: string; goods: Goods; wall: string; door: 0 | 1 | 2 }

const F = { via: '800 {}px Overpass', fina: '600 {}px "Josefin Sans"', alta: '400 {}px "Bebas Neue"', seria: '400 {}px "Abril Fatface"', gorda: '400 {}px "Alfa Slab One"', brocha: '400 {}px Lobster', redonda: '400 {}px Pacifico', cinta: '400 {}px Yellowtail', recta: '600 {}px Oswald' };
export const SHOP_FONTS = Object.values(F).map((f) => f.replace('{}', '40'));

const SHOPS: Shop[] = [
  { name: 'Bar Montoya', sub: 'tapas y raciones', font: F.gorda, size: 46, sign: 'pintado', bg: '#6d1a17', ink: '#f0e4c8', frame: '#3b2417', goods: 'bar', wall: '#b78d58', door: 1 },
  { name: 'Farmacia', sub: 'Lda. R. Ortuño', font: F.recta, size: 50, sign: 'cajon', bg: '#eef2ee', ink: '#1d7a45', frame: '#c9cdca', goods: 'farmacia', wall: '#dfe6e2', door: 0 },
  { name: 'Frutas Hnos. Vidal', font: F.via, size: 42, sign: 'pintado', bg: '#e9e2c9', ink: '#2c6b35', frame: '#55702f', goods: 'fruta', wall: '#cfd3b0', door: 2 },
  { name: 'Horno San Gil', sub: 'desde 1962', font: F.brocha, size: 54, sign: 'letras', bg: '#4a3122', ink: '#f6d9a0', frame: '#4a3122', goods: 'pan', wall: '#d9b67e', door: 0 },
  { name: 'FERRETERÍA CERDÁ', font: F.alta, size: 58, sign: 'pintado', bg: '#d8a41b', ink: '#1c1a16', frame: '#2c2f33', goods: 'herramientas', wall: '#a3a49d', door: 1 },
  { name: 'Peluquería Toñi', font: F.redonda, size: 40, sign: 'cajon', bg: '#f3e6e8', ink: '#a02c5a', frame: '#dcd6d3', goods: 'pelo', wall: '#e6d8d8', door: 2 },
  { name: 'Librería Cervera', sub: 'papelería · fotocopias', font: F.seria, size: 44, sign: 'pintado', bg: '#23392f', ink: '#e8dcbd', frame: '#23392f', goods: 'libros', wall: '#b59b74', door: 1 },
  { name: 'SE ALQUILA', font: F.recta, size: 0, sign: 'pintado', bg: '#8c8980', ink: '#8c8980', frame: '#6a6963', goods: 'cerrado', wall: '#777', door: 1 },
  { name: 'óptica miralles', font: F.fina, size: 50, sign: 'letras', bg: '#e4e3de', ink: '#26466e', frame: '#8d9194', goods: 'gafas', wall: '#e8ecee', door: 0 },
  { name: 'Cafetería Nieves', font: F.cinta, size: 60, sign: 'letras', bg: '#7b4a2b', ink: '#fbe9c9', frame: '#2d1d14', goods: 'cafe', wall: '#c08f5d', door: 2 },
  { name: 'MODAS ENCARNI', font: F.fina, size: 44, sign: 'letras', bg: '#d9d2c5', ink: '#2a2523', frame: '#2a2523', goods: 'ropa', wall: '#efe7da', door: 1 },
  { name: 'Autoescuela Puerto', sub: 'coche · moto · camión', font: F.via, size: 40, sign: 'cajon', bg: '#1f4f9c', ink: '#ffffff', frame: '#b9bec4', goods: 'pisos', wall: '#ccd3da', door: 2 },
  { name: 'Bodega La Parra', font: F.seria, size: 46, sign: 'pintado', bg: '#3d1622', ink: '#d9b871', frame: '#2a1c15', goods: 'vino', wall: '#8f6745', door: 0 },
  { name: 'Lavandería', sub: 'autoservicio 24 h', font: F.recta, size: 50, sign: 'cajon', bg: '#f1f4f6', ink: '#1d6fa8', frame: '#e3e6e8', goods: 'lavadoras', wall: '#e4eef2', door: 0 },
  { name: 'KEBAB ESTAMBUL', font: F.alta, size: 60, sign: 'cajon', bg: '#b3201d', ink: '#fff3d0', frame: '#77787a', goods: 'comedor', wall: '#dcc292', door: 1 },
  { name: 'Floristería Amparo', font: F.cinta, size: 56, sign: 'pintado', bg: '#dfe3d2', ink: '#5b2f55', frame: '#6d7d5c', goods: 'flores', wall: '#c9cfb4', door: 1 },
  { name: 'Bicicletas Andreu', font: F.recta, size: 46, sign: 'pintado', bg: '#0f5a5e', ink: '#f3efe2', frame: '#1c2527', goods: 'bicis', wall: '#b9bcb6', door: 2 },
  { name: 'Inmobiliaria Levante', font: F.via, size: 38, sign: 'cajon', bg: '#f6f3ea', ink: '#c2551e', frame: '#44474b', goods: 'pisos', wall: '#eee7da', door: 0 },
  { name: 'Zapatería Belmonte', font: F.seria, size: 42, sign: 'letras', bg: '#20201f', ink: '#e9e1d0', frame: '#20201f', goods: 'zapatos', wall: '#cbb594', door: 1 },
  { name: 'LOCAL EN OBRAS', font: F.recta, size: 0, sign: 'pintado', bg: '#a09c92', ink: '#a09c92', frame: '#7e7b73', goods: 'tapado', wall: '#888', door: 2 },
  { name: 'Electrodomésticos Peiró', font: F.via, size: 36, sign: 'cajon', bg: '#fbd21d', ink: '#14233f', frame: '#3b3e43', goods: 'aparatos', wall: '#d8dcdf', door: 0 },
  { name: 'MEI HUA', sub: 'restaurante', font: F.gorda, size: 50, sign: 'letras', bg: '#5a1512', ink: '#f2c65a', frame: '#3a100d', goods: 'comedor', wall: '#a8442f', door: 1 },
  { name: 'Móviles Kiko', sub: 'reparación · fundas', font: F.recta, size: 46, sign: 'cajon', bg: '#1b1d22', ink: '#8fd3ea', frame: '#d1d4d7', goods: 'moviles', wall: '#dfe4ea', door: 2 },
  { name: 'Mercería Loli', font: F.brocha, size: 52, sign: 'pintado', bg: '#c9b7a0', ink: '#6b2438', frame: '#8a6f55', goods: 'libros', wall: '#d3c1a6', door: 0 },
  { name: 'El Rincón de Pepe', sub: 'cocina casera', font: F.brocha, size: 50, sign: 'pintado', bg: '#1d3b57', ink: '#f2e9d5', frame: '#1d3b57', goods: 'comedor', wall: '#c8a878', door: 2 },
  // Río
  { name: 'Boteco da Onda', sub: 'chope · petiscos', font: F.brocha, size: 52, sign: 'pintado', bg: '#f0c52c', ink: '#8c1c17', frame: '#6b1a16', goods: 'bar', wall: '#d9b67e', door: 1 },
  { name: 'Drogaria Maresol', sub: 'aberta 24 horas', font: F.via, size: 42, sign: 'cajon', bg: '#c4202b', ink: '#ffffff', frame: '#e4e6e6', goods: 'farmacia', wall: '#e6ecea', door: 2 },
  { name: 'Padaria Estrela do Mar', sub: 'pães · café · sucos', font: F.seria, size: 42, sign: 'letras', bg: '#274a3c', ink: '#f3dfae', frame: '#274a3c', goods: 'pan', wall: '#dcc08c', door: 0 },
  { name: 'SUCOS IPÊ', sub: 'açaí · vitaminas', font: F.alta, size: 58, sign: 'cajon', bg: '#2f8f3f', ink: '#fff2b0', frame: '#f1f1ec', goods: 'fruta', wall: '#e5e7c8', door: 1 },
  { name: 'maré alta', sub: 'moda praia', font: F.fina, size: 52, sign: 'letras', bg: '#e9dcc6', ink: '#0e6f78', frame: '#cdbb9c', goods: 'ropa', wall: '#f3ead9', door: 2 },
  { name: 'Hortifruti Jurema', font: F.via, size: 42, sign: 'pintado', bg: '#f4efdf', ink: '#2c7a35', frame: '#4f7a36', goods: 'fruta', wall: '#d3d8b2', door: 0 },
  { name: 'Churrascaria Querência', sub: 'rodízio', font: F.gorda, size: 38, sign: 'letras', bg: '#4a2a1a', ink: '#f2c56b', frame: '#33190f', goods: 'comedor', wall: '#b5855a', door: 1 },
  { name: 'Livraria Ladeira', sub: 'livros · revistas', font: F.seria, size: 44, sign: 'pintado', bg: '#1e3f66', ink: '#f0e6cd', frame: '#1e3f66', goods: 'libros', wall: '#c2a67c', door: 0 },
  { name: 'Sandálias Tucano', font: F.cinta, size: 56, sign: 'cajon', bg: '#f08a24', ink: '#ffffff', frame: '#e8e4da', goods: 'zapatos', wall: '#f0dfbd', door: 1 },
  { name: 'Onda Certa', sub: 'bike · skate · surf', font: F.redonda, size: 42, sign: 'pintado', bg: '#0f6c86', ink: '#f6f1df', frame: '#123c49', goods: 'bicis', wall: '#c5d6d8', door: 0 },
  { name: 'Ótica Boa Vista', font: F.fina, size: 48, sign: 'letras', bg: '#dfe5e6', ink: '#1d3a5f', frame: '#9aa2a6', goods: 'gafas', wall: '#edf0f0', door: 2 },
];
const W = 800, H = 475, BAND = 92;

/** Interior visto a través de un cristal. */
function interior(x: X, g: Goods, wall: string, X0: number, Y0: number, w: number, h: number, r: ReturnType<typeof makeRng>) {
  const R = (a: number, b: number, c: number, d: number, col: string) => { x.fillStyle = col; x.fillRect(X0 + a, Y0 + b, c, d); };
  const O = (a: number, b: number, q: number, col: string, sy = 1) => { x.fillStyle = col; x.beginPath(); x.ellipse(X0 + a, Y0 + b, q, q * sy, 0, 0, 7); x.fill(); };
  const hsl = (a: number, b: number, s: number, l0: number, l1: number) => `hsl(${r.range(a, b) | 0},${s}%,${r.range(l0, l1) | 0}%)`;
  x.save(); x.beginPath(); x.rect(X0, Y0, w, h); x.clip();
  R(0, 0, w, h, wall);
  // techo en sombra, pared del fondo, suelo y luminarias
  const gr = x.createLinearGradient(0, Y0, 0, Y0 + h); gr.addColorStop(0, 'rgba(0,0,0,.42)'); gr.addColorStop(0.22, 'rgba(0,0,0,.05)'); gr.addColorStop(0.75, 'rgba(0,0,0,.18)'); gr.addColorStop(1, 'rgba(0,0,0,.6)'); x.fillStyle = gr; x.fillRect(X0, Y0, w, h);
  R(0, h * 0.8, w, h * 0.2, 'rgba(60,46,34,.55)');
  for (let a = 30; a < w; a += 95) R(a, 14, 42, 5, '#fff6e0');
  const shelf = (y: number, col = 'rgba(40,28,18,.85)') => R(0, y, w, 4, col);
  const row = (y: number, mn: number, mx: number, hn: number, hx: number, col: () => string, gap = 1.5) => { for (let a = 4; a < w - 6;) { const bw = r.range(mn, mx), bh = r.range(hn, hx); R(a, y - bh, bw, bh, col()); a += bw + gap; } };
  const table = (a: number) => { R(a - 26, h * 0.7, 52, 4, '#4b3422'); R(a - 2, h * 0.7, 4, h * 0.22, '#1d1a18'); R(a - 44, h * 0.62, 4, h * 0.32, '#2a1d14'); R(a - 44, h * 0.77, 22, 4, '#2a1d14'); R(a + 40, h * 0.62, 4, h * 0.32, '#2a1d14'); R(a + 22, h * 0.77, 22, 4, '#2a1d14'); };
  const lamp = (a: number, y = 70, col = '#ffe3a8') => { R(a - 0.7, 0, 1.4, y, '#15120f'); x.fillStyle = '#1a1613'; x.beginPath(); x.moveTo(X0 + a - 5, Y0 + y); x.lineTo(X0 + a + 5, Y0 + y); x.lineTo(X0 + a + 16, Y0 + y + 15); x.lineTo(X0 + a - 16, Y0 + y + 15); x.fill(); O(a, y + 16, 9, col, 0.5); };
  const dress = (a: number, col: string) => { O(a, 92, 8, '#d9c9b4', 1.3); R(a - 3, 100, 6, 8, '#d9c9b4'); x.fillStyle = col; x.beginPath(); x.moveTo(X0 + a - 20, Y0 + 110); x.lineTo(X0 + a + 20, Y0 + 110); x.lineTo(X0 + a + 13, Y0 + 165); x.lineTo(X0 + a + 25, Y0 + 238); x.lineTo(X0 + a - 25, Y0 + 238); x.lineTo(X0 + a - 13, Y0 + 165); x.fill(); R(a - 9, 238, 5, 48, '#d9c9b4'); R(a + 4, 238, 5, 48, '#d9c9b4'); R(a - 20, 286, 40, 4, '#999'); };
  switch (g) {
    case 'bar': case 'cafe':
      shelf(h * 0.3); row(h * 0.3, 5, 8, 16, 30, () => hsl(20, 130, 40, 18, 45), 3); shelf(h * 0.42); row(h * 0.42, 6, 10, 9, 14, () => '#e9e4d8', 5);
      R(0, h * 0.6, w, h * 0.2, g === 'bar' ? '#4d2f1b' : '#6e4a30'); R(0, h * 0.585, w, 6, '#c9c4b8'); if (g === 'cafe') { R(w * 0.55, h * 0.46, 46, 40, '#a9adb0'); R(w * 0.57, h * 0.5, 34, 8, '#3a3c3f'); } else { R(w * 0.6, h * 0.42, 9, 48, '#b98a2d'); O(w * 0.6 + 4, h * 0.42, 9, '#d6a63a', 0.6); }
      for (let a = 35; a < w; a += 62) { lamp(a, 62); O(a, h * 0.72, 13, '#3a1d14', 0.3); R(a - 1.5, h * 0.72, 3, h * 0.2, '#22201f'); } break;
    case 'libros': for (const k of [0.3, 0.48, 0.66]) { shelf(h * k); row(h * k, 3, 8, 24, 40, () => hsl(0, 360, 34, 22, 58), 0.6); } R(0, h * 0.8, w, 30, '#5c4128'); for (let a = 14; a < w - 30; a += 36) { x.save(); x.translate(X0 + a, Y0 + h * 0.8); x.rotate(-0.06); x.fillStyle = hsl(0, 360, 45, 35, 70); x.fillRect(0, -34, 24, 34); x.fillStyle = 'rgba(255,255,255,.7)'; x.fillRect(4, -28, 16, 3); x.restore(); } break;
    case 'farmacia': for (const k of [0.3, 0.44, 0.58]) { shelf(h * k, '#f4f6f5'); row(h * k, 7, 14, 14, 26, () => r.pick(['#f7f7f4', '#e7eef5', '#cfe4d8', '#f3d9cf', '#b9d3ea', '#f5efc9'])); } R(w * 0.1, h * 0.66, w * 0.8, h * 0.18, '#f4f6f5'); R(w * 0.1, h * 0.66, w * 0.8, 5, '#2c9a5b'); break;
    case 'fruta': for (let k = 0; k < 3; k++) for (let a = 4; a < w - 20; a += 46) { const y = h * (0.52 + k * 0.15); R(a, y, 42, 20, '#8b6740'); const c = r.pick(['#d8541c', '#c22a1f', '#7fa62e', '#e2b51f', '#8a2438', '#dd8a1c']); for (let q = 0; q < 14; q++) O(a + 5 + (q % 7) * 5.4, y - 1 - Math.floor(q / 7) * 5, 3.9, c); R(a + 14, y - 26, 16, 11, '#f6f2df'); } row(h * 0.3, 10, 16, 12, 26, () => hsl(60, 130, 40, 25, 45), 4); shelf(h * 0.3); break;
    case 'pan': for (const k of [0.32, 0.47]) { shelf(h * k); for (let a = 10; a < w - 14; a += 22) O(a, h * k - 6, 10, hsl(26, 36, 55, 38, 58), 0.55); } R(0, h * 0.6, w, h * 0.26, '#efe6d5'); R(6, h * 0.62, w - 12, h * 0.13, '#f9f3e2'); for (let a = 16; a < w - 14; a += 17) O(a, h * 0.73, 7, r.pick(['#b9762f', '#8a4b22', '#e8c88f', '#d79aa0']), 0.6); for (let a = 12; a < w * 0.4; a += 9) R(a, h * 0.18, 5, h * 0.13, '#c08a45'); lamp(w * 0.5, 48); break;
    case 'gafas': for (let k = 0; k < 6; k++) for (let a = 22; a < w - 20; a += 36) { const y = 60 + k * 34; R(a - 15, y + 8, 30, 1.5, '#b9c0c4'); x.strokeStyle = r.pick(['#1d1d1f', '#7a4b26', '#93302a', '#2c4a74']); x.lineWidth = 2; for (const s of [-6.5, 6.5]) { x.beginPath(); x.ellipse(X0 + a + s, Y0 + y, 5, 4, 0, 0, 7); x.stroke(); } } R(w * 0.15, h * 0.78, w * 0.7, 6, '#c9ced1'); break;
    case 'herramientas': for (let k = 0; k < 4; k++) for (let a = 12; a < w - 8; a += 17) { const y = 44 + k * 44, q = r.int(0, 3); R(a, y, 3, 30, q === 1 ? '#c2571d' : '#8d6a3c'); if (q === 0) R(a - 5, y, 13, 6, '#6d7276'); if (q === 1) R(a - 1, y - 6, 5, 10, '#a5abaf'); if (q === 2) O(a + 1.5, y + 2, 6, '#8f9498'); if (q === 3) R(a - 4, y + 12, 11, 20, '#a9b0b4'); } for (let a = 6; a < w - 24; a += 34) { O(a + 13, h * 0.86, 13, '#d9dcdd', 1.1); R(a, h * 0.76, 26, 5, r.pick(['#b92f25', '#2b5c9e', '#e0a723'])); } break;
    case 'ropa': R(0, 0, w, h * 0.72, 'rgba(255,255,255,.12)'); for (let a = 42; a < w - 20; a += 78) dress(a, r.pick(['#7d2233', '#27384f', '#c9a45c', '#49604f', '#1f1e20', '#b7604a'])); break;
    case 'pelo': for (let a = 46; a < w; a += 92) { R(a - 24, 62, 48, 96, '#f7f3ec'); R(a - 20, 66, 40, 88, '#aebcc2'); R(a - 16, 188, 32, 44, '#5a2438'); R(a - 20, 226, 40, 12, '#6d2d45'); R(a - 3, 238, 6, 34, '#8b9094'); } row(h * 0.6, 4, 6, 10, 18, () => hsl(300, 360, 40, 50, 75), 6); break;
    case 'flores': for (const k of [0.42, 0.62, 0.86]) for (let a = 12; a < w; a += 30) { R(a - 9, h * k - 6, 18, 22, r.pick(['#8c9296', '#a35a3a', '#d8d4c8'])); const c = r.pick(['#c4324a', '#e3b23a', '#e7e2ee', '#8a4f9e', '#e07a95', '#d9622b']); for (let q = 0; q < 9; q++) O(a + r.range(-14, 14), h * k - r.range(10, 34), r.range(6, 9), '#3f6a35'); for (let q = 0; q < 9; q++) O(a + r.range(-13, 13), h * k - r.range(14, 40), r.range(2.6, 4.4), c); } break;
    case 'bicis': for (let a = 70; a < w + 30; a += 150) { const y = h * 0.76; x.strokeStyle = '#1b1c1e'; x.lineWidth = 3.2; for (const s of [-36, 36]) { x.beginPath(); x.arc(X0 + a + s, Y0 + y, 25, 0, 7); x.stroke(); } x.strokeStyle = r.pick(['#c23a22', '#2b6f8f', '#d9a01f', '#e8e6df']); x.lineWidth = 4; x.beginPath(); x.moveTo(X0 + a - 36, Y0 + y); x.lineTo(X0 + a - 14, Y0 + y - 38); x.lineTo(X0 + a + 24, Y0 + y - 40); x.lineTo(X0 + a - 4, Y0 + y); x.lineTo(X0 + a - 36, Y0 + y); x.moveTo(X0 + a - 4, Y0 + y); x.lineTo(X0 + a - 17, Y0 + y - 48); x.moveTo(X0 + a + 36, Y0 + y); x.lineTo(X0 + a + 22, Y0 + y - 52); x.stroke(); R(a - 26, y - 52, 20, 5, '#1a1a1a'); R(a + 14, y - 55, 20, 4, '#1a1a1a'); } row(h * 0.24, 14, 22, 14, 18, () => r.pick(['#d2d5d6', '#b9402c', '#2f3338']), 9); shelf(h * 0.24); break;
    case 'pisos': for (let k = 0; k < 4; k++) for (let a = 12; a < w - 40; a += 46) { const y = 48 + k * 52; R(a, y, 38, 44, '#fbfaf6'); R(a + 3, y + 3, 32, 22, hsl(20, 210, 26, 45, 70)); R(a + 3, y + 28, 24, 3, '#444'); R(a + 3, y + 34, 16, 4, '#c0461d'); } break;
    case 'aparatos': for (let a = 6; a < w - 50; a += 62) { R(a, h * 0.5, 54, h * 0.38, '#f2f4f5'); O(a + 27, h * 0.68, 17, '#3c4247'); O(a + 27, h * 0.68, 12, '#8197a4'); R(a + 6, h * 0.53, 42, 5, '#c3c8cc'); R(a, h * 0.2, 54, 36, '#101215'); R(a + 3, h * 0.2 + 3, 48, 28, r.pick(['#3a7fae', '#b5693a', '#4c8a55', '#7a5aa0'])); } shelf(h * 0.36, '#c9cdd0'); break;
    case 'comedor': R(0, h * 0.24, w, 5, 'rgba(70,35,20,.7)'); for (let a = 24; a < w; a += 70) R(a, 60, 40, 28, r.pick(['#59402a', '#35473f', '#6a2b22'])); for (let a = 60; a < w; a += 104) { table(a); lamp(a, 84); } break;
    case 'vino': for (const k of [0.24, 0.38, 0.52, 0.66]) { shelf(h * k); row(h * k, 7, 8, 26, 29, () => r.pick(['#1c2a1b', '#24140f', '#33210f', '#0f1a14']), 2.5); for (let a = 6; a < w - 6; a += 10) R(a, h * k - 14, 5, 6, '#d9cfae'); } O(w * 0.24, h * 0.86, 27, '#6a4526'); O(w * 0.24, h * 0.86, 22, '#8a6038'); O(w * 0.7, h * 0.86, 27, '#6a4526'); O(w * 0.7, h * 0.86, 22, '#8a6038'); break;
    case 'lavadoras': for (const k of [0.3, 0.6]) for (let a = 5; a < w - 40; a += 56) { R(a, h * k, 50, h * 0.27, '#d9dee1'); O(a + 25, h * (k + 0.15), 18, '#6b757b'); O(a + 25, h * (k + 0.15), 13.5, '#2b3a44'); R(a + 5, h * k + 5, 26, 6, '#4b91bd'); } break;
    case 'zapatos': for (const k of [0.28, 0.44, 0.6, 0.78]) { shelf(h * k, '#e8ddc8'); for (let a = 12; a < w - 26; a += 36) { x.fillStyle = r.pick(['#3a2114', '#191817', '#7b3a1e', '#8f1d24', '#c6a477']); x.beginPath(); x.moveTo(X0 + a, Y0 + h * k); x.lineTo(X0 + a, Y0 + h * k - 15); x.lineTo(X0 + a + 8, Y0 + h * k - 14); x.quadraticCurveTo(X0 + a + 14, Y0 + h * k - 7, X0 + a + 25, Y0 + h * k - 5); x.lineTo(X0 + a + 25, Y0 + h * k); x.fill(); } } break;
    case 'moviles': for (let k = 0; k < 5; k++) for (let a = 10; a < w - 10; a += 20) R(a, 44 + k * 32, 12, 24, r.chance(0.6) ? r.pick(['#1f2124', '#e8e8e6', '#3b3f45', '#c9ccd0']) : hsl(0, 360, 30, 35, 60)); R(0, h * 0.68, w, h * 0.2, '#f1f3f5'); for (let a = 14; a < w - 12; a += 24) R(a, h * 0.7, 11, 19, '#17191c'); break;
    default: break;
  }
  x.restore();
}

/** Posición de la puerta a lo ancho del local, 0..1, vista desde la calle. */
export const shopDoorAt = (k: number) => [85 / W, 0.5, 1 - 85 / W][SHOPS[k].door];
export const shopInfo = (k: number) => SHOPS[k];

/** Portal de la casa del jugador: sillería, dos ventanas con reja y puerta de madera con montante de cristal. */
export function homeFront(): { map: THREE.Texture; emissiveMap: THREE.Texture; orm: THREE.Texture } {
  const K = 1.6, [c, x] = canvas(W * K, H * K), [ce, e] = canvas(W * K, H * K), [co, o] = canvas(W, H), rng = makeRng(77);
  x.scale(K, K); e.scale(K, K); e.fillStyle = '#000'; e.fillRect(0, 0, W, H); o.fillStyle = 'rgb(0,215,0)'; o.fillRect(0, 0, W, H);
  // sillares
  x.fillStyle = '#b9a98c'; x.fillRect(0, 0, W, H);
  for (let r = 0, y = 0; y < H - 56; r++, y += 38) for (let a = r % 2 ? -46 : 0; a < W; a += 92) { const v = rng.range(-9, 9); x.fillStyle = `rgb(${188 + v},${172 + v},${144 + v})`; x.fillRect(a + 1.2, y + 1.2, 89.6, 35.6); x.fillStyle = 'rgba(255,250,235,.22)'; x.fillRect(a + 1.2, y + 1.2, 89.6, 1.6); x.fillStyle = 'rgba(60,44,26,.35)'; x.fillRect(a, y + 36.8, 92, 1.4); x.fillRect(a + 90.6, y, 1.4, 38); }
  for (let q = 0; q < 2600; q++) { x.fillStyle = `rgba(${rng.chance(0.5) ? '70,54,34' : '240,228,204'},${rng.range(0.03, 0.13)})`; x.fillRect(rng.range(0, W), rng.range(0, H), rng.range(1, 3.4), rng.range(1, 2.6)); }
  x.fillStyle = '#7d7566'; x.fillRect(0, H - 56, W, 56); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, H - 57, W, 2);
  // hueco de la puerta
  const px = 300, pw = 200, top = 74, h = H - 6 - top; x.fillStyle = '#cbbda2'; x.fillRect(px - 26, top - 26, pw + 52, h + 26); x.fillStyle = 'rgba(50,36,20,.5)'; x.fillRect(px - 26, top - 3, pw + 52, 3); x.fillRect(px - 3, top, 3, h); x.fillStyle = '#d8cbb1'; x.fillRect(W / 2 - 18, top - 34, 36, 34);
  x.fillStyle = '#1b120c'; x.fillRect(px, top, pw, h);
  for (const q of [x, e]) { const g = q.createLinearGradient(0, top + 8, 0, top + 62); g.addColorStop(0, q === e ? '#c98d4a' : '#6d5a3e'); g.addColorStop(1, q === e ? '#e8b871' : '#8b7450'); q.fillStyle = g; q.fillRect(px + 8, top + 8, pw - 16, 56); q.strokeStyle = '#17120e'; q.lineWidth = 4; for (let a = 0; a <= 8; a++) { q.beginPath(); q.moveTo(W / 2, top + 66); q.lineTo(px + 8 + ((pw - 16) * a) / 8, top + 6); q.stroke(); } }
  o.fillStyle = 'rgb(0,30,60)'; o.fillRect(px + 8, top + 8, pw - 16, 56);
  for (const s of [0, 1]) { const a = px + 6 + s * (pw / 2 - 2), w = pw / 2 - 8, y = top + 72, d = h - 74; // hojas
    for (let q = 0; q < w; q += 3) { const v = rng.range(-8, 8); x.fillStyle = `rgb(${84 + v},${46 + v * 0.7},${26 + v * 0.5})`; x.fillRect(a + q, y, 3, d); }
    for (const [b, t] of [[14, 96], [124, 62], [200, d - 232]]) { x.fillStyle = 'rgba(0,0,0,.42)'; x.fillRect(a + 14, y + b, w - 28, 3); x.fillRect(a + 14, y + b, 3, t); x.fillStyle = 'rgba(255,214,160,.2)'; x.fillRect(a + 14, y + b + t - 2, w - 28, 3); x.fillRect(a + w - 17, y + b, 3, t); x.fillStyle = 'rgba(0,0,0,.14)'; x.fillRect(a + 24, y + b + 10, w - 48, t - 20); }
    x.fillStyle = '#c9a550'; x.beginPath(); x.arc(s ? a + 9 : a + w - 9, y + 168, 5.5, 0, 7); x.fill(); o.fillStyle = 'rgb(0,120,0)'; o.fillRect(a, y, w, d); }
  // ventanas con reja y luz dentro
  for (const a of [70, 582]) { const y = 122, w = 148, d = 206; x.fillStyle = '#cbbda2'; x.fillRect(a - 16, y - 16, w + 32, d + 34); x.fillStyle = '#efe6d2'; x.fillRect(a - 20, y + d + 6, w + 40, 12);
    for (const q of [x, e]) { q.fillStyle = q === e ? '#d79a58' : '#3c3a36'; q.fillRect(a, y, w, d); q.fillStyle = q === e ? '#f3d9ab' : '#77705f'; q.fillRect(a + 6, y + 6, w * 0.3, d - 12); q.fillRect(a + w * 0.7 - 6, y + 6, w * 0.3, d - 12); q.fillStyle = q === e ? '#000' : '#5b2f1c'; q.fillRect(a + w / 2 - 4, y, 8, d); q.fillRect(a, y + 62, w, 6); q.strokeStyle = q === e ? '#000' : '#16171a'; q.lineWidth = 3.4; for (let g = 10; g < w; g += 16) { q.beginPath(); q.moveTo(a + g, y - 4); q.lineTo(a + g, y + d + 4); q.stroke(); } for (const g of [18, 104, 188]) { q.beginPath(); q.moveTo(a - 5, y + g); q.lineTo(a + w + 5, y + g); q.stroke(); } }
    o.fillStyle = 'rgb(0,60,40)'; o.fillRect(a, y, w, d); }
  // número y portero automático
  x.fillStyle = '#23456f'; x.fillRect(518, 118, 40, 34); x.strokeStyle = '#f2efe6'; x.lineWidth = 2; x.strokeRect(521, 121, 34, 28); x.fillStyle = '#f2efe6'; x.font = '600 22px Oswald'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('14', 538, 137);
  x.fillStyle = '#a9adb0'; x.fillRect(524, 236, 28, 62); for (let q = 0; q < 6; q++) { x.fillStyle = q % 2 ? '#303236' : '#dcdedf'; x.fillRect(528 + (q % 2) * 11, 256 + Math.floor(q / 2) * 12, 9, 7); }
  for (let q = 0; q < 40; q++) { x.fillStyle = `rgba(20,16,12,${rng.range(0.04, 0.12)})`; x.fillRect(rng.range(0, W), H - rng.range(10, 60), rng.range(8, 60), 60); }
  return { map: toTexture(c, true, false), emissiveMap: toTexture(ce, true, false), orm: toTexture(co, false, false) };
}

export function shopfronts(): { map: THREE.Texture; emissiveMap: THREE.Texture; orm: THREE.Texture } {
  const cell = 640, S = cell * SHOP_N, OS = 2460, [c, x] = canvas(S), [ce, e] = canvas(S), [co, o] = canvas(OS), rng = makeRng(121);
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S); o.fillStyle = 'rgb(0,205,0)'; o.fillRect(0, 0, OS, OS);
  const at = (q: X, size: number, k: number) => { const u = size / SHOP_N; q.setTransform(u / W, 0, 0, u / H, (k % SHOP_N) * u, Math.floor(k / SHOP_N) * u); q.save(); q.beginPath(); q.rect(0, 0, W, H); q.clip(); };
  SHOPS.forEach((s, k) => {
    const all = [x, e, o]; at(x, S, k); at(e, S, k); at(o, OS, k);
    const closed = s.goods === 'cerrado' || s.goods === 'tapado';
    // obra: revestimiento del local con zócalo
    x.fillStyle = s.frame; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(0, H - 34, W, 34); x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(0, H - 36, W, 2);
    // rótulo
    if (!closed) {
      const lit = s.sign === 'cajon', y0 = lit ? 14 : 8, y1 = BAND - 4;
      for (const q of lit ? [x, e] : [x]) { q.fillStyle = s.bg; q.fillRect(lit ? 40 : 0, y0, lit ? W - 80 : W, y1 - y0); }
      if (lit) { x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = 3; x.strokeRect(40, y0, W - 80, y1 - y0); e.fillStyle = 'rgba(0,0,0,.35)'; e.fillRect(40, y0, W - 80, y1 - y0); }
      else { x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(0, y1 - 3, W, 3); }
      const left = k % 4 === 1, size = s.size, ty = s.sub && !left ? 40 : 50;
      for (const q of [x, e]) {
        if (q === e && s.sign === 'pintado') { q.globalAlpha = 0.42; }
        q.font = s.font.replace('{}', String(size)); q.textBaseline = 'middle'; q.textAlign = left ? 'left' : 'center';
        if (q === x && s.sign === 'letras') { q.fillStyle = 'rgba(0,0,0,.45)'; q.fillText(s.name, (left ? 64 : W / 2) + 2.5, ty + 3.5, W - 130); }
        q.fillStyle = s.ink; q.fillText(s.name, left ? 64 : W / 2, ty, W - 130);
        if (s.sub) { const w = Math.min(q.measureText(s.name).width, W - 130); q.font = '600 17px Overpass'; if (left) q.fillText(s.sub, 64 + w + 18, ty + 10); else q.fillText(s.sub, W / 2, ty + size * 0.5 + 10); }
        q.globalAlpha = 1;
      }
      if (s.goods === 'farmacia') for (const q of [x, e]) { q.fillStyle = '#25b864'; q.fillRect(W - 112, 26, 14, 46); q.fillRect(W - 128, 42, 46, 14); }
    } else { x.fillStyle = s.bg; x.fillRect(0, 8, W, BAND - 12); x.fillStyle = 'rgba(60,58,52,.35)'; x.fillRect(190, 26, 400, 40); }
    // huecos: puerta a un lado, en el centro o al otro
    const top = 112, sill = H - 52, dw = 118, m = 26, gap = 16;
    const bays = s.door === 1 ? [[m, 258], [W / 2 - dw / 2, dw], [W - m - 258, 258]] : s.door === 0 ? [[m, dw], [m + dw + gap, 296], [m + dw + gap * 2 + 296, W - 2 * m - dw - 2 * gap - 296]] : [[m, 300], [m + 300 + gap, W - 2 * m - dw - 2 * gap - 300], [W - m - dw, dw]];
    bays.forEach(([px, pw], i) => {
      const door = i === s.door, h = (door ? H - 5 : sill) - top;
      if (s.goods === 'cerrado') { // persiana echada
        for (let y = 0; y < h; y += 9) { x.fillStyle = '#8d9192'; x.fillRect(px, top + y, pw, 9); x.fillStyle = 'rgba(0,0,0,.34)'; x.fillRect(px, top + y + 6.5, pw, 2.5); x.fillStyle = 'rgba(255,255,255,.16)'; x.fillRect(px, top + y, pw, 1.5); }
        if (i === 2) { x.fillStyle = '#e9b520'; x.fillRect(px + 60, top + 70, 128, 84); x.fillStyle = '#17171a'; x.textAlign = 'center'; x.font = '600 27px Oswald'; x.fillText('SE ALQUILA', px + 124, top + 100); x.font = '600 14px Overpass'; x.fillText('razón: portería', px + 124, top + 134); }
        if (i === 0) { x.strokeStyle = '#27407c'; x.lineWidth = 9; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(px + 34, top + 190); x.bezierCurveTo(px + 60, top + 60, px + 84, top + 80, px + 74, top + 196); x.bezierCurveTo(px + 110, top + 90, px + 150, top + 110, px + 126, top + 190); x.bezierCurveTo(px + 160, top + 200, px + 190, top + 120, px + 222, top + 150); x.stroke(); }
        return;
      }
      if (s.goods === 'tapado') { // cristales empapelados
        for (let a = 0; a < pw; a += 58) { const v = rng.range(168, 200) | 0; x.fillStyle = `rgb(${v},${v - 8},${v - 26})`; x.fillRect(px + a, top, 58, h); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(px + a, top, 1.5, h); for (let q = 0; q < 46; q++) x.fillRect(px + a + 5, top + 8 + q * 7, rng.range(18, 48), 1.6); }
        x.strokeStyle = '#55534c'; x.lineWidth = 6; x.strokeRect(px, top, pw, h); return;
      }
      interior(e, s.goods, s.wall, px, top, pw, h, rng);
      // de día se ve lo mismo, más oscuro y con el reflejo del cristal
      const u = S / SHOP_N, sx = (k % SHOP_N) * u, sy = Math.floor(k / SHOP_N) * u;
      x.drawImage(ce, sx + (px * u) / W, sy + (top * u) / H, (pw * u) / W, (h * u) / H, px, top, pw, h);
      x.fillStyle = 'rgba(10,14,18,.4)'; x.fillRect(px, top, pw, h);
      o.fillStyle = 'rgb(255,24,90)'; o.fillRect(px, top, pw, h); // rojo: hueco que se abre de cerca
      const line = (a: number, b: number, w: number, hh: number) => { for (const q of all) { q.fillStyle = q === e ? '#000' : q === o ? `rgb(${door ? 255 : 0},110,120)` : s.frame; q.fillRect(a, b, w, hh); } };
      if (door) { line(px, top + 58, pw, 7); line(px + 5, top + 65, 6, h - 65); line(px + pw - 11, top + 65, 6, h - 65); line(px, H - 24, pw, 20); x.fillStyle = '#b9bdc0'; x.fillRect(px + pw - 22, top + 170, 5, 62); x.fillStyle = 'rgba(245,245,240,.92)'; x.fillRect(px + 22, top + 110, 30, 20); x.fillStyle = '#333'; for (let q = 0; q < 4; q++) x.fillRect(px + 25, top + 113 + q * 4, 20, 1.5); }
      else if (k % 3 === 0) line(px, top + 52, pw, 5);
      x.strokeStyle = 'rgba(0,0,0,.55)'; x.lineWidth = 3; x.strokeRect(px - 1, top - 1, pw + 2, h + 2);
    });
    // suciedad del zócalo y chorretones del rótulo
    for (let q = 0; q < 26; q++) { x.fillStyle = `rgba(20,16,12,${rng.range(0.04, 0.14)})`; x.fillRect(rng.range(0, W), H - rng.range(10, 46), rng.range(8, 60), 50); }
    for (const q of all) q.restore();
  });
  return { map: toTexture(c, true), emissiveMap: toTexture(ce, true), orm: toTexture(co, false) };
}
