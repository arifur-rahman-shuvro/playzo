import type { Difficulty } from '@/types/game';
import { BOUNDARY, PITCH_HALF, RUN_REACT, RUN_T, STEP } from './constants';
import { Engine, type V3 } from './engine';
import type { Rng } from './rng';

export interface Fielder { id: number; role: 'keeper' | 'bowler' | 'field'; x: number; z: number }

export interface FieldSkill { speed: number; react: number; catchP: number; throwSpeed: number; acc: number }
export const FIELD_SKILL: Record<Difficulty, FieldSkill> = {
  easy: { speed: 5.8, react: 0.42, catchP: 0.6, throwSpeed: 22, acc: 0.3 },
  medium: { speed: 6.6, react: 0.3, catchP: 0.76, throwSpeed: 26, acc: 0.5 },
  hard: { speed: 7.2, react: 0.22, catchP: 0.86, throwSpeed: 30, acc: 0.68 },
  expert: { speed: 7.7, react: 0.16, catchP: 0.93, throwSpeed: 33, acc: 0.8 },
};

export interface PathSample { t: number; p: V3; v: V3; w: V3; bounces: number }
export interface Path {
  samples: PathSample[];
  /** First stump hit by the ball on its own (an inside edge onto the stumps, a deflection). */
  stumpsAt: number | null;
  ropeAt: number | null;
  ropeFull: boolean;
}

/** Simulate the free flight of the ball (no catching, no throwing) at 60 Hz sample resolution. */
export function simulatePath(from: Engine, tMax = 12): Path {
  const e = from.clone();
  e.pad = { x: 0, z: 0, on: false };
  e.events = [];
  const samples: PathSample[] = [{ t: 0, p: { ...e.ball.p }, v: { ...e.ball.v }, w: { ...e.ball.w }, bounces: e.bounces }];
  let stumpsAt: number | null = null, ropeAt: number | null = null, ropeFull = false;
  const t0 = e.time;
  const per = 4; // 240 Hz → 60 Hz samples
  for (let i = 0; i < tMax * 60; i++) {
    for (let k = 0; k < per; k++) e.step(STEP);
    const t = e.time - t0;
    for (const ev of e.events.splice(0)) {
      if (ev.type === 'stumps' && ev.end === 1 && stumpsAt === null) stumpsAt = ev.t - t0;
      if (ev.type === 'rope' && ropeAt === null) { ropeAt = ev.t - t0; ropeFull = ev.full; }
    }
    samples.push({ t, p: { ...e.ball.p }, v: { ...e.ball.v }, w: { ...e.ball.w }, bounces: e.bounces });
    if (e.stopped || ropeAt !== null) { if (ropeAt !== null && t > ropeAt + 0.2) break; if (e.stopped) break; }
  }
  return { samples, stumpsAt, ropeAt, ropeFull };
}

export interface Throw { from: V3; v: V3; tRelease: number; tArrive: number; end: 0 | 1; hits: boolean }

export type PlayOutcome = 'boundary' | 'runs' | 'caught' | 'runout' | 'bowled';

export interface Play {
  outcome: PlayOutcome;
  runs: number;
  /** 4 or 6 when `outcome === 'boundary'` */
  boundaryRuns: 4 | 6 | 0;
  ropeAt: number | null;
  /** Fielder that deals with the ball and where/when. */
  fielder: number;
  tCollect: number;
  collectPos: { x: number; y: number; z: number };
  /** Each fielder's chase plan: run to (x,z) starting after `react`, at `speed`. */
  chase: { id: number; x: number; z: number; speed: number; react: number }[];
  throw: Throw | null;
  /** Completion times of each run that the batters make (seconds after contact). */
  runDone: number[];
  /** Which batter is run out: 0 = the striker (ends up at the far end), 1 = the non-striker. */
  runOutBatter: 0 | 1 | null;
  tRunOut: number | null;
  tEnd: number;
  caughtBy: number | null;
  stumpsAt: number | null;
}

const dist2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

/**
 * Resolve what happens after the ball leaves the bat: who gets to it, a catch or a boundary, and how many runs the
 * batters can take before the throw arrives. Positions/timings are produced from the real ball path.
 */
