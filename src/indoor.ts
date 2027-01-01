/** Interiores: entra y sale de las salas, las construye cuando hacen falta y resuelve lo que se puede hacer dentro. */
import * as THREE from 'three';
import { ColliderGrid } from './core/collision';
import type { Models } from './core/models';
import type { SaveData } from './core/save';
import { Figure } from './entities/figure';
import { WalkBody } from './entities/player';
import { SHOPS } from './gameplay/shops';
import { falarPt } from './world/rio/idioma';
import type { Pipeline } from './render/pipeline';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Furniture } from './world/furniture';
import { homeRoom } from './world/homeRoom';
import { CURB, type ShopDoor } from './world/plan';
import { Room, roomEnv, type Spot } from './world/room';
import { shopRoom } from './world/shopRooms';

/** Lejos de la ciudad: las texturas en coordenadas de mundo no interfieren. */
const X = 6000, HOME = -1;
/** Corte de la calle: por fuera de la fachada, para no ver el escaparate por detrás. */
const OUT = 0.06;
const MP = new THREE.Matrix4(), DV = new THREE.Vector3();
/** Quién atiende cada local, por índice de modelo. */
const CLERKS: Record<number, number> = { 0: 9, 1: 5, 2: 11, 3: 3, 6: 2, 9: 4, 10: 0, 12: 6, 14: 10, 15: 1, 18: 9, 20: 7, 21: 8, 23: 5, 24: 11 };

interface Inside { room: Room; walk: WalkBody; grid: ColliderGrid; x: number; z: number; clerk: Figure | null; head: number; door: Spot }

