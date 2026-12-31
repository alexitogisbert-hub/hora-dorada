/** Minimapa cuadrado que gira con el jugador. El plano se dibuja una sola vez. */
import { SHOPS } from '../gameplay/shops';
import type { ShopDoor } from '../world/plan';
import { KIND_COLOR } from '../gameplay/markers';
import type { Missions } from '../gameplay/missions';
import type { P2 } from '../gameplay/route';
import type { CityPlan } from '../world/plan';

const PX = 1.6;
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

export class Minimap {
  readonly el = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private base = document.createElement('canvas');
  private ox: number; private oz: number;
  private zoom = 1;

  constructor(p: CityPlan) {
    this.el.className = 'map'; this.el.width = this.el.height = 412;
    this.ctx = this.el.getContext('2d')!;
    const L = p.limit, M = 40; this.ox = L.x0 - M; this.oz = L.z0 - M;
    this.base.width = (L.x1 - L.x0 + 2 * M) * PX; this.base.height = (L.z1 - L.z0 + 2 * M) * PX;
    const c = this.base.getContext('2d')!;
    const R = (r: { x0: number; z0: number; x1: number; z1: number }, col: string) => { c.fillStyle = col; c.fillRect((r.x0 - this.ox) * PX, (r.z0 - this.oz) * PX, (r.x1 - r.x0) * PX, (r.z1 - r.z0) * PX); };
    c.fillStyle = '#1b1e24'; c.fillRect(0, 0, this.base.width, this.base.height);
    R({ x0: this.ox, x1: p.seaX, z0: this.oz, z1: L.z1 + M }, '#143746');
    R({ x0: p.seaX, x1: p.bounds.x0, z0: L.z0, z1: L.z1 }, '#4a4840');
    R(p.bounds, '#8d9096');
    for (const b of p.blocks) R(b, b.type === 'P' ? '#2f5236' : b.type === 'L' ? '#5c4f74' : b.type === 'Z' ? '#57544b' : '#363a42');
    for (const b of p.buildings) if (!b.ring) R(b, '#24272e');
    R(p.garage.building, '#1f4a66');
  }

  draw(s: { x: number; z: number; heading: number; speed: number; car: { x: number; z: number } | null; inCar: boolean; home: { x: number; z: number }; shops: ShopDoor[]; missions: Missions; route: P2[] | null; police: { x: number; z: number }[] }) {
    const c = this.ctx, W = this.el.width, r = W / 2, m = s.missions;
    const target = s.inCar ? 1.55 - Math.min(0.6, s.speed / 90) : 2.7;
    this.zoom += (target - this.zoom) * 0.08;
    const k = this.zoom, cos = Math.cos(s.heading + Math.PI), sin = Math.sin(s.heading + Math.PI);
    // girar el mundo para que «adelante» quede arriba
    const T = (x: number, z: number): P2 => { const dx = (x - s.x) * k, dz = (z - s.z) * k; return [r + dx * cos - dz * sin, r + 34 + dx * sin + dz * cos]; };
    c.save();
    c.beginPath(); c.rect(0, 0, W, W); c.clip();
    c.fillStyle = '#1b1e24'; c.fillRect(0, 0, W, W);
    c.save();
    c.translate(r, r + 34); c.transform(cos, sin, -sin, cos, 0, 0); c.scale(k / PX, k / PX);
    c.drawImage(this.base, -(s.x - this.ox) * PX, -(s.z - this.oz) * PX);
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
    for (const z of m.zones) icon((z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2, hex(KIND_COLOR.drift), 12, false, 'D');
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
