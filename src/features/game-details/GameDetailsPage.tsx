import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '@/components/common/EmptyState';
import { ArrowLeftIcon, PlayIcon } from '@/components/ui/Icons';
import { getGame } from '@/registry';
import { DIFFICULTY_LABEL, MODE_LABEL } from '@/types/game';
import { assetUrl } from '@/utils/asset';

export function GameDetailsPage() {
  const { slug } = useParams();
  const game = getGame(slug);

  if (!game) {
    return (
      <div className="container-page">
        <EmptyState
          level={1}
          title="Game not found"
          description="We could not find that game. It may have been removed or the link is wrong."
          action={
            <Link to="/games" className="btn btn-primary">
              Browse games
            </Link>
          }
        />
      </div>
    );
  }

  const playersText = game.players.min === game.players.max ? `${game.players.min}` : `${game.players.min}–${game.players.max}`;

  return (
    <div className="container-page py-10">
      <Link to="/games" className="mb-6 inline-flex items-center gap-2 text-sm text-muted hover:text-fg">
        <ArrowLeftIcon width={16} height={16} /> All games
      </Link>
      <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
        <div className="aspect-[16/10] overflow-hidden rounded-2xl border border-line bg-elevated">
          {game.thumbnail && <img src={assetUrl(game.thumbnail)} alt={`${game.name} artwork`} className="h-full w-full object-cover" />}
        </div>
        <div>
          <p className="text-sm font-medium capitalize text-accent">{game.category}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{game.name}</h1>
          <p className="mt-4 leading-relaxed text-muted">{game.description}</p>

          <dl className="mt-6 space-y-4 text-sm">
            <div>
              <dt className="font-medium text-fg">Modes</dt>
              <dd className="mt-1.5 flex flex-wrap gap-1.5">
                {game.modes.map((m) => (
                  <span key={m} className="chip">
                    {MODE_LABEL[m]}
                  </span>
                ))}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-fg">Players</dt>
              <dd className="mt-1 text-muted">{playersText}</dd>
            </div>
            {game.modes.includes('ai') && game.difficulties && (
              <div>
                <dt className="font-medium text-fg">AI difficulty</dt>
                <dd className="mt-1 text-muted">{game.difficulties.map((d) => DIFFICULTY_LABEL[d]).join(', ')}</dd>
              </div>
            )}
            {game.instructions && (
              <div>
                <dt className="font-medium text-fg">How to play</dt>
                <dd className="mt-1 leading-relaxed text-muted">{game.instructions}</dd>
              </div>
            )}
            {game.controls && (
              <div>
                <dt className="font-medium text-fg">Controls</dt>
                <dd className="mt-1 space-y-1 text-muted">
                  {game.controls.keyboard && <p>Keyboard: {game.controls.keyboard}</p>}
                  {game.controls.touch && <p>Touch: {game.controls.touch}</p>}
                </dd>
              </div>
            )}
          </dl>

          <Link to={`/play/${game.slug}`} className="btn btn-primary mt-8">
            <PlayIcon width={16} height={16} /> Play
          </Link>
        </div>
      </div>
    </div>
  );
}
