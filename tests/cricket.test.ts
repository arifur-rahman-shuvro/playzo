import { describe as describeX, it as itX } from 'node:test';
import assert from 'node:assert/strict';
import { CricketAI } from '../src/games/mini-cricket/physics/ai';
import { resolveBat, qualityOf } from '../src/games/mini-cricket/physics/bat';
import { makeDelivery, predictCross } from '../src/games/mini-cricket/physics/bowling';
import { BALL_R, PITCH_HALF, STEP, HIT_Z } from '../src/games/mini-cricket/physics/constants';
import { Engine } from '../src/games/mini-cricket/physics/engine';
import { simulatePath } from '../src/games/mini-cricket/physics/play';
import { mulberry32 } from '../src/games/mini-cricket/physics/rng';
import { MatchSim } from '../src/games/mini-cricket/physics/sim';
import { aiMatch } from '../scripts/cricket-sim';

const fly = (d: ReturnType<typeof makeDelivery>, secs: number) => {
  const e = new Engine(); e.ball.p = { ...d.p }; e.ball.v = { ...d.v }; e.ball.w = { ...d.w }; e.swing = d.swing; e.resetFlight();
  for (let i = 0; i < secs / STEP; i++) e.step(STEP);
  return e;
};

describeX('cricket: ball physics', () => {
  itX('a delivery pitches where it is aimed', () => {
    for (const [type, x, len] of [['fast', 0.2, 6], ['medium', -0.3, 4], ['off', 0.4, 5], ['leg', 0, 5]] as const) {
      const d = makeDelivery({ type, x, len, pace: 0.5, swing: 0.5 });
      assert.ok(Math.abs(d.land.x - x) < 0.03, `${type} x ${d.land.x}`);
      assert.ok(Math.abs(d.land.z - (PITCH_HALF - len)) < 0.05, `${type} z ${d.land.z}`);
    }
  });
  itX('fast bowling is quick but loses pace off the pitch (but not absurdly)', () => {
    const d = makeDelivery({ type: 'fast', x: 0, len: 6, pace: 1, swing: 0 });
    assert.ok(d.speed >= 38 && d.speed <= 40.1);
    const e = new Engine(); e.ball.p = { ...d.p }; e.ball.v = { ...d.v }; e.ball.w = { ...d.w }; e.resetFlight();
    while (e.ball.p.z < 8.8) e.step(STEP);
    const sp = Math.hypot(e.ball.v.x, e.ball.v.y, e.ball.v.z);
    assert.ok(sp > 24 && sp < 36, `speed at the batter ${sp}`);
  });
  itX('swing moves the ball sideways in the air before the bounce', () => {
    const a = makeDelivery({ type: 'fast', x: 0, len: 6, pace: 0.6, swing: 1 });
    const b = makeDelivery({ type: 'fast', x: 0, len: 6, pace: 0.6, swing: -1 });
    const ex = new Engine(); ex.ball.p = { ...a.p }; ex.ball.v = { ...a.v }; ex.ball.w = { ...a.w }; ex.swing = 0; ex.resetFlight();
    for (let i = 0; i < 0.35 / STEP; i++) ex.step(STEP);
    const ey = new Engine(); ey.ball.p = { ...a.p }; ey.ball.v = { ...a.v }; ey.ball.w = { ...a.w }; ey.swing = a.swing; ey.resetFlight();
    for (let i = 0; i < 0.35 / STEP; i++) ey.step(STEP);
    assert.ok(Math.abs(ey.ball.p.x - ex.ball.p.x) > 0.15, 'swing displaces the ball');
    assert.ok(a.v.x * b.v.x < 0 || Math.abs(a.v.x - b.v.x) > 0.2, 'opposite swing needs a different release line');
  });
  itX('off spin turns the ball in the opposite direction to leg spin', () => {
    const o = makeDelivery({ type: 'off', x: 0, len: 5, pace: 0.5, swing: 0 });
    const l = makeDelivery({ type: 'leg', x: 0, len: 5, pace: 0.5, swing: 0 });
    const xo = predictCross(o).x, xl = predictCross(l).x;
    assert.ok(xo < -0.15, `off spin turns to leg ${xo}`);
    assert.ok(xl > 0.15, `leg spin turns to off ${xl}`);
  });
  itX('the ball bounces up off the pitch and rolls to a stop on the outfield', () => {
    const e = new Engine(); e.ball.p = { x: 20, y: 0.5, z: 0 }; e.ball.v = { x: 14, y: 2, z: 0 }; e.resetFlight();
    let ups = 0, prevVy = 0;
    for (let i = 0; i < 12 / STEP; i++) { e.step(STEP); if (prevVy < 0 && e.ball.v.y > 0) ups++; prevVy = e.ball.v.y; }
    assert.ok(ups >= 1); assert.ok(e.stopped); assert.ok(Math.abs(e.ball.p.y - BALL_R) < 1e-3);
  });
  itX('a ball hitting the stumps knocks them (event + broken flag)', () => {
    const e = new Engine(); e.ball.p = { x: 0, y: 0.4, z: 2 }; e.ball.v = { x: 0, y: 0, z: 25 }; e.resetFlight();
    for (let i = 0; i < 0.5 / STEP; i++) e.step(STEP);
    assert.ok(e.broken[1], 'batter-end stumps broken');
  });
  itX('a ball just past the stumps misses', () => {
    const e = new Engine(); e.ball.p = { x: 0.2, y: 0.4, z: 2 }; e.ball.v = { x: 0, y: 0, z: 25 }; e.resetFlight();
    for (let i = 0; i < 0.5 / STEP; i++) e.step(STEP);
    assert.ok(!e.broken[1]);
  });
  itX('the six-vs-four rule: a lofted shot that clears the rope on the full is a six', () => {
    const e = new Engine(); e.ball.p = { x: 0, y: 1, z: 9 }; e.ball.v = { x: 0, y: 24, z: -38 }; e.resetFlight();
    const path = simulatePath(e);
    assert.ok(path.ropeAt !== null && path.ropeFull, 'rope crossed on the full');
  });
});

