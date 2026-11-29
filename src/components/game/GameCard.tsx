import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { MODE_LABEL, type GameManifest } from '@/types/game';
import { assetUrl } from '@/utils/asset';

export function GameCard({ game, headingLevel = 3 }: { game: GameManifest; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <motion.div whileHover={{ y: -4 }} whileTap={{ scale: 0.98 }} transition={{ type: 'spring', stiffness: 400, damping: 26 }}>
      <Link
        to={`/games/${game.slug}`}
        className="group block overflow-hidden rounded-2xl border border-line bg-surface transition-[border-color,box-shadow] duration-200 hover:border-accent/50 hover:shadow-[0_16px_36px_-16px_rgb(var(--accent)/0.55)]"
      >
        <div className="aspect-[16/10] w-full overflow-hidden bg-elevated">
          {game.thumbnail ? (
            <img
              src={assetUrl(game.thumbnail)}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : null}
        </div>
        <div className="space-y-2 p-4">
          <Heading className="font-semibold tracking-tight">{game.name}</Heading>
          <p className="line-clamp-2 text-sm text-muted">{game.description}</p>
          <ul className="flex flex-wrap gap-1.5" aria-label="Supported modes">
            {game.modes.map((m) => (
              <li key={m} className="chip">
                {MODE_LABEL[m]}
              </li>
            ))}
          </ul>
        </div>
      </Link>
    </motion.div>
  );
}
