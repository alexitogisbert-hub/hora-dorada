/** Texturas procedurales dibujadas en canvas: color + normales + (vidrio, rugosidad, metal). */
import * as THREE from 'three';
import { clamp, makeRng, type Rng } from '../core/util';
import { Style } from './plan';

export interface Pbr { map: THREE.Texture; normalMap: THREE.Texture; orm: THREE.Texture }
let ANISO = 8;
export const setAnisotropy = (n: number) => { ANISO = n; };

type Ctx = CanvasRenderingContext2D;
export function canvas(w: number, h = w): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

export function toTexture(c: HTMLCanvasElement, srgb: boolean, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = ANISO;
  return t;
}

/** Ruido de valor repetible con varias octavas, 0..1. */
export function tileNoise(size: number, freq: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = freq << o;
    const rng = makeRng(seed + o * 101);
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) g[i] = rng();
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * n, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
      const r0 = (iy % n) * n, r1 = ((iy + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
        const x0 = ix % n, x1 = (ix + 1) % n;
        const a = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * sx;
        const b = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** `rows`: alto en píxeles; si no es cuadrada, no se repite en vertical. */
export function normalFromHeight(h: Float32Array, size: number, strength: number, rows = size): HTMLCanvasElement {
  const [c, ctx] = canvas(size, rows);
  const img = ctx.createImageData(size, rows);
  const d = img.data, m = size - 1;
  for (let y = 0; y < rows; y++) {
    const yu = ((y - 1 + rows) % rows) * size, yd = ((y + 1) % rows) * size, y0 = y * size;
    for (let x = 0; x < size; x++) {
      const dx = (h[y0 + ((x - 1) & m)] - h[y0 + ((x + 1) & m)]) * strength;
      const dy = (h[yd + x] - h[yu + x]) * strength;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y0 + x) * 4;
      d[i] = (dx * l * 0.5 + 0.5) * 255;
      d[i + 1] = (dy * l * 0.5 + 0.5) * 255;
      d[i + 2] = (l * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Oclusión de cavidades: compara cada punto con la media de su entorno (0 = hundido, 1 = despejado). */
export function cavity(h: Float32Array, size: number, radius: number, strength: number): Float32Array {
  const m = size - 1, tmp = new Float32Array(h.length), out = new Float32Array(h.length), n = radius * 2 + 1;
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? tmp : h, dst = pass ? out : tmp, at = pass ? (a: number, b: number) => a * size + b : (a: number, b: number) => b * size + a;
    for (let line = 0; line < size; line++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += src[at(k & m, line)];
      for (let k = 0; k < size; k++) { dst[at(k, line)] = sum / n; sum += src[at((k + radius + 1) & m, line)] - src[at((k - radius) & m, line)]; }
    }
  }
  for (let i = 0; i < h.length; i++) out[i] = clamp(1 - Math.max(0, out[i] - h[i]) * strength, 0, 1);
  return out;
}
/** Escribe la oclusión en el canal R del mapa ORM. */
export function bakeAO(ctx: Ctx, size: number, ao: Float32Array) {
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < ao.length; i++) img.data[i * 4] = ao[i] * 255;
  ctx.putImageData(img, 0, 0);
}

export const readHeight = (ctx: Ctx, size: number, rows = size) => {
  const d = ctx.getImageData(0, 0, size, rows).data;
  const h = new Float32Array(size * rows);
  for (let i = 0; i < h.length; i++) h[i] = d[i * 4] / 255;
  return h;
};

export const normalOf = (ctx: Ctx, size: number, strength: number, rows = size) => normalFromHeight(readHeight(ctx, size, rows), size, strength, rows);

/** Multiplica el color de un canvas por un campo de ruido. */
export function modulate(ctx: Ctx, size: number, fields: [Float32Array, number][]) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    let k = 1;
    for (const [f, a] of fields) k *= 1 + (f[i] - 0.5) * 2 * a;
    d[i * 4] *= k; d[i * 4 + 1] *= k; d[i * 4 + 2] *= k;
  }
  ctx.putImageData(img, 0, 0);
}

// ---------------------------------------------------------------- suelo

/** Aglomerado: áridos sueltos de varios tamaños asomando en el betún. Las grietas y los parches van aparte, como decals. */
export function asphalt(): Pbr {
  const N = 1024, rng = makeRng(11), big = tileNoise(N, 5, 4, 1), fine = tileNoise(N, 256, 2, 5);
  const h = new Float32Array(N * N), v = new Float32Array(N * N), rough = new Float32Array(N * N), m = N - 1;
  for (let i = 0; i < N * N; i++) { h[i] = fine[i] * 0.35 + big[i] * 0.1; v[i] = 64 + (fine[i] - 0.5) * 26 + (big[i] - 0.5) * 12; rough[i] = 226 + (big[i] - 0.5) * 40; }
  for (let k = 0; k < 80000; k++) {
    const x = rng() * N, y = rng() * N, r = 0.9 + rng() * rng() * 2.9, q = 0.6 + rng() * 0.75, t = 52 + rng() * 44, R = Math.ceil(r), shine = rng() * 55, flat = 0.35 + rng() * 0.3;
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
      const d = (a * a * q + (b * b) / q) / (r * r); if (d > 1) continue; const i = ((y + b) & m) * N + ((x + a) & m), top = flat + (1 - d) * 0.3;
      if (top > h[i]) { h[i] = top; v[i] = t + (fine[i] - 0.5) * 14; rough[i] = 205 - shine; }
    }
  }
  const [c, ctx] = canvas(N), [co, octx] = canvas(N), img = ctx.createImageData(N, N), orm = octx.createImageData(N, N), ao = cavity(h, N, 4, 1.5);
  for (let i = 0; i < N * N; i++) {
    img.data[i * 4] = v[i] * 1.02; img.data[i * 4 + 1] = v[i]; img.data[i * 4 + 2] = v[i] * 0.97; img.data[i * 4 + 3] = 255;
    orm.data[i * 4] = ao[i] * 255; orm.data[i * 4 + 1] = clamp(rough[i], 0, 255); orm.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); octx.putImageData(orm, 0, 0);
  return { map: toTexture(c, true), normalMap: toTexture(normalFromHeight(h, N, 1.5), false), orm: toTexture(co, false) };
}

