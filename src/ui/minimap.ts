/** Minimapa cuadrado que gira con el jugador. El plano se dibuja una sola vez. */
import { SHOPS } from '../gameplay/shops';
import type { ShopDoor } from '../world/plan';
import { KIND_COLOR } from '../gameplay/markers';
import type { Missions } from '../gameplay/missions';
import { PLACES, REGIONS } from '../world/map';
import { biome, dune, FLOWS, mesa, POOLS } from '../world/relief';
import { toWorld, type Frame, type P } from '../world/geo';
import { NX, NZ, OX, OZ, STEP } from '../world/land';
import type { CityPlan, Rect } from '../world/plan';

/** Píxeles por metro de la ciudad y del resto del mapa. */
const FINE = 1.25, WIDE = 0.62;
interface Sheet { c: HTMLCanvasElement; ox: number; oz: number; px: number }
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** Destino marcado por el jugador, con el camino por carretera hasta él y sus metros. */
export interface Dest { x: number; z: number; pts: P[]; length: number }
/** Lo que cambia en el mapa: el jugador, sus cosas y los encargos. */
export interface MapState { x: number; z: number; heading: number; speed: number; car: { x: number; z: number } | null; inCar: boolean; home: { x: number; z: number }; shops: ShopDoor[]; missions: Missions; route: P[] | null; dest: Dest | null; police: { x: number; z: number }[] }

