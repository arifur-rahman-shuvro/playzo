import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine, v3 } from '../src/games/mini-ping-pong/physics/engine';
import { RuleEngine } from '../src/games/mini-ping-pong/physics/rules';
import { BALL_R, NET_H, STEP, TOP } from '../src/games/mini-ping-pong/physics/constants';

const run = (e: Engine, seconds: number, until?: () => boolean) => {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) { e.step(STEP); if (until?.()) break; }
};

test('ITTF bounce: 30.5 cm drop rebounds to ~23 cm', () => {
  const e = new Engine();
  e.ball.p = v3(0, TOP + BALL_R + 0.305, 0.5);
  let peak = 0, bounced = false;
  for (let i = 0; i < 240 * 2; i++) {
    e.step(STEP);
    if (e.events.length) bounced = true;
    if (bounced) peak = Math.max(peak, e.ball.p.y - (TOP + BALL_R));
    if (bounced && e.ball.v.y < 0 && peak > 0.1) break;
  }
  assert.ok(peak > 0.215 && peak < 0.245, `peak ${peak}`);
});

test('no tunnelling at 30 m/s through table and net', () => {
  const e = new Engine();
  e.ball.p = v3(0, TOP + 0.5, 1.2);
  e.ball.v = v3(0, -30, 0);
  run(e, 0.05);
  assert.ok(e.events.some((x) => x.type === 'table'));
  assert.ok(e.ball.p.y > TOP);
  const n = new Engine();
  n.ball.p = v3(0.2, TOP + 0.05, 1);
  n.ball.v = v3(0, 0, -30);
  run(n, 0.1);
  assert.ok(n.events.some((x) => x.type === 'net'));
  assert.ok(n.ball.p.z > 0, 'ball must stay on the near side');
});

test('Magnus: topspin dips, backspin floats', () => {
  const fly = (wz: number) => {
    const e = new Engine();
    e.netEnabled = false;
    e.ball.p = v3(-1, 1.2, 0);
    e.ball.v = v3(12, 0, 0);
    e.ball.w = v3(0, 0, wz);
    run(e, 0.12);
    return e.ball.p.y;
  };
  const none = fly(0), top = fly(-400), back = fly(400);
  assert.ok(top < none - 0.01, `topspin ${top} vs ${none}`);
  assert.ok(back > none + 0.01, `backspin ${back} vs ${none}`);
});

test('bounce with topspin accelerates forward; backspin slows/kicks back', () => {
  const bounce = (wz: number) => {
    const e = new Engine();
    e.ball.p = v3(0, TOP + 0.2, 0.2);
    e.ball.v = v3(2, -3, 0.0);
    e.ball.w = v3(0, 0, wz);
    run(e, 0.5, () => e.events.length > 0);
    return e.ball.v.x;
  };
  assert.ok(bounce(-300) > bounce(0) + 0.3);
  assert.ok(bounce(300) < bounce(0) - 0.3);
});

test('paddle hits ball back with energy; fast swing sweeps through', () => {
  const e = new Engine();
  e.netEnabled = false;
  e.paddles[0] = { pos: v3(0, TOP + 0.2, 1.5), vel: v3(0, 0, -25), n: v3(0, 0, -1), radius: 0.075, active: true };
  e.ball.p = v3(0, TOP + 0.2, 1.3);
  e.ball.v = v3(0, 0, 0);
  for (let i = 0; i < 60 && !e.events.length; i++) { e.step(STEP); e.paddles[0].pos.z += e.paddles[0].vel.z * STEP; }
  assert.ok(e.events.some((x) => x.type === 'paddle'));
  assert.ok(e.ball.v.z < -40, `vz ${e.ball.v.z}`);
});

test('net: slow ball stops, cord adds deflection', () => {
  const e = new Engine();
  e.ball.p = v3(0, TOP + 0.08, 0.5);
  e.ball.v = v3(0, 0, -12);
  run(e, 0.2);
  assert.ok(e.events.some((x) => x.type === 'net'));
  assert.ok(e.ball.p.z > 0);
  const c = new Engine();
  c.ball.p = v3(0, TOP + NET_H + 0.002, 0.5);
  c.ball.v = v3(0, 0, -12);
  run(c, 0.2);
  assert.ok(c.events.some((x) => x.type === 'netcord'));
});

// ---------------- rules ----------------
const T = (side: 0 | 1) => ({ type: 'table' as const, side, speed: 5, x: 0, z: 0, t: 0 });
const Pd = (player: 0 | 1) => ({ type: 'paddle' as const, player, speed: 5, offCentre: 0, t: 0 });
const F = { type: 'floor' as const, speed: 3, t: 0 };