export function paving(): Pbr {
  const N = 1024, cells = 8, s = N / cells;
  const rng = makeRng(21);
  const [c, ctx] = canvas(N), [ch, hctx] = canvas(N), [co, octx] = canvas(N);
  hctx.fillStyle = '#585858'; hctx.fillRect(0, 0, N, N);
  ctx.fillStyle = '#5f5a52'; ctx.fillRect(0, 0, N, N);
  octx.fillStyle = 'rgb(0,210,0)'; octx.fillRect(0, 0, N, N);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const off = j % 2 ? s / 2 : 0;
    const v = rng.range(125, 141), w = rng.range(-4, 6);
    ctx.fillStyle = `rgb(${v + w + 4},${v + w},${v - 5})`;
    const hh = rng.range(170, 205) | 0;
    hctx.fillStyle = `rgb(${hh},${hh},${hh})`;
    octx.fillStyle = `rgb(0,${rng.range(165, 215) | 0},0)`;
    // cantos gastados: cada losa pierde un poco de esquina y de filo
    const q = Array.from({ length: 4 }, () => rng.range(1, 6)), g = Array.from({ length: 4 }, () => rng.range(1.2, 2.3));
    for (const ox of [0, -N]) {
      const X = i * s + off + ox + g[0], Y = j * s + g[1], W = s - g[0] - g[2], H = s - g[1] - g[3];
      for (const c of [ctx, hctx, octx]) { c.beginPath(); c.roundRect(X, Y, W, H, q); c.fill(); }
    }
  }
  const grime = tileNoise(N, 5, 5, 31), fine = tileNoise(N, 256, 1, 32), pit = tileNoise(N, 128, 2, 33);
  modulate(ctx, N, [[grime, 0.2], [fine, 0.14], [pit, 0.12]]);
  const h = readHeight(hctx, N);
  for (let i = 0; i < h.length; i++) h[i] += (fine[i] - 0.5) * 0.12;
  bakeAO(octx, N, cavity(h, N, 7, 1.6));
  void ch;
  return { map: toTexture(c, true), normalMap: toTexture(normalFromHeight(h, N, 2.2), false), orm: toTexture(co, false) };
}

export function noisySurface(N: number, base: [number, number, number], seed: number, freq: number, amt: number, bump: number, rough: number, speck = 0, occ = 1.7): Pbr {
  const rng = makeRng(seed);
  const a = tileNoise(N, freq, 5, seed), f = tileNoise(N, N / 4, 1, seed + 9);
  const [c, ctx] = canvas(N), [co, octx] = canvas(N);
  const img = ctx.createImageData(N, N);
  const h = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const sp = speck && rng() < 0.3 ? (rng() - 0.5) * speck : 0;
    const k = 1 + (a[i] - 0.5) * 2 * amt + (f[i] - 0.5) * amt + sp;
    for (let q = 0; q < 3; q++) img.data[i * 4 + q] = base[q] * k;
    img.data[i * 4 + 3] = 255;
    h[i] = a[i] * 0.5 + f[i] * 0.5 + sp * 0.6;
  }
  ctx.putImageData(img, 0, 0);
  // rugosidad que varía con el desgaste, no un valor plano
  const ao = cavity(h, N, 6, occ), orm = octx.createImageData(N, N);
  for (let i = 0; i < N * N; i++) { orm.data[i * 4] = ao[i] * 255; orm.data[i * 4 + 1] = clamp(rough + (a[i] - 0.5) * 90 - (f[i] - 0.5) * 30, 40, 255); orm.data[i * 4 + 3] = 255; }
  octx.putImageData(orm, 0, 0);
  return { map: toTexture(c, true), normalMap: toTexture(normalFromHeight(h, N, bump), false), orm: toTexture(co, false) };
}
/** Chapa pintada: pintura neutra que se tiñe por vértice, con desconchones, óxido y chorretones. */
export function paintedMetal(): Pbr {
  const N = 512, rng = makeRng(45), a = tileNoise(N, 5, 5, 45), b = tileNoise(N, 24, 3, 46), f = tileNoise(N, 128, 1, 47);
  const [c, ctx] = canvas(N), [co, octx] = canvas(N), img = ctx.createImageData(N, N), orm = octx.createImageData(N, N), h = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const wear = clamp((a[i] * 0.72 + b[i] * 0.42 - 0.66) * 9, 0, 1), rust = clamp((a[i] * 0.72 + b[i] * 0.42 - 0.63) * 6, 0, 1), k = 0.88 + (f[i] - 0.5) * 0.16 + (a[i] - 0.5) * 0.3;
    const R = [118 + b[i] * 60, 62 + b[i] * 40, 32 + b[i] * 20], P = 222 * k;
    for (let q = 0; q < 3; q++) img.data[i * 4 + q] = P + (R[q] - P) * rust * (0.55 + 0.45 * wear);
    img.data[i * 4 + 3] = 255;
    h[i] = 0.6 - wear * 0.22 + rust * (f[i] - 0.5) * 0.4 + f[i] * 0.03;
    orm.data[i * 4] = 255; orm.data[i * 4 + 1] = 105 + rust * 125 + (a[i] - 0.5) * 60; orm.data[i * 4 + 2] = 150 * (1 - rust); orm.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); octx.putImageData(orm, 0, 0);
  for (let k = 0; k < 26; k++) {
    const x = rng.range(0, N), y = rng.range(0, N * 0.7), l = rng.range(40, 150), g = ctx.createLinearGradient(0, y, 0, y + l);
    g.addColorStop(0, 'rgba(92,50,26,.5)'); g.addColorStop(1, 'rgba(92,50,26,0)'); ctx.fillStyle = g; ctx.fillRect(x, y, rng.range(1.5, 5), l);
  }
  return { map: toTexture(c, true), normalMap: toTexture(normalFromHeight(h, N, 2.4), false), orm: toTexture(co, false) };
}
export const gravelRoof = () => noisySurface(512, [104, 100, 95], 41, 6, 0.3, 2.4, 235, 0.55);
export const concrete = () => noisySurface(512, [150, 147, 141], 43, 5, 0.18, 0.55, 215, 0.05, 0.35);
export const dirtPath = () => noisySurface(512, [158, 136, 104], 47, 8, 0.22, 1.6, 235, 0.3);

