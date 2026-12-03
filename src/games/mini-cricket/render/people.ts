import * as THREE from 'three';

export interface Kit { shirt: number; pants: number; skin: number; cap: number }
export const KIT_A: Kit = { shirt: 0x7c6cf0, pants: 0xf2f2f5, skin: 0xc58c64, cap: 0x4a3fb8 };
export const KIT_B: Kit = { shirt: 0xf0a020, pants: 0xf2f2f5, skin: 0xe0ac84, cap: 0xb86c00 };
export const KIT_UMP: Kit = { shirt: 0xf4f4f4, pants: 0x2a2a30, skin: 0xd8a47c, cap: 0xf4f4f4 };

const mat = (c: number, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });

/** Stylised low-poly cricketer with a joint hierarchy that procedural animations drive. No real person or brand. */
export class Human {
  root = new THREE.Group();
  hips = new THREE.Group();
  torso = new THREE.Group();
  head: THREE.Mesh;
  armL = new THREE.Group(); armR = new THREE.Group();
  legL = new THREE.Group(); legR = new THREE.Group();
  bat: THREE.Group | null = null;
  pads: THREE.Mesh[] = [];
  private shirtMat: THREE.MeshStandardMaterial;
  private capMat: THREE.MeshStandardMaterial | null = null;
  private phase = Math.random() * 6;

