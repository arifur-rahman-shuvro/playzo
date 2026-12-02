import { Engine } from './engine';
import { BALL_R, PITCH_HALF, STEP } from './constants';
import type { V3 } from './engine';

export type BowlType = 'fast' | 'medium' | 'off' | 'leg';
export const BOWL_LABEL: Record<BowlType, string> = { fast: 'Fast', medium: 'Medium', off: 'Off spin', leg: 'Leg spin' };
/** Speed range (m/s) per type; the bowler picks a fraction 0..1 of it. */
export const SPEED_RANGE: Record<BowlType, [number, number]> = { fast: [33, 40], medium: [26, 31], off: [19, 24], leg: [19, 24] };

export interface DeliverySpec {
  type: BowlType;
  /** Where the ball should pitch: x across the pitch, `len` metres in front of the batter's stumps. */
  x: number;
  len: number;
  /** 0..1 within SPEED_RANGE[type]. */
  pace: number;
  /** −1..1 swing (fast/medium only): + = towards the off side (+x), − = towards leg. */
  swing: number;
  /** Bowler's release x (over/round the wicket). */
  releaseX?: number;
}

export interface Delivery {
  spec: DeliverySpec;
  p: V3; v: V3; w: V3; swing: number;
  speed: number;
  /** Actual pitching point after the solve (≈ the requested one). */
  land: { x: number; z: number; t: number };
}

export const RELEASE_Y = 2.1;
export const RELEASE_Z = -PITCH_HALF + 1.4;

function landing(p: V3, v: V3, w: V3, swing: number): { x: number; z: number; t: number } {
  const e = new Engine();
  e.ball.p = { ...p }; e.ball.v = { ...v }; e.ball.w = { ...w }; e.swing = swing; e.resetFlight();
  for (let i = 0; i < 400; i++) {
    e.step(STEP);
    if (e.bounces > 0 || e.ball.p.y <= BALL_R + 1e-6) return { x: e.ball.p.x, z: e.ball.p.z, t: e.time };
  }
  return { x: e.ball.p.x, z: e.ball.p.z, t: e.time };
}

/** Spin vector for a delivery type (rad/s). Off spin turns the ball towards the leg side (−x), leg spin towards the off side. */
export function spinFor(type: BowlType): V3 {
  switch (type) {
    case 'off': return { x: 40, y: 0, z: 290 };
    case 'leg': return { x: 40, y: 0, z: -290 };
    case 'fast': return { x: -110, y: 0, z: 0 };
    default: return { x: -80, y: 0, z: 0 };
  }
}

/** Solve the release velocity so the ball pitches at (spec.x, PITCH_HALF − spec.len) with the chosen pace. */
export function makeDelivery(spec: DeliverySpec): Delivery {
  const [lo, hi] = SPEED_RANGE[spec.type];
  const speed = lo + (hi - lo) * Math.min(1, Math.max(0, spec.pace));
  const swing = spec.type === 'fast' || spec.type === 'medium' ? spec.swing : 0;
  const w = spinFor(spec.type);
  const p: V3 = { x: spec.releaseX ?? -0.35, y: RELEASE_Y, z: RELEASE_Z };
  const tz = PITCH_HALF - spec.len;
  const dirTo = (a: number, b: number): V3 => ({ x: speed * Math.cos(a) * Math.sin(b), y: speed * Math.sin(a), z: speed * Math.cos(a) * Math.cos(b) });
  let a = -0.09, b = Math.atan2(spec.x - p.x, tz - p.z);
  let res = landing(p, dirTo(a, b), w, swing);
  for (let it = 0; it < 14; it++) {
    const ez = tz - res.z, ex = spec.x - res.x;
    if (Math.abs(ez) < 0.01 && Math.abs(ex) < 0.005) break;
    // Jacobian by finite differences
    const da = 0.004, db = 0.004;
    const ra = landing(p, dirTo(a + da, b), w, swing), rb = landing(p, dirTo(a, b + db), w, swing);
    const j11 = (ra.z - res.z) / da, j12 = (rb.z - res.z) / db, j21 = (ra.x - res.x) / da, j22 = (rb.x - res.x) / db;
    const det = j11 * j22 - j12 * j21;
    if (Math.abs(det) < 1e-9) break;
    const dA = (ez * j22 - j12 * ex) / det, dB = (j11 * ex - j21 * ez) / det;
    a += Math.max(-0.08, Math.min(0.08, dA)); b += Math.max(-0.08, Math.min(0.08, dB));
    res = landing(p, dirTo(a, b), w, swing);
  }
  return { spec, p, v: dirTo(a, b), w, swing, speed, land: res };
}

/** Where the (unplayed) delivery crosses the batter's crease: used by the bowler AI to stay inside the wide lines and by the pitch guide. */
export function predictCross(d: Delivery): { x: number; y: number; t: number } {
  const e = new Engine();
  e.ball.p = { ...d.p }; e.ball.v = { ...d.v }; e.ball.w = { ...d.w }; e.swing = d.swing; e.resetFlight();
  for (let i = 0; i < 480; i++) {
    e.step(STEP);
    if (e.ball.p.z >= PITCH_HALF - 1.4) return { x: e.ball.p.x, y: e.ball.p.y, t: e.time };
  }
  return { x: e.ball.p.x, y: e.ball.p.y, t: e.time };
}