export function grass(): Pbr {
  const p = noisySurface(512, [62, 84, 34], 51, 6, 0.4, 2.5, 235, 0.7);
  const c = p.map.image as HTMLCanvasElement, ctx = c.getContext('2d')!;
  const rng = makeRng(52);
  for (let i = 0; i < 9000; i++) {
    const x = rng.range(0, 512), y = rng.range(0, 512), l = rng.range(3, 8), a = rng.range(-0.8, 0.8);
    ctx.strokeStyle = `rgba(${rng.range(60, 128) | 0},${rng.range(92, 142) | 0},${rng.range(30, 56) | 0},.5)`;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l); ctx.stroke();
  }
  return p;
}

// ---------------------------------------------------------------- fachadas

const FN = 1024, FC = 128;
type Paint = { c?: string; h?: number; o?: string };

class Facade {
  albedo = canvas(FN);
  height = canvas(FN);
  orm = canvas(FN);
  constructor(public rng: Rng) {}
  rect(x: number, y: number, w: number, h: number, p: Paint) {
    if (p.c) { this.albedo[1].fillStyle = p.c; this.albedo[1].fillRect(x, y, w, h); }
    if (p.h !== undefined) { const v = Math.round(p.h * 255); this.height[1].fillStyle = `rgb(${v},${v},${v})`; this.height[1].fillRect(x, y, w, h); }
    if (p.o) { this.orm[1].fillStyle = p.o; this.orm[1].fillRect(x, y, w, h); }
  }
  /** Vidrio: R=255 marca interior mapping. */
  glass(x: number, y: number, w: number, h: number, metal = 150, col = '#4c5b66') {
    this.rect(x, y, w, h, { c: col, h: 0.18, o: `rgb(255,16,${metal})` });
    const g = this.albedo[1].createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, 'rgba(0,0,0,.45)'); g.addColorStop(0.16, 'rgba(0,0,0,0)');
    this.albedo[1].fillStyle = g; this.albedo[1].fillRect(x, y, w, h);
  }
  streak(x: number, y: number, w: number, len: number, a: number) {
    const g = this.albedo[1].createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, `rgba(28,24,20,${a})`); g.addColorStop(1, 'rgba(28,24,20,0)');
    this.albedo[1].fillStyle = g; this.albedo[1].fillRect(x, y, w, len);
  }
  done(noiseAmt: number, bump: number, seed: number): Pbr {
    const grime = tileNoise(FN, 3, 5, seed), fine = tileNoise(FN, 256, 1, seed + 3);
    modulate(this.albedo[1], FN, [[grime, noiseAmt], [fine, 0.07]]);
    const h = readHeight(this.height[1], FN);
    const o = this.orm[1].getImageData(0, 0, FN, FN).data;
    // el canal R marca el vidrio, así que la oclusión de juntas y huecos va en el color
    const ao = cavity(h, FN, 5, 1.5), img = this.albedo[1].getImageData(0, 0, FN, FN);
    for (let i = 0; i < h.length; i++) { const k = 0.45 + 0.55 * ao[i]; for (let q = 0; q < 3; q++) img.data[i * 4 + q] *= k; }
    this.albedo[1].putImageData(img, 0, 0);
    for (let i = 0; i < h.length; i++) if (o[i * 4] < 128) h[i] += (fine[i] - 0.5) * 0.05;
    return {
      map: toTexture(this.albedo[0], true),
      normalMap: toTexture(normalFromHeight(h, FN, bump), false),
      orm: toTexture(this.orm[0], false),
    };
  }
}

const cells = (fn: (x: number, y: number) => void) => {
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) fn(i * FC, j * FC);
};
const WALL = 'rgb(0,225,0)';

function brickFacade(): Pbr {
  const f = new Facade(makeRng(61));
  const r = f.rng;
  f.rect(0, 0, FN, FN, { c: '#8a8178', h: 0.42, o: WALL });
  for (let y = 0, row = 0; y < FN; y += 8, row++)
    for (let x = -8; x < FN; x += 16) {
      const v = r.range(0.78, 1.14), dark = r.chance(0.06) ? 0.62 : 1;
      f.rect(x + (row % 2 ? 8 : 0) + 0.8, y + 0.8, 14.4, 6.4, {
        c: `rgb(${(148 * v * dark) | 0},${(80 * v * dark) | 0},${(60 * v * dark) | 0})`, h: r.range(0.52, 0.6),
      });
    }
  cells((x, y) => {
    f.rect(x + 30, y + 14, 68, 13, { c: '#b9ad9a', h: 0.74, o: WALL }); // dintel
    f.rect(x + 28, y + 103, 72, 8, { c: '#c0b5a3', h: 0.85, o: WALL }); // alféizar
    f.rect(x + 34, y + 27, 60, 76, { c: '#e2ded4', h: 0.4, o: 'rgb(0,140,0)' });
    f.glass(x + 38, y + 31, 52, 32); f.glass(x + 38, y + 67, 52, 33);
    f.rect(x + 63, y + 31, 2.4, 69, { c: '#e2ded4', h: 0.36, o: 'rgb(0,140,0)' });
    f.streak(x + 30, y + 111, 68, 17, 0.35);
  });
  return f.done(0.2, 3, 62);
}

