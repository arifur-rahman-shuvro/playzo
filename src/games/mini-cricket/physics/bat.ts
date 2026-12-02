import { HAND_Y } from './constants';
import type { Ball, V3 } from './engine';
import { gauss, type Rng } from './rng';

export interface ShotAim {
  /** Shot azimuth in radians: 0 = straight back down the pitch, +π/2 = square on the off side (+x), −π/2 = square on the leg side. */
  az: number;
  /** 0 = along the ground, 1 = full aerial hit. */
  loft: number;
  /** Forward defensive (dead bat). */
  block?: boolean;
  /** Footwork: front foot suits full balls, back foot short ones. undefined = no commitment (neutral). */
  foot?: 'front' | 'back';
}

export type Quality = 'perfect' | 'good' | 'ok' | 'poor' | 'mistimed' | 'miss';

export interface Contact {
  kind: 'miss' | 'hit' | 'edge' | 'block';
  quality: Quality;
  /** Seconds the bat arrived after the ideal moment (negative = early). */
  timing: number;
  shot: string;
  power: number;
  v?: V3;
  w?: V3;
  /** 'top' for a skied top edge. */
  edge?: 'outside' | 'inside' | 'top';
}

export const VBAT_MAX = 19;
const deg = (d: number) => (d * Math.PI) / 180;

/** Quality windows (seconds, absolute timing error after assistance). */
export const WINDOWS = { perfect: 0.016, good: 0.038, ok: 0.066, poor: 0.095, mistimed: 0.125 };

export function shotName(az: number, loft: number, block: boolean, length: number): string {
  if (block) return 'Forward defence';
  const a = Math.abs((az * 180) / Math.PI);
  const off = az >= 0;
  const air = loft > 0.55;
  let base: string;
  if (a < 18) base = off ? 'Straight drive' : 'On drive';
  else if (a < 58) base = off ? 'Cover drive' : 'Flick';
  else if (a < 112) base = off ? (length > 6.5 ? 'Square cut' : 'Cut') : (length > 6.5 ? 'Pull' : 'Mid-wicket hit');
  else base = off ? 'Late cut' : 'Glance';
  return air ? (a < 58 ? `Lofted ${base.toLowerCase()}` : a < 112 ? (off ? 'Slash' : 'Slog') : base) : base;
}

export function qualityOf(absT: number): Quality {
  if (absT <= WINDOWS.perfect) return 'perfect';
  if (absT <= WINDOWS.good) return 'good';
  if (absT <= WINDOWS.ok) return 'ok';
  if (absT <= WINDOWS.poor) return 'poor';
  if (absT <= WINDOWS.mistimed) return 'mistimed';
  return 'miss';
}
const QF: Record<Quality, number> = { perfect: 1, good: 0.9, ok: 0.72, poor: 0.52, mistimed: 0.36, miss: 0 };

export interface ResolveOpts {
  /** length (m from the batter's stumps) where the ball pitched, for the shot name */
  length: number;
  /** extra power multiplier, e.g. for difficulty */
  powerScale?: number;
}

/**
 * Resolve a bat–ball contact. `tau` is the arrival time of the bat relative to the ideal moment (after timing assistance).
 * The ball is wherever the real simulation has it at that moment; the exit velocity comes from a contact impulse with the bat face
 * (restitution e, bat speed along the face normal), not from a lookup.
 */
