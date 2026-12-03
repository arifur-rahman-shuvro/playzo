import type { Difficulty } from '@/types/game';
import { resolveBat, type Contact, type Quality, type ShotAim } from './bat';
import {
  BAT_CREASE_Z, BAT_STAND_Z, BOWL_CREASE_Z, HIT_Z, KEEPER_Z, PITCH_HALF, RUN_REACT, RUN_T, STEP, STUMP_HALF, SWING_T,
} from './constants';
import { Engine, type PhysEvent } from './engine';
import { makeDelivery, type Delivery, type DeliverySpec, RELEASE_Y, RELEASE_Z } from './bowling';
import { homePositions, type FieldPreset } from './field';
import { FIELD_SKILL, planRuns, resolvePlay, simulatePath, type Fielder, type Play } from './play';
import { mulberry32, type Rng } from './rng';

export interface MatchConfig { overs: number; wickets: number }
export type Team = 0 | 1;
export type Phase = 'ready' | 'runup' | 'flight' | 'play' | 'dead' | 'break' | 'over';

export interface BallRecord { label: string; runs: number; extras: number; wicket: string | null; legal: boolean }
export interface Innings {
  batting: Team;
  runs: number;
  wickets: number;
  legalBalls: number;
  log: BallRecord[];
  /** labels of the current over */
  over: string[];
  target: number | null;
  done: boolean;
}
export interface BatterCard { runs: number; balls: number; out: boolean; fours: number; sixes: number }

export type SimEvent =
  | { type: 'release'; speed: number; bowl: string }
  | { type: 'bounce'; surface: 'pitch' | 'grass'; speed: number; n: number }
  | { type: 'swing'; quality: Quality | 'air' }
  | { type: 'contact'; contact: Contact; speed: number }
  | { type: 'pad'; speed: number }
  | { type: 'stumps' }
  | { type: 'fielded'; by: number }
  | { type: 'caught'; by: number }
  | { type: 'rope'; runs: 4 | 6 }
  | { type: 'run'; n: number }
  | { type: 'wicket'; how: 'bowled' | 'caught' | 'lbw' | 'runout' }
  | { type: 'wide' }
  | { type: 'noball' }
  | { type: 'ball'; record: BallRecord }
  | { type: 'overEnd' }
  | { type: 'inningsEnd'; summary: string }
  | { type: 'matchEnd'; winner: Team | null; summary: string };

export interface Swing { t0: number; tArrive: number; aim: ShotAim; tau: number; done: boolean; contact: Contact | null; air: boolean }

const HUMAN_FIELD = { ...FIELD_SKILL.medium, speed: 7.0, react: 0.05, catchP: 0.8, acc: 0.6 };
const RUNUP_T = 1.05;
const DEAD_T = 1.7;
const BREAK_T = 3.2;

const fresh = (batting: Team): Innings => ({ batting, runs: 0, wickets: 0, legalBalls: 0, log: [], over: [], target: null, done: false });
const freshCards = (): BatterCard[] => Array.from({ length: 11 }, () => ({ runs: 0, balls: 0, out: false, fours: 0, sixes: 0 }));

