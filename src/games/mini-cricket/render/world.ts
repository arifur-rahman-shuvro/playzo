import * as THREE from 'three';
import { BOUNDARY, BAT_CREASE_Z, BOWL_CREASE_Z, PITCH_HALF, PITCH_W, STUMP_H, STUMP_R, STUMP_SPACING } from '../physics/constants';

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number], srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  t.anisotropy = 8;
  return t;
}
const rnd = (() => { let s = 12345; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();

export function grassTexture(): THREE.CanvasTexture {
  return canvasTex(512, 512, (g) => {
    const cols = ['#2f7a3a', '#3a8a45', '#2f7a3a', '#3a8a45'];
    for (let i = 0; i < 4; i++) { g.fillStyle = cols[i]; g.fillRect(i * 128, 0, 128, 512); }
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '20,70,25' : '90,160,80'},${0.05 + rnd() * 0.1})`; g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 2 + rnd() * 4); }
  }, [7.5, 7.5]);
}

export function pitchTexture(): THREE.CanvasTexture {
  return canvasTex(256, 2048, (g) => {
    g.fillStyle = '#b79a6a'; g.fillRect(0, 0, 256, 2048);
    for (let i = 0; i < 14000; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '120,90,55' : '215,190,140'},${0.05 + rnd() * 0.12})`; g.fillRect(rnd() * 256, rnd() * 2048, 1 + rnd() * 3, 1 + rnd() * 5); }
    const len = 23.2;
    // worn patches around the good-length areas at each end
    for (const zc of [-5.2, 5.2]) { const y = 1024 + (zc / len) * 2048; const gr = g.createRadialGradient(128, y, 4, 128, y, 150); gr.addColorStop(0, 'rgba(95,75,45,0.55)'); gr.addColorStop(1, 'rgba(95,75,45,0)'); g.fillStyle = gr; g.fillRect(0, y - 160, 256, 320); }
    g.fillStyle = '#f4f4f0';
    const Z = (z: number) => 1024 + (z / len) * 2048;
    const X = (x: number) => 128 + (x / PITCH_W) * 256;
    for (const z of [BAT_CREASE_Z, BOWL_CREASE_Z]) g.fillRect(0, Z(z) - 2, 256, 4); // popping creases
    for (const z of [PITCH_HALF, -PITCH_HALF]) g.fillRect(X(-1.32), Z(z) - 2, X(1.32) - X(-1.32), 4); // bowling creases
    for (const x of [-1.32, 1.32]) for (const [a, b] of [[-PITCH_HALF, BOWL_CREASE_Z], [BAT_CREASE_Z, PITCH_HALF]]) g.fillRect(X(x) - 2, Z(a), 4, Z(b) - Z(a) + (b > 0 ? 0 : 0)); // return creases
  });
}

