/** Materiales cariocas, dibujados por código: revoco claro, pastilha, piedra pulida, cobogó y las dos calçadas portuguesas. */
import * as THREE from 'three';
import { clamp, makeRng } from '../../core/util';
import { bakeAO, canvas, cavity, noisySurface, normalFromHeight, tileNoise, toTexture, type Pbr } from '../textures';

export const reboco = (): Pbr => noisySurface(512, [228, 226, 221], 611, 4, 0.05, 0.5, 205, 0.02, 0.3);

/** Pastilha: teselas cerámicas de 5 cm, 16 × 16 por cara. Cada una con su tono y su brillo. */
export function pastilha(): Pbr {
  const N = 512, n = 16, s = N / n, rng = makeRng(612), [c, x] = canvas(N), [co, o] = canvas(N), h = new Float32Array(N * N).fill(0.35);
  x.fillStyle = '#b9b5ab'; x.fillRect(0, 0, N, N); o.fillStyle = 'rgb(0,225,0)'; o.fillRect(0, 0, N, N);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = 226 + rng.range(-16, 14), w = rng.range(-3, 3), X = i * s + 1.6, Y = j * s + 1.6, a = s - 3.2, t = 0.72 + rng.range(-0.05, 0.05), kx = rng.range(-0.05, 0.05), ky = rng.range(-0.05, 0.05);
    x.fillStyle = `rgb(${v + w},${v},${v - w})`; x.fillRect(X, Y, a, a); o.fillStyle = `rgb(0,${rng.range(70, 120) | 0},0)`; o.fillRect(X, Y, a, a);
    for (let q = Math.ceil(Y); q < Y + a; q++) for (let p = Math.ceil(X); p < X + a; p++) { const e = Math.min(p - X, X + a - p, q - Y, Y + a - q); h[q * N + p] = t * clamp(0.7 + e * 0.12, 0, 1) + kx * (p - X) / a + ky * (q - Y) / a; }
  }
  bakeAO(o, N, cavity(h, N, 3, 1.2));
  return { map: toTexture(c, true), normalMap: toTexture(normalFromHeight(h, N, 2), false), orm: toTexture(co, false) };
}

/** Granito pulido en placas de 1,2 × 0,6 m: grano fino, veta suave y junta hundida. */
export function pedra(): Pbr {
  const N = 1024, rng = makeRng(613), a = tileNoise(N, 6, 5, 613), f = tileNoise(N, 256, 1, 614), g = tileNoise(N, 128, 2, 615), [c, x] = canvas(N), [co, o] = canvas(N), im = x.createImageData(N, N), om = o.createImageData(N, N), h = new Float32Array(N * N);
  const tom = Array.from({ length: 8 }, () => rng.range(0.86, 1.08));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, fila = Math.floor(j / 256), px = (i + (fila % 2) * 256) % N, placa = (fila * 2 + Math.floor(px / 512)) % 8, e = Math.min(px % 512, 512 - (px % 512), j % 256, 256 - (j % 256)), junta = e < 2.2;
    const sp = f[k] > 0.72 ? 0.3 : f[k] < 0.27 ? -0.32 : 0, v = 205 * tom[placa] * (1 + sp + (g[k] - 0.5) * 0.35 + (a[k] - 0.5) * 0.3) * (junta ? 0.42 : 1);
    im.data[k * 4] = v; im.data[k * 4 + 1] = v * 0.985; im.data[k * 4 + 2] = v * 0.97; im.data[k * 4 + 3] = 255;
    h[k] = junta ? 0.2 : 0.6 + clamp(e / 8, 0, 1) * 0.05; om.data[k * 4] = junta ? 120 : 255; om.data[k * 4 + 1] = junta ? 220 : 52 + f[k] * 26 + a[k] * 24; om.data[k * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0); o.putImageData(om, 0, 0);
  return { map: toTexture(c, true), normalMap: toTexture(normalFromHeight(h, N, 1.2), false), orm: toTexture(co, false) };
}