test('rules: legal serve then rally, no-return gives the point', () => {
  const r = new RuleEngine(0);
  r.startServe();
  assert.equal(r.onEvent(Pd(0)), null);
  assert.equal(r.onEvent(T(0)), null);
  assert.deepEqual(r.onEvent(T(1)), { kind: 'valid-serve' });
  assert.equal(r.onEvent(Pd(1)), null);
  assert.equal(r.onEvent(T(0)), null);
  assert.deepEqual(r.onEvent(F), { kind: 'point', winner: 1, reason: 'no-return' });
});

test('rules: serve faults, let, volley, double hit, own-side', () => {
  let r = new RuleEngine(0); r.startServe(); r.onEvent(Pd(0));
  assert.deepEqual(r.onEvent(T(1)), { kind: 'point', winner: 1, reason: 'serve-fault' });
  r = new RuleEngine(0); r.startServe(); r.onEvent(Pd(0)); r.onEvent(T(0)); r.onEvent({ type: 'netcord', speed: 3, t: 0 });
  assert.deepEqual(r.onEvent(T(1)), { kind: 'let' });
  assert.equal(r.phase, 'serve');
  assert.equal(r.score[0] + r.score[1], 0);
  r = new RuleEngine(0); r.startServe(); r.onEvent(Pd(0)); r.onEvent(T(0));
  assert.deepEqual(r.onEvent(Pd(1)), { kind: 'point', winner: 0, reason: 'volley' });
  r = new RuleEngine(0); r.startServe(); r.onEvent(Pd(0)); r.onEvent(T(0)); r.onEvent(T(1)); r.onEvent(T(1));
  assert.equal(r.phase, 'dead');
  r = new RuleEngine(0); r.startServe(); r.onEvent(Pd(0)); r.onEvent(T(0)); r.onEvent(T(1)); r.onEvent(Pd(1));
  assert.deepEqual(r.onEvent(Pd(1)), { kind: 'point', winner: 0, reason: 'double-hit' });
  r = new RuleEngine(0); r.startServe(); r.onEvent(Pd(0)); r.onEvent(T(0)); r.onEvent(T(1)); r.onEvent(Pd(1));
  assert.deepEqual(r.onEvent(T(1)), { kind: 'point', winner: 0, reason: 'own-side' });
});

test('rules: serve rotation every 2 pts, alternate at deuce, win by 2, best of 3', () => {
  const r = new RuleEngine(0);
  const seq: number[] = [];
  const point = (w: 0 | 1) => { r.startServe(); seq.push(r.server); r.score[w]++; };
  [0, 0, 1, 1, 0, 0].forEach((w) => point(w as 0 | 1));
  assert.deepEqual(seq, [0, 0, 1, 1, 0, 0]);
  const g = new RuleEngine(0);
  g.score = [10, 10];
  g.startServe(); g.onEvent(Pd(0)); g.onEvent(T(0)); g.onEvent(T(1)); g.onEvent(F);
  assert.equal(g.gameWinner, null, '11-10 is not a win');
  g.startServe();
  assert.equal(g.server, 1, 'deuce alternates every point');
  g.onEvent(Pd(1)); g.onEvent(T(0)); // serve to the wrong half
  assert.equal(g.gameWinner, 0);
  assert.equal(g.games[0], 1);
  assert.equal(g.matchWinner, null);
  g.nextGame();
  assert.equal(g.firstServer, 1);
  assert.deepEqual(g.score, [0, 0]);
});

// ---------------- AI + match flow (headless, deterministic seeds) ----------------
import { playGame } from '../scripts/ai-sim';

test('AI match: a full game finishes with a valid ITTF score and is deterministic', () => {
  const a = playGame('hard', 'medium', 5);
  const b = playGame('hard', 'medium', 5);
  assert.deepEqual(a.score, b.score, 'same seed, same result');
  const [s0, s1] = a.score as [number, number];
  assert.ok(Math.max(s0, s1) >= 11 && Math.abs(s0 - s1) >= 2, `invalid final score ${s0}-${s1}`);
  assert.ok(a.winner === (s0 > s1 ? 0 : 1));
});

test('AI difficulty ordering: stronger levels beat weaker ones', () => {
  const wins = (strong: 'expert' | 'hard' | 'medium', weak: 'hard' | 'medium' | 'easy') => {
    let w = 0;
    for (let i = 1; i <= 8; i++) {
      const r = playGame(strong, weak, i * 7);
      if (r.winner === 0) w++;
    }
    return w;
  };
  assert.ok(wins('expert', 'easy') >= 6, 'expert should beat easy');
  assert.ok(wins('hard', 'medium') >= 5, 'hard should beat medium');
  assert.ok(wins('medium', 'easy') >= 5, 'medium should beat easy');
});

