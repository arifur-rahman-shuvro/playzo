import { BALL_R, PADDLE_RADIUS, STEP, TOP } from './constants';
import { Engine, v3, type PhysEvent, type V3 } from './engine';
import { DEFAULT_CONFIG, RuleEngine, type FaultReason, type MatchConfig } from './rules';
import { clamp, findContact, findServeContact, paddleFrame, predict, solveStroke, type Aim, type Envelope, type StrokeType } from './stroke';

/** Humans can reach over the table for short balls and well behind the end line. */
export const HUMAN_REACH: Envelope = { zMin: 0.12, zMax: 2.7, xMax: 1.6, yMin: TOP - 0.12, yMax: TOP + 0.6 };
const AUTO_R = 0.6; // bat within this distance (m) of the contact point: the return is made without a click

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export type SimState = 'serve' | 'rally' | 'pointPause' | 'gameBreak' | 'matchOver';

export type SimEvent =
  | { type: 'hit'; player: 0 | 1; speed: number; offCentre: number; stroke: StrokeType }
  | { type: 'bounce'; side: 0 | 1; speed: number }
  | { type: 'net'; cord: boolean; speed: number }
  | { type: 'floor'; speed: number }
  | { type: 'toss'; player: 0 | 1 }
  | { type: 'whiff'; player: 0 | 1 }
  | { type: 'valid-serve' }
  | { type: 'let' }
  | { type: 'point'; winner: 0 | 1; reason: FaultReason; score: [number, number] }
  | { type: 'game'; winner: 0 | 1; games: [number, number] }
  | { type: 'match'; winner: 0 | 1 }
  | { type: 'serve-ready'; server: 0 | 1 };

export interface Swing { type: StrokeType; aim: Aim; err: number; armedAt: number; expires: number }

interface ActiveStroke {
  t0: number; D: number; p0: V3; v0: V3; pc: V3; vp: V3; n0: V3; n1: V3; type: StrokeType; contactDone: boolean;
}

export interface PlayerCtl {
  index: 0 | 1;
  /** Idle position the paddle glides towards (x,z; y is the rest height). */
  target: V3;
  vmax: number;
  vStroke: number;
  stroke: ActiveStroke | null;
  armed: Swing | null;
  /** Visual: paddle normal blend used outside strokes. */
  restN: V3;
  /** Face used for rendering/animation (updated each step). */
  swingPhase: number;
  /** Latest aim derived from the pointer (set by the input layer). */
  hint: Aim | null;
  /** After hitting the ball a human's bat is intangible for a moment so it can't hit it twice while swinging back. */
  lockUntil: number;
  brain: { think: (sim: MatchSim, me: PlayerCtl, dt: number) => void } | null;
}

const REST_Y = TOP + 0.2;
const STAND_Z = 1.95;
export const HOLD_Z = 1.48;
const TOSS_V = 3.4;

export class MatchSim {
  engine = new Engine();
  rules: RuleEngine;
  state: SimState = 'serve';
  time = 0;
  tossed = false;
  stateT = 0;
  events: SimEvent[] = [];
  players: [PlayerCtl, PlayerCtl];
  rng: () => number;
  lastPoint: { winner: 0 | 1; reason: FaultReason } | null = null;
  /** Previous-step snapshot for render interpolation. */
  prev = { ball: v3(), p0: v3(), p1: v3() };
  private acc = 0;
  private thinkAcc = 0;
  private commitAcc = 0;
  rallyHits = 0;
  longestRally = 0;
  /** Event counters (diagnostics / tests). */
  stats: Record<string, number> = {};
  /** Debug hook: called with every committed stroke plan. */
  onPlan?: (info: Record<string, unknown>) => void;

  constructor(public config: MatchConfig = DEFAULT_CONFIG, firstServer: 0 | 1 = 0, seed = 1) {
    this.rng = mulberry32(seed);
    this.rules = new RuleEngine(firstServer, config);
    const mk = (i: 0 | 1): PlayerCtl => ({
      index: i, target: v3(0, REST_Y, i === 0 ? STAND_Z : -STAND_Z), vmax: 14, vStroke: 11, stroke: null, armed: null, hint: null, lockUntil: 0,
      restN: v3(0, 0.25, i === 0 ? -1 : 1), swingPhase: 0, brain: null,
    });
    this.players = [mk(0), mk(1)];
    this.resetForServe();
  }

