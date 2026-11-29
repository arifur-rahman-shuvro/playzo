import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '@/components/common/EmptyState';
import { getGame } from '@/registry';
import { GameShell } from './GameShell';

export function PlayPage() {
  const { slug } = useParams();
  const game = getGame(slug);

  if (!game) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-bg px-4 text-fg">
        <EmptyState
        level={1}
          title="Game not found"
          description="We could not find that game, so there is nothing to play. Head back to the library."
          action={
            <>
              <Link to="/games" className="btn btn-primary">
                Browse games
              </Link>
              <Link to="/" className="btn btn-secondary">
                Go home
              </Link>
            </>
          }
        />
      </main>
    );
  }

  // key: a different game always gets a brand-new session.
  return <GameShell key={game.id} game={game} />;
}