/** Marca redonda con su letra o dibujo. */
function mark(c: CanvasRenderingContext2D, px: number, py: number, col: string, size: number, glyph: string) {
  if (glyph === 'pin') { // chincheta: la punta señala el sitio
    const r = size * 0.72, y = py - size * 1.45; c.beginPath(); c.arc(px, y, r, Math.PI * 0.86, Math.PI * 0.14); c.lineTo(px, py); c.closePath(); c.fillStyle = col; c.fill(); c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = 'rgba(10,12,16,.9)'; c.stroke();
    c.beginPath(); c.arc(px, y, r * 0.38, 0, 7); c.fillStyle = '#12141a'; c.fill(); return;
  }
  c.beginPath(); c.arc(px, py, size, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 3; c.strokeStyle = 'rgba(10,12,16,.9)'; c.stroke();
  if (glyph) { c.fillStyle = '#12141a'; c.font = `800 ${size * 1.35}px Overpass`; c.textAlign = 'center'; c.textBaseline = 'middle'; if (glyph === '^') { c.beginPath(); c.moveTo(px, py - size * 0.5); c.lineTo(px + size * 0.5, py + size * 0.36); c.lineTo(px - size * 0.5, py + size * 0.36); c.fill(); } else if (glyph === 'o') { c.beginPath(); c.arc(px, py, size * 0.42, 0, 7); c.fill(); } else if (glyph === 'casa') { const q = size * 0.62; c.beginPath(); c.moveTo(px, py - q); c.lineTo(px + q, py); c.lineTo(px + q * 0.66, py); c.lineTo(px + q * 0.66, py + q * 0.8); c.lineTo(px - q * 0.66, py + q * 0.8); c.lineTo(px - q * 0.66, py); c.lineTo(px - q, py); c.fill(); } else c.fillText(glyph, px, py + size * 0.14); }
}
const WORKSHOP = 'T', HOME = '#b9e08a', SEA_COLOR = '#143746', DEST = '#ff7bf0';
/** Camino sobre el mapa, con borde oscuro. */
function trail(c: CanvasRenderingContext2D, q: P[], to: (x: number, z: number) => P, col: string, w: number) {
  if (q.length < 2) return; c.beginPath(); for (const [x, z] of q) c.lineTo(...to(x, z));
  c.lineJoin = c.lineCap = 'round'; c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = w * 1.7; c.stroke(); c.strokeStyle = col; c.lineWidth = w; c.stroke();
}
/** Leyenda del mapa grande: color, signo y nombre. */
const LEGEND: [string, string, string][] = [
  [hex(KIND_COLOR.delivery), '€', 'Encargo en coche'], [hex(KIND_COLOR.package), 'P', 'Paquete a pie'], [hex(KIND_COLOR.drop), 'o', 'Entrega en curso'], [hex(KIND_COLOR.garage), WORKSHOP, 'Taller'],
  [DEST, 'pin', 'Tu destino'], [HOME, 'casa', 'Casa'], ['#ffffff', 'C', 'Tu coche'], [hex(KIND_COLOR.radar), 'R', 'Radar'], [hex(KIND_COLOR.drift), 'D', 'Zona de derrapes'],
];
/** Rótulos que se ven siempre, las ciudades más grandes; los demás sitios aparecen al acercarse. */
const CITIES = PLACES.filter((q) => q.big && REGIONS.some((r) => r.cars && r.name === q.name)), TOWNS = PLACES.filter((q) => q.big && !CITIES.includes(q));

export class Minimap {
  readonly el = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private sheets: Sheet[];
  private zoom = 1;

  constructor(private p: CityPlan) {
    this.el.className = 'map'; this.el.width = this.el.height = 412;
    this.ctx = this.el.getContext('2d')!;
    this.ground = this.relief(p); this.sheets = [this.sheet(p, p.limit, WIDE), ...p.lit.map((r) => this.sheet(p, r, FINE))];
  }
  /** Relieve: arena, selva, cerrado, mesetas y dunas, a partir de la malla del terreno. */
  private relief(p: CityPlan): HTMLCanvasElement {
    const t = document.createElement('canvas'); t.width = NX; t.height = NZ; const x = t.getContext('2d')!, img = x.createImageData(NX, NZ), { h, inland } = p.land, col = [0, 0, 0], to = (r: number, g: number, b: number, k: number) => { col[0] += (r - col[0]) * k; col[1] += (g - col[1]) * k; col[2] += (b - col[2]) * k; };
    for (let i = 0; i < NX * NZ; i++) {
      const d = inland[i]; if (d < -6) continue; const X = OX + (i % NX) * STEP, Z = OZ + Math.floor(i / NX) * STEP, b = biome(X, Z), s = 1 + ((h[i] - (h[i - 1] ?? h[i])) + (h[i] - (h[i - NX] ?? h[i]))) * 0.03;
      col[0] = 74; col[1] = 78; col[2] = 46; to(98, 82, 54, b.dry); to(62, 84, 46, b.pampa); to(32, 62, 42, Math.max(b.rain, b.coast * 0.8)); to(116, 104, 92, Math.min(1, Math.max(0, h[i] - 150) / 130)); to(122, 74, 52, mesa(X, Z) * 0.8); const q = dune(X, Z); to(q.white ? 196 : 168, q.white ? 192 : 142, q.white ? 178 : 98, q.k); to(132, 118, 86, 1 - Math.max(0, Math.min(1, (d - 22) / 18)));
      img.data.set([col[0] * s, col[1] * s, col[2] * s, Math.max(0, Math.min(1, (d + 4) / 8)) * 255], i * 4);
    }
    x.putImageData(img, 0, 0); return t;
  }
  private ground: HTMLCanvasElement;
  /** Dibuja una parte del plano a una escala. */
  private sheet(p: CityPlan, L: Rect, PX: number): Sheet {
    const M = 40, ox = L.x0 - M, oz = L.z0 - M, base = document.createElement('canvas'); base.width = (L.x1 - L.x0 + 2 * M) * PX; base.height = (L.z1 - L.z0 + 2 * M) * PX;
    const c = base.getContext('2d')!;
    const X = (x: number) => (x - ox) * PX, Z = (z: number) => (z - oz) * PX, poly = (q: P[], col: string) => { c.fillStyle = col; c.beginPath(); q.forEach(([x, z], i) => (i ? c.lineTo(X(x), Z(z)) : c.moveTo(X(x), Z(z)))); c.fill(); };
    const R = (r: Rect, col: string, f?: Frame) => { const q: P[] = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]]; poly(f ? q.map(([x, z]) => toWorld(f, x, z)) : q, col); };
    const line = (q: P[], w: number, col: string) => { c.strokeStyle = col; c.lineWidth = w * PX; c.lineCap = c.lineJoin = 'round'; c.beginPath(); q.forEach(([x, z], i) => (i ? c.lineTo(X(x), Z(z)) : c.moveTo(X(x), Z(z)))); c.stroke(); };
    c.fillStyle = SEA_COLOR; c.fillRect(0, 0, base.width, base.height); c.imageSmoothingQuality = 'high';
    c.drawImage(this.ground, X(OX - STEP / 2), Z(OZ - STEP / 2), NX * STEP * PX, NZ * STEP * PX);
    // lago, río, bosque y parcelas
    const W = p.wild; c.fillStyle = 'rgba(28,58,34,.8)'; for (const t of W.pines) { c.beginPath(); c.arc(X(t.x), Z(t.z), 4.5 * PX, 0, 7); c.fill(); }
    for (const f of W.fields) R({ x0: -f.w / 2, x1: f.w / 2, z0: -f.d / 2, z1: f.d / 2 }, f.crop === 'surcos' ? '#54412e' : f.crop === 'pasto' ? '#56602f' : '#6d6236', f.f);
    const web = (n: number) => '#' + [16, 8, 0].map((k) => Math.round(((n >> k) & 255) * 0.5 + [15, 42, 52][(16 - k) / 8]).toString(16).padStart(2, '0')).join(''); for (const l of POOLS) poly(l.q, web(l.tint)); for (const f of FLOWS) for (let i = 1; i < f.pts.length; i++) line([f.pts[i - 1].p, f.pts[i].p], f.pts[i].w * 2, web(f.tint));
    for (const q of p.towns) poly(q, '#8d9096'); for (const e of [...p.net.edges].sort((a, b) => (a.deck ? 1 : 0) - (b.deck ? 1 : 0))) line(e.pts, Math.max(e.w, PX < 1 ? 11 : 0) * (e.kind === 'pista' ? 0.6 : 1), e.dead ? '#6b6e74' : e.kind === 'pista' ? '#a08a66' : e.kind === 'autopista' ? '#c9a24a' : '#8d9096');
    for (const w of p.walks) poly([w.a, w.b, w.c, w.d], '#4a4840');
    for (const b of p.blocks) poly(b.kerb, b.type === 'P' || b.isle ? '#2f5236' : b.type === 'L' ? '#5c4f74' : b.type === 'Z' ? '#57544b' : '#363a42');
    for (const g of p.greens) if (!g.path) poly(g.q, '#2f5236');
    for (const b of p.buildings) if (!p.rio.solar(...toWorld(b.f, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2))) R(b, '#24272e', b.f); for (const b of p.rio.predios) poly(b.q, '#24272e'); for (const b of p.sheds) R(b, '#2c3036', b.f); for (const b of p.houses) { R(b.body, '#24272e', b.f); if (b.pool) R(b.pool, '#2d7c8c', b.f); }
    for (const g of p.garages) R(g.building, '#1f4a66', g.f); return { c: base, ox, oz, px: PX };
  }

  draw(s: MapState) {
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
    if (s.dest) trail(c, s.dest.pts, T, DEST, 9); if (s.route) trail(c, s.route, T, '#ffe14a', 9);
    const icon = (x: number, z: number, col: string, size: number, pin: boolean, glyph: string) => {
      let [px, py] = T(x, z); const dx = px - r, dy = py - r, d = Math.max(Math.abs(dx), Math.abs(dy)), lim = r - 20;
      if (d > lim) { if (!pin) return; px = r + (dx / d) * lim; py = r + (dy / d) * lim; }
      mark(c, px, py, col, size, glyph);
    };
    for (const z of m.zones) icon(...toWorld(z.f, (z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2), hex(KIND_COLOR.drift), 12, false, 'D');
    for (const q of m.radars) icon(q.x, q.z, hex(KIND_COLOR.radar), 12, false, 'R');
    // los maletines solo se detectan de cerca: hay que buscarlos
    for (const p of m.points) {
      if (!p.active || p.kind === 'drop') continue;
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      if (p.kind === 'case') { if (d < (s.inCar ? 45 : 75)) icon(p.x, p.z, hex(KIND_COLOR.case), 10, false, p.y > 3 ? '^' : ''); } else icon(p.x, p.z, hex(KIND_COLOR[p.kind]), 13, p.kind === 'garage' ? false : d < 240, p.kind === 'garage' ? WORKSHOP : p.kind === 'package' ? (p.y > 3 ? '^' : 'P') : '€');
    }
    if (m.job) icon(m.job.target.x, m.job.target.z, hex(KIND_COLOR.drop), 15, true, 'o');
    for (const d of s.shops) if (SHOPS[d.shop] && Math.abs(d.x - s.x) + Math.abs(d.z - s.z) < 110) { const l = SHOPS[d.shop].layout; icon(d.x, d.z, l === 'farmacia' ? '#4fd08a' : l === 'bar' || l === 'comida' ? '#f0c08a' : '#d9d6cd', l === 'farmacia' ? 9 : 6, false, l === 'farmacia' ? '+' : ''); }
    icon(s.home.x, s.home.z, HOME, 13, true, 'casa');
    if (s.car) icon(s.car.x, s.car.z, '#ffffff', 13, true, 'C');
    if (s.dest) icon(s.dest.x, s.dest.z, DEST, 20, true, 'pin');
    for (const q of s.police) icon(q.x, q.z, performance.now() % 700 < 350 ? '#3f74ff' : '#ff4a3d', 10, true, '');
    const [px, py] = T(s.x, s.z);
    c.translate(px, py); c.beginPath(); c.moveTo(0, -17); c.lineTo(12, 13); c.lineTo(0, 6); c.lineTo(-12, 13); c.closePath();
    c.fillStyle = s.inCar ? '#ff4a3d' : '#35e0c0'; c.fill(); c.lineWidth = 3.5; c.strokeStyle = '#fff'; c.stroke();
    c.restore();
    // norte
    const na = Math.sin(s.heading + Math.PI), nb = -Math.cos(s.heading + Math.PI), nk = (r - 16) / Math.max(Math.abs(na), Math.abs(nb)), nx = r + na * nk, ny = r + nb * nk;
    c.fillStyle = '#fff'; c.font = '800 20px Overpass'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('N', nx, ny);
  }

  /** Mapa entero a pantalla completa, con el norte arriba. La rueda acerca, arrastrar lo mueve y un clic marca destino (`choose` lo fija y devuelve su ruta). */
  full(s: MapState, choose: (at: P | null) => Dest | null, close: () => void): HTMLElement {
    const e = document.createElement('div'), L = this.p.limit, v = { x: (L.x0 + L.x1) / 2, z: (L.z0 + L.z1) / 2, k: 0 }; e.className = 'screen atlas';
    e.innerHTML = `<canvas></canvas><div class="foot"><div class="key">${LEGEND.map(([, , name]) => `<span><canvas width="48" height="48"></canvas>${name}</span>`).join('')}</div><small>Clic para marcar destino o quitarlo. Rueda para acercar, arrastra para mover</small><button class="btn">Volver (M)</button></div>`;
    e.querySelectorAll<HTMLCanvasElement>('.key canvas').forEach((q, i) => mark(q.getContext('2d')!, 24, LEGEND[i][1] === 'pin' ? 43 : 24, LEGEND[i][0], 19, LEGEND[i][1]));
    e.querySelector('button')!.onclick = close;
    const el = e.querySelector('canvas')!, c = el.getContext('2d')!; const spots: P[] = []; let w = 1, h = 1, dpr = 1, due = false;
    const fit = () => Math.min(w / (L.x1 - L.x0), h / (L.z1 - L.z0)), ask = () => { if (!due) { due = true; requestAnimationFrame(() => { due = false; paint(); }); } };
    const paint = () => {
      const k = v.k = Math.min(3, Math.max(fit(), v.k)), clamp = (a: number, lo: number, hi: number, half: number) => (hi - lo < 2 * half ? (lo + hi) / 2 : Math.min(hi - half, Math.max(lo + half, a))); v.x = clamp(v.x, L.x0, L.x1, w / 2 / k); v.z = clamp(v.z, L.z0, L.z1, h / 2 / k);
      const X = (x: number) => w / 2 + (x - v.x) * k, Z = (z: number) => h / 2 + (z - v.z) * k, near = k > 0.5;
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = SEA_COLOR; c.fillRect(0, 0, w, h); c.imageSmoothingQuality = 'high';
      // de lejos basta la hoja general, que lleva las carreteras más gruesas
      for (const q of near ? this.sheets : this.sheets.slice(0, 1)) c.drawImage(q.c, X(q.ox), Z(q.oz), (q.c.width / q.px) * k, (q.c.height / q.px) * k);
      const to = (x: number, z: number): P => [X(x), Z(z)]; if (s.dest) trail(c, s.dest.pts, to, DEST, 4.5); if (s.route) trail(c, s.route, to, '#ffe14a', 4.5); spots.length = 0;
      const m = s.missions, size = near ? 12 : 9, icon = (x: number, z: number, col: string, r: number, glyph: string) => { mark(c, X(x), Z(z), col, r, glyph); if (glyph) spots.push([x, z]); };
      for (const z of m.zones) icon(...toWorld(z.f, (z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2), hex(KIND_COLOR.drift), size - 1, 'D');
      for (const q of m.radars) icon(q.x, q.z, hex(KIND_COLOR.radar), size - 1, 'R');
      // los maletines no salen: hay que buscarlos
      for (const q of m.points) if (q.active && q.kind !== 'drop' && q.kind !== 'case') icon(q.x, q.z, hex(KIND_COLOR[q.kind]), size, q.kind === 'garage' ? WORKSHOP : q.kind === 'package' ? 'P' : '€');
      icon(s.home.x, s.home.z, HOME, size + 1, 'casa'); if (s.car) icon(s.car.x, s.car.z, '#ffffff', size + 1, 'C');
      for (const q of s.police) icon(q.x, q.z, '#3f74ff', 7, ''); if (m.job) icon(m.job.target.x, m.job.target.z, hex(KIND_COLOR.drop), size + 3, 'o');
      // rótulos, sin que se pisen
      const used: [number, number, number, number][] = s.dest ? [[X(s.dest.x), Z(s.dest.z) - 12, 12, 16]] : [], label = (name: string, x: number, z: number, px: number) => { c.font = `800 ${px}px Overpass`; const a = c.measureText(name).width / 2 + 5, b = px * 0.6, u = X(x), t = Z(z); if (used.some((q) => Math.abs(q[0] - u) < q[2] + a && Math.abs(q[1] - t) < q[3] + b)) return; used.push([u, t, a, b]); c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = 'rgba(10,12,16,.85)'; c.strokeText(name, u, t); c.fillStyle = '#f3f0e8'; c.fillText(name, u, t); };
      c.textAlign = 'center'; c.textBaseline = 'middle'; if (!near) for (const q of CITIES) label(q.name, q.x, q.z, 24);
      for (const q of near ? PLACES : TOWNS) label(q.name, q.x, q.z - (near ? 0 : 19 / k), near ? 17 : 14); // algo por encima, para no tapar las marcas
      if (s.dest) { mark(c, X(s.dest.x), Z(s.dest.z), DEST, 17, 'pin'); const km = s.dest.length / 1000, t = km < 1 ? `${Math.round(km * 100) * 10} m` : `${km.toFixed(1).replace('.', ',')} km`; c.font = '800 15px Overpass'; c.textAlign = 'left'; c.lineWidth = 4; c.strokeStyle = 'rgba(10,12,16,.85)'; c.strokeText(t, X(s.dest.x) + 17, Z(s.dest.z) - 22); c.fillStyle = DEST; c.fillText(t, X(s.dest.x) + 17, Z(s.dest.z) - 22); }
      // el jugador, encima de todo
      c.save(); c.translate(X(s.x), Z(s.z)); c.rotate(Math.PI - s.heading); c.beginPath(); c.moveTo(0, -15); c.lineTo(11, 12); c.lineTo(0, 6); c.lineTo(-11, 12); c.closePath(); c.fillStyle = s.inCar ? '#ff4a3d' : '#35e0c0'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#fff'; c.stroke(); c.restore();
    };
    let moved = 0;
    el.onpointerdown = (q) => { moved = 0; el.setPointerCapture(q.pointerId); };
    // un clic sin arrastrar marca el destino, ajustado al signo que haya debajo; sobre la chincheta, lo quita
    el.onpointerup = (q) => {
      if (moved > 5 || q.button) return; const wx = v.x + (q.offsetX - w / 2) / v.k, wz = v.z + (q.offsetY - h / 2) / v.k, d = s.dest, near = (x: number, z: number, up = 0) => Math.hypot((x - wx) * v.k, (z - wz) * v.k - up);
      if (d && near(d.x, d.z, 14) < 18) s.dest = choose(null); else { const hit = spots.reduce<P | null>((a, b) => (near(...b) < (a ? near(...a) : 13) ? b : a), null); s.dest = choose(hit ?? [wx, wz]); } ask();
    };
    el.onpointermove = (q) => { if (!el.hasPointerCapture(q.pointerId) || (moved += Math.abs(q.movementX) + Math.abs(q.movementY)) <= 5) return; v.x -= q.movementX / v.k; v.z -= q.movementY / v.k; ask(); };
    el.onwheel = (q) => { q.preventDefault(); const k = Math.min(3, Math.max(fit(), v.k * Math.exp(-q.deltaY * (q.deltaMode ? 0.05 : 0.0016)))), a = q.offsetX - w / 2, b = q.offsetY - h / 2; v.x += a / v.k - a / k; v.z += b / v.k - b / k; v.k = k; ask(); };
    new ResizeObserver(() => { w = el.clientWidth; h = el.clientHeight; dpr = Math.min(2, devicePixelRatio); el.width = w * dpr; el.height = h * dpr; paint(); }).observe(el);
    return e;
  }
}
