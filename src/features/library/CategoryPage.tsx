import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '@/components/common/EmptyState';
import { GameCard } from '@/components/game/GameCard';
import { gamesInCategory } from '@/registry';

export function CategoryPage() {
  const { id = '' } = useParams();
  const name = decodeURIComponent(id);
  const list = gamesInCategory(name);

  return (
    <div className="container-page py-10">
      <h1 className="text-3xl font-semibold capitalize tracking-tight">{name}</h1>
      {list.length === 0 ? (
        <EmptyState
          title="Nothing here yet"
          description="There are no games in this category."
          action={
            <Link to="/games" className="btn btn-primary">
              Browse all games
            </Link>
          }
        />
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((g) => (
            <GameCard key={g.id} game={g} headingLevel={2} />
          ))}
        </div>
      )}
    </div>
  );
}