/** Cobogó: bloque calado de cemento, 4 × 4 piezas; los huecos se recortan. */
export function cobogo(): { map: THREE.Texture; normalMap: THREE.Texture } {
  const N = 512, s = N / 4, [c, x] = canvas(N), h = new Float32Array(N * N), im = x.createImageData(N, N), g = tileNoise(N, 64, 2, 616);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = ((i % s) / s - 0.5) * 2, v = ((j % s) / s - 0.5) * 2, r = Math.hypot(u, v), petala = Math.max(Math.hypot(Math.abs(u) - 0.5, v) - 0.34, 0) && Math.max(Math.hypot(u, Math.abs(v) - 0.5) - 0.34, 0), buraco = petala === 0 && Math.max(Math.abs(u), Math.abs(v)) < 0.88, k = j * N + i, t = 222 + (g[k] - 0.5) * 40 - (r > 1.1 ? 14 : 0);
    im.data[k * 4] = t; im.data[k * 4 + 1] = t * 0.985; im.data[k * 4 + 2] = t * 0.955; im.data[k * 4 + 3] = buraco ? 0 : 255; h[k] = buraco ? 0 : 0.7;
  }
  x.putImageData(im, 0, 0); return { map: toTexture(c, true), normalMap: toTexture(normalFromHeight(h, N, 2), false) };
}

/**
 * Calçada portuguesa: cubos de caliza y basalto de unos 6 cm, puestos a mano. `cor(u, v)` decide de qué piedra es cada uno
 * según su centro (en metros), así que el dibujo tiene el borde dentado de las piedras y no el de un pincel.
 */
function calcada(w: number, l: number, W: number, H: number, seed: number, cor: (u: number, v: number) => [number, number, number]): Pbr {
  const nx = Math.round(w / 0.062), ny = Math.round(l / 0.062), rng = makeRng(seed), N = nx * ny, cx = new Float32Array(N), cy = new Float32Array(N), pc: [number, number, number][] = [], ph = new Float32Array(N), pg = new Float32Array(N), [c, x] = canvas(W, H), [co, o] = canvas(W, H), im = x.createImageData(W, H), om = o.createImageData(W, H), h = new Float32Array(W * H);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; cx[k] = i + 0.5 + (j % 2) * 0.28 + rng.range(-0.17, 0.17); cy[k] = j + 0.5 + rng.range(-0.15, 0.15);
    const b = cor((cx[k] / nx) * w, (cy[k] / ny) * l), t = rng.range(0.84, 1.12), q = rng.range(-0.03, 0.03); pc.push([b[0] * t * (1 + q), b[1] * t, b[2] * t * (1 - q)]); ph[k] = rng.range(0.55, 0.8); pg[k] = rng.range(105, 175);
  }
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) {
    const u = ((X + 0.5) / W) * nx, v = ((y + 0.5) / H) * ny, iu = Math.floor(u), iv = Math.floor(v); let d0 = 9, d1 = 9, k0 = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const jj = (iv + b + ny) % ny, ii = (iu + a + nx) % nx, k = jj * nx + ii, dx = Math.abs(cx[k] - ii + iu + a - u), dy = Math.abs(cy[k] - jj + iv + b - v), d = Math.max(dx, dy) * 0.72 + (dx + dy) * 0.28; if (d < d0) { d1 = d0; d0 = d; k0 = k; } else if (d < d1) d1 = d; }
    const e = clamp((d1 - d0 - 0.03) / 0.13, 0, 1), p = pc[k0], i = (y * W + X) * 4, g = 0.34 + 0.66 * e;
    im.data[i] = p[0] * g + 46 * (1 - e) * 0.5; im.data[i + 1] = p[1] * g + 42 * (1 - e) * 0.5; im.data[i + 2] = p[2] * g + 36 * (1 - e) * 0.5; im.data[i + 3] = 255;
    h[y * W + X] = ph[k0] * (0.25 + 0.75 * Math.sqrt(e)); om.data[i] = 130 + 125 * e; om.data[i + 1] = e > 0.5 ? pg[k0] : 220; om.data[i + 3] = 255;
  }
  x.putImageData(im, 0, 0); o.putImageData(om, 0, 0);
  return { map: toTexture(c, true), normalMap: toTexture(normalFromHeight(h, W, 2.4, H), false), orm: toTexture(co, false) };
}
const BRANCA: [number, number, number] = [214, 207, 192], PRETA: [number, number, number] = [44, 43, 46], VERMELHA: [number, number, number] = [132, 62, 48];