import { describe as describeX, it as itX } from 'node:test';
describeX('human bat is always solid', () => {
  itX('a ball fired through the idle human bat is blocked (never passes through), without any click', async () => {
    const { MatchSim } = await import('../src/games/mini-ping-pong/physics/sim.ts');
    let blocked = 0;
    for (let k = 0; k < 12; k++) {
      const sim = new MatchSim({ gamesToWin: 1, pointsToWin: 11 }, 0, 100 + k);
      sim.state = 'rally'; sim.rules.phase = 'rally'; sim.rules.lastHitter = 1; sim.rules.bouncedOpp = true;
      const P = sim.engine.paddles[0];
      P.pos.x = (k - 6) * 0.05; P.pos.y = 0.96; P.pos.z = 1.9;
      sim.players[0].target = { x: P.pos.x, y: 0.96, z: 1.9 };
      sim.engine.ball = { p: { x: P.pos.x, y: 0.96 + (k % 3) * 0.02, z: 1.2 }, v: { x: 0, y: 0, z: 5 }, w: { x: 0, y: 0, z: 0 } };
      let crossed = false, hit = false;
      for (let i = 0; i < 240 && !crossed; i++) {
        sim.update(1 / 240);
        if (sim.stats.hit0) hit = true;
        if (sim.engine.ball.p.z > 2.3) crossed = true;
      }
      assert.ok(hit && !crossed, `ball ${k} hit=${hit} crossed=${crossed}`);
      blocked++;
    }
    assert.equal(blocked, 12);
  });
  itX('a human swing produces visible spin on the ball', async () => {
    const { MatchSim } = await import('../src/games/mini-ping-pong/physics/sim.ts');
    let best = 0;
    for (const type of ['drive', 'push'] as const) {
      const sim = new MatchSim({ gamesToWin: 1, pointsToWin: 11 }, 1, 5);
      sim.state = 'rally'; sim.rules.phase = 'rally'; sim.rules.lastHitter = 1; sim.rules.bouncedOpp = false;
      sim.engine.ball = { p: { x: 0.1, y: 0.95, z: 0.3 }, v: { x: 0, y: 0.5, z: 3.2 }, w: { x: 0, y: 0, z: 0 } };
      sim.requestSwing(0, type, { x: 0, z: -1.9 }, 0.2, 1.5);
      for (let i = 0; i < 600; i++) { sim.update(1 / 240); if (sim.stats.hit0) break; }
      const w = sim.engine.ball.w;
      best = Math.max(best, Math.hypot(w.x, w.y, w.z));
    }
    assert.ok(best > 30, `spin ${best} rad/s`);
  });
});

import { humanGame } from '../scripts/human-sim';
describeX('human control (scripted pointer user, no clicks)', () => {
  itX('a bat that merely follows the ball gets real rallies, can reach short balls, serves legally and does not double-hit', () => {
    let hits = 0, serveFaults = 0, doubleHits = 0, wins = 0;
    for (let i = 1; i <= 4; i++) {
      const r = humanGame('medium', i, false);
      hits += r.hits; wins += r.winner === 0 ? 1 : 0;
      serveFaults += r.reasons['H-serve-fault'] ?? 0; doubleHits += r.reasons['H-double-hit'] ?? 0;
    }
    assert.ok(hits >= 60, `human returns ${hits}`);
    assert.ok(serveFaults <= 8, `human serve faults ${serveFaults}`);
    assert.ok(doubleHits <= 6, `double hits ${doubleHits}`);
    assert.ok(wins >= 1, `wins ${wins}`);
  });
  itX('the human bat can be moved over the table up to the net, and follows the pointer quickly', async () => {
    const { MatchSim } = await import('../src/games/mini-ping-pong/physics/sim.ts');
    const sim = new MatchSim({ gamesToWin: 1, pointsToWin: 11 }, 0, 3);
    sim.setTarget(0, 0.4, 0.05);
    assert.ok(sim.players[0].target.z <= 0.15, `target z ${sim.players[0].target.z}`);
    sim.setTarget(0, 0.4, 0.9);
    for (let i = 0; i < 24; i++) sim.update(1 / 240); // 100 ms
    const P = sim.paddle(0);
    const left = Math.hypot(P.pos.x - 0.4, P.pos.z - 0.9);
    assert.ok(left < 0.35, `still ${left.toFixed(2)} m away after 100 ms`);
  });
});

