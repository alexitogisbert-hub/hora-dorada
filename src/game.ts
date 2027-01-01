/** Une los sistemas: estados, coche ↔ a pie, puntuación, efectos y HUD. */
import type { MotionDebug } from './entities/motionDebug';
import * as THREE from 'three';
import { GameAudio } from './core/audio';
import { ColliderGrid, type Ground } from './core/collision';
import { Input } from './core/input';
import { loadFonts } from './ui/fonts';
import { loadModels } from './core/models';
import { freshSave, loadSave, writeSave, type SaveData } from './core/save';
import { clamp, damp, formatMoney, smoothstep } from './core/util';
import { CAR_VIEWS, CameraRig, FOOT_VIEWS } from './entities/cameraRig';
import { buildPlayerCar, SPORT_WHEEL, type PlayerCarModel } from './entities/carModel';
import { CarPhysics, collideBodies, collideStatic, type CarInput, type Hit } from './entities/carPhysics';
import { Effects } from './entities/effects';
import { Hero } from './entities/hero';
import { PlayerModel, RUN, WALK, WalkBody } from './entities/player';
import { Combo } from './gameplay/combo';
import { AREAS, HOME_COSTS, levelOf, maxHealth, mealHeal, regenTo } from './gameplay/home';
import { Markers } from './gameplay/markers';
import { Missions } from './gameplay/missions';
import { JACKETS, owned, SHOPS, TROUSERS } from './gameplay/shops';
import { COLORS, NEONS, tuningOf } from './gameplay/upgrades';
import { Indoor } from './indoor';
import { U, patchScene } from './render/materials';
import { gradeFor, type Grade } from './render/grading';
import { Pipeline } from './render/pipeline';
import { Hud } from './ui/hud';
import { Minimap, type Dest, type MapState } from './ui/minimap';
import { cliffs, SEA } from './world/relief';
import { buildCity, cullDetails, roadMeshes, type City } from './world/city';
import type { P } from './world/geo';
import { PLACES, REGIONS, regionOf } from './world/map';
import { laneOf } from './world/network';
import { createPlan, type CityPlan, type ShopDoor } from './world/plan';
import { shopInfo } from './world/shopfronts';
import { setAnisotropy } from './world/textures';
import { Sky } from './world/sky';
import { People, type Car } from './world/people';
import { Police, type Suspect } from './world/police';
import { Traffic, type Vehicle } from './world/traffic';
import { Weather } from './world/weather';

type State = 'load' | 'title' | 'play' | 'pause' | 'garage' | 'shop';
const STEP = 1 / 120;
const CRASH = 6.5;
const IDLE_INPUT: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: true, nitro: false };