export function resolvePlay(path: Path, fielders: Fielder[], skill: FieldSkill, rng: Rng, opts: { freeHit: boolean; batterRisk: number; noCatch?: boolean; manual?: boolean }): Play {
  const S = path.samples;
  const chase = fielders.map((f) => ({ id: f.id, x: f.x, z: f.z, speed: f.role === 'keeper' ? skill.speed * 0.85 : skill.speed, react: skill.react * (f.role === 'keeper' ? 0.8 : 1) }));
  const reach = (f: Fielder, x: number, z: number) => skill.react + dist2(f.x, f.z, x, z) / (f.role === 'keeper' ? skill.speed * 0.85 : skill.speed);
  const stumps = path.stumpsAt;

  const find = (fromIdx: number, allowCatch: boolean): { i: number; f: Fielder; catchable: boolean } | null => {
    for (let i = fromIdx; i < S.length; i++) {
      const s = S[i];
      for (const f of fielders) {
        const r = reach(f, s.p.x, s.p.z);
        if (r > s.t) continue;
        const air = s.bounces === 0 && s.p.y >= 0.35 && s.p.y <= 2.4 && s.t > 0.05;
        const low = s.p.y <= 0.65 && Math.hypot(s.v.x, s.v.z) < 33;
        if ((allowCatch && air) || low) return { i, f, catchable: allowCatch && air };
      }
    }
    return null;
  };

  let hit = find(0, !opts.noCatch);
  let ropeAt = path.ropeAt;
  let play: Play;
  const base = (): Play => ({ outcome: 'runs', runs: 0, boundaryRuns: 0, ropeAt, fielder: -1, tCollect: 0, collectPos: { x: 0, y: 0, z: 0 }, chase, throw: null, runDone: [], runOutBatter: null, tRunOut: null, tEnd: 0, caughtBy: null, stumpsAt: stumps });

  const tHit = hit ? S[hit.i].t : Infinity;
  const tRope = ropeAt ?? Infinity;
  // 1) onto the stumps (inside edge)
  if (stumps !== null && stumps < tHit && stumps < tRope) {
    play = base(); play.outcome = 'bowled'; play.tEnd = stumps + 1.2; play.fielder = -1; return play;
  }
  // 2) boundary before anyone reaches the ball
  if (tRope < tHit) {
    play = base(); play.outcome = 'boundary'; play.boundaryRuns = path.ropeFull ? 6 : 4; play.runs = play.boundaryRuns; play.tEnd = tRope + 1.0; return play;
  }
  if (!hit) {
    // nobody gets there (ball stopped / out of reach): nearest fielder walks to it
    let best = fielders[0], bt = Infinity;
    const last = S[S.length - 1];
    for (const f of fielders) { const r = reach(f, last.p.x, last.p.z); if (r < bt) { bt = r; best = f; } }
    hit = { i: S.length - 1, f: best, catchable: false };
    S[hit.i] = { ...S[hit.i], t: Math.max(S[hit.i].t, bt) };
  }
  let idx = hit.i;
  let f = hit.f;
  let s = S[idx];
  play = base();
  if (hit.catchable) {
    const sp = Math.hypot(s.v.x, s.v.y, s.v.z);
    const stretch = Math.min(1, dist2(f.x, f.z, s.p.x, s.p.z) / (skill.speed * Math.max(0.3, s.t)));
    let p = skill.catchP - 0.22 * Math.max(0, sp / 30 - 0.5) - 0.16 * stretch * stretch - (s.p.y < 0.6 || s.p.y > 1.9 ? 0.1 : 0);
    if (f.role === 'keeper') p += 0.05;
    p = Math.max(0.12, Math.min(0.97, p));
    if (rng() < p) {
      play.outcome = 'caught'; play.caughtBy = f.id; play.fielder = f.id; play.tCollect = s.t; play.collectPos = { x: s.p.x, y: Math.max(0.6, s.p.y), z: s.p.z };
      play.tEnd = s.t + 1.4; return play;
    }
    // dropped: the ball loses pace and falls; pick up after a fumble
    const j = Math.min(S.length - 1, idx + 6);
    s = S[j]; idx = j;
    play.tCollect = 0;
    const fall = 0.55;
    play.collectPos = { x: s.p.x, y: 0.2, z: s.p.z };
    play.fielder = f.id;
    // time the ball is handled = when it settles near the fielder
    const tc = Math.max(s.t + fall, reach(f, s.p.x, s.p.z) + 0.3);
    play.tCollect = tc;
  } else {
    play.fielder = f.id; play.tCollect = Math.max(s.t, reach(f, s.p.x, s.p.z)); play.collectPos = { x: s.p.x, y: Math.max(0.15, s.p.y), z: s.p.z };
  }
  if (!hit.catchable) { /* keep tCollect from above */ }

  planRuns(play, skill, rng, { batterRisk: opts.batterRisk, manual: opts.manual });
  return play;
}

