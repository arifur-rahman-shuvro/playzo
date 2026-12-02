import {
  BALL_I, BALL_M, BALL_R, BOUNDARY, CL_MAX, DRAG_K, GRASS_E, GRASS_MU, GRAVITY, MAGNUS_K, PITCH_E, PITCH_MU, PITCH_HALF,
  PITCH_W, PITCH_Z, ROLL_DECEL, S0, STUMP_H, STUMP_R, STUMP_SPACING, SWING_A,
} from './constants';

export interface V3 { x: number; y: number; z: number }
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export interface Ball { p: V3; v: V3; w: V3 }

export type PhysEvent =
  | { type: 'bounce'; surface: 'pitch' | 'grass'; speed: number; x: number; z: number; n: number; t: number }
  | { type: 'stumps'; end: 0 | 1; speed: number; t: number }
  | { type: 'pad'; speed: number; x: number; y: number; z: number; v: V3; t: number }
  | { type: 'rope'; full: boolean; t: number };

export interface PadState { x: number; z: number; on: boolean }

/** Ball flight, ground, stumps and pads. Pure maths, no rendering. */
export class Engine {
  ball: Ball = { p: v3(0, 1, 0), v: v3(), w: v3() };
  /** −1..1: lateral swing force until the first bounce (new-ball seam/shine). */
  swing = 0;
  /** Bounces since the last `resetFlight()` (release or bat contact). */
  bounces = 0;
  time = 0;
  events: PhysEvent[] = [];
  stopped = false;
  broken: [boolean, boolean] = [false, false];
  pad: PadState = { x: 0, z: 0, on: false };
  private padHit = false;
  private ropeFired = false;

  resetFlight() { this.bounces = 0; this.stopped = false; this.padHit = false; this.ropeFired = false; }

  clone(): Engine {
    const e = new Engine();
    e.ball = { p: { ...this.ball.p }, v: { ...this.ball.v }, w: { ...this.ball.w } };
    e.swing = this.swing; e.bounces = this.bounces; e.time = this.time; e.stopped = this.stopped;
    e.broken = [...this.broken] as [boolean, boolean]; e.pad = { ...this.pad };
    e.padHit = this.padHit; e.ropeFired = this.ropeFired;
    return e;
  }

  private accel(out: V3) {
    const { v, w } = this.ball;
    const sp = Math.hypot(v.x, v.y, v.z);
    let ax = 0, ay = -GRAVITY, az = 0;
    if (sp > 1e-6) {
      ax -= DRAG_K * sp * v.x; ay -= DRAG_K * sp * v.y; az -= DRAG_K * sp * v.z;
      const ws = Math.hypot(w.x, w.y, w.z);
      if (ws > 1e-3) {
        const S = (BALL_R * ws) / sp;
        const cl = (CL_MAX * S) / (S + S0);
        const wx = w.x / ws, wy = w.y / ws, wz = w.z / ws, vx = v.x / sp, vy = v.y / sp, vz = v.z / sp;
        const k = MAGNUS_K * cl * sp * sp;
        ax += k * (wy * vz - wz * vy); ay += k * (wz * vx - wx * vz); az += k * (wx * vy - wy * vx);
      }
      if (this.swing !== 0 && this.bounces === 0) ax += this.swing * SWING_A * (sp / 35) * (sp / 35);
    }
    out.x = ax; out.y = ay; out.z = az;
  }

  /** Contact impulse with a fixed surface (normal up): restitution + Coulomb/stick friction on the slip velocity. */
  private groundContact(e: number, mu: number): number {
    const b = this.ball;
    if (b.v.y >= 0) return 0;
    const dvn = -(1 + e) * b.v.y;
    b.v.y += dvn;
    const jn = dvn * BALL_M;
    // contact point is straight below the centre: r = (0,-R,0); v_c = v + w x r
    const cx = b.v.x + (b.w.y * 0 - b.w.z * -BALL_R);
    const cz = b.v.z + (b.w.x * -BALL_R - b.w.y * 0);
    const tl = Math.hypot(cx, cz);
    if (tl > 1e-7) {
      const ux = cx / tl, uz = cz / tl;
      const jt = Math.min((tl * BALL_M) / 3.5, mu * jn);
      b.v.x -= (jt / BALL_M) * ux; b.v.z -= (jt / BALL_M) * uz;
      const f = (BALL_R * jt) / BALL_I; // angular impulse = r x (-jt u) with r = (0,-R,0)
      b.w.x += f * uz; b.w.z -= f * ux;
    }
    return jn;
  }

