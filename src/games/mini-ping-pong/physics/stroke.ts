import { BALL_R, NET_H, PADDLE_RADIUS, STEP, TOP } from './constants';
import { Engine, v3, type Ball, type V3 } from './engine';

export type StrokeType = 'drive' | 'push' | 'serve';
type GridType = StrokeType | 'lob';

/** Recorded ball trajectory: index k = state after k fixed steps from "now". */
export interface Traj {
  n: number;
  p: V3[]; v: V3[]; w: V3[];
  /** Table bounces: step index and side. */
  tables: { k: number; side: 0 | 1 }[];
  floorK: number;
}

export function predict(ball: Ball, maxT = 2.4, skipNet = false): Traj {
  const e = new Engine();
  e.netEnabled = !skipNet;
  e.ball = { p: { ...ball.p }, v: { ...ball.v }, w: { ...ball.w } };
  const tr: Traj = { n: 0, p: [{ ...ball.p }], v: [{ ...ball.v }], w: [{ ...ball.w }], tables: [], floorK: -1 };
  const steps = Math.round(maxT / STEP);
  for (let k = 1; k <= steps; k++) {
    e.step(STEP);
    tr.p.push({ ...e.ball.p }); tr.v.push({ ...e.ball.v }); tr.w.push({ ...e.ball.w });
    for (const ev of e.events) {
      if (ev.type === 'table') tr.tables.push({ k, side: ev.side });
      if (ev.type === 'floor' && tr.floorK < 0) tr.floorK = k;
    }
    e.events.length = 0;
    tr.n = k;
    if (tr.floorK >= 0 && k > tr.floorK + 2) break;
    if (Math.abs(e.ball.p.z) > 4.5 || Math.abs(e.ball.p.x) > 4) break;
  }
  return tr;
}

export interface Envelope { zMin: number; zMax: number; xMax: number; yMin: number; yMax: number }
export const REACH: Envelope = { zMin: 0.9, zMax: 2.45, xMax: 1.35, yMin: TOP - 0.18, yMax: TOP + 0.5 };

/** First step index (>= kMin) at which a rally ball is hittable by `player` (after it bounced on that player's half). */
export function findContact(tr: Traj, player: 0 | 1, kMin: number, env: Envelope = REACH, bounced = false): number {
  // prefer a comfortable contact behind the end line; fall back to over-the-table contact
  const k = findContactIn(tr, player, kMin, { ...env, zMin: 1.35 }, bounced);
  return k >= 0 ? k : findContactIn(tr, player, kMin, env, bounced);
}

function findContactIn(tr: Traj, player: 0 | 1, kMin: number, env: Envelope, bounced = false): number {
  const sgn = player === 0 ? 1 : -1;
  // `bounced`: the ball has already bounced on this player's side (no future bounce is needed)
  const bounceK = bounced ? -2 : tr.tables.find((t) => t.side === player)?.k ?? -1;
  if (bounceK === -1) return -1;
  for (let k = Math.max(kMin, bounceK + 2); k <= tr.n; k++) {
    const p = tr.p[k], v = tr.v[k];
    const z = p.z * sgn;
    if (z > env.zMax) return -1;
    if (z < env.zMin) continue;
    if (Math.abs(p.x) > env.xMax) continue;
    if (p.y > env.yMax || p.y < env.yMin) continue;
    // "top of the bounce" or later: ball no longer rising fast
    if (v.y <= 0.35 && p.y >= TOP + 0.02 - 0.2) return k;
  }
  return -1;
}

/** Serve toss: first step the ball is falling through the serve-hit window. */
export function findServeContact(tr: Traj, kMin: number, hMax = 0.3, hMin = 0.07): number {
  for (let k = Math.max(kMin, 1); k <= tr.n; k++) {
    if (tr.tables.length && tr.tables[0].k <= k) return -1;
    const p = tr.p[k], v = tr.v[k];
    if (v.y < 0 && p.y <= TOP + hMax && p.y >= TOP + hMin) return k;
  }
  return -1;
}

export interface Candidate { s: number; phi: number; beta: number; psi: number; /** side-brush angle (rad): sidespin */ gam?: number }
export interface StrokeSolution extends Candidate {
  n: V3; vp: V3; score: number;
  landing: { x: number; z: number } | null;
  clearance: number;
}

const rad = (d: number) => (d * Math.PI) / 180;

