/** Policía: denuncias, nivel de búsqueda, patrulleros con física propia y agentes a pie. */
import * as THREE from 'three';
import type { ColliderGrid, Ground } from '../core/collision';
import type { Rig } from '../core/models';
import { clamp, makeRng, wrapAngle } from '../core/util';
import { CarPhysics, collideBodies, collideStatic, type CarInput, type Hit } from '../entities/carPhysics';
import type { People, Walker } from './people';
import type { P } from './geo';
import { laneOffset, type Spot } from './network';
import type { CityPlan } from './plan';
import type { Traffic, Vehicle } from './traffic';

const buf: Vehicle[] = [];

export type Crime = 'pegar' | 'tumbar' | 'atropello' | 'robo' | 'hurto' | 'patrullero' | 'embestir' | 'agente' | 'arrollar';
const HEAT: Record<Crime, number> = { pegar: 0.5, tumbar: 0.7, atropello: 1, robo: 1, hurto: 0.6, patrullero: 1.5, embestir: 0.7, agente: 0.8, arrollar: 1.5 };
/** Gravedad acumulada desde la que hay 1, 2 y 3 estrellas. */
const STARS = [1, 2.5, 5], MAX_HEAT = 6;
/** Por nivel: patrullas activas, punta en m/s, aceleración y segundos sin que te vean para librarte. */
const UNITS = [0, 1, 2, 4], TOP = [0, 38, 44, 50], PUSH = [0, 6, 6.8, 7.6], ESCAPE = [0, 12, 18, 26];
/** Segundos en que la central sabe dónde estás, mientras llega la primera patrulla. */
const GRACE = 14;
const FLEET = 5, BEAT = 2, CALL = 4, ARREST = 1.7, TICK = 0.2;

/** Lo que la policía sabe del jugador en cada fotograma. */
export interface Suspect { x: number; y: number; z: number; vx: number; vz: number; speed: number; inCar: boolean; down: boolean; dead: boolean; car: CarPhysics }
interface View { x: number; z: number; fx: number; fz: number }
interface Unit {
  /** 'ronda' circula con el tráfico; 'coche' persigue; 'pie' es el agente fuera; 'vuelve' va hacia su coche; 'retira' se marcha. */
  state: 'guardada' | 'ronda' | 'coche' | 'pie' | 'vuelve' | 'retira';
  v: Vehicle | null; p: CarPhysics; w: Walker; in: CarInput;
  sees: boolean; direct: boolean; path: P[]; goal: { x: number; z: number }; think: number; stuck: number; back: number; tries: number; lost: number; ram: number; far: number; mark: { x: number; z: number };
}

export class Police {
  heat = 0; level = 0;
  /** Segundos sin que nadie te vea y si ahora mismo te ven. */
  hidden = 0; seen = false;
  /** Avance de la detención, 0..1. */
  arrest = 0;
  readonly units: Unit[] = [];
  onLevel: ((level: number, up: boolean) => void) | null = null;
  onCall: ((state: 'llama' | 'cortada') => void) | null = null;
  onEscape: (() => void) | null = null;
  onArrest: (() => void) | null = null;
  /** Luz azul que barre la calle. Siempre está en la escena para no recompilar sombreadores. */
  readonly light = new THREE.PointLight(0x2f62ff, 0, 26, 1.6);
  private rng = makeRng(91); private call: { w: Walker; t: number; heat: number; x: number; z: number } | null = null;
  private trail: { x: number; z: number }[] = []; private last = { x: 0, z: 0 }; private wait = 0; private over = false;

