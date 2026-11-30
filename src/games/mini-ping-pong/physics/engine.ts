import {
  BALL_I, BALL_M, BALL_R, CD, CL_MAX, DRAG_K, FLOOR_E, FLOOR_MU, GRAVITY, MAGNUS_K, NET_H, NET_HALF_W,
  PADDLE_E, PADDLE_MU, PADDLE_RADIUS, S0, TABLE_E, TABLE_L, TABLE_MU, TABLE_W, TOP, sideOfZ,
} from './constants';

export interface V3 { x: number; y: number; z: number }
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });

export interface Ball { p: V3; v: V3; w: V3 }
export interface PaddleState {
  /** Only the front face (the side `n` points to) hits the ball; a ball behind the blade passes (and the back of the blade never hits). */
  oneSided?: boolean;
  /** Centre of the blade at the START of the step. */
  pos: V3;
  /** Linear velocity of the blade (m/s). */
  vel: V3;
  /** Unit face normal (either face can hit). */
  n: V3;
  radius: number;
  active: boolean;
}
export type PhysEvent =
  | { type: 'table'; side: 0 | 1; speed: number; x: number; z: number; t: number }
  | { type: 'paddle'; player: 0 | 1; speed: number; offCentre: number; t: number }
  | { type: 'net'; speed: number; t: number }
  | { type: 'netcord'; speed: number; t: number }
  | { type: 'floor'; speed: number; t: number };

export const newPaddle = (n: V3 = v3(0, 0, -1)): PaddleState => ({ pos: v3(0, -10, 0), vel: v3(), n, radius: PADDLE_RADIUS, active: false });

export class Engine {
  ball: Ball = { p: v3(0, 1, 0), v: v3(), w: v3() };
  paddles: [PaddleState, PaddleState] = [newPaddle(), newPaddle()];
  events: PhysEvent[] = [];
  time = 0;
  /** Disable to ignore the net entirely (used by some tests). */
  netEnabled = true;

  /** Acceleration of the ball for the given velocity/spin: gravity + quadratic drag + Magnus lift. */
  private accel(v: V3, w: V3, out: V3) {
    const sp = Math.hypot(v.x, v.y, v.z);
    let ax = 0, ay = -GRAVITY, az = 0;
    if (sp > 1e-6) {
      ax -= DRAG_K * sp * v.x; ay -= DRAG_K * sp * v.y; az -= DRAG_K * sp * v.z;
      const ws = Math.hypot(w.x, w.y, w.z);
      if (ws > 1e-3) {
        const S = (BALL_R * ws) / sp;
        const cl = (CL_MAX * S) / (S + S0);
        // direction: unit(w) x unit(v)
        const wx = w.x / ws, wy = w.y / ws, wz = w.z / ws, vx = v.x / sp, vy = v.y / sp, vz = v.z / sp;
        const k = MAGNUS_K * cl * sp * sp;
        ax += k * (wy * vz - wz * vy); ay += k * (wz * vx - wx * vz); az += k * (wx * vy - wy * vx);
      }
    }
    out.x = ax; out.y = ay; out.z = az;
  }

  /** Unified contact impulse: normal restitution + Coulomb/stick friction acting on the slip at the contact point. */
  private contact(nx: number, ny: number, nz: number, vsx: number, vsy: number, vsz: number, e: number, mu: number): number {
    const b = this.ball;
    const rx = -BALL_R * nx, ry = -BALL_R * ny, rz = -BALL_R * nz;
    const cx = b.v.x + (b.w.y * rz - b.w.z * ry) - vsx;
    const cy = b.v.y + (b.w.z * rx - b.w.x * rz) - vsy;
    const cz = b.v.z + (b.w.x * ry - b.w.y * rx) - vsz;
    const un = cx * nx + cy * ny + cz * nz;
    if (un >= 0) return 0;
    // relative normal velocity of the ball centre decides the bounce (surface may move)
    const vn = (b.v.x - vsx) * nx + (b.v.y - vsy) * ny + (b.v.z - vsz) * nz;
    const dvn = -(1 + e) * Math.min(vn, un);
    b.v.x += dvn * nx; b.v.y += dvn * ny; b.v.z += dvn * nz;
    const jn = dvn * BALL_M;
    const tx = cx - un * nx, ty = cy - un * ny, tz = cz - un * nz;
    const tl = Math.hypot(tx, ty, tz);
    if (tl > 1e-7) {
      const ux = tx / tl, uy = ty / tl, uz = tz / tl;
      const jt = Math.min((tl * BALL_M) / 2.5, mu * jn);
      b.v.x -= (jt / BALL_M) * ux; b.v.y -= (jt / BALL_M) * uy; b.v.z -= (jt / BALL_M) * uz;
      const f = (BALL_R * jt) / BALL_I;
      b.w.x += f * (ny * uz - nz * uy); b.w.y += f * (nz * ux - nx * uz); b.w.z += f * (nx * uy - ny * ux);
    }
    return jn;
  }

