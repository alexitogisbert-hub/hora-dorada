/**
 * Recorte exacto de la pasada de sombras. Three descarta lo que cae fuera del mapa de sombras, pero dibuja también lo que hay detrás
 * o al lado de la cámara y proyecta su sombra donde no se ve. Aquí se barre la esfera de cada pieza en la dirección de la luz hasta
 * por debajo del suelo: si ese barrido no toca el encuadre, su sombra no puede salir en la imagen.
 */
import * as THREE from 'three';
import { U } from './materials';

/** Cota por debajo de todo lo que se ve, lecho de la orilla incluido. */
const FONDO = -10;
/** Metros de más: difuminado de la sombra y un fotograma de retraso de la cámara. */
const MARGEN = 1.5;
const vp = new THREE.Matrix4(), inv = new THREE.Matrix4();

/** Lo que ve una cámara, sombras incluidas. */
export class Encuadre {
  private f = new THREE.Frustum(); private sol = new THREE.Vector3(0, 1, 0); ativo = false;
  /** Con la cámara que va a dibujar y la dirección hacia la luz. */
  mira(cam: THREE.Camera, sol: THREE.Vector3) {
    // con el suelo mojado la ciudad se refleja y hace falta también lo que no sale en el encuadre
    this.ativo = U.uWet.value <= 0.04; if (!this.ativo) return;
    if (!cam.parent && cam.matrixWorldAutoUpdate) cam.updateMatrixWorld();
    this.f.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix, inv.copy(cam.matrixWorld).invert())); this.sol.copy(sol);
  }
  /** ¿Puede salir en la imagen la esfera o la sombra que proyecta? Solo los cuatro lados: el plano cercano cambia en los escaparates. */
  toca(x: number, y: number, z: number, r: number) {
    if (!this.ativo) return true; const s = this.sol; if (s.y < 0.02) return true;
    const t = Math.max(0, y + r - FONDO) / s.y;
    for (let i = 0; i < 4; i++) { const { normal: n, constant: c } = this.f.planes[i], d = n.x * x + n.y * y + n.z * z + c; if (d < -r - MARGEN && d - t * n.dot(s) < -r - MARGEN) return false; }
    return true;
  }
}

/** Sustituye al recorte de three en el mapa de sombras de una luz. */
export class RecorteSombra extends THREE.Frustum {
  constructor(private vista: Encuadre) { super(); }
  override intersectsSphere(s: THREE.Sphere) { const c = s.center; return super.intersectsSphere(s) && this.vista.toca(c.x, c.y, c.z, s.radius); }
}