/** Metros que ocupa la textura del paseo: a lo largo (una onda) y a lo ancho (un par de bandas). */
export const ONDA = [5.6, 2.2] as const;
/** «Mar largo»: bandas paralelas a la orilla que suben y bajan; gruesas en la cresta y finas en la ladera. */
export const ondas = () => calcada(ONDA[0], ONDA[1], 2048, 1024, 617, (u, v) => { const y = v / ONDA[1] - 0.36 * Math.sin((u / ONDA[0]) * Math.PI * 2), f = y - Math.floor(y); return f < 0.49 ? PRETA : BRANCA; });

/** Lado, en metros, del dibujo de Ipanema: nada de ondas, sino marcos de esquina redonda enlazados por barras. Es una interpretación, no un calco. */
export const MALHA = 2.64;
export const malha = () => calcada(MALHA, MALHA, 1024, 1024, 619, (u, v) => { const a = (u / MALHA) * 2, b = (v / MALHA) * 2, i = Math.floor(a), j = Math.floor(b), x = Math.abs(a - i - 0.5), y = Math.abs(b - j - 0.5), m = (x ** 5 + y ** 5) ** 0.2, barra = Math.min(x, y) < 0.075; return ((i + j) % 2 ? barra || m < 0.17 : (m > 0.25 && m < 0.4) || (barra && m >= 0.4) || m < 0.1) ? PRETA : BRANCA; });

/** Aceras de los edificios: manchas curvas negras y rojas sobre blanco, a la manera moderna de los sesenta. */
export function manchas(): Pbr {
  const T = Math.PI * 2, M = 9;
  return calcada(M, M, 1024, 1024, 618, (u, v) => {
    const a = (u / M) * T, b = (v / M) * T, f = Math.sin(a + 0.9 * Math.sin(b + 0.6)) + 0.85 * Math.sin(2 * b + 1.1 * Math.sin(a + 2)) + 0.5 * Math.sin(a - b + 1.3), g = Math.sin(a * 2 + 1.2 * Math.sin(b * 1 + 2.4)) + Math.sin(b + 1.1 * Math.sin(a * 1 + 4));
    return f > 0.92 ? PRETA : g > 1.28 && f < 0.5 ? VERMELHA : BRANCA;
  });
}