export class Indoor {
  readonly scene = new THREE.Scene();
  readonly furniture = new Furniture();
  now: Inside | null = null;
  shop = HOME;
  door: ShopDoor | null = null;
  /** Luz rebotada: ilumina techos y paredes. */
  private bounce = new THREE.HemisphereLight(0xfff4e6, 0xd8c4a8, 0.68);
  /** Cámara que ve la calle desde el mismo punto que la de dentro, y el cristal en el que se proyecta. */
  readonly out = new THREE.PerspectiveCamera(); private pane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; private target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 2 });
  private toCity = new THREE.Matrix4(); private face = new THREE.Plane(); private frustum = new THREE.Frustum(); private paneBox = new THREE.Box3();
  /** Sol que entra por el escaparate y claridad del cielo. */
  private sun = new THREE.DirectionalLight(0xffffff, 0); private glow = new THREE.SpotLight(0xffffff, 0, 14, 1.25, 1, 1.1);
  private cache = new Map<number, Inside>(); private homeKey = ''; private t = 0;

  constructor(private pipe: Pipeline, private models: Models) {
    this.scene.fog = new THREE.FogExp2(0x000000, 1e-6); this.scene.environment = roomEnv(pipe.renderer); this.scene.environmentIntensity = 0.42; this.scene.add(this.bounce);
    this.pane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { tCity: { value: this.target.texture }, uRes: { value: new THREE.Vector2(1, 1) }, uK: { value: 1 } },
      vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D tCity; uniform vec2 uRes; uniform float uK; void main(){ gl_FragColor = vec4(min(texture2D(tCity, gl_FragCoord.xy / uRes).rgb * uK, vec3(30.0)), 1.0); }',
    }));
    this.pane.frustumCulled = false; this.scene.add(this.pane);
    const L = this.sun; L.castShadow = true; L.shadow.mapSize.set(2048, 2048); L.shadow.bias = -0.0005; L.shadow.normalBias = 0.02; L.shadow.radius = 2.5; const c = L.shadow.camera; c.left = c.bottom = -8; c.right = c.top = 8; c.near = 1; c.far = 40;
    this.scene.add(L, L.target, this.glow, this.glow.target);
  }
  get home() { return this.shop === HOME; }

  /** Prepara la sala que hay detrás de una puerta. */
  async enter(d: ShopDoor, save: SaveData): Promise<Inside> {
    await this.furniture.load();
    this.shop = d.shop; this.door = d;
    const key = d.shop === HOME ? JSON.stringify([save.home, save.extras]) : '';
    if (d.shop === HOME && key !== this.homeKey) { this.drop(HOME); this.homeKey = key; }
    let i = this.cache.get(d.shop); if (!i) this.cache.set(d.shop, (i = this.build(d.shop, save)));
    if (this.now) this.now.room.group.visible = false; this.now = i; i.room.group.visible = true;
    // la sala está lejos de la ciudad: esta matriz lleva cada punto de dentro a su sitio real en la calle
    this.toCity.makeRotationY(Math.atan2(-d.nx, -d.nz)).setPosition(d.x, CURB, d.z).multiply(new THREE.Matrix4().makeTranslation(-i.x - i.door.x, 0, -i.z));
    this.face.setComponents(d.nx, 0, d.nz, -(d.nx * d.x + d.nz * d.z) - OUT);
    const { W, H } = i.room; this.pane.position.set(i.x, H / 2, i.z - 0.2); this.pane.rotation.y = 0; this.pane.scale.set(W + 1, H + 0.6, 1); this.paneBox.setFromCenterAndSize(this.pane.position, new THREE.Vector3(W, H, 0.4));
    i.walk.place(i.x + i.door.x, i.z + 1.45, 0); i.walk.heading = 0;
    return i;
  }
  /** Rehace la casa sin salir de ella. */
  rebuildHome(save: SaveData): Inside {
    const old = this.now!, { x, z } = old.walk; this.drop(HOME); this.homeKey = JSON.stringify([save.home, save.extras]); const i = this.build(HOME, save); this.cache.set(HOME, i); this.now = i; i.walk.place(x, z, 0); i.walk.heading = old.walk.heading;
    return i;
  }
  private drop(k: number) {
    const i = this.cache.get(k); if (!i) return; this.scene.remove(i.room.group); this.cache.delete(k);
    i.room.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && Object.values(i.room.mats).includes(m.material as THREE.Material)) m.geometry.dispose(); const l = o as THREE.SpotLight; if (l.isLight && l.shadow) l.dispose(); });
  }
  private build(k: number, save: SaveData): Inside {
    const x = X, z = (k + 1) * 40; let room: Room, clerk: Figure | null = null, head = Math.PI;
    if (k === HOME) falarPt(false), (room = homeRoom(save, this.furniture));
    else {
      const s = shopRoom(k, SHOPS[k].layout, this.furniture); room = s.room; head = s.clerk.h;
      const rig = this.models.people[CLERKS[k] ?? 0], o = clone(rig.scene); o.scale.setScalar(0.01); clerk = new Figure(o, new Map([...rig.clips].filter(([n]) => n === 'quieto' || n === 'mirar')));
      clerk.root.position.set(s.clerk.x, 0, s.clerk.z); clerk.root.rotation.y = s.clerk.h; room.group.add(clerk.root);
    }
    room.group.position.set(x, 0, z); this.scene.add(room.group);
    const grid = new ColliderGrid(room.boxes.map((b) => ({ ...b, x0: b.x0 + x, x1: b.x1 + x, z0: b.z0 + z, z1: b.z1 + z })));
    const walk = new WalkBody(grid, () => 0, { x0: x - 40, x1: x + 40, z0: z - 2, z1: z + 30 });
    return { room, walk, grid, x, z, clerk, head, door: room.spots.find((s) => s.act === 'salir')! };
  }
  /** Punto de interacción más cercano. */
  spot(): Spot | null {
    const i = this.now; if (!i) return null; let best: Spot | null = null, bd = 9;
    for (const s of i.room.spots) { const d = Math.hypot(i.walk.x - i.x - s.x, i.walk.z - i.z - s.z); if (d < s.r && d / s.r < bd) { bd = d / s.r; best = s; } }
    return best;
  }
  update(dt: number) {
    const c = this.now?.clerk, i = this.now; if (!c || !i) return; this.t += dt;
    const g = this.t % 14 > 9.4;
    // se vuelve hacia el cliente
    const p = c.root.position, yaw = Math.atan2(i.walk.x - i.x - p.x, i.walk.z - i.z - p.z) - i.head, w = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    c.update(dt, g ? 'mirar' : 'quieto', { time: g ? Math.min(4.5, (this.t % 14) - 9.4) : undefined, look: { yaw: g ? 0 : Math.max(-0.9, Math.min(0.9, w)), pitch: 0, lean: 0 } });
  }
  /** Coloca la cámara de la calle. Devuelve false si el escaparate no se ve. */
  peek(cam: THREE.PerspectiveCamera): boolean {
    const o = this.out; cam.updateMatrixWorld(); o.matrixAutoUpdate = false; o.matrix.multiplyMatrices(this.toCity, cam.matrixWorld); o.matrix.decompose(o.position, o.quaternion, o.scale); o.updateMatrixWorld(true);
    o.fov = cam.fov; o.aspect = cam.aspect; o.near = cam.near; o.far = 1800; o.layers.mask = cam.layers.mask; o.updateProjectionMatrix();
    return this.frustum.setFromProjectionMatrix(MP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)).intersectsBox(this.paneBox) && cam.position.z > this.pane.position.z;
  }
  /** Dibuja la calle en vivo a través del escaparate: la perspectiva es exacta desde cualquier punto. */
  paint(city: THREE.Scene, exposure: number) { const u = this.pane.material.uniforms; this.out.updateProjectionMatrix(); this.pipe.portal(city, this.out, this.target, this.face, u.uRes.value); u.uK.value = exposure; }
  /** Luz de la calle dentro de la sala. `sun` viene del cielo real; `free` indica si algún edificio lo tapa. */
  daylight(sun: THREE.DirectionalLight, dir: THREE.Vector3, sky: THREE.Color, exposure: number, free: number) {
    const i = this.now!, { W, D } = i.room, L = this.sun, v = DV.copy(dir).transformDirection(MP.copy(this.toCity).invert()); // hacia el sol, en la sala
    const k = Math.max(0, -v.z) > 0.02 && v.y > 0 ? free : 0; L.color.copy(sun.color); L.intensity = sun.intensity * exposure * 0.9 * k;
    L.target.position.set(i.x, 0.5, i.z + D * 0.35); L.position.copy(L.target.position).addScaledVector(v, 20); L.target.updateMatrixWorld();
    const G = this.glow; G.color.copy(sky); const m = Math.max(sky.r, sky.g, sky.b, 1e-4); G.color.multiplyScalar(1 / m); G.intensity = Math.min(1, m * exposure) * 26; G.position.set(i.x, 2.1, i.z - 1.2); G.target.position.set(i.x, 0.6, i.z + D); G.target.updateMatrixWorld(); void W;
  }
  leave() { if (this.now) this.now.room.group.visible = false; this.now = null; this.shop = HOME; }
}