describeX('legal-touch rule for the bat', () => {
  itX('a bat parked in the path never causes a volley: the ball passes until it has bounced on that side, then the bat is solid', async () => {
    const { MatchSim } = await import('../src/games/mini-ping-pong/physics/sim.ts');
    const sim = new MatchSim({ gamesToWin: 1, pointsToWin: 11 }, 1, 9);
    sim.state = 'rally'; sim.rules.phase = 'rally'; sim.rules.lastHitter = 1; sim.rules.bouncedOpp = false;
    const P = sim.engine.paddles[0]; P.pos = { x: 0, y: 0.95, z: 0.5 }; sim.players[0].target = { x: 0, y: 0.95, z: 0.5 };
    sim.engine.ball = { p: { x: 0, y: 1.0, z: -0.3 }, v: { x: 0, y: 0, z: 4 }, w: { x: 0, y: 0, z: 0 } };
    for (let i = 0; i < 40; i++) sim.update(1 / 240);
    assert.equal(sim.canTouch(0), false);
    assert.ok(!sim.stats.hit0, 'bat touched the ball before it bounced');
    assert.notEqual(sim.rules.score[1], 1, 'volley point was awarded');
  });
});

describeX('human returns leave the bat low, not steeply up', () => {
  itX('scripted pointer user: drive/push returns average a flat elevation (< 20 deg) and almost none are lobs', async () => {
    const { MatchSim, mulberry32 } = await import('../src/games/mini-ping-pong/physics/sim.ts');
    const { attachAI } = await import('../src/games/mini-ping-pong/physics/ai.ts');
    const els: number[] = [];
    for (const seed of [1, 2, 3]) {
      const sim = new MatchSim({ gamesToWin: 1, pointsToWin: 11 }, (seed % 2) as 0 | 1, seed);
      attachAI(sim, 1, 'medium', 'balanced', seed * 3);
      const rng = mulberry32(seed + 4); let t = 0; let planned = false;
      sim.onPlan = (i: { player: number; type: string }) => { if (i.player === 0 && i.type !== 'serve') planned = true; };
      while (t < 200 && sim.state !== 'matchOver') {
        t += 1 / 60; const b = sim.engine.ball;
        if (sim.state === 'serve' && sim.rules.server === 0) { if (!sim.tossed) { if (sim.stateT > 0.8) sim.toss(0); } else if (!sim.players[0].armed && !sim.players[0].stroke) sim.requestSwing(0, 'serve', { x: 0, z: -1, maxSpeed: 6 }, 0.4, 1.0); }
        else if ((sim.state === 'rally' || sim.state === 'serve') && (b.v.z > 0 || b.p.z > 0.2)) sim.setTarget(0, b.p.x, b.p.z);
        sim.players[0].hint = { x: rng() - 0.5, z: -1.0, maxSpeed: 10 };
        sim.update(1 / 60);
        for (const e of sim.events.splice(0)) if (e.type === 'hit' && e.player === 0 && planned) { const v = sim.engine.ball.v; els.push(Math.atan2(v.y, Math.hypot(v.x, v.z)) * 57.3); planned = false; }
      }
    }
    assert.ok(els.length >= 30, `only ${els.length} returns`);
    const avg = els.reduce((a, b) => a + b, 0) / els.length;
    assert.ok(avg < 20, `average elevation ${avg.toFixed(1)}`);
    assert.ok(els.filter((e) => e > 35).length <= els.length * 0.1, 'too many steep shots');
  });
});

describeX('AI audit regressions', () => {
  itX('the AI mostly drives (not reflex pushes), never lobs steeply, and rallies between equals are neither 2 hits nor endless', async () => {
    const { MatchSim } = await import('../src/games/mini-ping-pong/physics/sim.ts');
    const { attachAI } = await import('../src/games/mini-ping-pong/physics/ai.ts');
    const types: Record<string, number> = {}; const els: number[] = []; let hits = 0, pts = 0;
    for (const seed of [1, 2]) {
      const sim = new MatchSim({ gamesToWin: 1, pointsToWin: 11 }, (seed % 2) as 0 | 1, seed);
      attachAI(sim, 0, 'hard', 'balanced', seed * 3 + 1); attachAI(sim, 1, 'hard', 'balanced', seed * 5 + 2);
      sim.onPlan = (i: { type: string }) => { if (i.type !== 'serve') types[i.type] = (types[i.type] ?? 0) + 1; };
      let t = 0;
      while (sim.state !== 'matchOver' && t < 400) {
        t += 1 / 60; sim.update(1 / 60);
        for (const e of sim.events.splice(0)) {
          if (e.type === 'hit') { hits++; const v = sim.engine.ball.v; els.push(Math.atan2(v.y, Math.hypot(v.x, v.z)) * 57.3); }
          if (e.type === 'point') pts++;
        }
      }
    }
    const drives = types.drive ?? 0, pushes = types.push ?? 0;
    assert.ok(drives > pushes, `drives ${drives} vs pushes ${pushes}`);
    assert.ok(els.filter((e) => e > 40).length <= els.length * 0.05, 'too many steep (lob-like) shots');
    const hpp = hits / Math.max(1, pts);
    assert.ok(hpp > 3 && hpp < 80, `hits per point ${hpp.toFixed(1)}`);
  });
});
