import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { MODE_LABEL, type GameManifest } from '@/types/game';
import { assetUrl } from '@/utils/asset';

export function GameCard({ game }: { game: GameManifest }) {
  return (
    <motion.div whileHover={{ y: -3 }} transition={{ duration: 0.15 }}>
      <Link
        to={`/games/${game.slug}`}
        className="group block overflow-hidden rounded-2xl border border-line bg-surface transition-colors hover:border-accent/50"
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
          <h3 className="font-semibold tracking-tight">{game.name}</h3>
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
