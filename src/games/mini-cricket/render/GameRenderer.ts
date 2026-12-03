import * as THREE from 'three';
import { BAT_CREASE_Z, BOUNDARY, PITCH_HALF, SWING_T } from '../physics/constants';
import { RELEASE_Z } from '../physics/bowling';
import type { MatchSim, SimEvent } from '../physics/sim';
import { PRESETS, type QualityLevel } from '../../mini-ping-pong/render/quality';
import { Human, KIT_A, KIT_B, KIT_UMP, type Kit } from './people';
import { ballTexture, buildWicket, buildWorld, knockWicket, resetWicket, updateWicket, type Wicket, type World } from './world';

export type CamRole = 'bat' | 'bowl';
export interface RenderOpts { level: QualityLevel; reducedMotion: boolean }
export interface ViewState { role: CamRole; aim: { x: number; z: number; ok: boolean } | null; battingTeam: 0 | 1 }

interface RFrame { dt: number; ph: number; ball: [number, number, number]; vis: boolean; h: number[][]; knock: 0 | 1 | -1 }
export type ReplayKind = 'wicket' | 'boundary';
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const ease = (t: number) => t * t * (3 - 2 * t);

export class GameRenderer {
  renderer: THREE.WebGLRenderer;
  camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 1500);
  world!: World;
  onContextLost: () => void = () => {};
  private opts: RenderOpts;
  private level: QualityLevel;
  private humans: Human[] = [];
  private batter!: Human; private nonStriker!: Human; private umpire!: Human;
  private wickets!: [Wicket, Wicket];
  private ball!: THREE.Mesh;
  private ballShadow!: THREE.Mesh;
  private marker!: THREE.Mesh;
  private trail!: THREE.Line;
  private trailPts: THREE.Vector3[] = [];
  private dust: { m: THREE.Mesh; life: number }[] = [];
  private camPos = new THREE.Vector3(0.3, 3, 17.2);
  private camLook = new THREE.Vector3(0, 0.8, -2);
  private lastRole: CamRole = 'bat';
  private raycaster = new THREE.Raycaster();
  private runPh: number[] = [];
  private lastPos: { x: number; z: number }[] = [];
  private radar: HTMLCanvasElement;
  private radarT = 0;
  private time = 0;
  private w = 1; private h = 1;
  private kitTeam: 0 | 1 | -1 = -1;
  private lostHandler = (e: Event) => { e.preventDefault(); this.onContextLost(); };
  private disposed = false;
  private rec: RFrame[] = [];
  private pendingKnock: 0 | 1 | -1 = 0;
  private replay: { frames: RFrame[]; i: number; acc: number; speed: number; kind: ReplayKind; hold: number; prev: THREE.Vector3 } | null = null;

  constructor(host: HTMLElement, opts: RenderOpts) {
    this.opts = opts; this.level = opts.level;
    const p = PRESETS[opts.level];
    this.renderer = new THREE.WebGLRenderer({ antialias: opts.level !== 'low', powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, p.pixelRatioCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = p.shadows; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const cv = this.renderer.domElement; cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
    cv.addEventListener('webglcontextlost', this.lostHandler);
    host.appendChild(cv);
    this.radar = document.createElement('canvas'); this.radar.width = 240; this.radar.height = 240;
    this.radar.style.cssText = 'position:absolute;left:8px;bottom:8px;width:112px;height:112px;pointer-events:none;opacity:.92;border-radius:50%';
    this.radar.setAttribute('aria-hidden', 'true'); this.radar.dataset.testid = 'cricket-radar';
    host.appendChild(this.radar);
  }

  async load(onProgress: (p: number) => void) {
    onProgress(0.1);
    const p = PRESETS[this.level];
    this.world = buildWorld(p.shadows);
    const scene = this.world.scene;
    onProgress(0.4);
    this.wickets = [buildWicket(-PITCH_HALF), buildWicket(PITCH_HALF)];
    scene.add(this.wickets[0].group, this.wickets[1].group);
    const kitF = KIT_B;
    for (let i = 0; i < 11; i++) { const h = new Human(kitF, { variant: i + 1 }); this.humans.push(h); scene.add(h.root); this.runPh.push(0); this.lastPos.push({ x: 0, z: 0 }); }
    this.batter = new Human(KIT_A, { batter: true, variant: 12 }); this.nonStriker = new Human(KIT_A, { batter: true, variant: 15 }); this.umpire = new Human(KIT_UMP, { variant: 17 });
    scene.add(this.batter.root, this.nonStriker.root, this.umpire.root);
    this.umpire.setPos(-1.9, -PITCH_HALF - 1.0, 0);
    onProgress(0.7);
    const bt = ballTexture();
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.0355, 16, 12), new THREE.MeshStandardMaterial({ map: bt, roughness: 0.45, emissive: 0x551111, emissiveIntensity: 0.6 }));
    this.ball.castShadow = true; scene.add(this.ball);
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2; scene.add(this.ballShadow);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.26, 28), new THREE.MeshBasicMaterial({ color: 0x35c98b, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    this.marker.rotation.x = -Math.PI / 2; this.marker.position.y = 0.02; this.marker.visible = false; scene.add(this.marker);
    const tg = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 28 }, () => new THREE.Vector3()));
    this.trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
    this.trail.frustumCulled = false; scene.add(this.trail);
    this.applyQuality(this.level);
    onProgress(1);
  }

  setSize(w: number, h: number) {
    this.w = Math.max(1, w); this.h = Math.max(1, h);
    this.renderer.setSize(this.w, this.h, false);
    this.camera.aspect = this.w / this.h; this.camera.updateProjectionMatrix();
  }

  applyQuality(level: QualityLevel) {
    this.level = level;
    const p = PRESETS[level];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, p.pixelRatioCap));
    this.renderer.shadowMap.enabled = p.shadows;
    if (this.world) {
      this.world.sun.castShadow = p.shadows;
      this.world.sun.shadow.mapSize.set(p.shadowMap || 512, p.shadowMap || 512);
      this.world.sun.shadow.map?.dispose(); (this.world.sun.shadow as unknown as { map: unknown }).map = null;
      this.world.crowd.forEach((c) => { c.visible = true; });
      this.trail.visible = p.trail;
    }
    this.renderer.setSize(this.w, this.h, false);
  }

  /** Ground point (y=0) under a client position; null when the ray misses. */
  groundAt(clientX: number, clientY: number): { x: number; z: number } | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const nx = ((clientX - r.left) / r.width) * 2 - 1, ny = -(((clientY - r.top) / r.height) * 2 - 1);
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const o = this.raycaster.ray.origin, d = this.raycaster.ray.direction;
    if (Math.abs(d.y) < 1e-4) return null;
    const t = -o.y / d.y; if (t < 0) return null;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  /** Sim events that need a visual reaction. */
  event(ev: SimEvent, sim: MatchSim) {
    const b = sim.engine.ball.p;
    if (ev.type === 'bounce') this.puff(b.x, b.z, ev.speed, ev.surface);
    if (ev.type === 'stumps') { knockWicket(this.wickets[b.z > 0 ? 1 : 0], b.z > 0 ? 1 : -1); this.pendingKnock = b.z > 0 ? 1 : -1; }
    if (ev.type === 'contact') this.puff(b.x, b.z, 8, 'pitch');
  }

  private puff(x: number, z: number, speed: number, surface: string) {
    if (this.level === 'low' || speed < 4) return;
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), new THREE.MeshBasicMaterial({ color: surface === 'pitch' ? 0xc9b48a : 0x8fbf7f, transparent: true, opacity: 0.55, depthWrite: false }));
    m.position.set(x, 0.06, z); this.world.scene.add(m); this.dust.push({ m, life: 0.5 });
  }

  private kit(team: 0 | 1): Kit { return team === 0 ? KIT_A : KIT_B; }

  // ---- instant replay --------------------------------------------------------------------------------------------
  private allHumans(): Human[] { return [...this.humans, this.batter, this.nonStriker, this.umpire]; }
  private record(sim: MatchSim, dt: number) {
    if (sim.phase === 'ready') { this.rec.length = 0; this.pendingKnock = 0; return; }
    const ph = ({ runup: 0, flight: 1, play: 2, dead: 3 } as Record<string, number>)[sim.phase] ?? -1;
    if (ph < 0 || this.rec.length > 2600) return;
    const p = this.ball.position;
    this.rec.push({ dt, ph, ball: [p.x, p.y, p.z], vis: this.ball.visible, h: this.allHumans().map((h) => h.snap()), knock: this.pendingKnock });
    this.pendingKnock = 0;
  }
  /** Start a replay of the last delivery; returns false when there is not enough recorded. */
  startReplay(kind: ReplayKind): boolean {
    const f = this.rec; if (f.length < 20) return false;
    let a = f.findIndex((x) => x.ph >= 1); if (a < 0) a = 0;
    let back = 0.5; while (a > 0 && back > 0) { back -= f[a].dt; a--; }
    let b = f.findIndex((x, i) => i > a && x.ph === 3); b = b < 0 ? f.length - 1 : b;
    let fwd = 0.5; while (b < f.length - 1 && fwd > 0) { b++; fwd -= f[b].dt; }
    const frames = f.slice(a, b + 1); if (frames.length < 15) return false;
    resetWicket(this.wickets[0]); resetWicket(this.wickets[1]);
    this.replay = { frames, i: 0, acc: 0, speed: 0.55, kind, hold: 0.6, prev: new THREE.Vector3(frames[0].ball[0], frames[0].ball[1], frames[0].ball[2]) };
    return true;
  }
  get replaying() { return !!this.replay; }
  stopReplay() { this.replay = null; this.trailPts.length = 0; resetWicket(this.wickets[0]); resetWicket(this.wickets[1]); }
  replayDone(): boolean { const r = this.replay; return !!r && r.i >= r.frames.length - 1 && r.hold <= 0; }
  private stepReplay(dt: number) {
    const r = this.replay!;
    r.acc += dt * r.speed;
    while (r.i < r.frames.length - 1 && r.acc >= r.frames[r.i + 1].dt) { r.acc -= r.frames[r.i + 1].dt; r.i++; const k = r.frames[r.i].knock; if (k) knockWicket(this.wickets[k > 0 ? 1 : 0], k); }
    if (r.i >= r.frames.length - 1) r.hold -= dt;
    const fr = r.frames[r.i];
    this.allHumans().forEach((h, i) => h.restore(fr.h[i]));
    const [bx, by, bz] = fr.ball;
    this.ball.visible = fr.vis; this.ballShadow.visible = fr.vis; this.ball.position.set(bx, by, bz);
    const cam = this.camPos;
    const d = cam.distanceTo(this.ball.position); const s = Math.max(2.2, Math.min(15, d / 6));
    this.ball.scale.setScalar(s); this.ballShadow.position.set(bx, 0.015, bz); this.ballShadow.scale.setScalar(s * 0.6);
    if (this.trail.visible || PRESETS[this.level].trail) {
      if (fr.vis && fr.ph >= 1) { this.trailPts.push(new THREE.Vector3(bx, by, bz)); if (this.trailPts.length > 28) this.trailPts.shift(); }
      const pos = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < 28; i++) { const p = this.trailPts[Math.max(0, i - (28 - this.trailPts.length))] ?? this.ball.position; pos.setXYZ(i, p.x, p.y, p.z); }
      pos.needsUpdate = true; this.trail.visible = this.trailPts.length > 2 && PRESETS[this.level].trail;
    }
    // replay cameras: stump / side-on while the ball is bowled, then a chase camera behind the ball
    const bp = new THREE.Vector3(bx, by, bz);
    let pos: THREE.Vector3, look = bp.clone(), fov = 34;
    if (fr.ph <= 1 && !(fr.ph === 1 && Math.abs(bz) > PITCH_HALF + 0.4 && r.i > 5 && bz > PITCH_HALF + 0.4)) {
      pos = r.kind === 'wicket' ? new THREE.Vector3(1.4, 0.8, PITCH_HALF + 3.6) : new THREE.Vector3(9, 1.7, 0);
      if (r.kind === 'boundary') look = new THREE.Vector3(0, 0.6, bz * 0.6);
    } else {
      const dir = bp.clone().sub(r.prev); dir.y = 0; if (dir.lengthSq() < 1e-5) dir.set(0, 0, -1); dir.normalize();
      pos = bp.clone().addScaledVector(dir, -9); pos.y = Math.max(2.4, by + 2.4); fov = 44;
      if (fr.ph === 3) { pos = bp.clone().add(new THREE.Vector3(-4, 3, 6)); }
    }
    r.prev.lerp(bp, 0.15);
    const k = damp(4, dt);
    this.camPos.lerp(pos, k); this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = lerp(this.camera.fov, fov, damp(3, dt)); this.camera.updateProjectionMatrix(); }
    updateWicket(this.wickets[0], dt * r.speed, -1); updateWicket(this.wickets[1], dt * r.speed, 1);
  }

  render(sim: MatchSim, dt: number, view: ViewState) {
    if (this.disposed || !this.world) return;
    this.time += dt;
    if (this.replay) {
      this.stepReplay(dt);
      for (let i = this.dust.length - 1; i >= 0; i--) { const d = this.dust[i]; this.world.scene.remove(d.m); d.m.geometry.dispose(); (d.m.material as THREE.Material).dispose(); this.dust.splice(i, 1); }
      this.marker.visible = false;
      this.renderer.render(this.world.scene, this.camera);
      return;
    }
    if (this.kitTeam !== view.battingTeam) {
      this.kitTeam = view.battingTeam;
      const bk = this.kit(view.battingTeam), fk = this.kit(view.battingTeam === 0 ? 1 : 0);
      this.batter.setKit(bk); this.nonStriker.setKit(bk); this.humans.forEach((h) => h.setKit(fk));
    }
    this.animatePeople(sim, dt);
    this.animateBall(sim, dt, view);
    this.record(sim, dt);
    this.updateMarker(view);
    this.updateCamera(sim, dt, view);
    updateWicket(this.wickets[0], dt, -1); updateWicket(this.wickets[1], dt, 1);
    if (sim.phase === 'ready') { resetWicket(this.wickets[0]); resetWicket(this.wickets[1]); }
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const d = this.dust[i]; d.life -= dt; d.m.scale.multiplyScalar(1 + dt * 5); d.m.position.y += dt * 0.5; (d.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, d.life);
      if (d.life <= 0) { this.world.scene.remove(d.m); d.m.geometry.dispose(); (d.m.material as THREE.Material).dispose(); this.dust.splice(i, 1); }
    }
    this.renderer.render(this.world.scene, this.camera);
    this.radarT -= dt; if (this.radarT <= 0) { this.radarT = 1 / 20; this.drawRadar(sim, view); }
  }

  private yawS: number[] = [];
  private spd: number[] = [];
  private bYaw = [Math.PI / 2, 0];
  private bLastZ = [0, 0];
  private turn(cur: number, tgt: number, dt: number, rate: number) { let d = tgt - cur; d = Math.atan2(Math.sin(d), Math.cos(d)); const m = rate * dt; return cur + Math.max(-m, Math.min(m, d)); }
  private relYaw(h: Human, tx: number, tz: number) { const p = h.root.position; let d = Math.atan2(tx - p.x, tz - p.z) - h.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); return d; }

  private animatePeople(sim: MatchSim, dt: number) {
    const t = this.time;
    const ball = sim.engine.ball.p;
    const live = sim.phase === 'play' && !!sim.play;
    const watching = live || sim.phase === 'flight';
    sim.fielders.forEach((f, i) => {
      const h = this.humans[i];
      const lp = this.lastPos[i];
      const dx = f.x - lp.x, dz = f.z - lp.z;
      const sp = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
      lp.x = f.x; lp.z = f.z;
      this.spd[i] = lerp(this.spd[i] ?? 0, Math.min(11, sp), damp(12, dt));
      const speed = this.spd[i];
      if (this.yawS[i] === undefined) this.yawS[i] = i === 0 ? Math.PI : 0;
      // bowler: run-up, bound and delivery stride
      if (i === 1 && (sim.phase === 'runup' || (sim.phase === 'flight' && sim.phaseT < 0.55))) {
        let x: number, z: number;
        const rx = sim.delivery?.p.x ?? -0.35;
        if (sim.phase === 'runup') {
          const p = Math.min(1, sim.phaseT / 1.05);
          z = lerp(-PITCH_HALF - 8.2, RELEASE_Z - 0.4, ease(p) * 0.6 + p * 0.4); x = lerp(rx - 1.2, rx - 0.15, p);
          const v = 2.2 + 5.2 * ease(p);
          this.runPh[i] += dt * Math.PI * 2 * (0.9 + 0.11 * v);
          h.run(this.runPh[i], v);
          if (p > 0.8) h.bowlArm(((p - 0.8) / 0.2) * 0.5);
        } else {
          const q = sim.phaseT / 0.55; z = RELEASE_Z - 0.4 + q * 1.8; x = rx - 0.15 + q * 0.7;
          h.run(this.runPh[i] += dt * 9 * (1 - q * 0.7), 5.5 * (1 - q * 0.85));
          h.bowlArm(0.5 + q * 0.5);
        }
        this.yawS[i] = Math.atan2(0.12, 1); h.setPos(x, z, this.yawS[i]);
        return;
      }
      if (i === 0) {
        // wicket-keeper: deep crouch behind the stumps, gloves forward, eyes on the ball
        this.yawS[i] = Math.PI; h.setPos(f.x, f.z, this.yawS[i]);
        h.idle(t, 0.85);
        if (sim.heldBy === 0) h.catchPose(0.5);
        else { h.catchPose(0.1); }
        h.look(this.relYaw(h, ball.x, ball.z) * 0.8, 0.1);
        return;
      }
      const moving = speed > 0.9;
      const tgt = live ? { x: ball.x, z: ball.z } : { x: 0, z: BAT_CREASE_Z };
      const heading = moving && live ? Math.atan2(dx, dz) : Math.atan2(tgt.x - f.x, tgt.z - f.z);
      this.yawS[i] = this.turn(this.yawS[i], heading, dt, moving ? 9 : 4);
      h.setPos(f.x, f.z, this.yawS[i]);
      if (moving && live) { this.runPh[i] += dt * Math.PI * 2 * (0.9 + 0.11 * speed); h.run(this.runPh[i], speed); }
      else h.idle(t + i, i < 5 && sim.phase !== 'play' ? 0.2 : 0.06);
      if (sim.heldBy === i) {
        const p = sim.play, pl = sim.playT;
        if (p?.throw && pl >= p.throw.tRelease - 0.3 && pl <= p.throw.tRelease + 0.25) h.throwArm((pl - (p.throw.tRelease - 0.3)) / 0.55);
        else if (p && p.collectPos.y < 0.7 && pl < p.tCollect + 0.5) h.pickPose();
        else h.catchPose(0.3);
        if (p?.outcome === 'caught') h.celebrate(t);
      } else if (sim.diving && sim.ctl === i) h.dive(1);
      if (watching && sim.heldBy !== i) h.look(this.relYaw(h, ball.x, ball.z), 0.18);
    });
    // batters
    const run = sim.runners;
    const sx = sim.batter.x, nonX = 1.35;
    const sZ = sim.phase === 'play' || sim.phase === 'dead' ? run[0].z : sim.batter.z;
    const stance = Math.abs(sZ - sim.batter.z) < 0.3 && Math.abs(run[0].z - BAT_CREASE_Z) < 0.3;
    const moving = sim.phase === 'play' && sim.playT > 0.4 && sim.play != null && (sim.play.runDone.length > 0 || sim.play.outcome === 'runout') && !stance;
    const swing = sim.swing;
    let phi = -0.5, yawBat = 0;
    let u = 0;
    if (swing && !swing.air) {
      const total = Math.max(0.06, swing.tArrive - swing.t0);
      u = (sim.time - swing.t0) / total;
      const pitch = swing.aim.block ? 0.35 : 1;
      phi = u < 1 ? lerp(-1.75, 0.35, ease(Math.max(0, u))) : lerp(0.35, swing.aim.block ? 0.4 : 2.6, Math.min(1, (u - 1) * (SWING_T / 0.18)));
      phi *= pitch; yawBat = -swing.aim.az - Math.PI / 2;
    } else if (swing && swing.air) {
      u = (sim.time - swing.t0) / SWING_T; phi = lerp(-1.75, 2.4, ease(Math.min(1, Math.max(0, u)))); yawBat = -swing.aim.az - Math.PI / 2;
    } else if (sim.phase === 'flight') phi = -1.0 + Math.sin(this.time * 2) * 0.03;
    const bz = [run[0].z, run[1].z];
    for (let k = 0; k < 2; k++) {
      const vz = dt > 0 ? (bz[k] - this.bLastZ[k]) / dt : 0; this.bLastZ[k] = bz[k];
      if (Math.abs(vz) > 0.3) this.bYaw[k] = this.turn(this.bYaw[k], vz < 0 ? Math.PI : 0, dt, 10);
    }
    if (moving) {
      this.runPh[0] += dt * Math.PI * 2 * 1.9; this.batter.run(this.runPh[0], 6.5); this.batter.batPose(0.9, 0);
      this.batter.setPos(run[0].x, run[0].z, this.bYaw[0]);
    } else {
      this.batter.idle(t, 0.42); this.batter.batterStance();
      if (swing) this.batter.batShot(Math.max(0, Math.min(1.3, u)), swing.aim.az, swing.aim.foot !== 'back', !!swing.aim.block);
      this.batter.batPose(phi, yawBat);
      this.batter.setPos(sx, sim.batter.z, Math.PI / 2 + (swing ? swing.aim.az * 0.2 : 0));
    }
    const nz = run[1].z;
    if (moving) { this.runPh[1] += dt * Math.PI * 2 * 1.9; this.nonStriker.run(this.runPh[1], 6.5); this.nonStriker.batPose(0.9, 0); this.nonStriker.setPos(nonX, nz, this.bYaw[1]); }
    else {
      this.nonStriker.idle(t + 1, 0.16); this.nonStriker.batPose(-0.2, 0); this.nonStriker.setPos(nonX, nz, 0);
      this.nonStriker.look(this.relYaw(this.nonStriker, sx, sim.batter.z) * 0.6, 0.1);
    }
    this.umpire.idle(t, 0);
    if (watching) this.umpire.look(this.relYaw(this.umpire, ball.x, ball.z) * 0.7, 0.1);
    for (const h of this.allHumans()) h.update(dt);
  }

  private animateBall(sim: MatchSim, dt: number, view: ViewState) {
    const b = sim.engine.ball;
    let vis = sim.ballVisible();
    let px = b.p.x, py = b.p.y, pz = b.p.z;
    if (sim.phase === 'ready' || sim.phase === 'runup') {
      vis = sim.phase === 'runup'; // held by the bowler
      const bw = this.humans[1].root.position; px = bw.x + 0.25; py = 1.7; pz = bw.z + 0.1;
    }
    this.ball.visible = vis; this.ballShadow.visible = vis;
    this.ball.position.set(px, py, pz);
    this.ball.rotation.x += (b.w.x + 0) * dt * 0.1; this.ball.rotation.z += b.w.z * dt * 0.1;
    const d = this.camera.position.distanceTo(this.ball.position);
    const s = Math.max(2.2, Math.min(15, d / 6));
    this.ball.scale.setScalar(s);
    this.ballShadow.position.set(px, 0.015, pz); this.ballShadow.scale.setScalar(s * (1 + py * 0.15) * 0.6);
    (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.1, 0.45 - py * 0.1);
    // trail
    if (this.trail.visible) {
      if (vis && (sim.phase === 'flight' || sim.phase === 'play')) { this.trailPts.push(new THREE.Vector3(px, py, pz)); if (this.trailPts.length > 28) this.trailPts.shift(); }
      else this.trailPts.length = 0;
      const pos = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < 28; i++) { const p = this.trailPts[Math.max(0, i - (28 - this.trailPts.length))] ?? this.ball.position; pos.setXYZ(i, p.x, p.y, p.z); }
      pos.needsUpdate = true; this.trail.visible = this.trailPts.length > 2 && PRESETS[this.level].trail;
    }
    void view;
  }

  private updateMarker(view: ViewState) {
    const a = view.aim;
    this.marker.visible = !!a;
    if (!a) return;
    this.marker.position.set(a.x, 0.02, a.z);
    (this.marker.material as THREE.MeshBasicMaterial).color.setHex(a.ok ? 0x35c98b : 0xf0a020);
    this.marker.scale.setScalar(1 + Math.sin(this.time * 6) * 0.08);
  }

  /** Test hook: fixed camera for close-up screenshots. */
  debugCam: { pos: [number, number, number]; look: [number, number, number]; fov: number } | null = null;
  private updateCamera(sim: MatchSim, dt: number, view: ViewState) {
    if (this.debugCam) { const d = this.debugCam; this.camera.position.set(...d.pos); this.camera.lookAt(...d.look); if (this.camera.fov !== d.fov) { this.camera.fov = d.fov; this.camera.updateProjectionMatrix(); } return; }
    const portrait = this.camera.aspect < 1;
    const ball = sim.engine.ball.p;
    let pos: THREE.Vector3, look: THREE.Vector3, fov: number;
    const playing = sim.phase === 'play' && !!sim.play && sim.play.outcome !== 'bowled';
    if (playing) {
      pos = new THREE.Vector3(ball.x * 0.35, 34, Math.max(20, Math.min(54, 42 + ball.z * 0.1)));
      look = new THREE.Vector3(ball.x * 0.7, 0, ball.z * 0.65 - 4);
      fov = portrait ? 66 : 50;
    } else if (view.role === 'bat') {
      pos = new THREE.Vector3(0.5, 4.2, 19.8); look = new THREE.Vector3(0.2, 0.35, -0.5); fov = portrait ? 62 : 42;
    } else {
      pos = new THREE.Vector3(-0.5, 4.4, -20.2); look = new THREE.Vector3(0, 0.5, 4); fov = portrait ? 58 : 38;
    }
    if (view.role !== this.lastRole) { this.lastRole = view.role; this.camPos.copy(pos); this.camLook.copy(look); }
    const k = this.opts.reducedMotion ? 1 : damp(playing ? 3.2 : 2.2, dt);
    this.camPos.lerp(pos, k); this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = lerp(this.camera.fov, fov, damp(3, dt)); this.camera.updateProjectionMatrix(); }
  }

  private drawRadar(sim: MatchSim, view: ViewState) {
    const g = this.radar.getContext('2d'); if (!g) return;
    const W = 240, c = W / 2, R = c - 6, sc = R / (BOUNDARY + 4);
    g.clearRect(0, 0, W, W);
    g.fillStyle = 'rgba(14,40,22,0.82)'; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2; g.beginPath(); g.arc(c, c, BOUNDARY * sc, 0, 7); g.stroke();
    g.fillStyle = 'rgba(200,170,110,0.9)'; g.fillRect(c - 1.5 * sc, c - PITCH_HALF * sc, 3 * sc, 2 * PITCH_HALF * sc);
    const fieldCol = view.battingTeam === 0 ? '#f0a020' : '#7c6cf0';
    for (const f of sim.fielders) { g.fillStyle = f.role === 'keeper' ? '#ffffff' : fieldCol; g.beginPath(); g.arc(c + f.x * sc, c + f.z * sc, 4.2, 0, 7); g.fill(); }
    if (sim.ballVisible()) { const b = sim.engine.ball.p; g.fillStyle = '#ff4a4a'; g.beginPath(); g.arc(c + b.x * sc, c + b.z * sc, 4, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
    g.fillStyle = '#ffffff'; g.font = '16px sans-serif'; g.textAlign = 'center'; g.fillText('▲ bowler', c, 18);
  }

  dispose() {
    this.disposed = true;
    this.renderer.domElement.removeEventListener('webglcontextlost', this.lostHandler);
    this.world?.disposables.forEach((d) => d.dispose());
    this.world?.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mt = m.material as THREE.Material | THREE.Material[] | undefined; if (Array.isArray(mt)) mt.forEach((x) => x.dispose()); else mt?.dispose?.(); });
    this.renderer.dispose(); this.renderer.forceContextLoss();
    this.renderer.domElement.remove(); this.radar.remove();
  }
}