/** Rótulos: nombres de edificio, hotel, garaje, puesto de salvamento y quioscos. Una fila por texto. */
export const NOMES = ['EDIFÍCIO MARAMBAIA', 'EDIFÍCIO YARA', 'EDIFÍCIO COSTA AZUL', 'EDIFÍCIO ITAÓCA', 'ED. PRAIA GRANDE', 'EDIFÍCIO GUARACI', 'ED. SANTA ROSA', 'VILA JUREMA', 'EDIFÍCIO PIRATINI', 'ED. BRISA MAR', 'EDIFÍCIO JANDAIA', 'EDIFÍCIO AURORA', 'HOTEL ONDURAMA', 'ED. ATALAIA', 'ED. ALVORADA', 'GARAGEM', 'POSTO 5', 'QUIOSQUE DA ONDA', 'ÁGUA DE COCO', 'GUARDA-VIDAS', 'CARDÁPIO', 'CHOPE  R$ 9', 'CAIPIRINHA  R$ 18', 'COCO GELADO  R$ 8', 'MATE E BISCOITO  R$ 10'];
export function letreiros(): THREE.Texture {
  const W = 1024, r = 64, H = r * NOMES.length, [c, x] = canvas(W, H); x.textBaseline = 'middle'; x.textAlign = 'center';
  NOMES.forEach((t, i) => { const forte = i === 12 || (i > 15 && i < 21), e = i === 16 ? 2.6 : i === 12 ? 1.9 : 1.15; x.font = forte ? '700 52px Oswald' : '600 42px "Josefin Sans"'; x.save(); x.translate(W / 2, (i + 0.5) * r + 3); x.scale(e, 1); x.fillStyle = '#fff'; x.fillText(t, 0, 0, (W * 0.95) / e); x.restore(); });
  return toTexture(c, true, false);
}
/** Rótulos de Ipanema, en lámina aparte para no mover las filas de arriba: 12 edificios, garaje, puesto, quioscos y carta. */
export const NOMES_IPA = ['EDIFÍCIO ARARIPE', 'ED. MAR DE DENTRO', 'EDIFÍCIO SAÍRA', 'EDIFÍCIO CAJUEIRO', 'ED. VENTO LESTE', 'EDIFÍCIO JACUMÃ', 'EDIFÍCIO TAMARINDO', 'ED. CASA DA DUNA', 'EDIFÍCIO ITAPOAMA', 'EDIFÍCIO SERENO', 'ED. LUA CHEIA', 'EDIFÍCIO GRAÚNA', 'GARAGEM', 'POSTO 9', 'GUARDA-VIDAS', 'QUIOSQUE MARESIA', 'AÇAÍ DO PRAIANO', 'CARDÁPIO', 'AÇAÍ NA TIGELA  R$ 22', 'SUCO DE MANGA  R$ 12', 'TAPIOCA  R$ 16', 'ÁGUA DE COCO  R$ 9'];
export function letreirosIpanema(): THREE.Texture {
  const W = 1024, r = 64, [c, x] = canvas(W, r * NOMES_IPA.length); x.textBaseline = 'middle'; x.textAlign = 'center';
  NOMES_IPA.forEach((t, i) => { const e = i === 13 ? 2.6 : 1.15; x.font = i > 12 && i < 18 ? '700 52px Oswald' : '600 42px "Josefin Sans"'; x.save(); x.translate(W / 2, (i + 0.5) * r + 3); x.scale(e, 1); x.fillStyle = '#fff'; x.fillText(t, 0, 0, (W * 0.95) / e); x.restore(); });
  return toTexture(c, true, false);
}
/** Red de vóley. */
export function rede(): THREE.Texture { const [c, x] = canvas(64); x.fillStyle = '#fff'; for (let i = 0; i < 64; i += 16) { x.fillRect(i, 0, 3, 64); x.fillRect(0, i, 64, 3); } return toTexture(c, true); }

