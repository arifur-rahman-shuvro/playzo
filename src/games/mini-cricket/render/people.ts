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

const KEYS = ['hipsYaw', 'hipsRoll', 'lift', 'tilt', 'torsoX', 'torsoY', 'torsoZ', 'headX', 'headY', 'armLX', 'armLZ', 'armRX', 'armRZ', 'elbL', 'elbR', 'legLX', 'legLZ', 'legRX', 'legRZ', 'kneeL', 'kneeR', 'batX', 'batY'] as const;
type PK = (typeof KEYS)[number];
const WRAP = new Set<PK>(['armLX', 'armRX']);
const RATE: Partial<Record<PK, number>> = { batX: 38, batY: 38, armRX: 30, armLX: 28, torsoY: 24, headY: 14, headX: 14, tilt: 12 };
const NEUTRAL: Record<PK, number> = { hipsYaw: 0, hipsRoll: 0, lift: 0, tilt: 0, torsoX: 0, torsoY: 0, torsoZ: 0, headX: 0, headY: 0, armLX: 0, armLZ: 0.08, armRX: 0, armRZ: -0.08, elbL: 0.25, elbR: 0.25, legLX: 0, legLZ: -0.04, legRX: 0, legRZ: 0.04, kneeL: 0.03, kneeR: 0.03, batX: 0, batY: 0 };
const L_THIGH = 0.46, L_SHIN = 0.482;
const ease = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Smooth, organic cricketer: capsule limbs, lathed torso, face, hair, gear — driven by a pose model with joint smoothing,
 *  gait cycle with knee/elbow flexion, ground-contact (hips follow the lowest foot), head look-at, dive and shot poses. No real person or brand. */
export class Human {
  root = new THREE.Group();
  hips = new THREE.Group();
  torso = new THREE.Group();
  neckG = new THREE.Group();
  head: THREE.Mesh;
  armL = new THREE.Group(); armR = new THREE.Group();
  foreL = new THREE.Group(); foreR = new THREE.Group();
  legL = new THREE.Group(); legR = new THREE.Group();
  kneeLg = new THREE.Group(); kneeRg = new THREE.Group();
  bat: THREE.Group | null = null;
  pads: THREE.Mesh[] = [];
  private shirtMat: THREE.MeshStandardMaterial;
  private capMat: THREE.MeshStandardMaterial | null = null;
  private phase = Math.random() * 6;
  private cur: Record<PK, number> = { ...NEUTRAL };
  private tgt: Record<PK, number> = { ...NEUTRAL };
  private inited = false;

