import * as THREE from 'three';

export interface Kit { shirt: number; pants: number; skin: number; cap: number }
export const KIT_A: Kit = { shirt: 0x7c6cf0, pants: 0xf2f2f5, skin: 0xc58c64, cap: 0x4a3fb8 };
export const KIT_B: Kit = { shirt: 0xf0a020, pants: 0xf2f2f5, skin: 0xe0ac84, cap: 0xb86c00 };
export const KIT_UMP: Kit = { shirt: 0xf4f4f4, pants: 0x2a2a30, skin: 0xd8a47c, cap: 0xf4f4f4 };

const mat = (c: number, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });

const SKINS = [0xc58c64, 0xe0ac84, 0x8d5a3b, 0xa8714a, 0xd9a37c, 0x6f4426, 0xb98260];
const HAIRS = [0x15110e, 0x241a12, 0x0f0d0c, 0x3a2a1c, 0x1b1511];

/** Shared smooth geometries (all players reuse them: cheap and consistent). */
const G = (() => {
  const cap = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 6, 12);
  const torso = new THREE.LatheGeometry([[0.0, 0], [0.15, 0], [0.165, 0.08], [0.17, 0.22], [0.2, 0.4], [0.215, 0.5], [0.19, 0.58], [0.1, 0.63], [0.0, 0.64]].map(([x, y]) => new THREE.Vector2(x, y)), 20);
  torso.scale(1.12, 1, 0.68);
  const head = new THREE.SphereGeometry(0.105, 20, 16); head.scale(0.88, 1.12, 1.0);
  const dome = new THREE.SphereGeometry(0.118, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55); dome.scale(0.92, 1.05, 1.05);
  const hair = new THREE.SphereGeometry(0.112, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62); hair.scale(0.9, 1.12, 1.02);
  const shoe = new THREE.SphereGeometry(0.06, 12, 10); shoe.scale(0.95, 0.75, 2.1);
  const hand = new THREE.SphereGeometry(0.045, 10, 8); hand.scale(0.85, 1.2, 0.8);
  const pelvis = new THREE.SphereGeometry(0.14, 14, 10); pelvis.scale(1.25, 0.85, 0.85);
  const blade = new THREE.CylinderGeometry(0.058, 0.058, 0.56, 12); blade.scale(1, 1, 0.42);
  const pad = new THREE.CapsuleGeometry(0.07, 0.3, 4, 10); pad.scale(1, 1, 0.55);
  return {
    thigh: cap(0.085, 0.26), shin: cap(0.058, 0.26), upper: cap(0.047, 0.2), fore: cap(0.037, 0.19), sleeve: cap(0.054, 0.1),
    torso, head, dome, hair, shoe, hand, pelvis, blade, pad,
    neck: new THREE.CylinderGeometry(0.045, 0.055, 0.1, 10), nose: new THREE.ConeGeometry(0.018, 0.04, 8), ear: new THREE.SphereGeometry(0.02, 8, 6),
    eye: new THREE.SphereGeometry(0.014, 8, 6), brim: new THREE.CylinderGeometry(0.11, 0.12, 0.012, 14, 1, false, -Math.PI * 0.5, Math.PI), grillBar: new THREE.CylinderGeometry(0.004, 0.004, 0.19, 5),
    handle: new THREE.CylinderGeometry(0.019, 0.019, 0.32, 8), thumb: new THREE.SphereGeometry(0.016, 6, 5),
  };
})();

