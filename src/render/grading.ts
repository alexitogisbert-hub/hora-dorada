/** Gradación de color por momento del día y tiempo atmosférico. Se mezcla en CPU y se aplica al final. */
import { clamp01, lerp, smoothstep } from '../core/util';

type V3 = [number, number, number];
export interface Grade { white: V3; lift: V3; gamma: V3; gain: V3; shadow: V3; high: V3; sat: number; con: number }

const DAY: Grade = { white: [1.0, 1.0, 1.0], lift: [0, 0, 0.004], gamma: [1, 1, 1], gain: [1.01, 1.0, 0.99], shadow: [0.99, 1.0, 1.015], high: [1.01, 1.0, 0.985], sat: 1.06, con: 0.2 };
const GOLDEN: Grade = { white: [1.02, 1.0, 0.97], lift: [0.004, 0, 0.012], gamma: [1.02, 1.0, 0.98], gain: [1.03, 1.0, 0.95], shadow: [0.95, 0.995, 1.06], high: [1.03, 1.0, 0.94], sat: 1.08, con: 0.22 };
const NIGHT: Grade = { white: [0.97, 1.0, 1.05], lift: [0.002, 0.007, 0.016], gamma: [1.02, 1.04, 1.06], gain: [1.02, 1.0, 1.0], shadow: [0.82, 1.0, 1.16], high: [1.05, 1.0, 0.94], sat: 1.14, con: 0.3 };
const RAIN: Grade = { white: [0.96, 1.0, 1.04], lift: [0.008, 0.012, 0.018], gamma: [1.0, 1.02, 1.03], gain: [0.97, 1.0, 1.01], shadow: [0.88, 1.0, 1.1], high: [0.99, 1.0, 1.01], sat: 0.9, con: 0.2 };

const v = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mix = (a: Grade, b: Grade, t: number): Grade => ({
  white: v(a.white, b.white, t), lift: v(a.lift, b.lift, t), gamma: v(a.gamma, b.gamma, t), gain: v(a.gain, b.gain, t),
  shadow: v(a.shadow, b.shadow, t), high: v(a.high, b.high, t), sat: lerp(a.sat, b.sat, t), con: lerp(a.con, b.con, t),
});

/** elevation: altura del sol en grados; rain: 0..1. */
export function gradeFor(elevation: number, rain: number): Grade {
  const g = elevation > 3 ? mix(GOLDEN, DAY, smoothstep(10, 28, elevation)) : mix(NIGHT, GOLDEN, smoothstep(-8, 1, elevation));
  return mix(g, RAIN, clamp01(rain) * (elevation < -4 ? 0.5 : 0.85));
}