/**
 * Decide the throw and (unless `manual`) the batters' runs once a fielder has the ball at play.collectPos at play.tCollect.
 * `manual`: the human batter calls the runs, so only the throw is planned (hits is rolled when it arrives).
 */
export function planRuns(play: Play, skill: FieldSkill, rng: Rng, opts: { batterRisk: number; manual?: boolean; releaseDelay?: number; throwTo?: 0 | 1 }): void {
  // --- runs: when can the throw reach the end stumps?
  const rel = play.tCollect + (opts.releaseDelay ?? skill.react * 0.9 + 0.12);
  const arrive = (end: 0 | 1) => rel + Math.hypot(play.collectPos.x, play.collectPos.z - (end === 0 ? -PITCH_HALF : PITCH_HALF), 1.0) / skill.throwSpeed;
  const aMin = Math.min(arrive(0), arrive(1));
  const endNear: 0 | 1 = arrive(0) < arrive(1) ? 0 : 1;
  let k = 0; let risky = false;
  if (opts.manual) {
    const end: 0 | 1 = opts.throwTo ?? endNear;
    const from: V3 = { x: play.collectPos.x, y: 1.5, z: play.collectPos.z };
    const tz = end === 0 ? -PITCH_HALF : PITCH_HALF;
    const tf = Math.max(0.15, Math.hypot(from.x, tz - from.z) / skill.throwSpeed);
    const to: V3 = { x: 0, y: 0.35, z: tz };
    const v: V3 = { x: (to.x - from.x) / tf, y: (to.y - from.y) / tf + 0.5 * 9.81 * tf, z: (to.z - from.z) / tf };
    play.throw = { from, v, tRelease: rel, tArrive: rel + tf, end, hits: false };
    play.runs = 0; play.runDone = []; play.tEnd = rel + tf + 0.7;
    return;
  }
  const done = (n: number) => RUN_REACT + n * RUN_T;
  for (;;) {
    const m = aMin - done(k + 1);
    if (k >= 6) break;
    if (m >= 0.35) { k++; continue; }
    if (m >= -0.25 && rng() < opts.batterRisk) { k++; risky = true; }
    break;
  }
  play.runs = k;
  play.runDone = Array.from({ length: k }, (_, i) => done(i + 1));
  let hits = false;
  if (risky && aMin < done(k)) {
    hits = rng() < skill.acc;
    if (hits) {
      play.outcome = 'runout'; play.runs = k - 1; play.runDone = play.runDone.slice(0, k - 1);
      play.runOutBatter = (k - 1) % 2 === 0 ? 0 : 1; play.tRunOut = aMin;
    }
  }
  // the throw (always thrown: to the end the batters are heading to, else the keeper's end)
  const endTarget: 0 | 1 = k > 0 || risky ? endNear : 1;
  const tx = 0, tz = endTarget === 0 ? -PITCH_HALF : PITCH_HALF;
  const from: V3 = { x: play.collectPos.x, y: 1.5, z: play.collectPos.z };
  const tf = Math.max(0.15, Math.hypot(tx - from.x, tz - from.z) / skill.throwSpeed);
  const aimMiss = hits ? 0 : (risky ? 1.6 : 0) * (rng() < 0.5 ? -1 : 1);
  const to: V3 = { x: tx + aimMiss, y: 0.35, z: tz };
  const v: V3 = { x: (to.x - from.x) / tf, y: (to.y - from.y) / tf + 0.5 * 9.81 * tf, z: (to.z - from.z) / tf };
  play.throw = { from, v, tRelease: rel, tArrive: rel + tf, end: endTarget, hits };
  play.tEnd = Math.max(play.tRunOut ?? 0, rel + tf + 0.6, k > 0 ? done(k) + 0.4 : 0);
  void BOUNDARY;
}

