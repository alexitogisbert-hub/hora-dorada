/** Tráfico y coches aparcados: circulación por carril, semáforos, distancia de seguridad y choques. */
import * as THREE from 'three';
import { obbContact, type ColliderGrid, type Contact, type Ground, type Obb } from '../core/collision';
import { clamp, damp, makeRng, wrapAngle } from '../core/util';
import { BUMP, DROOP, collideBodies, collideStatic, type Body, type Hit } from '../entities/carPhysics';
import { buildTrafficModels, driverGeometry, patrolKit, plateAtlas, SPORT_WHEEL, type TrafficModel } from '../entities/carModel';
import { U, patch } from '../render/materials';
import { Encuadre } from '../render/recorte';
import { isHilly, laneOf, type Edge, type Network, type Node, type Spot } from './network';
import type { CityPlan } from './plan';
import type { SignalFn } from './roads';

/** Carril de un tramo recorrido en un sentido: `u` son los metros desde que se entra en él y `off` lo que se aparta de su centro. */
interface Lane { e: Edge; dir: 1 | -1; lane: number; u: number; off: number }
interface Turn { y0: number; y1: number; x0: number; z0: number; x1: number; z1: number; x2: number; z2: number; x3: number; z3: number; t: number; len: number; node: number; to: Lane }

/** Con `vp` y `vr` la carrocería se balancea sola sobre muelles; sin ellos la mueve la física completa. */
interface Lean { pitch: number; roll: number; steer: number; /** Recorrido de cada rueda, si lo calcula la física completa. */ travel?: number[]; vp?: number; vr?: number; v0?: number; h0?: number; al?: number; at?: number }

export interface Vehicle extends Body {
  type: number;
  plate: number;
  color: THREE.Color;
  /** 'cop' es un patrullero que conduce `Police` con física propia. */
  mode: 'parked' | 'drive' | 'loose' | 'player' | 'cop';
  npc: boolean;
  y: number;
  /** Cabeceo que le da la cuesta y velocidad de caída si se queda en el aire. */
  tilt?: number; fall?: number;
  speed: number;
  cruise: number;
  lane: Lane;
  /** Por dónde sigue tras el próximo cruce y cuánto gira (positivo, a la derecha). */
  next: Lane | null; bend: number;
  turn: Turn | null;
  braking: boolean;
  wait: number;
  still: number;
  near: boolean;
  cool: number;
  /** Giro acumulado de las ruedas y última posición dibujada. */
  roll?: number; px?: number; pz?: number;
  /** Inclinación de la carrocería y dirección. */
  lean?: Lean;
  /** Aceleración con la que se mueve el conductor: sube y baja poco a poco. */
  acc?: number;
  taken?: number;
  /** Coche de policía y si lleva las luces puestas. */
  cop?: boolean; siren?: boolean;
}

const PHASE = 12;
const S: Spot = { x: 0, z: 0, hx: 0, hz: 1, y: 0, up: 0 };
const endNode = (l: Lane) => (l.dir > 0 ? l.e.b : l.e.a), endSet = (l: Lane) => (l.dir > 0 ? l.e.sb : l.e.sa), startSet = (l: Lane) => (l.dir > 0 ? l.e.sa : l.e.sb);
function place(net: Network, l: Lane, u: number, extra: number, out: Spot) {
  net.at(l.e, l.dir > 0 ? u : l.e.len - u, l.dir * (laneOf(l.e, l.lane) + extra), out); out.hx *= l.dir; out.hz *= l.dir; out.up! *= l.dir; return out;
}

const COLORS = [0xe8e8e4, 0xc3c7ca, 0x8d9398, 0x3a3d42, 0x131417, 0x0f1012, 0x1f3658, 0x2f5a86, 0x6e1518, 0x8f8672, 0x2d4038, 0xb8a27a, 0xf2f2ee, 0x55201a];
const NPCS = 38;
/** Patrulleros que se dibujan como mucho, contando los robados. */
const COPS = 12;
const MAX = 190;
/** Coches con ruedas detalladas a la vez y distancia a la que se cambian por las sencillas. */
const NEAR_CARS = 40, NEAR = 38, LOD = 45;

export class Traffic {
  readonly cars: Vehicle[] = [];
  time = 0;
  /** Avisos para el juego. */
  onHorn: ((d: number) => void) | null = null;
  private rng = makeRng(4242);
  private models: TrafficModel[];
  private meshes: Record<'paint' | 'trim' | 'glass' | 'head' | 'tail' | 'wheels' | 'plates', THREE.InstancedMesh>[] = [];
  private kit: Record<'livery' | 'bar' | 'left' | 'right', THREE.InstancedMesh>;
  private wheel: THREE.InstancedMesh; private driver: THREE.InstancedMesh;
  private pools: THREE.InstancedMesh;
  private sig = -1; private sx = 1e9; private sz = 1e9;
  /** Sentidos de cada tramo que no acaban en un fondo de saco. */
  private open = new Set<number>();
  /** Cruces sin semáforo ocupados y por quién. */
  private token = new Map<number, Vehicle>();
  private live: Vehicle[] = []; private local: Vehicle[] = []; private lx = 1e9; private lz = 1e9; private lt = 0;
  private edges: Edge[] = []; private reach = 0; private span = 230; private cap = NPCS; private ex = 1e9; private ez = 1e9;
  private net: Network;

