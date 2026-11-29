import type { Difficulty, GameManifest, GameMode, GameResult, Player } from '@/types/game';

/**
 * Platform-owned match lifecycle (runtime memory only, never persisted):
 * menu -> setup -> loading -> ready -> playing <-> paused -> gameOver -> (rematch | exit)
 */
export type Phase = 'menu' | 'setup' | 'loading' | 'ready' | 'playing' | 'paused' | 'gameOver';

export interface MatchRecord {
  matchId: number;
  result: GameResult;
}

export interface SessionState {
  phase: Phase;
  mode: GameMode | null;
  difficulty: Difficulty | null;
  settings: Record<string, string>;
  players: Player[];
  scores: Record<string, number>;
  /** Bumped on every (re)start so the game component remounts with a clean state. */
  matchId: number;
  result: GameResult | null;
  /** Finished matches in this visit only. Gone when the player leaves the game. */
  history: MatchRecord[];
}

export type SessionAction =
  | { type: 'SELECT_MODE'; mode: GameMode }
  | { type: 'SET_DIFFICULTY'; difficulty: Difficulty }
  | { type: 'SET_PLAYERS'; players: Player[] }
  | { type: 'SET_SETTINGS'; settings: Record<string, string> }
  | { type: 'BEGIN' }
  | { type: 'READY' }
  | { type: 'START' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'SCORE'; playerId: string; score: number }
  | { type: 'END'; result: GameResult }
  | { type: 'REMATCH' }
  | { type: 'RESTART' }
  | { type: 'BACK_TO_MENU' };

export const initialSession: SessionState = {
  phase: 'menu',
  mode: null,
  difficulty: null,
  settings: {},
  players: [],
  scores: {},
  matchId: 0,
  result: null,
  history: [],
};

const zeroScores = (players: Player[]) => Object.fromEntries(players.map((p) => [p.id, 0]));

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'SELECT_MODE':
      if (state.phase !== 'menu') return state;
      return { ...state, mode: action.mode, phase: 'setup' };
    case 'SET_DIFFICULTY':
      return { ...state, difficulty: action.difficulty };
    case 'SET_SETTINGS':
      return { ...state, settings: action.settings };
    case 'SET_PLAYERS':
      return { ...state, players: action.players, scores: zeroScores(action.players) };
    case 'BEGIN':
      if (state.phase !== 'setup' || !state.mode || state.players.length === 0) return state;
      return { ...state, phase: 'loading', matchId: state.matchId + 1, result: null, scores: zeroScores(state.players) };
    case 'READY':
      return state.phase === 'loading' ? { ...state, phase: 'ready' } : state;
    case 'START':
      return state.phase === 'ready' || state.phase === 'loading' ? { ...state, phase: 'playing' } : state;
    case 'PAUSE':
      return state.phase === 'playing' ? { ...state, phase: 'paused' } : state;
    case 'RESUME':
      return state.phase === 'paused' ? { ...state, phase: 'playing' } : state;
    case 'SCORE':
      if (!(action.playerId in state.scores)) return state;
      return { ...state, scores: { ...state.scores, [action.playerId]: action.score } };
    case 'END':
      if (state.phase !== 'playing' && state.phase !== 'paused') return state;
      return {
        ...state,
        phase: 'gameOver',
        result: action.result,
        scores: { ...state.scores, ...action.result.scores },
        history: [...state.history, { matchId: state.matchId, result: action.result }],
      };
    case 'REMATCH':
    case 'RESTART':
      if (state.players.length === 0) return state;
      return { ...state, phase: 'loading', matchId: state.matchId + 1, result: null, scores: zeroScores(state.players) };
    case 'BACK_TO_MENU':
      return { ...initialSession };
    default:
      return state;
  }
}

/** Default players for a mode. Names are temporary and live only in memory. */
export function defaultPlayers(mode: GameMode, game: GameManifest, difficulty?: Difficulty | null): Player[] {
  if (mode === 'solo') return [{ id: 'p1', name: 'Player 1', kind: 'human' }];
  if (mode === 'ai') {
    return [
      { id: 'p1', name: 'You', kind: 'human' },
      { id: 'ai', name: difficulty ? `AI (${difficulty})` : 'AI', kind: 'ai' },
    ];
  }
  const count = Math.max(2, game.players.min);
  return Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}`, kind: 'human' as const }));
}