export class Game {
  state: State = 'load';
  inCar = true;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.15, 2300);
  readonly save: SaveData = loadSave();
  readonly audio = new GameAudio();
  /** El deportivo del jugador, el que esté conduciendo de prestado y el que lleva ahora. */
  readonly own = new CarPhysics(); private readonly other = new CarPhysics(); car = this.own;
  ride: Vehicle | null = null;
  hero!: Hero;
  readonly combo = new Combo();
  readonly input: Input;
  readonly pipe: Pipeline;
  plan!: CityPlan; grid!: ColliderGrid; walk!: WalkBody; traffic!: Traffic; missions!: Missions; sky!: Sky; rig!: CameraRig; weather!: Weather; people!: People; police!: Police;
  private city!: City; private hud!: Hud; private map!: Minimap; private markers!: Markers; private fx!: Effects;
  private model!: PlayerCarModel; private person!: PlayerModel;
  private ground!: Ground;
  private spotL = new THREE.SpotLight(0xfff1d8, 0, 95, 0.52, 0.8, 1.1);
  private neonLight = new THREE.PointLight(0xffffff, 0, 7, 1.8);
  private acc = 0; private orbit = 0; private shiftGear = 1; private routeT = 0; private path: P[] | null = null;
  private exiting = false; private beepAt = 0; private last = 0; private driftHold = 0; private scrapeT = 0; private hornT = 0;
  /** Subiendo a un coche: null es el propio. */
  private board: { v: Vehicle | null; t: number; x: number; z: number; h: number; h1: number; side: number; end: number; pulled: boolean; tug: boolean; sit: boolean } | null = null;
  /** Cuerpo a pie en la calle; dentro de un local se usa otro. */
  private street!: WalkBody; indoor!: Indoor; busy = false;
  private near: Car[] = []; private strays: { x: number; z: number }[] = []; private rideBox = new THREE.Object3D(); private deadT = 0; private sunFree = 1; private ranOver = 0;
  private focus = new THREE.Vector3(); private smokeCol = new THREE.Color();

  constructor(canvas: HTMLCanvasElement, private ui: HTMLElement) {
    this.input = new Input(canvas);
    this.camera.layers.enable(1);
    this.pipe = new Pipeline(canvas, this.scene, this.camera);
  }

  async load() {
    this.plan = createPlan();
    this.map = new Minimap(this.plan);
    this.hud = new Hud(this.ui, this.map.el);
    const title = this.hud.title(() => this.play());
    await loadFonts();
    let n = 0;
    const tick = async (label: string) => { title.progress(++n / 17, label); await new Promise((r) => setTimeout(r, 0)); };
    await tick('Trazando la ciudad');
    setAnisotropy(Math.min(8, this.pipe.renderer.capabilities.getMaxAnisotropy()));
    this.ground = this.plan.land.ground;
    this.city = await buildCity(this.plan, tick);
    this.grid = new ColliderGrid(this.plan.boxes); // después de la ciudad, que añade los postes de los semáforos
    this.scene.add(this.city.group);
    this.sky = new Sky(this.scene, this.pipe.renderer);
    this.pipe.setSun(this.sky.light);
    this.pipe.hideInReflection = roadMeshes;
    await tick('Cargando coches y gente');
    const models = await loadModels();
    await tick('Repartiendo tráfico');
    this.traffic = new Traffic(this.plan, this.grid, this.ground, this.scene, models.car.get('wheelLow')!, (f, x, z) => this.city.setSignals(f, x, z));
    this.traffic.onHorn = (d) => { if (this.hornT <= 0 && d < 40) { this.audio.horn(1 - d / 45); this.hornT = 3; } };
    this.model = buildPlayerCar(models.car);
    this.person = new PlayerModel(models.player);
    this.people = new People(this.plan, this.grid, this.ground, models.people, this.scene);
    this.walk = new WalkBody(this.grid, this.ground, this.plan.limit, (b) => this.plan.land.confine(b));
    this.hero = new Hero(this.walk, this.person, this.grid, this.audio); this.setupHero();
    if (new URLSearchParams(location.search).has('movimiento')) void import('./entities/motionDebug').then((m) => { this.trace = new m.MotionDebug(this.scene); });
    this.police = new Police(this.plan, this.grid, this.ground, this.traffic, this.people, models.officers, this.scene); this.setupPolice();
    this.street = this.walk; this.indoor = new Indoor(this.pipe, models); this.applyLook(); this.hero.health = this.hero.max;
    this.scene.add(this.model.root, this.person.root, this.spotL, this.spotL.target, this.neonLight);
    this.person.root.visible = false;
    this.fx = new Effects(this.scene);
    this.weather = new Weather(this.scene, this.ground); this.weather.setMode(this.save.weather);
    this.rig = new CameraRig(this.camera, this.grid, this.ground);
    this.setupMissions();
    this.markers = new Markers(this.scene, this.missions);
    this.applyCar();
    this.spawn();
    patchScene(this.scene);
    this.audio.volume = this.save.volume;
    this.hud.setHelp(this.save.showHelp);
    this.pipe.setQuality(this.save.quality);

    await tick('Compilando sombreadores');
    this.state = 'title';
    this.last = performance.now();
    this.frame(this.last);
    title.ready();
    document.addEventListener('pointerlockchange', () => { if (!this.input.locked && this.state === 'play') this.pause(); });
    window.addEventListener('blur', () => { if (this.state === 'play') this.pause(); });
    window.addEventListener('beforeunload', () => writeSave(this.save));
  }

  /** Avenida Central, mirando al mar y a la puesta de sol. */
  private spawn() {
    this.car = this.own; this.ride = null; const H = this.plan.home; this.onLane(H.x + H.nx * 10, H.z + H.nz * 10, 0); // delante de casa
    this.rig.snapBehind(this.car.heading);
    this.traffic.clear(this.car.x, this.car.z, 28); // despejar la salida
  }

  /** Coloca el coche en el carril derecho de la calle más cercana, en el sentido que más se parezca al rumbo dado. */
  private onLane(x: number, z: number, heading: number) {
    const net = this.plan.net, n = net.nearest(x, z, (e) => e.kind !== 'pista'), S = { x: 0, z: 0, hx: 0, hz: 1, y: 0 }, s = clamp(n.s, Math.min(n.e.sa, n.e.len / 2), Math.max(n.e.len - n.e.sb, n.e.len / 2)); net.at(n.e, s, 0, S);
    const d = n.e.oneway || Math.sin(heading) * S.hx + Math.cos(heading) * S.hz >= 0 ? 1 : -1; net.at(n.e, s, d * laneOf(n.e, 0), S); this.car.place(S.x, S.z, Math.atan2(S.hx * d, S.hz * d), S.y);
  }

  private setupMissions() {
    const { hud, audio, save } = this;
    this.missions = new Missions(this.plan, save, {
      jobStart: (j) => {
        audio.start_(); this.routeT = 0;
        hud.announce(j.onFoot ? 'Paquete recogido' : 'Encargo nuevo', j.onFoot ? `Vuelve al coche y llévalo a ${j.target.name}. Paga: ${formatMoney(j.pay)}` : `Entrega en ${j.target.name}. Paga: ${formatMoney(j.pay)}`, 'var(--ink)', 3);
      },
      jobDone: (_j, pay, bonus) => { audio.success(); this.earn(pay + bonus); hud.announce('Entregado', `${formatMoney(pay)} más ${formatMoney(bonus)} por rapidez`, 'var(--ink)', 3); this.path = null; writeSave(save); },
      jobFail: () => { audio.fail(); hud.announce('Fuera de tiempo', 'Hay más encargos marcados con $ en el mapa', 'var(--red)', 3); this.path = null; },
      radar: (r, _i, kmh, target, ok, record, money) => {
        this.markers.radarFlash(r.x, r.z); audio.camera(); this.pipe.flash = 0;
        if (ok) { this.earn(money); this.combo.add(kmh * 1.5, 'Radar'); audio.success(); }
        hud.announce(`${Math.round(kmh)} km/h`, ok ? `${r.name}: ${record ? 'nuevo récord, ' : ''}+${formatMoney(money)}` : `${r.name}: necesitas ${target} km/h para cobrar`, ok ? 'var(--ink)' : 'var(--ink)', 2.6);
        writeSave(save);
      },
      driftEnter: (z) => hud.announce(z.name, 'Zona de derrape: aquí los puntos cuentan doble', 'var(--ink)', 2.4),
      driftEnd: (z, _i, score, medal, money, record) => {
        if (money) { this.earn(money); audio.success(); } else audio.fail();
        hud.announce(medal ? `${medal} en ${z.name}` : z.name, `${score.toLocaleString('es-ES')} puntos${record ? ', récord' : ''}${money ? `, ${formatMoney(money)}` : '. El bronce empieza en 1.800'}`, medal ? 'var(--ink)' : 'var(--ink)', 3.2);
        writeSave(save);
      },
      found: (c, total, pay, bonus) => {
        audio.success(); this.earn(pay + bonus);
        hud.announce(`Maletín ${c} de ${total}`, bonus ? `+${formatMoney(pay)} y ${formatMoney(bonus)} por completar un grupo de cinco` : `+${formatMoney(pay)}`, 'var(--ink)', 3);
        writeSave(save);
      },
    });
    this.combo.onBank = (money, pts, mult) => {
      save.bestChain = Math.max(save.bestChain, pts * mult);
      if (money > 0) { this.earn(money); audio.coin(); hud.pop(`Racha cobrada: ${formatMoney(money)}`, 'var(--ink)'); }
    };
    this.combo.onLost = (pts) => hud.pop(`Racha perdida: ${pts.toLocaleString('es-ES')} pts`, 'var(--red)');
  }

  private earn(n: number) { this.save.money += n; this.hud.gain(n); }

  private applyCar() {
    const c = COLORS[this.save.color] ?? COLORS[0], n = NEONS[this.save.neon] ?? NEONS[0], m = this.model;
    m.paint.color.set(c.hex); m.paint.metalness = c.metal; m.paint.roughness = c.rough;
    m.neon.visible = !!n.hex;
    ((m.neon.material as THREE.ShaderMaterial).uniforms.uCol.value as THREE.Color).set(n.hex);
    this.neonLight.color.set(n.hex);
    this.own.tuning = tuningOf(this.save);
  }

  // ---------------------------------------------------------------- estados
  play() {
    this.audio.start(); this.audio.suspend(false);
    const first = this.state === 'title';
    // los interiores se descargan ya con la partida en marcha, para no esperar en la primera puerta
    if (first) setTimeout(() => void this.indoor.furniture.load().catch(() => {}), 5000);
    this.hud.close(); this.hud.show(true);
    this.input.enabled = true; this.input.clear(); this.input.lock();
    if (this.state !== 'pause') this.rig.cut();
    this.state = 'play'; this.mapOpen = false;
    if (first) this.hud.announce('Rio de Janeiro', 'Conduce hasta una marca $ del mapa para coger un encargo', 'var(--ink)', 5);
  }
  /** Detiene la partida para enseñar una pantalla encima. */
  private hold() {
    this.state = 'pause';
    this.input.enabled = false; this.input.clear(); this.input.unlock();
    this.audio.suspend(true); writeSave(this.save);
  }
  /** Mapa grande; la partida espera mientras se mira. */
  private openMap() { this.hold(); this.mapOpen = true; this.hud.open(this.map.full(this.shown!, (at) => (this.dest = at && this.wayTo(...at)), () => this.play())); }
  /** Destino y camino hasta él desde donde está el jugador. En el mar se queda en la carretera más cercana. */
  private wayTo(x: number, z: number, from: { x: number; z: number } = this.shown!): Dest {
    const { net, land } = this.plan, sea = land.coast(x, z) < 0 && /* salvo un paquete en un muelle */ !this.plan.footSpots.some((s) => s.x === x && s.z === z), r = net.route(from.x, from.z, x, z), end = r.pts[r.pts.length - 1];
    return sea ? { x: end[0], z: end[1], ...r } : { x, z, ...r };
  }
  /** Rehace la ruta al destino marcado y lo quita al llegar: a su lado, o en la calle de delante si está junto a una. */
  private follow(dt: number, who: { x: number; z: number }) {
    const d = this.dest; if (!d || (this.destT -= dt) > 0) return; this.destT = 0.5;
    const e = d.pts[d.pts.length - 1], off = Math.hypot(e[0] - d.x, e[1] - d.z);
    if (Math.hypot(who.x - d.x, who.z - d.z) < 15 || (off < 60 && Math.hypot(who.x - e[0], who.z - e[1]) < 15)) { this.dest = null; this.hud.pop('Has llegado a tu destino'); return; }
    this.dest = this.wayTo(d.x, d.z, who);
  }
  private dest: Dest | null = null; private destT = 0; private mapOpen = false; private shown: MapState | null = null;
  pause() {
    if (this.state !== 'play') return;
    this.hold();
    this.hud.pause(this.save, {
      resume: () => this.play(),
      quality: (q) => { this.save.quality = q; this.pipe.setQuality(q); writeSave(this.save); },
      weather: (w) => { this.save.weather = w; this.weather.setMode(w); writeSave(this.save); },
      volume: (v) => { this.save.volume = v; this.audio.setVolume(v); },
      reset: () => { Object.assign(this.save, freshSave()); writeSave(this.save); location.reload(); },
    });
  }
  // ---------------------------------------------------------------- puertas, tiendas y casa
  private applyLook() {
    const s = this.save, p = this.person, tint = (v: THREE.Vector4, hex: number) => { const c = new THREE.Color(Math.max(0, hex)); v.set(c.r, c.g, c.b, hex < 0 ? 0 : 1); };
    tint(p.jacket.value, JACKETS[s.jacket]?.hex ?? -1); tint(p.trousers.value, TROUSERS[s.trousers]?.hex ?? -1);
    this.hero.pace = s.shoes ? 1.08 : 1; this.hero.max = maxHealth(s); this.hero.regen = regenTo(s);
  }
  private nearDoor(): ShopDoor | null {
    const w = this.walk, p = this.plan; if (this.inCar || this.indoor.now || w.y > 0.6) return null;
    const at = (d: ShopDoor) => { const dx = w.x - d.x, dz = w.z - d.z; return Math.abs(dx * d.nz - dz * d.nx) < 0.85 && Math.abs(dx * d.nx + dz * d.nz) < 0.95; };
    return at(p.home) ? p.home : (p.doors.find(at) ?? null);
  }
  private swap(walk: WalkBody, grid: ColliderGrid, scene: THREE.Scene, inside: boolean) {
    this.walk = this.hero.walk = walk; this.hero.grid = this.rig.grid = grid; this.rig.ground = walk.ground; scene.add(this.person.root); this.pipe.scene = scene; this.pipe.indoor = inside;
    this.person.stop(0); this.person.put(walk); this.person.floor = null; this.rig.yaw = walk.heading; this.rig.pitch = -0.1; this.rig.cut(1); this.acc = 0;
  }
  private dark = (on: boolean) => { this.hud.fade(on); return new Promise<void>((r) => setTimeout(r, on ? 300 : 0)); };
  async enterDoor(d: ShopDoor) {
    if (this.busy) return; if (this.police.level && this.police.seen) { this.audio.fail(); this.hud.pop('La policía te está viendo', 'var(--red)'); return; }
    this.busy = true; this.audio.door(); await this.dark(true);
    try {
      const i = await this.indoor.enter(d, this.save); this.swap(i.walk, i.grid, this.indoor.scene, true);
      const home = this.indoor.home; this.hud.announce(home ? 'Tu casa' : shopInfo(d.shop).name, home ? 'Duerme, come y refórmala en la mesa de los planos' : SHOPS[d.shop].note, 'var(--ink)', 3.5);
    } catch { this.hud.pop('No se ha podido cargar el interior', 'var(--red)'); }
    this.busy = false; await this.dark(false);
  }
  async leaveDoor() {
    if (this.busy || !this.indoor.door) return; this.busy = true; this.audio.door(); await this.dark(true); this.outside(); this.busy = false; await this.dark(false);
  }
  /** Vuelve a la calle, delante de la puerta. */
  private outside() {
    const d = this.indoor.door; if (!this.indoor.now || !d) return;
    this.street.place(d.x + d.nx * 0.3, d.z + d.nz * 0.3); this.street.heading = Math.atan2(d.nx, d.nz); this.indoor.leave(); this.swap(this.street, this.grid, this.scene, false);
  }
  private async act(a: string) {
    if (a === 'salir') void this.leaveDoor();
    else if (a === 'comprar') this.openShop();
    else if (a === 'reformar') this.openHome();
    else if (a === 'comer') { if (this.hero.health >= this.hero.max) this.hud.pop('No tienes hambre'); else { this.hero.heal(mealHeal(this.save)); this.audio.eat(); this.hud.pop('Has comido'); } }
    else if (a === 'dormir' && !this.busy) {
      this.busy = true; await this.dark(true); await new Promise((r) => setTimeout(r, 500)); this.hero.heal(999); this.sky.hour = 8; writeSave(this.save); this.busy = false; await this.dark(false);
      this.hud.announce('Las ocho de la mañana', 'Salud al completo y partida guardada', 'var(--ink)', 3);
    }
  }
  private spend(cost: number) { if (this.save.money < cost) { this.audio.fail(); return false; } this.save.money -= cost; if (cost) { this.hud.gain(-cost); this.audio.coin(); } return true; }
  private panel() { this.state = 'shop'; this.hud.show(false); this.input.enabled = false; this.input.clear(); this.input.unlock(); }
  openShop() {
    const k = this.indoor.shop, shop = SHOPS[k], s = this.save; this.panel();
    const draw = () => this.hud.shop({ title: shopInfo(k).name, note: shop.note, money: s.money, back: shop.pt ? 'Voltar' : 'Volver', pt: shop.pt, items: shop.items.map((i) => ({ id: i.id, name: i.name, desc: i.desc, price: i.price, state: owned(s, i) ? 'puesto' : s.money < i.price || (i.heal && this.hero.health >= this.hero.max) ? 'caro' : 'libre' })) }, {
      buy: (id) => {
        const i = shop.items.find((q) => q.id === id)!; if (!this.spend(i.price)) return;
        if (i.heal) { this.hero.heal(i.heal); this.audio.eat(); }
        if (i.extra) s.extras.push(i.extra); if (i.shoes) s.shoes = 1; if (i.jacket !== undefined) s.jacket = i.jacket; if (i.trousers !== undefined) s.trousers = i.trousers;
        this.applyLook(); writeSave(s); draw();
      }, close: () => this.play(),
    });
    draw();
  }
  openHome() {
    const s = this.save; this.panel();
    const draw = () => this.hud.shop({ title: 'Reformar la casa', note: 'La obra se hace al momento. En las tiendas hay televisor, plantas, libros y más cosas para el salón.', money: s.money, back: 'Volver', items: AREAS.map((a) => {
      const l = levelOf(s, a.key), max = l > 2; return { id: a.key, name: `${a.name}, nivel ${l} de 3`, desc: max ? `${a.levels[3]}. ${a.use.at(-1)}` : `Ahora: ${a.levels[l].toLowerCase()}. Pasaría a: ${a.levels[l + 1].toLowerCase()}. ${a.use[l + 1] ?? a.use[0]}`, price: HOME_COSTS[l] ?? 0, state: max ? 'puesto' : s.money < HOME_COSTS[l] ? 'caro' : 'libre' };
    }) }, {
      buy: (id) => { const n = AREAS.findIndex((a) => a.key === id), l = levelOf(s, AREAS[n].key); if (!this.spend(HOME_COSTS[l])) return; s.home[n] = l + 1; const was = this.hero.max; this.applyLook(); this.hero.health += this.hero.max - was; const i = this.indoor.rebuildHome(s); this.walk = this.hero.walk = i.walk; this.hero.grid = this.rig.grid = i.grid; writeSave(s); draw(); },
      close: () => this.play(),
    });
    draw();
  }

  private get atWorkshop() { return this.inCar && !this.ride && this.car.speed < 6 && this.plan.garages.some((g) => Math.hypot(this.car.x - g.x, this.car.z - g.z) < 5.5); }

  openGarage() {
    const workshop = this.atWorkshop;
    this.state = 'garage'; this.hud.show(false);
    this.input.enabled = false; this.input.clear(); this.input.unlock();
    this.orbit = this.own.heading + 0.75; this.rig.cut();
    const spend = (cost: number) => this.spend(cost);
    const draw = () => this.hud.garage(this.save, workshop, {
      buy: (k, cost) => { if (spend(cost)) { this.save[k]++; done(); } },
      color: (i, cost) => { if (i !== this.save.color && spend(cost)) { this.save.color = i; done(); } },
      neon: (i, cost) => { if (i !== this.save.neon && spend(cost)) { this.save.neon = i; done(); } },
      close: () => this.play(),
    });
    const done = () => { this.applyCar(); writeSave(this.save); draw(); };
    draw();
  }

  // ---------------------------------------------------------------- subir y bajar
  private tryExit() {
    const c = this.car, s = Math.sin(c.heading), k = Math.cos(c.heading);
    const W = c.halfW + 0.5, L = c.halfL + 0.65;
    for (const [f, l] of [[0.1, W], [0.1, -W], [-L, 0], [L, 0], [-1.6, W + 0.1], [-1.6, -W - 0.1]]) {
      const x = c.x + s * f + k * l, z = c.z + k * f - s * l;
      const y = this.ground(x, z, c.y); if (Math.abs(y - c.y) > 1.6 || !this.walk.free(x, z, undefined, c.y)) continue;
      if (this.traffic.cars.some((v) => { if (v === this.ride) return false; const dx = x - v.x, dz = z - v.z, a = Math.sin(v.heading), b = Math.cos(v.heading); return Math.abs(dx * a + dz * b) < v.halfL + 0.4 && Math.abs(dx * b - dz * a) < v.halfW + 0.4; })) continue;
      this.walk.place(x, z, y); this.walk.heading = c.heading;
      this.person.reset(); this.person.put(this.walk);
      this.inCar = false; this.exiting = false;
      c.vx = c.vz = c.w = 0; c.nitroOn = false;
      if (this.ride) { this.syncRide(); this.traffic.leave(this.ride); this.ride = null; this.car = this.own; }
      if (l > 0 && f > 0) this.person.play('salir', { from: 0.75, speed: 1.35, in: 0.001, out: 0.3 });
      this.combo.timer = Math.min(this.combo.timer, 0.01); // al bajar se cobra la racha
      this.rig.yaw = c.heading; this.rig.pitch = -0.1; this.rig.cut(); this.audio.door();
      return;
    }
    this.exiting = false;
    this.hud.pop('No hay sitio para bajar');
  }
  /** Coche al que se puede subir: 'own', uno de la calle o ninguno. */
  private nearCar(): 'own' | Vehicle | null {
    const w = this.walk, c = this.own; if (this.inCar) return null; const low = Math.abs(w.y - this.ground(w.x, w.z, w.y)) < 1; if (!low && w.y > c.y + 1.2) return null;
    const dx = w.x - c.x, dz = w.z - c.z, s = Math.sin(c.heading), k = Math.cos(c.heading), d = Math.hypot(Math.max(0, Math.abs(dx * s + dz * k) - c.halfL), Math.max(0, Math.abs(dx * k - dz * s) - c.halfW));
    if (d < 1.7 && Math.abs(w.y - c.y) < 1.2) return 'own';
    return low ? this.traffic.nearest(w.x, w.y, w.z, 1.7) : null;
  }
  /** Empieza a subir: va a la puerta, tira de la manilla y, si hay conductor, lo saca. */
  private startBoard(t: 'own' | Vehicle) {
    const w = this.walk, v = t === 'own' ? null : t, c = v ?? this.own, s = Math.sin(c.heading), k = Math.cos(c.heading), side = (w.x - c.x) * k - (w.z - c.z) * s >= 0 ? 1 : -1;
    let x = c.x + s * 0.05 + k * side * (c.halfW + 0.5), z = c.z + k * 0.05 - s * side * (c.halfW + 0.5);
    if (!this.walk.free(x, z)) { x = w.x; z = w.z; }
    if (v) { v.mode = 'loose'; v.still = 0; v.vx = v.vz = v.w = 0; v.speed = 0; }
    this.board = { v, t: -Math.max(0.12, Math.hypot(x - w.x, z - w.z) / 2.6), x, z, h: Math.atan2(-k * side, s * side), h1: c.heading, side, end: v?.npc ? 1.9 : 1.3, pulled: !v?.npc, tug: false, sit: false };
  }
  private boarding(dt: number) {
    const b = this.board!, w = this.walk, c = b.v ?? this.own;
    if (this.hero.down || !this.hero.able) { this.board = null; return; }
    // camina hasta la puerta, tira de la manilla y se sienta (la toma de salir, al revés)
    const was = b.t, dx = b.x - w.x, dz = b.z - w.z; b.t += dt;
    if (b.t < 0) { const v = 1 / Math.max(0.05, -b.t), q = Math.min(1, dt / Math.max(dt, -was)); w.gx = w.vx = dx * v; w.gz = w.vz = dz * v; w.x += dx * q; w.z += dz * q; if (b.t > -0.15 || Math.hypot(dx, dz) < 0.35) w.heading = b.h; else w.heading = Math.atan2(dx, dz); }
    else { w.x = b.x; w.z = b.z; w.vx = w.vz = w.gx = w.gz = w.ax = w.az = 0; w.heading = b.sit ? b.h1 : b.h; }
    if (!b.tug && b.t > -0.1) { b.tug = true; this.person.play('puerta', { from: 0.25, speed: 1.15, in: 0.2, out: 0.2 }); }
    if (!b.sit && b.t > b.end - 0.52) { b.sit = true; this.audio.door(); if (b.side > 0) this.person.play('salir', { from: 1.75, speed: -1.9, in: 0.24, manual: true }); }
    if (b.sit && this.person.shot?.name === 'salir') this.person.shot.t = Math.max(0.72, this.person.shot.t - dt * 1.9);
    if (b.v) { b.v.still = 0; b.v.vx = b.v.vz = 0; }
    if (!b.pulled && b.t > 0.62) {
      b.pulled = true; this.audio.door(); b.v!.npc = false;
      this.police.crime('robo', c.x, c.z);
      const s = Math.sin(c.heading), q = Math.cos(c.heading), nx = q * b.side, nz = -s * b.side, L = c.halfW + 0.45;
      this.people.eject(c.x - s * 0.95 + nx * L, c.z - q * 0.95 + nz * L, nx, nz, this.camera.position); this.people.scare(c.x, c.z, 12);
      b.v!.npc = true; // el tráfico repone el suyo al cambiar de dueño
      this.person.strain = 1;
    }
    if (b.t >= b.end) { this.board = null; this.enter(b.v); }
  }
  private enter(v: Vehicle | null) {
    if (v) {
      if (!v.taken && !v.npc) this.police.crime(v.cop ? 'patrullero' : 'hurto', v.x, v.z); v.siren = false;
      const c = this.other, m = this.traffic.spec(v.type), van = v.type % 4 === 3, suv = v.type % 4 === 2;
      Object.assign(c, { halfL: v.halfL, halfW: v.halfW, mass: v.mass, inertia: v.mass * 1.7, front: m.front, rear: m.rear, track: m.track, wheelRad: m.rad });
      c.eye = { z: v.halfL - (van ? 0.75 : 1.15), y: van ? 1.55 : suv ? 1.42 : 1.16, back: van ? 1.3 : suv ? 0.6 : 0.3, up: van ? 0.55 : suv ? 0.25 : 0.1 };
      c.tuning = v.cop ? { topSpeed: 52, accel: 6.4, grip: 1 } : [{ topSpeed: 46, accel: 5, grip: 0.86 }, { topSpeed: 43, accel: 4.7, grip: 0.88 }, { topSpeed: 44, accel: 4.6, grip: 0.8 }, { topSpeed: 36, accel: 3.6, grip: 0.74 }][v.type % 4];
      c.place(v.x, v.z, v.heading, v.y); c.nitro = 0; this.traffic.take(v); this.ride = v; this.car = c;
    } else { this.car = this.own; this.ride = null; }
    this.inCar = true; this.person.root.visible = false; this.person.stop(0); this.rig.snapBehind(this.car.heading); this.rig.cut();
  }
  /** El vehículo prestado se dibuja con el tráfico: hay que contarle dónde está. */
  private syncRide() {
    const v = this.ride, c = this.car; if (!v) return;
    v.x = c.x; v.z = c.z; v.y = c.y; v.heading = c.heading; v.vx = c.vx; v.vz = c.vz; v.w = c.w; v.speed = c.speed; v.braking = c.braking > 0 || c.handbrake;
    v.lean = { pitch: c.pitch, roll: c.roll, steer: c.steer, travel: c.travel };
  }

  // ---------------------------------------------------------------- golpes, atropellos y salud
  private setupHero() {
    const { hero, people, audio } = this;
    hero.onKick = (v) => this.rig.kick(v);
    hero.onHurt = (n) => this.hud.hurt(n);
    hero.onDeath = () => { this.deadT = 0; this.board = null; };
    people.onPunch = (w) => hero.struck(w);
    people.onThud = (w, v) => { const d = Math.hypot(w.x - this.camera.position.x, w.z - this.camera.position.z); if (d < 25) audio.land(v * (1 - d / 30)); };
    hero.onBlow = (w, ko) => this.police.crime(w.cop ? 'agente' : ko ? 'tumbar' : 'pegar', w.x, w.z);
    people.onHit = (w, v) => {
      this.police.crime(w.cop ? 'arrollar' : 'atropello', w.x, w.z);
      const c = this.car, k = Math.max(0.8, 1 - 75 / c.mass); c.vx *= k; c.vz *= k;
      audio.thump(v); this.rig.kick(clamp(v / 26, 0.2, 0.8)); this.ranOver++;
      if (this.combo.active) this.combo.crash();
    };
  }
  private setupPolice() {
    const { police, hud, audio } = this;
    police.onCall = (s) => hud.pop(s === 'llama' ? 'Un testigo está llamando a la policía' : 'La llamada se ha cortado', s === 'llama' ? 'var(--red)' : 'var(--ink)');
    police.onLevel = (l) => { audio.start_(); hud.announce(['', 'Te busca la policía', 'Más patrullas tras de ti', 'Van a por ti con todo'][l], ['', 'Aléjate hasta que dejen de verte', 'Ahora los agentes también golpean', 'Los patrulleros te embestirán'][l], 'var(--red)', 3.2); };
    police.onEscape = () => { audio.success(); hud.announce('Los has despistado', 'La policía ha dejado de buscarte', 'var(--ink)', 3); };
    police.onArrest = () => void this.jailed();
  }
  private get suspect(): Suspect {
    const c = this.car, w = this.walk, b = this.inCar ? c : w; sus.x = b.x; sus.y = b.y; sus.z = b.z; sus.vx = b.vx; sus.vz = b.vz; sus.speed = b.speed; sus.inCar = this.inCar; sus.down = this.hero.down; sus.dead = this.hero.dead; sus.car = c; return sus;
  }
  /** Detenido: multa, pierdes el coche robado y el encargo, y sales por la mañana delante de casa o del hospital más próximo. */
  private async jailed() {
    if (this.busy) return; this.busy = true; const h = this.base(), s = this.save, level = this.police.level, stolen = !!this.ride; this.board = null; this.exiting = false; this.audio.fail(); await this.dark(true); await new Promise((r) => setTimeout(r, 600));
    const fine = Math.min(s.money, Math.round((s.money * 0.15 + 150 * level) / 10) * 10); s.money -= fine; if (fine) this.hud.gain(-fine);
    if (this.ride) { this.ride.x = 1e5; this.traffic.leave(this.ride); this.ride = null; this.car = this.own; }
    this.police.stash(); this.missions.dropJob(); this.path = null; this.combo.reset();
    // el deportivo espera en la calle
    this.own.place(h.x + h.nx * 9, h.z + h.nz * 9, h.h); this.recover();
    this.inCar = false; this.person.root.visible = true; this.hero.revive(Math.max(this.hero.health, this.hero.max * 0.5)); this.goTo(h); this.sky.hour = 8;
    this.hud.announce('Detenido', `${fine ? `Multa: ${formatMoney(fine)}. ` : ''}${stolen ? 'Te han quitado el coche robado. ' : ''}Quedas libre a las ocho`, 'var(--red)', 5); writeSave(s); this.busy = false; await this.dark(false);
  }
  private async wake() {
    this.busy = true; await this.dark(true); this.outside(); this.police.stash();
    const s = this.save, bill = Math.min(500, Math.round(s.money * 0.1)); s.money -= bill; if (bill) this.hud.gain(-bill);
    const h = this.base(), where = 'name' in h ? `llevado al hospital de ${h.name}` : 'llevado a casa'; this.hero.revive(this.hero.max); this.goTo(h);
    this.hud.announce('Has perdido el conocimiento', bill ? `Te han atendido y ${where}. Factura: ${formatMoney(bill)}` : `Te han atendido y ${where}`, 'var(--ink)', 5); writeSave(s); this.busy = false; await this.dark(false);
  }
  /** Al pie de un acantilado no hay salida: se vuelve a la carretera más cercana. */
  private async rescue() {
    this.busy = true; this.wetT = 0; await this.dark(true); const c = this.car, w = this.walk;
    if (this.inCar) this.recover(); else { const n = this.plan.net.nearest(w.x, w.z, (e) => e.kind !== 'autopista'), S = { x: 0, z: 0, hx: 0, hz: 1, y: 0 }; this.plan.net.at(n.e, n.s, n.e.w / 2 - 0.8, S); w.place(S.x, S.z, S.y); w.heading = Math.atan2(S.hx, S.hz); this.rig.yaw = w.heading; this.rig.cut(1); this.person.reset(); this.person.put(w); }
    c.w = 0; this.hud.pop('Te han sacado del agua'); this.busy = false; await this.dark(false);
  }
  private wetT = 0;
  /** Adónde se vuelve tras una detención o un desmayo: a casa o al hospital, lo que quede más cerca. */
  private base() { const p = this.inCar ? this.car : this.walk, far = (q: { x: number; z: number }) => Math.hypot(q.x - p.x, q.z - p.z); return [this.plan.home, ...this.plan.hospitals].reduce((a, b) => (far(b) < far(a) ? b : a)); }
  private goTo(p: { x: number; z: number; h: number }) { this.walk.place(p.x, p.z); this.walk.heading = p.h; this.rig.yaw = p.h; this.rig.pitch = -0.1; this.rig.cut(1); this.person.put(this.walk); }

  /** Devuelve el coche a la calzada más cercana si se queda encajado. */
  recover() {
    const c = this.car; this.onLane(c.x, c.z, c.heading); this.traffic.clear(c.x, c.z, 9);
    this.combo.reset(); this.rig.snapBehind(c.heading); this.rig.cut();
  }

  // ---------------------------------------------------------------- bucle
  frame = (now: number) => {
    requestAnimationFrame(this.frame);
    const ms = now - this.last;
    this.last = now;
    if (document.hidden) return;
    const dt = clamp(ms / 1000, 0.0005, 0.05);
    this.update(dt);
    this.pipe.adapt(ms);
    this.pipe.render(dt, this.exposure);
  };

  get exposure() { return this.indoor.now ? 1 : this.sky.exposure; }

  update(dt: number) {
    const i = this.input;
    if (this.state === 'play') this.updatePlay(dt);
    else if (this.state === 'garage') { if (i.hit('KeyG', 'Escape')) this.play(); }
    else if (this.state === 'shop') { if (i.hit('Escape')) this.play(); }
    else if (this.state === 'pause') { if (i.hit('Escape') || (this.mapOpen && i.hit('KeyM'))) this.play(); }

    if (this.state === 'garage') { this.orbit += dt * 0.22; this.rig.orbit(dt, this.own, this.orbit, 6, 1.3, 1.35); }
    else if (this.state === 'title') { this.orbit += dt * 0.07; this.rig.orbit(dt, this.car, this.car.heading + 0.5 + Math.sin(this.orbit) * 0.4, 5.4, 0.95, -1.5); }

    this.syncVisuals(dt);
    i.endFrame(dt);
  }

  /** Depuración del movimiento, solo con `?movimiento`. */
  private trace: MotionDebug | null = null;
  private updatePlay(dt: number) {
    const { input: i, car: c } = this, inside = this.indoor.now;
    if (this.busy) return;
    if (i.hit('Escape')) { this.pause(); return; }
    if (i.hit('KeyM') && this.shown) { this.openMap(); return; }
    if (i.hit('KeyG')) { if (!inside) { this.openGarage(); return; } if (this.indoor.home) { this.openHome(); return; } }
    if (i.hit('KeyH')) { this.save.showHelp = !this.save.showHelp; this.hud.setHelp(this.save.showHelp); }
    if (i.hit('KeyC')) {
      this.rig.cut(); this.audio.click();
      if (this.inCar) { this.rig.carView = (this.rig.carView + 1) % 3; this.hud.pop(CAR_VIEWS[this.rig.carView]); } else { this.rig.footView ^= 1; this.hud.pop(FOOT_VIEWS[this.rig.footView]); }
    }
    if (i.hit('KeyF', 'KeyE')) { if (this.inCar) this.exiting = !this.exiting; else if (!this.board && this.hero.able && this.walk.grounded) { const p = this.indoor.spot(), d = this.nearDoor(), t = inside ? null : this.nearCar(); if (p) { void this.act(p.act); return; } if (d) { if (d.shop < 0 || SHOPS[d.shop]) { void this.enterDoor(d); return; } this.audio.land(4); this.hud.pop('Está cerrado'); } else if (t) this.startBoard(t); } }
    if (i.hit('KeyR') && this.inCar) this.recover();
    if (this.exiting && c.speed < 1.2) this.tryExit();
    this.hornT -= dt; this.scrapeT -= dt;

    const fwd = i.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']), left = i.axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']);
    const space = i.down('Space'), shift = i.down('ShiftLeft', 'ShiftRight');
    const drive: CarInput = this.inCar && !this.exiting ? { throttle: fwd > 0 ? 1 : 0, brake: fwd < 0 ? 1 : 0, steer: left, handbrake: space, nitro: shift && !this.ride } : this.inCar ? { throttle: 0, brake: c.forward > 0.5 ? 1 : 0, steer: left, handbrake: true, nitro: false } : IDLE_INPUT;

    let wx = 0, wz = 0, jump = false; const hero = this.hero, o = this.own;
    if (!this.inCar) {
      const y = this.rig.yaw, l = Math.hypot(fwd, left) || 1, sp = (shift ? RUN : WALK) * hero.pace;
      wx = ((Math.sin(y) * fwd + Math.cos(y) * left) / l) * sp; wz = ((Math.cos(y) * fwd - Math.sin(y) * left) / l) * sp;
      if (this.board) { this.boarding(dt); wx = wz = 0; }
      else if (hero.able && !hero.punching) { if (this.rig.footView === 1) this.walk.heading = y; else if (wx || wz) this.walk.heading = Math.atan2(wx, wz); }
      wish.x = wx; wish.z = wz;
      const go = hero.update(dt, wish, i.hit('Space') && !this.board, i.hit('Mouse0', 'KeyQ') && !this.board, inside ? none : this.near, inside ? null : this.people);
      wx = wish.x; wz = wish.z; if (go) jump = true;
      if (hero.dead && (this.deadT += dt) > 3.4) { void this.wake(); return; }
    }

    this.acc = Math.min(this.acc + dt, 0.1); const sus = this.suspect;
    if (inside) { // dentro solo se mueve el personaje; los encargos siguen contando
      while (this.acc >= STEP) { this.acc -= STEP; if (!hero.model.doll) { this.walk.step(STEP, wx, wz, jump); jump = false; if (this.walk.landed > 0) hero.touchdown(this.walk.landed); } }
      const d = this.indoor.door!; this.missions.update(dt, { x: d.x, y: 0, z: d.z, inCar: false, kmh: 0 }); this.police.inside(dt); this.combo.update(dt); this.rig.foot(dt, this.walk, this.person, i); return;
    }
    while (this.acc >= STEP) {
      this.acc -= STEP;
      if (this.inCar || c.speed > 0.02 || Math.abs(c.w) > 0.01) {
        c.step(STEP, drive, this.ground); if (c.landed > 2.5 && this.inCar) { this.rig.kick(clamp(c.landed / 16, 0.1, 0.7)); if (c.landed > 7) this.audio.crash(c.landed * 0.7); else this.audio.land(c.landed * 1.5); }
        collideStatic(c, this.grid, this.onHit);
        this.keepInside();
      }
      this.traffic.collide(c, this.onStreetHit);
      this.police.step(STEP, sus, this.ride ? o : null, this.onHit);
      if (this.ride) { // el deportivo sigue aparcado donde se dejó
        if (o.speed > 0.02 || Math.abs(o.w) > 0.01) { o.step(STEP, IDLE_INPUT, this.ground); collideStatic(o, this.grid); }
        this.traffic.collide(o, noop); collideBodies(c, o, this.onHit);
      }
      if (!this.inCar && !hero.model.doll && !this.board) {
        this.walk.step(STEP, wx, wz, jump); jump = false;
        if (this.walk.landed > 0) hero.touchdown(this.walk.landed);
        const hit = this.walk.y - this.ground(this.walk.x, this.walk.z, this.walk.y) < 1.1 ? this.traffic.pushPerson(this.walk, 0.33, [c]) : null; if (hit) hero.hit(hit.vx, hit.vz, hit.side);
      }
    }
    const who = this.inCar ? c : this.walk;
    this.camera.getWorldDirection(tmpV);
    const fl = Math.hypot(tmpV.x, tmpV.z) || 1;
    this.syncRide();
    this.strays.length = 0; this.people.strays(this.strays); if (!this.inCar) this.strays.push(this.walk);
    const view = { x: who.x, z: who.z, fx: tmpV.x / fl, fz: tmpV.z / fl };
    this.traffic.update(dt, c, this.strays, this.ride ? o : null, view); this.police.update(dt, this.suspect, view); if (this.busy) return;

    if (who.y < SEA + 0.3 && cliffs(who.x, who.z) > 0.2 && this.plan.land.coast(who.x, who.z) < 1) { if ((this.wetT += dt) > 2) { void this.rescue(); return; } } else this.wetT = 0;
    if (this.inCar) this.scoreDriving(dt);
    this.combo.update(dt);
    this.missions.update(dt, { x: who.x, y: who.y, z: who.z, inCar: this.inCar, kmh: c.kmh });
    const job = this.missions.job;
    if (job) {
      if ((this.routeT -= dt) <= 0) { this.routeT = 0.4; this.path = this.plan.net.route(who.x, who.z, job.target.x, job.target.z).pts; }
      const s = Math.ceil(job.time); if (job.time < 10 && s !== this.beepAt) { this.beepAt = s; this.audio.beep(s <= 3); }
    }

    this.follow(dt, who);

    // aviso al entrar en un barrio
    const at = PLACES.find((q) => ((who.x - q.x) / q.rx) ** 2 + ((who.z - q.z) / q.rz) ** 2 < 1)?.name ?? null; this.placeT -= dt;
    if (at && at !== this.where && this.placeT <= 0 && !this.police.level) { if (this.where !== '') { const r = REGIONS[regionOf(who.x, who.z)]; this.hud.announce(at, who.x > r.x0 && who.x < r.x1 && who.z > r.z0 && who.z < r.z1 && at !== r.name ? r.name : 'Brasil', 'var(--ink)', 2.6); this.placeT = 20; } this.where = at; } else if (this.where === '') this.where = at ?? 'fuera';

    if (this.inCar) this.rig.car(dt, c, i); else this.rig.foot(dt, this.walk, this.person, i);
  }
  private where = ''; private placeT = 0;

  /** Red de seguridad: ni valores no válidos ni posiciones fuera del mapa. */
  private keepInside() {
    const c = this.car, L = this.plan.limit;
    if (!Number.isFinite(c.x + c.z + c.vx + c.vz + c.w + c.heading)) { this.spawn(); return; }
    this.plan.land.confine(c);
    if (c.x < L.x0 - 1 || c.x > L.x1 + 1 || c.z < L.z0 - 1 || c.z > L.z1 + 1) { c.x = clamp(c.x, L.x0 + 3, L.x1 - 3); c.z = clamp(c.z, L.z0 + 3, L.z1 - 3); c.vx *= 0.3; c.vz *= 0.3; }
  }

  private onHit = (h: Hit) => {
    const c = this.car;
    if (h.impact > CRASH) {
      this.audio.crash(h.impact); this.fx.burst(h.px, c.y + 0.45, h.pz, h.nx, h.nz, h.impact);
      this.rig.kick(clamp(h.impact / 22, 0.2, 1)); this.pipe.flash = clamp(h.impact / 40, 0.12, 0.45);
      this.combo.crash(); this.missions.driftCrash();
    } else if (h.impact > 1.2 && this.scrapeT <= 0) {
      this.scrapeT = 0.09; this.audio.scrape(h.impact); this.fx.burst(h.px, c.y + 0.4, h.pz, h.nx, h.nz, h.impact * 0.5);
    }
  };

  private onStreetHit = (h: Hit, v: Vehicle) => { this.onHit(h); if (v.cop && this.inCar && h.impact > 2.6 && this.car.speed > v.speed) this.police.bumped(v); };

  private scoreDriving(dt: number) {
    const c = this.car, k = c.kmh;
    if (c.drifting) {
      const pts = Math.min(1, Math.abs(c.slipAngle)) * c.speed * 11 * dt;
      this.driftHold += dt;
      const zone = this.missions.drift(pts);
      if (this.driftHold > 0.25) { this.combo.add(pts, zone ? 'Derrape en zona' : 'Derrape'); c.nitro = Math.min(1, c.nitro + dt * 0.16); }
    } else {
      this.driftHold = 0;
      if (k > 115 && c.forward > 0) this.combo.add((k - 100) * 0.35 * dt, 'A fondo');
    }
    if (!c.nitroOn) c.nitro = Math.min(1, c.nitro + dt * 0.035);
    this.traffic.nearMiss(c, (_v, moving) => {
      const pts = Math.round((moving ? 120 : 45) * clamp(k / 90, 0.6, 2));
      this.combo.add(pts, 'Por los pelos'); c.nitro = Math.min(1, c.nitro + (moving ? 0.1 : 0.03));
      this.hud.pop(`Por los pelos, ${pts}`, 'var(--ink)'); this.audio.whoosh();
    });
  }

  private syncVisuals(dt: number) {
    const { car: c, own: o, model: m, sky } = this, playing = this.state === 'play';
    if (this.indoor.now) { this.syncIndoor(dt); return; }
    const who = this.inCar ? c : this.walk; this.pipe.before = null;
    this.focus.set(who.x, who.y, who.z);
    this.camera.getWorldDirection(tmpV); tmpV.y = 0; tmpV.normalize();
    this.focus.addScaledVector(tmpV, sky.shadowRange * 0.55);
    sky.overcast = this.weather.rain;
    sky.update(playing ? dt : dt * 0.15, this.focus, this.camera);
    if (this.state !== 'pause') this.city.update(dt, this.camera.position);
    const night = U.uNight.value, lights = Math.max(smoothstep(0.08, 0.3, U.uLit.value), this.weather.rain * 0.6);

    // coche
    const mine = this.inCar && !this.ride;
    m.root.position.set(o.x, 0, o.z); m.root.rotation.y = o.heading;
    m.body.position.y = o.y; m.body.rotation.set(o.pitch, 0, o.roll);
    m.wheels.forEach((w, i) => {
      w.steer.position.y = SPORT_WHEEL.rad + o.travel[i];
      if (i < 2) w.steer.rotation.y = o.steer;
      w.spin.rotation.x = o.handbrake && mine && i > 1 ? w.spin.rotation.x : o.wheelRot + (i > 1 ? o.wheelspin * o.wheelRot * 0.2 : 0);
    });
    const braking = mine && (c.braking > 0 || c.handbrake) && playing;
    m.tail.emissiveIntensity = damp(m.tail.emissiveIntensity, braking ? 7 : mine ? 0.7 + night * 1.6 : 0.15, 22, dt);
    m.reverse.emissiveIntensity = c.reversing && mine ? 2.5 : 0;
    m.head.emissiveIntensity = mine ? 1.6 + lights * 7 : 0.15;
    const s = Math.sin(c.heading), k = Math.cos(c.heading);
    this.spotL.position.set(c.x + s * (c.halfL + 0.05), c.y + 0.72, c.z + k * (c.halfL + 0.05));
    this.spotL.target.position.set(c.x + s * 24, c.y - 1.2 - c.pitch * 22, c.z + k * 24); this.spotL.target.updateMatrixWorld();
    this.spotL.intensity = this.inCar ? lights * 520 * (0.35 + 0.65 * night) : 0;
    const nk = 0.35 + night * 0.9;
    (m.neon.material as THREE.ShaderMaterial).uniforms.uK.value = nk; m.neon.position.y = 0.035 + o.y; m.neon.rotation.x = o.tilt; m.neon.rotation.z = o.bank;
    this.neonLight.position.set(o.x, 0.25 + o.y, o.z); this.neonLight.intensity = m.neon.visible ? nk * 5 : 0;
    m.flames.forEach((f, i) => { f.visible = o.nitroOn && playing && mine; if (f.visible) f.scale.set(1, 1, 0.7 + Math.random() * 0.75 + i * 0.05); });

    // humo y marcas
    if (playing) {
      const slip = c.slip, spin = c.wheelspin;
      for (let i = 0; i < 4; i++) {
        const w = c.wheels[i], rear = i > 1, a = rear ? Math.max(slip, spin * 0.8) : Math.max(0, slip - 0.35) + (c.braking > 0.8 && c.speed > 12 && !c.reversing ? 0.25 : 0);
        if (rear) this.fx.skids.add(i - 2, w.x, w.z, w.ground + 0.014, s, k, a > 0.22 && this.inCar ? Math.min(0.62, a * 0.8) : 0);
        // en mojado la goma no humea tanto: levanta agua
        if (rear && a > 0.3 && this.inCar) this.fx.tyreSmoke(dt, w.x, w.z, w.ground, c.vx, c.vz, a * (1 - 0.6 * this.weather.wet));
        if (rear && this.weather.wet > 0.25 && c.speed > 9) this.fx.spray(dt, w.x, w.z, w.ground, c.vx, c.vz, this.weather.wet * smoothstep(9, 40, c.speed));
      }
    }
    this.smokeCol.copy((this.scene.fog as THREE.FogExp2).color).multiplyScalar(0.72).addScalar(0.05 + (1 - night) * 0.1);
    const wx = this.weather;
    if (this.state !== 'pause') wx.update(dt, playing, this.camera, this.smokeCol, this.pipe.renderer.domElement.height, this.inCar ? 0 : this.walk.y);
    if (this.state !== 'pause') this.fx.update(dt, this.pipe.renderer.domElement.height, this.camera.fov, this.smokeCol);

    // personaje
    if (!this.inCar) {
      const stepNow = this.person.animate(playing ? dt : 0, this.walk, !(this.rig.footView === 1 && playing && !this.hero.down), this.rig.yaw, this.rig.pitch);
      if (stepNow && playing) this.audio.step(this.walk.speed > 4, this.walk.onMetal);
    }
    this.trace?.update(playing ? dt : 0, this.person, this.walk, !this.inCar && !this.hero.down);
    this.markers.update(dt, who.x, who.z, this.inCar, this.state === 'garage');
    this.traffic.sync(this.camera, night, sky.lightDir);
    if (this.state !== 'pause') {
      this.near.length = 0; this.near.push(c); if (this.ride) this.near.push(o); this.traffic.around(who.x, who.z, 60, this.near as Vehicle[]);
      this.people.update(playing ? dt : 0, this.camera, this.near, this.inCar ? null : Object.assign(me, { x: this.walk.x, y: this.walk.y, z: this.walk.z, heading: this.walk.heading, down: this.hero.down || this.hero.dead }), night, wx.rain);
    }

    // imagen: obturador, bruma, bloom y gradación según lo que ocurre
    const P = this.pipe;
    cullDetails(this.camera.position, P.detail, sky.lightDir);
    if (this.ride) { this.rideBox.position.set(c.x, c.y, c.z); this.rideBox.rotation.y = c.heading; P.follow(this.rideBox, RIDE_BOX[0], RIDE_BOX[1]); } else if (this.inCar) P.follow(m.root, CAR_BOX[0], CAR_BOX[1]); else P.follow(this.person.root, MAN_BOX[0], MAN_BOX[1]);
    // a pie, casi nítido aunque se gire la cámara; en coche el desenfoque llega con la velocidad
    const rush = this.inCar && playing ? smoothstep(11, 46, c.speed) : 0;
    P.shutter = 0.07 + rush * 0.4 + (rush && c.nitroOn ? 0.2 : 0); P.smear = 0.012 + 0.04 * rush;
    P.haze = 0.004 + 0.017 * night + 0.02 * wx.rain; P.sunHaze = (this.scene.fog as THREE.FogExp2).density * 0.85;
    { const y = this.ground(who.x, who.z, who.y); P.mirror = y < 0.5 ? 0 : y; }
    P.spot = this.inCar ? lights * (0.3 + 0.7 * night) * 1.2 : 0;
    P.spotPos.copy(this.spotL.position); P.spotDir.copy(this.spotL.target.position).sub(P.spotPos).normalize();
    P.bloomK.strength = 0.13 + 0.17 * night + 0.07 * wx.rain; P.bloomK.threshold = 1.25 - 0.3 * night;
    P.grade(gradeFor(sky.elevation, wx.rain));
    this.pipe.flash = damp(this.pipe.flash, 0, 5, dt);

    if (c.gear !== this.shiftGear) { if (playing && this.inCar && c.gear > 1 && c.gear > this.shiftGear) this.audio.shift(); this.shiftGear = c.gear; }
    this.audio.frame({ rpm: this.inCar ? c.rpm : 900, throttle: this.inCar && playing ? c.throttle : 0, speed: c.speed, slip: this.inCar && playing ? Math.max(c.slip, c.wheelspin * 0.6) : 0, nitro: c.nitroOn && playing, inCar: this.inCar, distance: this.inCar ? 0 : 99, rain: wx.rain, wet: wx.wet });
    const q = this.camera.position; this.audio.siren(this.police.signal(q.x, q.z, this.inCar ? c.vx : 0, this.inCar ? c.vz : 0));

    if (playing || this.state === 'garage') this.updateHud(dt, who);
  }

  /** Fotograma en un interior: la calle sigue viva detrás del escaparate. */
  private syncIndoor(dt: number) {
    const playing = this.state === 'play' && !this.busy, d = this.indoor.door!, P = this.pipe;
    const { sky, indoor, traffic, people, weather: wx } = this, t = playing ? dt : 0, out = indoor.out; indoor.peek(this.camera);
    this.focus.set(d.x + d.nx * 24, 0, d.z + d.nz * 24); sky.overcast = wx.rain; sky.update(playing ? dt : dt * 0.15, this.focus, out);
    const night = U.uNight.value, fog = (this.scene.fog as THREE.FogExp2).color;
    if (this.state !== 'pause') {
      this.strays.length = 0; people.strays(this.strays); this.city.update(dt, this.camera.position); wx.update(dt, playing, out, this.smokeCol.copy(fog).multiplyScalar(0.72).addScalar(0.1), this.pipe.renderer.domElement.height, 0);
      traffic.update(t, this.own, this.strays, null, { x: d.x, z: d.z, fx: d.nx, fz: d.nz });
      this.near.length = 0; this.near.push(this.own); traffic.around(d.x, d.z, 60, this.near as Vehicle[]);
      out.matrixWorld.decompose(eye.position, eye.quaternion, eye.scale); eye.lookAt(d.x + d.nx * 60, 1.6, d.z + d.nz * 60); eye.updateMatrixWorld(); people.update(t, eye, this.near, null, night, wx.rain);
    }
    // ¿llega el sol a la puerta o lo tapa el edificio de enfrente?
    const v = sky.sunDir, x = d.x + d.nx * 0.8, z = d.z + d.nz * 0.8, L = 160;
    this.sunFree = damp(this.sunFree, v.y > 0.02 && this.grid.sweep(x, 1.5, z, x + v.x * L, 1.5 + v.y * L, z + v.z * L, 0) >= 1 ? 1 : 0, 3, dt);
    indoor.daylight(sky.light, v, fog, sky.exposure, this.sunFree);
    traffic.sync(out, night, sky.lightDir);
    const real = [night, wx.wet, wx.rain];
    this.pipe.before = () => { if (!indoor.peek(this.camera)) return; [U.uNight.value, U.uWet.value, U.uRain.value] = real; cullDetails(out.position, this.pipe.detail, sky.lightDir); indoor.paint(this.scene, sky.exposure); U.uNight.value = U.uWet.value = U.uRain.value = 0; };
    U.uNight.value = U.uWet.value = U.uRain.value = 0;
    if (this.person.animate(playing ? dt : 0, this.walk, !(this.rig.footView === 1 && playing && !this.hero.down), this.rig.yaw, this.rig.pitch) && playing) this.audio.step(this.walk.speed > 4, false);
    this.indoor.update(dt); P.follow(this.person.root, MAN_BOX[0], MAN_BOX[1]); P.shutter = 0.07; P.smear = 0.012; P.haze = P.sunHaze = 0; P.spot = 0; P.bloomK.strength = 0.16; P.bloomK.threshold = 1.5; P.grade(INDOOR); P.flash = 0;
    this.audio.frame({ rpm: 900, throttle: 0, speed: 0, slip: 0, nitro: false, inCar: false, distance: 99, rain: this.weather.rain * 0.3, wet: 0 }); this.audio.siren(null);
    if (playing) this.updateHud(dt, d);
  }

  private updateHud(dt: number, who: { x: number; z: number }) {
    const c = this.car, job = this.missions.job;
    const zone = this.missions.zones.find((z) => z.inside);
    let prompt: string | null = null, near: 'own' | Vehicle | null = null;
    const spot = this.indoor.spot(), door = spot || !this.hero.able ? null : this.nearDoor();
    if (this.state === 'garage') prompt = null;
    else if (spot) prompt = `<b>F</b> ${spot.label}`;
    else if (door) prompt = door.shop < 0 ? '<b>F</b> para entrar en casa' : SHOPS[door.shop] ? `<b>F</b> para entrar en ${shopInfo(door.shop).name}` : 'Este local está cerrado';
    else if (!this.inCar && this.hero.able && !this.board && !this.indoor.now && (near = this.nearCar())) prompt = near === 'own' ? '<b>F</b> para subir' : near.cop ? '<b>F</b> para llevarte el patrullero' : near.npc ? '<b>F</b> para quitarle el coche' : '<b>F</b> para llevarte el coche';
    else if (this.exiting) prompt = 'Frenando para bajar';
    else if (this.atWorkshop) prompt = '<b>G</b> para entrar al taller (25 % de descuento)';
    else if (job?.onFoot && !this.inCar) prompt = 'Vuelve al coche para hacer la entrega';
    else if (zone && zone.score > 0) prompt = `${zone.name}: <b>${Math.round(zone.score).toLocaleString('es-ES')}</b> puntos`;
    if (this.police.arrest > 0.12) prompt = this.inCar ? 'Te están deteniendo. <b>Acelera</b>' : 'Te están deteniendo. <b>Corre</b>';
    this.hud.update(dt, {
      wanted: this.police.level, hiding: this.police.level > 0 && !this.police.seen && this.police.hidden > 1,
      inCar: this.inCar, kmh: c.kmh, gear: c.gear === 0 ? 'R' : c.speed < 0.4 && c.throttle < 0.1 ? 'N' : String(c.gear), rpm: c.rpm, nitro: c.nitro, nitroOn: c.nitroOn, hasNitro: !this.ride, health: this.hero.health / this.hero.max,
      money: this.save.money, clock: this.sky.clock, cases: this.missions.cases, combo: this.combo, firstPerson: !this.inCar && this.rig.footView === 1,
      job: job ? { title: job.target.name, sub: `${Math.round(Math.hypot(job.target.x - who.x, job.target.z - who.z))} m, ${formatMoney(job.pay)}`, time: Math.max(0, job.time) } : null, prompt,
    });
    this.shown = { x: who.x, z: who.z, heading: this.inCar ? c.heading : this.rig.yaw, speed: this.inCar ? c.speed : 0, car: this.inCar && !this.ride ? null : this.own, inCar: this.inCar, missions: this.missions, home: this.plan.home, shops: this.inCar ? none : this.plan.doors, route: job ? this.path : null, dest: this.dest, police: this.indoor.now ? none : this.police.blips }; this.map.draw(this.shown);
  }
}
const tmpV = new THREE.Vector3();
/** Cajas (centro, semiejes) de lo que sigue la cámara, para el desenfoque de movimiento. */
const CAR_BOX = [new THREE.Vector3(0, 0.68, 0), new THREE.Vector3(1.15, 0.72, 2.5)], MAN_BOX = [new THREE.Vector3(0, 0.95, 0), new THREE.Vector3(0.55, 1.05, 0.55)], RIDE_BOX = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1.2, 1.1, 2.7)];
const sus = {} as Suspect, wish = { x: 0, z: 0 }, me = { x: 0, y: 0, z: 0, heading: 0, down: false }, noop = () => {}, none: never[] = [], eye = new THREE.PerspectiveCamera();
const INDOOR = { white: [1, 1, 1], lift: [0.002, 0.001, 0], gamma: [1, 1, 1], gain: [1, 1, 1], shadow: [1, 0.99, 0.98], high: [1.01, 1, 0.98], sat: 1.06, con: 0.2 } as Grade;
