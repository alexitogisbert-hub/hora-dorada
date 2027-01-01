/** Encargos, radares, zonas de derrape, maletines y taller. Lógica pura; los avisos salen por callbacks. */
import type { SaveData } from '../core/save';
import { makeRng } from '../core/util';
import { toLocal } from '../world/geo';
import { REGIONS, regionOf } from '../world/map';
import { isHilly, laneOf, type Spot } from '../world/network';
import { CURB, type CityPlan, type Strip } from '../world/plan';

export type PointKind = 'delivery' | 'package' | 'drop' | 'radar' | 'drift' | 'case' | 'garage';
export interface Point { kind: PointKind; x: number; y: number; z: number; r: number; id: number; name: string; active: boolean }

export interface Job { target: Point; time: number; total: number; pay: number; dist: number; onFoot: boolean; from: string }
export interface Radar { x: number; z: number; half: number; heading: number; name: string; cool: number; side: number }
export interface DriftZone extends Strip { name: string; score: number; inside: boolean; idle: number; cool: number }

export interface MissionEvents {
  jobStart(j: Job): void;
  jobDone(j: Job, money: number, bonus: number): void;
  jobFail(j: Job): void;
  radar(r: Radar, i: number, kmh: number, target: number, ok: boolean, record: boolean, money: number): void;
  driftEnter(z: DriftZone): void;
  driftEnd(z: DriftZone, i: number, score: number, medal: string | null, money: number, record: boolean): void;
  found(count: number, total: number, money: number, bonus: number): void;
}

export const CASES = 20;
export const CASE_PAY = 150;
export const CASE_SET = 5;
export const CASE_SET_PAY = 600;
export const MEDALS: [string, number, number][] = [['ORO', 9000, 800], ['PLATA', 4500, 380], ['BRONCE', 1800, 160]];
const START_TARGET = 120;

/** Ciudad a la que pertenece cada encargo en coche y a pie de los que hay a la vez. */
const CARS = REGIONS.flatMap((r, i) => Array<number>(r.cars).fill(i)), WALKS = REGIONS.flatMap((r, i) => Array<number>(r.walks).fill(i)), RIO = REGIONS.findIndex((r) => r.name === 'Rio de Janeiro');
type Stop = { x: number; y: number; z: number };

const CLIENTS = ['Padaria Santa Clara', 'Farmácia Ipiranga', 'Boteco do Tonho', 'Açaí da Praia', 'Churrascaria Gaúcha', 'Ótica Moderna', 'Pastelaria Yamada', 'Floricultura Amélia', 'Livraria Machado', 'Mercadinho Oliveira'];

export class Missions {
  readonly points: Point[] = [];
  readonly radars: Radar[] = [];
  readonly zones: DriftZone[];
  job: Job | null = null;
  private rng = makeRng((Date.now() & 0xffffff) | 1);
  /** Paradas y sitios de recogida a pie de cada ciudad. */
  private stops: Stop[][] = REGIONS.map(() => []);
  private packageSpots: Stop[][] = REGIONS.map(() => []);
  private prevCar = { x: 0, z: 0 };
  private grace = 0;