function concreteFacade(): Pbr {
  const f = new Facade(makeRng(71));
  const r = f.rng;
  f.rect(0, 0, FN, FN, { c: '#8d8a84', h: 0.6, o: WALL });
  cells((x, y) => {
    const v = r.range(134, 154) | 0;
    f.rect(x + 1, y + 1, FC - 2, FC - 2, { c: `rgb(${v},${v - 3},${v - 9})`, h: 0.62 });
    f.rect(x, y, FC, 2, { c: '#55524e', h: 0.35 }); f.rect(x, y, 2, FC, { c: '#55524e', h: 0.35 });
    for (const [a, b] of [[14, 12], [112, 12], [14, 116], [112, 116]]) f.rect(x + a, y + b, 3, 3, { c: '#5f5c57', h: 0.4 });
    f.rect(x + 16, y + 26, 96, 72, { c: '#3b3d40', h: 0.35, o: 'rgb(0,110,120)' });
    f.glass(x + 19, y + 29, 58, 66); f.glass(x + 80, y + 29, 29, 66);
    f.rect(x + 14, y + 98, 100, 5, { c: '#a5a29b', h: 0.8, o: WALL });
    f.streak(x + 16, y + 103, 9, 25, 0.5); f.streak(x + 102, y + 103, 9, 25, 0.5); f.streak(x + 30, y + 103, 60, 20, 0.2);
  });
  return f.done(0.26, 2.6, 72);
}

function glassFacade(): Pbr {
  const f = new Facade(makeRng(81));
  const r = f.rng;
  f.rect(0, 0, FN, FN, { c: '#2b3036', h: 0.5, o: 'rgb(0,70,200)' });
  cells((x, y) => {
    const v = r.range(-9, 9);
    f.glass(x + 3, y + 3, FC - 6, 94, 226, `rgb(${98 + v | 0},${122 + v | 0},${134 + v | 0})`);
    f.rect(x + 3, y + 99, FC - 6, 26, { c: `rgb(${58 + v | 0},${70 + v | 0},${80 + v | 0})`, h: 0.3, o: 'rgb(0,42,215)' });
    f.rect(x, y, 4, FC, { c: '#9aa3aa', h: 0.95, o: 'rgb(0,80,230)' });
    f.rect(x, y + 96, FC, 3, { c: '#8b949b', h: 0.75, o: 'rgb(0,80,230)' });
  });
  return f.done(0.06, 1.6, 82);
}

/** Qué ventanas del atlas de estuco tienen las contraventanas abiertas (fila × 8 + columna). */
export const shutterOpen: boolean[] = [];
function stuccoFacade(): Pbr {
  const f = new Facade(makeRng(91));
  const r = f.rng;
  f.rect(0, 0, FN, FN, { c: '#d9c8a8', h: 0.6, o: WALL });
  cells((x, y) => {
    f.rect(x, y + 121, FC, 5, { c: '#e6dcc6', h: 0.76 });
    f.rect(x + 36, y + 17, 56, 98, { c: '#ece4d2', h: 0.72, o: 'rgb(0,190,0)' });
    f.rect(x + 41, y + 22, 46, 92, { c: '#4d3b2a', h: 0.36, o: 'rgb(0,130,0)' });
    f.glass(x + 44, y + 25, 18.5, 86); f.glass(x + 65.5, y + 25, 18.5, 86);
    // contraventanas mallorquinas
    const open = r.chance(0.78); shutterOpen.push(open);
    const col = '#3f5a4b';
    for (const sx of open ? [x + 13, x + 92] : [x + 41, x + 64]) {
      f.rect(sx, y + 20, 23, 94, { c: col, h: 0.82, o: 'rgb(0,160,0)' });
      for (let k = 0; k < 15; k++) f.rect(sx + 3, y + 25 + k * 6, 17, 2.4, { c: '#2a3f34', h: 0.6 });
    }
    f.streak(x + 36, y + 115, 56, 13, 0.25);
  });
  return f.done(0.17, 2.2, 92);
}

function officeFacade(): Pbr {
  const f = new Facade(makeRng(101));
  f.rect(0, 0, FN, FN, { c: '#a59f95', h: 0.7, o: 'rgb(0,170,0)' });
  cells((x, y) => {
    f.rect(x, y + 22, FC, 76, { c: '#26292c', h: 0.3, o: 'rgb(0,80,180)' });
    f.glass(x + 2, y + 25, 60, 70, 205, '#5f717d'); f.glass(x + 65, y + 25, 61, 70, 205, '#5f717d');
    f.rect(x, y + 98, FC, 3, { c: '#c4beb2', h: 0.9 });
    f.rect(x, y + 110, FC, 1.6, { c: '#6b665e', h: 0.5 });
    f.streak(x + 4, y + 101, FC - 8, 22, 0.25);
  });
  return f.done(0.14, 2.4, 102);
}

function decoFacade(): Pbr {
  const f = new Facade(makeRng(111));
  f.rect(0, 0, FN, FN, { c: '#b7a588', h: 0.5, o: WALL });
  cells((x, y) => {
    for (let k = 0; k < 4; k++) f.rect(x, y + k * 32, 26, 1.6, { c: '#7f7159', h: 0.7 });
    f.rect(x, y, 13, FC, { c: '#c6b596', h: 0.92, o: WALL }); f.rect(x + 115, y, 13, FC, { c: '#c6b596', h: 0.92, o: WALL });
    f.rect(x + 26, y, 76, FC, { c: '#85745a', h: 0.38, o: WALL });
    f.rect(x + 31, y + 12, 66, 82, { c: '#2c2a28', h: 0.28, o: 'rgb(0,90,150)' });
    f.glass(x + 34, y + 15, 29, 76); f.glass(x + 66, y + 15, 28, 76);
    // antepecho con chevrones
    for (let k = 0; k < 6; k++) f.rect(x + 32 + k * 11, y + 100 + (k % 2) * 5, 8, 18, { c: '#c9a968', h: 0.66, o: 'rgb(0,110,90)' });
    f.streak(x + 26, y + 118, 76, 10, 0.3);
  });
  return f.done(0.2, 2.8, 112);
}

