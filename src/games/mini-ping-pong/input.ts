import * as THREE from 'three';
import { TOP } from './physics/constants';
import type { MatchSim } from './physics/sim';
import type { StrokeType } from './physics/stroke';
import type { GameRenderer } from './render/GameRenderer';

const REST_Y = TOP + 0.2;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export interface InputOptions {
  mode: 'ai' | 'local';
  /** Execution error scale for human strokes (0 = perfect). */
  humanErr: number;
  onActivity?: () => void;
  onSwing?: (p: 0 | 1, type: StrokeType) => void;
}

interface Sample { t: number; x: number; z: number }

/** Mouse / keyboard / multi-touch. Touch pointers are bound to a player by the table half they first touch. */
export class InputManager {
  private owners = new Map<number, 0 | 1>();
  private samples: [Sample[], Sample[]] = [[], []];
  private keys = new Set<string>();
  private down = new Map<number, number>(); // pointerId -> time
  private disposed = false;
  enabled = true;
  private cleanup: (() => void)[] = [];

  constructor(private host: HTMLElement, private r: GameRenderer, private sim: MatchSim, private o: InputOptions) {
    const on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void, el: HTMLElement = host) => {
      el.addEventListener(t, f as EventListener, { passive: false });
      this.cleanup.push(() => el.removeEventListener(t, f as EventListener));
    };
    on('pointerdown', (e) => this.pointerDown(e));
    on('pointermove', (e) => this.pointerMove(e));
    on('pointerup', (e) => this.pointerUp(e));
    on('pointercancel', (e) => this.pointerUp(e));
    on('contextmenu', (e) => e.preventDefault());
    const kd = (e: KeyboardEvent) => this.keyDown(e);
    const ku = (e: KeyboardEvent) => { this.keys.delete(e.code); };
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    this.cleanup.push(() => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); });
    const blur = () => this.keys.clear();
    window.addEventListener('blur', blur); this.cleanup.push(() => window.removeEventListener('blur', blur));
  }

  private rect() { return this.host.getBoundingClientRect(); }
  /** Where the pointer points to, at the height the bat should be at (the ball's height while it is incoming), so putting the cursor on the ball puts the bat on the ball. */
  private ground(e: PointerEvent, owner: 0 | 1 = 0): THREE.Vector3 | null {
    const rc = this.rect();
    const sx = e.clientX - rc.left, sy = e.clientY - rc.top;
    this.screen.set(e.pointerId, { x: sx, y: sy });
    return this.r.screenToPlane(sx, sy, this.sim.players[owner].target.y || REST_Y);
  }
  private screen = new Map<number, { x: number; y: number }>();
  private zoneOf(p: THREE.Vector3): 0 | 1 { return p.z >= 0 ? 0 : 1; }

  private pointerDown(e: PointerEvent) {
    if (!this.enabled) return;
    e.preventDefault();
    try { this.host.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const g0 = this.ground(e); if (!g0) return;
    let g = g0;
    this.o.onActivity?.();
    let owner: 0 | 1 = 0;
    let push = e.button === 2 || e.shiftKey;
    if (this.o.mode === 'local') {
      owner = this.zoneOf(g);
      // a second finger inside the same half = push
      if (e.pointerType === 'touch' && [...this.owners.values()].includes(owner)) push = true;
    }
    else if (this.owners.size > 0 && e.pointerType === 'touch') { push = true; owner = 0; } // second finger = push
    if (!this.owners.has(e.pointerId) && !(push && e.pointerType === 'touch' && this.owners.size > 0 && [...this.owners.values()].includes(owner))) this.owners.set(e.pointerId, owner);
    owner = this.owners.get(e.pointerId) ?? owner;
    g = this.ground(e, owner) ?? g0;
    this.down.set(e.pointerId, performance.now());
    this.track(owner, g);
    this.sim.setTarget(owner, g.x, g.z);
    this.swing(owner, push ? 'push' : 'drive');
  }
  private pointerMove(e: PointerEvent) {
    if (!this.enabled) return;
    const owner = this.owners.get(e.pointerId);
    if (owner === undefined && !(e.pointerType === 'mouse')) return;
    const g0 = this.ground(e); if (!g0) return;
    const p = owner ?? (this.o.mode === 'local' ? this.zoneOf(g0) : 0);
    const g = this.ground(e, p) ?? g0;
    this.track(p, g);
    this.sim.setTarget(p, g.x, g.z);
    this.sim.players[p].hint = this.aimFor(p);
  }
  private pointerUp(e: PointerEvent) {
    this.owners.delete(e.pointerId); this.down.delete(e.pointerId); this.screen.delete(e.pointerId);
    try { this.host.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  }

  private track(p: 0 | 1, g: THREE.Vector3) {
    const s = this.samples[p]; const t = performance.now();
    s.push({ t, x: g.x, z: g.z });
    while (s.length > 2 && t - s[0].t > 160) s.shift();
  }

  /** Aim + power from the pointer's recent motion (or held keys). */
  private aimFor(p: 0 | 1, keyX = 0): { x: number; z: number; maxSpeed: number; side: number } {
    const s = this.samples[p];
    let vx = 0, vz = 0;
    if (s.length >= 2) {
      const a = s[0], b = s[s.length - 1]; const dt = Math.max(0.03, (b.t - a.t) / 1000);
      vx = (b.x - a.x) / dt; vz = (b.z - a.z) / dt;
    }
    const opp = this.sim.paddle(p === 0 ? 1 : 0).pos.x;
    let x = clamp(vx * 0.3, -0.65, 0.65);
    if (keyX) x = keyX * 0.5;
    if (Math.abs(x) < 0.08) x = -Math.sign(opp || 1) * 0.28; // no direction given: play away from the opponent
    const dir = p === 0 ? -1 : 1;
    const fwd = Math.max(0, vz * dir);
    const power = clamp(0.5 + fwd * 0.1, 0.3, 1);
    // moving the pointer sideways while swinging puts sidespin on the ball
    const side = keyX ? keyX * 0.6 : clamp(vx / 2.2, -1, 1);
    return { x, z: dir * (0.6 + 0.4 * power), maxSpeed: 7 + 6 * power, side: Math.abs(side) < 0.3 ? 0 : side };
  }

  private swing(p: 0 | 1, type: StrokeType, keyX = 0) {
    const sim = this.sim;
    if (sim.state === 'pointPause' || sim.state === 'gameBreak' || sim.state === 'matchOver') return;
    const aim = this.aimFor(p, keyX);
    if (sim.state === 'serve' && sim.rules.server === p) {
      if (!sim.tossed) { sim.toss(p); return; }
      const d = p === 0 ? -1 : 1;
      sim.requestSwing(p, 'serve', { x: aim.x * 0.8, z: d * (0.5 + 0.3 * (aim.maxSpeed - 7) / 6), maxSpeed: 6 }, this.o.humanErr, 1.0);
      this.o.onSwing?.(p, 'serve');
      return;
    }
    if (sim.state === 'serve' && sim.rules.stage === 'toss') return; // receiver can't swing before the serve is hit
    sim.requestSwing(p, type, aim, this.o.humanErr, 0.6);
    this.o.onSwing?.(p, type);
  }

  private keyDown(e: KeyboardEvent) {
    if (!this.enabled || e.repeat) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    const c = e.code;
    const local = this.o.mode === 'local';
    const p0Swing = c === 'Space' || (!local && c === 'Enter');
    const p0Push = c === 'KeyQ' || (local ? false : c === 'KeyE') || ((p0Swing) && e.shiftKey);
    const p1Swing = local && c === 'Enter';
    const p1Push = local && (c === 'Period' || c === 'ShiftRight');
    const used = ['Space', 'Enter', 'KeyQ', 'KeyE', 'Period', 'ShiftRight', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'];
    if (used.includes(c)) e.preventDefault();
    if (used.includes(c)) this.o.onActivity?.();
    this.keys.add(c);
    const kx0 = (this.keys.has('KeyA') ? -1 : 0) + (this.keys.has('KeyD') ? 1 : 0) || (!local ? (this.keys.has('ArrowLeft') ? -1 : 0) + (this.keys.has('ArrowRight') ? 1 : 0) : 0);
    const kx1 = (this.keys.has('ArrowLeft') ? -1 : 0) + (this.keys.has('ArrowRight') ? 1 : 0);
    if (p0Swing || p0Push) this.swing(0, p0Push ? 'push' : 'drive', this.screenToWorldX(kx0));
    if (p1Swing || p1Push) this.swing(1, p1Push ? 'push' : 'drive', this.screenToWorldX(kx1));
  }

  /** Screen-left/right as a world-x aim sign (top-down landscape puts the table width on the screen's vertical axis). */
  private screenToWorldX(k: number): number { return k; }

  private screenDirs() {
    const cam = this.r.camera;
    const m = cam.matrixWorld.elements;
    const right = new THREE.Vector2(m[0], m[2]);
    let up = new THREE.Vector2(-m[8], -m[10]); // camera forward on the ground
    if (up.length() < 0.35) up = new THREE.Vector2(m[4], m[6]);
    right.normalize(); up.normalize();
    return { right, up };
  }

  /** Call every frame: keyboard movement. */
  update(dt: number) {
    if (!this.enabled) return;
    // the camera and the ball height move: keep the bat under the (stationary) cursor
    for (const [id, sc] of this.screen) {
      const owner = this.owners.get(id) ?? (this.o.mode === 'local' ? undefined : 0);
      if (owner === undefined) continue;
      const g = this.r.screenToPlane(sc.x, sc.y, this.sim.players[owner].target.y || REST_Y);
      if (g) this.sim.setTarget(owner, g.x, g.z);
    }
    if (this.keys.size === 0) return;
    const { right, up } = this.screenDirs();
    const local = this.o.mode === 'local';
    const move = (p: 0 | 1, l: string[], r2: string[], u: string[], d: string[]) => {
      const sx = (r2.some((k) => this.keys.has(k)) ? 1 : 0) - (l.some((k) => this.keys.has(k)) ? 1 : 0);
      const sy = (u.some((k) => this.keys.has(k)) ? 1 : 0) - (d.some((k) => this.keys.has(k)) ? 1 : 0);
      if (!sx && !sy) return;
      const T = this.sim.players[p].target;
      const sp = 2.4 * dt;
      this.sim.setTarget(p, T.x + (right.x * sx + up.x * sy) * sp, T.z + (right.y * sx + up.y * sy) * sp);
    };
    if (local) {
      move(0, ['KeyA'], ['KeyD'], ['KeyW'], ['KeyS']);
      move(1, ['ArrowLeft'], ['ArrowRight'], ['ArrowUp'], ['ArrowDown']);
    } else {
      move(0, ['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight'], ['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']);
    }
  }

  /** On-screen push button for single-finger touch play. */
  push(p: 0 | 1 = 0) { this.swing(p, 'push'); }
  drive(p: 0 | 1 = 0) { this.swing(p, 'drive'); }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.cleanup.forEach((f) => f());
    this.cleanup = [];
  }
}