  step(dt: number): void {
    const b = this.ball;
    if (this.stopped) { this.time += dt; return; }
    const a = v3();
    this.accel(a);
    const vx1 = b.v.x + a.x * dt, vy1 = b.v.y + a.y * dt, vz1 = b.v.z + a.z * dt;
    let dx = 0.5 * (b.v.x + vx1) * dt, dy = 0.5 * (b.v.y + vy1) * dt, dz = 0.5 * (b.v.z + vz1) * dt;
    b.v.x = vx1; b.v.y = vy1; b.v.z = vz1;
    let p0x = b.p.x, p0y = b.p.y, p0z = b.p.z;
    let consumed = 0, remaining = 1;
    for (let iter = 0; iter < 4; iter++) {
      const p1x = p0x + dx * remaining, p1y = p0y + dy * remaining, p1z = p0z + dz * remaining;
      let bestT = 2; let kind = ''; let which = 0;
      // ground
      if (b.v.y < 0 && p0y >= BALL_R && p1y < BALL_R) {
        const t = (p0y - BALL_R) / (p0y - p1y);
        if (t < bestT) { bestT = t; kind = 'ground'; }
      }
      // stumps (two sets of three)
      for (let end = 0; end < 2; end++) {
        if (this.broken[end]) continue;
        const cz = end === 0 ? -PITCH_HALF : PITCH_HALF;
        if (Math.min(p0z, p1z) > cz + STUMP_R + BALL_R + 0.01 || Math.max(p0z, p1z) < cz - STUMP_R - BALL_R - 0.01) continue;
        for (let k = -1; k <= 1; k++) {
          const t = segCircle(p0x, p0z, p1x, p1z, k * STUMP_SPACING, cz, STUMP_R + BALL_R);
          if (t >= 0 && t < bestT) {
            const y = p0y + (p1y - p0y) * t;
            if (y < STUMP_H + BALL_R * 0.4 && y > -BALL_R) { bestT = t; kind = 'stumps'; which = end; }
          }
        }
      }
      // pad (front of the batter's legs)
      if (this.pad.on && !this.padHit && b.v.z > 0) {
        const zf = this.pad.z - 0.17;
        if (p0z <= zf - BALL_R && p1z > zf - BALL_R) {
          const t = (zf - BALL_R - p0z) / (p1z - p0z);
          const x = p0x + (p1x - p0x) * t, y = p0y + (p1y - p0y) * t;
          if (Math.abs(x - this.pad.x) < 0.2 + BALL_R && y > 0.02 && y < 0.62 && t < bestT) { bestT = t; kind = 'pad'; }
        }
      }
      if (kind === '') { p0x = p1x; p0y = p1y; p0z = p1z; break; }
      p0x += (p1x - p0x) * bestT; p0y += (p1y - p0y) * bestT; p0z += (p1z - p0z) * bestT;
      const tAbs = this.time + (consumed + remaining * bestT) * dt;
      const speedIn = Math.hypot(b.v.x, b.v.y, b.v.z);
      if (kind === 'ground') {
        p0y = BALL_R;
        const onPitch = Math.abs(p0x) <= PITCH_W / 2 && Math.abs(p0z) <= PITCH_Z;
        if (-b.v.y < 1.2) {
          // rolling: no more bounces
          b.v.y = 0;
        } else {
          this.groundContact(onPitch ? PITCH_E : GRASS_E, onPitch ? PITCH_MU : GRASS_MU);
          this.bounces++;
          this.events.push({ type: 'bounce', surface: onPitch ? 'pitch' : 'grass', speed: speedIn, x: p0x, z: p0z, n: this.bounces, t: tAbs });
        }
      } else if (kind === 'stumps') {
        this.broken[which as 0 | 1] = true;
        this.events.push({ type: 'stumps', end: which as 0 | 1, speed: speedIn, t: tAbs });
        b.v.x *= 0.4; b.v.y = Math.abs(b.v.y) * 0.3 + 1.2; b.v.z *= 0.35;
      } else if (kind === 'pad') {
        this.padHit = true;
        this.events.push({ type: 'pad', speed: speedIn, x: p0x, y: p0y, z: p0z, v: { ...b.v }, t: tAbs });
        b.v.z = -Math.abs(b.v.z) * 0.22; b.v.x *= 0.4; b.v.y = Math.abs(b.v.y) * 0.3 + 0.6;
        b.w.x *= 0.3; b.w.y *= 0.3; b.w.z *= 0.3;
      }
      dx = b.v.x * dt; dy = b.v.y * dt; dz = b.v.z * dt;
      consumed += remaining * bestT; remaining *= 1 - bestT;
      if (remaining < 1e-6) break;
    }
    b.p.x = p0x; b.p.y = p0y; b.p.z = p0z;
    // rolling on the grass / pitch: constant deceleration while the ball sits on the ground
    if (b.p.y <= BALL_R + 1e-4 && Math.abs(b.v.y) < 1e-3) {
      b.p.y = BALL_R; b.v.y = 0;
      const hs = Math.hypot(b.v.x, b.v.z);
      const onPitch = Math.abs(b.p.x) <= PITCH_W / 2 && Math.abs(b.p.z) <= PITCH_Z;
      const dec = (onPitch ? ROLL_DECEL * 0.7 : ROLL_DECEL) * dt;
      if (hs <= dec) { b.v.x = 0; b.v.z = 0; this.stopped = true; } else { b.v.x -= (b.v.x / hs) * dec; b.v.z -= (b.v.z / hs) * dec; }
      const wd = Math.max(0, 1 - 1.2 * dt);
      b.w.x *= wd; b.w.y *= wd; b.w.z *= wd;
    }
    if (!this.ropeFired && Math.hypot(b.p.x, b.p.z) >= BOUNDARY) {
      this.ropeFired = true;
      this.events.push({ type: 'rope', full: this.bounces === 0, t: this.time + dt });
    }
    this.time += dt;
  }
}

/** Earliest t in [0,1] at which the segment p0→p1 enters the circle (cx,cz,r) in the XZ plane, or −1. */
export function segCircle(x0: number, z0: number, x1: number, z1: number, cx: number, cz: number, r: number): number {
  const dx = x1 - x0, dz = z1 - z0;
  const fx = x0 - cx, fz = z0 - cz;
  const a = dx * dx + dz * dz;
  const c = fx * fx + fz * fz - r * r;
  if (c <= 0) return 0; // already inside
  if (a < 1e-12) return -1;
  const bq = fx * dx + fz * dz;
  const disc = bq * bq - a * c;
  if (disc < 0) return -1;
  const t = (-bq - Math.sqrt(disc)) / a;
  return t >= 0 && t <= 1 ? t : -1;
}
