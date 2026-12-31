/** Une los sistemas: estados, coche ↔ a pie, puntuación, efectos y HUD. */
import * as THREE from 'three';
import { GameAudio } from './core/audio';
import { ColliderGrid } from './core/collision';
import { Input } from './core/input';
import { loadFonts } from './ui/fonts';
import { loadModels } from './core/models';
import { freshSave, loadSave, writeSave, type SaveData } from './core/save';
import { clamp, damp, formatMoney, smoothstep } from './core/util';
import { CAR_VIEWS, CameraRig, FOOT_VIEWS } from './entities/cameraRig';
import { buildPlayerCar, SPORT_WHEEL, type PlayerCarModel } from './entities/carModel';
import { CarPhysics, collideStatic, type CarInput, type Hit } from './entities/carPhysics';
import { Effects } from './entities/effects';
import { PlayerModel, WalkBody } from './entities/player';
import { Combo } from './gameplay/combo';
import { Markers } from './gameplay/markers';
import { Missions } from './gameplay/missions';
import { route, type P2 } from './gameplay/route';
import { COLORS, NEONS, tuningOf } from './gameplay/upgrades';
import { U, patchScene } from './render/materials';
import { gradeFor } from './render/grading';
import { Pipeline } from './render/pipeline';
import { Hud } from './ui/hud';
import { Minimap } from './ui/minimap';
import { buildCity, cullDetails, roadMeshes, type City } from './world/city';
import { createPlan, laneOffset, makeGround, type CityPlan } from './world/plan';
import { setAnisotropy } from './world/textures';
import { Sky } from './world/sky';
import { People } from './world/people';
import { Traffic } from './world/traffic';
import { Weather } from './world/weather';

