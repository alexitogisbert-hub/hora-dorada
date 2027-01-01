/** HUD y pantallas. Solo toca el DOM cuando cambia el valor mostrado. */
import type { SaveData } from '../core/save';
import type { Quality } from '../render/pipeline';
import { clamp, formatMoney } from '../core/util';
import { COLORS, COLOR_COST, COSTS, MAX_LEVEL, NEONS, NEON_COST, UPGRADES, WORKSHOP_DISCOUNT, type UpgradeKey } from '../gameplay/upgrades';
import { CASES } from '../gameplay/missions';

const el = (cls: string, html = '', tag = 'div') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
const KEYS: [string, string][] = [
  ['W A S D', 'Conducir y andar'], ['Espacio', 'Freno de mano, saltar'], ['Shift', 'Turbo, correr'], ['F', 'Coches y puertas'], ['Clic, Q', 'Pegar'],
  ['C', 'Cambiar de cámara'], ['G', 'Garaje'], ['M', 'Mapa'], ['R', 'Volver a la calzada'], ['H', 'Ver u ocultar esta lista'], ['Esc', 'Pausa'],
];
const keyList = () => `<dl class="keys">${KEYS.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
const CREDITS = `<p>Peatones y animaciones: Microsoft Rocketbox, © 2020 Microsoft, licencia MIT. Saltos y golpes: mocap.cs.cmu.edu, base de datos creada con fondos de NSF EIA-0196217.</p>
  <p>Muebles: glTF Sample Assets de Khronos, de Eric Chadwick (Darmstadt Graphics Group y Wayfair), Fran Calvente, Rico Cilliers, Sean Thomas y Shopify, licencias CC BY 4.0 y CC0, simplificados. El detalle está en CREDITOS.md.</p>
  <p>Deportivo: a partir de «Car Concept» de Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, licencia CC BY 4.0. Se ha simplificado, cambiado de proporciones y quitado los logotipos.</p>
  <p>Letras: Overpass, Yellowtail, Lobster, Pacifico, Abril Fatface, Alfa Slab One, Bebas Neue, Josefin Sans y Oswald, con licencias OFL y Apache 2.0.</p>`;

const STAR = '<svg viewBox="0 0 20 20"><path d="M10 1.2l2.6 5.7 6.2.7-4.6 4.2 1.3 6.1L10 14.8l-5.5 3.1 1.3-6.1L1.2 7.6l6.2-.7z"/></svg>';

export class Hud {
  readonly root: HTMLElement;
  private hud = el('hud');
  private speed = el('speed off', dial());
  private top = el('top', `<div class="money"></div><div class="gain"></div><div class="stars">${STAR.repeat(3)}</div><div class="sub"></div><div class="sub cases"></div>`);
  private health = el('health', '<i></i><u></u>');
  private flash = el('flash');
  private black = el('black');
  private combo = el('combo', '<div class="l"></div><div class="m">×1</div><div class="p"></div><div class="b"><i></i></div>');
  private job = el('job hide', '<div><b></b><small></small></div><div class="t"></div>');
  private pops = el('pops');
  private banner = el('banner', '<h2></h2><p></p>');
  private prompt = el('prompt hide');
  private help = el('help');
  private dot = el('dot hide');
  private cache = new Map<string, string>();
  private money = 0; private gainT = 0; private bannerT = 0;
  private overlay: HTMLElement | null = null;

  constructor(root: HTMLElement, map: HTMLElement) {
    this.root = root;
    this.help.innerHTML = keyList();
    this.hud.append(this.flash, map, this.health, this.speed, this.top, this.combo, this.job, this.pops, this.banner, this.prompt, this.help, this.dot);
    root.append(this.hud, this.black);
  }
  private q(e: HTMLElement, s: string) { return e.querySelector(s) as HTMLElement; }
  private set(id: string, v: string, fn: () => void) { if (this.cache.get(id) !== v) { this.cache.set(id, v); fn(); } }

  show(on: boolean) { this.hud.classList.toggle('on', on); }
  setHelp(on: boolean) { this.help.classList.toggle('hide', !on); }

  update(dt: number, s: { wanted: number; hiding: boolean; inCar: boolean; kmh: number; gear: string; rpm: number; nitro: number; nitroOn: boolean; hasNitro: boolean; health: number; money: number; clock: string; cases: number; combo: { active: boolean; mult: number; points: number; left: number; label: string; worth: number }; firstPerson: boolean; job: { title: string; sub: string; time: number } | null; prompt: string | null }) {
    this.set('inCar', String(s.inCar), () => this.speed.classList.toggle('off', !s.inCar));
    if (s.inCar) {
      const k = String(Math.round(s.kmh)); this.set('kmh', k, () => (this.q(this.speed, '.n').textContent = k));
      this.set('gear', s.gear, () => (this.q(this.speed, '.g').textContent = s.gear));
      const r = clamp(s.rpm / 9000, 0, 1), a = (A0 + r * SWEEP).toFixed(1); this.set('rpm', a, () => this.speed.querySelector('.needle')!.setAttribute('transform', `rotate(${a} 110 110)`));
      this.set('cut', String(s.rpm > 7600), () => this.q(this.speed, '.g').classList.toggle('cut', s.rpm > 7600));
      const n = s.nitro.toFixed(3); this.set('nitro', n, () => (this.q(this.speed, '.nitro i').style.transform = `scaleX(${n})`));
      this.set('nempty', String(s.nitro < 0.12 && !s.nitroOn), () => this.q(this.speed, '.nitro').classList.toggle('empty', s.nitro < 0.12 && !s.nitroOn));
    }
    this.set('hasN', String(s.hasNitro), () => this.q(this.speed, '.nitro').classList.toggle('hide', !s.hasNitro));
    const hp = s.health.toFixed(3); this.set('hp', hp, () => { for (const t of ['i', 'u']) this.q(this.health, t).style.transform = `scaleX(${hp})`; });
    this.set('hlow', String(s.health < 0.3), () => this.health.classList.toggle('low', s.health < 0.3));
    this.money += (s.money - this.money) * Math.min(1, dt * 7); if (Math.abs(s.money - this.money) < 1) this.money = s.money;
    const m = formatMoney(this.money); this.set('money', m, () => (this.q(this.top, '.money').textContent = m));
    this.set('wanted', `${s.wanted}${s.hiding}`, () => { const e = this.q(this.top, '.stars'); e.className = `stars${s.wanted ? ' on' : ''}${s.hiding ? ' hiding' : ''}`; [...e.children].forEach((c, i) => c.classList.toggle('lit', i < s.wanted)); });
    this.set('sub', s.clock, () => (this.q(this.top, '.sub').textContent = s.clock));
    this.set('cases', String(s.cases), () => (this.q(this.top, '.cases').textContent = `Maletines ${s.cases} de ${CASES}`));
    if (this.gainT > 0 && (this.gainT -= dt) <= 0) this.q(this.top, '.gain').classList.remove('on');
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) this.banner.classList.remove('on');

    const c = s.combo;
    this.set('combo', String(c.active), () => this.combo.classList.toggle('on', c.active));
    if (c.active) {
      const x = `×${c.mult}`; this.set('mult', x, () => (this.q(this.combo, '.m').textContent = x));
      const p = `${Math.round(c.points).toLocaleString('es-ES')} puntos, ${formatMoney(c.worth)}`; this.set('pts', p, () => (this.q(this.combo, '.p').textContent = p));
      this.set('clabel', c.label, () => (this.q(this.combo, '.l').textContent = c.label));
      this.q(this.combo, '.b i').style.transform = `scaleX(${c.left.toFixed(3)})`;
    }
    this.set('job', String(!!s.job), () => this.job.classList.toggle('hide', !s.job));
    if (s.job) {
      const { title, sub: js, time } = s.job;
      this.set('jt', title, () => (this.q(this.job, 'b').textContent = title)); this.set('js', js, () => (this.q(this.job, 'small').textContent = js));
      const t = time < 10 ? time.toFixed(1) : `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
      this.set('jtime', t, () => (this.q(this.job, '.t').textContent = t)); this.set('jlow', String(time < 10), () => this.q(this.job, '.t').classList.toggle('low', time < 10));
    }
    this.set('prompt', s.prompt ?? '', () => { this.prompt.classList.toggle('hide', !s.prompt); if (s.prompt) this.prompt.innerHTML = s.prompt; });
    this.set('dot', String(s.firstPerson), () => this.dot.classList.toggle('hide', !s.firstPerson));
  }

  pop(text: string, color = 'var(--ink)') {
    const p = el('pop'); p.textContent = text; p.style.color = color;
    while (this.pops.childElementCount > 3) this.pops.firstElementChild!.remove();
    this.pops.append(p); setTimeout(() => p.remove(), 1500);
  }
  gain(n: number) { const g = this.q(this.top, '.gain'); g.textContent = (n >= 0 ? '+ ' : '− ') + formatMoney(Math.abs(n)); g.classList.add('on'); this.gainT = 2.2; }
  /** Borde rojo al recibir daño. */
  hurt(n: number) { this.flash.style.transition = 'none'; this.flash.style.opacity = String(Math.min(0.9, 0.25 + n / 45)); requestAnimationFrame(() => requestAnimationFrame(() => { this.flash.style.transition = 'opacity .9s'; this.flash.style.opacity = '0'; })); }
  announce(title: string, text: string, color = 'var(--ink)', secs = 3) {
    const h = this.q(this.banner, 'h2'); h.textContent = title; h.style.color = color; this.q(this.banner, 'p').textContent = text;
    this.banner.classList.add('on'); this.bannerT = secs;
  }

  // ---------------------------------------------------------------- pantallas
  close() { this.overlay?.remove(); this.overlay = null; }
  open(e: HTMLElement) { this.close(); this.overlay = e; this.root.append(e); return e; }

  title(onPlay: () => void) {
    const e = this.open(el('screen title', `<div class="front"><h1>BUNJI</h1>
      <div class="go"><button class="btn" disabled>Conducir</button><span class="state"></span></div>
      <p class="lead">Encargos contrarreloj, radares, coches ajenos, tiendas donde entrar y una casa por arreglar.</p>
      ${keyList()}<button class="link">Créditos</button><div class="credits hide">${CREDITS}</div></div>`));
    (e.querySelector('.link') as HTMLElement).onclick = () => { e.querySelector('.credits')!.classList.toggle('hide'); e.querySelector('.keys')!.classList.toggle('hide'); };
    const b = e.querySelector('button')!, st = e.querySelector('.state') as HTMLElement;
    return {
      progress: (k: number, label: string) => { st.textContent = `${label}, ${Math.round(k * 100)} %`; },
      ready: () => { b.disabled = false; st.remove(); b.focus(); b.addEventListener('click', onPlay); },
    };
  }

  pause(s: SaveData, cb: { resume(): void; quality(q: Quality): void; weather(w: SaveData['weather']): void; volume(v: number): void; reset(): void }) {
    const best = Math.max(0, ...s.radarBest);
    const e = this.open(el('screen pause', `<div class="card"><h2>Pausa</h2>
      <dl class="stats"><dt>Entregas completadas</dt><dd>${s.deliveries}</dd><dt>Maletines</dt><dd>${s.cases.length} de ${CASES}</dd><dt>Mejor radar</dt><dd>${best} km/h</dd><dt>Mejor racha</dt><dd>${s.bestChain.toLocaleString('es-ES')} puntos</dd></dl>
      <label>Gráficos<select><option value="auto">Automática</option><option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option></select></label>
      <label>Clima<select class="wx"><option value="variable">Variable</option><option value="despejado">Despejado</option><option value="lluvia">Lluvia</option></select></label>
      <label>Volumen<input type="range" min="0" max="1" step="0.05" value="${s.volume}"></label>
      <button class="btn go">Continuar</button><button class="btn alt rst">Borrar partida</button></div>`));
    const sel = e.querySelector('select')!; sel.value = s.quality; sel.onchange = () => cb.quality(sel.value as Quality);
    const wx = e.querySelector('.wx') as HTMLSelectElement; wx.value = s.weather; wx.onchange = () => cb.weather(wx.value as SaveData['weather']);
    const r = e.querySelector('input')!; r.oninput = () => cb.volume(+r.value);
    (e.querySelector('.go') as HTMLButtonElement).onclick = cb.resume; (e.querySelector('.go') as HTMLButtonElement).focus();
    const x = e.querySelector('.rst') as HTMLButtonElement; let sure = false;
    x.onclick = () => { if (!sure) { sure = true; x.textContent = 'Pulsa otra vez para borrarla'; } else cb.reset(); };
  }

  /** Fundido a negro y vuelta. */
  fade(on: boolean) { this.black.style.opacity = on ? '1' : '0'; }

  shop(o: { title: string; note: string; money: number; items: { id: string; name: string; desc: string; price: number; state: 'libre' | 'puesto' | 'caro' }[]; back: string; pt?: boolean }, cb: { buy(id: string): void; close(): void }) {
    const top = this.overlay?.querySelector('.panel')?.scrollTop ?? 0;
    const e = this.open(el('screen', `<div class="panel"><h2>${o.title}</h2><div class="cash">${formatMoney(o.money)}</div><p class="note">${o.note}</p><div class="list">${o.items.map((i) =>
      `<div class="up"><b>${i.name}</b><small>${i.desc}</small><button class="btn" data-id="${i.id}" ${i.state === 'libre' ? '' : 'disabled'}>${i.state === 'puesto' ? (o.pt ? 'Já é seu' : 'Lo tienes') : i.price ? formatMoney(i.price) : o.pt ? 'Grátis' : 'Gratis'}</button></div>`).join('')}</div>
      <p style="margin:26px 0 0"><button class="btn alt go">${o.back}</button></p></div>`));
    e.querySelector('.panel')!.scrollTop = top;
    e.onclick = (ev) => { const b = (ev.target as HTMLElement).closest('button'); if (!b) return; if (b.dataset.id) cb.buy(b.dataset.id); else cb.close(); };
  }

  garage(s: SaveData, workshop: boolean, cb: { buy(k: UpgradeKey, cost: number): void; color(i: number, cost: number): void; neon(i: number, cost: number): void; close(): void }) {
    const off = workshop ? 1 - WORKSHOP_DISCOUNT : 1, price = (n: number) => Math.round((n * off) / 10) * 10;
    const cc = price(COLOR_COST), nc = price(NEON_COST);
    const e = this.open(el('screen', `<div class="panel"><h2>${workshop ? 'Auto Mecânica' : 'Garaje'}</h2><div class="cash">${formatMoney(s.money)}</div>
      <p class="note">${workshop ? `Precios de taller, con el ${WORKSHOP_DISCOUNT * 100} % ya descontado.` : `En las mecánicas (T en el mapa) todo sale un ${WORKSHOP_DISCOUNT * 100} % más barato.`}</p>
      <h3>Mecánica</h3>${UPGRADES.map((u) => { const l = s[u.key], max = l >= MAX_LEVEL, c = max ? 0 : price(COSTS[l]);
        return `<div class="up"><b>${u.name}</b><small>${u.desc}. Nivel ${l} de ${MAX_LEVEL}</small><span class="val">${u.stat(l)}${max ? '' : ` <i>pasaría a ${u.stat(l + 1)}</i>`}</span><button class="btn" data-u="${u.key}" data-c="${c}" ${max || s.money < c ? 'disabled' : ''}>${max ? 'Al máximo' : formatMoney(c)}</button></div>`; }).join('')}
      <h3>Pintura <span>${formatMoney(cc)}</span></h3><div class="sw">${COLORS.map((c, i) => `<button data-col="${i}" class="${i === s.color ? 'sel' : ''}" title="${c.name}" aria-label="${c.name}" style="background:#${c.hex.toString(16).padStart(6, '0')}"></button>`).join('')}</div>
      <h3>Luz de bajos <span>${formatMoney(nc)}</span></h3><div class="sw">${NEONS.map((c, i) => `<button data-neo="${i}" class="${i === s.neon ? 'sel' : ''}" title="${c.name}" aria-label="${c.name}" style="background:${i ? '#' + c.hex.toString(16).padStart(6, '0') : 'transparent'}" ${i ? '' : 'data-none'}></button>`).join('')}</div>
      <p style="margin:26px 0 0"><button class="btn alt go">Volver a la calle</button></p></div>`));
    e.onclick = (ev) => {
      const b = (ev.target as HTMLElement).closest('button'); if (!b) return;
      if (b.dataset.u) cb.buy(b.dataset.u as UpgradeKey, +b.dataset.c!);
      else if (b.dataset.col) cb.color(+b.dataset.col, cc);
      else if (b.dataset.neo) cb.neon(+b.dataset.neo, +b.dataset.neo ? nc : 0);
      else cb.close();
    };
  }
}

