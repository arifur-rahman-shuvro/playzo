import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { BALL_R, NET_H, TOP } from '../physics/constants';
import { predict } from '../physics/stroke';
import type { MatchSim } from '../physics/sim';
import { OpponentRig } from './opponent';
import { PRESETS, type QualityLevel } from './quality';

export type GameMode = 'ai' | 'local';
export type CameraPreset = 'standard' | 'dynamic' | 'wide';

const BASE = `${import.meta.env.BASE_URL}assets/games/mini-ping-pong/`;

export interface RendererOptions {
  mode: GameMode;
  cameraPreset: CameraPreset;
  level: QualityLevel;
  reducedMotion: boolean;
  /** 0..1: how much the bounce cue is shown (AI mode). */
  cue: number;
}

const blobTexture = () => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.05, 40);
  private w = 1; private h = 1;
  private loader = new GLTFLoader();
  private texLoader = new THREE.TextureLoader();
  private disposables: { dispose: () => void }[] = [];
  private ballMesh!: THREE.Mesh;
  private ballQ = new THREE.Quaternion();
  private blob!: THREE.Mesh;
  private paddles: THREE.Object3D[] = [];
  private opponent: OpponentRig | null = null;
  private cue!: THREE.Mesh;
  private ripples: { m: THREE.Mesh; t: number }[] = [];
  private trail!: THREE.Line;
  private trailPts: THREE.Vector3[] = [];
  private key!: THREE.DirectionalLight;
  private camShake = 0;
  private camLook = new THREE.Vector3(0, TOP, -0.3);
  private camPos = new THREE.Vector3(0, 1.7, 3.1);
  private cueTimer = 0;
  private cueTarget: THREE.Vector3 | null = null;
  level: QualityLevel;
  onContextLost?: () => void;

  constructor(canvasHost: HTMLElement, private opts: RendererOptions) {
    this.level = opts.level;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x05070b);
    const el = this.renderer.domElement;
    el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;';
    el.setAttribute('aria-label', 'Mini Ping Pong table');
    el.setAttribute('role', 'img');
    el.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.onContextLost?.(); });
    canvasHost.appendChild(el);
    this.applyQuality(this.level);
  }

  applyQuality(level: QualityLevel) {
    this.level = level;
    const p = PRESETS[level];
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(Math.min(dpr, p.pixelRatioCap));
    this.renderer.shadowMap.enabled = p.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.key) {
      this.key.castShadow = p.shadows;
      if (p.shadows && this.key.shadow.mapSize.x !== p.shadowMap) {
        this.key.shadow.mapSize.set(p.shadowMap, p.shadowMap);
        this.key.shadow.map?.dispose(); this.key.shadow.map = null;
      }
    }
    if (this.trail) this.trail.visible = p.trail;
    this.setSize(this.w, this.h);
  }

  setSize(w: number, h: number) {
    this.w = Math.max(1, w); this.h = Math.max(1, h);
    this.renderer.setSize(this.w, this.h, false);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
  }

  private tex(url: string, srgb: boolean, aniso = 8): Promise<THREE.Texture> {
    return new Promise((res, rej) => this.texLoader.load(BASE + url, (t) => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = Math.min(aniso, this.renderer.capabilities.getMaxAnisotropy());
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      this.disposables.push(t); res(t);
    }, undefined, rej));
  }
  private glb(url: string): Promise<THREE.Group> { return new Promise((res, rej) => this.loader.load(BASE + url, (g) => res(g.scene), undefined, rej)); }

  /** Loads every asset; `onProgress(0..1)`. Throws on failure (caller shows a retry). */
  async load(onProgress: (p: number) => void): Promise<void> {
    const small = PRESETS[this.level].smallTextures;
    const sfx = small ? '-576' : '';
    const psfx = small ? '-512' : '';
    let done = 0; const total = 12;
    const tick = <T,>(p: Promise<T>) => p.then((v) => { done++; onProgress(done / total); return v; });

    const [hallG, tableG, paddleG, oppG, tColor, tNormal, tOrm, netA, hallBake, ballTex, wood, redC, redN, blkC, blkN] = await Promise.all([
      this.glb('models/hall.glb'), this.glb('models/table.glb'), this.glb('models/paddle.glb'),
      this.opts.mode === 'ai' ? this.glb('models/opponent.glb') : Promise.resolve(new THREE.Group()),
      tick(this.tex(`tex/table-top-color${sfx}.webp`, true)), tick(this.tex(`tex/table-top-normal${sfx}.webp`, false)), tick(this.tex(`tex/table-top-orm${sfx}.webp`, false)),
      tick(this.tex('tex/net-alpha.webp', true)), tick(this.tex('tex/hall-bake.webp', true, 4)), tick(this.tex('tex/ball-color.webp', true)),
      tick(this.tex(`tex/paddle-wood-color${psfx}.webp`, true)),
      tick(this.tex(`tex/paddle-red-color${psfx}.webp`, true)), tick(this.tex(`tex/paddle-red-normal${psfx}.webp`, false)),
      tick(this.tex(`tex/paddle-black-color${psfx}.webp`, true)), tick(this.tex(`tex/paddle-black-normal${psfx}.webp`, false)),
    ]);
    const env = await new Promise<THREE.DataTexture>((res, rej) => new RGBELoader().load(BASE + 'env/hall-512.hdr', res, undefined, rej));
    onProgress(1);

    // image-based lighting from the baked hall panorama
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    env.mapping = THREE.EquirectangularReflectionMapping;
    const envRT = pmrem.fromEquirectangular(env);
    this.scene.environment = envRT.texture; this.scene.environmentIntensity = 0.9;
    env.dispose(); pmrem.dispose(); this.disposables.push(envRT);

    // key light: soft top light matching the hall's ceiling panels (shadows only on Medium/High)
    this.key = new THREE.DirectionalLight(0xfff2e0, 1.9);
    this.key.position.set(0.8, 5, 1.2); this.key.target.position.set(0, 0.7, 0);
    const sc = this.key.shadow.camera; sc.left = -2; sc.right = 2; sc.top = 2.4; sc.bottom = -2.4; sc.near = 1; sc.far = 9;
    this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.01; this.key.shadow.radius = 4;
    this.scene.add(this.key, this.key.target);

    // ---- hall
    const hallMat = new THREE.MeshBasicMaterial({ map: hallBake, toneMapped: false, side: THREE.DoubleSide });
    hallBake.flipY = false; hallBake.needsUpdate = true;
    hallG.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = hallMat; });
    this.scene.add(hallG);

    // ---- table
    tColor.flipY = false; tNormal.flipY = false; tOrm.flipY = false;
    const top = new THREE.MeshStandardMaterial({ map: tColor, normalMap: tNormal, normalScale: new THREE.Vector2(0.12, 0.12), roughnessMap: tOrm, metalnessMap: tOrm, aoMap: tOrm, roughness: 1, metalness: 1, envMapIntensity: 0.8 });
    top.metalness = 1; // from the ORM blue channel (0)
    const body = new THREE.MeshStandardMaterial({ color: 0x0b2a4d, roughness: 0.55, metalness: 0.05 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.42, metalness: 0.85 });
    const tape = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 });
    netA.flipY = false;
    const netMat = new THREE.MeshStandardMaterial({ map: netA, alphaMap: netA, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9, color: 0x15171c });
    // alphaMap uses the green channel, the net texture stores alpha: derive from the colour map's alpha instead
    netMat.alphaMap = null;
    tableG.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      if (o.name === 'table_surface') m.material = top;
      else if (o.name === 'net_mesh') { m.material = netMat; m.castShadow = false; }
      else if (o.name.startsWith('net_tape')) m.material = tape;
      else if (o.name.startsWith('table_body')) m.material = body;
      else m.material = metal;
    });
    this.scene.add(tableG);

    // ---- paddles
    const woodM = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.6 });
    const redM = new THREE.MeshStandardMaterial({ map: redC, normalMap: redN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.5, envMapIntensity: 0.9 });
    const blkM = new THREE.MeshStandardMaterial({ map: blkC, normalMap: blkN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.5, envMapIntensity: 0.9 });
    [wood, redC, redN, blkC, blkN].forEach((t) => { t.flipY = false; });
    for (let i = 0; i < 2; i++) {
      const p = paddleG.clone(true);
      p.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        m.castShadow = true;
        m.material = o.name === 'paddle_rubber_red' ? redM : o.name === 'paddle_rubber_black' ? blkM : woodM;
      });
      const g = new THREE.Group(); g.add(p);
      this.scene.add(g); this.paddles.push(g);
    }

    // ---- ball + soft shadow + bounce cue + ripples + trail
    ballTex.flipY = true;
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), new THREE.MeshPhysicalMaterial({ map: ballTex, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25, envMapIntensity: 1.1 }));
    this.ballMesh.castShadow = true;
    if (this.opts.mode === 'local') this.ballMesh.scale.setScalar(1.7); // keep the ball readable from the overhead camera
    this.scene.add(this.ballMesh);
    const bt = blobTexture();
    this.disposables.push(bt);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, toneMapped: false }));
    this.blob.rotation.x = -Math.PI / 2; this.scene.add(this.blob);
    this.cue = new THREE.Mesh(new THREE.RingGeometry(0.035, 0.05, 40), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    this.cue.rotation.x = -Math.PI / 2; this.scene.add(this.cue);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.026, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2; m.visible = false; this.scene.add(m); this.ripples.push({ m, t: 9 });
    }
    const tg = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 14 }, () => new THREE.Vector3()));
    this.trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, toneMapped: false }));
    this.trail.frustumCulled = false; this.trail.visible = PRESETS[this.level].trail; this.scene.add(this.trail);
    this.disposables.push(tg);

    // ---- opponent
    if (this.opts.mode === 'ai') {
      const mats = {
        skin: new THREE.MeshStandardMaterial({ color: 0xc58c6b, roughness: 0.62 }),
        shirt: new THREE.MeshStandardMaterial({ color: 0xe8423c, roughness: 0.7 }),
        shorts: new THREE.MeshStandardMaterial({ color: 0x161b26, roughness: 0.75 }),
        shoes: new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.5 }),
        hair: new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 0.6 }),
      };
      this.disposables.push(...Object.values(mats));
      this.opponent = new OpponentRig(oppG, mats);
      this.scene.add(this.opponent.root);
    }
    this.disposables.push(top, body, metal, tape, netMat, woodM, redM, blkM, hallMat);
    this.applyQuality(this.level);
    this.updateCamera(0.016, null, true);
  }

  /** Short bounce ripple + camera punch. */
  impact(kind: 'bounce' | 'hit', x: number, y: number, z: number, strength: number) {
    if (kind === 'bounce') {
      const r = this.ripples.find((q) => q.t > 0.4) ?? this.ripples[0];
      r.t = 0; r.m.position.set(x, y + 0.001, z); r.m.visible = true;
    } else if (!this.opts.reducedMotion) this.camShake = Math.min(0.012, 0.0015 * strength);
  }

  private tmpM = new THREE.Matrix4();
  private tmpV = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private placePaddle(g: THREE.Object3D, px: number, py: number, pz: number, n: { x: number; y: number; z: number }, player = 0) {
    const [x, y, z] = this.tmpV;
    if (this.opts.mode === 'local') {
      // top-down view: lay the blade flat so it reads as a disc; handle points to the player's own end
      z.set(0, 1, 0); y.set(0, 0, player === 0 ? -1 : 1);
      g.scale.setScalar(1.2);
    } else {
      z.set(n.x, n.y, n.z).normalize();
      y.set(0, 1, 0).addScaledVector(z, -z.y).normalize();
    }
    x.crossVectors(y, z).normalize();
    this.tmpM.makeBasis(x, y, z);
    g.quaternion.setFromRotationMatrix(this.tmpM);
    g.position.set(px, py, pz);
  }

  private updateCamera(dt: number, sim: MatchSim | null, snap = false) {
    const cam = this.camera, aspect = this.w / this.h;
    if (this.opts.mode === 'local') {
      // straight-down perspective: fit the whole table + margin along its long axis; up vector follows orientation
      const H = 3.9;
      const D = H - TOP; // distance to the table plane
      const portrait = aspect < 1;
      const longNeed = 4.7, shortNeed = 2.15; // table + both players' standing spots
      const needV = portrait ? longNeed : shortNeed;       // vertical extent needed on screen
      const needH = portrait ? shortNeed : longNeed;       // horizontal extent needed
      const vis = Math.max(needV, needH / aspect);
      cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(vis / 2 / D));
      cam.up.set(portrait ? 0 : -1, 0, portrait ? -1 : 0);
      cam.position.set(0, H + TOP * 0, 0);
      cam.lookAt(0, TOP, 0);
      cam.updateProjectionMatrix();
      return;
    }
    // behind-the-player camera
    const preset = this.opts.cameraPreset;
    const bx = sim ? sim.engine.ball.p.x : 0;
    const by = sim ? sim.engine.ball.p.y : TOP;
    const bz = sim ? sim.engine.ball.p.z : 0;
    const follow = preset === 'dynamic' ? 0.45 : preset === 'wide' ? 0.12 : 0.22;
    const tx = bx * follow, tz = THREE.MathUtils.clamp(bz * 0.25 - 0.3, -0.8, 0.2);
    const portrait = aspect < 1;
    const dist = (preset === 'wide' ? 3.45 : 3.05) + (portrait ? 0.35 : 0);
    const height = preset === 'wide' ? 1.95 : 1.72;
    const target = new THREE.Vector3(tx, TOP + 0.02 + (preset === 'dynamic' ? Math.max(0, by - TOP) * 0.25 : 0), tz);
    const desired = new THREE.Vector3(bx * (preset === 'dynamic' ? 0.14 : 0.07), height, dist);
    const k = snap ? 1 : 1 - Math.exp(-dt * 3.2);
    this.camLook.lerp(target, k); this.camPos.lerp(desired, k);
    cam.up.set(0, 1, 0);
    cam.position.copy(this.camPos);
    if (this.camShake > 0.0003) {
      cam.position.x += (Math.random() - 0.5) * this.camShake; cam.position.y += (Math.random() - 0.5) * this.camShake;
      this.camShake *= Math.exp(-dt * 22);
    }
    cam.lookAt(this.camLook);
    // portrait phones need a wider vertical FOV so the whole table width stays visible
    const needHalfH = Math.atan(0.78 / (dist - 1.3));
    const base = preset === 'wide' ? 56 : 48;
    const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(needHalfH * 1.12) / aspect)), base, 92);
    cam.fov = Math.max(base, fov);
    cam.updateProjectionMatrix();
  }

  /** Project a screen point (css px inside the host) to the plane y = height. */
  screenToPlane(sx: number, sy: number, height: number, out = new THREE.Vector3()): THREE.Vector3 | null {
    const ndc = new THREE.Vector2((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -height);
    return ray.ray.intersectPlane(plane, out);
  }

  worldToScreen(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h };
  }

  render(sim: MatchSim, dt: number, timeScale = 1) {
    const a = sim.alpha;
    const e = sim.engine;
    const lerp = (p: number, q: number) => p + (q - p) * a;
    const bx = lerp(sim.prev.ball.x, e.ball.p.x), by = lerp(sim.prev.ball.y, e.ball.p.y), bz = lerp(sim.prev.ball.z, e.ball.p.z);
    this.ballMesh.position.set(bx, by, bz);
    // spin: integrate angular velocity into the ball orientation (visible via the ball's markers)
    const w = e.ball.w, wl = Math.hypot(w.x, w.y, w.z);
    if (wl > 1e-3) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(w.x / wl, w.y / wl, w.z / wl), Math.min(wl * dt * timeScale, 1.2));
      this.ballQ.premultiply(q).normalize();
      this.ballMesh.quaternion.copy(this.ballQ);
    }
    // ball blob shadow (table when above it, otherwise floor)
    const onTable = Math.abs(bx) < 0.7625 && Math.abs(bz) < 1.37 && by > TOP - 0.02;
    const gy = onTable ? TOP + 0.002 : 0.003;
    const hgt = Math.max(0, by - gy);
    this.blob.position.set(bx, gy, bz);
    const sz = 0.09 + hgt * 0.12;
    this.blob.scale.set(sz, sz, 1);
    (this.blob.material as THREE.MeshBasicMaterial).opacity = Math.max(0.0, 0.9 - hgt * 0.9);
    // paddles
    const pr = [sim.prev.p0, sim.prev.p1];
    for (let i = 0; i < 2; i++) {
      const P = e.paddles[i];
      this.placePaddle(this.paddles[i], lerp(pr[i].x, P.pos.x), lerp(pr[i].y, P.pos.y), lerp(pr[i].z, P.pos.z), P.n, i);
    }
    // in AI mode the local player's own paddle is drawn from the camera's point of view, the opponent has a body
    if (this.opponent) {
      const P = e.paddles[1];
      const g = this.paddles[1];
      const grip = new THREE.Vector3(0, -0.1, 0).applyQuaternion(g.quaternion).add(g.position);
      const swing = sim.players[1].swingPhase;
      this.opponent.update(dt, THREE.MathUtils.clamp(P.pos.x * 0.8, -1.1, 1.1), -2.55, grip, g.quaternion, bx, swing);
    } else if (this.opts.mode === 'ai') this.paddles[1].visible = true;
    // trail
    if (this.trail.visible) {
      this.trailPts.unshift(new THREE.Vector3(bx, by, bz));
      if (this.trailPts.length > 14) this.trailPts.pop();
      const pos = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
      const sp = Math.hypot(e.ball.v.x, e.ball.v.y, e.ball.v.z);
      for (let i = 0; i < 14; i++) { const p = this.trailPts[Math.min(i, this.trailPts.length - 1)]; pos.setXYZ(i, p.x, p.y, p.z); }
      pos.needsUpdate = true;
      (this.trail.material as THREE.LineBasicMaterial).opacity = Math.min(0.35, sp / 40);
    }
    // ripples
    for (const r of this.ripples) {
      if (r.t > 0.4) { r.m.visible = false; continue; }
      r.t += dt; const k = r.t / 0.4;
      r.m.scale.setScalar(1 + k * 3.2); (r.m.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - k);
    }
    // bounce cue for the human in AI mode (where the incoming ball will land on their half)
    if (this.opts.cue > 0) {
      this.cueTimer -= dt;
      if (this.cueTimer <= 0) {
        this.cueTimer = 0.12;
        this.cueTarget = null;
        if (sim.state === 'rally' || (sim.state === 'serve' && sim.tossed)) {
          if (sim.rules.lastHitter === 1 && !sim.rules.bouncedOpp) {
            const tr = predict(e.ball, 1.2);
            const t = tr.tables.find((q) => q.side === 0);
            if (t) this.cueTarget = new THREE.Vector3(tr.p[t.k].x, TOP + 0.003, tr.p[t.k].z);
          }
        }
      }
      const mat = this.cue.material as THREE.MeshBasicMaterial;
      if (this.cueTarget) { this.cue.position.copy(this.cueTarget); mat.opacity = 0.75 * this.opts.cue; this.cue.visible = true; }
      else { mat.opacity = Math.max(0, mat.opacity - dt * 5); this.cue.visible = mat.opacity > 0.01; }
    }
    this.updateCamera(dt, sim);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.domElement.remove();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
    });
    this.disposables.forEach((d) => d.dispose());
    this.disposables = [];
    this.key?.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
void NET_H;
