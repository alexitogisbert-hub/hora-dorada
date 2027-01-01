/**
 * Subdivide una malla con esqueleto siguiendo la curvatura que marcan sus normales: cada triángulo pasa a cuatro y la
 * silueta (cráneo, hombros, mangas, dedos) deja de verse facetada. Conserva pesos, coordenadas y gestos de la cara.
 */
import * as THREE from 'three';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const read = (a: Attr, size = a.itemSize) => { const o = new Float32Array(a.count * size); for (let i = 0; i < a.count; i++) for (let c = 0; c < size; c++) o[i * size + c] = a.getComponent(i, c); return o; };

export function refine(m: THREE.SkinnedMesh, bulge = 0.75) {
  const g = m.geometry, index = g.index; if (!index) return;
  const P = read(g.attributes.position as Attr, 3), N = read(g.attributes.normal as Attr, 3), n0 = P.length / 3, T = index.count;
  // normal común de los vértices que comparten sitio (costuras) y si ahí hay una arista viva: esas no se redondean
  const spot = new Int32Array(n0), at = new Map<string, number>(), sum: number[] = [];
  for (let i = 0; i < n0; i++) { const k = `${P[i * 3].toFixed(4)},${P[i * 3 + 1].toFixed(4)},${P[i * 3 + 2].toFixed(4)}`; let s = at.get(k); if (s === undefined) { s = at.size; at.set(k, s); sum.push(0, 0, 0); } spot[i] = s; for (let c = 0; c < 3; c++) sum[s * 3 + c] += N[i * 3 + c]; }
  for (let s = 0; s < at.size; s++) { const l = Math.hypot(sum[s * 3], sum[s * 3 + 1], sum[s * 3 + 2]) || 1; for (let c = 0; c < 3; c++) sum[s * 3 + c] /= l; }
  const sharp = new Uint8Array(at.size);
  for (let i = 0; i < n0; i++) { const s = spot[i] * 3; if (N[i * 3] * sum[s] + N[i * 3 + 1] * sum[s + 1] + N[i * 3 + 2] * sum[s + 2] < 0.8) sharp[spot[i]] = 1; }

  const pairs: number[] = [], mid = new Map<number, number>(), out: number[] = [];
  const half = (a: number, b: number) => { const k = a < b ? a * n0 + b : b * n0 + a; let v = mid.get(k); if (v === undefined) { v = n0 + pairs.length / 2; mid.set(k, v); pairs.push(a, b); } return v; };
  for (let t = 0; t < T; t += 3) { const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2), ab = half(a, b), bc = half(b, c), ca = half(c, a); out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
  const n = n0 + pairs.length / 2, blend = (src: Float32Array, size: number) => { const o = new Float32Array(n * size); o.set(src); for (let i = n0; i < n; i++) { const a = pairs[(i - n0) * 2] * size, b = pairs[(i - n0) * 2 + 1] * size; for (let c = 0; c < size; c++) o[i * size + c] = (src[a + c] + src[b + c]) / 2; } return o; };

  const pos = blend(P, 3), nor = blend(N, 3);
  for (let i = n0; i < n; i++) {
    const a = pairs[(i - n0) * 2], b = pairs[(i - n0) * 2 + 1], l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1; for (let c = 0; c < 3; c++) nor[i * 3 + c] /= l;
    if (sharp[spot[a]] || sharp[spot[b]]) continue;
    const ex = P[b * 3] - P[a * 3], ey = P[b * 3 + 1] - P[a * 3 + 1], ez = P[b * 3 + 2] - P[a * 3 + 2], most = Math.hypot(ex, ey, ez) * 0.14, A = spot[a] * 3, B = spot[b] * 3;
    // distancia del punto medio a los planos tangentes de los dos extremos
    const da = (ex * sum[A] + ey * sum[A + 1] + ez * sum[A + 2]) / 2, db = -(ex * sum[B] + ey * sum[B + 1] + ez * sum[B + 2]) / 2;
    let x = -(da * sum[A] + db * sum[B]) * 0.5 * bulge, y = -(da * sum[A + 1] + db * sum[B + 1]) * 0.5 * bulge, z = -(da * sum[A + 2] + db * sum[B + 2]) * 0.5 * bulge; const d = Math.hypot(x, y, z); if (d > most) { x *= most / d; y *= most / d; z *= most / d; }
    pos[i * 3] += x; pos[i * 3 + 1] += y; pos[i * 3 + 2] += z;
  }

  const r = new THREE.BufferGeometry(); r.setIndex(out); r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  for (const k of ['uv', 'uv1', 'color']) if (g.attributes[k]) { const a = g.attributes[k] as Attr; r.setAttribute(k, new THREE.BufferAttribute(blend(read(a), a.itemSize), a.itemSize)); }
  // pesos: se juntan los huesos de los dos extremos y se quedan los cuatro que más pesan
  const J = g.attributes.skinIndex as Attr, W = read(g.attributes.skinWeight as Attr, 4), j = new Uint16Array(n * 4), w = new Float32Array(n * 4); w.set(W); for (let i = 0; i < n0; i++) for (let c = 0; c < 4; c++) j[i * 4 + c] = J.getComponent(i, c);
  for (let i = n0; i < n; i++) { const by = new Map<number, number>(); for (const e of [pairs[(i - n0) * 2], pairs[(i - n0) * 2 + 1]]) for (let c = 0; c < 4; c++) if (W[e * 4 + c] > 0) by.set(j[e * 4 + c], (by.get(j[e * 4 + c]) ?? 0) + W[e * 4 + c]); const top = [...by].sort((p, q) => q[1] - p[1]).slice(0, 4), s = top.reduce((t, p) => t + p[1], 0) || 1; top.forEach((p, c) => { j[i * 4 + c] = p[0]; w[i * 4 + c] = p[1] / s; }); }
  r.setAttribute('skinIndex', new THREE.BufferAttribute(j, 4)); r.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
  for (const k of Object.keys(g.morphAttributes) as ('position' | 'normal')[]) r.morphAttributes[k] = g.morphAttributes[k]!.map((a) => { const b = new THREE.BufferAttribute(blend(read(a as Attr, 3), 3), 3); b.name = a.name; return b; });
  r.morphTargetsRelative = g.morphTargetsRelative; m.geometry = r; g.dispose();
}