type State = 'load' | 'title' | 'play' | 'pause' | 'garage';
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
  readonly car = new CarPhysics();
  readonly combo = new Combo();
  readonly input: Input;
  readonly pipe: Pipeline;
  plan!: CityPlan; grid!: ColliderGrid; walk!: WalkBody; traffic!: Traffic; missions!: Missions; sky!: Sky; rig!: CameraRig; weather!: Weather; people!: People;
  private city!: City; private hud!: Hud; private map!: Minimap; private markers!: Markers; private fx!: Effects;
  private model!: PlayerCarModel; private person!: PlayerModel;
  private ground!: (x: number, z: number) => number;
  private spotL = new THREE.SpotLight(0xfff1d8, 0, 75, 0.46, 0.75, 1.35);
  private neonLight = new THREE.PointLight(0xffffff, 0, 7, 1.8);
  private acc = 0; private orbit = 0; private shiftGear = 1; private routeT = 0; private path: P2[] | null = null;
  private exiting = false; private beepAt = 0; private last = 0; private driftHold = 0; private scrapeT = 0; private hornT = 0;
  private jumpQueued = false;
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
    this.grid = new ColliderGrid(this.plan.boxes);
    this.ground = makeGround(this.plan);
    this.city = await buildCity(this.plan, tick);
    this.scene.add(this.city.group);
    this.sky = new Sky(this.scene, this.pipe.renderer);
    this.pipe.setSun(this.sky.light);
    this.pipe.hideInReflection = roadMeshes;
    await tick('Cargando coches y gente');
    const models = await loadModels();
    await tick('Repartiendo tráfico');
    this.traffic = new Traffic(this.plan, this.grid, this.ground, this.scene, models.car.get('wheelLow')!, (f) => this.city.setSignals(f));
    this.traffic.onHorn = (d) => { if (this.hornT <= 0 && d < 40) { this.audio.horn(1 - d / 45); this.hornT = 3; } };
    this.model = buildPlayerCar(models.car);
    this.person = new PlayerModel(models.player);
    this.people = new People(this.plan, this.grid, models.people, this.scene);
    this.walk = new WalkBody(this.grid, this.ground, this.plan.limit);
    this.scene.add(this.model.root, this.person.root, this.spotL, this.spotL.target, this.neonLight);
    this.person.root.visible = false;
    this.fx = new Effects(this.scene);
    this.weather = new Weather(this.scene, this.ground); this.weather.setMode(this.save.weather);
    this.rig = new CameraRig(this.camera, this.grid);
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
    const r = this.plan.roadsZ[2];
    this.car.place(this.plan.roadsX[4].c + 48, r.c - laneOffset(0), -Math.PI / 2);
    this.rig.snapBehind(-Math.PI / 2);
    // despejar la salida
    this.traffic.cars.forEach((v) => { if (v.npc && Math.hypot(v.x - this.car.x, v.z - this.car.z) < 28) v.x += 9999; });
  }

  private setupMissions() {
    const { hud, audio, save } = this;
    this.missions = new Missions(this.plan, save, {
      jobStart: (j) => {
        audio.start_(); this.routeT = 0;
        hud.announce(j.onFoot ? 'Paquete recogido' : 'Encargo nuevo', j.onFoot ? `Vuelve al coche y llévalo a ${j.target.name}. Paga: ${formatMoney(j.pay)}` : `Entrega en ${j.target.name}. Paga: ${formatMoney(j.pay)}`, 'var(--ink)', 3);
      },
      jobDone: (_j, pay, bonus) => { audio.success(); this.earn(pay + bonus); hud.announce('Entregado', `${formatMoney(pay)} más ${formatMoney(bonus)} por rapidez`, 'var(--ink)', 3); this.path = null; writeSave(save); },
      jobFail: () => { audio.fail(); hud.announce('Fuera de tiempo', 'Hay más encargos marcados con € en el mapa', 'var(--red)', 3); this.path = null; },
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
    this.car.tuning = tuningOf(this.save);
  }

  // ---------------------------------------------------------------- estados
  play() {
    this.audio.start(); this.audio.suspend(false);
    const first = this.state === 'title';
    this.hud.close(); this.hud.show(true);
    this.input.enabled = true; this.input.clear(); this.input.lock();
    if (this.state !== 'pause') this.rig.cut();
    this.state = 'play';
    if (first) this.hud.announce('Avenida Central', 'Conduce hasta una marca € del mapa para coger un encargo', 'var(--ink)', 5);
  }
  pause() {
    if (this.state !== 'play') return;
    this.state = 'pause';
    this.input.enabled = false; this.input.clear(); this.input.unlock();
    this.audio.suspend(true); writeSave(this.save);
    this.hud.pause(this.save, {
      resume: () => this.play(),
      quality: (q) => { this.save.quality = q; this.pipe.setQuality(q); writeSave(this.save); },
      weather: (w) => { this.save.weather = w; this.weather.setMode(w); writeSave(this.save); },
      volume: (v) => { this.save.volume = v; this.audio.setVolume(v); },
      reset: () => { Object.assign(this.save, freshSave()); writeSave(this.save); location.reload(); },
    });
  }
  private get atWorkshop() { const g = this.plan.garage; return this.inCar && Math.hypot(this.car.x - g.x, this.car.z - g.z) < 5.5 && this.car.speed < 6; }

  openGarage() {
    const workshop = this.atWorkshop;
    this.state = 'garage'; this.hud.show(false);
    this.input.enabled = false; this.input.clear(); this.input.unlock();
    this.orbit = this.car.heading + 0.75; this.rig.cut();
    const spend = (cost: number) => { if (this.save.money < cost) { this.audio.fail(); return false; } this.save.money -= cost; if (cost) this.hud.gain(-cost); this.audio.coin(); return true; };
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
    for (const [f, l] of [[0.1, 1.5], [0.1, -1.5], [-2.9, 0], [2.9, 0], [-1.6, 1.6], [-1.6, -1.6]]) {
      const x = c.x + s * f + k * l, z = c.z + k * f - s * l;
      if (!this.walk.free(x, z)) continue;
      if (this.traffic.cars.some((v) => { const dx = x - v.x, dz = z - v.z, a = Math.sin(v.heading), b = Math.cos(v.heading); return Math.abs(dx * a + dz * b) < v.halfL + 0.4 && Math.abs(dx * b - dz * a) < v.halfW + 0.4; })) continue;
      this.walk.place(x, z); this.walk.heading = c.heading;
      this.person.root.position.set(x, this.walk.y, z); this.person.root.rotation.y = c.heading;
      this.inCar = false; this.exiting = false;
      c.vx = c.vz = c.w = 0; c.nitroOn = false;
      this.combo.timer = Math.min(this.combo.timer, 0.01); // al bajar se cobra la racha
      this.rig.yaw = c.heading; this.rig.pitch = -0.1; this.rig.cut(); this.audio.door();
      return;
    }
    this.exiting = false;
    this.hud.pop('No hay sitio para bajar');
  }
  private nearCar() { return !this.inCar && Math.hypot(this.walk.x - this.car.x, this.walk.z - this.car.z) < 3.4 && Math.abs(this.walk.y - this.car.y) < 1.2; }
  private enter() { this.inCar = true; this.person.root.visible = false; this.rig.snapBehind(this.car.heading); this.rig.cut(); this.audio.door(); }

  /** Devuelve el coche a la calzada más cercana si se queda encajado. */
  recover() {
    const { car: c, plan: p } = this, near = (a: { c: number }[], v: number) => a.reduce((b, r) => (Math.abs(r.c - v) < Math.abs(b.c - v) ? r : b));
    const rx = near(p.roadsX, c.x), rz = near(p.roadsZ, c.z);
    if (Math.abs(rx.c - c.x) < Math.abs(rz.c - c.z)) { const d = Math.cos(c.heading) >= 0 ? 1 : -1; c.place(rx.c - d * laneOffset(0), clamp(c.z, p.roadsZ[0].c, p.roadsZ[8].c), d > 0 ? 0 : Math.PI); }
    else { const d = Math.sin(c.heading) >= 0 ? 1 : -1; c.place(clamp(c.x, p.roadsX[0].c, p.roadsX[8].c), rz.c + d * laneOffset(0), (d * Math.PI) / 2); }
    this.traffic.cars.forEach((v) => { if (v.npc && Math.hypot(v.x - c.x, v.z - c.z) < 9) v.x += 9999; });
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
    this.pipe.render(dt, this.sky.exposure);
  };

  update(dt: number) {
    const i = this.input;
    if (this.state === 'play') this.updatePlay(dt);
    else if (this.state === 'garage') { if (i.hit('KeyG', 'Escape')) this.play(); }
    else if (this.state === 'pause') { if (i.hit('Escape')) this.play(); }

    if (this.state === 'garage') { this.orbit += dt * 0.22; this.rig.orbit(dt, this.car, this.orbit, 6, 1.3, 1.35); }
    else if (this.state === 'title') { this.orbit += dt * 0.07; this.rig.orbit(dt, this.car, this.car.heading + 0.5 + Math.sin(this.orbit) * 0.4, 5.4, 0.95, -1.5); }

    this.syncVisuals(dt);
    i.endFrame(dt);
  }

  private updatePlay(dt: number) {
    const { input: i, car: c } = this;
    if (i.hit('Escape')) { this.pause(); return; }
    if (i.hit('KeyG')) { this.openGarage(); return; }
    if (i.hit('KeyH')) { this.save.showHelp = !this.save.showHelp; this.hud.setHelp(this.save.showHelp); }
    if (i.hit('KeyC')) {
      this.rig.cut(); this.audio.click();
      if (this.inCar) { this.rig.carView = (this.rig.carView + 1) % 3; this.hud.pop(CAR_VIEWS[this.rig.carView]); } else { this.rig.footView ^= 1; this.hud.pop(FOOT_VIEWS[this.rig.footView]); }
    }
    if (i.hit('KeyF', 'KeyE')) { if (this.inCar) this.exiting = !this.exiting; else if (this.nearCar()) this.enter(); }
    if (i.hit('KeyR') && this.inCar) this.recover();
    if (this.exiting && c.speed < 1.2) this.tryExit();
    this.hornT -= dt; this.scrapeT -= dt;

    const fwd = i.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']), left = i.axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']);
    const space = i.down('Space'), shift = i.down('ShiftLeft', 'ShiftRight');
    if (!this.inCar && i.hit('Space')) this.jumpQueued = true;
    const drive: CarInput = this.inCar && !this.exiting ? { throttle: fwd > 0 ? 1 : 0, brake: fwd < 0 ? 1 : 0, steer: left, handbrake: space, nitro: shift } : this.inCar ? { throttle: 0, brake: c.forward > 0.5 ? 1 : 0, steer: left, handbrake: true, nitro: false } : IDLE_INPUT;

    let wx = 0, wz = 0;
    if (!this.inCar) {
      const y = this.rig.yaw, l = Math.hypot(fwd, left) || 1, sp = shift ? 6.4 : 2.7;
      wx = ((Math.sin(y) * fwd + Math.cos(y) * left) / l) * sp; wz = ((Math.cos(y) * fwd - Math.sin(y) * left) / l) * sp;
      if (this.rig.footView === 1) this.walk.heading = y; else if (wx || wz) this.walk.heading = Math.atan2(wx, wz);
    }

    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      if (this.inCar || c.speed > 0.02 || Math.abs(c.w) > 0.01) {
        c.step(STEP, drive, this.ground);
        collideStatic(c, this.grid, this.onHit);
        this.keepInside();
      }
      this.traffic.collide(c, this.onHit);
      if (!this.inCar) {
        this.walk.step(STEP, wx, wz, this.jumpQueued); this.jumpQueued = false;
        if (this.walk.landed > 7) this.audio.land(this.walk.landed);
        if (this.walk.y < 1.6 && this.traffic.pushPerson(this.walk, 0.33, c) && this.scrapeT <= 0) { this.scrapeT = 1; this.rig.kick(0.6); this.audio.land(9); }
      }
    }
    const who = this.inCar ? c : this.walk;
    this.camera.getWorldDirection(tmpV);
    const fl = Math.hypot(tmpV.x, tmpV.z) || 1;
    this.traffic.update(dt, c, this.inCar ? null : this.walk, { x: who.x, z: who.z, fx: tmpV.x / fl, fz: tmpV.z / fl });

    if (this.inCar) this.scoreDriving(dt);
    this.combo.update(dt);
    this.missions.update(dt, { x: who.x, y: who.y, z: who.z, inCar: this.inCar, kmh: c.kmh });
    const job = this.missions.job;
    if (job) {
      if ((this.routeT -= dt) <= 0) { this.routeT = 0.4; this.path = route(this.plan, who.x, who.z, job.target.x, job.target.z).pts; }
      const s = Math.ceil(job.time); if (job.time < 10 && s !== this.beepAt) { this.beepAt = s; this.audio.beep(s <= 3); }
    }

    if (this.inCar) this.rig.car(dt, c, i); else this.rig.foot(dt, this.walk, this.person, i);
  }

  /** Red de seguridad: ni valores no válidos ni posiciones fuera del mapa. */
  private keepInside() {
    const c = this.car, L = this.plan.limit;
    if (!Number.isFinite(c.x + c.z + c.vx + c.vz + c.w + c.heading)) { this.spawn(); return; }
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
    const { car: c, model: m, sky } = this, playing = this.state === 'play';
    const who = this.inCar ? c : this.walk;
    this.focus.set(who.x, 0, who.z);
    this.camera.getWorldDirection(tmpV); tmpV.y = 0; tmpV.normalize();
    this.focus.addScaledVector(tmpV, sky.shadowRange * 0.55);
    sky.overcast = this.weather.rain;
    sky.update(playing ? dt : dt * 0.15, this.focus, this.camera);
    if (this.state !== 'pause') this.city.update(dt);
    const night = U.uNight.value, lights = Math.max(smoothstep(0.08, 0.3, U.uLit.value), this.weather.rain * 0.6);

    // coche
    m.root.position.set(c.x, 0, c.z); m.root.rotation.y = c.heading;
    m.body.position.y = c.y; m.body.rotation.set(c.pitch, 0, c.roll);
    m.wheels.forEach((w, i) => {
      w.steer.position.y = SPORT_WHEEL.rad + c.wheels[i].ground;
      if (i < 2) w.steer.rotation.y = c.steer;
      w.spin.rotation.x = c.handbrake && this.inCar && i > 1 ? w.spin.rotation.x : c.wheelRot + (i > 1 ? c.wheelspin * c.wheelRot * 0.2 : 0);
    });
    const braking = this.inCar && (c.braking > 0 || c.handbrake) && playing;
    m.tail.emissiveIntensity = damp(m.tail.emissiveIntensity, braking ? 7 : this.inCar ? 0.7 + night * 1.6 : 0.15, 22, dt);
    m.reverse.emissiveIntensity = c.reversing && this.inCar ? 2.5 : 0;
    m.head.emissiveIntensity = this.inCar ? 1.6 + lights * 7 : 0.15;
    const s = Math.sin(c.heading), k = Math.cos(c.heading);
    this.spotL.position.set(c.x + s * 2.3, c.y + 0.72, c.z + k * 2.3);
    this.spotL.target.position.set(c.x + s * 24, c.y - 0.5 - c.pitch * 22, c.z + k * 24); this.spotL.target.updateMatrixWorld();
    this.spotL.intensity = this.inCar ? lights * 150 * (0.35 + 0.65 * night) : 0;
    const nk = 0.35 + night * 0.9;
    (m.neon.material as THREE.ShaderMaterial).uniforms.uK.value = nk; m.neon.position.y = 0.035 + Math.max(0, c.y);
    this.neonLight.position.set(c.x, 0.25 + c.y, c.z); this.neonLight.intensity = m.neon.visible ? nk * 5 : 0;
    m.flames.forEach((f, i) => { f.visible = c.nitroOn && playing; if (f.visible) f.scale.set(1, 1, 0.7 + Math.random() * 0.75 + i * 0.05); });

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
      const stepNow = this.person.animate(playing ? dt : 0, this.walk, !(this.rig.footView === 1 && playing));
      if (stepNow && playing) this.audio.step(this.walk.speed > 4, this.walk.onMetal);
    }
    this.markers.update(dt, who.x, who.z, this.inCar, this.state === 'garage');
    this.traffic.sync(this.camera, night);
    if (this.state !== 'pause') this.people.update(dt, this.camera, c, this.inCar ? null : this.walk, night, wx.rain);

    // imagen: obturador, bruma, bloom y gradación según lo que ocurre
    const P = this.pipe;
    cullDetails(this.camera.position, P.detail);
    if (this.inCar) P.follow(m.root, CAR_BOX[0], CAR_BOX[1]); else P.follow(this.person.root, MAN_BOX[0], MAN_BOX[1]);
    P.shutter = !playing ? 0.3 : this.inCar ? 0.55 + (c.nitroOn ? 0.3 : 0) : 0.32;
    P.haze = 0.011 + 0.01 * night + 0.02 * wx.rain;
    P.spot = this.inCar ? lights * (0.3 + 0.7 * night) * 1.2 : 0;
    P.spotPos.copy(this.spotL.position); P.spotDir.copy(this.spotL.target.position).sub(P.spotPos).normalize();
    P.bloomK.strength = 0.22 + 0.16 * night + 0.1 * wx.rain; P.bloomK.threshold = 1.25 - 0.3 * night;
    P.grade(gradeFor(sky.elevation, wx.rain));
    this.pipe.flash = damp(this.pipe.flash, 0, 5, dt);

    if (c.gear !== this.shiftGear) { if (playing && this.inCar && c.gear > 1 && c.gear > this.shiftGear) this.audio.shift(); this.shiftGear = c.gear; }
    this.audio.frame({ rpm: this.inCar ? c.rpm : 900, throttle: this.inCar && playing ? c.throttle : 0, speed: c.speed, slip: this.inCar && playing ? Math.max(c.slip, c.wheelspin * 0.6) : 0, nitro: c.nitroOn && playing, inCar: this.inCar, distance: this.inCar ? 0 : 99, rain: wx.rain, wet: wx.wet });

    if (playing || this.state === 'garage') this.updateHud(dt, who);
  }

  private updateHud(dt: number, who: { x: number; z: number }) {
    const c = this.car, job = this.missions.job;
    const zone = this.missions.zones.find((z) => z.inside);
    let prompt: string | null = null;
    if (this.state === 'garage') prompt = null;
    else if (this.nearCar()) prompt = '<b>F</b> para subir';
    else if (this.exiting) prompt = 'Frenando para bajar';
    else if (this.atWorkshop) prompt = '<b>G</b> para entrar al taller (25 % de descuento)';
    else if (job?.onFoot && !this.inCar) prompt = 'Vuelve al coche para hacer la entrega';
    else if (zone && zone.score > 0) prompt = `${zone.name}: <b>${Math.round(zone.score).toLocaleString('es-ES')}</b> puntos`;
    this.hud.update(dt, {
      inCar: this.inCar, kmh: c.kmh, gear: c.gear === 0 ? 'R' : c.speed < 0.4 && c.throttle < 0.1 ? 'N' : String(c.gear), rpm: c.rpm, nitro: c.nitro, nitroOn: c.nitroOn,
      money: this.save.money, clock: this.sky.clock, cases: this.missions.cases, combo: this.combo, firstPerson: !this.inCar && this.rig.footView === 1,
      job: job ? { title: job.target.name, sub: `${Math.round(Math.hypot(job.target.x - who.x, job.target.z - who.z))} m, ${formatMoney(job.pay)}`, time: Math.max(0, job.time) } : null, prompt,
    });
    this.map.draw({ x: who.x, z: who.z, heading: this.inCar ? c.heading : this.rig.yaw, speed: this.inCar ? c.speed : 0, car: c, inCar: this.inCar, missions: this.missions, route: job ? this.path : null });
  }
}
const tmpV = new THREE.Vector3();
/** Cajas (centro, semiejes) de lo que sigue la cámara, para el desenfoque de movimiento. */
const CAR_BOX = [new THREE.Vector3(0, 0.68, 0), new THREE.Vector3(1.15, 0.72, 2.5)], MAN_BOX = [new THREE.Vector3(0, 0.95, 0), new THREE.Vector3(0.55, 1.05, 0.55)];