export const facadeTexture = (s: Style): Pbr =>
  [brickFacade, concreteFacade, glassFacade, stuccoFacade, officeFacade, decoFacade][s]();

// ---------------------------------------------------------------- comercios y rótulos

/** Banderolas: palabra, color de la luz, fondo y si es un cajón de luz (en vez de tubo de neón). */
export const SIGNS: [string, string, string, boolean][] = [
  ['HOTEL', '#ff4b3e', '#1b1a1c', false], ['PARKING', '#3f7fd6', '#1c4f9c', true], ['HOSTAL', '#f4efe2', '#7a1d1a', true], ['BINGO', '#ffb347', '#1b1a1c', false],
  ['TABACOS', '#ffd23f', '#6b2417', true], ['CINE', '#ffe2ad', '#1b1a1c', false], ['FARMACIA', '#35c56f', '#f0f3ef', true], ['PIZZERÍA', '#ff6a4d', '#1b1a1c', false],
];
/** Atlas de 8 banderolas verticales (columnas). */
export function neonSigns(): { map: THREE.Texture; emissiveMap: THREE.Texture } {
  const [c, x] = canvas(1024, 512), [ce, e] = canvas(1024, 512);
  e.fillStyle = '#000'; e.fillRect(0, 0, 1024, 512);
  SIGNS.forEach(([word, col, bg, box], k) => {
    const X = k * 128, step = 452 / word.length;
    x.fillStyle = bg; x.fillRect(X, 0, 128, 512);
    if (box) { e.fillStyle = bg; e.globalAlpha = 0.3; e.fillRect(X + 8, 8, 112, 496); e.globalAlpha = 1; x.strokeStyle = '#2a2b2d'; x.lineWidth = 12; x.strokeRect(X + 4, 4, 120, 504); }
    for (const q of [x, e]) {
      q.save(); q.textAlign = 'center'; q.textBaseline = 'middle';
      q.font = `400 ${Math.min(96, step * 1.12)}px "Bebas Neue"`; q.fillStyle = col; if (q === e && box) q.globalAlpha = 0.45;
      if (q === e && !box) { q.shadowColor = col; q.shadowBlur = 14; }
      [...word].forEach((l, i) => { const y = 33 + step * (i + 0.5); if (box) q.fillText(l, X + 64, y); else { q.strokeStyle = col; q.lineWidth = 3.4; q.strokeText(l, X + 64, y); if (q === x) { q.globalAlpha = 0.25; q.fillText(l, X + 64, y); q.globalAlpha = 1; } } });
      q.restore();
    }
  });
  return { map: toTexture(c, true, false), emissiveMap: toTexture(ce, true, false) };
}

export function textSign(text: string, col: string, bg: string, w = 1024, h = 192): { map: THREE.Texture; emissiveMap: THREE.Texture } {
  const make = (glow: boolean) => {
    const [c, x] = canvas(w, h);
    x.fillStyle = glow ? '#000' : bg; x.fillRect(0, 0, w, h);
    x.font = `800 ${h * 0.6}px Overpass`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = col; x.shadowColor = col; x.shadowBlur = glow ? 8 : 0;
    x.fillText(text, w / 2, h / 2 + h * 0.04, w * 0.94);
    return toTexture(c, true, false);
  };
  return { map: make(false), emissiveMap: make(true) };
}

/** Cartel de las marquesinas. */
export function adPanel(): THREE.Texture {
  const [c, x] = canvas(256, 448);
  x.fillStyle = '#e8dfc9'; x.fillRect(0, 0, 256, 448); x.fillStyle = '#b5402a'; x.fillRect(0, 0, 256, 268);
  // velero recortado en papel
  x.fillStyle = '#f2e8d2'; x.beginPath(); x.moveTo(134, 48); x.lineTo(134, 196); x.lineTo(212, 196); x.fill(); x.fillStyle = '#1f3f57'; x.beginPath(); x.moveTo(124, 72); x.lineTo(124, 196); x.lineTo(60, 196); x.fill();
  x.beginPath(); x.moveTo(44, 208); x.lineTo(222, 208); x.lineTo(196, 236); x.lineTo(72, 236); x.fill(); x.fillStyle = '#e8dfc9'; for (let k = 0; k < 9; k++) { x.beginPath(); x.arc(k * 32, 268, 16, Math.PI, 0); x.fill(); }
  x.fillStyle = '#1f3f57'; x.font = '400 58px "Bebas Neue"'; x.fillText('PELOURINHO', 20, 338); x.font = '600 17px Overpass'; x.fillText('Festa de Iemanjá', 20, 366); x.fillText('2 de fevereiro', 20, 388);
  x.font = '400 13px Overpass'; x.fillText('Concejalía de Fiestas', 20, 428);
  return toTexture(c, true, false);
}

// ---------------------------------------------------------------- vegetación, partículas y utilidades