/** Smooth, organic cricketer (capsule limbs, lathed torso, face with nose/ears/eyes, hair, shoes) with a joint hierarchy that procedural animations drive. No real person or brand. */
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

  constructor(kit: Kit, opts: { batter?: boolean; scale?: number; variant?: number } = {}) {
    const v = opts.variant ?? Math.floor(Math.random() * 100);
    const s = (opts.scale ?? 1) * (0.97 + ((v * 37) % 11) / 11 * 0.08);
    this.root.scale.setScalar(s);
    const skinC = opts.variant === undefined ? kit.skin : SKINS[v % SKINS.length];
    this.shirtMat = mat(kit.shirt, 0.65);
    const pantsC = opts.batter || kit === KIT_UMP ? kit.pants : kit.pants;
    const pants = mat(pantsC, 0.8), skin = mat(skinC, 0.55), cap = mat(kit.cap, 0.7), hairM = mat(HAIRS[v % HAIRS.length], 0.85);
    this.capMat = cap;
    const dark = mat(0x23252c, 0.8), white = mat(0xf6f6f8, 0.5);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], parent: THREE.Object3D, r?: [number, number, number]) => { const o = new THREE.Mesh(g, m); o.position.set(...p); if (r) o.rotation.set(...r); o.castShadow = true; parent.add(o); return o; };
    this.hips.position.y = 0.95;
    this.root.add(this.hips);
    mk(G.pelvis, pants, [0, 0.0, 0], this.hips);
    // legs (pivot at the hip): thigh, knee group with shin, sock, shoe
    for (const [leg, x] of [[this.legL, -0.095], [this.legR, 0.095]] as const) {
      leg.position.set(x, 0, 0); this.hips.add(leg);
      mk(G.thigh, pants, [0, -0.23, 0], leg);
      const knee = new THREE.Group(); knee.position.set(0, -0.46, 0); knee.rotation.x = 0.04; leg.add(knee);
      mk(G.shin, pants, [0, -0.2, 0], knee);
      mk(new THREE.CylinderGeometry(0.047, 0.05, 0.09, 8), opts.batter ? white : mat(0xeeeeee, 0.9), [0, -0.4, 0], knee); // sock / ankle
      mk(G.shoe, opts.batter ? white : mat(0xf2f2f4, 0.5), [0, -0.455, 0.07], knee);
      mk(new THREE.BoxGeometry(0.11, 0.018, 0.27), dark, [0, -0.482, 0.075], knee); // sole
      if (opts.batter) { const pd = mk(G.pad, white, [0, -0.2, 0.05], knee); this.pads.push(pd); mk(new THREE.SphereGeometry(0.06, 8, 6), white, [0, -0.02, 0.06], knee); }
    }
    // torso: lathed chest/waist, shoulders, collar, neck, head
    this.hips.add(this.torso); this.torso.position.y = 0.04;
    mk(G.torso, this.shirtMat, [0, 0, 0], this.torso);
    mk(new THREE.CylinderGeometry(0.19, 0.19, 0.045, 14), dark, [0, 0.02, 0], this.torso).scale.set(1.1, 1, 0.7); // belt
    mk(new THREE.TorusGeometry(0.07, 0.014, 6, 14), cap, [0, 0.61, 0.0], this.torso, [Math.PI / 2, 0, 0]); // collar in team accent
    mk(G.neck, skin, [0, 0.66, 0], this.torso);
    this.head = mk(G.head, skin, [0, 0.77, 0.01], this.torso);
    mk(G.nose, skin, [0, 0.765, 0.105], this.torso, [Math.PI / 2, 0, 0]);
    mk(G.ear, skin, [-0.095, 0.765, 0], this.torso); mk(G.ear, skin, [0.095, 0.765, 0], this.torso);
    mk(G.eye, mat(0x16110d, 0.4), [-0.037, 0.79, 0.093], this.torso); mk(G.eye, mat(0x16110d, 0.4), [0.037, 0.79, 0.093], this.torso);
    mk(new THREE.BoxGeometry(0.03, 0.006, 0.01), hairM, [-0.037, 0.808, 0.095], this.torso); mk(new THREE.BoxGeometry(0.03, 0.006, 0.01), hairM, [0.037, 0.808, 0.095], this.torso); // brows
    if (opts.batter) {
      const helm = mat(0x1c2a5a, 0.35);
      mk(G.dome, helm, [0, 0.775, 0.005], this.torso).rotation.x = -0.1;
      mk(G.brim, helm, [0, 0.83, 0.1], this.torso, [0.18, 0, 0]);
      for (let i = 0; i < 3; i++) mk(G.grillBar, mat(0xa0a0b4, 0.3), [0, 0.7 + i * 0.03, 0.115 - Math.abs(i - 1) * 0.0], this.torso, [0, 0, Math.PI / 2]);
      mk(new THREE.BoxGeometry(0.012, 0.1, 0.012), mat(0xa0a0b4, 0.3), [-0.095, 0.7, 0.1], this.torso); mk(new THREE.BoxGeometry(0.012, 0.1, 0.012), mat(0xa0a0b4, 0.3), [0.095, 0.7, 0.1], this.torso);
    } else if (kit === KIT_UMP) {
      mk(G.hair, hairM, [0, 0.775, -0.012], this.torso);
      const hat = mk(G.dome, cap, [0, 0.8, 0], this.torso); hat.scale.set(1.15, 0.7, 1.15); mk(G.brim, cap, [0, 0.8, 0.07], this.torso, [0.05, 0, 0]).scale.set(1.5, 1, 1.5);
    } else {
      mk(G.hair, hairM, [0, 0.775, -0.012], this.torso);
      mk(G.dome, cap, [0, 0.8, 0.0], this.torso).scale.set(1, 0.72, 1.02);
      mk(G.brim, cap, [0, 0.79, 0.085], this.torso, [0.12, 0, 0]).scale.set(1.05, 1, 1.25);
    }
    // arms (pivot at the shoulder): shoulder ball, short sleeve, upper arm, forearm with slight bend, hand
    for (const [arm, x, sd] of [[this.armL, -0.245, -1], [this.armR, 0.245, 1]] as const) {
      arm.position.set(x, 0.55, 0); this.torso.add(arm);
      mk(new THREE.SphereGeometry(0.06, 10, 8), this.shirtMat, [0, 0, 0], arm);
      mk(G.upper, skin, [0, -0.14, 0], arm);
      mk(G.sleeve, this.shirtMat, [0, -0.07, 0], arm);
      const fore = new THREE.Group(); fore.position.set(0, -0.28, 0); fore.rotation.x = -0.18; arm.add(fore);
      mk(G.fore, skin, [0, -0.13, 0], fore);
      mk(G.hand, opts.batter ? white : skin, [0, -0.3, 0.01], fore);
      mk(G.thumb, opts.batter ? white : skin, [sd * -0.03, -0.28, 0.03], fore);
      if (opts.batter) mk(new THREE.CylinderGeometry(0.04, 0.045, 0.06, 8), white, [0, -0.25, 0], fore); // glove cuff
    }
    if (opts.batter) {
      this.bat = new THREE.Group();
      const blade = new THREE.Mesh(G.blade, mat(0xe6c78d, 0.5)); blade.position.y = -0.54; blade.castShadow = true;
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.4, 0.03), mat(0xd1a96a, 0.55)); spine.position.set(0, -0.5, -0.025);
      const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.058, 0.08, 10), mat(0xe6c78d, 0.5)); shoulder.position.y -= 0.22; shoulder.scale.z = 0.5;
      const handle = new THREE.Mesh(G.handle, mat(0x8a5a2a, 0.6)); handle.position.y = -0.04;
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.18, 8), mat(0x2a8a5a, 0.85)); grip.position.y = 0.01;
      this.bat.add(blade, spine, shoulder, handle, grip);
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