  constructor(private plan: CityPlan, private grid: ColliderGrid, private ground: Ground, private traffic: Traffic, private people: People, rigs: Rig[], scene: THREE.Object3D) {
    const m = traffic.spec(0);
    for (let i = 0; i < FLEET; i++) {
      const v = traffic.addCop(), p = new CarPhysics();
      Object.assign(p, { halfL: v.halfL, halfW: v.halfW, mass: v.mass, inertia: v.mass * 1.7, front: m.front, rear: m.rear, track: m.track, wheelRad: m.rad });
      const u: Unit = { state: 'guardada', v, p, w: people.addOfficer(rigs[i % rigs.length], i * 3 + 1), in: { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false }, sees: false, direct: false, path: [], goal: { x: 0, z: 0 }, think: i * 0.04, stuck: 0, back: 0, tries: 0, lost: 0, ram: 0, far: 0, mark: { x: 0, z: 0 } };
      this.units.push(u);
      if (i < BEAT) this.beat(u, { x: plan.home.x, z: plan.home.z, fx: 0, fz: 1 });
    }
    scene.add(this.light);
  }

  private get chasing() { return this.units.filter((u) => u.state === 'coche' || u.state === 'pie' || u.state === 'vuelve'); }
  /** Patrullas que hay que pintar en el mapa. */
  get blips() { return this.level ? this.chasing.map((u) => (u.state === 'coche' ? u.p : u.w)) : []; }