export class MatchSim {
  engine = new Engine();
  config: MatchConfig;
  rng: Rng;
  phase: Phase = 'ready';
  innings: [Innings, Innings];
  cur: 0 | 1 = 0;
  /** Skill of the team that is FIELDING right now (set by the app: human sides field at a fixed 'medium'). */
  fieldDifficulty: Difficulty = 'medium';
  /** Aggressiveness of the batters' run calls (0..1). */
  batterRisk = 0.3;
  /** Batter timing assistance 0..1 (human: friendly; AI: its own error model is applied instead). */
  assist = 0.3;
  events: SimEvent[] = [];
  time = 0;
  phaseT = 0;
  readyT = 2.2;
  fielders: Fielder[] = [];
  preset: FieldPreset = 'balanced';
  cards: BatterCard[] = freshCards();
  /** First innings batting cards (kept for the scorecard). */
  firstCards: BatterCard[] | null = null;
  striker = 0; nonStriker = 1; nextIn = 2;
  delivery: Delivery | null = null;
  swing: Swing | null = null;
  play: Play | null = null;
  playT = 0;
  freeHit = false;
  /** Batter body position (for rendering + pad). */
  batter = { x: -0.28, z: BAT_STAND_Z };
  /** Batters' positions along the pitch for rendering (striker, non-striker). */
  runners: { z: number; x: number }[] = [{ z: BAT_CREASE_Z, x: -0.28 }, { z: BOWL_CREASE_Z, x: 0.6 }];
  /** Ball holder while a fielder has it. */
  heldBy: number | null = null;
  lastCaught = false;
  pitchX = 0;
  pitchedLeg = false;
  private acc = 0;
  private bowlRecord: { runs: number; extras: number; wicket: string | null; legal: boolean; label: string } = { runs: 0, extras: 0, wicket: null, legal: true, label: '' };
  private judged = false;
  private contactMade = false;
  private shotOffered = false;
  private throwDone = false;
  private runsAnnounced = 0;
  /** True when the human batter calls the runs (Space = run, X = stay/return) instead of the automatic run logic. */
  manualRuns = false;
  /** True when the human is the fielding side (vs AI) and steers one fielder per ball. */
  humanField = false;
  ctl: number | null = null;
  ctlTarget: { x: number; z: number } | null = null;
  private diveUntil = -1;
  private awaitingThrow = false;
  private awaitT0 = 0;
  private diveCool = 0;
  manualRuns0 = false;
  man = { state: 'idle' as 'idle' | 'run' | 'back', k: 0, t0: 0, queued: false, backT0: 0, backDur: 0, p0: 0 };
  private runOutDone = false;
  private fieldedDone = false;
  private ropeDone = false;
  private playRecordedWicket = false;
  private ended = false;
  private overDone = false;
  private flightT = 0;
  /** Seconds the human batter took (for tests): swing history */
  swingsMade = 0;
  /** Increments with every delivery (AI uses it to plan once per ball). */
  deliveryNo = 0;

  constructor(config: MatchConfig, firstBat: Team, seed: number) {
    this.config = config;
    this.rng = mulberry32(seed);
    this.innings = [fresh(firstBat), fresh(firstBat === 0 ? 1 : 0)];
    this.resetField();
    this.parkBall();
  }

  get inn(): Innings { return this.innings[this.cur]; }
  get battingTeam(): Team { return this.inn.batting; }
  get bowlingTeam(): Team { return this.inn.batting === 0 ? 1 : 0; }
  get ballsLeft(): number { return this.config.overs * 6 - this.inn.legalBalls; }
  get required(): number | null { return this.inn.target === null ? null : this.inn.target - this.inn.runs; }
  canBowl(): boolean { return this.phase === 'ready' && this.readyT <= 0; }
  canSwing(): boolean { return (this.phase === 'runup' || this.phase === 'flight') && !this.swing; }

  setField(p: FieldPreset) { this.preset = p; }

  private resetField() {
    const homes = homePositions(this.preset);
    this.fielders = homes.map((h, i) => ({ id: i, role: i === 0 ? 'keeper' : i === 1 ? 'bowler' : 'field', x: h.x, z: h.z }));
  }

  private parkBall() {
    const b = this.engine.ball;
    b.p = { x: 0, y: 1.4, z: RELEASE_Z - 0.5 }; b.v = { x: 0, y: 0, z: 0 }; b.w = { x: 0, y: 0, z: 0 };
    this.engine.stopped = true; this.engine.pad.on = false;
  }

  // -------- controller API -------------------------------------------------------------------------------------------
  /** The bowler starts the run-up. The delivery is solved immediately so AI/UI can inspect it. */
  bowl(spec: DeliverySpec): boolean {
    if (!this.canBowl()) return false;
    this.delivery = makeDelivery(spec);
    this.deliveryNo++;
    this.phase = 'runup'; this.phaseT = 0;
    this.swing = null; this.play = null; this.judged = false; this.contactMade = false; this.shotOffered = false;
    this.bowlRecord = { runs: 0, extras: 0, wicket: null, legal: true, label: '' };
    this.runsAnnounced = 0; this.runOutDone = false; this.fieldedDone = false; this.ropeDone = false; this.throwDone = false;
    this.playRecordedWicket = false; this.heldBy = null; this.flightT = 0;
    this.runners = [{ z: BAT_CREASE_Z, x: -0.28 }, { z: BOWL_CREASE_Z, x: 0.6 }];
    return true;
  }

  /** During the run-up the bowler may still adjust the delivery (release timing sets accuracy). */
  retarget(spec: DeliverySpec): boolean {
    if (this.phase !== 'runup') return false;
    this.delivery = makeDelivery(spec);
    return true;
  }

