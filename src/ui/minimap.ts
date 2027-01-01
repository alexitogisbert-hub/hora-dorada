/** Minimapa cuadrado que gira con el jugador. El plano se dibuja una sola vez. */
import { SHOPS } from '../gameplay/shops';
import type { ShopDoor } from '../world/plan';
import { KIND_COLOR } from '../gameplay/markers';
import type { Missions } from '../gameplay/missions';
import { LAKE, onCove } from '../world/map';
import { lakeRim, river } from '../world/relief';
import { toWorld, type Frame, type P } from '../world/geo';
import { NX, NZ, OX, OZ, STEP } from '../world/land';
import type { CityPlan, Rect } from '../world/plan';

/** Píxeles por metro de la ciudad y del resto de la isla. */
const FINE = 1.25, WIDE = 0.62;
interface Sheet { c: HTMLCanvasElement; ox: number; oz: number; px: number }
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

export class Minimap {
  readonly el = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private sheets: Sheet[];
  private zoom = 1;

  constructor(p: CityPlan) {
    this.el.className = 'map'; this.el.width = this.el.height = 412;
    this.ctx = this.el.getContext('2d')!;
    this.sheets = [this.sheet(p, p.limit, WIDE), ...p.lit.map((r) => this.sheet(p, r, FINE))];
  }
  /** Dibuja una parte del plano a una escala. */
  private sheet(p: CityPlan, L: Rect, PX: number): Sheet {
    const M = 40, ox = L.x0 - M, oz = L.z0 - M, base = document.createElement('canvas'); base.width = (L.x1 - L.x0 + 2 * M) * PX; base.height = (L.z1 - L.z0 + 2 * M) * PX;
    const c = base.getContext('2d')!;
    const X = (x: number) => (x - ox) * PX, Z = (z: number) => (z - oz) * PX, poly = (q: P[], col: string) => { c.fillStyle = col; c.beginPath(); q.forEach(([x, z], i) => (i ? c.lineTo(X(x), Z(z)) : c.moveTo(X(x), Z(z)))); c.fill(); };
    const R = (r: Rect, col: string, f?: Frame) => { const q: P[] = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]]; poly(f ? q.map(([x, z]) => toWorld(f, x, z)) : q, col); };
    const line = (q: P[], w: number, col: string) => { c.strokeStyle = col; c.lineWidth = w * PX; c.lineCap = c.lineJoin = 'round'; c.beginPath(); q.forEach(([x, z], i) => (i ? c.lineTo(X(x), Z(z)) : c.moveTo(X(x), Z(z)))); c.stroke(); };
    c.fillStyle = '#143746'; c.fillRect(0, 0, base.width, base.height);
    // relieve: arena, campo y monte, a partir de la malla del terreno
    const t = document.createElement('canvas'); t.width = NX; t.height = NZ; const x = t.getContext('2d')!, img = x.createImageData(NX, NZ), { h, inland } = p.land;
    for (let i = 0; i < NX * NZ; i++) { const d = inland[i], k = Math.min(1, Math.max(0, h[i]) / 120), s = 1 + ((h[i] - (h[i - 1] ?? h[i])) + (h[i] - (h[i - NX] ?? h[i]))) * 0.025, m = onCove(OX + (i % NX) * STEP, OZ + Math.floor(i / NX) * STEP) ? 0 : Math.max(0, Math.min(1, (d - 26) / 20)); img.data.set([(118 + (44 + 34 * k - 118) * m) * s, (104 + (64 + 16 * k - 104) * m) * s, (76 + (48 + 14 * k - 76) * m) * s, Math.max(0, Math.min(1, (d + 4) / 8)) * 255], i * 4); }
    x.putImageData(img, 0, 0); c.imageSmoothingQuality = 'high'; c.drawImage(t, X(OX - STEP / 2), Z(OZ - STEP / 2), NX * STEP * PX, NZ * STEP * PX);
    // lago, río, bosque y parcelas
    const W = p.wild; c.fillStyle = 'rgba(28,58,34,.8)'; for (const t of W.pines) { c.beginPath(); c.arc(X(t.x), Z(t.z), 4.5 * PX, 0, 7); c.fill(); }
    for (const f of W.fields) R({ x0: -f.w / 2, x1: f.w / 2, z0: -f.d / 2, z1: f.d / 2 }, f.crop === 'surcos' ? '#54412e' : f.crop === 'pasto' ? '#56602f' : '#6d6236', f.f);
    const N = 60, lake: P[] = Array.from({ length: N }, (_, i) => { const a = (i / N) * 6.28319, k = lakeRim(a); return [LAKE.x + Math.cos(a) * LAKE.rx * k, LAKE.z + Math.sin(a) * LAKE.rz * k]; }); poly(lake, '#1d5266'); for (let i = 1; i < river.length; i++) line([river[i - 1].p, river[i].p], river[i].w * 2, '#1d5266');
    for (const q of p.towns) poly(q, '#8d9096'); for (const e of [...p.net.edges].sort((a, b) => (a.deck ? 1 : 0) - (b.deck ? 1 : 0))) line(e.pts, Math.max(e.w, PX < 1 ? 11 : 0) * (e.kind === 'pista' ? 0.6 : 1), e.dead ? '#6b6e74' : e.kind === 'pista' ? '#a08a66' : e.kind === 'autopista' ? '#c9a24a' : '#8d9096');
    for (const w of p.walks) poly([w.a, w.b, w.c, w.d], '#4a4840');
    for (const b of p.blocks) poly(b.kerb, b.type === 'P' || b.isle ? '#2f5236' : b.type === 'L' ? '#5c4f74' : b.type === 'Z' ? '#57544b' : '#363a42');
    for (const g of p.greens) if (!g.path) poly(g.q, '#2f5236');
    for (const b of p.buildings) R(b, '#24272e', b.f); for (const b of p.sheds) R(b, '#2c3036', b.f); for (const b of p.houses) { R(b.body, '#24272e', b.f); if (b.pool) R(b.pool, '#2d7c8c', b.f); }
    R(p.garage.building, '#1f4a66'); return { c: base, ox, oz, px: PX };
  }

  draw(s: { x: number; z: number; heading: number; speed: number; car: { x: number; z: number } | null; inCar: boolean; home: { x: number; z: number }; shops: ShopDoor[]; missions: Missions; route: P[] | null; police: { x: number; z: number }[] }) {
    const c = this.ctx, W = this.el.width, r = W / 2, m = s.missions;
    const target = s.inCar ? 1.55 - Math.min(0.6, s.speed / 90) : 2.7;
    this.zoom += (target - this.zoom) * 0.08;
    const k = this.zoom, cos = Math.cos(s.heading + Math.PI), sin = Math.sin(s.heading + Math.PI);
    // girar el mundo para que «adelante» quede arriba
    const T = (x: number, z: number): P => { const dx = (x - s.x) * k, dz = (z - s.z) * k; return [r + dx * cos - dz * sin, r + 34 + dx * sin + dz * cos]; };
    c.save();
    c.beginPath(); c.rect(0, 0, W, W); c.clip();
    c.fillStyle = '#1b1e24'; c.fillRect(0, 0, W, W);
    c.save();
    c.translate(r, r + 34); c.transform(cos, sin, -sin, cos, 0, 0); for (const h of this.sheets) c.drawImage(h.c, (h.ox - s.x) * k, (h.oz - s.z) * k, (h.c.width / h.px) * k, (h.c.height / h.px) * k);
    c.restore();
    if (s.route && s.route.length > 1) {
      c.beginPath(); s.route.forEach(([x, z], i) => { const q = T(x, z); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); });
      c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 15; c.stroke(); c.strokeStyle = '#ffe14a'; c.lineWidth = 9; c.stroke();
    }
    const icon = (x: number, z: number, col: string, size: number, pin: boolean, glyph: string) => {
      let [px, py] = T(x, z); const dx = px - r, dy = py - r, d = Math.max(Math.abs(dx), Math.abs(dy)), lim = r - 20;
      if (d > lim) { if (!pin) return; px = r + (dx / d) * lim; py = r + (dy / d) * lim; }
      c.beginPath(); c.arc(px, py, size, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 3; c.strokeStyle = 'rgba(10,12,16,.9)'; c.stroke();
      if (glyph) { c.fillStyle = '#12141a'; c.font = `800 ${size * 1.35}px Overpass`; c.textAlign = 'center'; c.textBaseline = 'middle'; if (glyph === '^') { c.beginPath(); c.moveTo(px, py - size * 0.5); c.lineTo(px + size * 0.5, py + size * 0.36); c.lineTo(px - size * 0.5, py + size * 0.36); c.fill(); } else if (glyph === 'o') { c.beginPath(); c.arc(px, py, size * 0.42, 0, 7); c.fill(); } else if (glyph === 'casa') { const q = size * 0.62; c.beginPath(); c.moveTo(px, py - q); c.lineTo(px + q, py); c.lineTo(px + q * 0.66, py); c.lineTo(px + q * 0.66, py + q * 0.8); c.lineTo(px - q * 0.66, py + q * 0.8); c.lineTo(px - q * 0.66, py); c.lineTo(px - q, py); c.fill(); } else c.fillText(glyph, px, py + size * 0.14); }
    };
    for (const z of m.zones) icon(...toWorld(z.f, (z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2), hex(KIND_COLOR.drift), 12, false, 'D');
    for (const q of m.radars) icon(q.x, q.z, hex(KIND_COLOR.radar), 12, false, 'R');
    // los maletines solo se detectan de cerca: hay que buscarlos
    for (const p of m.points) {
      if (!p.active || p.kind === 'drop') continue;
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      if (p.kind === 'case') { if (d < (s.inCar ? 45 : 75)) icon(p.x, p.z, hex(KIND_COLOR.case), 10, false, p.y > 3 ? '^' : ''); } else icon(p.x, p.z, hex(KIND_COLOR[p.kind]), 13, p.kind === 'garage' ? false : d < 240, p.kind === 'garage' ? 'T' : p.kind === 'package' ? (p.y > 3 ? '^' : 'P') : '€');
    }
    if (m.job) icon(m.job.target.x, m.job.target.z, hex(KIND_COLOR.drop), 15, true, 'o');
    for (const d of s.shops) if (SHOPS[d.shop] && Math.abs(d.x - s.x) + Math.abs(d.z - s.z) < 110) { const l = SHOPS[d.shop].layout; icon(d.x, d.z, l === 'farmacia' ? '#4fd08a' : l === 'bar' || l === 'comida' ? '#f0c08a' : '#d9d6cd', l === 'farmacia' ? 9 : 6, false, l === 'farmacia' ? '+' : ''); }
    icon(s.home.x, s.home.z, '#b9e08a', 13, true, 'casa');
    if (s.car) icon(s.car.x, s.car.z, '#ffffff', 13, true, 'C');
    for (const q of s.police) icon(q.x, q.z, performance.now() % 700 < 350 ? '#3f74ff' : '#ff4a3d', 10, true, '');
    const [px, py] = T(s.x, s.z);
    c.translate(px, py); c.beginPath(); c.moveTo(0, -17); c.lineTo(12, 13); c.lineTo(0, 6); c.lineTo(-12, 13); c.closePath();
    c.fillStyle = s.inCar ? '#ff4a3d' : '#35e0c0'; c.fill(); c.lineWidth = 3.5; c.strokeStyle = '#fff'; c.stroke();
    c.restore();
    // norte
    const na = Math.sin(s.heading + Math.PI), nb = -Math.cos(s.heading + Math.PI), nk = (r - 16) / Math.max(Math.abs(na), Math.abs(nb)), nx = r + na * nk, ny = r + nb * nk;
    c.fillStyle = '#fff'; c.font = '800 20px Overpass'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('N', nx, ny);
  }
}
