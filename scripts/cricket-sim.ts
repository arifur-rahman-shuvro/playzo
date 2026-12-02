/** Headless AI-vs-AI soak/balance run: npx tsx scripts/cricket-sim.ts [matches] */
import type { Difficulty } from '../src/types/game';
import { CricketAI, type Personality } from '../src/games/mini-cricket/physics/ai';
import { MatchSim } from '../src/games/mini-cricket/physics/sim';

export interface MatchStats { runs: number[]; wk: number[]; balls: number[]; fours: number; sixes: number; dots: number; legal: number; ext: number; catches: number; lbw: number; bowled: number; runout: number; steps: number; stuck: boolean; winner: number | null }

export function aiMatch(batDiff: Difficulty, bowlDiff: Difficulty, seed: number, overs = 5, wickets = 5, pb: Personality = 'balanced', pw: Personality = 'balanced'): MatchStats {
  const sim = new MatchSim({ overs, wickets }, 0, seed);
  const ais = [new CricketAI(batDiff, pb, seed), new CricketAI(bowlDiff, pw, seed + 1)];
  const st: MatchStats = { runs: [], wk: [], balls: [], fours: 0, sixes: 0, dots: 0, legal: 0, ext: 0, catches: 0, lbw: 0, bowled: 0, runout: 0, steps: 0, stuck: false, winner: null };
  // team 0 = batDiff AI in innings 1; roles swap so both sides use both profiles: in innings 2 team 1 bats with bowlDiff AI
  let guard = 0;
  while (sim.phase !== 'over' && guard++ < 6_000_000) {
    const batAI = sim.cur === 0 ? ais[0] : ais[1];
    const bowlAI = sim.cur === 0 ? ais[1] : ais[0];
    sim.fieldDifficulty = sim.cur === 0 ? bowlDiff : batDiff;
    batAI.tickBat(sim); bowlAI.tickBowl(sim);
    sim.update(1 / 60);
    for (const e of sim.events.splice(0)) {
      if (e.type === 'rope') { if (e.runs === 4) st.fours++; else st.sixes++; }
      if (e.type === 'ball') { if (e.record.legal) st.legal++; else st.ext++; if (e.record.label === '•') st.dots++; }
      if (e.type === 'wicket') { if (e.how === 'caught') st.catches++; if (e.how === 'lbw') st.lbw++; if (e.how === 'bowled') st.bowled++; if (e.how === 'runout') st.runout++; }
      if (e.type === 'matchEnd') st.winner = e.winner;
    }
  }
  st.steps = guard; st.stuck = sim.phase !== 'over';
  st.runs = sim.innings.map((i) => i.runs); st.wk = sim.innings.map((i) => i.wickets); st.balls = sim.innings.map((i) => i.legalBalls);
  return st;
}

if (process.argv[1]?.endsWith('cricket-sim.ts')) {
  const n = Number(process.argv[2] ?? 12);
  const D: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];
  for (const bat of D) for (const bowl of ['medium'] as Difficulty[]) {
    let runs = 0, balls = 0, wk = 0, f = 0, s = 0, d = 0, leg = 0, ext = 0, stuck = 0, c = 0, l = 0, b = 0, ro = 0;
    for (let i = 0; i < n; i++) {
      const m = aiMatch(bat, bowl, 100 + i);
      runs += m.runs[0]; balls += m.balls[0]; wk += m.wk[0]; f += m.fours; s += m.sixes; d += m.dots; leg += m.legal; ext += m.ext; c += m.catches; l += m.lbw; b += m.bowled; ro += m.runout; if (m.stuck) stuck++;
    }
    console.log(`bat ${bat.padEnd(6)} v bowl ${bowl}: inn1 avg ${(runs / n).toFixed(1)} runs ${(wk / n).toFixed(1)} wk /${(balls / n / 6).toFixed(1)} ov  RPO ${(runs / (balls / 6)).toFixed(1)}  4s ${(f / n).toFixed(1)} 6s ${(s / n).toFixed(1)} dots ${((d / (leg + ext)) * 100).toFixed(0)}% extras ${((ext / (leg + ext)) * 100).toFixed(0)}% | c ${c} lbw ${l} b ${b} ro ${ro} stuck ${stuck}`);
  }
}
