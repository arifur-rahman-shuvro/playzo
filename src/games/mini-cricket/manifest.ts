import type { GameManifest } from '@/types/game';

export const miniCricket: GameManifest = {
  id: 'mini-cricket',
  slug: 'mini-cricket',
  name: 'Mini Cricket',
  description: 'Fast short-format cricket: time your shots, bowl with swing and spin, set the field, and chase the target against a smart AI or a friend.',
  category: 'sports',
  thumbnail: 'assets/games/mini-cricket/thumb.webp',
  instructions:
    'Batting: aim with the mouse or finger (left/right = leg/off side, up = lofted), then click or tap as the ball reaches you. Bowling: pick type and field, aim the pitch spot, start the run-up and release in the green window. Team with the most runs after the overs wins.',
  modes: ['ai', 'local'],
  difficulties: ['easy', 'medium', 'hard', 'expert'],
  players: { min: 2, max: 2 },
  options: [
    { id: 'overs', label: 'Overs per side', default: '2', choices: [{ value: '1', label: '1 over' }, { value: '2', label: '2 overs' }, { value: '3', label: '3 overs' }, { value: '5', label: '5 overs' }, { value: '10', label: '10 overs' }, { value: '20', label: '20 overs (T20)' }] },
    { id: 'wickets', label: 'Wickets', default: '3', choices: [{ value: '2', label: '2 wickets' }, { value: '3', label: '3 wickets' }, { value: '5', label: '5 wickets' }, { value: '10', label: '10 wickets' }] },
    { id: 'series', label: 'Match format', default: '1', choices: [{ value: '1', label: 'Single match' }, { value: '3', label: 'Best of 3 series' }, { value: '5', label: 'Best of 5 series' }] },
    { id: 'replay', label: 'Instant replays', default: 'on', choices: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
    { id: 'personality', label: 'Opponent style', default: 'random', modes: ['ai'], choices: [{ value: 'random', label: 'Surprise me' }, { value: 'defensive', label: 'Defensive' }, { value: 'balanced', label: 'Balanced' }, { value: 'attacking', label: 'Attacking' }] },
    { id: 'quality', label: 'Graphics', default: 'auto', choices: [{ value: 'auto', label: 'Auto' }, { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }] },
  ],
  controls: {
    keyboard: 'Bat: mouse or arrows to aim · Space/click = swing · Shift/right-click = defend · Z front foot / X back foot · Tab = scorecard. Bowl: mouse sets the pitch spot, 1–4 type, 5–8 yorker/bouncer/slower/wide, [ ] pace, Q/E swing, F field, Space = run-up then release',
    touch: 'Bat: touch where you want to hit (left/right = side, up = lofted) at the right moment · Block button. Bowl: drag the pitch spot, use the buttons, tap Bowl then tap again in the green window',
  },
  loader: () => import('./index'),
};