  // ---------- setup ----------
  paddle(i: 0 | 1) { return this.engine.paddles[i]; }

  resetForServe() {
    this.rules.startServe();
    this.state = 'serve';
    this.stateT = 0;
    this.tossed = false;
    this.rallyHits = 0;
    for (const c of this.players) {
      const sgn = c.index === 0 ? 1 : -1;
      c.stroke = null; c.armed = null;
      c.target = v3(0, REST_Y, sgn * STAND_Z);
      const P = this.engine.paddles[c.index];
      P.oneSided = true; P.active = true; P.pos = v3(0, REST_Y, sgn * STAND_Z); P.vel = v3(); P.n = v3(0, 0.25, -sgn); P.radius = PADDLE_RADIUS;
    }
    const s = this.rules.server;
    this.engine.ball = { p: v3(0, TOP + 0.16, (s === 0 ? 1 : -1) * HOLD_Z), v: v3(), w: v3() };
    this.events.push({ type: 'serve-ready', server: s });
  }

  // ---------- human / AI commands ----------
  setTarget(i: 0 | 1, x: number, z: number) {
    const sgn = i === 0 ? 1 : -1;
    const c = this.players[i];
    const human = !c.brain;
    c.target.x = clamp(x, human ? -1.6 : -1.35, human ? 1.6 : 1.35);
    const zz = clamp(sgn * z, human ? 0.12 : 0.95, human ? 2.8 : 2.55) * sgn;
    c.target.z = zz;
  }

  /** Serve: first call tosses the ball. */
  toss(i: 0 | 1): boolean {
    if (this.state !== 'serve' || this.rules.server !== i || this.tossed) return false;
    this.tossed = true;
    this.engine.ball.v = v3((this.rng() - 0.5) * 0.06, TOSS_V, (this.rng() - 0.5) * 0.06);
    this.events.push({ type: 'toss', player: i });
    return true;
  }

  /** Arm a stroke: it is committed as soon as a hittable contact appears within the commit window. */
  requestSwing(i: 0 | 1, type: StrokeType, aim: Aim, err: number, window = 0.55) {
    const c = this.players[i];
    if (c.stroke && !c.stroke.contactDone) return;
    if (!c.brain && type !== 'serve') {
      // human clicked with no ball to hit: swing now so the click always feels like a swing
      const tr = predict(this.engine.ball, 1.6);
      const kc = findContact(tr, i, Math.ceil(0.09 / STEP), HUMAN_REACH, this.alreadyBounced(i));
      const ok = kc >= 0 && kc * STEP <= 1.3 && (this.state === 'rally' || this.state === 'serve');
      if (!ok) { c.armed = null; this.events.push({ type: 'whiff', player: i }); this.startWhiff(c); return; }
      window = Math.max(window, kc * STEP + 0.3);
    }
    if (!c.brain) aim = { ...aim, spinBias: true };
    c.armed = { type, aim, err, armedAt: this.time, expires: this.time + window };
  }

