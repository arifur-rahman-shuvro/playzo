// Headless "pointer user" vs AI: a scripted human that only moves the bat (no clicks) or also clicks. npx tsx scripts/human-sim.ts [games]
import { MatchSim, mulberry32 } from '../src/games/mini-ping-pong/physics/sim';
import { attachAI } from '../src/games/mini-ping-pong/physics/ai';
import { predict } from '../src/games/mini-ping-pong/physics/stroke';
import type { Difficulty } from '../src/types/game';

export function humanGame(diff: Difficulty, seed: number, click: boolean, noise = 0.12, chase = false) {
  const sim = new MatchSim({ gamesToWin: 1, pointsToWin: 11 }, (seed % 2) as 0 | 1, seed);
  attachAI(sim, 1, diff, 'balanced', seed * 5 + 2);
  const rng = mulberry32(seed + 77);
  const reasons: Record<string, number> = {};
  let t = 0, frame = 0, hits = 0, pts = [0, 0];
  while (sim.state !== 'matchOver' && t < 900) {
    t += 1 / 60; frame++;
    const b = sim.engine.ball;
    // the human tracks the ball with a noisy look-ahead of where it will be at bat height, like a person moving a mouse
    if (sim.state === 'serve' && sim.rules.server === 0) {
      if (!sim.tossed) { if (sim.stateT > 0.8) sim.toss(0); }
      else if (b.v.y > -9 && !sim.players[0].armed && !sim.players[0].stroke) sim.requestSwing(0, 'serve', { x: (rng() - 0.5) * 0.8, z: -1.0, maxSpeed: 6 }, 0.4, 1.0);
    } else if (sim.state === 'rally' || sim.state === 'serve') {
      const tr = predict(b, 1.0);
      let tx = 0, tz = 1.9;
      for (let k = 0; k <= tr.n; k += 6) { if (tr.p[k].z > 1.4) { tx = tr.p[k].x; tz = tr.p[k].z; break; } tx = tr.p[k].x; tz = Math.max(tr.p[k].z, 0.3); }
      if (chase) { if (b.v.z > 0 || b.p.z > 0.2) sim.setTarget(0, b.p.x, b.p.z); }
      else if (b.v.z > 0 || b.p.z > 0.2) sim.setTarget(0, tx + (rng() - 0.5) * noise * 2, tz + (rng() - 0.5) * noise * 2);
      sim.players[0].hint = { x: (rng() - 0.5) * 1.0, z: -1.0 };
      if (click && b.v.z > 0 && b.p.z > 0.3 && b.p.z < 1.9 && rng() < 0.08) sim.requestSwing(0, rng() < 0.7 ? 'drive' : 'push', { x: (rng() - 0.5) * 1.0, z: -1.0 }, 0.4, 0.6);
    }
    sim.update(1 / 60);
    for (const e of sim.events.splice(0)) {
      if (e.type === 'point') { const k = (e.winner === 0 ? 'H+' : 'H-') + e.reason; reasons[k] = (reasons[k] ?? 0) + 1; pts[e.winner]++; }
      if (e.type === 'hit' && e.player === 0) hits++;
    }
  }
  return { score: [...sim.rules.score], pts, hits, reasons, winner: sim.rules.matchWinner, longest: sim.longestRally };
}

if (process.argv[1]?.endsWith('human-sim.ts')) {
  const n = Number(process.argv[2] ?? 4);
  const chase = process.argv[3] === 'chase';
  for (const diff of ['easy', 'medium', 'hard'] as Difficulty[]) for (const click of [false, true]) {
    let w = 0, hits = 0, ptsH = 0, ptsA = 0; const rs: Record<string, number> = {};
    for (let i = 0; i < n; i++) { const r = humanGame(diff, i + 1, click, 0.12, chase); if (r.winner === 0) w++; hits += r.hits; ptsH += r.pts[0]; ptsA += r.pts[1]; for (const k in r.reasons) rs[k] = (rs[k] ?? 0) + r.reasons[k]; }
    console.log(`${diff} click=${click}: human wins ${w}/${n}, pts ${ptsH}-${ptsA}, human hits ${hits}  ${JSON.stringify(rs)}`);
  }
}