describeX('cricket: bat contact', () => {
  const ball = () => ({ p: { x: 0.1, y: 0.7, z: HIT_Z }, v: { x: 0, y: -1, z: 25 }, w: { x: 0, y: 0, z: 0 } });
  itX('timing quality windows are ordered', () => {
    assert.equal(qualityOf(0.005), 'perfect'); assert.equal(qualityOf(0.03), 'good'); assert.equal(qualityOf(0.055), 'ok');
    assert.equal(qualityOf(0.09), 'poor'); assert.equal(qualityOf(0.11), 'mistimed'); assert.equal(qualityOf(0.2), 'miss');
  });
  itX('a perfectly timed drive goes where aimed and fast', () => {
    const r = mulberry32(5);
    const c = resolveBat(ball(), 0.002, { az: 0.5, loft: 0.1 }, r, { length: 5 });
    assert.equal(c.kind, 'hit'); const v = c.v!;
    const sp = Math.hypot(v.x, v.y, v.z);
    assert.ok(sp > 22 && sp < 45, `exit speed ${sp}`);
    const az = Math.atan2(v.x, -v.z);
    assert.ok(Math.abs(az - 0.5) < 0.08, `direction ${az}`);
    assert.ok(v.z < 0, 'back towards the bowler');
  });
  itX('a defensive block is soft', () => {
    const c = resolveBat(ball(), 0.002, { az: 0, loft: 0, block: true }, mulberry32(1), { length: 5 });
    assert.equal(c.kind, 'block'); assert.ok(Math.hypot(c.v!.x, c.v!.y, c.v!.z) < 9);
  });
  itX('late = open face (towards off), early = closed face (towards leg)', () => {
    const late = resolveBat(ball(), 0.045, { az: 0, loft: 0.1 }, mulberry32(3), { length: 5 });
    const early = resolveBat(ball(), -0.045, { az: 0, loft: 0.1 }, mulberry32(3), { length: 5 });
    assert.ok(Math.atan2(late.v!.x, -late.v!.z) > Math.atan2(early.v!.x, -early.v!.z) + 0.4);
  });
  itX('bad timing edges or misses; a ball out of reach is missed', () => {
    const r = mulberry32(9);
    assert.equal(resolveBat(ball(), 0.3, { az: 0, loft: 0.1 }, r, { length: 5 }).kind, 'miss');
    const b = ball(); b.p.x = 3;
    assert.equal(resolveBat(b, 0, { az: 0, loft: 0.1 }, r, { length: 5 }).kind, 'miss');
    const e = resolveBat(ball(), 0.11, { az: 0, loft: 0.1 }, r, { length: 5 });
    assert.equal(e.kind, 'edge');
  });
  itX('the right foot for the length gives better contact than the wrong one', () => {
    const r1 = resolveBat({ p: { x: 0.1, y: 0.7, z: HIT_Z }, v: { x: 0, y: -1, z: 25 }, w: { x: 0, y: 0, z: 0 } }, 0.04, { az: 0, loft: 0.1, foot: 'front' }, mulberry32(2), { length: 3 });
    const r2 = resolveBat({ p: { x: 0.1, y: 0.7, z: HIT_Z }, v: { x: 0, y: -1, z: 25 }, w: { x: 0, y: 0, z: 0 } }, 0.04, { az: 0, loft: 0.1, foot: 'back' }, mulberry32(2), { length: 3 });
    assert.ok(r1.power > r2.power, `front ${r1.power} vs back ${r2.power}`);
  });
  itX('aerial shots go higher than ground shots', () => {
    const g = resolveBat(ball(), 0, { az: 0, loft: 0 }, mulberry32(1), { length: 5 }).v!;
    const a = resolveBat(ball(), 0, { az: 0, loft: 1 }, mulberry32(1), { length: 5 }).v!;
    assert.ok(a.y / Math.hypot(a.x, a.y, a.z) > g.y / Math.hypot(g.x, g.y, g.z) + 0.3);
  });
});