/** Ramilletes de hojas en cuatro casillas: ancha, lustrosa, plumosa y flor lila. Nacen abajo y crecen hacia arriba. */
export function leafAtlas(): THREE.Texture {
  const N = 512, [c, x] = canvas(N * 2), rng = makeRng(131); x.lineCap = 'round';
  const shade = (rgb: [number, number, number], v: number) => `rgb(${(rgb[0] * v) | 0},${(rgb[1] * v) | 0},${(rgb[2] * v) | 0})`;
  const at = (px: number, py: number, a: number, fn: () => void) => { x.save(); x.translate(px, py); x.rotate(a); fn(); x.restore(); };
  // hoja hacia -y desde el origen, con una mitad más clara y su nervio
  const blade = (l: number, w: number, rgb: [number, number, number], v: number, lobed = false) => {
    const half = (s: number) => { x.fillStyle = shade(rgb, v * (s > 0 ? 1.14 : 0.9)); x.beginPath(); x.moveTo(0, 0); if (lobed) { x.lineTo(s * w * 0.5, -l * 0.12); x.lineTo(s * w, -l * 0.34); x.lineTo(s * w * 0.62, -l * 0.46); x.lineTo(s * w * 0.74, -l * 0.74); x.lineTo(s * w * 0.3, -l * 0.72); x.lineTo(0, -l); } else { x.quadraticCurveTo(s * w, -l * 0.42, 0, -l); } x.fill(); };
    half(-1); half(1); x.strokeStyle = shade([rgb[0] * 1.5, rgb[1] * 1.3, rgb[2] * 1.3], v); x.lineWidth = 1.6; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -l * 0.9); x.stroke();
  };
  const sprig = (cx: number, cy: number, wood: string, twigs: number, put: (px: number, py: number, a: number, t: number) => void) => {
    x.save(); x.beginPath(); x.rect(cx + 4, cy + 4, N - 8, N - 8); x.clip();
    const X = cx + N / 2, Y = cy + N - 4, list: [number, number, number, number][] = [[X, Y, 0, 430]]; for (let i = 0; i < twigs; i++) { const t = 0.1 + (0.72 * i) / twigs; list.push([X + Math.sin(t * 5) * 10, Y - t * 430, (i % 2 ? 1 : -1) * rng.range(0.6, 1.05), (1 - t * 0.62) * rng.range(200, 255)]); }
    for (const [a, b, r, l] of list) { x.strokeStyle = wood; x.lineWidth = l > 400 ? 8 : 4.5; x.beginPath(); x.moveTo(a, b); x.lineTo(a + Math.sin(r) * l, b - Math.cos(r) * l); x.stroke(); }
    for (const [a, b, r, l] of list) { const n = Math.round(l / 17); for (let i = 2; i <= n; i++) { const t = i / n; put(a + Math.sin(r) * l * t, b - Math.cos(r) * l * t, r + (i === n ? 0 : (i % 2 ? 1 : -1) * rng.range(0.55, 1.25)), t); } }
    x.restore();
  };
  sprig(0, 0, '#6a5a3c', 9, (a, b, r, t) => at(a, b, r, () => blade(rng.range(44, 68) * (1.1 - t * 0.3), rng.range(19, 28), [90, 122, 50], rng.range(0.66, 1.3), true)));
  sprig(N, 0, '#4f4632', 12, (a, b, r) => at(a, b, r, () => blade(rng.range(44, 64), rng.range(18, 26), [62, 96, 44], rng.range(0.6, 1.45))));
  sprig(0, N, '#6b5a40', 9, (a, b, r, t) => at(a, b, r, () => { const l = rng.range(62, 96) * (1.1 - t * 0.3), v = rng.range(0.7, 1.3); for (let i = 1; i < 11; i++) for (const s of [-1, 1]) { x.save(); x.translate(0, (-l * i) / 11); x.rotate(s * 1.05); blade(17 * (1.15 - i / 16), 4.5, [106, 132, 58], v * rng.range(0.85, 1.15)); x.restore(); } }));
  sprig(N, N, '#6b5a40', 8, (a, b, r) => at(a, b, r, () => { for (let i = 0; i < 4; i++) { x.save(); x.rotate(rng.range(-0.9, 0.9)); x.translate(0, -rng.range(4, 34)); blade(rng.range(22, 34), rng.range(11, 16), [150, 116, 186], rng.range(0.75, 1.3)); x.restore(); } }));
  x.fillStyle = '#fff'; x.fillRect(0, 0, 22, 22); // punto macizo para los troncos lejanos
  return bleed(c, [82, 104, 48]);
}
/** Corteza con grietas verticales y placas; el tono lo pone el color de cada vértice. */
export function bark(): { map: THREE.Texture; normalMap: THREE.Texture } {
  const N = 512, big = tileNoise(N, 4, 3, 301), fine = tileNoise(N, 16, 3, 302), warp = tileNoise(N, 3, 2, 303), h = new Float32Array(N * N), [c, x] = canvas(N), img = x.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const w = (warp[j * N + i] - 0.5) * 70, sx = (((i + w) * 5) % N + N) % N | 0, r = Math.abs(big[j * N + sx] - 0.5) * 2, r2 = Math.abs(fine[((j >> 1) * N + ((i * 2) % N)) | 0] - 0.5) * 2, v = clamp(Math.min(r * 2.6, 1) * 0.75 + Math.min(r2 * 2, 1) * 0.25, 0, 1), k = j * N + i; h[k] = v;
    const l = 84 + v * 52 + (fine[k] - 0.5) * 50 + (big[k] - 0.5) * 30; img.data[k * 4] = l * 1.06; img.data[k * 4 + 1] = l * 0.95; img.data[k * 4 + 2] = l * 0.82; img.data[k * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0); return { map: toTexture(c, true), normalMap: toTexture(normalFromHeight(h, N, 2.6), false) };
}

/** Rellena el color bajo el alfa para que los mipmaps no saquen bordes negros. */
function bleed(c: HTMLCanvasElement, rgb: [number, number, number]) {
  const x = c.getContext('2d')!, img = x.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 12) { d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 1; }
  x.putImageData(img, 0, 0);
  return toTexture(c, true, false);
}

