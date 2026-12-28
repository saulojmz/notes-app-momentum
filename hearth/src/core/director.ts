import * as THREE from 'three';
import type { ViewName } from './contracts';

interface Shot { pos: THREE.Vector3; target: THREE.Vector3; /** Horizontal half-width in metres that must stay visible at the target. */ halfWidth: number; }

const SHOTS: Record<ViewName, Shot> = {
  home: { pos: new THREE.Vector3(0.35, 1.38, 4.35), target: new THREE.Vector3(0.05, 1.12, 0), halfWidth: 1.75 },
  shelf: { pos: new THREE.Vector3(1.35, 1.55, 1.95), target: new THREE.Vector3(1.35, 1.5, 0.2), halfWidth: 0.9 },
  // Looks between hearth and bookcase so the fire burns in the margin beside the open book.
  reading: { pos: new THREE.Vector3(0.6, 1.16, 2.95), target: new THREE.Vector3(0.6, 1.02, 0), halfWidth: 0 },
};

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Moves the camera between shots and adds a barely perceptible, breathing sway. */
export class Director {
  view: ViewName = 'home';
  private fromPos = new THREE.Vector3(); private fromTarget = new THREE.Vector3();
  private toPos = new THREE.Vector3(); private toTarget = new THREE.Vector3();
  private pos = new THREE.Vector3(); private target = new THREE.Vector3();
  private t = 1; private duration = 1;
  private pointer = new THREE.Vector2(); private look = new THREE.Vector2();
  private swayScale = 1;
  private tmpP = new THREE.Vector3(); private tmpT = new THREE.Vector3(); private right = new THREE.Vector3();

  constructor(private camera: THREE.PerspectiveCamera) { this.cut('home'); }

  private resolve(view: ViewName, pos: THREE.Vector3, target: THREE.Vector3): void {
    const s = SHOTS[view];
    pos.copy(s.pos); target.copy(s.target);
    if (!s.halfWidth) return;
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const need = s.halfWidth / (tanV * this.camera.aspect);
    const have = pos.distanceTo(target);
    if (need > have) {
      const dir = this.tmpP.copy(pos).sub(target).normalize();
      // The room is 5.2 m deep, so very narrow windows pan to the subject instead of leaving it.
      const maxZ = 4.95;
      const dist = Math.min(need, (maxZ - target.z) / Math.max(dir.z, 0.01));
      if (view === 'home' && dist < need) { target.x = THREE.MathUtils.lerp(target.x, -0.7, Math.min(1, (need - dist) / 3)); }
      pos.copy(target).addScaledVector(dir, dist);
    }
  }

  cut(view: ViewName): void {
    this.view = view;
    this.resolve(view, this.pos, this.target);
    this.toPos.copy(this.pos); this.toTarget.copy(this.target);
    this.t = 1;
  }

  /** Starts the opening dolly: a slow push from the back of the room. */
  arrive(seconds: number): void {
    this.cut('home');
    this.fromPos.copy(this.toPos).add(this.tmpP.set(0.12, 0.05, 0.5));
    this.fromPos.z = Math.min(this.fromPos.z, 5.0);
    this.fromTarget.copy(this.toTarget);
    this.t = 0; this.duration = seconds;
  }

  go(view: ViewName, seconds = 1.7): void {
    if (view === this.view && this.t >= 1) return;
    this.view = view;
    this.fromPos.copy(this.pos); this.fromTarget.copy(this.target);
    this.resolve(view, this.toPos, this.toTarget);
    this.t = 0; this.duration = Math.max(seconds, 0.001);
  }

  refit(): void {
    this.resolve(this.view, this.toPos, this.toTarget);
    if (this.t >= 1) { this.pos.copy(this.toPos); this.target.copy(this.toTarget); }
  }

  setPointer(x: number, y: number): void { this.pointer.set(x, y); }

  update(dt: number, time: number, reducedMotion: boolean): void {
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.duration);
      const k = ease(this.t);
      this.pos.lerpVectors(this.fromPos, this.toPos, k);
      this.target.lerpVectors(this.fromTarget, this.toTarget, k);
    }
    const want = reducedMotion || this.view === 'reading' ? 0 : 1;
    this.swayScale += (want - this.swayScale) * Math.min(1, dt * 2.5);
    this.look.lerp(this.pointer, Math.min(1, dt * 2));
    const amp = this.view === 'shelf' ? 0.35 : 1;
    const s = this.swayScale * amp;
    const p = this.tmpP.copy(this.pos), g = this.tmpT.copy(this.target);
    this.right.set(1, 0, 0);
    p.x += s * (this.look.x * 0.09 + Math.sin(time * 0.31) * 0.012);
    p.y += s * (this.look.y * 0.04 + Math.sin(time * 0.43 + 1.3) * 0.008);
    g.x += s * this.look.x * 0.03;
    this.camera.position.copy(p);
    this.camera.lookAt(g);
    this.camera.updateMatrixWorld();
  }
}