  constructor(private plan: CityPlan, private save: SaveData, private ev: MissionEvents) {
    // paradas: junto al bordillo, a mitad de cada tramo de calle
    const net = plan.net, S: Spot = { x: 0, z: 0, hx: 0, hz: 1 };
    for (const e of net.edges) { if (e.dead || e.oneway || isHilly(e) || e.len - e.sa - e.sb < 44) continue; const m = (e.sa + e.len - e.sb) / 2; for (const s of [-1, 1]) { net.at(e, m + s * 9, s * laneOf(e, e.lanes - 1), S); const r = regionOf(S.x, S.z); if (REGIONS[r].cars) this.stops[r].push({ x: S.x, y: 0, z: S.z }); } }

    // maletines y paquetes a pie: reparto fijo para que la partida guardada sea coherente
    const by = (k: string) => plan.footSpots.filter((f) => f.kind === k && regionOf(f.x, f.z) === RIO);
    const roofs = by('azotea'), alleys = by('callejón'), step = Math.max(1, Math.floor(alleys.length / 8));
    const cases = [...roofs.filter((_, i) => i % 3 === 0).slice(0, 8), ...alleys.filter((_, i) => i % step === 0).slice(0, 6), ...by('parque').filter((_, i) => i % 3 === 0).slice(0, 4), ...by('plaza').slice(0, 1), ...by('paseo').slice(0, 1)];
    for (const f of [...by('parque'), ...alleys]) if (cases.length < CASES && !cases.includes(f)) cases.push(f);
    cases.slice(0, CASES).forEach((f, id) => this.points.push({ kind: 'case', x: f.x, y: f.y, z: f.z, r: 1.3, id, name: `Maletín (${f.kind})`, active: !save.cases.includes(id) }));
    for (const f of plan.footSpots) { const i = regionOf(f.x, f.z), r = REGIONS[i]; if (!cases.includes(f) && f.x > r.x0 && f.x < r.x1 && f.z > r.z0 && f.z < r.z1) this.packageSpots[i].push(f); }

    for (let i = 0; i < CARS.length; i++) { this.points.push({ kind: 'delivery', x: 0, y: 0, z: 0, r: 4.6, id: i, name: '', active: true }); }
    for (let i = 0; i < WALKS.length; i++) this.points.push({ kind: 'package', x: 0, y: 0, z: 0, r: 1.4, id: i, name: '', active: true });
    this.points.push({ kind: 'drop', x: 0, y: 0, z: 0, r: 5.2, id: 0, name: '', active: false });
    plan.garages.forEach((g, id) => this.points.push({ kind: 'garage', x: g.x, y: CURB, z: g.z, r: 4.5, id, name: 'Auto Mecânica', active: true }));
    for (const p of this.points) if (p.kind === 'delivery' || p.kind === 'package') this.reroll(p);

    const radar = (x: number, z: number, name: string) => { const n = net.nearest(x, z, (e) => !e.oneway && !e.dead && !isHilly(e)); net.at(n.e, Math.max(n.e.sa + 8, Math.min(n.e.len - n.e.sb - 8, n.s)), 0, S); this.radars.push({ x: S.x, z: S.z, half: n.e.w / 2, heading: Math.atan2(S.hx, S.hz), name, cool: 0, side: 1 }); };
    radar(2820, 3255, 'Avenida Paulista'); radar(2800, 3420, 'Avenida 23 de Maio'); radar(4150, 3330, 'Avenida Atlântica'); radar(3700, 2740, 'Avenida Brasil'); radar(4060, 2900, 'Avenida Presidente Vargas');
    radar(3260, 2360, 'Avenida W3 Sul'); radar(4560, 1640, 'Avenida Sete de Setembro'); radar(1880, 760, 'Avenida Eduardo Ribeiro'); radar(3330, 845, 'Avenida Nazaré'); radar(2610, 1650, 'Avenida do CPA');
    this.zones = plan.driftZones.map((z) => ({ ...z, score: 0, inside: false, idle: 0, cool: 0 }));
  }

  get cases() { return this.save.cases.length; }
  radarTarget(i: number) { return this.save.radarTarget[i] ?? START_TARGET; }

  private reroll(p: Point) {
    const r = this.rng, city = (p.kind === 'delivery' ? CARS : WALKS)[p.id];
    const all = (p.kind === 'delivery' ? this.stops : this.packageSpots)[city]; if (!all.length) { p.active = false; return; }
    for (let k = 0; k < 120; k++) {
      const s = r.pick(all); p.x = s.x; p.y = s.y; p.z = s.z;
      if (this.points.some((o) => o !== p && o.active && o.kind !== 'case' && Math.hypot(o.x - s.x, o.z - s.z) < (p.kind === 'delivery' ? 130 : 90))) continue;
      break;
    }
    p.name = p.kind === 'delivery' ? `Encargo de ${r.pick(CLIENTS)}` : 'Paquete';
  }

  private startJob(p: Point) {
    const L = Math.min(this.save.deliveries, 14), foot = p.kind === 'package', want = 260 + L * 45;
    const near = this.stops[regionOf(p.x, p.z)]; let best = near[0], bd = Infinity, len = 0;
    for (let k = 0; k < 40; k++) {
      const s = this.rng.pick(near), q = this.plan.net.route(p.x, p.z, s.x, s.z).length, e = Math.abs(q - want);
      if (e < bd && Math.hypot(s.x - p.x, s.z - p.z) > 120) { bd = e; best = s; len = q; }
    }
    // a pie se da margen para bajar de la azotea y volver al coche
    const time = len / (14.5 + L * 0.45) + 12 + (foot ? 45 : 0);
    const drop = this.points.find((q) => q.kind === 'drop')!;
    Object.assign(drop, { x: best.x, y: 0, z: best.z, active: true, name: this.rng.pick(CLIENTS) });
    this.job = { target: drop, time, total: time, pay: Math.round((170 + len * 0.55 + L * 22) * (foot ? 1.8 : 1)), dist: len, onFoot: foot, from: p.name };
    for (const q of this.points) if (q.kind === 'delivery' || q.kind === 'package') q.active = false;
    this.ev.jobStart(this.job);
  }
  private endJob() {
    this.job = null; this.grace = 1.5;
    for (const q of this.points) { if (q.kind === 'drop') q.active = false; if (q.kind === 'delivery' || q.kind === 'package') { q.active = true; this.reroll(q); } }
  }
  /** Pierde el encargo sin aviso (al ser detenido). */
  dropJob() { if (this.job) this.endJob(); }
  cancelJob() { if (this.job) { const j = this.job; this.endJob(); this.ev.jobFail(j); } }