/** Arriba, hoja pinnada a lo largo de u; abajo a la izquierda, abanico que nace en el centro del borde inferior. */
export function palmFrond(): THREE.Texture {
  const N = 1024, [c, x] = canvas(N), rng = makeRng(141); x.lineCap = 'round';
  const strap = (x0: number, y0: number, x1: number, y1: number, bx: number, by: number, w: number, col: string) => { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w, ny = (dx / l) * w, mx = (x0 + x1) / 2 + bx, my = (y0 + y1) / 2 + by; x.fillStyle = col; x.beginPath(); x.moveTo(x0 - nx * 0.5, y0 - ny * 0.5); x.quadraticCurveTo(mx - nx, my - ny, x1, y1); x.quadraticCurveTo(mx + nx, my + ny, x0 + nx * 0.5, y0 + ny * 0.5); x.fill(); };
  const green = (v: number) => `rgb(${(88 * v) | 0},${(112 * v) | 0},${(48 * v) | 0})`;
  for (let i = 0; i < 74; i++) { const t = i / 74, px = 70 + t * 930; for (const s of [-1, 1]) { const l = (236 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.2)) ** 0.7 + 14) * rng.range(0.84, 1.04), a = rng.range(0.42, 0.68) + t * 0.25; if (rng.chance(0.035)) continue; strap(px, 256, Math.min(1020, px + l * a), 256 + s * l * Math.sqrt(1 - a * a * 0.6), l * 0.1, -s * l * 0.07, 6.6 * (1 - t * 0.35), green(rng.range(0.66, 1.28))); } }
  strap(0, 256, 1016, 256, 0, 0, 7, '#98934e');
  for (let i = 0; i < 46; i++) { const a = -2.75 + (i / 45) * 5.5 * 1, l = 250 * (0.86 + 0.14 * Math.cos(a)) * rng.range(0.9, 1), px = 256, py = 1018 - 215; strap(px, py, px + Math.sin(a) * l, Math.min(1019, py - Math.cos(a) * l), rng.range(-6, 6), 0, 10, green(rng.range(0.72, 1.25))); }
  strap(256, 1024, 256, 790, 0, 0, 7, '#8f8c4c');
  return bleed(c, [80, 100, 42]);
}

export function grassBlades(): THREE.Texture {
  const [c, x] = canvas(256, 128), rng = makeRng(151);
  for (let i = 0; i < 90; i++) {
    const px = rng.range(8, 248), h = rng.range(48, 120), lean = rng.range(-22, 22), v = rng.range(0.7, 1.25);
    x.fillStyle = `rgb(${(92 * v) | 0},${(118 * v) | 0},${(46 * v) | 0})`;
    x.beginPath(); x.moveTo(px - 3, 128); x.quadraticCurveTo(px + lean * 0.3, 128 - h * 0.6, px + lean, 128 - h); x.quadraticCurveTo(px + lean * 0.4 + 4, 128 - h * 0.5, px + 3, 128); x.fill();
  }
  return bleed(c, [82, 104, 40]);
}

export function softDot(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,.35)'): THREE.Texture {
  const [c, x] = canvas(128);
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner); g.addColorStop(0.35, mid); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return toTexture(c, true, false);
}

export function smokePuff(): THREE.Texture {
  const N = 128, [c, x] = canvas(N), n = tileNoise(N, 4, 4, 161), img = x.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const px = (i % N) / N - 0.5, py = Math.floor(i / N) / N - 0.5, r = Math.hypot(px, py) * 2;
    const a = clamp(1 - r - (n[i] - 0.45) * 0.9, 0, 1) * clamp((1 - r) * 3, 0, 1);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 215 + n[i] * 40;
    img.data[i * 4 + 3] = a * 255;
  }
  x.putImageData(img, 0, 0);
  return toTexture(c, true, false);
}

/** Pintura vial gastada (alfa con desconchones). */
export function wornPaint(): THREE.Texture {
  const N = 512, [c, x] = canvas(N), a = tileNoise(N, 12, 4, 171), f = tileNoise(N, 128, 1, 172), img = x.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const v = 205 + (f[i] - 0.5) * 40;
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v - 6;
    img.data[i * 4 + 3] = clamp(0.95 - Math.max(0, a[i] * 0.75 + f[i] * 0.4 - 0.62) * 4.2, 0.08, 0.95) * 255;
  }
  x.putImageData(img, 0, 0);
  return toTexture(c, true);
}

