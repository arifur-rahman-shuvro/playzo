import type { Difficulty } from '@/types/game';
import { BALL_R, STEP, TOP } from './constants';
import { v3, type Ball } from './engine';
import { mulberry32, type MatchSim, type PlayerCtl } from './sim';
import { clamp, findContact, predict, type StrokeType } from './stroke';

export type Personality = 'defensive' | 'balanced' | 'aggressive';

export interface Profile {
  /** Seconds the AI "sees" the ball late. */
  reaction: number;
  /** Position / velocity perception noise (m, m/s). */
  posNoise: number; velNoise: number;
  /** Idle movement speed (m/s) and stroke-approach speed. */
  vmax: number; vStroke: number;
  /** Execution error scale (0 = perfect). */
  err: number;
  /** 0..1 how deep/hard it plays. */
  power: number;
  /** Chance per decision of a poor shot choice. */
  mistake: number;
}

export const PROFILES: Record<Difficulty, Profile> = {
  easy: { reaction: 0.42, posNoise: 0.07, velNoise: 0.6, vmax: 2.5, vStroke: 4.6, err: 1.15, power: 0.3, mistake: 0.22 },
  medium: { reaction: 0.28, posNoise: 0.035, velNoise: 0.3, vmax: 3.6, vStroke: 6.2, err: 0.7, power: 0.5, mistake: 0.1 },
  hard: { reaction: 0.2, posNoise: 0.016, velNoise: 0.12, vmax: 5, vStroke: 7.8, err: 0.35, power: 0.72, mistake: 0.1 },
  expert: { reaction: 0.15, posNoise: 0.006, velNoise: 0.04, vmax: 6.4, vStroke: 9.2, err: 0.16, power: 0.9, mistake: 0.07 },
};

export const PERSONALITY_LABEL: Record<Personality, string> = {
  defensive: 'Defensive · long pushes, waits for your mistake',
  balanced: 'Balanced · mixes spin and placement',
  aggressive: 'Aggressive · fast drives to the corners',
};

export class AIBrain {
  rng: () => number;
  private hist: { t: number; ball: Ball }[] = [];
  private nextServeAt = -1;
  private lastDecisionRally = -1;
  profile: Profile;

  constructor(public difficulty: Difficulty, public personality: Personality, seed = 7) {
    this.rng = mulberry32(seed);
    this.profile = PROFILES[difficulty];
  }

  attach(sim: MatchSim, ctl: PlayerCtl) {
    ctl.vmax = this.profile.vmax; ctl.vStroke = this.profile.vStroke;
    ctl.brain = this;
    void sim;
  }

  private perceived(sim: MatchSim): Ball {
    const now = sim.time;
    // (the history is recorded every tick in think(), so the delayed sample is never stale)
    while (this.hist.length > 1 && now - this.hist[1].t >= this.profile.reaction) this.hist.shift();
    const h = this.hist[0];
    const pr = this.profile;
    const g = () => (this.rng() + this.rng() + this.rng() - 1.5) * 1.4;
    // roll the delayed observation forward by the reaction time with the AI's own (noisy) knowledge of the velocity
    return {
      p: { x: h.ball.p.x + g() * pr.posNoise, y: h.ball.p.y + g() * pr.posNoise * 0.5, z: h.ball.p.z + g() * pr.posNoise },
      v: { x: h.ball.v.x + g() * pr.velNoise, y: h.ball.v.y + g() * pr.velNoise * 0.5, z: h.ball.v.z + g() * pr.velNoise },
      w: { ...h.ball.w },
    };
  }

  private chooseAim(sim: MatchSim, me: PlayerCtl, type: StrokeType, ballY: number) {
    const opp = sim.paddle(me.index === 0 ? 1 : 0);
    const dir = me.index === 0 ? -1 : 1;
    const r = this.rng;
    const pr = this.profile;
    let power = pr.power + (r() - 0.5) * 0.2;
    let side = -Math.sign(opp.pos.x || (r() - 0.5));
    let lateral: number;
    switch (this.personality) {
      case 'aggressive': lateral = side * (0.45 + r() * 0.2); power += 0.12; break;
      case 'defensive': lateral = side * r() * 0.22; power -= 0.12; break;
      default: lateral = r() < 0.6 ? side * (0.25 + r() * 0.3) : (r() - 0.5) * 0.7; break;
    }
    if (type === 'push') power = Math.min(power, 0.75);
    if (r() < pr.mistake) { lateral *= 1.9; power += 0.3; } // a loose, over-ambitious shot
    void ballY;
    power = clamp(power, 0.1, 1);
    const depth = Math.min(1.05, type === 'push' ? 0.45 + 0.5 * power : 0.5 + 0.6 * power);
    return { aim: { x: clamp(lateral, -0.66, 0.66), z: dir * depth, maxSpeed: 4.8 + 4.5 * power }, power };
  }

