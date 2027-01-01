/**
 * Depuración del movimiento (se activa con `?movimiento` en la dirección): qué captura suena, dónde apoya cada pie,
 * la trayectoria prevista y cuánto se separa el personaje dibujado del cuerpo de la física. No se carga si no se pide.
 */
import * as THREE from 'three';
import type { PlayerModel, WalkBody } from './player';

export class MotionDebug {
  private group = new THREE.Group();
  private feet: THREE.Mesh[]; private body: THREE.Mesh; private shown: THREE.Mesh; private path: THREE.Line; private trail: THREE.Line;
  private past: number[] = []; private text = document.createElement('pre'); private lastFeet = [0, 0, 0, 0];

  constructor(scene: THREE.Scene) {
    const ring = (r: number, color: number) => { const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.78, r, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false })); m.renderOrder = 99; this.group.add(m); return m; };
    const line = (n: number, color: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, toneMapped: false })); l.frustumCulled = false; l.renderOrder = 99; this.group.add(l); return l; };
    this.feet = [ring(0.13, 0x35ff7a), ring(0.13, 0x35ff7a)]; this.body = ring(0.33, 0x4aa8ff); this.shown = ring(0.22, 0xffb13d); this.path = line(4, 0xff4fd8); this.trail = line(90, 0x4aa8ff); scene.add(this.group);
    Object.assign(this.text.style, { position: 'fixed', left: '12px', top: '90px', zIndex: '50', margin: '0', padding: '8px 10px', font: '12px/1.45 monospace', color: '#fff', background: 'rgba(0,0,0,.62)', pointerEvents: 'none', whiteSpace: 'pre' }); document.body.append(this.text);
  }

  update(dt: number, m: PlayerModel, b: WalkBody, on: boolean) {
    this.group.visible = on; this.text.style.display = on ? '' : 'none'; if (!on || dt <= 0) return;
    const M = m.motion, y = b.y + 0.03, slide: string[] = [];
    this.body.position.set(b.x, y, b.z); this.shown.position.set(M.x, y, M.z);
    ['L', 'R'].forEach((s, i) => {
      m.bones.get(`Bip01_${s}_Toe0`)!.getWorldPosition(V); const down = b.grounded && V.y - b.support(V.x, V.z, V.y + 0.3) < 0.05, v = Math.hypot(V.x - this.lastFeet[i * 2], V.z - this.lastFeet[i * 2 + 1]) / dt; this.lastFeet[i * 2] = V.x; this.lastFeet[i * 2 + 1] = V.z;
      // verde: apoya y no se mueve; rojo: apoya y resbala; gris: en el aire
      (this.feet[i].material as THREE.MeshBasicMaterial).color.set(!down ? 0x8a8f96 : v < 0.35 ? 0x35ff7a : 0xff3b30); this.feet[i].position.set(V.x, V.y + 0.01, V.z); slide.push(down ? `${v.toFixed(2)} m/s` : 'aire');
    });
    const P = this.path.geometry.attributes.position as THREE.BufferAttribute; P.setXYZ(0, b.x, y, b.z); for (let i = 0; i < 3; i++) P.setXYZ(i + 1, M.path[i * 2], y, M.path[i * 2 + 1]); P.needsUpdate = true;
    this.past.push(b.x, y, b.z); if (this.past.length > 270) this.past.splice(0, 3); const Q = this.trail.geometry.attributes.position as THREE.BufferAttribute; (Q.array as Float32Array).set(this.past); this.trail.geometry.setDrawRange(0, this.past.length / 3); Q.needsUpdate = true;
    const s = m.shot;
    this.text.textContent = [`captura   ${M.clip}  #${M.frame}${M.jumped ? '  <- cambio' : ''}`, `acción    ${s ? `${s.name}  ${s.t.toFixed(2)} s` : '-'}`, `velocidad ${b.speed.toFixed(2)} m/s   vertical ${b.vy.toFixed(2)}`, `zancada   x${M.stride.toFixed(2)}`, `desfase   ${(Math.hypot(M.x - b.x, M.z - b.z) * 100).toFixed(1)} cm (azul: física, naranja: dibujo)`, `pie izq.  ${slide[0]}`, `pie der.  ${slide[1]}`].join('\n');
  }
}
const V = new THREE.Vector3();