export function ballTexture(): THREE.CanvasTexture {
  return canvasTex(256, 128, (g) => {
    g.fillStyle = '#b3141d'; g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(60,0,0,${rnd() * 0.12})`; g.fillRect(rnd() * 256, rnd() * 128, 2, 2); }
    g.fillStyle = '#e9e1cf'; g.fillRect(0, 62, 256, 4);
    for (let x = 0; x < 256; x += 6) { g.fillRect(x, 55, 2, 18); }
  });
}

function crowdTexture(): THREE.CanvasTexture {
  return canvasTex(512, 64, (g) => {
    g.fillStyle = '#1b1e29'; g.fillRect(0, 0, 512, 64);
    const cs = ['#7c6cf0', '#f0a020', '#e8e8ee', '#3d4357', '#c0392b', '#2a9d8f', '#a2a9bd'];
    for (let i = 0; i < 1500; i++) { g.fillStyle = cs[Math.floor(rnd() * cs.length)]; g.globalAlpha = 0.5 + rnd() * 0.5; g.fillRect(rnd() * 512, rnd() * 64, 2 + rnd() * 2, 3 + rnd() * 2); }
    g.globalAlpha = 1;
  }, [20, 1]);
}

export interface Wicket { group: THREE.Group; bails: THREE.Mesh[]; stumps: THREE.Mesh[]; vel: THREE.Vector3[]; home: THREE.Vector3[]; knocked: number }

export function buildWicket(z: number): Wicket {
  const group = new THREE.Group(); group.position.z = z;
  const wood = new THREE.MeshStandardMaterial({ color: 0xe6cf9b, roughness: 0.6 });
  const stumps: THREE.Mesh[] = [], bails: THREE.Mesh[] = [];
  for (let i = -1; i <= 1; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(STUMP_R, STUMP_R, STUMP_H, 10), wood);
    s.position.set(i * STUMP_SPACING, STUMP_H / 2, 0); s.castShadow = true; group.add(s); stumps.push(s);
  }
  for (const i of [-0.5, 0.5]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, STUMP_SPACING - 0.004, 6), new THREE.MeshStandardMaterial({ color: 0xf0e6c8, roughness: 0.5 }));
    b.rotation.z = Math.PI / 2; b.position.set(i * STUMP_SPACING, STUMP_H + 0.01, 0); b.castShadow = true; group.add(b); bails.push(b);
  }
  return { group, bails, stumps, vel: [new THREE.Vector3(), new THREE.Vector3()], home: bails.map((b) => b.position.clone()), knocked: -1 };
}

export function knockWicket(w: Wicket, dirZ: number) {
  if (w.knocked >= 0) return;
  w.knocked = 0;
  w.vel[0].set(-0.8, 2.6, dirZ * 2.2); w.vel[1].set(0.9, 2.9, dirZ * 2.6);
}
export function resetWicket(w: Wicket) {
  w.knocked = -1;
  w.bails.forEach((b, i) => { b.position.copy(w.home[i]); b.rotation.set(0, 0, Math.PI / 2); });
  w.stumps.forEach((s, i) => { s.rotation.set(0, 0, 0); s.position.set((i - 1) * STUMP_SPACING, STUMP_H / 2, 0); });
}
export function updateWicket(w: Wicket, dt: number, dirZ: number) {
  if (w.knocked < 0) return;
  w.knocked += dt;
  w.bails.forEach((b, i) => {
    const v = w.vel[i]; v.y -= 9.81 * dt; b.position.addScaledVector(v, dt);
    if (b.position.y < 0.02) { b.position.y = 0.02; v.set(v.x * 0.3, 0, v.z * 0.3); }
    b.rotation.x += dt * 9; b.rotation.y += dt * 4;
  });
  const t = Math.min(1, w.knocked * 4);
  w.stumps.forEach((s, i) => { s.rotation.x = dirZ * (0.3 + 0.9 * t) * (i === 1 ? 1.1 : 0.8); s.position.y = STUMP_H / 2 - 0.12 * t; s.position.z = dirZ * 0.15 * t; });
}

export interface World { scene: THREE.Scene; sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight; crowd: THREE.Mesh[]; pitchTex: THREE.CanvasTexture; disposables: { dispose(): void }[] }

export function buildWorld(shadows: boolean): World {
  const scene = new THREE.Scene();
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T): T => { disposables.push(o); return o; };
  // sky dome
  const skyTex = track(canvasTex(8, 256, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#0d1230'); gr.addColorStop(0.45, '#2b3a78'); gr.addColorStop(0.8, '#e08a55'); gr.addColorStop(1, '#f2c48a');
    g.fillStyle = gr; g.fillRect(0, 0, 8, 256);
  }));
  const sky = new THREE.Mesh(track(new THREE.SphereGeometry(600, 24, 16)), track(new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })));
  sky.rotation.y = 0; scene.add(sky);
  scene.fog = new THREE.FogExp2(0x8e9cc4, 0.0028);
  const hemi = new THREE.HemisphereLight(0xa9bcff, 0x3a5a2a, 1.05); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2bb, 2.6);
  sun.position.set(-34, 52, 24); sun.target.position.set(0, 0, 0);
  sun.castShadow = shadows;
  sun.shadow.camera.left = -26; sun.shadow.camera.right = 26; sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26; sun.shadow.camera.near = 10; sun.shadow.camera.far = 130;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // ground
  const gTex = track(grassTexture());
  const field = new THREE.Mesh(track(new THREE.CircleGeometry(78, 64)), track(new THREE.MeshStandardMaterial({ map: gTex, roughness: 1 })));
  field.rotation.x = -Math.PI / 2; field.receiveShadow = true; scene.add(field);
  const outer = new THREE.Mesh(track(new THREE.CircleGeometry(700, 32)), track(new THREE.MeshStandardMaterial({ color: 0x1f3b24, roughness: 1 })));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.05; scene.add(outer);
  const pitchTex = track(pitchTexture());
  const pitch = new THREE.Mesh(track(new THREE.PlaneGeometry(PITCH_W, 23.2)), track(new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.95 })));
  pitch.rotation.x = -Math.PI / 2; pitch.position.y = 0.006; pitch.receiveShadow = true; scene.add(pitch);
  // rope
  const rope = new THREE.Mesh(track(new THREE.TorusGeometry(BOUNDARY, 0.07, 6, 160)), track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })));
  rope.rotation.x = Math.PI / 2; rope.position.y = 0.07; scene.add(rope);
  // advertising boards (own colours, no brands)
  const boardMats = [0x7c6cf0, 0x1b1e29, 0xf0a020, 0x1b1e29].map((c) => track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, emissive: c, emissiveIntensity: 0.18 })));
  const N = 56;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(2 * Math.PI * 65 / N + 0.1, 0.9, 0.2)), boardMats[i % 4]);
    m.position.set(Math.sin(a) * 65, 0.45, Math.cos(a) * 65); m.rotation.y = a + Math.PI; scene.add(m);
  }
  // stands: 3 inclined crowd tiers + roof
  const crowd: THREE.Mesh[] = [];
  const cTex = track(crowdTexture());
  for (let k = 0; k < 3; k++) {
    const r0 = 68 + k * 7, r1 = r0 + 7, h = 6;
    const m = new THREE.Mesh(track(new THREE.CylinderGeometry(r1, r0, h, 72, 1, true)), track(new THREE.MeshStandardMaterial({ map: cTex, side: THREE.DoubleSide, roughness: 1, emissive: 0x181a26, emissiveIntensity: 0.3 })));
    m.position.y = 3 + k * 6; scene.add(m); crowd.push(m);
  }
  const roof = new THREE.Mesh(track(new THREE.CylinderGeometry(96, 88, 1.2, 72, 1, true)), track(new THREE.MeshStandardMaterial({ color: 0x252a38, side: THREE.DoubleSide, roughness: 0.8 })));
  roof.position.y = 20; scene.add(roof);
  // floodlights
  const glowTex = track(canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 1, 32, 32, 32); gr.addColorStop(0, 'rgba(255,248,220,1)'); gr.addColorStop(0.3, 'rgba(255,240,200,0.5)'); gr.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.5;
    const x = Math.sin(a) * 100, z = Math.cos(a) * 100;
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.6, 1, 46, 8)), track(new THREE.MeshStandardMaterial({ color: 0x555a66 })));
    pole.position.set(x, 23, z); scene.add(pole);
    const head = new THREE.Mesh(track(new THREE.BoxGeometry(9, 5, 1)), track(new THREE.MeshBasicMaterial({ color: 0xfff6dc, fog: false })));
    head.position.set(x, 47, z); head.lookAt(0, 20, 0); scene.add(head);
    const glow = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
    glow.scale.set(40, 40, 1); glow.position.set(x * 0.98, 47, z * 0.98); scene.add(glow);
  }
  return { scene, sun, hemi, crowd, pitchTex, disposables };
}