export function paddleFrame(player: 0 | 1, c: Candidate): { n: V3; vp: V3 } {
  const dir = player === 0 ? -1 : 1;
  const cp = Math.cos(c.phi), sp = Math.sin(c.phi);
  const n = v3(Math.sin(c.psi) * cp, sp, dir * Math.cos(c.psi) * cp);
  // velocity: normal rotated up/down by beta in the vertical plane containing n
  const ny = n.y;
  let ux = -ny * n.x, uy = 1 - ny * ny, uz = -ny * n.z;
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul; uy /= ul; uz /= ul;
  const cb = Math.cos(c.beta), sb = Math.sin(c.beta);
  const g = c.gam ?? 0;
  if (g) {
    // brush sideways as well: the tangent direction is rotated from the vertical brush `u` towards the horizontal one `w = n x u`
    const wx = n.y * uz - n.z * uy, wy = n.z * ux - n.x * uz, wz = n.x * uy - n.y * ux;
    const cg = Math.cos(g), sg = Math.sin(g);
    const tx = ux * cg + wx * sg, ty = uy * cg + wy * sg, tz = uz * cg + wz * sg;
    return { n, vp: v3(c.s * (n.x * cb + tx * sb), c.s * (n.y * cb + ty * sb), c.s * (n.z * cb + tz * sb)) };
  }
  return { n, vp: v3(c.s * (n.x * cb + ux * sb), c.s * (n.y * cb + uy * sb), c.s * (n.z * cb + uz * sb)) };
}

interface Outcome { spin?: number; spinY?: number; elev?: number; outSpeed: number; landing: { x: number; z: number } | null; side: number; net: boolean; cord: boolean; clearance: number; secondLanding?: { x: number; z: number } | null; firstSide?: number }

/** Simulate the contact + flight with the real engine. `serve` waits for two table bounces (own half, then the receiver's). */
export function simulate(ball: Ball, player: 0 | 1, c: Candidate, serve: boolean): Outcome {
  const { n, vp } = paddleFrame(player, c);
  const e = new Engine();
  e.ball = { p: { ...ball.p }, v: { ...ball.v }, w: { ...ball.w } };
  const off = BALL_R + 0.002;
  e.paddles[player] = {
    pos: v3(ball.p.x - n.x * off, ball.p.y - n.y * off, ball.p.z - n.z * off),
    vel: vp, n, radius: PADDLE_RADIUS, active: true,
  };
  const out: Outcome = { outSpeed: 0, landing: null, side: -1, net: false, cord: false, clearance: 1 };
  let hit = false, tables = 0, prevZ = ball.p.z;
  for (let i = 0; i < 300; i++) {
    const P = e.paddles[player];
    e.step(STEP);
    if (!hit) { P.pos.x += P.vel.x * STEP; P.pos.y += P.vel.y * STEP; P.pos.z += P.vel.z * STEP; }
    for (const ev of e.events) {
      if (ev.type === 'paddle') { hit = true; out.outSpeed = ev.speed; out.spin = Math.hypot(e.ball.w.x, e.ball.w.y, e.ball.w.z); out.spinY = e.ball.w.y; out.elev = Math.atan2(e.ball.v.y, Math.hypot(e.ball.v.x, e.ball.v.z)); e.paddles[player].active = false; }
      else if (ev.type === 'net') out.net = true;
      else if (ev.type === 'netcord') out.cord = true;
      else if (ev.type === 'table' && hit) {
        tables++;
        if (serve && tables === 1) { out.firstSide = ev.side; out.landing = { x: ev.x, z: ev.z }; if (ev.side !== player) { return out; } }
        else { out.side = ev.side; out.landing = { x: ev.x, z: ev.z }; return out; }
      } else if (ev.type === 'floor') return out;
    }
    e.events.length = 0;
    if (hit && prevZ * e.ball.p.z <= 0 && prevZ !== e.ball.p.z) out.clearance = Math.min(out.clearance, e.ball.p.y - (TOP + NET_H + BALL_R * 0.6));
    prevZ = e.ball.p.z;
  }
  return out;
}

export interface Aim { x: number; z: number; /** Preferred top speed of the outgoing ball (m/s). */ maxSpeed?: number; /** Humans: prefer brushing strokes (more spin). */ spinBias?: boolean; /** Humans: -1..1 sideways brush (sidespin) from the pointer's lateral motion. */ side?: number }