  private chooseType(ball: Ball, me: PlayerCtl): StrokeType {
    const incomingTop = (me.index === 0 ? -1 : 1) * ball.w.z; // heuristic
    void incomingTop;
    const low = ball.p.y < TOP + 0.04;
    const r = this.rng();
    if (this.personality === 'defensive') return low || r < 0.45 ? 'push' : 'drive';
    if (this.personality === 'aggressive') return low && r < 0.6 ? 'push' : 'drive';
    return low || r < 0.22 ? 'push' : 'drive';
  }

  think(sim: MatchSim, me: PlayerCtl, dt: number): void {
    void dt;
    const sgn = me.index === 0 ? 1 : -1;
    const pr = this.profile;
    this.hist.push({ t: sim.time, ball: { p: { ...sim.engine.ball.p }, v: { ...sim.engine.ball.v }, w: { ...sim.engine.ball.w } } });

    // ---- serving
    if (sim.state === 'serve' && sim.rules.server === me.index) {
      if (this.nextServeAt < 0) this.nextServeAt = sim.time + 0.9 + this.rng() * 0.5;
      if (!sim.tossed && sim.time >= this.nextServeAt) {
        sim.toss(me.index);
        const { aim } = this.chooseAim(sim, me, 'drive', TOP);
        const depth = this.personality === 'aggressive' ? 0.85 : 0.5 + this.rng() * 0.25;
        sim.requestSwing(me.index, 'serve', { x: aim.x * 0.8, z: (me.index === 0 ? -1 : 1) * depth }, Math.max(0.12, pr.err * 0.7), 1.3);
        // delay the commit: it only commits when the falling ball enters the window
      }
      me.target.x += ((sim.paddle(me.index).pos.x * 0) - me.target.x) * 0.2;
      return;
    }
    this.nextServeAt = -1;

    // ---- receiving / rallying
    const rallyOn = sim.state === 'rally' || (sim.state === 'serve' && sim.tossed && sim.rules.stage !== 'toss');
    const incoming = rallyOn && sim.rules.lastHitter !== me.index;
    if (!incoming) {
      // recover: drift to a ready position, leaning towards the opponent's side
      const opp = sim.paddle(me.index === 0 ? 1 : 0);
      me.target.x += (clamp(opp.pos.x * 0.4, -0.5, 0.5) - me.target.x) * 0.15;
      me.target.z = sgn * 1.95;
      me.target.y = TOP + 0.2;
      return;
    }
    const ball = this.perceived(sim);
    const tr = predict(ball, 1.5);
    const kc = findContact(tr, me.index, 0, undefined, sim.alreadyBounced(me.index));
    if (kc < 0) {
      // No clean contact in the (noisy, delayed) prediction: reflex — slide towards the ball's line and arm a safe push.
      const vz = ball.v.z * sgn;
      if (vz > 0.5) {
        const tt = Math.max(0, (sgn * 1.7 - ball.p.z) / ball.v.z);
        me.target.x = clamp(ball.p.x + ball.v.x * tt, -1.2, 1.2);
        me.target.z = sgn * 1.75;
        if (!me.armed && !(me.stroke && !me.stroke.contactDone) && this.lastDecisionRally !== sim.rallyHits && tt < 0.8) {
          this.lastDecisionRally = sim.rallyHits;
          const { aim } = this.chooseAim(sim, me, 'push', ball.p.y);
          sim.requestSwing(me.index, 'push', aim, pr.err * 1.4, 1.3);
        }
      }
      return;
    }
    const cp = tr.p[kc];
    // aim the paddle centre where the ball will be (slightly behind it along the stroke direction)
    me.target.x = cp.x;
    me.target.z = cp.z + sgn * (BALL_R + 0.06);
    me.target.y = clamp(cp.y - 0.04, TOP - 0.1, TOP + 0.45);
    const timeToContact = kc * STEP - pr.reaction;
    if (timeToContact < 0.95 && !me.armed && !(me.stroke && !me.stroke.contactDone) && this.lastDecisionRally !== sim.rallyHits) {
      this.lastDecisionRally = sim.rallyHits;
      const type = this.chooseType({ p: cp, v: tr.v[kc], w: tr.w[kc] }, me);
      const { aim } = this.chooseAim(sim, me, type, cp.y);
      // a slip: now and then the swing itself goes wrong (mistimed / mis-angled), which is what ends rallies between equals
      const slip = this.rng() < pr.mistake * 0.7;
      sim.requestSwing(me.index, type, aim, slip ? pr.err * 6 + 0.5 : pr.err, 1.3);
    }
  }
}

export function attachAI(sim: MatchSim, i: 0 | 1, difficulty: Difficulty, personality: Personality, seed = 11) {
  const brain = new AIBrain(difficulty, personality, seed);
  brain.attach(sim, sim.players[i]);
  return brain;
}
void v3;