  /**
   * The batter commits to a shot. In the run-up an early swing is a wasted air shot. In flight the bat arrives SWING_T later
   * (pulled towards the ideal moment by the timing assistance).
   */
  swingAt(aim: ShotAim, assist = this.assist): boolean {
    if (!this.canSwing()) return false;
    this.swingsMade++;
    this.shotOffered = true;
    if (this.phase === 'runup' || !this.delivery) {
      this.swing = { t0: this.time, tArrive: this.time + SWING_T, aim, tau: 9, done: false, contact: null, air: true };
      return true;
    }
    const tIdeal = this.predictIdeal();
    const tArrive0 = this.time + SWING_T;
    const tau = tArrive0 - tIdeal;
    const eff = tau * (1 - assist * Math.max(0, 1 - Math.abs(tau) / 0.22));
    const tArrive = Math.max(this.time + 0.05, tIdeal + eff);
    this.swing = { t0: this.time, tArrive, aim, tau: tArrive - tIdeal, done: false, contact: null, air: false };
    return true;
  }

  /** Time (sim clock) at which the ball reaches/reached the ideal hitting plane. */
  predictIdeal(): number {
    const b = this.engine.ball;
    if (b.p.z >= HIT_Z) return this.time - (b.p.z - HIT_Z) / Math.max(5, Math.abs(b.v.z));
    const e = this.engine.clone(); e.pad.on = false;
    for (let i = 0; i < 480; i++) { e.step(STEP); if (e.ball.p.z >= HIT_Z) return e.time; if (e.stopped) break; }
    return e.time;
  }

