/**
 * Decals de desgaste: aceite, parches de asfalto, grietas, alcantarillas, frenazos, óxido, chorretones y pintadas.
 * Un solo atlas PBR (color+alfa, normales, ORM) y una malla por sector.
 */
import * as THREE from 'three';
import { makeRng } from '../core/util';
import type { Batcher } from './batch';
import { CURB, SHOP_H, Style, type CityPlan } from './plan';
import { walls } from './alleys';
import { canvas, toTexture, tileNoise, normalOf, type Pbr } from './textures';

const N = 2048, C = 512, PAD = 10;
export const enum D { Oil, Crack, Patch, Skid, Manhole, Drain, Litter, Stain, Leak, Rust, Grime, TagA, TagB, Poster, Moss, Chips }

type Ctx = CanvasRenderingContext2D;
/** Dibuja las 16 celdas; hp = relieve (gris medio = plano), op = ORM. */
export function decalAtlas(): Pbr {
  const [c, x] = canvas(N), [, hx] = canvas(N), [co, ox] = canvas(N), rng = makeRng(501), n = tileNoise(C, 6, 5, 502), f = tileNoise(C, 64, 2, 503);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, N, N); ox.fillStyle = 'rgb(255,190,0)'; ox.fillRect(0, 0, N, N);
  const cell = (k: D, draw: () => void) => {
    for (const q of [x, hx, ox]) { q.save(); q.translate((k % 4) * C, Math.floor(k / 4) * C); q.beginPath(); q.rect(PAD, PAD, C - PAD * 2, C - PAD * 2); q.clip(); }
    draw();
    for (const q of [x, hx, ox]) q.restore();
  };
  /** Rompe el alfa de la celda con ruido y desvanece los bordes. */
  const erode = (k: D, amt: number, edge = 0.16) => {
    const X = (k % 4) * C, Y = Math.floor(k / 4) * C, img = x.getImageData(X, Y, C, C), d = img.data;
    for (let i = 0; i < C * C; i++) {
      const u = (i % C) / C, v = Math.floor(i / C) / C, e = edge ? Math.min(1, Math.min(u, v, 1 - u, 1 - v) / edge) : 1;
      d[i * 4 + 3] *= Math.max(0, Math.min(1, (e - (1 - e) * n[i]) * (1 - amt + amt * 2 * Math.max(0, n[i] * 1.5 + f[i] * 0.5 - 0.62))));
    }
    x.putImageData(img, X, Y);
  };
  const blob = (q: Ctx, px: number, py: number, r: number, col: string, soft = 0.4) => {
    const g = q.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, col); g.addColorStop(1 - soft, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
    q.fillStyle = g; q.fillRect(px - r, py - r, r * 2, r * 2);
  };
  const crack = (px: number, py: number, a: number, len: number, w: number) => {
    for (let s = 0; s < len; s++) {
      a += rng.range(-0.5, 0.5); const nx = px + Math.cos(a) * 11, ny = py + Math.sin(a) * 11;
      for (const [q, col, lw] of [[x, 'rgba(12,12,13,.9)', w], [hx, '#101010', w * 1.4], [ox, 'rgb(40,240,0)', w * 1.5]] as const) { q.strokeStyle = col; q.lineWidth = lw; q.beginPath(); q.moveTo(px, py); q.lineTo(nx, ny); q.stroke(); }
      px = nx; py = ny; if (w > 1.2 && rng.chance(0.13)) crack(px, py, a + rng.range(-1.3, 1.3), len * 0.45 | 0, w * 0.62);
    }
  };
  cell(D.Oil, () => {
    for (let k = 0; k < 26; k++) { const a = rng.range(0, 6.28), r = rng.range(0, 120), s = rng.range(16, 75) * (1 - r / 220); blob(x, 256 + Math.cos(a) * r, 256 + Math.sin(a) * r, s, `rgba(9,8,8,${rng.range(0.25, 0.6).toFixed(2)})`, 0.65); }
    for (let k = 0; k < 24; k++) { const a = rng.range(0, 6.28), r = rng.range(90, 215); blob(x, 256 + Math.cos(a) * r, 256 + Math.sin(a) * r, rng.range(3, 11), 'rgba(9,8,8,.7)', 0.3); }
    ox.fillStyle = 'rgb(255,58,0)'; ox.fillRect(0, 0, C, C);
  }); erode(D.Oil, 0.35, 0.1);
  cell(D.Crack, () => { for (let k = 0; k < 6; k++) crack(256 + rng.range(-60, 60), 256 + rng.range(-60, 60), (k / 6) * 6.28, 17, rng.range(2, 3.6)); }); erode(D.Crack, 0.1, 0.12);
  cell(D.Patch, () => {
    x.fillStyle = 'rgba(33,33,35,.96)'; x.fillRect(24, 24, 464, 464); hx.fillStyle = '#9a9a9a'; hx.fillRect(24, 24, 464, 464); ox.fillStyle = 'rgb(255,215,0)'; ox.fillRect(24, 24, 464, 464);
    for (let k = 0; k < 9000; k++) { const px = rng.range(28, 484), py = rng.range(28, 484), v = rng.range(24, 62) | 0; x.fillStyle = `rgba(${v},${v},${v + 1},.8)`; x.fillRect(px, py, 2, 2); hx.fillStyle = rng.chance(0.5) ? '#a6a6a6' : '#8e8e8e'; hx.fillRect(px, py, 2, 2); }
    for (const [q, col] of [[x, 'rgba(10,10,11,1)'], [ox, 'rgb(255,85,0)']] as const) { q.strokeStyle = col; q.lineWidth = 10; q.lineJoin = 'round'; q.strokeRect(24, 24, 464, 464); }
  });
  cell(D.Skid, () => { for (const o of [150, 330]) for (let k = 0; k < 16; k++) { x.fillStyle = `rgba(10,10,11,${rng.range(0.14, 0.36).toFixed(2)})`; x.fillRect(o + rng.range(-3, 30), rng.range(-40, 90), rng.range(5, 13), rng.range(330, 512)); } }); erode(D.Skid, 0.3, 0.2);
  cell(D.Manhole, () => {
    const disc = (q: Ctx, r: number, col: string) => { q.fillStyle = col; q.beginPath(); q.arc(256, 256, r, 0, 6.2832); q.fill(); };
    disc(x, 236, 'rgba(40,39,38,1)'); disc(x, 214, 'rgba(12,12,12,1)'); disc(x, 208, 'rgba(74,70,66,1)');
    disc(hx, 236, '#8c8c8c'); disc(hx, 214, '#202020'); disc(hx, 208, '#7c7c7c'); disc(ox, 236, 'rgb(255,190,0)'); disc(ox, 208, 'rgb(255,112,225)');
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const px = 256 + i * 29 + (j & 1) * 14, py = 256 + j * 29; if (Math.hypot(px - 256, py - 256) > 184) continue; for (const [q, col] of [[x, 'rgba(98,93,87,1)'], [hx, '#c4c4c4']] as const) { q.fillStyle = col; q.fillRect(px - 9, py - 4, 18, 8); q.fillRect(px - 4, py - 9, 8, 18); } }
    for (const a of [0.4, 3.54]) for (const [q, col] of [[x, 'rgba(6,6,6,1)'], [hx, '#000']] as const) { q.fillStyle = col; q.beginPath(); q.arc(256 + Math.cos(a) * 150, 256 + Math.sin(a) * 150, 13, 0, 6.3); q.fill(); }
  });
  cell(D.Drain, () => {
    for (const [q, a, b, e] of [[x, 'rgba(58,55,52,1)', 'rgba(5,5,6,1)', 0], [hx, '#a0a0a0', '#000', 0], [ox, 'rgb(255,130,215)', 'rgb(20,240,0)', 0]] as const) { void e; q.fillStyle = a; q.fillRect(20, 130, 472, 252); q.fillStyle = b; for (let k = 0; k < 13; k++) q.fillRect(44 + k * 33.5, 158, 19, 196); q.fillStyle = a; q.fillRect(20, 248, 472, 16); }
  });
  cell(D.Litter, () => { for (let k = 0; k < 330; k++) { const a = rng.range(0, 6.28), r = Math.sqrt(rng()) * 225, l = rng.range(5, 12), v = rng.range(0.6, 1.2); x.save(); x.translate(256 + Math.cos(a) * r, 256 + Math.sin(a) * r); x.rotate(rng.range(0, 6.28)); x.fillStyle = `rgba(${rng.pick(['132,92,34', '104,72,30', '92,96,36', '150,112,40']).split(',').map((q) => (+q * v) | 0)},.95)`; x.beginPath(); x.ellipse(0, 0, l, l * 0.45, 0, 0, 6.3); x.fill(); x.restore(); } });
  cell(D.Stain, () => { for (let k = 0; k < 16; k++) blob(x, rng.range(110, 400), rng.range(110, 400), rng.range(40, 120), `rgba(24,21,18,${rng.range(0.12, 0.3).toFixed(2)})`, 0.5); for (let k = 0; k < 60; k++) blob(x, rng.range(40, 470), rng.range(40, 470), rng.range(3, 6), 'rgba(18,17,17,.75)', 0.2); }); erode(D.Stain, 0.5, 0.2);
  const streaks = (count: number, col: (a: string) => string, w: [number, number]) => { for (let k = 0; k < count; k++) { const px = rng.range(24, 480), l = rng.range(120, 480), g = x.createLinearGradient(0, 0, 0, l); g.addColorStop(0, col(rng.range(0.3, 0.75).toFixed(2))); g.addColorStop(0.35, col('0.28')); g.addColorStop(1, col('0')); x.fillStyle = g; x.fillRect(px, 0, rng.range(...w), l); } };
  cell(D.Leak, () => { streaks(46, (a) => `rgba(20,18,16,${a})`, [3, 22]); ox.fillStyle = 'rgb(255,150,0)'; ox.fillRect(0, 0, C, C); }); erode(D.Leak, 0.3, 0.04);
  cell(D.Rust, () => { streaks(30, (a) => `rgba(112,52,20,${a})`, [3, 16]); }); erode(D.Rust, 0.35, 0.04);
  cell(D.Grime, () => { const g = x.createLinearGradient(0, 0, 0, C); g.addColorStop(0, 'rgba(30,26,21,0)'); g.addColorStop(0.55, 'rgba(30,26,21,.36)'); g.addColorStop(1, 'rgba(22,19,16,.85)'); x.fillStyle = g; x.fillRect(0, 0, C, C); }); erode(D.Grime, 0.75, 0);
  const tag = (k: D, word: string, a: string, b: string) => { cell(k, () => {
    for (let q = 0; q < 14; q++) blob(x, rng.range(80, 430), rng.range(170, 350), rng.range(50, 90), `rgba(${b},.32)`, 0.7);
    x.save(); x.translate(256, 262); x.rotate(-0.09); x.transform(1, 0, -0.18, 1, 0, 0); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'italic 900 190px Impact, "Arial Black", sans-serif'; x.lineJoin = 'round';
    x.lineWidth = 40; x.strokeStyle = 'rgba(12,12,16,.95)'; x.strokeText(word, 0, 0, 430); x.lineWidth = 18; x.strokeStyle = `rgba(${b},1)`; x.strokeText(word, 0, 0, 430); x.fillStyle = `rgba(${a},1)`; x.fillText(word, 0, 0, 430); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillText(word, -4, -7, 422); x.restore();
    for (let q = 0; q < 9; q++) { x.fillStyle = `rgba(${b},.8)`; x.fillRect(rng.range(90, 420), 330, 4, rng.range(20, 110)); }
    ox.fillStyle = 'rgb(255,120,0)'; ox.fillRect(0, 0, C, C);
  }); erode(k, 0.22, 0.05); };
  tag(D.TagA, 'NESK', '214,206,190', '40,62,120'); tag(D.TagB, 'TORO', '188,60,44', '24,22,24');
  cell(D.Poster, () => { [['#d9cdb4', '#a5281f', 'GRAN', 'VERBENA'], ['#1c2c44', '#e8b04a', 'CINE', 'DE VERANO'], ['#b8452a', '#f1e4c8', 'FERIA', 'DEL MAR']].forEach(([bg, ink, t1, t2], k) => {
    const px = 26 + k * 156, py = 70 + (k % 2) * 34; x.fillStyle = bg; x.fillRect(px, py, 146, 316); hx.fillStyle = '#8c8c8c'; hx.fillRect(px, py, 146, 316); ox.fillStyle = 'rgb(255,165,0)'; ox.fillRect(px, py, 146, 316);
    x.fillStyle = ink; x.beginPath(); x.arc(px + 73, py + 190, 50, 0, 6.3); x.fill(); x.textAlign = 'center'; x.font = '900 40px Impact, sans-serif'; x.fillText(t1, px + 73, py + 60, 128); x.font = '800 24px "Trebuchet MS", sans-serif'; x.fillText(t2, px + 73, py + 96, 128); x.fillRect(px + 20, py + 262, 106, 7); x.fillRect(px + 34, py + 278, 78, 7);
  }); }); erode(D.Poster, 0.12, 0);
  cell(D.Moss, () => { for (let k = 0; k < 120; k++) blob(x, rng.range(30, 480), 500 - Math.pow(rng(), 2) * 330, rng.range(12, 52), `rgba(${rng.range(38, 62) | 0},${rng.range(52, 74) | 0},24,.28)`, 0.7); }); erode(D.Moss, 0.7, 0.03);
  cell(D.Chips, () => { for (let k = 0; k < 7; k++) { const px = rng.range(110, 400), py = rng.range(110, 400), r = rng.range(24, 78); for (const [q, col] of [[x, 'rgba(118,78,58,1)'], [hx, '#3c3c3c'], [ox, 'rgb(170,235,0)']] as const) { q.fillStyle = col; q.beginPath(); for (let a = 0; a < 11; a++) { const rr = r * (0.7 + ((a * 37 + k * 11) % 10) / 22); q.lineTo(px + Math.cos((a / 11) * 6.28) * rr, py + Math.sin((a / 11) * 6.28) * rr); } q.fill(); } } for (let k = 0; k < 3; k++) crack(rng.range(150, 360), rng.range(150, 360), rng.range(0, 6.28), 14, 2); }); erode(D.Chips, 0.05, 0.08);

  // color bajo el alfa nulo: sin esto los mipmaps sacan halos negros
  const img = x.getImageData(0, 0, N, N), d = img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 6) { d[i] = 42; d[i + 1] = 38; d[i + 2] = 34; d[i + 3] = 1; }
  x.putImageData(img, 0, 0);
  return { map: toTexture(c, true, false), normalMap: toTexture(normalOf(hx, N, 2.2), false, false), orm: toTexture(co, false, false) };
}

