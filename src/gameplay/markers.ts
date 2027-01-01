/** Representación en el mundo de los objetivos: columnas de luz, maletines y pórticos de radar. */
import * as THREE from 'three';
import { U, patch } from '../render/materials';
import { merged, boxAt } from '../world/props';
import type { Missions, Point, PointKind } from './missions';

export const KIND_COLOR: Record<PointKind, number> = { delivery: 0xffb021, package: 0x35e0c0, drop: 0xffe14a, radar: 0xff3b6b, drift: 0xa56bff, case: 0x4fd1ff, garage: 0x38a8ff };

export class Markers {
  private items: { p: Point; g: THREE.Group; beam: THREE.Mesh; mat: THREE.ShaderMaterial; prop: THREE.Object3D | null }[] = [];
  private flash = new THREE.PointLight(0xffffff, 0, 40, 1.6);
  private t = 0;

  constructor(scene: THREE.Object3D, m: Missions) {
    const caseGeo = merged([boxAt(0.56, 0.4, 0.16), boxAt(0.2, 0.03, 0.04, 0, 0.26, 0), boxAt(0.03, 0.08, 0.04, -0.09, 0.23, 0), boxAt(0.03, 0.08, 0.04, 0.09, 0.23, 0)]);
    const caseMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 0.9, roughness: 0.28, emissive: 0x2a7ea8, emissiveIntensity: 0.35 });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x9a6f42, roughness: 0.85 }), tape = new THREE.MeshStandardMaterial({ color: 0xd8c08a, roughness: 0.4 });
    for (const p of m.points) {
      const h = p.kind === 'drop' ? 60 : p.kind === 'case' ? 2.2 : p.kind === 'package' ? 16 : 9;
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { c: { value: new THREE.Color(KIND_COLOR[p.kind]) }, uTime: U.uTime, k: { value: 1 }, night: U.uNight },
        vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 c; uniform float uTime, k, night; varying vec2 v; void main(){ float a = pow(1.-v.y, 2.2); a *= .62 + .38*sin(v.y*26. - uTime*3.2); float base = (1.0 - smoothstep(.0, .06,v.y))*1.4; gl_FragColor = vec4(c*(a*.75+base)*k*(1.5-.6*night), 1.); }',
      });
      const g = new THREE.Group(), rad = p.kind === 'case' ? 0.6 : p.r * 0.72;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, h, 36, 1, true).translate(0, h / 2, 0), mat);
      const ring = new THREE.Mesh(new THREE.RingGeometry(rad * 0.86, rad * 1.04, 40).rotateX(-Math.PI / 2).translate(0, 0.05, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(KIND_COLOR[p.kind]).multiplyScalar(1.6), transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
      beam.renderOrder = 4; ring.renderOrder = 4;
      g.add(beam, ring);
      let prop: THREE.Object3D | null = null;
      if (p.kind === 'case') prop = new THREE.Mesh(caseGeo, caseMat);
      if (p.kind === 'package') { prop = new THREE.Group(); prop.add(new THREE.Mesh(boxAt(0.5, 0.36, 0.36), boxMat), new THREE.Mesh(boxAt(0.09, 0.365, 0.365), tape)); }
      if (prop) { prop.traverse((o) => (o.castShadow = true)); g.add(prop); }
      scene.add(g);
      this.items.push({ p, g, beam, mat, prop });
    }
    // pórticos de radar
    const metal = patch(new THREE.MeshStandardMaterial({ color: 0x3a3f45, metalness: 0.7, roughness: 0.45 })), red = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.5, 1) });
    for (const r of m.radars) {
      const g = new THREE.Group(), w = r.half + 0.8;
      g.add(new THREE.Mesh(merged([boxAt(0.22, 6.6, 0.22, -w, 3.3, 0), boxAt(0.22, 6.6, 0.22, w, 3.3, 0), boxAt(w * 2, 0.3, 0.3, 0, 6.5, 0), boxAt(0.5, 0.42, 0.6, -2.6, 6.1, 0), boxAt(0.5, 0.42, 0.6, 2.6, 6.1, 0)]), metal));
      g.add(new THREE.Mesh(merged([boxAt(w * 1.96, 0.05, 0.34, 0, 6.31, 0), boxAt(0.26, 0.26, 0.64, -2.6, 6.1, 0), boxAt(0.26, 0.26, 0.64, 2.6, 6.1, 0)]), red));
      g.position.set(r.x, 0, r.z); g.rotation.y = r.heading; g.traverse((o) => (o.castShadow = true)); scene.add(g);
    }
    scene.add(this.flash);
  }

  radarFlash(x: number, z: number) { this.flash.position.set(x, 5.5, z); this.flash.intensity = 900; }

  update(dt: number, cx: number, cz: number, inCar: boolean, inGarage: boolean) {
    this.t += dt;
    this.flash.intensity *= Math.exp(-dt * 9);
    if (this.flash.intensity < 0.5) this.flash.intensity = 0;
    for (const { p, g, mat, prop } of this.items) {
      const d = Math.hypot(p.x - cx, p.z - cz);
      g.visible = p.active && !(inGarage && d < 30) && (p.kind === 'drop' || d < (p.kind === 'case' ? 70 : 260));
      if (!g.visible) continue;
      g.position.set(p.x, p.y, p.z);
      // se atenúan los objetivos que no corresponden al modo actual
      const mine = p.kind === 'garage' || p.kind === 'drop' || (p.kind === 'delivery') === inCar;
      // y todos al acercarse, para que la columna no tape el coche
      mat.uniforms.k.value = (mine ? 1 : 0.35) * (0.3 + 0.7 * Math.min(1, d / 30));
      if (prop) { prop.position.y = 0.75 + Math.sin(this.t * 2.2 + p.id) * 0.1; prop.rotation.y = this.t * 1.4 + p.id; }
    }
  }
}
