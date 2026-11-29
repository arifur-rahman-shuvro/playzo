import type { ComponentType } from 'react';
import type { GameSDK } from '@/sdk/sdk';

/** Online multiplayer is intentionally not a mode (see project spec, section 11). */
export type GameMode = 'solo' | 'local' | 'ai';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';

export const MODE_LABEL: Record<GameMode, string> = {
  solo: 'Solo',
  local: 'Local multiplayer',
  ai: 'Play with AI',
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
};

/** A per-game setup choice rendered by the platform on the pre-match screen (memory only, never persisted). */
export interface GameOption {
  id: string;
  label: string;
  choices: { value: string; label: string }[];
  default: string;
  /** Show only in these modes (all modes when omitted). */
  modes?: GameMode[];
}

export interface Player {
  id: string;
  name: string;
  kind: 'human' | 'ai';
}

export interface GameResult {
  /** Winner player id, or null for a draw / solo run. */
  winnerId: string | null;
  scores: Record<string, number>;
  /** Short line for the game-over screen, e.g. "Player 1 wins". */
  summary?: string;
  /** Optional: how the game-over screen should feel. Derived from `winnerId` when omitted (solo games can set it). */
  outcome?: 'win' | 'lose' | 'draw';
}

/** Props every game module receives from the platform. */
export interface GameProps {
  mode: GameMode;
  players: Player[];
  difficulty?: Difficulty;
  /** Values of the manifest `options` chosen on the setup screen (option id -> choice value). */
  settings?: Record<string, string>;
  paused: boolean;
  muted: boolean;
  /** Shared services: cleanup registry, audio, etc. Dispose is handled by the platform. */
  sdk: GameSDK;
  onReady: () => void;
  onStart: () => void;
  onScoreUpdate: (playerId: string, score: number) => void;
  onGameEnd: (result: GameResult) => void;
  onExit: () => void;
}

export type GameComponent = ComponentType<GameProps>;

export interface GameManifest {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  /** Public asset path, relative to the site root (e.g. "assets/games/<slug>/thumb.webp"). */
  thumbnail?: string;
  instructions?: string;
  modes: GameMode[];
  /** Required when `modes` includes "ai". */
  difficulties?: Difficulty[];
  players: { min: number; max: number };
  /** Optional extra setup choices (e.g. match length). */
  options?: GameOption[];
  controls?: { keyboard?: string; touch?: string };
  /** Lazy-loaded game module. Nothing is imported until the game is opened. */
  loader: () => Promise<{ default: GameComponent }>;
}