function score(o: Outcome, player: 0 | 1, aim: Aim, serve: boolean, type: GridType = 'drive'): number {
  let sc = 0;
  const land = o.landing;
  if (!land) return 50;
  if (serve) {
    if (o.firstSide !== player) return 40;
    if (o.side < 0 || o.side === player) return 30;
  } else if (o.side === player || o.side < 0) return 30;
  const ms = aim.maxSpeed ?? 8;
  if (o.outSpeed > ms) sc += (o.outSpeed - ms) * 0.5;
  if (o.net) sc += 8;
  if (o.cord) sc += 0.6;
  sc += Math.hypot(land.x - aim.x, land.z - aim.z);
  // stay away from the edges/end line (a spinning ball's real landing is less certain)
  const margin = Math.min(1.37 - Math.abs(land.z), 0.7625 - Math.abs(land.x));
  if (margin < 0.14) sc += (0.14 - margin) * 4;
  // prefer strokes that really brush the ball (topspin / backspin up to ~2500 rpm): spin is part of the game
  // humans: a believable ball leaves the bat low and fast (drive <= ~14 deg, push <= ~22 deg), not steeply up
  // nobody (human or AI) plays a believable ball steeply up: drives <= ~16 deg, pushes <= ~26 deg (lobs are a last resort)
  if (o.elev !== undefined && type !== 'lob' && !serve) { const lim = (type === 'push' ? 26 : 16) / 57.3; sc += Math.max(0, o.elev - lim) * 4; }
  if (aim.spinBias) sc -= Math.min(o.outSpeed / (aim.maxSpeed ?? 8), 1) * 0.3;
  if (o.spin && aim.spinBias) sc -= Math.min(o.spin / 260, 1) * 0.6;
  if (aim.spinBias && aim.side && o.spinY !== undefined) sc -= Math.max(0, Math.min((Math.sign(aim.side) * o.spinY) / 80, 1)) * 1.0;
  if (o.clearance < 0.02) sc += (0.02 - o.clearance) * 12 + 0.15;
  return sc;
}

const GRIDS = {
  drive: { s: [3.4, 5, 7, 10, 13, 16], phi: [-14, -4, 6, 16, 26], beta: [26, 50, 66] },
  push: { s: [2.2, 3.2, 4.4, 5.6, 7], phi: [14, 24, 34, 44], beta: [-22, -38] },
  lob: { s: [2.5, 3.5, 4.5, 5.5, 6.5, 7.5], phi: [40, 52, 64], beta: [-12, 8] },
  serve: { s: [2.2, 3.4, 4.6, 6, 7.5], phi: [4, 14, 24, 34], beta: [-32, -12, 14] },
} as const;

/** Grid search + local refinement for paddle speed/tilt/brush so the ball lands at `aim`. */
export function solveStroke(ball: Ball, player: 0 | 1, type: StrokeType, aim: Aim): StrokeSolution {
  let sol = solveGrid(ball, player, type, aim);
  if ((type === 'drive' || type === 'push') && sol.score >= 1.2) {
    const other = solveGrid(ball, player, type === 'drive' ? 'push' : 'drive', aim);
    if (other.score < sol.score) sol = other;
  }
  if (type !== 'serve' && sol.score >= 1.2) {
    const lob = solveGrid(ball, player, 'lob', aim);
    if (lob.score < sol.score) sol = lob;
  }
  return sol;
}

export function solveGrid(ball: Ball, player: 0 | 1, type: GridType, aim: Aim): StrokeSolution {
  const serve = type === 'serve';
  const g = GRIDS[type];
  const dir = player === 0 ? -1 : 1;
  // geometric yaw towards the aim, then a few offsets
  const dx = aim.x - ball.p.x, dz = Math.abs(aim.z - ball.p.z) + 0.2;
  const psi0 = Math.atan2(dx, dz);
  void dir;
  const psis = [psi0 - rad(5), psi0, psi0 + rad(5)];
  let best: StrokeSolution | null = null;
  const tryC = (c: Candidate) => {
    const o = simulate(ball, player, c, serve);
    const sc = score(o, player, aim, serve, type);
    if (!best || sc < best.score) {
      const f = paddleFrame(player, c);
      best = { ...c, ...f, score: sc, landing: o.landing, clearance: o.clearance };
    }
  };
  const betas: number[] = [...g.beta];
  if (aim.spinBias && type === 'drive') betas.push(74);
  if (aim.spinBias && type === 'push') betas.push(-54);
  const gams = aim.spinBias && Math.abs(aim.side ?? 0) > 0.3 ? [0, (aim.side ?? 0) * rad(32)] : [0];
  for (const s of g.s) for (const ph of g.phi) for (const b of betas) for (const psi of psis) for (const gm of gams) tryC({ s, phi: rad(ph), beta: rad(b), psi, gam: gm });
  // refine around the best (twice, shrinking steps)
  for (const scale of [1, 0.5]) {
    if (best!.score < 0.18) break; // already accurate enough
    const b0: StrokeSolution = best!;
    for (const ds of [-0.8, 0, 0.8]) for (const dp of [-4, 0, 4]) for (const dpsi of [-2.5, 0, 2.5]) {
      if (!ds && !dp && !dpsi) continue;
      tryC({ s: Math.max(1.5, b0.s + ds * scale), phi: b0.phi + rad(dp * scale), beta: b0.beta, psi: b0.psi + rad(dpsi * scale), gam: b0.gam });
    }
  }
  return best!;
}

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
