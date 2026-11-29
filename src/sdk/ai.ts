import type { Difficulty } from '@/types/game';

/**
 * Contract for a game-specific opponent. Each game ships its own implementation
 * (minimax, heuristics, rules, probabilities...). The platform never contains
 * game logic or hard-coded AI. Implementations must follow the real rules and
 * use no hidden information, no network, and no paid APIs.
 */
export interface AIPlayer<State, Move> {
  initialize(): void;
  getMove(state: State): Move | Promise<Move>;
  setDifficulty(level: Difficulty): void;
  reset(): void;
  dispose(): void;
}