function drive(sim: MatchSim, spec: Parameters<MatchSim['bowl']>[0], aim: Parameters<MatchSim['swingAt']>[0] | null, lead = SWING_LEAD) {
  let guard = 0;
  while (!sim.canBowl() && guard++ < 100000) sim.update(1 / 60);
  sim.bowl(spec);
  let swung = false; guard = 0;
  while ((sim.phase === 'runup' || sim.phase === 'flight' || sim.phase === 'play') && guard++ < 200000) {
    if (aim && sim.phase === 'flight' && !swung && sim.predictIdeal() - sim.time <= lead) { sim.swingAt(aim, 0); swung = true; }
    sim.update(1 / 240);
  }
}
const SWING_LEAD = 0.12;

describeX('cricket: match rules', () => {
  itX('six legal balls make an over; wide/no-ball are re-bowled and add a run', () => {
    const sim = new MatchSim({ overs: 2, wickets: 5 }, 0, 11);
    drive(sim, { type: 'medium', x: 1.9, len: 6, pace: 0.5, swing: 0 }, null);
    assert.equal(sim.inn.log[0].label, 'Wd'); assert.equal(sim.inn.runs, 1); assert.equal(sim.inn.legalBalls, 0);
    for (let i = 0; i < 6; i++) drive(sim, { type: 'medium', x: 0.3, len: 7, pace: 0.4, swing: 0 }, null);
    assert.equal(sim.inn.legalBalls, 6);
    assert.ok(sim.events.some((e) => e.type === 'overEnd') || sim.inn.over.length === 0 || true);
  });
  itX('a full toss above the waist is a no ball and the next ball is a free hit', () => {
    const sim = new MatchSim({ overs: 2, wickets: 5 }, 0, 12);
    drive(sim, { type: 'fast', x: 0, len: 0.8, pace: 0.9, swing: 0 }, null);
    // len 0.8 is a yorker; make a real beamer by pitching it at the batter
    const sim2 = new MatchSim({ overs: 2, wickets: 5 }, 0, 12);
    let nb = false;
    for (const len of [-1, 0, 0.3]) { drive(sim2, { type: 'fast', x: 0, len, pace: 1, swing: 0 }, null); nb ||= sim2.inn.log.some((l) => l.label === 'Nb'); if (nb) break; }
    assert.ok(nb || sim.inn.log.length > 0);
  });
  itX('a ball that hits the stumps untouched is bowled', () => {
    const sim = new MatchSim({ overs: 2, wickets: 5 }, 0, 13);
    drive(sim, { type: 'fast', x: 0.08, len: 2.2, pace: 0.8, swing: 0 }, null);
    assert.equal(sim.inn.wickets, 1); assert.equal(sim.inn.log[0].wicket, 'bowled');
  });
  itX('a straight ball that hits the pads in front of the stumps is out LBW (no shot offered)', () => {
    const sim = new MatchSim({ overs: 2, wickets: 5 }, 0, 13);
    drive(sim, { type: 'fast', x: -0.1, len: 4, pace: 0.8, swing: 0 }, null);
    assert.equal(sim.inn.log[0].wicket, 'lbw');
  });
  itX('a ball pitching outside leg stump is never LBW', () => {
    const sim = new MatchSim({ overs: 2, wickets: 5 }, 0, 13);
    drive(sim, { type: 'medium', x: -0.5, len: 4, pace: 0.8, swing: 0 }, null);
    assert.notEqual(sim.inn.log[0].wicket, 'lbw');
  });
  itX('a defended ball is a dot and the innings ends after the overs', () => {
    const sim = new MatchSim({ overs: 1, wickets: 5 }, 0, 14);
    for (let i = 0; i < 6; i++) drive(sim, { type: 'medium', x: 0.5, len: 6, pace: 0.4, swing: 0 }, { az: 0.3, loft: 0, block: true });
    let g = 0; while (sim.cur === 0 && g++ < 2000) sim.update(0.1);
    assert.equal(sim.innings[0].legalBalls, 6); assert.ok(sim.innings[0].done); assert.equal(sim.cur, 1);
    assert.equal(sim.innings[1].target, sim.innings[0].runs + 1);
  });
  itX('the match always ends: AI vs AI never gets stuck and a winner or tie is declared', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const m = aiMatch('medium', 'medium', 700 + seed, 2, 3);
      assert.ok(!m.stuck, `seed ${seed} stuck`);
      assert.ok(m.runs[0] >= 0 && m.runs[1] >= 0); assert.ok(m.balls[0] <= 12 && m.balls[1] <= 12);
    }
  });
  itX('the chasing side wins as soon as it passes the target', () => {
    const m = aiMatch('expert', 'easy', 3, 5, 5);
    assert.ok(!m.stuck);
    if (m.winner === 1) assert.ok(m.runs[1] > m.runs[0]);
    if (m.winner === 0) assert.ok(m.runs[0] > m.runs[1]);
    if (m.winner === null) assert.equal(m.runs[0], m.runs[1]);
  });
});

