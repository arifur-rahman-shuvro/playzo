import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/common/EmptyState';
import { GameCard } from '@/components/game/GameCard';
import { SearchIcon } from '@/components/ui/Icons';
import { allGames, listCategories, searchGames } from '@/registry';

export function LibraryPage() {
  // Filter state lives in memory only and resets on refresh.
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const total = allGames().length;
  const categories = listCategories();
  const results = useMemo(() => searchGames(query, category), [query, category]);

  return (
    <div className="container-page py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Games</h1>

      {total === 0 ? (
        <EmptyState
          illustration
          title="No games yet"
          description="The library is empty for now. Games will appear here as soon as they are added."
          action={
            <Link to="/" className="btn btn-secondary">
              Back home
            </Link>
          }
        />
      ) : (
        <>
          <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="relative sm:w-80">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search games"
                aria-label="Search games"
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface pl-10 pr-3 text-sm text-fg placeholder:text-muted"
              />
            </div>
            {categories.length > 0 && (
              <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)} className={`btn ${category === null ? 'btn-primary' : 'btn-secondary'} !min-h-[40px]`}>
                  All
                </button>
                {categories.map((c) => (
                  <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={`btn ${category === c ? 'btn-primary' : 'btn-secondary'} !min-h-[40px] capitalize`}>
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>

          {results.length === 0 ? (
            <EmptyState
              title="No matches"
              description="Nothing matches your search. Try a different word or clear the filter."
              action={
                <button type="button" className="btn btn-secondary" onClick={() => { setQuery(''); setCategory(null); }}>
                  Clear filters
                </button>
              }
            />
          ) : (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((g) => (
                <GameCard key={g.id} game={g} headingLevel={2} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