/** Cuentavueltas: ángulo del cero y recorrido de la aguja, en grados desde las doce. */
const A0 = -130, SWEEP = 230;
function dial() {
  const P = (k: number, q: number) => { const a = ((A0 + (k / 9) * SWEEP) * Math.PI) / 180; return `${(110 + Math.sin(a) * q).toFixed(1)} ${(110 - Math.cos(a) * q).toFixed(1)}`; };
  let t = '';
  for (let k = 0; k <= 18; k++) t += `<path d="M${P(k / 2, k % 2 ? 93 : 88)}L${P(k / 2, 100)}" stroke="${k >= 15 ? '#e2452f' : '#efece4'}" stroke-width="${k % 2 ? 1.4 : 2.6}"/>`;
  for (let k = 0; k <= 9; k++) { const [x, y] = P(k, 76).split(' '); t += `<text x="${x}" y="${+y + 5}" ${k >= 8 ? 'fill="#e2452f"' : ''}>${k}</text>`; }
  return `<svg viewBox="0 0 220 220"><circle cx="110" cy="110" r="108" fill="rgba(13,14,15,.78)"/><circle cx="110" cy="110" r="106.5" fill="none" stroke="#8d8f90" stroke-width="1.5"/>
    <path d="M${P(7.5, 97)}A97 97 0 0 1 ${P(9, 97)}" fill="none" stroke="#e2452f" stroke-width="6"/>${t}<text class="x" x="110" y="66">×1000 r/min</text>
    <g class="needle" transform="rotate(${A0} 110 110)"><path d="M108.4 122L109.2 20L110.8 20L111.6 122Z" fill="#e2452f"/></g><circle cx="110" cy="110" r="37" fill="#0d0e0f"/></svg>
    <div class="n">0</div><div class="u">km/h</div><div class="g">1</div><div class="nitro"><i></i></div>`;
}
