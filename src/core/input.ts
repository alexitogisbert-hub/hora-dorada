/** Teclado y ratón. `hit()` consume pulsaciones; `down()` consulta teclas mantenidas. */
export class Input {
  private held = new Set<string>();
  private pressed = new Set<string>();
  mouseX = 0;
  mouseY = 0;
  /** Segundos desde el último movimiento de ratón útil. */
  idle = 99;
  private dragging = false;
  enabled = false;

  constructor(private el: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (this.enabled && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.held.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.clear());
    el.addEventListener('mousedown', (e) => {
      this.dragging = true;
      if (this.locked && e.button === 0) this.pressed.add('Mouse0'); // con el ratón capturado, golpear
      if (this.enabled) this.lock();
    });
    window.addEventListener('mouseup', () => { this.dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled || !(this.locked || this.dragging)) return;
      if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return; // saltos espurios de algunos navegadores
      this.mouseX += e.movementX;
      this.mouseY += e.movementY;
      if (e.movementX || e.movementY) this.idle = 0;
    });
  }

  get locked() { return document.pointerLockElement === this.el; }
  lock() {
    // puede rechazarse (p. ej. justo tras salir con Esc): se sigue jugando arrastrando el ratón
    try { (this.el.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* sin bloqueo */ }
  }
  unlock() { if (this.locked) document.exitPointerLock(); }
  clear() { this.held.clear(); this.pressed.clear(); this.mouseX = this.mouseY = 0; }

  down(...codes: string[]) { return codes.some((c) => this.held.has(c)); }
  hit(...codes: string[]) {
    let r = false;
    for (const c of codes) if (this.pressed.delete(c)) r = true;
    return r;
  }
  axis(neg: string[], pos: string[]) { return (this.down(...pos) ? 1 : 0) - (this.down(...neg) ? 1 : 0); }
  endFrame(dt: number) { this.pressed.clear(); this.mouseX = this.mouseY = 0; this.idle += dt; }
}