  // -------- stepping -------------------------------------------------------------------------------------------------
  update(dt: number) {
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= STEP) { this.acc -= STEP; this.step(); }
  }

  private emit(e: SimEvent) { this.events.push(e); }

  step() {
    this.time += STEP; this.phaseT += STEP;
    this.easeFielders();
    switch (this.phase) {
      case 'ready': this.readyT -= STEP; this.batterStance(); break;
      case 'runup': this.stepRunup(); break;
      case 'flight': this.stepFlight(); break;
      case 'play': this.stepPlay(); break;
      case 'dead': if (this.phaseT >= DEAD_T) this.afterDead(); break;
      case 'break': if (this.phaseT >= BREAK_T) this.afterBreak(); break;
      default: break;
    }
  }

  private batterStance() {
    this.batter.x += (-0.28 - this.batter.x) * 0.05;
    this.batter.z = BAT_STAND_Z;
  }

  private easeFielders() {
    if (this.phase === 'play') return;
    const homes = homePositions(this.preset);
    for (const f of this.fielders) {
      const h = homes[f.id];
      const dx = h.x - f.x, dz = h.z - f.z, d = Math.hypot(dx, dz);
      if (d < 1e-3) continue;
      const s = Math.min(d, 9 * STEP);
      f.x += (dx / d) * s; f.z += (dz / d) * s;
    }
  }

  private stepRunup() {
    this.batterStance();
    this.pollSwing();
    if (this.phaseT >= RUNUP_T) this.release();
  }

  private release() {
    const d = this.delivery!;
    const e = this.engine;
    e.ball.p = { ...d.p }; e.ball.v = { ...d.v }; e.ball.w = { ...d.w };
    e.swing = d.swing; e.resetFlight(); e.stopped = false; e.time = this.time; e.events = [];
    e.broken = [false, false];
    e.pad = { x: this.batter.x, z: this.batter.z, on: true };
    this.phase = 'flight'; this.phaseT = 0; this.flightT = 0; this.pitchX = 0; this.pitchedLeg = false;
    this.emit({ type: 'release', speed: d.speed, bowl: d.spec.type });
    // free-hit after a no-ball is set by the previous ball (this.freeHit)
  }

  private pollSwing() {
    const s = this.swing;
    if (!s || s.done) return;
    if (this.time < s.tArrive) return;
    s.done = true;
    if (s.air || this.phase !== 'flight' || !this.delivery) { this.emit({ type: 'swing', quality: 'air' }); return; }
    const c = resolveBat(this.engine.ball, s.tau, s.aim, this.rng, { length: this.delivery.spec.len });
    s.contact = c;
    this.emit({ type: 'swing', quality: c.quality });
    if (c.kind === 'miss' || !c.v || !c.w) return;
    // ball leaves the bat
    const e = this.engine;
    e.ball.v = { ...c.v }; e.ball.w = { ...c.w };
    e.swing = 0; e.resetFlight(); e.pad.on = false;
    this.contactMade = true;
    this.judge(false);
    this.emit({ type: 'contact', contact: c, speed: Math.hypot(c.v.x, c.v.y, c.v.z) });
    this.startPlay();
  }

  private stepFlight() {
    const e = this.engine;
    this.flightT += STEP;
    this.batterFootwork();
    this.pollSwing();
    if (this.phase !== 'flight') return;
    e.step(STEP);
    for (const ev of e.events.splice(0)) this.onPhys(ev);
    if (this.phase !== 'flight') return;
    const b = e.ball;
    // judge the delivery as it crosses the batter's plane
    if (!this.judged && b.p.z >= BAT_STAND_Z - 0.2) this.judge(true);
    if (b.p.z >= KEEPER_Z - 0.3 || e.stopped || this.flightT > 7 || (b.p.z > PITCH_HALF + 6)) {
      // keeper takes it: dead ball
      this.finishBall();
    }
  }

  /** No-ball (full toss above the waist) and wide (out of the batter's reach / over his head). A struck ball can only be a no-ball. */
  private judge(wideAllowed: boolean) {
    if (this.judged) return;
    this.judged = true;
    const b = this.engine.ball;
    if (this.engine.bounces === 0 && b.p.y > 1.15) { this.bowlRecord.extras += 1; this.bowlRecord.legal = false; this.bowlRecord.label = 'Nb'; this.emit({ type: 'noball' }); }
    else if (wideAllowed && (b.p.x > 1.25 || b.p.x < -1.0 || b.p.y > 2.1)) { this.bowlRecord.extras += 1; this.bowlRecord.legal = false; this.bowlRecord.label = 'Wd'; this.emit({ type: 'wide' }); }
  }

  private batterFootwork() {
    // the batter slides towards the line of the ball once a shot is offered (visual + reach); pad stays on the stance line for LBW
    if (!this.shotOffered) return;
    const tx = Math.max(-0.9, Math.min(1.1, this.engine.ball.p.x));
    this.batter.x += (tx - this.batter.x) * 0.12;
  }

  private onPhys(ev: PhysEvent) {
    switch (ev.type) {
      case 'bounce':
        if (ev.n === 1 && this.phase === 'flight' && !this.contactMade) { this.pitchX = ev.x; this.pitchedLeg = ev.x < -STUMP_HALF - 0.03; }
        this.emit({ type: 'bounce', surface: ev.surface, speed: ev.speed, n: ev.n });
        break;
      case 'stumps':
        this.emit({ type: 'stumps' });
        if (this.phase === 'flight' && ev.end === 1) {
          if (!this.freeHit) this.wicket('bowled');
          this.finishBall();
        }
        break;
      case 'pad': {
        this.emit({ type: 'pad', speed: ev.speed });
        if (this.phase !== 'flight') break;
        // LBW: would it have hit the stumps? pitched in line (not outside leg), impact in line (or no shot offered)
        const probe = this.engine.clone(); probe.pad.on = false;
        // undo the deflection: re-simulate from a straight continuation of the pre-impact velocity
        probe.ball.v = { ...ev.v }; probe.ball.p = { x: ev.x, y: ev.y, z: ev.z };
        let hits = false;
        for (let i = 0; i < 120; i++) {
          probe.step(STEP);
          if (probe.broken[1]) { hits = true; break; }
          if (probe.ball.p.z > PITCH_HALF + 0.3) break;
        }
        const inLine = Math.abs(ev.x) <= STUMP_HALF + 0.14 || !this.shotOffered;
        if (hits && !this.pitchedLeg && inLine && !this.freeHit) this.wicket('lbw');
        this.finishBall();
        break;
      }
      default: break;
    }
  }

  // -------- after contact: fielding, runs ----------------------------------------------------------------------------
  private startPlay() {
    const path = simulatePath(this.engine, 12);
    const skill = FIELD_SKILL[this.fieldDifficulty];
    this.play = resolvePlay(path, this.fielders, skill, this.rng, { freeHit: this.freeHit, batterRisk: this.batterRisk, manual: this.manualRuns });
    this.man = { state: 'idle', k: 0, t0: 0, queued: false, backT0: 0, backDur: 0, p0: 0 };
    this.ctl = this.humanField && this.play.outcome !== 'boundary' && this.play.outcome !== 'bowled' ? this.play.fielder : null;
    this.ctlTarget = null; this.awaitingThrow = false; this.diveUntil = -1;
    this.playT = 0; this.phase = 'play'; this.phaseT = 0; this.heldBy = null;
    this.throwDone = false;
    this.bowlRecord.legal = this.bowlRecord.legal; // wides cannot be hit
  }

  private get manual(): boolean { return this.manualRuns && !!this.play && this.play.outcome === 'runs'; }
  private manProgress(): number { return Math.max(0, Math.min(1, (this.playT - this.man.t0) / RUN_T)); }

  // ---- human fielding ------------------------------------------------------------------------------------------
  get diving(): boolean { return this.ctl !== null && this.playT < this.diveUntil; }
  get holding(): boolean { return this.awaitingThrow; }
  setCtlTarget(x: number, z: number) { if (this.ctl !== null) this.ctlTarget = { x, z }; }
  dive(): boolean { if (this.ctl === null || this.phase !== 'play' || this.playT < this.diveCool) return false; this.diveUntil = this.playT + 0.55; this.diveCool = this.playT + 1.4; return true; }
  cycleCtl() {
    if (this.phase !== 'play' || this.fieldedDone) return;
    const b = this.engine.ball.p;
    const order = this.fielders.filter((f) => f.id !== this.ctl).sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z));
    if (order.length) { this.ctl = order[0].id; this.ctlTarget = null; }
  }
  /** The fielder holding the ball throws to the bowler's end (0) or the keeper's end (1). */
  commandThrow(end: 0 | 1): boolean {
    if (!this.awaitingThrow || !this.play || this.ctl === null) return false;
    this.doThrow(end); return true;
  }
  private doThrow(end: 0 | 1) {
    const p = this.play!; const skill = HUMAN_FIELD;
    this.awaitingThrow = false;
    // the dangerous end is where the batters are heading; throwing there gives the usual run-out chance, the other end cannot run anyone out
    const danger = Math.hypot(p.collectPos.x, p.collectPos.z - PITCH_HALF) < Math.hypot(p.collectPos.x, p.collectPos.z + PITCH_HALF) ? 1 : 0;
    planRuns(p, skill, this.rng, { batterRisk: this.batterRisk, manual: this.manual, releaseDelay: this.playT - p.tCollect + 0.12, throwTo: end });
    if (p.throw && end !== danger && p.outcome === 'runout') { p.outcome = 'runs'; p.runs = Math.max(0, p.runDone.length); p.tRunOut = null; p.runOutBatter = null; p.throw.hits = false; }
    this.throwDone = false;
  }
  private stepHumanField(p: Play, t: number) {
    const f = this.fielders[this.ctl!];
    const b = this.engine.ball;
    if (this.awaitingThrow) { if (t - this.awaitT0 > 1.2) this.doThrow(Math.hypot(f.x, f.z - PITCH_HALF) < Math.hypot(f.x, f.z + PITCH_HALF) ? 1 : 0); return; }
    if (this.fieldedDone || this.heldBy !== null) return;
    if (p.outcome !== 'runs' && p.outcome !== 'caught') return;
    const diving = t < this.diveUntil;
    const R = diving ? 1.7 : 0.85;
    const d = Math.hypot(b.p.x - f.x, b.p.z - f.z);
    if (d > R) return;
    const air = this.engine.bounces === 0 && b.p.y >= 0.35 && b.p.y <= 2.4 && t > 0.05;
    const low = b.p.y <= 0.7 && Math.hypot(b.v.x, b.v.z) < 36;
    if (!air && !low) return;
    if (air) {
      const sp = Math.hypot(b.v.x, b.v.y, b.v.z);
      const pc = Math.max(0.3, HUMAN_FIELD.catchP - 0.2 * Math.max(0, sp / 30 - 0.5) - (diving ? 0.1 : 0));
      if (this.rng() > pc) { b.v.x *= 0.2; b.v.y = Math.min(b.v.y, 0) * 0.2; b.v.z *= 0.2; this.emit({ type: 'bounce', surface: 'grass', speed: 5, n: 1 }); return; }
    }
    // collected by the human-steered fielder
    this.fieldedDone = true; this.heldBy = f.id; p.fielder = f.id; p.tCollect = t; p.collectPos = { x: f.x, y: Math.max(0.3, b.p.y), z: f.z };
    if (air) {
      p.outcome = 'caught'; p.caughtBy = f.id; this.emit({ type: 'caught', by: f.id }); if (!this.freeHit) this.wicket('caught');
      p.throw = null; p.tEnd = t + 1.4; return;
    }
    if (p.outcome === 'caught') p.outcome = 'runs';
    this.emit({ type: 'fielded', by: f.id });
    p.throw = null; p.tEnd = Infinity; this.awaitingThrow = true; this.awaitT0 = t;
  }

  /** Human batter: take (or add) a run. */
  callRun(): boolean {
    if (this.phase !== 'play' || !this.manual) return false;
    const m = this.man;
    if (m.state === 'idle') { if (m.k >= 6) return false; m.state = 'run'; m.t0 = this.playT + (m.k === 0 ? RUN_REACT : 0.15); return true; }
    if (m.state === 'run' && this.manProgress() > 0.55) { m.queued = true; return true; }
    return false;
  }
  /** Human batter: stay in the crease / turn back (only possible in the first half of a run). */
  callStay(): boolean {
    if (this.phase !== 'play' || !this.manual) return false;
    const m = this.man;
    m.queued = false;
    if (m.state !== 'run') return false;
    const p = this.manProgress();
    if (p <= 0) { m.state = 'idle'; return true; }
    if (p < 0.5) { m.state = 'back'; m.backT0 = this.playT; m.backDur = Math.max(0.2, p * RUN_T); m.p0 = p; return true; }
    return false;
  }

  private stepManualRuns(p: Play, t: number) {
    const m = this.man;
    if (m.state === 'run' && t >= m.t0 + RUN_T) {
      m.k++; this.emit({ type: 'run', n: m.k });
      if (m.queued && m.k < 6) { m.queued = false; m.t0 = t; } else { m.queued = false; m.state = 'idle'; }
    } else if (m.state === 'back' && t >= m.backT0 + m.backDur) m.state = 'idle';
    // runner positions
    let frac = 0;
    if (m.state === 'run') frac = this.manProgress();
    else if (m.state === 'back') frac = m.p0 * (1 - (t - m.backT0) / m.backDur);
    const ease = frac * frac * (3 - 2 * frac);
    const place = (start: number) => { const from = m.k % 2 === 0 ? start : -start; return from + (-from - from) * ease; };
    this.runners[0].z = place(BAT_CREASE_Z); this.runners[1].z = place(BOWL_CREASE_Z);
    // the throw reaches the stumps: a batter caught between the creases is out if it hits
    if (p.throw && !this.runOutDone && t >= p.throw.tArrive && m.state !== 'idle' && frac > 0.02 && frac < 0.98) {
      this.runOutDone = true;
      const skill = FIELD_SKILL[this.fieldDifficulty];
      if (this.rng() < skill.acc) {
        p.outcome = 'runout'; p.runs = m.k; p.runOutBatter = m.k % 2 === 0 ? 0 : 1; p.tRunOut = t;
        this.emit({ type: 'stumps' }); this.wicket('runout');
      }
    }
  }

  private stepPlay() {
    const p = this.play!;
    const e = this.engine;
    this.playT += STEP;
    const t = this.playT;
    this.moveFielders(p, t);
    if (this.ctl !== null && this.humanField) this.stepHumanField(p, t);
    if (this.manual) this.stepManualRuns(p, t); else this.moveRunners(p, t);
    if (this.heldBy === null) { e.step(STEP); for (const ev of e.events.splice(0)) if (ev.type === 'bounce') this.emit({ type: 'bounce', surface: ev.surface, speed: ev.speed, n: ev.n }); }
    else { const f = this.fielders[this.heldBy]; e.ball.p = { x: f.x, y: 1.2, z: f.z }; e.ball.v = { x: 0, y: 0, z: 0 }; }
    // boundary
    if (p.outcome === 'boundary' && !this.ropeDone && p.ropeAt !== null && t >= p.ropeAt) { this.ropeDone = true; this.emit({ type: 'rope', runs: p.boundaryRuns as 4 | 6 }); }
    // inside edge onto the stumps
    if (p.outcome === 'bowled' && !this.playRecordedWicket && p.stumpsAt !== null && t >= p.stumpsAt) {
      this.playRecordedWicket = true; this.emit({ type: 'stumps' });
      if (!this.freeHit) this.wicket('bowled');
    }
    // fielded / caught
    if (p.fielder >= 0 && !this.fieldedDone && t >= p.tCollect && p.outcome !== 'boundary' && p.outcome !== 'bowled') {
      this.fieldedDone = true; this.heldBy = p.fielder;
      if (p.outcome === 'caught') {
        this.emit({ type: 'caught', by: p.fielder });
        if (!this.freeHit) this.wicket('caught');
      } else this.emit({ type: 'fielded', by: p.fielder });
    }
    // throw
    if (p.throw && !this.throwDone && p.outcome !== 'caught' && t >= p.throw.tRelease) {
      this.throwDone = true; this.heldBy = null;
      e.ball.p = { ...p.throw.from }; e.ball.v = { ...p.throw.v }; e.ball.w = { x: 0, y: 0, z: 0 }; e.stopped = false; e.swing = 0; e.resetFlight();
    }
    // runs completed
    while (this.runsAnnounced < p.runDone.length && t >= p.runDone[this.runsAnnounced]) { this.runsAnnounced++; this.emit({ type: 'run', n: this.runsAnnounced }); }
    // run out
    if (p.outcome === 'runout' && !this.runOutDone && p.tRunOut !== null && t >= p.tRunOut) { this.runOutDone = true; this.emit({ type: 'stumps' }); this.wicket('runout'); }
    if (t >= p.tEnd && (!this.manual || this.man.state === 'idle')) { if (this.manual) p.runs = this.man.k; this.finishBall(); }
  }

  private moveFielders(p: Play, t: number) {
    for (const c of p.chase) {
      const f = this.fielders[c.id];
      let tx = f.x, tz = f.z;
      if (c.id === p.fielder) { tx = p.collectPos.x; tz = p.collectPos.z; }
      else if (t > 0.3 && p.outcome !== 'boundary') { // others drift towards the ball
        const b = this.engine.ball.p; tx = f.x + (b.x - f.x) * 0.25; tz = f.z + (b.z - f.z) * 0.25;
      }
      if (this.humanField && c.id === this.ctl && this.heldBy !== c.id) {
        const tg = this.ctlTarget;
        if (tg) {
          const dx2 = tg.x - f.x, dz2 = tg.z - f.z, d2 = Math.hypot(dx2, dz2);
          const sp = HUMAN_FIELD.speed * (t < this.diveUntil ? 1.35 : 1) * STEP;
          if (d2 > 0.05) { const s2 = Math.min(d2, sp); f.x += (dx2 / d2) * s2; f.z += (dz2 / d2) * s2; }
          continue;
        }
      }
      if (c.id === p.fielder && this.heldBy === c.id) continue; // collected: stand still
      if (t < c.react) continue;
      const dx = tx - f.x, dz = tz - f.z, d = Math.hypot(dx, dz);
      if (d < 0.05) continue;
      const s = Math.min(d, c.speed * STEP * (c.id === p.fielder ? 1 : 0.55));
      f.x += (dx / d) * s; f.z += (dz / d) * s;
    }
  }

  private moveRunners(p: Play, t: number) {
    const total = p.runDone.length + (p.outcome === 'runout' ? 1 : 0);
    if (total === 0 || t < RUN_REACT) return;
    const a = Math.min(total, (t - RUN_REACT) / RUN_T);
    const whole = Math.min(total - 1, Math.floor(a)), frac = a >= total ? 1 : a - Math.floor(a);
    const ease = frac * frac * (3 - 2 * frac);
    const place = (startZ: number) => {
      const from = whole % 2 === 0 ? startZ : -startZ, to = -from;
      return from + (to - from) * ease;
    };
    this.runners[0].z = place(BAT_CREASE_Z);
    this.runners[1].z = place(BOWL_CREASE_Z);
  }

  // -------- scoring ---------------------------------------------------------------------------------------------------
  private wicket(how: 'bowled' | 'caught' | 'lbw' | 'runout') {
    if (this.bowlRecord.wicket) return;
    if ((this.freeHit || this.bowlRecord.label === 'Nb') && how !== 'runout') return;
    this.bowlRecord.wicket = how;
    this.emit({ type: 'wicket', how });
  }

  /** Ball is dead: settle the runs and wickets, then pause. */
  private finishBall() {
    if (this.phase === 'dead' || this.phase === 'break' || this.phase === 'over') return;
    const inn = this.inn;
    const rec = this.bowlRecord;
    const p = this.play;
    let runs = 0;
    if (p) runs = p.outcome === 'boundary' ? p.boundaryRuns : p.outcome === 'caught' || p.outcome === 'bowled' ? 0 : p.runs;
    const striker = this.cards[this.striker];
    const legal = rec.legal;
    if (legal) striker.balls++;
    striker.runs += runs;
    if (runs === 4 && p?.outcome === 'boundary') striker.fours++;
    if (runs === 6 && p?.outcome === 'boundary') striker.sixes++;
    const total = runs + rec.extras;
    inn.runs += total;
    const wk = rec.wicket;
    if (wk) { inn.wickets++; this.cards[wk === 'runout' && p?.runOutBatter === 1 ? this.nonStriker : this.striker].out = true; }
    if (legal) inn.legalBalls++;
    let label: string;
    if (wk) label = 'W';
    else if (rec.label === 'Wd') label = 'Wd';
    else if (rec.label === 'Nb') label = runs > 0 ? `Nb+${runs}` : 'Nb';
    else label = runs === 0 ? '•' : String(runs);
    if (rec.label === 'Wd' && runs > 0) label = `Wd+${runs}`;
    const record: BallRecord = { label, runs, extras: rec.extras, wicket: wk, legal };
    inn.log.push(record); inn.over.push(label);
    this.emit({ type: 'ball', record });
    // next free hit?
    this.freeHit = rec.label === 'Nb';
    // strike change
    if (!wk || wk !== 'runout') { if (runs % 2 === 1) this.swapStrike(); }
    else if (runs % 2 === 1) this.swapStrike();
    if (wk && inn.wickets < this.config.wickets) this.replaceOut(wk === 'runout' ? p?.runOutBatter ?? 0 : 0);
    this.phase = 'dead'; this.phaseT = 0; this.heldBy = this.heldBy;
    this.swing = this.swing; // keep for the renderer until the next delivery
    // end of over / innings?
    this.overDone = inn.legalBalls > 0 && inn.legalBalls % 6 === 0 && legal;
    const allOut = inn.wickets >= this.config.wickets;
    const oversDone = inn.legalBalls >= this.config.overs * 6;
    const chased = inn.target !== null && inn.runs >= inn.target;
    this.ended = allOut || oversDone || chased;
  }

  private swapStrike() { const s = this.striker; this.striker = this.nonStriker; this.nonStriker = s; }
  private replaceOut(which: number) {
    const outIdx = which === 1 ? this.nonStriker : this.striker;
    if (which === 1) this.nonStriker = this.nextIn++; else { void outIdx; this.striker = this.nextIn++; }
  }

  private afterDead() {
    const inn = this.inn;
    if (this.ended) { this.endInnings(); return; }
    const overDone = this.overDone; this.overDone = false;
    this.prepareNext();
    if (overDone) { this.swapStrike(); inn.over = []; this.emit({ type: 'overEnd' }); this.readyT = 2.4; }
    else this.readyT = 1.0;
  }

  private prepareNext() {
    this.phase = 'ready'; this.phaseT = 0;
    this.engine.broken = [false, false]; this.parkBall();
    this.heldBy = null; this.play = null; this.swing = null; this.delivery = null;
    this.runners = [{ z: BAT_CREASE_Z, x: -0.28 }, { z: BOWL_CREASE_Z, x: 0.6 }];
  }

  private endInnings() {
    const inn = this.inn; inn.done = true;
    if (this.cur === 0) {
      const summary = `${inn.runs}/${inn.wickets} in ${this.overText(inn)} overs. Target ${inn.runs + 1}`;
      this.emit({ type: 'inningsEnd', summary });
      this.phase = 'break'; this.phaseT = 0;
    } else {
      this.finishMatch();
    }
  }

  private afterBreak() {
    this.cur = 1;
    const first = this.innings[0];
    this.innings[1].target = first.runs + 1;
    this.firstCards = this.cards; this.cards = freshCards(); this.striker = 0; this.nonStriker = 1; this.nextIn = 2; this.freeHit = false;
    this.prepareNext(); this.readyT = 2.0;
    this.resetField();
  }

  overText(inn: Innings): string { return `${Math.floor(inn.legalBalls / 6)}.${inn.legalBalls % 6}`; }

  private finishMatch() {
    const [a, b] = this.innings;
    let winner: Team | null = null; let summary: string;
    const chaser = b.batting, setter = a.batting;
    if (b.runs >= (b.target ?? Infinity)) {
      winner = chaser; const wl = this.config.wickets - b.wickets;
      summary = `won by ${wl} wicket${wl === 1 ? '' : 's'} (${this.ballsLeft} ball${this.ballsLeft === 1 ? '' : 's'} left)`;
    } else if (b.runs < a.runs) { winner = setter; const m = a.runs - b.runs; summary = `won by ${m} run${m === 1 ? '' : 's'}`; }
    else { winner = null; summary = 'Match tied'; }
    this.phase = 'over'; this.ended = true;
    this.emit({ type: 'matchEnd', winner, summary });
  }

  /** Total ball position the renderer should show for the ball's visibility. */
  ballVisible(): boolean { return this.phase === 'flight' || this.phase === 'play' || this.phase === 'dead'; }
}

export { RELEASE_Y, RELEASE_Z };
