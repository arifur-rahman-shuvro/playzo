import { useState, type FormEvent } from 'react';
import { DIFFICULTY_LABEL, MODE_LABEL, type Difficulty, type GameManifest, type GameMode, type Player } from '@/types/game';
import { defaultPlayers } from '@/sdk/session';

export function ModeMenu({ game, onSelect }: { game: GameManifest; onSelect: (m: GameMode) => void }) {
  const hints: Record<GameMode, string> = {
    solo: 'Play on your own.',
    local: 'Take turns or play together on this device.',
    ai: 'Face a computer opponent. You choose the difficulty.',
  };
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-3 px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{game.name}</h1>
      <p className="mb-2 text-sm text-muted">Choose how you want to play.</p>
      {game.modes.map((m) => (
        <button key={m} type="button" onClick={() => onSelect(m)} className="rounded-2xl border border-line bg-surface p-4 text-left transition-colors hover:border-accent/60">
          <span className="block font-semibold">{MODE_LABEL[m]}</span>
          <span className="mt-0.5 block text-sm text-muted">{hints[m]}</span>
        </button>
      ))}
    </div>
  );
}

interface SetupProps {
  game: GameManifest;
  mode: GameMode;
  initialDifficulty: Difficulty | null;
  onBack: () => void;
  onStart: (players: Player[], difficulty: Difficulty | null, settings: Record<string, string>) => void;
}

export function PlayerSetup({ game, mode, initialDifficulty, onBack, onStart }: SetupProps) {
  const levels = game.difficulties ?? [];
  const [difficulty, setDifficulty] = useState<Difficulty | null>(initialDifficulty ?? (mode === 'ai' ? levels[0] ?? null : null));
  const [players, setPlayers] = useState<Player[]>(() => defaultPlayers(mode, game, initialDifficulty));
  const options = (game.options ?? []).filter((o) => !o.modes || o.modes.includes(mode));
  const [settings, setSettings] = useState<Record<string, string>>(() => Object.fromEntries((game.options ?? []).map((o) => [o.id, o.default])));
  const max = Math.max(game.players.max, 2);
  const min = Math.max(game.players.min, 2);

  const rename = (id: string, name: string) => setPlayers((ps) => ps.map((p) => (p.id === id ? { ...p, name } : p)));
  const addPlayer = () => setPlayers((ps) => [...ps, { id: `p${ps.length + 1}`, name: `Player ${ps.length + 1}`, kind: 'human' }]);
  const removePlayer = () => setPlayers((ps) => ps.slice(0, -1));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const final = players.map((p, i) => ({
      ...p,
      name: p.name.trim() || (p.kind === 'ai' ? 'AI' : `Player ${i + 1}`),
    }));
    onStart(
      mode === 'ai' ? final.map((p) => (p.kind === 'ai' && difficulty ? { ...p, name: `AI (${DIFFICULTY_LABEL[difficulty]})` } : p)) : final,
      mode === 'ai' ? difficulty : null,
      settings,
    );
  };

  return (
    <form onSubmit={submit} className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{MODE_LABEL[mode]}</h1>
        <p className="mt-1 text-sm text-muted">Names are temporary and disappear when you leave.</p>
      </div>

      {mode === 'ai' && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Difficulty</legend>
          <div className="flex flex-wrap gap-2">
            {levels.map((l) => (
              <button key={l} type="button" aria-pressed={difficulty === l} onClick={() => setDifficulty(l)} className={`btn ${difficulty === l ? 'btn-primary' : 'btn-secondary'} !min-h-[40px]`}>
                {DIFFICULTY_LABEL[l]}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {options.map((o) => (
        <fieldset key={o.id}>
          <legend className="mb-2 text-sm font-medium">{o.label}</legend>
          <div className="flex flex-wrap gap-2">
            {o.choices.map((c) => (
              <button key={c.value} type="button" aria-pressed={settings[o.id] === c.value} onClick={() => setSettings((s) => ({ ...s, [o.id]: c.value }))} className={`btn ${settings[o.id] === c.value ? 'btn-primary' : 'btn-secondary'} !min-h-[40px]`}>
                {c.label}
              </button>
            ))}
          </div>
        </fieldset>
      ))}

      {mode !== 'ai' && (
        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-medium">{mode === 'solo' ? 'Your name' : 'Players'}</legend>
          {players.map((p, i) => (
            <label key={p.id} className="block">
              <span className="sr-only">Player {i + 1} name</span>
              <input
                value={p.name}
                onChange={(e) => rename(p.id, e.target.value)}
                maxLength={20}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm"
                placeholder={`Player ${i + 1}`}
              />
            </label>
          ))}
          {mode === 'local' && (
            <div className="flex gap-2">
              {players.length < max && (
                <button type="button" className="btn btn-secondary !min-h-[40px]" onClick={addPlayer}>
                  Add player
                </button>
              )}
              {players.length > min && (
                <button type="button" className="btn btn-ghost !min-h-[40px]" onClick={removePlayer}>
                  Remove player
                </button>
              )}
            </div>
          )}
        </fieldset>
      )}

      {mode === 'ai' && (
        <label className="block">
          <span className="mb-2 block text-sm font-medium">Your name</span>
          <input
            value={players[0]?.name ?? ''}
            onChange={(e) => rename('p1', e.target.value)}
            maxLength={20}
            className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm"
            placeholder="You"
          />
        </label>
      )}

      <div className="flex gap-3">
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Back
        </button>
        <button type="submit" className="btn btn-primary flex-1" disabled={mode === 'ai' && !difficulty}>
          Start
        </button>
      </div>
    </form>
  );
}
