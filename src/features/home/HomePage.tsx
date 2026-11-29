import { motion, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/common/EmptyState';
import { GameCard } from '@/components/game/GameCard';
import { PlayIcon } from '@/components/ui/Icons';
import { allGames, listCategories } from '@/registry';
import { assetUrl } from '@/utils/asset';

export function HomePage() {
  const reduce = useReducedMotion();
  const games = allGames();
  const categories = listCategories();
  const featured = games.slice(0, 6);
  const recent = games.slice(-4).reverse();

  return (
    <>
      <section className="theme-stage relative isolate overflow-hidden border-b border-line">
        <img
          src={assetUrl('assets/hero/hero-playzo.webp')}
          alt=""
          width={1920}
          height={1100}
          // React 18 only forwards the lowercase attribute; it marks the hero as the LCP image.
          {...{ fetchpriority: 'high' }}
          decoding="async"
          className="absolute inset-0 -z-10 h-full w-full object-cover object-[75%_center]"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-bg via-bg/85 to-bg/20 sm:via-bg/40 sm:to-transparent" />
        <div className="container-page flex min-h-[60vh] flex-col justify-center py-20 sm:min-h-[70vh]">
          <motion.div initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: 'easeOut' }} className="max-w-xl">
            <p className="text-sm font-medium text-accent">Instant browser games</p>
            <h1 className="mt-3 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">Open. Play. Enjoy.</h1>
            <p className="mt-5 max-w-md text-base leading-relaxed text-muted sm:text-lg">
              Pick a game and play in seconds: alone, with a friend on the same device, or against AI. No account. Nothing saved.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/games" className="btn btn-primary">
                <PlayIcon width={16} height={16} /> Play now
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {games.length === 0 ? (
        <section className="container-page">
          <EmptyState
            illustration
            title="Games are on the way"
            description="The library is empty for now. Once games are added, they will show up here, ready to play instantly."
          />
        </section>
      ) : (
        <div className="container-page space-y-14 py-14">
          <section aria-labelledby="featured">
            <h2 id="featured" className="mb-5 text-xl font-semibold tracking-tight">
              Featured
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((g) => (
                <GameCard key={g.id} game={g} />
              ))}
            </div>
          </section>

          {categories.length > 0 && (
            <section aria-labelledby="cats">
              <h2 id="cats" className="mb-5 text-xl font-semibold tracking-tight">
                Categories
              </h2>
              <ul className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <li key={c}>
                    <Link to={`/categories/${encodeURIComponent(c)}`} className="btn btn-secondary capitalize">
                      {c}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {games.length > 3 && (
            <section aria-labelledby="recent">
              <h2 id="recent" className="mb-5 text-xl font-semibold tracking-tight">
                Recently added
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {recent.map((g) => (
                  <GameCard key={g.id} game={g} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
