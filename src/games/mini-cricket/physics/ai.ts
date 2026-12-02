import type { Difficulty } from '@/types/game';
import type { ShotAim } from './bat';
import { HIT_Z, PITCH_HALF, SWING_T } from './constants';
import { makeDelivery, predictCross, type DeliverySpec, type BowlType } from './bowling';
import type { FieldPreset } from './field';
import { gauss, mulberry32, type Rng } from './rng';
import type { MatchSim } from './sim';

export type Personality = 'attacking' | 'balanced' | 'defensive';
export const PERSONALITY_LABEL: Record<Personality, string> = { attacking: 'Attacking', balanced: 'Balanced', defensive: 'Defensive' };

interface Profile {
  /** bowling */
  pace: [number, number]; sigX: number; sigLen: number; wideRate: number;
  /** batting */
  react: number; perceive: number; sigT: number; blunder: number; shotSense: number;
}

export const PROFILES: Record<Difficulty, Profile> = {
  easy: { pace: [0.1, 0.55], sigX: 0.42, sigLen: 1.1, wideRate: 0.1, react: 0.34, perceive: 0.9, sigT: 0.062, blunder: 0.16, shotSense: 0.4 },
  medium: { pace: [0.35, 0.8], sigX: 0.26, sigLen: 0.7, wideRate: 0.06, react: 0.26, perceive: 0.55, sigT: 0.042, blunder: 0.1, shotSense: 0.65 },
  hard: { pace: [0.6, 1], sigX: 0.17, sigLen: 0.45, wideRate: 0.03, react: 0.2, perceive: 0.3, sigT: 0.028, blunder: 0.06, shotSense: 0.85 },
  expert: { pace: [0.75, 1], sigX: 0.1, sigLen: 0.3, wideRate: 0.015, react: 0.16, perceive: 0.15, sigT: 0.019, blunder: 0.03, shotSense: 1 },
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const deg = (d: number) => (d * Math.PI) / 180;

/** Computer opponent: bowls and bats with the same physics as a human, perceiving the ball with delay and noise. */
export class CricketAI {
  readonly profile: Profile;
  private rng: Rng;
  private bowlWait = -1;
  private overStyle: BowlType = 'fast';
  private styleOver = -1;
  private plannedFor = -1;
  private plan: { at: number; aim: ShotAim } | null = null;

  constructor(readonly difficulty: Difficulty, readonly personality: Personality, seed: number) {
    this.profile = PROFILES[difficulty];
    this.rng = mulberry32(seed ^ 0x5bd1e995);
  }

  // ------------------------------------------------------------------ bowling
  /** Called every frame while the AI is the BOWLING side. */
  tickBowl(sim: MatchSim) {
    if (!sim.canBowl()) { this.bowlWait = -1; return; }
    if (this.bowlWait < 0) this.bowlWait = 0.35 + this.rng() * 0.8;
    this.bowlWait -= 1 / 60;
    if (this.bowlWait > 0) return;
    this.bowlWait = -1;
    sim.setField(this.chooseField(sim));
    sim.bowl(this.chooseDelivery(sim));
  }

  chooseField(sim: MatchSim): FieldPreset {
    const req = sim.required;
    if (this.personality === 'attacking') return sim.inn.legalBalls < 12 ? 'attacking' : 'balanced';
    if (this.personality === 'defensive') return 'defensive';
    if (req !== null && sim.ballsLeft > 0 && req / Math.max(1, sim.ballsLeft) > 2) return 'defensive';
    return sim.inn.legalBalls < 6 ? 'attacking' : 'balanced';
  }

  chooseDelivery(sim: MatchSim): DeliverySpec {
    const r = this.rng, P = this.profile;
    const over = Math.floor(sim.inn.legalBalls / 6);
    if (over !== this.styleOver) {
      this.styleOver = over;
      const opts: BowlType[] = over % 2 === 0 ? ['fast', 'fast', 'medium'] : ['off', 'leg', 'medium'];
      this.overStyle = opts[Math.floor(r() * opts.length)];
    }
    const type = this.overStyle;
    const spin = type === 'off' || type === 'leg';
    const late = sim.ballsLeft <= 12;
    // length mix by temperament
    const a = this.personality === 'attacking' ? 1 : this.personality === 'defensive' ? -1 : 0;
    const roll = r();
    let len: number;
    const yorkerP = (late ? 0.28 : 0.1) + (a < 0 ? 0.08 : 0);
    const bounceP = spin ? 0 : 0.1 + (a > 0 ? 0.05 : 0);
    if (roll < yorkerP) len = 1.2 + r() * 0.5;
    else if (roll < yorkerP + bounceP) len = 8.8 + r() * 1.5;
    else if (roll < yorkerP + bounceP + 0.22 + a * 0.08) len = 2.4 + r() * 1.6; // full
    else len = spin ? 4.2 + r() * 1.6 : 5.6 + r() * 1.8; // good length
    // line: attacking = stumps, defensive = outside off
    let x = a > 0 ? (r() - 0.5) * 0.35 : a < 0 ? 0.55 + r() * 0.45 : 0.1 + r() * 0.5;
    const pace = P.pace[0] + (P.pace[1] - P.pace[0]) * r();
    const deliberateWide = r() < P.wideRate;
    if (deliberateWide) x = r() < 0.5 ? 1.5 + r() * 0.4 : -1.4;
    const spec: DeliverySpec = {
      type, x: clamp(x + gauss(r) * P.sigX, -1.5, 2.0), len: clamp(len + gauss(r) * P.sigLen, 0.8, 11), pace,
      swing: spin ? 0 : (r() < 0.5 ? -1 : 1) * (0.3 + r() * 0.7),
    };
    if (!deliberateWide) {
      // a good bowler allows for swing/turn so the ball stays inside the wide lines
      for (let k = 0; k < 3; k++) {
        const c = predictCross(makeDelivery(spec)).x;
        if (c > 0.95) spec.x -= c - 0.9; else if (c < -0.8) spec.x += -0.75 - c; else break;
      }
    }
    return spec;
  }

  // ------------------------------------------------------------------ batting
  /** Called every frame while the AI is the BATTING side. */
  tickBat(sim: MatchSim) {
    if (sim.phase !== 'flight' || !sim.delivery) { this.plan = null; this.plannedFor = -1; return; }
    const sinceRelease = sim.phaseT;
    const id = sim.deliveryNo;
    if (this.plannedFor !== id && sinceRelease >= this.profile.react) {
      this.plannedFor = id;
      this.plan = this.makePlan(sim);
    }
    if (this.plan && !sim.swing && sim.time >= this.plan.at) {
      sim.swingAt(this.plan.aim, 0);
      this.plan = null;
    }
  }

  private makePlan(sim: MatchSim): { at: number; aim: ShotAim } | null {
    const r = this.rng, P = this.profile;
    const e = sim.engine.clone();
    e.pad.on = false;
    // perceive: noisy copy of the true state (position & velocity), then fly it to the hitting plane
    const n = P.perceive;
    e.ball.p.x += gauss(r) * 0.05 * n; e.ball.p.y += gauss(r) * 0.06 * n;
    e.ball.v.x *= 1 + gauss(r) * 0.01 * n; e.ball.v.y *= 1 + gauss(r) * 0.012 * n; e.ball.v.z *= 1 + gauss(r) * 0.02 * n;
    let tHit = -1, hx = 0, hy = 0, pitchLen = 6, pitched = false;
    for (let i = 0; i < 600; i++) {
      e.step(1 / 240);
      if (!pitched && e.bounces > 0) { pitched = true; pitchLen = PITCH_HALF - e.ball.p.z; }
      if (e.ball.p.z >= HIT_Z) { tHit = e.time; hx = e.ball.p.x; hy = e.ball.p.y; break; }
    }
    if (tHit < 0) return null;
    if (!pitched) pitchLen = PITCH_HALF - (sim.delivery?.land.z ?? 4) + 0; // use the delivery's pitching point only if not seen yet
    if (!pitched) pitchLen = PITCH_HALF - (sim.delivery!.land.z);
    // misjudgement grows with the profile
    hx += gauss(r) * 0.07 * n;
    const wideOff = hx > 1.05, wideLeg = hx < -0.85, tooHigh = hy > 1.75;
    const aggressive = this.attackLevel(sim);
    if ((wideOff || wideLeg || tooHigh) && r() > 0.12 * aggressive) return null; // leave it
    const yorker = pitchLen < 1.9 && hy < 0.25;
    const short = hy > 0.95;
    // shot direction from the line, steered into gaps
    let lo = -35, hi = 35;
    if (hx > 0.45) { lo = 20; hi = short ? 135 : 105; }
    else if (hx < -0.3) { lo = short ? -110 : -80; hi = -15; }
    else if (short) { lo = -85; hi = -20; }
    const az = this.bestGap(sim, lo, hi, P.shotSense);
    let loft = 0.15 + r() * 0.2;
    const lofts = r() < 0.12 + 0.55 * aggressive;
    if (lofts && !yorker) loft = 0.7 + r() * 0.3;
    let block = false;
    if (yorker) { block = r() < 0.7 - 0.3 * aggressive; loft = 0.2; }
    else if (!lofts && r() < 0.12 * (1 - aggressive)) block = true;
    // timing: aim to arrive at the ideal moment, with the profile's timing noise (and the odd blunder)
    let err = gauss(r) * P.sigT + (sim.phase === 'flight' ? 0 : 0);
    if (r() < P.blunder) err += (r() < 0.5 ? -1 : 1) * (0.05 + r() * 0.07);
    const at = tHit - SWING_T + err;
    return { at, aim: { az: deg(az), loft, block } };
  }

  /** How hard the batter wants to hit, 0..1: from the match situation and temperament. */
  private attackLevel(sim: MatchSim): number {
    let a = this.personality === 'attacking' ? 0.65 : this.personality === 'defensive' ? 0.2 : 0.4;
    const req = sim.required;
    if (req !== null) {
      const rate = req / Math.max(1, sim.ballsLeft);
      a += clamp((rate - 1.0) * 0.5, -0.2, 0.5);
    } else if (sim.ballsLeft <= 6) a += 0.25;
    a += (sim.config.wickets - sim.inn.wickets) <= 1 ? -0.2 : 0.05;
    return clamp(a, 0.02, 1);
  }

  /** Pick the azimuth (degrees, within [lo,hi]) that is farthest from the fielders on that line, with some randomness. */
  private bestGap(sim: MatchSim, lo: number, hi: number, sense: number): number {
    const r = this.rng;
    let best = (lo + hi) / 2, bestScore = -1e9;
    for (let k = 0; k < 9; k++) {
      const az = lo + ((hi - lo) * (k + r() * 0.8)) / 9;
      let score = r() * 22 * (1.2 - sense);
      const dx = Math.sin(deg(az)), dz = -Math.cos(deg(az));
      for (const f of sim.fielders) {
        const fd = Math.hypot(f.x, f.z - 9);
        if (fd < 3) continue;
        const cos = (f.x * dx + (f.z - 9) * dz) / fd;
        const ang = Math.acos(clamp(cos, -1, 1)) * (180 / Math.PI);
        if (ang < 14) score -= (14 - ang) * 2.2 * sense * (fd < 35 ? 1 : 0.5);
      }
      if (score > bestScore) { bestScore = score; best = az; }
    }
    return best;
  }
}