  // ---------- stepping ----------
  update(dt: number) {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) { this.acc -= STEP; this.stepOnce(); }
  }
  get alpha() { return this.acc / STEP; }

  private stepOnce() {
    const eng = this.engine;
    this.prev.ball = { ...eng.ball.p }; this.prev.p0 = { ...eng.paddles[0].pos }; this.prev.p1 = { ...eng.paddles[1].pos };
    this.stateT += STEP;

    // AI think @ ~30 Hz, stroke commit check @ 60 Hz
    this.thinkAcc += STEP; this.commitAcc += STEP;
    if (this.thinkAcc >= 1 / 30) {
      this.thinkAcc = 0;
      for (const c of this.players) c.brain?.think(this, c, 1 / 30);
    }
    if (this.commitAcc >= 1 / 60) {
      this.commitAcc = 0;
      for (const c of this.players) { if (!c.armed) this.autoReturn(c); if (c.armed) this.tryCommit(c); }
      this.autoServeHit();
    }
    for (const c of this.players) this.updatePaddle(c);

    const held = this.state === 'serve' && !this.tossed;
    if (held) {
      const sv = this.rules.server;
      const P = eng.paddles[sv];
      eng.ball.p.x = clamp(P.pos.x, -0.6, 0.6); eng.ball.p.y = TOP + 0.16; eng.ball.p.z = (sv === 0 ? 1 : -1) * HOLD_Z;
      eng.ball.v = v3(); eng.ball.w = v3();
    } else {
      eng.step(STEP);
      this.hallBounds();
    }
    this.time += STEP;
    // integrate paddles after the step (engine consumed pos(start)+vel*dt)
    for (const c of this.players) {
      const P = eng.paddles[c.index];
      P.pos.x += P.vel.x * STEP; P.pos.y += P.vel.y * STEP; P.pos.z += P.vel.z * STEP;
    }
    const evs = eng.events.splice(0);
    for (const ev of evs) this.onPhysEvent(ev);
    this.advanceState();
  }

  private hallBounds() {
    const b = this.engine.ball;
    if (Math.abs(b.p.x) > 5.7) { b.p.x = Math.sign(b.p.x) * 5.7; b.v.x *= -0.4; }
    if (Math.abs(b.p.z) > 8.7) { b.p.z = Math.sign(b.p.z) * 8.7; b.v.z *= -0.4; }
    if (b.p.y > 5.3) { b.p.y = 5.3; b.v.y *= -0.4; }
    if (b.p.y <= BALL_R + 1e-3 && Math.hypot(b.v.x, b.v.y, b.v.z) < 0.15) { b.v = v3(); b.w = v3(); }
  }

  private onPhysEvent(ev: PhysEvent) {
    const r = this.rules.onEvent(ev);
    const sk = ev.type === 'paddle' ? `hit${ev.player}` : ev.type;
    this.stats[sk] = (this.stats[sk] ?? 0) + 1;
    if (ev.type === 'paddle') {
      const c = this.players[ev.player];
      const st = c.stroke?.type ?? 'drive';
      if (c.stroke) c.stroke.contactDone = true;
      c.lockUntil = this.time + 0.22;
      this.events.push({ type: 'hit', player: ev.player, speed: ev.speed, offCentre: ev.offCentre, stroke: st });
      this.rallyHits++;
      this.longestRally = Math.max(this.longestRally, this.rallyHits);
    } else if (ev.type === 'table') this.events.push({ type: 'bounce', side: ev.side, speed: ev.speed });
    else if (ev.type === 'net' || ev.type === 'netcord') this.events.push({ type: 'net', cord: ev.type === 'netcord', speed: ev.speed });
    else if (ev.type === 'floor') this.events.push({ type: 'floor', speed: ev.speed });
    if (!r) return;
    if (r.kind === 'valid-serve') { this.state = 'rally'; this.stateT = 0; this.events.push({ type: 'valid-serve' }); }
    else if (r.kind === 'let') { this.events.push({ type: 'let' }); this.beginPause('pointPause', true); }
    else if (r.kind === 'point') {
      this.lastPoint = { winner: r.winner, reason: r.reason };
      this.events.push({ type: 'point', winner: r.winner, reason: r.reason, score: [...this.rules.score] as [number, number] });
      for (const c of this.players) { c.armed = null; }
      if (this.rules.gameWinner !== null) {
        this.events.push({ type: 'game', winner: this.rules.gameWinner, games: [...this.rules.games] as [number, number] });
        if (this.rules.matchWinner !== null) this.events.push({ type: 'match', winner: this.rules.matchWinner });
      }
      this.beginPause('pointPause', false);
    }
  }

  private letPending = false;
  private beginPause(state: SimState, isLet: boolean) {
    this.state = state; this.stateT = 0; this.letPending = isLet;
  }

  private advanceState() {
    if (this.state === 'pointPause' && this.stateT > (this.letPending ? 1.0 : 1.7)) {
      if (this.rules.matchWinner !== null) { this.state = 'matchOver'; this.stateT = 0; return; }
      if (this.rules.gameWinner !== null) { this.state = 'gameBreak'; this.stateT = 0; return; }
      this.resetForServe();
    } else if (this.state === 'gameBreak' && this.stateT > 3.2) {
      this.rules.nextGame();
      this.resetForServe();
    } else if (this.state === 'rally' && this.rules.phase === 'serve') {
      this.state = 'serve';
    } else if (this.state === 'serve' && this.tossed && this.stateT > 6 && this.rules.phase === 'serve') {
      // ball stuck (e.g. rolling along the net): call a let
      this.events.push({ type: 'let' });
      this.beginPause('pointPause', true);
    }
  }

  /** A human whose bat is close to where the ball will be gets the return made for them (timing + face angle) — no click needed. */
  /** Tests can turn the assisted return off to look at the raw block. */
  autoReturnEnabled = true;
  private autoReturn(c: PlayerCtl) {
    if (!this.autoReturnEnabled) return;
    if (c.brain || (c.stroke && !c.stroke.contactDone)) return;
    const recv = this.state === 'serve' && this.tossed && this.rules.server !== c.index && this.rules.stage !== 'toss';
    if (this.state !== 'rally' && !recv) return;
    if (this.rules.lastHitter === c.index) return;
    const sgn = c.index === 0 ? 1 : -1;
    const b = this.engine.ball;
    if (!(b.v.z * sgn > 0 || b.p.z * sgn > 0.05)) return;
    const tr = predict(b, 1.2);
    const kc = findContact(tr, c.index, Math.ceil(0.09 / STEP), HUMAN_REACH, this.alreadyBounced(c.index));
    if (kc < 0 || kc * STEP > 0.42) return;
    const P = this.engine.paddles[c.index];
    const cp = tr.p[kc];
    const dist = Math.hypot(cp.x - P.pos.x, cp.z - P.pos.z);
    if (dist > AUTO_R) return;
    const aim = c.hint ?? { x: 0, z: -sgn * 1.0 };
    c.armed = { type: cp.y > TOP + 0.09 ? 'drive' : 'push', aim: { ...aim, spinBias: true }, err: 0.3 + dist * 0.5, armedAt: this.time, expires: this.time + 0.5 };
  }

  /** Server that has tossed but not committed a hit: hit automatically (lower quality) so a serve is never impossible. */
  private autoServeHit() {
    if (this.state !== 'serve' || !this.tossed || this.rules.stage !== 'toss') return;
    const sv = this.rules.server;
    const c = this.players[sv];
    if (c.stroke || (c.armed && this.time <= c.armed.expires)) return;
    const b = this.engine.ball;
    if (b.v.y < 0 && b.p.y < TOP + 0.34) {
      this.requestSwing(sv, 'serve', { x: (this.rng() - 0.5) * 0.7, z: (sv === 0 ? -1 : 1) * 0.95 }, 0.55, 0.4);
    }
  }

  // ---------- strokes ----------
  private tryCommit(c: PlayerCtl) {
    const sw = c.armed!;
    if (this.time > sw.expires) { c.armed = null; this.events.push({ type: 'whiff', player: c.index }); this.startWhiff(c); return; }
    const b = this.engine.ball;
    const serve = sw.type === 'serve';
    if (serve && (this.state !== 'serve' || !this.tossed)) return;
    if (!serve && (this.state !== 'rally' && !(this.state === 'serve'))) return;
    if (!serve && this.state === 'serve') {
      // receiver may arm during the serve; only the receiver, and only after the ball passed the net
    }
    const tr = predict(b, serve ? 1.4 : 1.6);
    const kMin = Math.ceil((serve ? 0.025 : 0.09) / STEP);
    const kc = serve ? findServeContact(tr, kMin, 0.3, 0.05) : findContact(tr, c.index, kMin, c.brain ? undefined : HUMAN_REACH, this.alreadyBounced(c.index));
    if (kc < 0) return;
    const lead = kc * STEP;
    if (lead > (c.brain ? 0.34 : 0.44)) return; // wait until it is close
    const ball = { p: tr.p[kc], v: tr.v[kc], w: tr.w[kc] };
    const sol = solveStroke(ball, c.index, sw.type, sw.aim);
    // execution noise (human positioning/timing + difficulty)
    const P = this.engine.paddles[c.index];
    const off = BALL_R + 0.002;
    const dist = Math.hypot(ball.p.x - sol.n.x * off - P.pos.x, ball.p.z - sol.n.z * off - P.pos.z);
    let err = sw.err;
    err += clamp((dist - 0.5) / 1.2, 0, 1) * 0.5;
    if (lead < 0.14) err += 0.25;
    const g = () => gauss(this.rng);
    const cand = {
      s: Math.max(1.2, sol.s * (1 + g() * 0.012 * err * 3)),
      phi: sol.phi + g() * 0.03 * err * 2,
      beta: sol.beta,
      psi: sol.psi + g() * 0.035 * err * 2,
    };
    const f = paddleFrame(c.index, cand);
    const pc = v3(ball.p.x - f.n.x * off, ball.p.y - f.n.y * off, ball.p.z - f.n.z * off);
    // reachability
    const reach = c.vStroke * lead + 0.04;
    const dx = pc.x - P.pos.x, dz = pc.z - P.pos.z, dy = pc.y - P.pos.y;
    const d3 = Math.hypot(dx, dy, dz);
    if (d3 > reach) { const k = reach / d3; pc.x = P.pos.x + dx * k; pc.y = P.pos.y + dy * k; pc.z = P.pos.z + dz * k; }
    c.stroke = { t0: this.time, D: lead, p0: { ...P.pos }, v0: { ...P.vel }, pc, vp: f.vp, n0: { ...P.n }, n1: f.n, type: sw.type, contactDone: false };
    this.onPlan?.({ t: this.time, player: c.index, type: sw.type, lead, score: sol.score, landing: sol.landing, aim: sw.aim, s: cand.s, solS: sol.s, err, dist, clamped: d3 > reach, ball });
    c.armed = null;
  }

  private startWhiff(c: PlayerCtl) {
    const P = this.engine.paddles[c.index];
    const dir = c.index === 0 ? -1 : 1;
    const f = paddleFrame(c.index, { s: 6, phi: 0.1, beta: 0.6, psi: 0 });
    const pc = v3(P.pos.x, P.pos.y, P.pos.z + dir * 0.18);
    c.stroke = { t0: this.time, D: 0.16, p0: { ...P.pos }, v0: { ...P.vel }, pc, vp: f.vp, n0: { ...P.n }, n1: f.n, type: 'drive', contactDone: true };
  }

  /** The ball has already bounced on player i's side (it is now only waiting to be hit). */
  alreadyBounced(i: 0 | 1): boolean {
    return this.state === 'rally' && this.rules.phase === 'rally' && this.rules.lastHitter !== i && this.rules.bouncedOpp;
  }

  /** Would a racket touch by player i be legal right now? */
  canTouch(i: 0 | 1): boolean {
    const r = this.rules;
    if (this.state === 'serve') { const st = this.players[i].stroke; return r.server === i && this.tossed && r.stage === 'toss' && !!st && !st.contactDone; }
    if (this.state === 'rally') return r.phase === 'rally' && r.lastHitter !== i && r.bouncedOpp;
    return false;
  }

  private updatePaddle(c: PlayerCtl) {
    const P = this.engine.paddles[c.index];
    const st = c.stroke;
    // a human's bat is always a solid object (no ball ever passes through it); the AI's bat is only live while it swings
    // A bat is a solid object whenever a hit by it would be LEGAL (so a ball can never pass through it then);
    // when a touch would be a fault (before the ball bounced on its side, just after its own hit) it is a ghost, never a trap.
    P.active = this.canTouch(c.index) && this.time >= c.lockUntil;
    if (st) {
      const t = this.time - st.t0;
      if (t <= st.D) {
        const u = t / st.D, u2 = u * u, u3 = u2 * u;
        const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
        const d00 = 6 * u2 - 6 * u, d10 = 3 * u2 - 4 * u + 1, d01 = -6 * u2 + 6 * u, d11 = 3 * u2 - 2 * u;
        const D = st.D;
        for (const k of ['x', 'y', 'z'] as const) {
          P.pos[k] = h00 * st.p0[k] + h10 * st.v0[k] * D + h01 * st.pc[k] + h11 * st.vp[k] * D;
          P.vel[k] = (d00 * st.p0[k] + d10 * st.v0[k] * D + d01 * st.pc[k] + d11 * st.vp[k] * D) / D;
        }
        // visible wind-up: a bump that is zero (with zero slope) at the moment of contact, so the hit itself is unchanged
        const back = c.index === 0 ? 1 : -1;
        const bg = (1 - u) * (1 - u) * u, bgd = (1 - u) * (1 - 3 * u);
        const sc = st.type === 'serve' ? 1.5 : st.type === 'push' ? 2.2 : 2.9; // wind-up size
        const lift = st.type === 'push' ? 0.5 : st.type === 'serve' ? 0.2 : -0.45;
        P.pos.z += back * sc * 0.55 * bg; P.pos.y += lift * 0.55 * bg;
        P.vel.z += back * sc * 0.55 * bgd / D; P.vel.y += lift * 0.55 * bgd / D;
        const w = u * u * (3 - 2 * u);
        P.n.x = st.n0.x + (st.n1.x - st.n0.x) * w; P.n.y = st.n0.y + (st.n1.y - st.n0.y) * w; P.n.z = st.n0.z + (st.n1.z - st.n0.z) * w;
        const l = Math.hypot(P.n.x, P.n.y, P.n.z) || 1; P.n.x /= l; P.n.y /= l; P.n.z /= l;
        c.swingPhase = u * 0.5;
      } else {
        const tt = t - st.D, tau = 0.1, e = Math.exp(-tt / tau);
        for (const k of ['x', 'y', 'z'] as const) {
          P.pos[k] = st.pc[k] + st.vp[k] * tau * (1 - e);
          P.vel[k] = st.vp[k] * e;
        }
        P.n = { ...st.n1 };
        c.swingPhase = 0.5 + Math.min(0.5, tt / 0.3);
        if (tt > 0.3) { c.stroke = null; c.swingPhase = 0; }
      }
      return;
    }
    // idle: spring towards target, speed-limited
    if (!c.brain) {
      const sgn = c.index === 0 ? 1 : -1;
      const b = this.engine.ball;
      const zz = b.p.z * sgn;
      const incoming = b.v.z * sgn > 0.3 || (zz > 0.2 && zz < 2.9 && this.state === 'rally');
      c.target.y = incoming && zz > 0.2 && zz < 2.9 ? clamp(b.p.y, TOP + 0.08, TOP + 0.5) : REST_Y;
      if (this.state === 'serve' && this.tossed && this.rules.server === c.index && this.rules.stage === 'toss') {
        // serving: the bat drifts under the tossed ball so the hit is always reachable
        c.target.x = clamp(b.p.x, -0.6, 0.6); c.target.z = b.p.z + sgn * 0.28; c.target.y = clamp(b.p.y, TOP + 0.12, TOP + 0.45);
      }
    }
    let vmaxEff = c.vmax;
    if (!c.brain && this.canTouch(c.index)) {
      // slow down when the bat is on the ball so a flick can't smash it out (the assisted return does the hitting)
      const bb = this.engine.ball.p; const dd = Math.hypot(bb.x - P.pos.x, bb.y - P.pos.y, bb.z - P.pos.z);
      if (dd < 0.5) vmaxEff = 3.2;
    }
    const kp = c.brain ? 9 : 32;
    let wx = (c.target.x - P.pos.x) * kp, wy = (c.target.y - P.pos.y) * kp, wz = (c.target.z - P.pos.z) * kp;
    const sp = Math.hypot(wx, wy, wz);
    if (sp > vmaxEff) { const k = vmaxEff / sp; wx *= k; wy *= k; wz *= k; }
    const a = (c.brain ? 40 : 200) * STEP;
    const ax = wx - P.vel.x, ay = wy - P.vel.y, az = wz - P.vel.z;
    const al = Math.hypot(ax, ay, az);
    const k = al > a ? a / al : 1;
    P.vel.x += ax * k; P.vel.y += ay * k; P.vel.z += az * k;
    // relax face towards rest
    let tn = c.restN, nk = 0.1;
    if (!c.brain && this.canTouch(c.index)) {
      // a block (no planned stroke): tilt the face so the ball leaves low and towards the other end, never popping up
      const sgn = c.index === 0 ? 1 : -1; const b = this.engine.ball;
      const ax = c.hint?.x ?? 0, az = -sgn * 1.0;
      const dx = ax - b.p.x, dz = az - b.p.z, dl = Math.hypot(dx, dz) || 1;
      const sv = 5, el = Math.tan(20 / 57.3);
      const vx = dx / dl * sv - b.v.x, vy = el * sv - b.v.y, vz = dz / dl * sv - b.v.z;
      const vl = Math.hypot(vx, vy, vz) || 1;
      tn = { x: vx / vl, y: vy / vl, z: vz / vl }; nk = 0.6;
    }
    P.n.x += (tn.x - P.n.x) * nk; P.n.y += (tn.y - P.n.y) * nk; P.n.z += (tn.z - P.n.z) * nk;
    c.swingPhase = 0;
  }
}
