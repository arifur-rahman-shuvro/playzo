import type { GameMode, GameResult, Player } from '@/types/game';

export type Outcome = 'win' | 'lose' | 'draw';

/**
 * Decide how the game-over screen should feel. A game can state it via `result.outcome`;
 * otherwise it is derived: a human winner is a win, an AI winner is a loss, no winner is a draw.
 */
export function deriveOutcome(result: GameResult, players: Player[], mode: GameMode | null): Outcome {
  if (result.outcome) return result.outcome;
  if (!result.winnerId) return 'draw';
  const w = players.find((p) => p.id === result.winnerId);
  if (mode === 'ai' && w?.kind === 'ai') return 'lose';
  return 'win';
}