  constructor(kit: Kit, opts: { batter?: boolean; scale?: number; variant?: number } = {}) {
    const v = opts.variant ?? Math.floor(Math.random() * 100);
    const s = (opts.scale ?? 1) * (0.97 + ((v * 37) % 11) / 11 * 0.08);
    this.root.scale.setScalar(s); this.root.rotation.order = 'YXZ';
    const skinC = opts.variant === undefined ? kit.skin : SKINS[v % SKINS.length];
    this.shirtMat = mat(kit.shirt, 0.65);
    const pants = mat(kit.pants, 0.8), skin = mat(skinC, 0.55), cap = mat(kit.cap, 0.7), hairM = mat(HAIRS[v % HAIRS.length], 0.85);
    this.capMat = cap;
    const dark = mat(0x23252c, 0.8), white = mat(0xf6f6f8, 0.5);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], parent: THREE.Object3D, r?: [number, number, number]) => { const o = new THREE.Mesh(g, m); o.position.set(...p); if (r) o.rotation.set(...r); o.castShadow = true; parent.add(o); return o; };
    const NY = 0.66; // neck pivot height in torso space
    const mkH = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], r?: [number, number, number]) => mk(g, m, [p[0], p[1] - NY, p[2]], this.neckG, r);
    this.hips.position.y = 0.95;
    this.root.add(this.hips);
    mk(G.pelvis, pants, [0, 0.0, 0], this.hips);
    for (const [leg, knee, x] of [[this.legL, this.kneeLg, -0.095], [this.legR, this.kneeRg, 0.095]] as const) {
      leg.position.set(x, 0, 0); this.hips.add(leg);
      mk(G.thigh, pants, [0, -0.23, 0], leg);
      knee.position.set(0, -0.46, 0); leg.add(knee);
      mk(G.shin, pants, [0, -0.2, 0], knee);
      mk(new THREE.CylinderGeometry(0.047, 0.05, 0.09, 8), opts.batter ? white : mat(0xeeeeee, 0.9), [0, -0.4, 0], knee);
      mk(G.shoe, opts.batter ? white : mat(0xf2f2f4, 0.5), [0, -0.455, 0.07], knee);
      mk(new THREE.BoxGeometry(0.11, 0.018, 0.27), dark, [0, -0.482, 0.075], knee);
      if (opts.batter) { const pd = mk(G.pad, white, [0, -0.2, 0.05], knee); this.pads.push(pd); mk(new THREE.SphereGeometry(0.06, 8, 6), white, [0, -0.02, 0.06], knee); }
    }
    this.hips.add(this.torso); this.torso.position.y = 0.04;
    mk(G.torso, this.shirtMat, [0, 0, 0], this.torso);
    mk(new THREE.CylinderGeometry(0.19, 0.19, 0.045, 14), dark, [0, 0.02, 0], this.torso).scale.set(1.1, 1, 0.7);
    mk(new THREE.TorusGeometry(0.07, 0.014, 6, 14), cap, [0, 0.61, 0.0], this.torso, [Math.PI / 2, 0, 0]);
    this.neckG.position.set(0, NY, 0); this.torso.add(this.neckG);
    mkH(G.neck, skin, [0, 0.66, 0]);
    this.head = mkH(G.head, skin, [0, 0.77, 0.01]);
    mkH(G.nose, skin, [0, 0.765, 0.105], [Math.PI / 2, 0, 0]);
    mkH(G.ear, skin, [-0.095, 0.765, 0]); mkH(G.ear, skin, [0.095, 0.765, 0]);
    mkH(G.eye, mat(0x16110d, 0.4), [-0.037, 0.79, 0.093]); mkH(G.eye, mat(0x16110d, 0.4), [0.037, 0.79, 0.093]);
    mkH(new THREE.BoxGeometry(0.03, 0.006, 0.01), hairM, [-0.037, 0.808, 0.095]); mkH(new THREE.BoxGeometry(0.03, 0.006, 0.01), hairM, [0.037, 0.808, 0.095]);
    if (opts.batter) {
      const helm = mat(0x1c2a5a, 0.35);
      mkH(G.dome, helm, [0, 0.775, 0.005]).rotation.x = -0.1;
      mkH(G.brim, helm, [0, 0.83, 0.1], [0.18, 0, 0]);
      for (let i = 0; i < 3; i++) mkH(G.grillBar, mat(0xa0a0b4, 0.3), [0, 0.7 + i * 0.03, 0.115], [0, 0, Math.PI / 2]);
      mkH(new THREE.BoxGeometry(0.012, 0.1, 0.012), mat(0xa0a0b4, 0.3), [-0.095, 0.7, 0.1]); mkH(new THREE.BoxGeometry(0.012, 0.1, 0.012), mat(0xa0a0b4, 0.3), [0.095, 0.7, 0.1]);
    } else if (kit === KIT_UMP) {
      mkH(G.hair, hairM, [0, 0.775, -0.012]);
      const hat = mkH(G.dome, cap, [0, 0.8, 0]); hat.scale.set(1.15, 0.7, 1.15); mkH(G.brim, cap, [0, 0.8, 0.07], [0.05, 0, 0]).scale.set(1.5, 1, 1.5);
    } else {
      mkH(G.hair, hairM, [0, 0.775, -0.012]);
      mkH(G.dome, cap, [0, 0.8, 0.0]).scale.set(1, 0.72, 1.02);
      mkH(G.brim, cap, [0, 0.79, 0.085], [0.12, 0, 0]).scale.set(1.05, 1, 1.25);
    }
    for (const [arm, fore, x, sd] of [[this.armL, this.foreL, -0.245, -1], [this.armR, this.foreR, 0.245, 1]] as const) {
      arm.position.set(x, 0.55, 0); this.torso.add(arm);
      mk(new THREE.SphereGeometry(0.06, 10, 8), this.shirtMat, [0, 0, 0], arm);
      mk(G.upper, skin, [0, -0.14, 0], arm);
      mk(G.sleeve, this.shirtMat, [0, -0.07, 0], arm);
      fore.position.set(0, -0.28, 0); arm.add(fore);
      mk(G.fore, skin, [0, -0.13, 0], fore);
      mk(G.hand, opts.batter ? white : skin, [0, -0.3, 0.01], fore);
      mk(G.thumb, opts.batter ? white : skin, [sd * -0.03, -0.28, 0.03], fore);
      if (opts.batter) mk(new THREE.CylinderGeometry(0.04, 0.045, 0.06, 8), white, [0, -0.25, 0], fore);
    }
    if (opts.batter) {
      this.bat = new THREE.Group(); this.bat.rotation.order = 'YXZ';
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

  setKit(kit: Kit) { this.shirtMat.color.setHex(kit.shirt); this.capMat?.color.setHex(kit.cap); }
  setPos(x: number, z: number, yaw: number) { this.root.position.set(x, 0, z); this.root.rotation.y = yaw; }

  // ---- pose model --------------------------------------------------------------------------------------------------------
  private set(o: Partial<Record<PK, number>>) { for (const k in o) this.tgt[k as PK] = o[k as PK] as number; }
  private reset() { this.tgt = { ...NEUTRAL }; }

  /** Smooth joints towards the targets and put the feet on the ground. Call once per frame after the pose setters. */
  update(dt: number) {
    if (!this.inited) { this.cur = { ...this.tgt }; this.inited = true; }
    else for (const k of KEYS) {
      let d = this.tgt[k] - this.cur[k];
      if (WRAP.has(k)) d = Math.atan2(Math.sin(d), Math.cos(d));
      this.cur[k] += d * (1 - Math.exp(-(RATE[k] ?? 20) * dt));
    }
    this.apply();
  }
  private apply() {
    const c = this.cur;
    this.root.rotation.x = c.tilt;
    this.hips.rotation.set(0, c.hipsYaw, c.hipsRoll);
    this.torso.rotation.set(c.torsoX, c.torsoY, c.torsoZ);
    this.neckG.rotation.set(c.headX, c.headY, 0);
    this.armL.rotation.set(c.armLX, 0, c.armLZ); this.armR.rotation.set(c.armRX, 0, c.armRZ);
    this.foreL.rotation.x = -c.elbL; this.foreR.rotation.x = -c.elbR;
    this.legL.rotation.set(c.legLX, 0, c.legLZ); this.legR.rotation.set(c.legRX, 0, c.legRZ);
    this.kneeLg.rotation.x = c.kneeL; this.kneeRg.rotation.x = c.kneeR;
    if (this.bat) { this.bat.rotation.x = c.batX; this.bat.rotation.y = c.batY; }
    // feet on the ground: the hips sit at the reach of the lower leg (airborne phases come from `lift`)
    const reach = (th: number, kn: number, z: number) => (L_THIGH * Math.cos(th) + L_SHIN * Math.cos(th + kn)) * Math.cos(z);
    const r = Math.max(reach(c.legLX, c.kneeL, c.legLZ), reach(c.legRX, c.kneeR, c.legRZ));
    const d = Math.min(1, Math.max(0, c.tilt / 1.1));
    this.hips.position.y = lerp(r, 0.22, d) + c.lift;
  }

  /** Pose snapshot for instant replays. */
  snap(): number[] { return [this.root.position.x, this.root.position.z, this.root.rotation.y, ...KEYS.map((k) => this.cur[k])]; }
  restore(a: number[]) {
    this.root.position.set(a[0], 0, a[1]); this.root.rotation.y = a[2];
    KEYS.forEach((k, i) => { this.cur[k] = a[3 + i]; this.tgt[k] = a[3 + i]; });
    this.inited = true; this.apply();
  }

  // ---- animation setters (each call sets targets; idle/run reset the whole pose first) -----------------------------------------
  /** Standing / crouched stance with breathing and weight shift. */
  idle(t: number, crouch = 0) {
    this.reset();
    const sw = Math.sin(t * 1.1 + this.phase);
    this.set({ hipsRoll: sw * 0.018, torsoZ: -sw * 0.02, torsoX: crouch * 0.6 + Math.sin(t * 1.6 + this.phase) * 0.01, legLX: -crouch, legRX: -crouch, kneeL: 0.03 + crouch * 0.9, kneeR: 0.03 + crouch * 0.9,
      legLZ: -0.04 - crouch * 0.12, legRZ: 0.04 + crouch * 0.12, armLX: -crouch * 0.35 + sw * 0.03, armRX: -crouch * 0.35 - sw * 0.03, elbL: 0.25 + crouch * 0.6, elbR: 0.25 + crouch * 0.6 });
  }

  /** Run cycle: `ph` accumulates (one full cycle = 2π), `speed` in m/s scales stride, lean, arm drive and knee lift. */
  run(ph: number, speed: number) {
    this.reset();
    const A = Math.min(1, speed / 7.5), s = Math.sin(ph), c = Math.cos(ph);
    const swing = (sn: number, cs: number) => ({ th: -sn * 0.8 * A - 0.12 * A, kn: 0.12 + A * (0.12 + 1.15 * Math.max(0, cs * 0.9 - sn * 0.15)) });
    const L = swing(s, c), R = swing(-s, -c);
    this.set({
      legLX: L.th, kneeL: L.kn, legRX: R.th, kneeR: R.kn,
      armLX: s * 0.85 * A, armRX: -s * 0.85 * A, elbL: 0.5 + 1.0 * A, elbR: 0.5 + 1.0 * A,
      torsoX: 0.1 + 0.3 * A, torsoY: s * 0.2 * A, hipsYaw: -s * 0.12 * A, headY: -s * 0.08 * A, torsoZ: c * 0.03 * A,
      lift: Math.max(0, Math.abs(c) - 0.55) * 0.07 * A, legLZ: -0.03, legRZ: 0.03,
    });
  }

  /** Over-arm throw, p 0..1 (wind-up → release at 0.5 → follow-through): step, hip and shoulder rotation. */
  throwArm(p: number) {
    const w = ease(p / 0.5), f = ease((p - 0.5) / 0.5);
    this.set({
      armRX: p < 0.5 ? lerp(0.3, 2.5, w) : lerp(2.5, 4.6, f), elbR: p < 0.5 ? lerp(0.4, 1.4, w) : lerp(1.4, 0.15, f),
      armLX: p < 0.5 ? lerp(-0.3, -1.4, w) : lerp(-1.4, 0.2, f), elbL: 0.2,
      torsoY: p < 0.5 ? lerp(0, 0.85, w) : lerp(0.85, -0.55, f), hipsYaw: p < 0.5 ? lerp(0, 0.4, w) : lerp(0.4, -0.35, f), torsoX: 0.1 + 0.45 * f,
      legLX: lerp(0, -0.7, f), kneeL: lerp(0.1, 0.25, f), legRX: lerp(0, 0.35, f), kneeR: lerp(0.1, 0.6, f), headY: p < 0.5 ? -0.4 * w : 0.3 * f,
    });
  }

  /** Bowling action, p 0..1: bound, braced front leg, high left arm, full overarm circle (release near 0.55), follow-through. */
  bowlArm(p: number) {
    const q = Math.min(1, p);
    const hi = ease((q - 0.05) / 0.3), dn = ease((q - 0.5) / 0.4), brace = ease((q - 0.3) / 0.25) * (1 - ease((q - 0.85) / 0.15));
    this.set({
      armRX: Math.PI * 2 * q + 0.1, elbR: 0.1, armLX: lerp(lerp(-0.4, -2.7, hi), -0.5, dn), armLZ: lerp(0.08, -0.5, hi) * (1 - dn), elbL: 0.2,
      hipsYaw: lerp(0.9, 0, ease((q - 0.1) / 0.5)), torsoY: lerp(0.5, -0.2, ease((q - 0.2) / 0.5)), torsoX: lerp(-0.25, 0.65, ease((q - 0.3) / 0.4)),
      legLX: -0.85 * brace, kneeL: 0.12 * brace + 0.15, legRX: 0.55 * ease((q - 0.5) / 0.4), kneeR: 0.2 + 0.7 * ease((q - 0.5) / 0.4), headX: 0.15,
    });
  }

  celebrate(t: number) {
    this.set({ armLX: -2.9, armRX: -2.9, armLZ: -0.3, armRZ: 0.3, elbL: 0.3, elbR: 0.3, lift: Math.abs(Math.sin(t * 8)) * 0.1, headX: -0.2 });
  }

  /** Hands out in front, soft knees: ready to catch / receive. */
  catchPose(h: number) {
    this.set({ armLX: -1.3 - h * 0.7, armRX: -1.3 - h * 0.7, armLZ: 0.1, armRZ: -0.1, elbL: 0.6, elbR: 0.6, torsoX: 0.18, kneeL: 0.3, kneeR: 0.3 });
  }

  /** Low ground pick-up: bent at hips and knees, hands towards the ground. */
  pickPose() {
    this.set({ torsoX: 0.95, legLX: -0.9, legRX: -0.4, kneeL: 1.2, kneeR: 0.7, armLX: -1.2, armRX: -1.2, elbL: 0.3, elbR: 0.3, headX: -0.3 });
  }

  /** Full-stretch dive (p 0..1). */
  dive(p: number) {
    this.set({ tilt: 1.35 * p, armLX: -2.8 * p, armRX: -2.8 * p, elbL: 0.1, elbR: 0.1, legLX: 0.3 * p, legRX: 0.5 * p, kneeL: 0.5 * p, kneeR: 0.8 * p, headX: -0.5 * p, torsoX: 0.1 });
  }

  /** Head turns towards a direction relative to the body (rad) and pitch (down +). */
  look(yaw: number, pitch = 0) { this.set({ headY: Math.max(-1.15, Math.min(1.15, yaw)), headX: pitch }); }

  /** Side-on batting stance: head turned to the bowler, knees bent, bat grounded behind the feet. */
  batterStance() { this.set({ headY: 1.25, headX: 0.22, torsoY: 0.3, hipsYaw: 0.15, legLZ: -0.1, legRZ: 0.16 }); }

  /** Shot footwork + body: s = swing progress 0..1 (smoothed by the caller), front/back foot, aim azimuth. */
  batShot(s: number, az: number, front: boolean, block: boolean) {
    const o = ease(s);
    this.set({
      headY: 1.25, headX: 0.3 + 0.1 * o, torsoY: 0.3 + 0.75 * o * (block ? 0.4 : 1), hipsYaw: 0.15 + 0.45 * o * (block ? 0.4 : 1), torsoZ: az * 0.08 * o,
      torsoX: 0.45 + (front ? 0.2 : -0.05) * o,
      legRZ: front ? 0.16 + 0.45 * o : 0.16, kneeR: front ? 0.2 + 0.5 * o : 0.2 + 0.35 * o, legRX: front ? -0.2 * o : 0.1 * o,
      legLZ: -0.1, kneeL: front ? 0.25 + 0.1 * o : 0.5 * o + 0.25, legLX: front ? 0.2 * o : -0.1 * o,
    });
  }

  /** Bat: φ = pitch angle of the blade (−100° back-lift … +20° impact … +150° follow-through), yaw = −ψ of the shot. Hands follow the bat. */
  batPose(phi: number, yaw: number) {
    if (!this.bat) return;
    const ang = -1.1 + Math.max(-1.4, Math.min(2.6, phi)) * 0.3;
    this.set({ batX: phi, batY: yaw, armLX: ang, armRX: ang, armLZ: 0.05, armRZ: -0.05, elbL: 0.55, elbR: 0.55 });
  }
}