export function noiseRGB(): THREE.Texture {
  const N = 256, a = tileNoise(N, 4, 5, 181), b = tileNoise(N, 4, 5, 182), d = tileNoise(N, 8, 4, 183);
  const data = new Uint8Array(N * N * 4);
  const norm = (f: Float32Array) => { let lo = 1, hi = 0; for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return (v: number) => ((v - lo) / (hi - lo)) * 255; };
  const na = norm(a), nb = norm(b), nd = norm(d);
  for (let i = 0; i < N * N; i++) { data[i * 4] = na(a[i]); data[i * 4 + 1] = nb(b[i]); data[i * 4 + 2] = nd(d[i]); data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Rama de pino: agujas a los dos lados de un tallo que cae. */
export function pineBranch(): THREE.Texture {
  const [c, x] = canvas(1024, 512), rng = makeRng(161); x.lineCap = 'round'; x.scale(2, 2);
  const twig = (x0: number, y0: number, a: number, len: number, w: number) => {
    const n = Math.round(len / 2.1), ex = x0 + Math.cos(a) * len, ey = y0 + Math.sin(a) * len; x.strokeStyle = '#5b4632'; x.lineWidth = w; x.beginPath(); x.moveTo(x0, y0); x.lineTo(ex, ey); x.stroke();
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) { const t = i / n, l = rng.range(17, 30) * (1 - t * 0.35), b = a + s * rng.range(0.5, 1), v = rng.range(0.7, 1.35); x.strokeStyle = `rgb(${(58 * v) | 0},${(88 * v) | 0},${(48 * v) | 0})`; x.lineWidth = 1.15; x.beginPath(); x.moveTo(x0 + (ex - x0) * t, y0 + (ey - y0) * t); x.lineTo(x0 + (ex - x0) * t + Math.cos(b) * l, y0 + (ey - y0) * t + Math.sin(b) * l); x.stroke(); }
  };
  for (let k = 0; k < 11; k++) for (const s of [-1, 1]) { const t = k / 11; twig(20 + t * 440, 128, s * rng.range(0.62, 0.95), 118 * (1 - t * 0.72), 3); } twig(6, 128, 0, 480, 7);
  return bleed(c, [50, 76, 42]);
}
/** Hilera de cultivo vista de lado. */
export function cropRow(kind: 'trigo' | 'girasol' | 'vid' | 'junco'): THREE.Texture {
  const [c, x] = canvas(512, 256), rng = makeRng(kind.length * 31 + kind.charCodeAt(0)); x.lineCap = 'round';
  const leaf = (px: number, py: number, a: number, l: number, col: string) => { x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = col; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * 0.5, -l * 0.42, l, 0); x.quadraticCurveTo(l * 0.5, l * 0.42, 0, 0); x.fill(); x.restore(); };
  if (kind === 'trigo') for (let i = 0; i < 230; i++) { const px = rng.range(2, 510), h = rng.range(150, 235), lean = rng.range(-20, 20), v = rng.range(0.75, 1.2); x.strokeStyle = `rgb(${(186 * v) | 0},${(152 * v) | 0},${(82 * v) | 0})`; x.lineWidth = 2.2; x.beginPath(); x.moveTo(px, 256); x.quadraticCurveTo(px, 256 - h * 0.6, px + lean, 256 - h); x.stroke(); x.lineWidth = 6.5; x.beginPath(); x.moveTo(px + lean, 256 - h); x.lineTo(px + lean * 1.4, 256 - h - 17); x.stroke(); }
  else if (kind === 'junco') for (let i = 0; i < 90; i++) { const px = rng.range(60, 450), h = rng.range(120, 245), lean = rng.range(-60, 60), v = rng.range(0.7, 1.25); x.strokeStyle = `rgb(${(104 * v) | 0},${(116 * v) | 0},${(58 * v) | 0})`; x.lineWidth = 4; x.beginPath(); x.moveTo(px * 0.6 + 100, 256); x.quadraticCurveTo(px * 0.6 + 100, 256 - h * 0.6, px * 0.6 + 100 + lean, 256 - h); x.stroke(); if (i % 5 === 0) { x.strokeStyle = '#6a4a2c'; x.lineWidth = 9; x.beginPath(); x.moveTo(px * 0.6 + 100 + lean, 256 - h); x.lineTo(px * 0.6 + 100 + lean * 1.1, 236 - h); x.stroke(); } }
  else if (kind === 'girasol') for (let i = 0; i < 7; i++) { const px = 38 + i * 72 + rng.range(-9, 9), top = rng.range(34, 74); x.strokeStyle = '#5e7a34'; x.lineWidth = 7; x.beginPath(); x.moveTo(px, 256); x.lineTo(px, top); x.stroke(); for (let k = 0; k < 7; k++) leaf(px, 236 - k * 23, (k % 2 ? 0.35 : Math.PI - 0.35) + rng.range(-0.3, 0.3), rng.range(38, 54), `rgb(${rng.range(70, 96) | 0},${rng.range(100, 132) | 0},46)`); for (let k = 0; k < 18; k++) leaf(px, top, (k / 18) * 6.28, 32, k % 2 ? '#f0b41e' : '#d9940f'); x.fillStyle = '#4a2e16'; x.beginPath(); x.arc(px, top, 13, 0, 7); x.fill(); }
  else { x.strokeStyle = '#6b5138'; x.lineWidth = 10; for (const px of [128, 384]) { x.beginPath(); x.moveTo(px, 256); x.quadraticCurveTo(px + 14, 200, px, 140); x.stroke(); } x.strokeStyle = '#8a8a86'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 118); x.lineTo(512, 118); x.stroke(); for (let i = 0; i < 210; i++) { const v = rng.range(0.7, 1.3); leaf(rng.range(0, 500), rng.range(34, 172), rng.range(0, 6.28), rng.range(26, 44), `rgb(${(88 * v) | 0},${(116 * v) | 0},${(46 * v) | 0})`); } }
  return bleed(c, kind === 'trigo' ? [176, 142, 76] : [84, 108, 46]);
}
/** Tierra labrada: surcos a lo largo de u. */
export function furrows(): THREE.Texture {
  const [c, x] = canvas(256), rng = makeRng(171); x.fillStyle = '#7d5f42'; x.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 4; k++) { const g = x.createLinearGradient(0, k * 64, 0, k * 64 + 64); g.addColorStop(0, 'rgba(40,26,14,.6)'); g.addColorStop(0.5, 'rgba(190,150,104,.45)'); g.addColorStop(1, 'rgba(40,26,14,.6)'); x.fillStyle = g; x.fillRect(0, k * 64, 256, 64); }
  for (let i = 0; i < 2600; i++) { const v = rng.range(0, 1); x.fillStyle = v > 0.5 ? 'rgba(206,170,124,.35)' : 'rgba(46,30,18,.35)'; x.fillRect(rng.range(0, 256), rng.range(0, 256), rng.range(2, 6), rng.range(1, 4)); }
  return toTexture(c, true);
}
/** Señal de carretera: azul en autopista, blanca en las demás. */
export function roadSign(text: string, sub: string, big: boolean): THREE.Texture {
  const [c, x] = canvas(512, big ? 220 : 200), H = c.height, bg = big ? '#15519b' : '#f2f1ec', fg = big ? '#ffffff' : '#16181a'; x.fillStyle = fg; x.fillRect(0, 0, 512, H); x.fillStyle = bg; x.fillRect(7, 7, 498, H - 14);
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; let px = 76; x.font = `600 ${px}px "Overpass", Arial, sans-serif`; while (x.measureText(text).width > 460) x.font = `600 ${(px -= 3)}px "Overpass", Arial, sans-serif`; x.fillText(text, 256, H * 0.38); x.font = `400 40px "Overpass", Arial, sans-serif`; x.fillText(sub, 256, H * 0.74);
  return toTexture(c, true, false);
}