export function resolveBat(ball: Ball, tau: number, aim: ShotAim, rng: Rng, opts: ResolveOpts): Contact {
  const h = ball.p.y;
  const reachOff = 1.15, reachLeg = 0.9;
  const lateral = ball.p.x;
  // Footwork: the right foot for the length gives a little timing leeway, the wrong one costs a lot
  const idealFoot = opts.length < 5.2 ? 'front' : 'back';
  const footMult = aim.foot ? (aim.foot === idealFoot ? 0.9 : 1.4) : 1;
  const quality = qualityOf(Math.abs(tau) * footMult);
  const name = shotName(aim.az, aim.loft, !!aim.block, opts.length);
  const inReach = h >= 0.05 && h <= 1.95 && lateral <= reachOff && lateral >= -reachLeg;
  if (!inReach || quality === 'miss') return { kind: 'miss', quality: 'miss', timing: tau, shot: name, power: 0 };

  // Edges: bat arrives clearly late → outside edge (to the keeper / slips); clearly early → inside edge (to leg / onto the stumps)
  if (quality === 'mistimed' || (quality === 'poor' && rng() < 0.4)) {
    const late = tau > 0;
    const sp = Math.hypot(ball.v.x, ball.v.y, ball.v.z);
    const top = h > 1.15 || rng() < 0.22;
    const az = late ? deg(120 + rng() * 40) : deg(-(100 + rng() * 60));
    const el = top ? deg(55 + rng() * 25) : deg(2 + rng() * 22);
    const s = sp * (top ? 0.45 : 0.4 + rng() * 0.25);
    const v: V3 = { x: s * Math.sin(az) * Math.cos(el), y: s * Math.sin(el), z: -s * Math.cos(az) * Math.cos(el) };
    return { kind: 'edge', quality, timing: tau, shot: late ? 'Outside edge' : 'Inside edge', power: 0.3, v, w: { x: 0, y: 0, z: 0 }, edge: top ? 'top' : late ? 'outside' : 'inside' };
  }

  // Timing → face angle: early closes the face (towards leg), late opens it (towards off)
  const faceErr = deg(1.15 * (tau * 1000)) + deg(3) * gauss(rng) * (quality === 'ok' ? 1 : quality === 'poor' ? 1.8 : 0.4);
  const az = Math.max(-deg(175), Math.min(deg(175), aim.az + faceErr));
  // Ball height changes the natural elevation: low balls are scooped, high balls are hit down
  const loft = aim.block ? 0 : aim.loft;
  let el = deg(3 + 36 * loft) + deg(7) * ((0.5 - h) / 0.5);
  if (aim.block) el = deg(4);
  el = Math.max(deg(-4), Math.min(deg(62), el));
  const n: V3 = { x: Math.sin(az) * Math.cos(el), y: Math.sin(el), z: -Math.cos(az) * Math.cos(el) };

  const P = aim.block ? 0.12 : 0.42 + 0.58 * Math.min(1, 0.45 + 0.55 * loft);
  const vbat = VBAT_MAX * P * QF[quality] * (opts.powerScale ?? 1) * (aim.foot && aim.foot !== idealFoot ? 0.85 : 1);
  const e = aim.block ? 0.1 : 0.46;
  const vn = ball.v.x * n.x + ball.v.y * n.y + ball.v.z * n.z; // negative when the ball comes at the face
  const outN = (1 + e) * vbat - e * Math.min(vn, 0) * 1 ;
  // tangential part survives a little (grip), mostly redirected along the face normal
  const tx = ball.v.x - vn * n.x, ty = ball.v.y - vn * n.y, tz = ball.v.z - vn * n.z;
  let vx = outN * n.x + 0.12 * tx, vy = outN * n.y + 0.12 * ty, vz = outN * n.z + 0.12 * tz;
  // keep the aimed direction: renormalise the horizontal heading to the face azimuth, keep the speed
  const sp = Math.hypot(vx, vy, vz);
  const sp2 = sp * (1 - 0.0 * h);
  vx = n.x * sp2; vy = n.y * sp2; vz = n.z * sp2;
  void HAND_Y;
  // spin: topspin on ground shots, backspin on lofts
  const dx = Math.sin(az), dz = -Math.cos(az);
  const spin = (aim.block ? 0 : loft > 0.45 ? -70 * loft : 55 * (1 - loft)) * (0.5 + QF[quality] * 0.5);
  const w: V3 = { x: spin * dz, y: 0, z: -spin * dx };
  return { kind: aim.block ? 'block' : 'hit', quality, timing: tau, shot: name, power: P * QF[quality], v: { x: vx, y: vy, z: vz }, w };
}
