import type { GameManifest } from '@/types/game';
import { miniPingPong } from '@/games/mini-ping-pong/manifest';
import { miniCricket } from '@/games/mini-cricket/manifest';

/**
 * The game registry. Intentionally EMPTY: games are added one at a time, after
 * their requirements and assets are approved (see README, "Adding a game").
 *
 * Example entry shape (do not add games here without approval):
 *   {
 *     id: 'example', slug: 'example', name: 'Example', description: '...',
 *     category: 'puzzle', modes: ['solo'], players: { min: 1, max: 1 },
 *     loader: () => import('@/games/example'),
 *   }
 */
export const games: GameManifest[] = [miniPingPong, miniCricket];