const E = PAD / N;
const uvOf = (k: D): [number, number, number, number] => { const u = (k % 4) / 4, v = 0.75 - Math.floor(k / 4) / 4; return [u + E, v + E, u + 0.25 - E, v + 0.25 - E]; };

export function placeDecals(p: CityPlan, B: Batcher) {
  const rng = makeRng(77), W = (k = 1) => new THREE.Color(k, k, k);
  /** Decal horizontal girado; w a lo ancho, l a lo largo. */
  const floor = (k: D, x: number, z: number, w: number, l: number, a: number, y: number, shade = 1) => {
    const s = Math.sin(a), c = Math.cos(a), [u0, v0, u1, v1] = uvOf(k), P = (q: number, r: number) => [x + (c * q * w + s * r * l) / 2, y, z + (-s * q * w + c * r * l) / 2];
    B.get('decal', x, z).quad(P(-1, 1), P(1, 1), P(1, -1), P(-1, -1), [0, 1, 0], [u0, v0, u1, v0, u1, v1, u0, v1], W(shade));
  };
  /** Decal en pared (ax,az)→(bx,bz), centrado en t metros. */
  const wall = (k: D, ax: number, az: number, bx: number, bz: number, t: number, w: number, y0: number, y1: number, shade = 1) => {
    const L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, nx = -tz * 0.012, nz = tx * 0.012, [u0, v0, u1, v1] = uvOf(k), a = t - w / 2, b = t + w / 2;
    B.get('decal', (ax + bx) / 2, (az + bz) / 2).wall(ax + tx * a + nx, az + tz * a + nz, ax + tx * b + nx, az + tz * b + nz, y0, y1, u0, v0, u1, v1, W(shade));
  };
  const Y = 0.007;
  // calzadas: parches, grietas, alcantarillas en el carril y sumideros junto al bordillo
  const S = { x: 0, z: 0, hx: 0, hz: 1 };
  for (const e of p.net.edges) {
    const a = e.sa + 8, b = e.len - e.sb - 8; if (b - a < 6 || e.kind === 'barrio' && rng.chance(0.4)) continue;
    const put = (d: D, off: number, s: number, w: number, l: number, rot = 0) => { p.net.at(e, s, off, S); floor(d, S.x, S.z, w, l, Math.atan2(S.hx, S.hz) + rot, Y); };
    const half = e.w / 2 - (e.parking ? 2.7 : 0.8), k = Math.min(1.6, (b - a) / 60), many = (n: number, f: () => void) => { for (let q = 0; q < n * k; q++) f(); };
    many(3, () => put(D.Patch, rng.range(-half + 1.2, half - 1.2), rng.range(a, b), rng.range(1, 2.6), rng.range(1.4, 5.5)));
    many(4, () => put(D.Crack, rng.range(-half, half), rng.range(a, b), 3.4, rng.range(3, 5), rng.range(0, 6)));
    many(2, () => put(D.Stain, rng.range(-half, half), rng.range(a, b), rng.range(3, 5), rng.range(3, 7)));
    put(D.Manhole, (rng.chance(0.5) ? 1 : -1) * 1.9, rng.range(a, b), 0.8, 0.8, rng.range(0, 6));
    for (const d of [-1, 1]) { put(D.Drain, d * (e.w / 2 - 0.33), rng.range(a, b), 0.5, 0.62, Math.PI / 2); for (const s of [a - 2.5, b + 2.5]) if (rng.chance(0.55)) put(D.Oil, d * rng.range(1.4, 2.4), s, 1.7, 2.3, rng.range(0, 6)); }
    if (rng.chance(0.3)) put(D.Skid, (rng.chance(0.5) ? 1 : -1) * 1.9, rng.chance(0.5) ? a + 5 : b - 5, 2.3, 9);
  }
  for (const c of p.parked) if (rng.chance(0.5)) floor(D.Oil, c.x + rng.range(-0.3, 0.3), c.z + rng.range(-0.8, 0.8), 1.3, 1.6, rng.range(0, 6), p.land.ground(c.x, c.z) + Y);
  for (const z of p.driftZones) { B.frame = z.f; for (let k = 0; k < 26; k++) floor(rng.pick([D.Skid, D.Skid, D.Crack, D.Patch, D.Oil]), rng.range(z.x0 + 5, z.x1 - 5), rng.range(z.z0 + 5, z.z1 - 5), rng.range(2, 3), rng.range(3, 9), rng.range(0, 6), CURB + 0.016); }
  B.frame = null;
  // aceras: hojarasca bajo los árboles y suciedad
  for (const t of p.trees) if (Math.abs(t.y - CURB) < 0.02 && rng.chance(0.6)) floor(D.Litter, t.x + rng.range(-0.6, 0.6), t.z + rng.range(-0.6, 0.6), 3 * t.s, 3 * t.s, rng.range(0, 6), CURB + 0.03);
  for (const b of p.blocks) if (b.type !== 'D') b.kerb.forEach((v, i) => {
    const q = b.kerb[(i + 1) % b.kerb.length], L = Math.hypot(q[0] - v[0], q[1] - v[1]), tx = (q[0] - v[0]) / L, tz = (q[1] - v[1]) / L;
    for (let t = rng.range(3, 14); t < L - 3; t += rng.range(9, 20)) { const o = rng.range(1.4, Math.max(1.6, b.walk - 1.1)); floor(rng.chance(0.7) ? D.Stain : D.Crack, v[0] + tx * t + tz * o, v[1] + tz * t - tx * o, 2, 2, rng.range(0, 6), CURB + 0.006); }
  });
  // edificios: zócalo sucio, chorretones bajo cornisas y desconchones
  for (const b of p.buildings) {
    B.frame = b.f; const out = b.side;
    const F: [number, number, number, number][] = [[b.x0, b.z1, b.x1, b.z1], [b.x1, b.z0, b.x0, b.z0], [b.x1, b.z1, b.x1, b.z0], [b.x0, b.z0, b.x0, b.z1]];
    for (const [i, f] of F.entries()) { if (out[i] === 'medianera' || (!b.core && out[i] === 'patio' && i % 2)) continue; const L = Math.hypot(f[2] - f[0], f[3] - f[1]); for (let t = 2; t < L; t += 4) wall(D.Grime, ...f, Math.min(t, L - 2), 4, CURB, CURB + 0.75); }
    const T = b.tiers[b.tiers.length - 1], G: [number, number, number, number][] = [[T.x0, T.z1, T.x1, T.z1], [T.x1, T.z0, T.x0, T.z0], [T.x1, T.z1, T.x1, T.z0], [T.x0, T.z0, T.x0, T.z1]], old = b.style !== Style.Glass && b.style !== Style.Office;
    for (const [i, f] of G.entries()) { if (out[i] === 'medianera') continue; const L = Math.hypot(f[2] - f[0], f[3] - f[1]); for (let t = 3; t < L - 3; t += b.core ? rng.range(4, 9) : rng.range(7, 15)) if (rng.chance(old ? 0.75 : 0.3)) { const h = rng.range(2.5, 6); wall(rng.chance(0.8) ? D.Leak : D.Rust, ...f, t, rng.range(2.5, 4.5), Math.max(T.y0, T.y1 - 0.4 - h), T.y1 - 0.4); } if (old && b.style !== Style.Brick && T.y1 > SHOP_H + 7 && rng.chance(0.5)) { const y = rng.range(SHOP_H + 1, Math.max(SHOP_H + 2, T.y1 - 4)); if (y > T.y0) wall(D.Chips, ...f, rng.range(3, L - 3), 2.2, y, y + 2.2); } }
  }
  B.frame = null;
  // callejones: pintadas, carteles y verdín
  for (const f of walls(p, 'patio')) {
    if (!f.b.core && rng.chance(0.4)) continue;
    const L = Math.hypot(f.bx - f.ax, f.bz - f.az);
    for (let t = 3; t < L - 2.5; t += 5) { const k = rng(); if (k < 0.3) wall(rng.chance(0.5) ? D.TagA : D.TagB, f.ax, f.az, f.bx, f.bz, t, 3.2, 0.5, 2.9); else if (k < 0.5) wall(D.Poster, f.ax, f.az, f.bx, f.bz, t, 2.2, 0.8, 3.0); if (rng.chance(0.6)) wall(D.Moss, f.ax, f.az, f.bx, f.bz, t + 1, 4, CURB, 1.7); if (rng.chance(0.5)) wall(D.Leak, f.ax, f.az, f.bx, f.bz, t + 2, 3, 1.6, SHOP_H); }
  }
  const g = p.garage.building; for (const [ax, az, bx, bz] of [[g.x0, g.z0, g.x0, g.z1], [g.x1, g.z1, g.x1, g.z0], [g.x1, g.z0, g.x0, g.z0]]) { const L = Math.hypot(bx - ax, bz - az); for (let t = 4; t < L - 2; t += 7) { wall(rng.pick([D.TagA, D.TagB, D.Poster]), ax, az, bx, bz, t, 3.4, 0.6, 3.2); wall(D.Leak, ax, az, bx, bz, t + 2, 4, 3, p.garage.h - 0.5); } }
}
