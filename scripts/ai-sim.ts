// Headless AI-vs-AI harness: npx tsx scripts/ai-sim.ts [gamesPerPair]
import { MatchSim } from '../src/games/mini-ping-pong/physics/sim';
import { attachAI, type Personality } from '../src/games/mini-ping-pong/physics/ai';
import type { Difficulty } from '../src/types/game';

export function playGame(d0: Difficulty, d1: Difficulty, seed: number, p0: Personality = 'balanced', p1: Personality = 'balanced', maxSec = 900) {
  const sim = new MatchSim({ gamesToWin: 1, pointsToWin: 11 }, (seed % 2) as 0 | 1, seed);
  attachAI(sim, 0, d0, p0, seed * 3 + 1);
  attachAI(sim, 1, d1, p1, seed * 5 + 2);
  const reasons: Record<string, number> = {};
  let t = 0, rallies = 0, hits = 0;
  while (sim.state !== 'matchOver' && t < maxSec) {
    sim.update(1 / 60); t += 1 / 60;
    for (const e of sim.events.splice(0)) {
      if (e.type === 'point') { reasons[e.reason] = (reasons[e.reason] ?? 0) + 1; rallies++; }
      if (e.type === 'hit') hits++;
    }
  }
  return { score: [...sim.rules.score], winner: sim.rules.matchWinner, sec: t, reasons, hitsPerPoint: hits / Math.max(1, rallies), longest: sim.longestRally };
}

if (process.argv[1]?.endsWith('ai-sim.ts')) {
  const n = Number(process.argv[2] ?? 3);
  const pairs: [Difficulty, Difficulty][] = [['expert', 'expert'], ['expert', 'easy'], ['hard', 'medium'], ['medium', 'easy']];
  for (const [a, b] of pairs) {
    let wa = 0, wb = 0; const t0 = Date.now(); const rs: Record<string, number> = {}; let hp = 0, lg = 0, sc = '';
    for (let i = 0; i < n; i++) {
      const r = playGame(a, b, i + 1);
      if (r.winner === 0) wa++; else if (r.winner === 1) wb++;
      for (const k in r.reasons) rs[k] = (rs[k] ?? 0) + r.reasons[k];
      hp += r.hitsPerPoint / n; lg = Math.max(lg, r.longest); sc += `${r.score.join('-')} `;
    }
    console.log(`${a} vs ${b}: ${wa}-${wb}  hits/pt ${hp.toFixed(1)} longest ${lg}  ${JSON.stringify(rs)}  [${sc.trim()}] ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  }
}