  // ---------------------------------------------------------------- delitos
  /** ¿Se ven dos puntos a la altura de los ojos? */
  private clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number) { return this.grid.sweep(ax, ay, az, bx, by, bz, 0) >= 1; }
  private witness(x: number, z: number): Walker | null {
    let best: Walker | null = null, bd = 25;
    for (const w of this.people.list) { if (!w.on || w.cop || w.down) continue; const d = Math.hypot(w.x - x, w.z - z); if (d < bd && this.clear(w.x, 1.6, w.z, x, 1.3, z)) { bd = d; best = w; } }
    return best;
  }
  crime(kind: Crime, x: number, z: number) {
    const h = HEAT[kind], cop = this.units.some((u) => { if (u.state === 'guardada' || (u.state === 'ronda' && u.v?.mode !== 'drive' && u.v?.mode !== 'loose')) return false; const o = u.state === 'pie' || u.state === 'vuelve' ? u.w : u.v; return !!o && !(o === u.w && u.w.down) && Math.hypot(o.x - x, o.z - z) < 60 && this.clear(o.x, 1.5, o.z, x, 1.3, z); });
    if (cop || kind === 'embestir' || kind === 'arrollar' || kind === 'agente') { this.add(h, x, z); return; }
    if (this.call) { this.call.heat += h; return; }
    const w = this.witness(x, z); if (!w) return;
    this.call = { w, t: CALL, heat: h, x, z }; this.onCall?.('llama');
  }
  private add(h: number, x: number, z: number) {
    this.heat = Math.min(MAX_HEAT, Math.max(1, this.heat + h)); this.hidden = Math.min(this.hidden, 0); this.last.x = x; this.last.z = z;
    const l = STARS.filter((s) => this.heat >= s).length; if (l > this.level) { if (!this.level) { this.wait = 0.6; this.trail.length = 0; this.hidden = -GRACE; } this.level = l; this.onLevel?.(l, true); }
  }
  /** Se acabó: detenido, en el hospital o perdido de vista. */
  reset() {
    this.heat = this.level = this.hidden = this.arrest = 0; this.seen = false; this.call = null; this.over = false;
    for (const u of this.units) if (u.state !== 'guardada' && u.state !== 'ronda') { u.state = 'retira'; u.far = 0; u.think = 0; if (u.v) u.v.siren = false; if (u.w.on && !u.w.down) { if (u.v) { u.w.hunt = u.w.hits = false; u.w.goal = null; } else this.people.stroll(u.w); } }
  }
  /** Guarda todas las patrullas de golpe (con la pantalla en negro). */
  stash() { this.reset(); for (const u of this.units) if (u.state !== 'ronda') this.park(u); }

  // ---------------------------------------------------------------- patrullas
  private park(u: Unit) {
    u.state = 'guardada'; u.w.on = false; u.w.fig.reset(); u.w.root.visible = false; u.sees = false; u.lost = 0;
    if (!u.v) u.v = this.traffic.addCop();
    const v = u.v; v.mode = 'cop'; v.npc = true; v.siren = false; v.lean = undefined; v.x = 1e5; v.vx = v.vz = v.w = 0; u.p.place(1e5, 0, 0);
  }
  private beat(u: Unit, view: View) { this.park(u); if (this.traffic.dispatch(u.v!, view)) u.state = 'ronda'; }
  /** Pasa de circular con el tráfico a perseguir. */
  private engage(u: Unit) {
    const v = u.v!; u.p.place(v.x, v.z, v.heading, v.y); u.p.vx = v.vx; u.p.vz = v.vz; v.mode = 'cop'; v.npc = true; v.turn = null; v.siren = true; u.state = 'coche';
    u.stuck = u.back = u.lost = u.far = 0; u.path = []; u.think = 0; u.goal.x = this.last.x; u.goal.z = this.last.z; u.p.tuning = { topSpeed: TOP[this.level] * 1.04, accel: PUSH[this.level], grip: 1.04 }; u.p.nitro = 0;
  }
  private sendOne(me: Suspect, view: View) {
    const D = (u: Unit) => Math.hypot(u.v!.x - me.x, u.v!.z - me.z) + (this.faces(u.v!, me) ? 0 : 90), near = this.units.filter((u) => u.v && ((u.state === 'ronda' && u.v.mode === 'drive' && D(u) < 220) || (u.state === 'retira' && !u.w.on))).sort((a, b) => D(a) - D(b))[0];
    if (near) { this.engage(near); return; }
    const u = this.units.find((q) => q.state === 'guardada') ?? this.units.find((q) => q.state === 'ronda'); if (!u) return;
    if (u.state === 'ronda') this.park(u);
    let ok = false; for (let k = 0; k < 8; k++) if (this.traffic.dispatch(u.v!, view)) { ok = true; if (this.faces(u.v!, me)) break; }
    if (ok) { u.v!.vx = Math.sin(u.v!.heading) * 14; u.v!.vz = Math.cos(u.v!.heading) * 14; this.engage(u); }
  }

  /** ¿Va ya en el sentido de la ruta hacia el jugador? */
  private faces(v: Vehicle, me: Suspect) { const q = this.plan.net.route(v.x, v.z, me.x, me.z).pts; return q.length < 2 || (q[1][0] - q[0][0]) * Math.sin(v.heading) + (q[1][1] - q[0][1]) * Math.cos(v.heading) > 0; }

  /** Física de los patrulleros, a paso fijo. `own` es el deportivo cuando el jugador lleva otro coche. */
  step(dt: number, me: Suspect, own: CarPhysics | null, onHit: (h: Hit) => void) {
    for (const u of this.units) {
      if (!u.v || u.state === 'guardada' || u.state === 'ronda') continue;
      const p = u.p; if (u.state === 'coche' || u.state === 'retira' || p.speed > 0.02 || Math.abs(p.w) > 0.01) { p.step(dt, u.in, this.ground); collideStatic(p, this.grid); }
      this.traffic.collide(p, noop);
      for (const o of this.units) if (o !== u && o.v && o.state !== 'guardada' && o.state !== 'ronda' && Math.abs(o.p.x - p.x) < 6 && Math.abs(o.p.z - p.z) < 6) collideBodies(p, o.p);
      const c = me.car, near = Math.abs(c.x - p.x) < 6 && Math.abs(c.z - p.z) < 6;
      if (near) {
        const dx = p.x - c.x, dz = p.z - c.z, l = Math.hypot(dx, dz) || 1, mine = (c.vx * dx + c.vz * dz) / l, his = -(p.vx * dx + p.vz * dz) / l, imp = collideBodies(c, p, me.inCar ? onHit : undefined);
        if (imp > 2.6 && me.inCar && mine > his + 1.5) this.rammed(u);
      }
      if (own && Math.abs(own.x - p.x) < 6 && Math.abs(own.z - p.z) < 6) collideBodies(own, p);
    }
  }
  private rammed(u: Unit) { if (u.ram > 0) return; u.ram = 2; this.crime('embestir', u.p.x, u.p.z); }
  /** El jugador ha dado a un patrullero que iba de ronda. */
  bumped(v: Vehicle) { const u = this.units.find((q) => q.v === v); if (u && v.npc) this.rammed(u); }

  /** El jugador está en un interior: la calle se queda en pausa, pero el tiempo de búsqueda corre. */
  inside(dt: number) { this.seen = false; this.arrest = 0; this.hide(dt); }
  private hide(dt: number) { if (this.level && (this.hidden += dt) > ESCAPE[this.level]) { this.reset(); this.onEscape?.(); } }

  update(dt: number, me: Suspect, view: View) {
    // llamada en curso: se corta si el testigo acaba en el suelo o se pierde
    const c = this.call;
    if (c) {
      if (!c.w.on || c.w.down) { const w = this.witness(c.x, c.z); if (w) { c.w = w; c.t = CALL; } else { this.call = null; this.onCall?.('cortada'); } }
      else if ((c.t -= dt) <= 0) { this.call = null; this.add(c.heat, c.x, c.z); }
    }
    if (this.level) {
      const n = this.trail.length, t = this.trail[n - 1]; if (!t || Math.hypot(t.x - me.x, t.z - me.z) > 1.4) { this.trail.push({ x: me.x, z: me.z }); if (n > 90) this.trail.shift(); }
      this.seen = this.chasing.some((u) => u.sees);
      if (this.seen) { this.hidden = 0; this.last.x = me.x; this.last.z = me.z; } else this.hide(dt);
      if (this.level && (this.wait -= dt) <= 0 && this.chasing.length < UNITS[this.level]) { this.sendOne(me, view); this.wait = this.rng.range(1.5, 3.5); }
    } else if (this.units.filter((u) => u.state === 'ronda').length < BEAT) { const u = this.units.find((q) => q.state === 'guardada'); if (u && (this.wait -= dt) <= 0) { this.beat(u, view); this.wait = 1; } }
    let grab = false;
    this.units.forEach((u, i) => { u.ram = Math.max(0, u.ram - dt); if (this.think(u, i, dt, me, view)) grab = true; });
    this.arrest = clamp(this.arrest + (grab ? dt / ARREST : -dt * 1.2), 0, 1);
    if (this.arrest >= 1 && !this.over && !me.dead) { this.over = true; this.onArrest?.(); }
  }

  /** Devuelve si este agente tiene agarrado al jugador. */
  private think(u: Unit, i: number, dt: number, me: Suspect, view: View): boolean {
    if (u.state === 'guardada') return false;
    // le han quitado el coche
    if (u.v && u.state !== 'ronda' && u.v.mode !== 'cop') { u.v.siren = false; u.v.taken ??= this.traffic.time; u.v = null; if (u.state === 'vuelve') u.state = 'pie'; }
    if (u.state === 'ronda') { u.v!.siren = false; return false; }
    const { w, p } = u, afoot = w.on, x = afoot ? w.x : p.x, z = afoot ? w.z : p.z, d = Math.hypot(me.x - x, me.z - z);
    if ((u.think -= dt) <= 0) { u.think = TICK; this.look(u, me, d, x, z, afoot); }
    const away = (px: number, pz: number) => { const dx = px - view.x, dz = pz - view.z, l = Math.hypot(dx, dz); return l > 160 || (l > 35 && ((dx * view.fx + dz * view.fz) / l < 0.2 || !this.clear(view.x, this.ground(view.x, view.z) + 1.6, view.z, px, this.ground(px, pz) + 1.3, pz))); };
    let grab = false;

    if (u.state === 'retira') {
      u.far += dt;
      if (afoot && w.doing === 'perseguir') { if (!u.v) this.people.stroll(w); else { w.goal = this.door(u); if (Math.hypot(w.x - w.goal.x, w.z - w.goal.z) < 0.9) this.mount(u); } }
      if (!w.on) this.cruise(u); else this.halt(u);
      if (u.far > 4 && away(x, z) && (!u.v || away(p.x, p.z))) { const n = this.units.filter((q) => q.state === 'ronda').length; if (n < BEAT) this.beat(u, view); else this.park(u); return false; }
    } else if (u.state === 'coche') {
      this.pursue(u, i, dt, me, d);
      // se queda atrás: lo releva otra patrulla
      u.lost = u.sees || d < 90 ? 0 : u.lost + dt; if ((u.lost > 9 || (d > 170 && u.lost > 4) || (u.tries > 3 && d > 30)) && away(p.x, p.z)) { this.park(u); return false; }
      const still = me.inCar ? me.speed < 1.6 && (d < 12 || (d < 45 && u.sees && (u.tries > 2 || this.ends(u) < 9))) : d < 15 || (d < 45 && this.ends(u) < 9 && this.hidden < 4);
      if (still && p.speed < 1.4 && (u.sees || d < 45)) this.dismount(u);
    } else {
      this.halt(u); if (w.doing !== 'perseguir') { u.stuck = 0; if (w.on) return false; }
      const gone = me.speed > (me.inCar ? 5 : 4) && d > (me.inCar ? 9 : 17) && (me.inCar || (!!u.v && Math.hypot(w.x - p.x, w.z - p.z) < d * 1.5));
      if (u.state === 'pie') {
        w.hunt = !me.inCar && !me.dead; w.hits = this.level > 1; this.chaseGoal(u, me, d);
        if (gone || d > 60) { u.state = u.v ? 'vuelve' : 'pie'; if (!u.v && away(w.x, w.z) && d > 70) { this.park(u); return false; } }
        const dy = Math.abs(me.y - w.root.position.y), body = me.inCar ? this.toCar(w, me.car) : d;
        grab = !me.dead && dy < 1.8 && w.doing === 'perseguir' && (me.inCar ? body < 1.3 && me.speed < 1.6 : body < 1.75 && (me.speed < 3.3 || me.down));
      } else {
        w.hunt = false; w.goal = this.door(u); if (!gone && d < (me.inCar ? 25 : 14) && u.sees) u.state = 'pie';
        else if (Math.hypot(w.x - w.goal.x, w.z - w.goal.z) < 0.9) { this.mount(u); u.state = 'coche'; }
        else if (Math.hypot(w.x - p.x, w.z - p.z) > 50 && away(w.x, w.z)) { this.park(u); return false; }
      }
      // atascado y sin que se le vea: al coche
      if (Math.hypot(w.x - u.mark.x, w.z - u.mark.z) > 1.5) { u.mark.x = w.x; u.mark.z = w.z; u.stuck = 0; } else u.stuck += dt;
      if (u.stuck > 7 && u.v && d > 6 && away(w.x, w.z)) { this.mount(u); u.state = 'coche'; }
    }
    this.sync(u); return grab;
  }

  /** Vista y ruta, cinco veces por segundo. */
  private look(u: Unit, me: Suspect, d: number, x: number, z: number, afoot: boolean) {
    if (u.state === 'retira') { if (!u.path.length || this.ends(u) < 14) { const near = this.plan.net.nodes.filter((n) => Math.hypot(n.x - u.p.x, n.z - u.p.z) < 420 && Math.hypot(n.x - u.p.x, n.z - u.p.z) > 60), n = this.rng.pick(near.length ? near : this.plan.net.nodes); u.goal.x = n.x; u.goal.z = n.z; u.path = this.plan.net.route(u.p.x, u.p.z, n.x, n.z).pts; } return; }
    const eye = afoot ? this.ground(x, z, u.w.root.position.y) + 1.6 : u.p.y + 1.35; u.sees = !(afoot && u.w.down) && !me.dead && d < (afoot ? 45 : me.inCar ? 85 : 60) && this.clear(x, eye, z, me.x, me.y + (me.inCar ? 1.1 : 1.45), me.z);
    if (afoot || u.state !== 'coche') return;
    if (this.seen || this.hidden < 1.5) { u.goal.x = me.x; u.goal.z = me.z; }
    else if (Math.hypot(u.goal.x - u.p.x, u.goal.z - u.p.z) < 22 || this.ends(u) < 10) { // sin verlo: rastrea los alrededores del último sitio
      const k = 45 + this.hidden * 6; const n = this.plan.net.nearest(this.last.x + this.rng.range(-k, k), this.last.z + this.rng.range(-k, k)), q = this.plan.net.at(n.e, n.s, 0, S); u.goal.x = q.x; u.goal.z = q.z;
    }
    u.direct = u.sees && d < 65 && this.grid.sweep(u.p.x, u.p.y + 0.7, u.p.z, me.x, me.y + 0.7, me.z, 0.95) >= 1;
    u.path = this.plan.net.route(u.p.x, u.p.z, u.goal.x, u.goal.z).pts;
  }
  /** Metros que quedan hasta el final de la ruta. */
  private ends(u: Unit) { const e = u.path[u.path.length - 1]; return e ? Math.hypot(e[0] - u.p.x, e[1] - u.p.z) : 0; }

  // ---------------------------------------------------------------- al volante
  private pursue(u: Unit, i: number, dt: number, me: Suspect, d: number) {
    const top = TOP[this.level]; u.p.tuning.topSpeed = top * 1.04; u.p.tuning.accel = PUSH[this.level];
    if (u.direct) {
      const lead = clamp(d / 45, 0, 0.8), side = this.level > 2 || d < 14 ? 0 : (i % 3 - 1) * 1.6, ml = Math.hypot(me.vx, me.vz) || 1;
      // en coche: lo sigue pegado; con tres estrellas, lo embiste
      let v = me.inCar ? me.speed + (d - [0, 8, 6, 0][this.level]) * (this.level > 2 ? 2.2 : 1.1) + (this.level > 2 ? 5 : 0) : Math.sqrt(Math.max(0, 2 * 5.5 * (d - 9)));
      if (me.inCar && me.speed < 2 && this.level < 3) v = Math.sqrt(Math.max(0, 2 * 5.5 * (d - 7)));
      if (me.inCar && me.speed < 2 && this.level > 2 && d < 9) v = Math.min(v, 3);
      this.steer(u, dt, me.x + me.vx * lead + (me.vz / ml) * side, me.z + me.vz * lead - (me.vx / ml) * side, clamp(v, 0, top), 99);
    } else { const e = this.ends(u); this.along(u, dt, e < 9 && !me.inCar && this.hidden < 4 ? 0 : top); }
  }
  /** De vuelta a la normalidad: sin sirena y despacio. */
  private cruise(u: Unit) { this.along(u, 1 / 60, 13); }
  private halt(u: Unit) { const n = u.in; n.throttle = n.steer = 0; n.brake = u.p.forward > 0.8 ? 1 : 0; n.handbrake = true; }

  /** Sigue la ruta por su carril, frenando antes de cada esquina. */
  private along(u: Unit, dt: number, top: number) {
    const p = u.p, q = u.path; if (q.length < 2) { this.halt(u); return; }
    let best = 1e9, seg = 0, t = 0;
    for (let k = 0; k < q.length - 1; k++) { const ax = q[k][0], az = q[k][1], ux = q[k + 1][0] - ax, uz = q[k + 1][1] - az, l2 = ux * ux + uz * uz || 1, s = clamp(((p.x - ax) * ux + (p.z - az) * uz) / l2, 0, 1), e = Math.hypot(ax + ux * s - p.x, az + uz * s - p.z); if (e < best - 0.5) { best = e; seg = k; t = s; } }
    let left = 6 + p.speed * 0.5, corner = 99, run = 0, tx = 0, tz = 0;
    for (let k = seg; k < q.length - 1 && run < 130; k++) {
      const [ax, az] = q[k], [bx, bz] = q[k + 1], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l, from = k === seg ? t * l : 0, rest = l - from, off = laneOffset(0), g = Math.min(left, rest);
      if (k > seg && corner < 99 && left > 0) left = Math.min(left, Math.max(2.5, 7.5 - corner * 0.8));
      if (left > 0) { tx = ax + ux * (from + g) - uz * off; tz = az + uz * (from + g) + ux * off; } left -= g; run += rest;
      // cuánto gira la ruta en los diez metros siguientes a este vértice: de ahí sale a qué velocidad se pasa
      let m = k + 1, far = 0; while (m < q.length - 1 && far < 10) { far += Math.hypot(q[m + 1][0] - q[m][0], q[m + 1][1] - q[m][1]); m++; } if (m === k + 1) break;
      const bend = Math.abs(wrapAngle(Math.atan2(q[m][0] - q[m - 1][0], q[m][1] - q[m - 1][1]) - Math.atan2(ux, uz)));
      if (bend > 0.9) { if (corner === 99) corner = run; } else if (bend > 0.12) top = Math.min(top, Math.sqrt(70 / bend + 13 * Math.max(0, run - 8)));
      if (left <= 0 && corner < 99) break;
    }
    this.steer(u, dt, tx, tz, top, corner);
  }

  /** Pedales y volante para llegar a un punto a cierta velocidad. */
  private steer(u: Unit, dt: number, tx: number, tz: number, want: number, corner: number) {
    const p = u.p, n = u.in, s = Math.sin(p.heading), c = Math.cos(p.heading); let dx = tx - p.x, dz = tz - p.z;
    // esquiva a quien tenga delante
    let room = 1e9, dodge = 0;
    for (const o of ((buf.length = 0), this.traffic.around(p.x, p.z, 32, buf))) {
      const ox = o.x - p.x, oz = o.z - p.z; if (o === u.v || Math.abs(ox) > 32 || Math.abs(oz) > 32 || o.mode === 'player') continue;
      const f = ox * s + oz * c, l = ox * c - oz * s; if (f < 2 || f > 8 + p.speed * 0.8 || Math.abs(l) > 2.3 || f > room) continue; room = f; dodge = (l >= 0 ? -1 : 1) * (2.5 - Math.abs(l) * 0.4);
    }
    if (room < 1e9 && want > 1 && Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading)) < 0.7) { dx += c * dodge; dz -= s * dodge; if (room < 9) want = Math.min(want, 6 + room * 0.8); }
    const e = wrapAngle(Math.atan2(dx, dz) - p.heading), v = p.forward;
    want = Math.min(want, Math.sqrt(60 + 2 * 6.5 * Math.max(0, corner - 8)), 9 + 40 * Math.max(0, 1 - Math.abs(e) / 0.7));
    if (u.back > 0) { u.back -= dt; n.throttle = 0; n.brake = 1; n.handbrake = false; n.steer = -Math.sign(e || 1); if (u.back <= 0) u.stuck = 0; return; }
    n.steer = clamp(e * 2.3, -1, 1); n.handbrake = Math.abs(e) > 1 && v > 9;
    if (want < 0.6) { n.throttle = 0; n.brake = v > 0.8 ? 1 : 0; n.handbrake = v < 3; u.stuck = 0; return; }
    n.throttle = v < want ? 1 : 0; n.brake = v > want + 1.5 && v > 3 ? clamp((v - want) / 5, 0.25, 1) : 0;
    if (Math.abs(e) > 2.1 && v < 7 && v > -1 && u.tries < 2) { u.back = 1; u.tries++; return; }
    u.tries = Math.max(0, u.tries - (p.speed > 7 ? dt : dt * 0.1));
    u.stuck = p.speed < 1.1 ? u.stuck + dt : 0; if (u.stuck > 0.8) { u.back = 1.1 + Math.min(4, u.tries++) * 0.45; u.stuck = 0; }
  }

  // ---------------------------------------------------------------- a pie
  /** Punto de la calle junto a la puerta del conductor. */
  private door(u: Unit) { const p = u.p, s = Math.sin(p.heading), c = Math.cos(p.heading), W = p.halfW + 0.55; const at = (m: number) => ({ x: p.x + s * 0.1 + c * m * W, z: p.z + c * 0.1 - s * m * W }), a = at(1); return this.people.open(a.x, a.z) || !this.people.open(at(-1).x, at(-1).z) ? a : at(-1); }
  private dismount(u: Unit) { const a = this.door(u), v = u.v!; u.state = 'pie'; u.stuck = 0; v.npc = false; this.people.deploy(u.w, a.x, a.z, u.p.heading, u.p.y); }
  private mount(u: Unit) { u.w.on = false; u.w.root.visible = false; u.v!.npc = true; u.stuck = u.back = 0; u.think = 0; }
  private toCar(w: Walker, c: CarPhysics) { const dx = w.x - c.x, dz = w.z - c.z, s = Math.sin(c.heading), k = Math.cos(c.heading); return Math.hypot(Math.max(0, Math.abs(dx * s + dz * k) - c.halfL), Math.max(0, Math.abs(dx * k - dz * s) - c.halfW)); }
  /** Va derecho si lo ve; si no, por el último punto visible del rastro del jugador. */
  private chaseGoal(u: Unit, me: Suspect, d: number) {
    const w = u.w; if (u.think < TICK && w.goal && !u.sees) return; // el rastro se busca al mismo ritmo que la vista
    if (u.sees || d < 3) { if (me.inCar) { const c = me.car, k = Math.cos(c.heading), s = Math.sin(c.heading), m = ((w.x - c.x) * k - (w.z - c.z) * s >= 0 ? 1 : -1) * (c.halfW + 0.6); w.goal = { x: c.x + k * m, z: c.z - s * m }; } else w.goal = { x: me.x, z: me.z }; return; }
    const y = w.root.position.y + 0.9;
    for (let k = this.trail.length - 1; k >= 0; k--) { const t = this.trail[k]; if (Math.hypot(t.x - w.x, t.z - w.z) > 1 && Math.hypot(t.x - w.x, t.z - w.z) < 45 && this.grid.sweep(w.x, y, w.z, t.x, y, t.z, 0.3) >= 1) { w.goal = t; return; } }
    w.goal ??= { x: this.last.x, z: this.last.z };
  }

  /** Copia la física al vehículo que se dibuja. */
  private sync(u: Unit) {
    const v = u.v, p = u.p; if (!v) return;
    v.x = p.x; v.z = p.z; v.y = p.y; v.heading = p.heading; v.vx = p.vx; v.vz = p.vz; v.w = p.w; v.speed = p.speed; v.braking = u.in.brake > 0 || u.in.handbrake; v.siren = u.state !== 'retira';
    v.lean = { pitch: p.pitch, roll: p.roll, steer: p.steer, travel: p.travel };
  }

  /** Luz y sirena de la patrulla más cercana al punto de escucha. */
  signal(x: number, z: number, vx: number, vz: number): { d: number; v: number; time: number } | null {
    let best: Vehicle | null = null, bd = 220;
    for (const u of this.units) if (u.v?.siren) { const d = Math.hypot(u.v.x - x, u.v.z - z); if (d < bd) { bd = d; best = u.v; } }
    if (!best) { this.light.intensity = 0; return null; }
    const t = this.traffic.time + best.plate * 0.37, side = (t * 2.1) % 1 < 0.5 ? 1 : -1, on = (t * 11) % 1 < 0.62;
    this.light.position.set(best.x + Math.cos(best.heading) * side * 0.6, best.y + 2.1, best.z - Math.sin(best.heading) * side * 0.6); this.light.intensity = on ? 46 : 0;
    const l = bd || 1; return { d: bd, v: ((best.vx - vx) * (x - best.x) + (best.vz - vz) * (z - best.z)) / l, time: this.traffic.time };
  }
}
const noop = () => {}, S: Spot = { x: 0, z: 0, hx: 0, hz: 1 };