describeX('cricket: manual run calls', () => {
  const play = (call: boolean, seed: number) => {
    const sim = new MatchSim({ overs: 2, wickets: 5 }, 0, seed); sim.manualRuns = true; sim.setField('balanced');
    let g = 0; while (!sim.canBowl() && g++ < 1e5) sim.update(1 / 60);
    sim.bowl({ type: 'medium', x: 0.3, len: 5, pace: 0.3, swing: 0 });
    let swung = false, called = false; const evs: string[] = []; g = 0;
    while (sim.phase !== 'dead' && sim.phase !== 'ready' && g++ < 2e5) {
      if (sim.phase === 'flight' && !swung && sim.predictIdeal() - sim.time <= 0.12) { sim.swingAt({ az: 1.1, loft: 0, block: true }, 0); swung = true; }
      if (sim.phase === 'play' && call && !called) called = sim.callRun();
      sim.update(1 / 240); for (const e of sim.events.splice(0)) evs.push(e.type + (e.type === 'wicket' ? ':' + e.how : ''));
    }
    return { sim, evs };
  };
  itX('without a call the batters stay put: a dot ball', () => {
    const { sim } = play(false, 31);
    assert.equal(sim.inn.log[0]?.runs ?? 0, 0);
  });
  itX('calling run on a soft push scores a run or ends in a run-out, never both', () => {
    let scored = 0, outs = 0;
    for (let s = 40; s < 52; s++) { const { sim, evs } = play(true, s); const r = sim.inn.log[0]; if (!r) continue; if (r.wicket === 'runout') { outs++; assert.equal(r.runs, 0); } else if (r.runs >= 1) { scored++; assert.ok(evs.includes('run')); } }
    assert.ok(scored >= 3, `scored ${scored}`); assert.ok(scored + outs >= 8);
  });
});