  update(dt: number, who: { x: number; y: number; z: number; inCar: boolean; kmh: number }) {
    this.grace = Math.max(0, this.grace - dt);
    const at = (p: Point) => Math.hypot(p.x - who.x, p.z - who.z) < p.r && Math.abs(p.y - who.y) < 2;
    if (this.job) {
      const j = this.job;
      j.time -= dt;
      if (who.inCar && at(j.target)) {
        const bonus = Math.round(Math.min(j.time, 40) * 7);
        this.save.deliveries++;
        this.endJob(); this.ev.jobDone(j, j.pay, bonus);
      } else if (j.time <= 0) { this.endJob(); this.ev.jobFail(j); }
    } else if (this.grace === 0) for (const p of this.points) {
      if (!p.active || !at(p)) continue;
      if ((p.kind === 'delivery' && who.inCar) || (p.kind === 'package' && !who.inCar)) { this.startJob(p); break; }
    }
    if (!who.inCar) for (const p of this.points) if (p.kind === 'case' && p.active && at(p)) {
      p.active = false; this.save.cases.push(p.id);
      const n = this.save.cases.length;
      this.ev.found(n, CASES, CASE_PAY, n % CASE_SET === 0 ? CASE_SET_PAY : 0);
    }

    // radares: cruce de la línea entre dos fotogramas
    this.radars.forEach((r, i) => {
      r.cool = Math.max(0, r.cool - dt);
      if (!who.inCar || r.cool > 0) return;
      const hx = Math.sin(r.heading), hz = Math.cos(r.heading), a = (this.prevCar.x - r.x) * hx + (this.prevCar.z - r.z) * hz, dx = who.x - r.x, dz = who.z - r.z, b = dx * hx + dz * hz, off = Math.abs(dx * hz - dz * hx);
      if (a * b > 0 || Math.abs(b - a) > 25 || a === b || off > r.half + 1 || who.kmh < 60) return;
      r.cool = 9;
      const target = this.radarTarget(i), ok = who.kmh >= target, best = this.save.radarBest[i] ?? 0, record = who.kmh > best;
      for (let k = 0; k <= i; k++) { this.save.radarBest[k] ??= 0; this.save.radarTarget[k] ??= START_TARGET; }
      if (record) this.save.radarBest[i] = Math.round(who.kmh);
      const money = ok ? Math.round(who.kmh * 1.1 + (target - START_TARGET) * 2.2) : 0;
      if (ok) this.save.radarTarget[i] = Math.min(270, Math.max(target + 10, Math.floor(who.kmh / 10) * 10));
      this.ev.radar(r, i, who.kmh, target, ok, record, money);
    });
    if (who.inCar) { this.prevCar.x = who.x; this.prevCar.z = who.z; }

    this.zones.forEach((z, i) => {
      z.cool = Math.max(0, z.cool - dt);
      const [x, y] = toLocal(z.f, who.x, who.z), inside = who.inCar && x > z.x0 && x < z.x1 && y > z.z0 && y < z.z1;
      if (inside && !z.inside && z.cool === 0) { z.inside = true; z.score = 0; z.idle = 0; this.ev.driftEnter(z); }
      if (!z.inside) return;
      z.idle += dt;
      if (!inside || (z.score > 0 && z.idle > 4)) {
        z.inside = false;
        if (z.score < 200) return;
        z.cool = 25;
        const s = Math.round(z.score), m = MEDALS.find((q) => s >= q[1]), record = s > (this.save.driftBest[i] ?? 0);
        for (let k = 0; k <= i; k++) this.save.driftBest[k] ??= 0;
        if (record) this.save.driftBest[i] = s;
        this.ev.driftEnd(z, i, s, m?.[0] ?? null, m?.[2] ?? 0, record);
      }
    });
  }

  /** Suma al marcador de la zona, donde los derrapes cuentan doble. Devuelve si hay zona activa. */
  drift(points: number): boolean {
    for (const z of this.zones) if (z.inside) { z.score += points * 2; z.idle = 0; return true; }
    return false;
  }
  driftCrash() { for (const z of this.zones) if (z.inside) z.score *= 0.6; }
}
