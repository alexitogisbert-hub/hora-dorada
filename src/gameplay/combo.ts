/**
 * Racha de conducción arriesgada. Los puntos se acumulan mientras dure la cadena y solo se cobran
 * si termina sin un golpe fuerte: seguir arriesgando o asegurar el dinero.
 */
import { clamp } from '../core/util';

export const MAX_MULT = 10;
const HOLD = 2.8;
export const POINTS_PER_DOLLAR = 18;

export class Combo {
  points = 0;
  heat = 0;
  timer = 0;
  label = '';
  onBank: ((money: number, points: number, mult: number) => void) | null = null;
  onLost: ((points: number) => void) | null = null;

  get mult() { return clamp(1 + Math.floor(this.heat), 1, MAX_MULT); }
  get active() { return this.points > 0; }
  /** Fracción de tiempo restante antes de cobrar. */
  get left() { return clamp(this.timer / HOLD, 0, 1); }
  /** Valor en dinero, con rendimiento decreciente para que dar vueltas sin fin no compense. */
  get worth() { const w = (this.points * this.mult) / POINTS_PER_DOLLAR; return w / (1 + w / 2500); }

  add(points: number, label: string) {
    this.points += points;
    this.heat = Math.min(MAX_MULT - 1, this.heat + points / 420 / (1 + this.heat * 0.35));
    this.timer = HOLD;
    this.label = label;
  }
  update(dt: number) {
    if (!this.active) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      const { points, mult, worth } = this;
      this.reset();
      this.onBank?.(Math.round(worth), Math.round(points), mult);
    }
  }
  crash() {
    if (!this.active) return;
    const p = this.points * this.mult;
    this.reset();
    this.onLost?.(Math.round(p));
  }
  reset() { this.points = 0; this.heat = 0; this.timer = 0; this.label = ''; }
}