  constructor(kit: Kit, opts: { batter?: boolean; scale?: number } = {}) {
    const s = opts.scale ?? 1;
    this.root.scale.setScalar(s);
    this.shirtMat = mat(kit.shirt, 0.7);
    const pants = mat(kit.pants, 0.85), skin = mat(kit.skin, 0.6), cap = mat(kit.cap, 0.7);
    this.capMat = cap;
    this.hips.position.y = 0.95;
    this.root.add(this.hips);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], parent: THREE.Object3D) => { const o = new THREE.Mesh(g, m); o.position.set(...p); o.castShadow = true; parent.add(o); return o; };
    // legs: pivot at hip
    for (const [leg, x] of [[this.legL, -0.1], [this.legR, 0.1]] as const) {
      leg.position.set(x, 0, 0); this.hips.add(leg);
      mk(new THREE.CylinderGeometry(0.075, 0.06, 0.92, 8), pants, [0, -0.46, 0], leg);
      mk(new THREE.BoxGeometry(0.115, 0.08, 0.26), mat(0xf4f4f4, 0.55), [0, -0.93, 0.05], leg);
      mk(new THREE.BoxGeometry(0.12, 0.025, 0.27), mat(0x2a2a30, 0.9), [0, -0.975, 0.05], leg);
    }
    this.hips.add(this.torso);
    this.torso.position.y = 0.05;
    mk(new THREE.CylinderGeometry(0.17, 0.2, 0.6, 10), this.shirtMat, [0, 0.3, 0], this.torso);
    mk(new THREE.BoxGeometry(0.5, 0.13, 0.22), this.shirtMat, [0, 0.55, 0], this.torso); // shoulders
    mk(new THREE.CylinderGeometry(0.205, 0.205, 0.05, 10), mat(0x24262e, 0.8), [0, 0.04, 0], this.torso); // belt
    mk(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 10), mat(kit.cap, 0.6), [0, 0.26, 0], this.torso); // chest band in team accent
    mk(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), skin, [0, 0.64, 0], this.torso); // neck
    this.head = mk(new THREE.SphereGeometry(0.11, 14, 12), skin, [0, 0.74, 0], this.torso);
    mk(new THREE.SphereGeometry(0.02, 6, 5), mat(0x222222, 0.5), [-0.04, 0.755, 0.1], this.torso); // eyes
    mk(new THREE.SphereGeometry(0.02, 6, 5), mat(0x222222, 0.5), [0.04, 0.755, 0.1], this.torso);
    if (opts.batter) {
      const h = mk(new THREE.SphereGeometry(0.135, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), mat(0x1c2a5a, 0.4), [0, 0.74, 0], this.torso);
      h.rotation.x = -0.05;
      mk(new THREE.BoxGeometry(0.2, 0.012, 0.04), mat(0x9a9aae, 0.3), [0, 0.7, 0.125], this.torso); // grille bars
      mk(new THREE.BoxGeometry(0.2, 0.012, 0.04), mat(0x9a9aae, 0.3), [0, 0.67, 0.125], this.torso);
      mk(new THREE.BoxGeometry(0.2, 0.012, 0.04), mat(0x9a9aae, 0.3), [0, 0.64, 0.12], this.torso);
      mk(new THREE.BoxGeometry(0.17, 0.02, 0.08), mat(0x1c2a5a, 0.4), [0, 0.8, 0.12], this.torso); // peak
    } else {
      mk(new THREE.SphereGeometry(0.114, 12, 8, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.6), mat(0x1a1410, 0.9), [0, 0.74, -0.015], this.torso); // hair
      mk(new THREE.SphereGeometry(0.118, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), cap, [0, 0.76, 0], this.torso);
      mk(new THREE.BoxGeometry(0.14, 0.015, 0.1), cap, [0, 0.74, 0.12], this.torso);
    }
    for (const [arm, x] of [[this.armL, -0.23], [this.armR, 0.23]] as const) {
      arm.position.set(x, 0.55, 0); this.torso.add(arm);
      mk(new THREE.CylinderGeometry(0.05, 0.04, 0.55, 8), this.shirtMat, [0, -0.27, 0], arm);
      mk(new THREE.SphereGeometry(0.052, 8, 6), opts.batter ? mat(0xf2f2f2, 0.6) : skin, [0, -0.57, 0], arm);
      mk(new THREE.CylinderGeometry(0.048, 0.048, 0.07, 8), mat(0xf4f4f4, 0.7), [0, -0.5, 0], arm); // wrist band
      mk(new THREE.SphereGeometry(0.055, 8, 6), this.shirtMat, [0, 0, 0], arm); // shoulder joint
    }
    if (opts.batter) {
      for (const leg of [this.legL, this.legR]) {
        const p = mk(new THREE.BoxGeometry(0.17, 0.5, 0.14), mat(0xf6f6f6, 0.5), [0, -0.55, 0.02], leg);
        this.pads.push(p);
      }
      this.bat = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.55, 0.045), mat(0xe2c288, 0.55));
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.03), mat(0xd1a96a, 0.55)); spine.position.set(0, -0.52, -0.03); this.bat.add(spine);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 6), mat(0x2a8a5a, 0.8)); grip.position.y = -0.06; this.bat.add(grip);
      blade.position.y = -0.52; blade.castShadow = true;
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6), mat(0x222222, 0.7));
      handle.position.y = -0.12;
      this.bat.add(blade, handle);
      this.bat.position.set(0.08, 1.0, 0.38);
      this.bat.scale.setScalar(1.25);
      this.root.add(this.bat);
    }
  }

  /** Pose snapshot for instant replays (position + all animated joints). */
  snap(): number[] {
    return [this.root.position.x, this.root.position.z, this.root.rotation.y, this.hips.position.y, this.torso.rotation.x, this.torso.rotation.y,
      this.armL.rotation.x, this.armL.rotation.z, this.armR.rotation.x, this.armR.rotation.z, this.legL.rotation.x, this.legR.rotation.x,
      this.bat ? this.bat.rotation.x : 0, this.bat ? this.bat.rotation.y : 0];
  }
  restore(a: number[]) {
    this.root.position.set(a[0], 0, a[1]); this.root.rotation.y = a[2]; this.hips.position.y = a[3];
    this.torso.rotation.x = a[4]; this.torso.rotation.y = a[5];
    this.armL.rotation.x = a[6]; this.armL.rotation.z = a[7]; this.armR.rotation.x = a[8]; this.armR.rotation.z = a[9];
    this.legL.rotation.x = a[10]; this.legR.rotation.x = a[11];
    if (this.bat) { this.bat.rotation.order = 'YXZ'; this.bat.rotation.x = a[12]; this.bat.rotation.y = a[13]; }
  }

  setKit(kit: Kit) { this.shirtMat.color.setHex(kit.shirt); this.capMat?.color.setHex(kit.cap); }

  setPos(x: number, z: number, yaw: number) { this.root.position.set(x, 0, z); this.root.rotation.y = yaw; }

  /** Idle stance with a tiny breathing sway. */
  idle(t: number, crouch = 0) {
    this.hips.position.y = 0.95 - crouch * 0.28;
    this.torso.rotation.x = crouch * 0.5;
    this.legL.rotation.x = crouch * -0.5; this.legR.rotation.x = crouch * -0.5;
    this.armL.rotation.set(crouch * -0.4, 0, 0.08); this.armR.rotation.set(crouch * -0.4, 0, -0.08);
    this.torso.rotation.z = Math.sin(t * 1.3 + this.phase) * 0.01;
  }

  /** Run cycle: `speed` in m/s drives the stride; `ph` accumulates. */
  run(ph: number, speed: number) {
    const a = Math.min(1, speed / 7) * 0.9, s = Math.sin(ph);
    this.legL.rotation.x = s * a; this.legR.rotation.x = -s * a;
    this.armL.rotation.x = -s * a * 0.9; this.armR.rotation.x = s * a * 0.9;
    this.torso.rotation.x = 0.18 * Math.min(1, speed / 6);
    this.hips.position.y = 0.95 - 0.03 + Math.abs(Math.cos(ph)) * 0.05;
  }

  /** Over-arm throw: p 0..1 (wind-up → release → follow-through). */
  throwArm(p: number) {
    const a = p < 0.5 ? -2.6 * (p / 0.5) + 0.3 : -2.3 + 4.6 * ((p - 0.5) / 0.5);
    this.armR.rotation.x = a; this.armL.rotation.x = -0.6;
    this.torso.rotation.y = (p < 0.5 ? 0.5 : 0.5 - 1.1 * ((p - 0.5) / 0.5)) * 0.8;
  }

  /** Bowling action: arm windmill p 0..1, release near 0.55. */
  bowlArm(p: number) {
    this.armR.rotation.x = -Math.PI * 2 * Math.min(1, p) + 0.15;
    this.armL.rotation.x = -1.6 + Math.sin(p * 3) * 0.4;
    this.torso.rotation.x = 0.25 * Math.sin(Math.min(1, p) * Math.PI);
  }

  celebrate(t: number) {
    this.armL.rotation.set(-2.9, 0, 0.3); this.armR.rotation.set(-2.9, 0, -0.3);
    this.hips.position.y = 0.95 + Math.abs(Math.sin(t * 8)) * 0.07;
  }

  catchPose(h: number) { this.armL.rotation.x = -1.4 - h * 0.9; this.armR.rotation.x = -1.4 - h * 0.9; this.torso.rotation.x = 0.1; }

  /** Bat: φ = pitch angle of the blade (−100° back-lift … +20° impact … +150° follow-through), yaw = −ψ of the shot. */
  batPose(phi: number, yaw: number) {
    if (!this.bat) return;
    this.bat.rotation.set(0, 0, 0);
    this.bat.rotation.order = 'YXZ';
    this.bat.rotation.y = yaw;
    this.bat.rotation.x = phi;
    const ang = -1.1 + Math.max(-1.4, Math.min(2.6, phi)) * 0.3;
    this.armL.rotation.set(ang, 0, 0.05); this.armR.rotation.set(ang, 0, -0.05);
  }
}