  constructor(plan: CityPlan, private grid: ColliderGrid, private ground: Ground, scene: THREE.Object3D, wheel: THREE.BufferGeometry, private setSignals: (p: SignalFn, x: number, z: number) => void) {
    this.net = plan.net; this.openLanes();
    this.models = [...buildTrafficModels(), ...buildTrafficModels(true)]; // las cuatro últimas, para lejos
    const paint = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.35, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide });
    paint.userData.dirt = 0.4; patch(paint, 'paint'); // el tráfico va más sucio que el deportivo
    const trim = patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'trim');
    const glass = patch(new THREE.MeshPhysicalMaterial({ color: 0x0a1012, metalness: 0.05, roughness: 0.03, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    const glow = () => patch(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    const mk = (g: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, max = MAX) => {
      const q = new THREE.InstancedMesh(g, mat, max);
      q.frustumCulled = false; q.castShadow = cast; q.receiveShadow = cast; q.count = 0;
      q.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(q); return q;
    };
    const plate = patch(new THREE.MeshStandardMaterial({ map: plateAtlas(), roughness: 0.45 }), 'plate');
    for (const m of this.models) {
      const set = { paint: mk(m.paint, paint, true), trim: mk(m.trim, trim, false), glass: mk(m.glass, glass, false), head: mk(m.head, glow(), false), tail: mk(m.tail, glow(), false), wheels: mk(m.wheels, trim, false), plates: mk(m.plates, plate, false) };
      set.trim.receiveShadow = set.wheels.receiveShadow = true; // estas ruedas son las de lejos: su sombra ya la da la carrocería
      set.glass.renderOrder = 1;
      for (const q of [set.paint, set.head, set.tail, set.plates]) q.setColorAt(0, new THREE.Color(1, 1, 1));
      this.meshes.push(set);
    }
    this.wheel = mk(wheel, patch(new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x85888c, side: THREE.DoubleSide }), 'trim'), true, NEAR_CARS * 4); this.driver = mk(driverGeometry(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })), false, NPCS);
    const K = patrolKit(), lamp = () => patch(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.kit = { livery: mk(K.livery, patch(new THREE.MeshStandardMaterial({ map: K.map, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.38, metalness: 0.1 })), false, COPS), bar: mk(K.bar, trim, false, COPS), left: mk(K.left, lamp(), false, COPS), right: mk(K.right, lamp(), false, COPS) };
    for (const q of [this.kit.left, this.kit.right]) q.setColorAt(0, new THREE.Color(1, 1, 1));
    // charco de luz delante de cada coche en marcha
    const pm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: U.uNight }, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform float uNight; varying vec2 v; void main(){ float x = abs(v.x-.5)*2.; float w = mix(.32,.95,v.y); float a = (1.-smoothstep(w*.3,w,x))*pow(1.-v.y,1.6)*smoothstep(0.,.08,v.y); gl_FragColor = vec4(vec3(1.,.9,.72)*a*.34*uNight,1.); }',
    });
    this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(7, 15).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.03, 9.6), pm, NPCS);
    this.pools.frustumCulled = false; this.pools.renderOrder = 2; this.pools.count = 0;
    scene.add(this.pools);

    for (const s of plan.parked) { const v = this.make(s.x, s.z, s.heading, false); v.y = ground(s.x, s.z); this.cars.push(v); }
    for (let i = 0; i < NPCS; i++) {
      const v = this.make(1e5, 0, 0, true); this.cars.push(v);
      for (let k = 0; k < 40 && !this.spawn(v, { x: plan.home.x, z: plan.home.z, fx: 0, fz: 0 }, 0); k++);
    }
    this.refresh(plan.home.x, plan.home.z);
  }

  private make(x: number, z: number, heading: number, npc: boolean): Vehicle {
    const type = this.rng.pick([0, 0, 0, 1, 1, 1, 2, 2, 3]), m = this.models[type];
    return {
      x, z, heading, vx: 0, vz: 0, w: 0, y: 0, halfL: m.halfL, halfW: m.halfW, mass: m.mass, inertia: m.mass * 1.75, type, plate: this.cars.length % 32,
      color: new THREE.Color(this.rng.pick(COLORS)), mode: 'parked', npc, speed: 0, cruise: this.rng.range(9, 13.5),
      lane: { e: this.net.edges[0], dir: 1, lane: 0, u: 0, off: 0 }, next: null, bend: 0, turn: null, braking: false, wait: 0, still: 0, near: false, cool: 0,
    };
  }

  /** Patrullero nuevo, guardado fuera del mapa hasta que haga falta. */
  addCop(): Vehicle {
    const v = this.make(1e5, 0, 0, true), m = this.models[0];
    Object.assign(v, { type: 0, halfL: m.halfL, halfW: m.halfW, mass: 1450, inertia: 1450 * 1.75, mode: 'cop', cop: true, cruise: 10.5 }); v.color.set(0xdde0e2); this.cars.push(v);
    return v;
  }
  /** Lo coloca circulando fuera de la vista. */
  dispatch(v: Vehicle, view: { x: number; z: number; fx: number; fz: number }) { for (let k = 0; k < 30; k++) if (this.spawn(v, view)) return true; return false; }

  private key(e: Edge, dir: number) { return e.id * 2 + (dir > 0 ? 0 : 1); }
  /** Quita los sentidos sin salida: el tráfico nunca entra donde tendría que dar la vuelta. */
  private openLanes() {
    const { edges, nodes } = this.net; for (const e of edges) if (!e.dead && e.kind !== 'pista') { this.open.add(e.id * 2); if (!e.oneway) this.open.add(e.id * 2 + 1); }
    for (let again = true; again;) { again = false; for (const k of [...this.open]) { const e = edges[k >> 1], n = nodes[k & 1 ? e.a : e.b]; if (!n.es.some((id) => id !== e.id && this.net.turnOk(e, n.id, edges[id]) && this.open.has(this.key(edges[id], edges[id].a === n.id ? 1 : -1)))) { this.open.delete(k); again = true; } } }
  }
  private signal(n: Node, edge: number): 0 | 1 | 2 {
    const p = n.phase[n.es.indexOf(edge)], t = (this.time + n.off) % (n.phases * PHASE) - p * PHASE; return t < 0 ? 0 : t < 9 ? 2 : t < 11 ? 1 : 0;
  }
  /** Lista corta de coches cercanos, para no recorrer los de toda la ciudad a cada paso. */
  private refresh(x: number, z: number) { this.lx = x; this.lz = z; this.lt = 0.3; this.local.length = 0; for (const v of this.cars) if (Math.abs(v.x - x) < 240 && Math.abs(v.z - z) < 240) this.local.push(v); }

  private spawn(v: Vehicle, view: { x: number; z: number; fx: number; fz: number }, min = 95): boolean {
    const r = this.rng;
    if (Math.hypot(view.x - this.ex, view.z - this.ez) > 40) {
      this.ex = view.x; this.ez = view.z; this.edges.length = 0; this.reach = 0;
      // en campo abierto se ve lejos: los coches entran y salen a más distancia, y son menos
      const q = this.net.nearest(view.x, view.z); this.span = isHilly(q.e) ? 420 : 230;
      for (const e of this.net.edges) { if (!this.open.has(e.id * 2) && !this.open.has(e.id * 2 + 1)) continue; const m = this.net.at(e, e.len / 2, 0, S); if (Math.hypot(m.x - view.x, m.z - view.z) > this.span + e.len / 2) continue; this.edges.push(e); this.reach += Math.min(e.len, this.span * 2) * e.lanes; }
      this.cap = clamp(Math.round(this.reach / (isHilly(q.e) ? 75 : 48)), 5, NPCS);
    }
    if (min && !v.cop) { let c = 0; for (const o of this.live) if (o !== v && o.npc && !o.cop && o.mode === 'drive' && Math.abs(o.x) < 9e4) c++; if (c >= this.cap) { if (v.x < 9e4) { this.free(v); v.mode = 'parked'; v.turn = null; v.x = 1e5; } return false; } }
    let k = r() * this.reach, e = this.edges[0]; for (const q of this.edges) { e = q; if ((k -= Math.min(q.len, this.span * 2) * q.lanes) <= 0) break; } if (!e) return false;
    const dir: 1 | -1 = !this.open.has(e.id * 2 + 1) || (this.open.has(e.id * 2) && r.chance(0.5)) ? 1 : -1, l: Lane = { e, dir, lane: r.int(0, e.lanes - 1), u: 0, off: 0 }, a = startSet(l) + 5, b = e.len - endSet(l) - 14; if (b - a < 4) return false;
    l.u = r.range(a, b); place(this.net, l, l.u, 0, S); const { x, z } = S, dx = x - view.x, dz = z - view.z, d = Math.hypot(dx, dz);
    if (d < min || d > this.span - 5) return false;
    if (min && (dx * view.fx + dz * view.fz) / d > 0.35 && d < this.span - 40) return false; // no aparecer a la vista
    for (const o of this.live) if (o !== v && (o.x - x) ** 2 + (o.z - z) ** 2 < 220) return false;
    this.free(v); Object.assign(v, { x, z, y: S.y, tilt: -Math.atan(S.up!), fall: 0, lane: l, mode: 'drive', turn: null, vx: 0, vz: 0, w: 0, wait: 0, still: 0, near: false, cool: 0, speed: v.cruise * (e.kind === 'autopista' ? 1.7 : 0.7), heading: Math.atan2(S.hx, S.hz) });
    if (!this.live.includes(v)) this.live.push(v);
    this.choose(v);
    return true;
  }
  private free(v: Vehicle) { for (const [n, o] of this.token) if (o === v) this.token.delete(n); }

  /** Elige por dónde seguir en el próximo cruce. */
  private choose(v: Vehicle) {
    const l = v.lane, n = this.net.nodes[endNode(l)], h = this.net.leave(l.e, n.id) + Math.PI, list: { e: Edge; dir: 1 | -1; a: number }[] = [];
    for (const id of n.es) { const e = this.net.edges[id], dir = e.a === n.id ? 1 : -1; if (id === l.e.id || !this.open.has(this.key(e, dir)) || !this.net.turnOk(l.e, n.id, e)) continue; list.push({ e, dir, a: wrapAngle(this.net.leave(e, n.id) - h) }); }
    if (!list.length) { v.next = null; return; }
    // en dos carriles, el de dentro gira a la izquierda y el de fuera a la derecha
    const soft = list.filter((q) => Math.abs(q.a) < 2.5), two = l.e.lanes > 1, fit = soft.filter((q) => !two || Math.abs(q.a) < 0.6 || (q.a < 0 && q.e.kind !== 'enlace' ? l.lane === 0 : l.lane > 0)).filter((q) => q.e.kind !== 'enlace' || l.lane > 0 || !two), from = fit.length ? fit : soft.length ? soft : list;
    let sum = 0; const w = from.map((q) => { const k = (Math.abs(q.a) < 0.6 ? 3 : 1) * (q.e.kind === 'enlace' ? 0.12 : q.e.kind === 'barrio' ? 0.35 : q.e.kind === 'avenida' ? 1.6 : 1); sum += k; return k; }); let k = this.rng() * sum, i = 0; while (i < from.length - 1 && (k -= w[i]) > 0) i++;
    const q = from[i]; v.bend = q.a; v.next = { e: q.e, dir: q.dir, lane: q.e.lanes < 2 ? 0 : l.e.kind === 'enlace' ? q.e.lanes - 1 : Math.abs(q.a) < 0.6 ? (two ? l.lane : this.rng.int(0, 1)) : q.a > 0 ? q.e.lanes - 1 : 0, u: 0, off: 0 }; v.next.u = Math.min(startSet(v.next) + 0.4, q.e.len / 2);
  }

  update(dt: number, player: Obb & { speed: number }, people: { x: number; z: number }[], own: Obb | null, view: { x: number; z: number; fx: number; fz: number }) {
    this.time += dt; const sec = Math.floor(this.time);
    if (sec !== this.sig || Math.hypot(view.x - this.sx, view.z - this.sz) > 45) { this.sig = sec; this.sx = view.x; this.sz = view.z; this.setSignals((n, e) => this.signal(this.net.nodes[n], e), view.x, view.z); }
    this.live.length = 0; for (const v of this.cars) if (v.mode !== 'parked' || v.npc || v.taken) this.live.push(v);
    if ((this.lt -= dt) < 0 || Math.hypot(view.x - this.lx, view.z - this.lz) > 20) this.refresh(view.x, view.z);
    for (const v of this.cars) {
      v.cool = Math.max(0, v.cool - dt);
      if (v.mode === 'drive') this.drive(v, dt, player, people, own);
      else if (v.mode === 'loose') this.slide(v, dt);
      else if (v.npc && v.mode === 'parked') v.still += dt;
      if (v.mode === 'drive' || v.mode === 'loose') this.sway(v, dt); else if (v.mode === 'parked' && v.lean?.vp !== undefined && Math.abs(v.lean.vp) + Math.abs(v.lean.vr!) + Math.abs(v.lean.roll) + Math.abs(v.lean.pitch) > 0.002) this.sway(v, dt);
      if (v.npc && v.mode !== 'cop') {
        const d = Math.hypot(v.x - view.x, v.z - view.z);
        const lost = d > this.span + 5 || (d > 90 && (v.wait > 16 || (v.mode !== 'drive' && v.still > 10)) && ((v.x - view.x) * view.fx + (v.z - view.z) * view.fz) / d < 0.3);
        if (lost) this.spawn(v, view);
      }
    }
  }

  private drive(v: Vehicle, dt: number, player: Obb & { speed: number }, people: { x: number; z: number }[], own: Obb | null) {
    const net = this.net, l = v.lane, s = Math.sin(v.heading), c = Math.cos(v.heading), k = l.e.kind;
    let target = v.cruise * (k === 'avenida' || k === 'carretera' ? 1.15 : k === 'barrio' ? 0.7 : k === 'autopista' ? 2.15 : k === 'enlace' ? 1.3 : 1); if (k === 'carretera' && l.e.len > 150) target *= 1.3;
    // obstáculo delante
    const range = v.turn ? 8 : 9 + v.speed * (v.speed > 15 ? 2.2 : 1.5);
    let gap = Infinity, blockedByPlayer = false;
    const look = (o: { x: number; z: number; y?: number }, half: number, isPlayer: boolean) => {
      const dx = o.x - v.x, dz = o.z - v.z, f = dx * s + dz * c;
      if (f < 0.5 || f > range + half + v.halfL) return;
      if (Math.abs(dx * c - dz * s) > (v.turn ? 1.5 : 1.75)) return;
      if (o.y !== undefined && Math.abs(o.y - v.y) > 2.6 + f * 0.12) return; // va por otro nivel
      const g = f - half - v.halfL;
      if (g < gap) { gap = g; blockedByPlayer = isPlayer; }
    };
    look(player, 2.3, true);
    if (own) look(own, 2.3, false);
    for (const p of people) look(p, 0.6, true);
    for (const o of this.live) if (o !== v && o.mode !== 'player') look(o, o.halfL, false);
    if (gap < range) target = Math.min(target, Math.max(0, (gap - 2.2) * 0.85));
    // con una sirena detrás, se arrima a la derecha y afloja
    let aside = 0;
    if (!v.turn) for (const o of this.live) if (o.siren && o !== v) { const dx = o.x - v.x, dz = o.z - v.z, f = dx * s + dz * c; if (f < 4 && f > -48 && Math.abs(dx * c - dz * s) < 7) { aside = 0.75; target = Math.min(target, 4); } }

    if (v.turn) {
      const t = v.turn; if (!this.flows(v)) target = Math.min(target, 5.6 + 7 * Math.max(0, 1 - Math.abs(v.bend) / 1.1));
      this.accelerate(v, target, dt); v.wait = v.speed < 0.4 ? v.wait + dt : 0;
      t.t = Math.min(1, t.t + (v.speed * dt) / t.len);
      const u = 1 - t.t, a = u * u * u, b = 3 * u * u * t.t, d = 3 * u * t.t * t.t, e = t.t ** 3;
      v.x = a * t.x0 + b * t.x1 + d * t.x2 + e * t.x3; v.z = a * t.z0 + b * t.z1 + d * t.z2 + e * t.z3;
      const p = u * u, q = 2 * u * t.t, r = t.t * t.t, tx = p * (t.x1 - t.x0) + q * (t.x2 - t.x1) + r * (t.x3 - t.x2), tz = p * (t.z1 - t.z0) + q * (t.z2 - t.z1) + r * (t.z3 - t.z2);
      const was = v.y; v.y = t.y0 + (t.y1 - t.y0) * t.t; if (isHilly(t.to.e)) v.y = damp(was, this.ground(v.x, v.z, v.y + 0.6), 14, dt); v.tilt = damp(v.tilt ?? 0, -Math.atan((t.y1 - t.y0) / t.len), 5, dt);
      if (tx * tx + tz * tz > 1e-6) v.heading = Math.atan2(tx, tz);
      v.vx = Math.sin(v.heading) * v.speed; v.vz = Math.cos(v.heading) * v.speed;
      if (t.t > 0.45 && isHilly(t.to.e) && this.token.get(t.node) === v) this.token.delete(t.node); // en los cruces largos del campo no se espera a que salga del todo
      if (t.t >= 1) { v.lane = t.to; v.turn = null; if (this.token.get(t.node) === v) this.token.delete(t.node); this.choose(v); }
      return;
    }

    const node = net.nodes[endNode(l)], edge = l.e.len - endSet(l) - l.u, flow = this.flows(v), real = node.es.length > 2 && !flow, stop = edge - (real ? 5.4 : 0.5) - v.halfL; // metros al cruce y a la línea
    const brake = (d: number) => { target = Math.min(target, d < 0.6 ? 0 : Math.sqrt(2 * 3.4 * d)); };
    if (!v.next) { this.choose(v); if (!v.next) { v.mode = 'parked'; v.still = 99; return; } }
    if (real && stop > -1.2 && stop < 45) {
      if (node.lights) { const g = this.signal(node, l.e.id); if (g === 0 || (g === 1 && stop > (v.speed * v.speed) / 9)) brake(stop); }
      else if (l.e.kind === 'enlace' && v.next.e.kind === 'autopista') { // incorporación: cede a quien viene por el carril de fuera
        if (stop < 40 && v.wait < 7) for (const o of this.live) if (o !== v && o.mode === 'drive' && Math.abs(o.y - v.y) < 3 && (o.turn ? o.turn.node === node.id && o.turn.to.e === v.next.e && o.turn.t < 0.8 : endNode(o.lane) === node.id && o.lane.e.kind === 'autopista' && o.lane.lane > 0 && this.net.turnOk(o.lane.e, node.id, v.next.e) && o.lane.e.len - o.lane.u < 18 + o.speed * 2.2)) { brake(stop); break; }
      } else if ((!l.e.oneway || l.e.kind === 'enlace') && stop < 16) {
        // sin semáforo pasa uno cada vez; en las rotondas, primero quien ya está dentro
        const who = this.token.get(node.id), taken = who && who !== v && (who.mode === 'drive' && (who.turn ? who.turn.node === node.id && !(who.turn.t > 0.45 && isHilly(who.turn.to.e)) : endNode(who.lane) === node.id));
        let ring = false; if (node.es.some((i) => net.edges[i].oneway && net.edges[i].kind !== 'enlace')) for (const o of this.live) if (o !== v && o.mode === 'drive' && ((o.turn && o.turn.node === node.id) || (!o.turn && o.lane.e.oneway && o.lane.e.kind !== 'enlace' && endNode(o.lane) === node.id && o.lane.e.len - o.lane.u < 24))) { ring = true; break; }
        if ((taken || ring) && v.wait < 9) brake(stop); else if (!taken && stop < 9 && gap > stop - 0.5) this.token.set(node.id, v);
      }
    }
    if (!flow && Math.abs(v.bend) > 0.3 && edge < 26) target = Math.min(target, 5.6 + 7 * Math.max(0, 1 - Math.abs(v.bend) / 1.1) + Math.max(0, edge) * 0.25);
    // giro a la izquierda con semáforo: ceder a quien viene de frente
    if (node.lights && v.bend < -0.6 && edge < 1.5 && edge > -0.5 && v.wait < 6) for (const o of this.live) if (o.mode === 'drive' && !o.turn && o !== v && o.lane.e !== l.e && endNode(o.lane) === node.id && o.speed > 2 && o.bend > -0.6 && node.phase[node.es.indexOf(o.lane.e.id)] === node.phase[node.es.indexOf(l.e.id)] && o.lane.e.len - o.lane.u - endSet(o.lane) < 22) { target = 0; break; }
    // afloja en las curvas
    place(net, l, l.u, 0, S); const h0 = Math.atan2(S.hx, S.hz); place(net, l, Math.min(l.e.len, l.u + 9 + v.speed * 0.6), 0, S); const turn = Math.abs(wrapAngle(Math.atan2(S.hx, S.hz) - h0)); if (turn > 0.08) target = Math.min(target, Math.sqrt((3.4 * (9 + v.speed * 0.6)) / turn));
    this.accelerate(v, target, dt);
    v.wait = v.speed < 0.4 ? v.wait + dt : 0;
    if (blockedByPlayer && v.speed < 0.5 && v.wait > 2.5 && v.wait % 5 < dt) this.onHorn?.(Math.hypot(v.x - player.x, v.z - player.z));

    l.u += v.speed * dt; const was = l.off; l.off = damp(l.off, aside, 1.6, dt); place(net, l, l.u, l.off, S);
    v.x = S.x; v.z = S.z; v.y = S.y!; v.tilt = damp(v.tilt ?? 0, -Math.atan(S.up!), 5, dt); v.heading = Math.atan2(S.hx, S.hz) - clamp(dt > 0 ? (l.off - was) / dt / Math.max(v.speed, 3) : 0, -0.2, 0.2) * Math.min(1, v.speed / 5);
    v.vx = Math.sin(v.heading) * v.speed; v.vz = Math.cos(v.heading) * v.speed;

    if (l.u >= l.e.len - endSet(l) - 0.01) {
      const to = v.next, y0 = v.y, x0 = v.x, z0 = v.z, hx = S.hx, hz = S.hz; place(net, to, to.u, 0, S); const D = Math.hypot(S.x - x0, S.z - z0), H = D * (0.34 + 0.06 * Math.min(1, Math.abs(v.bend)));
      v.turn = { y0, y1: S.y!, x0, z0, x1: x0 + hx * H, z1: z0 + hz * H, x2: S.x - S.hx * H, z2: S.z - S.hz * H, x3: S.x, z3: S.z, t: 0, len: Math.max(0.5, D * (1 + 0.045 * v.bend * v.bend)), node: node.id, to }; v.next = null;
      if (this.token.get(node.id) === undefined && real && !node.lights) this.token.set(node.id, v);
    }
  }

  /** Sigue por la autopista: ni para ni frena en los enlaces. */
  private flows(v: Vehicle) { const to = v.turn?.to ?? v.next; return v.lane.e.kind === 'autopista' && !!to && (to.e.kind === 'autopista' || to.e.kind === 'enlace'); }

  /** Pisa y suelta los pedales con progresión; solo frena en seco si hace falta. */
  private accelerate(v: Vehicle, target: number, dt: number) {
    const max = target > v.speed ? 2.6 : target < v.speed - 4 ? 9 : 5, want = clamp((target - v.speed) * 3.2, -max, max), a = v.acc ?? 0, jerk = want < a ? 26 : 9;
    v.acc = a + clamp(want - a, -jerk * dt, jerk * dt);
    v.braking = v.acc < -0.5 || v.speed < 0.3;
    v.speed = Math.max(0, v.speed + v.acc * dt);
    if (v.speed < 0.06 && target < 0.05) { v.speed = 0; v.acc = 0; }
  }
  /** Balanceo de la carrocería: cabecea al frenar, se inclina en las curvas y encaja los golpes. */
  private sway(v: Vehicle, dt: number) {
    if (dt <= 0) return; const s = Math.sin(v.heading), c = Math.cos(v.heading), loose = v.mode === 'loose';
    const f = loose ? v.vx * s + v.vz * c : v.speed, l = (v.lean ??= { pitch: 0, roll: 0, steer: 0, vp: 0, vr: 0, v0: f, h0: v.heading, al: 0, at: 0 }); l.vp ??= 0; l.vr ??= 0;
    const turn = clamp(wrapAngle(v.heading - (l.h0 ?? v.heading)) / dt, -2.5, 2.5), al = clamp((f - (l.v0 ?? f)) / dt, -45, 45); l.h0 = v.heading; l.v0 = f;
    l.al = damp(l.al ?? 0, al, 14, dt); l.at = damp(l.at ?? 0, turn * f, 8, dt); l.steer = damp(l.steer, f > 0.5 && !loose ? clamp(Math.atan((turn * 2.7) / Math.max(f, 2)), -0.55, 0.55) : l.steer, 7, dt);
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) { l.vp += (-118 * l.pitch - 7.5 * l.vp - l.al * 0.72) * h; l.vr += (-105 * l.roll - 7 * l.vr + l.at * 1.05) * h; l.pitch += l.vp * h; l.roll += l.vr * h; }
    l.pitch = clamp(l.pitch, -0.12, 0.12); l.roll = clamp(l.roll, -0.14, 0.14);
  }

  /** Coche golpeado: patina hasta pararse. */
  private slide(v: Vehicle, dt: number) {
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    let f = v.vx * s + v.vz * c, l = v.vx * c - v.vz * s;
    const br = (x: number, a: number) => Math.sign(x) * Math.max(0, Math.abs(x) - a * dt);
    f = br(f, 4.5); l = br(l, 9); v.w = br(v.w, 3.2) * Math.exp(-0.8 * dt);
    v.vx = f * s + l * c; v.vz = f * c - l * s;
    v.x += v.vx * dt; v.z += v.vz * dt; v.heading = wrapAngle(v.heading + v.w * dt);
    collideStatic(v, this.grid);
    const g = this.ground(v.x, v.z, v.y), gf = this.ground(v.x + s * 1.3, v.z + c * 1.3, v.y), gb = this.ground(v.x - s * 1.3, v.z - c * 1.3, v.y); if (v.y > g + 0.12) { v.fall = (v.fall ?? 0) + 9.8 * dt; v.y = Math.max(g, v.y - v.fall * dt); } else { v.fall = 0; v.y = damp(v.y, g, 18, dt); v.tilt = damp(v.tilt ?? 0, Math.atan((gb - gf) / 2.6), 9, dt); }
    v.speed = Math.hypot(v.vx, v.vz); v.braking = true;
    if (v.speed > 1) for (const o of this.local) if (o !== v && o.mode !== 'player' && o.mode !== 'cop' && Math.abs(o.x - v.x) < 6 && Math.abs(o.z - v.z) < 6 && collideBodies(v, o) > 0.5) { o.mode = 'loose'; o.still = 0; }
    if (v.speed < 0.15 && Math.abs(v.w) < 0.05) {
      v.vx = v.vz = v.w = 0; v.still += dt;
      if (v.still > 1.5) {
        const l = v.lane, near = v.turn ? null : this.net.nearest(v.x, v.z, (e) => e === l.e); if (near) roadY = this.net.height(near.e, near.s); this.free(v);
        const u = near ? (l.dir > 0 ? near.s : l.e.len - near.s) : 0, off = near ? near.off * l.dir - laneOf(l.e, l.lane) : 9; if (near) place(this.net, l, u, 0, S);
        if (v.npc && near && Math.abs(roadY - v.y) < 0.6 && Math.abs(off) < 1.6 && Math.abs(wrapAngle(Math.atan2(S.hx, S.hz) - v.heading)) < 0.45 && l.e.len - endSet(l) - u > 1) { v.mode = 'drive'; v.speed = 0; v.acc = 0; l.u = u; l.off = off; } // reanuda la marcha
        else v.mode = 'parked';
      }
    } else v.still = 0;
  }

  /** Choque del coche del jugador contra cualquier vehículo cercano. */
  collide(p: Body, onHit: (h: Hit, v: Vehicle) => void) {
    for (const v of this.local) {
      if (v.mode === 'player' || v.mode === 'cop' || Math.abs(v.x - p.x) > 6 || Math.abs(v.z - p.z) > 6 || Math.abs(v.y - (p.y ?? 0)) > 2) continue;
      const imp = collideBodies(p, v, (h) => onHit(h, v));
      if (imp > 0) { v.near = false; v.cool = 3; }
      if (imp > 0.6 && v.mode !== 'loose') { v.mode = 'loose'; v.still = 0; }
      if (v.mode !== 'loose' && imp > 0) { v.vx = v.vz = v.w = 0; }
    }
  }

  /** Detecta adelantamientos por los pelos. */
  nearMiss(p: Obb & { y: number; vx: number; vz: number }, cb: (v: Vehicle, moving: boolean) => void) {
    big.x = p.x; big.z = p.z; big.heading = p.heading; big.halfL = p.halfL; big.halfW = p.halfW + 0.85;
    for (const v of this.local) {
      if (v.mode === 'player') continue;
      if (Math.abs(v.y - p.y) > 2 || Math.abs(v.x - p.x) > 7 || Math.abs(v.z - p.z) > 7) { v.near = false; continue; }
      if (v.cool > 0 || v.mode === 'loose') continue;
      const close = !!obbContact(big, v, ct), rel = Math.hypot(p.vx - v.vx, p.vz - v.vz);
      if (close && rel > 14) v.near = true;
      else if (!close && v.near) { v.near = false; v.cool = 3; if (rel > 12) cb(v, v.mode === 'drive' && v.speed > 1); }
    }
  }

  /** Retira el tráfico de alrededor de un punto; reaparece lejos. */
  clear(x: number, z: number, r: number) { for (const v of this.cars) if (v.npc && !v.cop && Math.hypot(v.x - x, v.z - z) < r) { this.free(v); v.mode = 'parked'; v.turn = null; v.still = 99; v.x = 1e5; } }

  /** Empuja al peatón fuera de los coches. Devuelve el que le da un golpe en marcha, si lo hay. */
  pushPerson(o: { x: number; y: number; z: number }, r: number, extra: (Obb & { y: number; vx: number; vz: number })[]): { vx: number; vz: number; side: number } | null {
    let hit: { vx: number; vz: number; side: number } | null = null;
    const test = (b: Obb & { y: number; vx: number; vz: number }) => {
      if (Math.abs(o.y - b.y) > 1.7) return;
      const dx = o.x - b.x, dz = o.z - b.z; if (dx * dx + dz * dz > 12) return;
      const s = Math.sin(b.heading), c = Math.cos(b.heading), f = dx * s + dz * c, l = dx * c - dz * s;
      const pf = b.halfL + r - Math.abs(f), pl = b.halfW + r - Math.abs(l);
      if (pf <= 0 || pl <= 0) return;
      if (Math.hypot(b.vx, b.vz) > 3 && dx * b.vx + dz * b.vz > 0) hit = { vx: b.vx, vz: b.vz, side: Math.sign(dx * b.vz - dz * b.vx) || 1 };
      if (pl < pf) { const k = pl * (l < 0 ? -1 : 1); o.x += c * k; o.z -= s * k; } else { const k = pf * (f < 0 ? -1 : 1); o.x += s * k; o.z += c * k; }
    };
    for (const v of this.local) if (v.mode !== 'player') test(v);
    for (const e of extra) test(e);
    return hit;
  }

  /** Vehículo más próximo al que se puede subir desde un punto. */
  nearest(x: number, y: number, z: number, max: number): Vehicle | null {
    let best: Vehicle | null = null, bd = max;
    for (const v of this.local) {
      const dx = x - v.x, dz = z - v.z; if (dx * dx + dz * dz > 30 || Math.abs(v.y - y) > 1.7 || Math.hypot(v.vx, v.vz) > 4.5 || (v.cop && v.npc)) continue;
      const s = Math.sin(v.heading), c = Math.cos(v.heading), d = Math.hypot(Math.max(0, Math.abs(dx * s + dz * c) - v.halfL), Math.max(0, Math.abs(dx * c - dz * s) - v.halfW));
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
  /** Coches cerca de un punto. */
  around(x: number, z: number, r: number, out: Vehicle[]) { for (const v of this.local) if (v.mode !== 'player' && Math.abs(v.x - x) < r && Math.abs(v.z - z) < r) out.push(v); return out; }
  spec(type: number) { const m = this.models[type], z = m.hubs.map((h) => h.z); return { front: Math.max(...z), rear: -Math.min(...z), track: Math.abs(m.hubs[0].x), rad: m.wheelRad }; }
  /** El jugador se queda con un vehículo. Devuelve si llevaba conductor. */
  take(v: Vehicle): boolean {
    const had = v.npc; v.mode = 'player'; v.npc = false; v.turn = null; v.speed = 0; v.taken = this.time;
    // el tráfico repone el coche robado y retira los abandonados más antiguos
    if (had) { this.cars.push(this.make(1e5, 0, 0, true)); }
    const left = this.cars.filter((o) => o.taken && o !== v).sort((a, b) => a.taken! - b.taken!);
    if (left.length > 4) { this.cars.splice(this.cars.indexOf(left[0]), 1); this.lt = 0; }
    return had;
  }
  leave(v: Vehicle) { v.mode = 'loose'; v.still = 0; v.lean = undefined; v.npc = false; }

  /** Rellena las instancias con lo que está cerca y delante de la cámara. */
  sync(cam: THREE.Camera, night: number, sol: THREE.Vector3) {
    cam.getWorldDirection(dirV); vista.mira(cam, sol); const halo = night > 0.05 ? 18 : 3.6; // de noche, hasta donde llega el charco de los faros
    const n = this.meshes.map(() => 0), hd = 0.35 + night * 6.5;
    let pools = 0, wheels = 0, drivers = 0, cops = 0; const far = this.meshes.map(() => 0);
    const fl = Math.hypot(dirV.x, dirV.z) || 1, fx = dirV.x / fl, fz = dirV.z / fl;
    for (const v of this.cars) {
      const dx = v.x - cam.position.x, dz = v.z - cam.position.z, d2 = dx * dx + dz * dz;
      if (d2 > this.span * this.span) continue;
      if (d2 > 55 * 55 && (dx * fx + dz * fz) < Math.sqrt(d2) * 0.45) continue;
      if (!vista.toca(v.x, v.y + 0.8, v.z, halo)) continue;
      const lod = v.type + (d2 > LOD * LOD ? this.models.length / 2 : 0), k = n[lod]; if (k >= MAX) continue;
      n[lod]++;
      if (v.lean) M.makeRotationFromEuler(eul.set(v.lean.pitch + (v.mode === 'player' || v.mode === 'cop' ? 0 : v.tilt ?? 0), v.heading, v.lean.roll, 'YXZ')); else M.makeRotationFromEuler(eul.set(v.tilt ?? 0, v.heading, 0, 'YXZ'));
      M.setPosition(v.x, v.y, v.z);
      const m = this.meshes[lod];
      for (const q of [m.paint, m.trim, m.glass, m.head, m.tail, m.plates]) q.setMatrixAt(k, M);
      const pn = v.plate; m.plates.setColorAt(k, col.setRGB((pn % 4) / 4, Math.floor(pn / 4) / 8, 0));
      const T = this.models[v.type], moved = v.px === undefined ? 0 : (v.x - v.px) * Math.sin(v.heading) + (v.z - v.pz!) * Math.cos(v.heading);
      if (Math.abs(moved) < 3) v.roll = ((v.roll ?? 0) + moved / T.wheelRad) % (Math.PI * 2);
      v.px = v.x; v.pz = v.z;
      if (d2 < NEAR * NEAR && wheels < NEAR_CARS * 4) for (const [i, h] of T.hubs.entries()) {
        // la rueda va con la carrocería y solo sube o baja dentro de su hueco; en el tráfico, lo justo para no despegarse del suelo
        const L = v.lean, up = !L ? 0 : L.travel ? L.travel[i] : clamp(h.z * L.pitch - h.x * L.roll, -DROOP, BUMP);
        W.makeRotationFromEuler(eul.set((h.x < 0 ? -1 : 1) * v.roll!, (h.x < 0 ? Math.PI : 0) + (h.z > 0 && v.lean ? v.lean.steer : 0), 0, 'YXZ')).scale(tmpS.setScalar(T.wheelRad / SPORT_WHEEL.rad)).setPosition(h.x, h.y + up, h.z);
        this.wheel.setMatrixAt(wheels++, W.premultiply(M));
      } else m.wheels.setMatrixAt(far[lod]++, M);
      const on = v.npc || v.mode === 'player';
      if (on && d2 < 60 * 60 && drivers < NPCS) this.driver.setMatrixAt(drivers++, W.makeTranslation(T.driver).premultiply(M));
      m.paint.setColorAt(k, v.color);
      if (v.cop && cops < COPS) {
        const K = this.kit, t = this.time + v.plate * 0.37, beat = (t * 2.1) % 1, blink = (t * 11) % 1 < 0.62, dim = 0.09;
        for (const q of Object.values(K)) q.setMatrixAt(cops, M);
        for (const [q, side] of [[K.left, beat < 0.5], [K.right, beat >= 0.5]] as const) { const b = v.siren && side && blink ? 9 : dim; q.setColorAt(cops, col.setRGB(b * 0.06, b * 0.22, b)); }
        cops++;
      }
      const h = on ? hd : 0.3 * (1 - night * 0.8); m.head.setColorAt(k, col.setRGB(h, h * 0.95, h * 0.86));
      const t = on && v.braking ? 4.5 : on ? 0.22 + night * 1.3 : 0.16 * (1 - night * 0.6); m.tail.setColorAt(k, col.setRGB(t, t * 0.045, t * 0.03));
      if (on && v.mode !== 'parked' && pools < NPCS && night > 0.05 && d2 < 150 * 150) this.pools.setMatrixAt(pools++, M);
    }
    this.meshes.forEach((m, i) => {
      m.wheels.count = far[i]; m.wheels.visible = far[i] > 0; m.wheels.instanceMatrix.needsUpdate = true;
      for (const q of [m.paint, m.trim, m.glass, m.head, m.tail, m.plates]) { q.count = n[i]; q.visible = n[i] > 0; q.instanceMatrix.needsUpdate = true; if (q.instanceColor) q.instanceColor.needsUpdate = true; }
    });
    for (const [q, c] of [[this.wheel, wheels], [this.driver, drivers]] as const) { q.count = c; q.visible = c > 0; q.instanceMatrix.needsUpdate = true; }
    for (const q of Object.values(this.kit)) { q.count = cops; q.visible = cops > 0; q.instanceMatrix.needsUpdate = true; if (q.instanceColor) q.instanceColor.needsUpdate = true; }
    this.pools.count = pools; this.pools.visible = pools > 0; this.pools.instanceMatrix.needsUpdate = true;
  }
}
let roadY = 0;
const vista = new Encuadre();
const big: Obb = { x: 0, z: 0, heading: 0, halfL: 0, halfW: 0 };
const ct: Contact = { nx: 0, nz: 0, depth: 0, px: 0, pz: 0 };
const W = new THREE.Matrix4(), eul = new THREE.Euler(), tmpS = new THREE.Vector3();
const M = new THREE.Matrix4(), dirV = new THREE.Vector3(), col = new THREE.Color();