  step(dt: number): void {
    const b = this.ball;
    const a = v3();
    this.accel(b.v, b.w, a);
    const vx1 = b.v.x + a.x * dt, vy1 = b.v.y + a.y * dt, vz1 = b.v.z + a.z * dt;
    // Remaining-time sweep: move, find the earliest contact in the segment, resolve, continue.
    let remaining = 1;
    let sx = b.v.x, sy = b.v.y, sz = b.v.z;
    // segment displacement over the full step (trapezoid)
    let dx = 0.5 * (sx + vx1) * dt, dy = 0.5 * (sy + vy1) * dt, dz = 0.5 * (sz + vz1) * dt;
    b.v.x = vx1; b.v.y = vy1; b.v.z = vz1;
    let p0x = b.p.x, p0y = b.p.y, p0z = b.p.z;
    let frac0 = 0; // fraction of the whole step already consumed (paddle positions use it)
    for (let iter = 0; iter < 4; iter++) {
      const p1x = p0x + dx * remaining, p1y = p0y + dy * remaining, p1z = p0z + dz * remaining;
      let bestT = 2, kind = '', which = 0, sgn = 1, px = 0, pz = 0;
      // --- table top
      if (b.v.y < 0 && p0y >= TOP + BALL_R && p1y < TOP + BALL_R) {
        const t = (p0y - (TOP + BALL_R)) / (p0y - p1y);
        const x = p0x + (p1x - p0x) * t, z = p0z + (p1z - p0z) * t;
        if (Math.abs(x) <= TABLE_W / 2 && Math.abs(z) <= TABLE_L / 2 && t < bestT) { bestT = t; kind = 'table'; px = x; pz = z; }
      }
      // --- net
      if (this.netEnabled) {
        const za = p0z, zb = p1z;
        for (const s of [1, -1]) {
          if (s * za > BALL_R && s * zb <= BALL_R) {
            const t = (s * za - BALL_R) / (s * za - s * zb);
            const x = p0x + (p1x - p0x) * t, y = p0y + (p1y - p0y) * t;
            if (Math.abs(x) <= NET_HALF_W && y < TOP + NET_H + 0.6 * BALL_R && t < bestT) { bestT = t; kind = 'net'; sgn = s; px = x; pz = y; }
          }
        }
      }
      // --- floor
      if (b.v.y < 0 && p0y >= BALL_R && p1y < BALL_R) {
        const t = (p0y - BALL_R) / (p0y - p1y);
        if (t < bestT) { bestT = t; kind = 'floor'; }
      }
      // --- paddles (relative motion in the blade frame)
      for (let i = 0; i < 2; i++) {
        const P = this.paddles[i];
        if (!P.active) continue;
        const T0 = frac0 * dt, T1 = (frac0 + remaining) * dt;
        const q0x = P.pos.x + P.vel.x * T0, q0y = P.pos.y + P.vel.y * T0, q0z = P.pos.z + P.vel.z * T0;
        const q1x = P.pos.x + P.vel.x * T1, q1y = P.pos.y + P.vel.y * T1, q1z = P.pos.z + P.vel.z * T1;
        const d0 = (p0x - q0x) * P.n.x + (p0y - q0y) * P.n.y + (p0z - q0z) * P.n.z;
        const d1 = (p1x - q1x) * P.n.x + (p1y - q1y) * P.n.y + (p1z - q1z) * P.n.z;
        if (P.oneSided && d0 < 0) continue;
        const s = d0 >= 0 ? 1 : -1;
        let t = -1;
        if (s * d0 >= BALL_R && s * d1 < BALL_R) t = (s * d0 - BALL_R) / (s * d0 - s * d1);
        else if (s * d0 < BALL_R && s * d1 < s * d0) t = 0; // already touching and closing
        if (t < 0 || t >= bestT) continue;
        const rx = p0x + (p1x - p0x) * t - (q0x + (q1x - q0x) * t);
        const ry = p0y + (p1y - p0y) * t - (q0y + (q1y - q0y) * t);
        const rz = p0z + (p1z - p0z) * t - (q0z + (q1z - q0z) * t);
        const dn = rx * P.n.x + ry * P.n.y + rz * P.n.z;
        const ox = rx - dn * P.n.x, oy = ry - dn * P.n.y, oz = rz - dn * P.n.z;
        const off = Math.hypot(ox, oy, oz);
        if (off > P.radius + 0.004) continue;
        bestT = t; kind = 'paddle'; which = i; sgn = s; px = off / P.radius;
      }
      if (kind === '') { p0x = p1x; p0y = p1y; p0z = p1z; break; }
      // advance to contact
      const cxp = p0x + (p1x - p0x) * bestT, cyp = p0y + (p1y - p0y) * bestT, czp = p0z + (p1z - p0z) * bestT;
      p0x = cxp; p0y = cyp; p0z = czp;
      const tAbs = this.time + (frac0 + remaining * bestT) * dt;
      const speedIn = Math.hypot(b.v.x, b.v.y, b.v.z);
      if (kind === 'table') {
        this.contact(0, 1, 0, 0, 0, 0, TABLE_E, TABLE_MU);
        p0y = TOP + BALL_R;
        this.events.push({ type: 'table', side: sideOfZ(pz), speed: speedIn, x: px, z: pz, t: tAbs });
      } else if (kind === 'floor') {
        p0y = BALL_R;
        if (-b.v.y < 0.6) {
          // resting / rolling: no bounce, no event
          b.v.y = 0; b.v.x *= 0.985; b.v.z *= 0.985; b.w.x *= 0.98; b.w.y *= 0.98; b.w.z *= 0.98;
        } else {
          this.contact(0, 1, 0, 0, 0, 0, FLOOR_E, FLOOR_MU);
          this.events.push({ type: 'floor', speed: speedIn, t: tAbs });
        }
      } else if (kind === 'net') {
        const yc = pz;
        if (yc >= TOP + NET_H - 0.01) {
          // net cord / top tape: heavy deflection but the ball usually still crosses
          b.v.z *= 0.5; b.v.y = Math.max(b.v.y, 0) + 0.9; b.v.x *= 0.85;
          b.w.x *= 0.7; b.w.y *= 0.7; b.w.z *= 0.7;
          p0z = sgn * BALL_R * 0.98;
          this.events.push({ type: 'netcord', speed: speedIn, t: tAbs });
        } else {
          b.v.z = sgn * Math.abs(b.v.z) * 0.12; b.v.x *= 0.5; b.v.y *= 0.5;
          b.w.x *= 0.4; b.w.y *= 0.4; b.w.z *= 0.4;
          p0z = sgn * (BALL_R + 0.0005);
          this.events.push({ type: 'net', speed: speedIn, t: tAbs });
        }
      } else {
        const P = this.paddles[which];
        const off = px; // 0..1 of radius
        const sweet = 1 - 0.55 * off * off; // sweet-spot falloff
        const nx = sgn * P.n.x, ny = sgn * P.n.y, nz = sgn * P.n.z;
        this.contact(nx, ny, nz, P.vel.x, P.vel.y, P.vel.z, PADDLE_E * sweet, PADDLE_MU);
        // push the ball out to exactly touching the face (keeps it from re-triggering)
        const T = (frac0 + remaining * bestT) * dt;
        const qx = P.pos.x + P.vel.x * T, qy = P.pos.y + P.vel.y * T, qz = P.pos.z + P.vel.z * T;
        const dn = (p0x - qx) * nx + (p0y - qy) * ny + (p0z - qz) * nz;
        const push = BALL_R + 1e-4 - dn;
        p0x += nx * push; p0y += ny * push; p0z += nz * push;
        this.events.push({ type: 'paddle', player: which as 0 | 1, speed: Math.hypot(b.v.x, b.v.y, b.v.z), offCentre: off, t: tAbs });
      }
      // displacement for the rest of the step uses the post-impact velocity
      dx = b.v.x * dt; dy = b.v.y * dt; dz = b.v.z * dt;
      frac0 += remaining * bestT;
      remaining *= 1 - bestT;
      if (remaining < 1e-6) break;
    }
    b.p.x = p0x; b.p.y = p0y; b.p.z = p0z;
    this.time += dt;
    void CD; void sx; void sy; void sz;
  }
}
