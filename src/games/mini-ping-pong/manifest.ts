import type { GameManifest } from '@/types/game';

export const miniPingPong: GameManifest = {
  id: 'mini-ping-pong',
  slug: 'mini-ping-pong',
  name: 'Mini Ping Pong',
  description: 'Real table-tennis physics with spin, a smart AI opponent and a fast local two-player mode.',
  category: 'sports',
  thumbnail: 'assets/games/mini-ping-pong/thumb.webp',
  instructions:
    'Move your paddle, toss to serve, then swing as the ball comes back. Topspin dips, backspin floats and sidespin curves. First to 11 (win by 2) takes the game.',
  modes: ['ai', 'local'],
  difficulties: ['easy', 'medium', 'hard', 'expert'],
  players: { min: 2, max: 2 },
  options: [
    { id: 'match', label: 'Match length', default: '3', choices: [{ value: '1', label: 'Single game' }, { value: '3', label: 'Best of 3' }, { value: '5', label: 'Best of 5' }] },
    { id: 'personality', label: 'Opponent style', default: 'random', modes: ['ai'], choices: [{ value: 'random', label: 'Surprise me' }, { value: 'defensive', label: 'Defensive' }, { value: 'balanced', label: 'Balanced' }, { value: 'aggressive', label: 'Aggressive' }] },
    { id: 'camera', label: 'Camera', default: 'standard', modes: ['ai'], choices: [{ value: 'standard', label: 'Standard' }, { value: 'dynamic', label: 'Dynamic' }, { value: 'wide', label: 'Wide' }] },
    { id: 'quality', label: 'Graphics', default: 'auto', choices: [{ value: 'auto', label: 'Auto' }, { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }] },
  ],
  controls: {
    keyboard: 'Mouse/WASD/arrows move · Space or click = toss & swing · Q or right-click = backspin push · Local: P1 WASD+Space, P2 arrows+Enter',
    touch: 'Drag to move · tap to toss & swing · second finger or Push button = backspin push',
  },
  loader: () => import('./index'),
};