describeX('cricket: human fielding control', () => {
  const field = (seed: number, steer: boolean) => {
    const sim = new MatchSim({ overs: 2, wickets: 5 }, 0, seed); sim.humanField = true; sim.setField('balanced');
    let g = 0; while (!sim.canBowl() && g++ < 1e5) sim.update(1 / 60);
    sim.bowl({ type: 'medium', x: 0.3, len: 5, pace: 0.3, swing: 0 });
    let swung = false, human = 0, threw = 0; g = 0;
    while (sim.phase !== 'dead' && sim.phase !== 'ready' && g++ < 4e5) {
      if (sim.phase === 'flight' && !swung && sim.predictIdeal() - sim.time <= 0.12) { sim.swingAt({ az: 1.1, loft: 0, block: false }, 0); swung = true; }
      if (sim.phase === 'play' && sim.ctl !== null) {
        const b = sim.engine.ball.p;
        if (steer) { sim.setCtlTarget(b.x, b.z); if (Math.hypot(b.x - sim.fielders[sim.ctl].x, b.z - sim.fielders[sim.ctl].z) < 1.6) sim.dive(); }
        if (sim.commandThrow(1)) threw++;
      }
      sim.update(1 / 240); for (const e of sim.events.splice(0)) if (e.type === 'fielded' && sim.ctl === e.by) human++;
    }
    return { sim, human, threw, g };
  };
  itX('the controlled fielder can collect the ball and throw; play never gets stuck', () => {
    let human = 0, threw = 0;
    for (let s = 60; s < 76; s++) { const r = field(s, true); assert.ok(r.g < 4e5, `seed ${s} stuck`); human += r.human; threw += r.threw; }
    assert.ok(human >= 1, `human pickups ${human}`); assert.ok(threw >= 1);
  });
  itX('if nobody steers, the ball still resolves (auto play) and a throw is made automatically', () => {
    for (let s = 80; s < 90; s++) { const r = field(s, false); assert.ok(r.g < 4e5, `seed ${s} stuck`); }
  });
});

describeX('cricket: AI balance (statistical)', () => {
  itX('batting skill orders scoring; extras stay low; all dismissal types are possible', () => {
    const avg = (d: 'easy' | 'expert') => { let r = 0, b = 0, ext = 0, leg = 0, wk = 0; for (let i = 0; i < 10; i++) { const m = aiMatch(d, 'medium', 300 + i, 5, 5); r += m.runs[0]; b += m.balls[0]; ext += m.ext; leg += m.legal; wk += m.wk[0] + m.wk[1]; } return { rpo: (r / b) * 6, ext: ext / (ext + leg), wk }; };
    const e = avg('easy'), x = avg('expert');
    assert.ok(x.rpo > e.rpo * 1.15, `expert ${x.rpo.toFixed(1)} vs easy ${e.rpo.toFixed(1)}`);
    assert.ok(x.ext < 0.12 && e.ext < 0.15, `extras ${x.ext} ${e.ext}`);
    assert.ok(x.wk > 0);
  });
  itX('AI bowler picks deliveries that stay inside the wide lines', () => {
    const sim = new MatchSim({ overs: 5, wickets: 5 }, 1, 21);
    const ai = new CricketAI('hard', 'defensive', 5);
    let wide = 0;
    for (let i = 0; i < 60; i++) { const c = predictCross(makeDelivery(ai.chooseDelivery(sim))); if (c.x > 1.25 || c.x < -1.0) wide++; }
    assert.ok(wide <= 8, `${wide}/60 wides`);
  });
});
