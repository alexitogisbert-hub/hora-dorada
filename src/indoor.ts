/** Interiores: entra y sale de las salas, las construye cuando hacen falta y resuelve lo que se puede hacer dentro. */
import * as THREE from 'three';
import { ColliderGrid } from './core/collision';
import type { Models } from './core/models';
import type { SaveData } from './core/save';
import { Figure } from './entities/figure';
import { WalkBody } from './entities/player';
import { SHOPS } from './gameplay/shops';
import type { Pipeline } from './render/pipeline';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Furniture } from './world/furniture';
import { homeRoom } from './world/homeRoom';
import type { ShopDoor } from './world/plan';
import { Room, roomEnv, type Spot } from './world/room';
import { shopRoom } from './world/shopRooms';

/** Lejos de la ciudad: las texturas en coordenadas de mundo no interfieren. */
const X = 6000, HOME = -1;
/** Quién atiende cada local, por índice de modelo. */
const CLERKS: Record<number, number> = { 0: 8, 1: 2, 2: 9, 3: 1, 6: 4, 9: 3, 10: 0, 12: 7, 14: 8, 15: 5, 18: 6, 20: 8, 21: 2, 23: 1, 24: 9 };

interface Inside { room: Room; walk: WalkBody; grid: ColliderGrid; x: number; z: number; clerk: Figure | null; head: number; door: Spot }

export class Indoor {
  readonly scene = new THREE.Scene();
  readonly furniture = new Furniture();
  now: Inside | null = null;
  shop = HOME;
  door: ShopDoor | null = null;
  /** Luz rebotada: ilumina techos y paredes. */
  private bounce = new THREE.HemisphereLight(0xfff4e6, 0xd8c4a8, 0.68);
  private view: THREE.Mesh; private target = new THREE.WebGLRenderTarget(2048, 512, { type: THREE.HalfFloatType, samples: 4 });
  private cache = new Map<number, Inside>(); private homeKey = ''; private t = 0;

  constructor(private pipe: Pipeline, private models: Models) {
    this.scene.fog = new THREE.FogExp2(0x000000, 1e-6); this.scene.environment = roomEnv(pipe.renderer); this.scene.environmentIntensity = 0.42; this.scene.add(this.bounce);
    // la calle, tal como estaba al entrar, detrás de los cristales
    this.view = new THREE.Mesh(new THREE.PlaneGeometry(52, 13), new THREE.MeshBasicMaterial({ map: this.target.texture })); this.scene.add(this.view);
  }
  get home() { return this.shop === HOME; }

  /** Fotografía la calle desde la puerta y prepara la sala. */
  async enter(d: ShopDoor, save: SaveData, exposure: number): Promise<Inside> {
    await this.furniture.load();
    this.shop = d.shop; this.door = d;
    const c = new THREE.PerspectiveCamera(53.13, 4, 0.1, 1500); c.layers.enable(1); c.position.set(d.x - d.nx * 0.4, 1.62, d.z - d.nz * 0.4); c.lookAt(d.x + d.nx * 10, 1.62, d.z + d.nz * 10); c.updateMatrixWorld();
    this.pipe.snapshot(c, this.target);
    (this.view.material as THREE.MeshBasicMaterial).color.setScalar(exposure * 0.95);
    const key = d.shop === HOME ? JSON.stringify([save.home, save.extras]) : '';
    if (d.shop === HOME && key !== this.homeKey) { this.drop(HOME); this.homeKey = key; }
    let i = this.cache.get(d.shop); if (!i) this.cache.set(d.shop, (i = this.build(d.shop, save)));
    if (this.now) this.now.room.group.visible = false; this.now = i; i.room.group.visible = true;
    // la fotografía es plana: se coloca donde coincide el horizonte con la altura de los ojos
    this.view.position.set(i.x + i.door.x, 1.62, i.z - 13); this.view.rotation.y = 0;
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
    if (k === HOME) room = homeRoom(save, this.furniture);
    else {
      const s = shopRoom(k, SHOPS[k].layout, this.furniture); room = s.room; head = s.clerk.h;
      const rig = this.models.people[CLERKS[k] ?? 0], o = clone(rig.scene); o.scale.setScalar(0.01); clerk = new Figure(o, new Map([...rig.clips].filter(([n]) => n === 'quieto' || n === 'mirar')));
      clerk.root.position.set(s.clerk.x, 0, s.clerk.z); clerk.root.rotation.y = s.clerk.h; room.group.add(clerk.root); room.solid(s.clerk.x - 0.3, s.clerk.z - 0.3, s.clerk.x + 0.3, s.clerk.z + 0.3, 1.8);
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
    const g = this.t % 14 > 9.4 ? 1 : 0; for (const [n, a] of c.act) { a.timeScale = 0; a.time = n === 'mirar' ? Math.min(a.getClip().duration - 0.01, Math.max(0, (this.t % 14) - 9.4)) : this.t % a.getClip().duration; }
    // se vuelve hacia el cliente
    const p = c.root.position, yaw = Math.atan2(i.walk.x - i.x - p.x, i.walk.z - i.z - p.z) - i.head, w = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    c.update(dt, [['quieto', 1 - g], ['mirar', g]], { yaw: g ? 0 : Math.max(-0.9, Math.min(0.9, w)), pitch: 0, lean: 0 });
  }
  leave() { if (this.now) this.now.room.group.visible = false; this.now = null; this.shop = HOME; }
}