/** Rótulos del Corcovado: placa, parada, mirador, quiosco de recuerdos y precios. */
export const NOMES_COR = ['CRISTO REDENTOR', 'ESTACIONAMENTO', 'PARADA RÁPIDA: 20 MIN', 'SIGA A PÉ ATÉ O MIRANTE', 'CAPELA', 'MIRANTE DO CORCOVADO', 'NÃO SUBA NO PARAPEITO', 'CUIDADO COM OS DEGRAUS', 'LEMBRANÇAS DO CORCOVADO', 'MINIATURA DO CRISTO  R$ 25', 'ÍMÃ DE GELADEIRA  R$ 12', 'CANGA DO RIO  R$ 45', 'CARTÃO-POSTAL  R$ 5', 'PREÇOS', 'BONÉ  R$ 35', 'ÁGUA GELADA  R$ 6'];
export function letreirosCorcovado(): THREE.Texture {
  const W = 1024, r = 64, [c, x] = canvas(W, r * NOMES_COR.length); x.textBaseline = 'middle'; x.textAlign = 'center';
  NOMES_COR.forEach((t, i) => { const e = i === 0 || i === 4 || i === 13 ? 1.7 : 1.15; x.font = i === 0 || i === 4 ? '600 46px "Josefin Sans"' : '700 42px Oswald'; x.save(); x.translate(W / 2, (i + 0.5) * r + 3); x.scale(e, 1); x.fillStyle = '#fff'; x.fillText(t, 0, 0, (W * 0.95) / e); x.restore(); });
  return toTexture(c, true, false);
}
/** Piedra jabón: mosaico de teselas triangulares de unos 9 cm, apenas más claras u oscuras unas que otras. 1,5 m por cara. */
export function sabao(): Pbr {
  const N = 512, n = 16, rng = makeRng(7320), g = tileNoise(N, 5, 5, 7321), f = tileNoise(N, 128, 2, 7322), [c, x] = canvas(N), [co, o] = canvas(N), im = x.createImageData(N, N), om = o.createImageData(N, N), h = new Float32Array(N * N), tom = Array.from({ length: n * n * 2 }, () => rng.range(0.93, 1.05));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, u = (i / N) * n, v = (j / N) * n, a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b, s = (a + b) % 2 ? p - q : p + q - 1, e = Math.min(p, 1 - p, q, 1 - q, Math.abs(s) * 0.7), t = tom[(b * n + a) * 2 + (s > 0 ? 1 : 0)], junta = clamp(e / 0.05, 0, 1), w = 226 * t * (0.86 + 0.14 * junta) * (1 + (g[k] - 0.5) * 0.24 + (f[k] - 0.5) * 0.08); im.data[k * 4] = w; im.data[k * 4 + 1] = w * 0.995; im.data[k * 4 + 2] = w * 0.96; im.data[k * 4 + 3] = 255; h[k] = 0.4 + junta * 0.25 + (t - 1) * 1.5; om.data[k * 4] = 200 + 55 * junta; om.data[k * 4 + 1] = 190 + f[k] * 30; om.data[k * 4 + 3] = 255; }
  x.putImageData(im, 0, 0); o.putImageData(om, 0, 0); return { map: toTexture(c, true), normalMap: toTexture(normalFromHeight(h, N, 0.9), false), orm: toTexture(co, false) };
}
/** Sillería de granito: hiladas de 40 cm con sillares de largo desigual y cara picada. 2,4 m por cara. */
export function cantaria(): Pbr {
  const N = 512, H = N / 6, rng = makeRng(7330), g = tileNoise(N, 8, 5, 7331), f = tileNoise(N, 128, 2, 7332), [c, x] = canvas(N), [co, o] = canvas(N), im = x.createImageData(N, N), om = o.createImageData(N, N), h = new Float32Array(N * N);
  const fiadas = Array.from({ length: 6 }, () => { const q = [rng.range(0, 60)]; while (q[q.length - 1] < N + q[0] - 190) q.push(q[q.length - 1] + rng.range(95, 185)); return { q, t: q.map(() => [rng.range(0.78, 1.06), rng.range(-0.04, 0.05)]) }; });
  for (let j = 0; j < N; j++) { const r = Math.min(5, Math.floor(j / H)), { q, t } = fiadas[r], dy = Math.min(j - r * H, (r + 1) * H - j); for (let i = 0; i < N; i++) { const k = j * N + i, X = i < q[0] ? i + N : i; let b = 0; while (b < q.length - 1 && X >= q[b + 1]) b++; const fim = b < q.length - 1 ? q[b + 1] : q[0] + N, d = Math.min(X - q[b], fim - X, dy) + (f[k] - 0.5) * 3, e = clamp(d / 5, 0, 1), v = 222 * t[b][0] * (1 + (g[k] - 0.5) * 0.5 + (f[k] - 0.5) * 0.22) * (0.5 + 0.5 * e); im.data[k * 4] = v * (1 + t[b][1]); im.data[k * 4 + 1] = v; im.data[k * 4 + 2] = v * (1 - t[b][1]); im.data[k * 4 + 3] = 255; h[k] = e * 0.5 + g[k] * 0.35 + f[k] * 0.1; om.data[k * 4] = 120 + 135 * e; om.data[k * 4 + 1] = 200 + f[k] * 40; om.data[k * 4 + 3] = 255; } }
  x.putImageData(im, 0, 0); o.putImageData(om, 0, 0); return { map: toTexture(c, true), normalMap: toTexture(normalFromHeight(h, N, 2.6), false), orm: toTexture(co, false) };
}
