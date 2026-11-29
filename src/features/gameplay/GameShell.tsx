import { AnimatePresence, motion } from 'framer-motion';
import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { LoadingMark } from '@/components/common/LoadingMark';
import { ExitIcon, FullscreenIcon, PauseIcon, PlayIcon, RestartIcon, VolumeIcon, VolumeOffIcon } from '@/components/ui/Icons';
import { createGameSDK, type GameSDK, initialSession, sessionReducer } from '@/sdk';
import { DIFFICULTY_LABEL, MODE_LABEL, type Difficulty, type GameManifest, type GameMode, type GameProps, type GameResult, type Player } from '@/types/game';
import { ModeMenu, PlayerSetup } from './SetupScreens';

type ShellSDK = GameSDK & { dispose: () => void };

export function GameShell({ game }: { game: GameManifest }) {
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(sessionReducer, initialSession);
  const [muted, setMuted] = useState(false);
  const [sdk, setSdk] = useState<ShellSDK | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  // One lazy component per game. Nothing from the game module is fetched until it is first rendered.
  const Game = useMemo(() => lazy(game.loader), [game]);

  const inMatch = state.phase !== 'menu' && state.phase !== 'setup';
  const exit = useCallback(() => navigate(`/games/${game.slug}`), [navigate, game.slug]);

  // A fresh SDK per match: leaving, restarting or a rematch disposes every timer, frame,
  // listener and audio context the previous match created.
  useEffect(() => {
    if (!inMatch) return;
    const s = createGameSDK(mutedRef.current);
    setSdk(s);
    return () => {
      s.dispose();
      setSdk(null);
    };
  }, [inMatch, state.matchId]);

  useEffect(() => {
    sdk?.audio.setMuted(muted);
  }, [sdk, muted]);

  // Single-mode games skip the mode menu.
  useEffect(() => {
    if (state.phase === 'menu' && game.modes.length === 1) dispatch({ type: 'SELECT_MODE', mode: game.modes[0] });
  }, [state.phase, game.modes]);

  // Escape toggles pause.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (state.phase === 'playing') dispatch({ type: 'PAUSE' });
      else if (state.phase === 'paused') dispatch({ type: 'RESUME' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.phase]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void viewportRef.current?.requestFullscreen?.();
  };
  const canFullscreen = typeof document !== 'undefined' && document.fullscreenEnabled;

  const handlers = useMemo(
    () => ({
      onReady: () => dispatch({ type: 'READY' }),
      onStart: () => dispatch({ type: 'START' }),
      onScoreUpdate: (playerId: string, score: number) => dispatch({ type: 'SCORE', playerId, score }),
      onGameEnd: (result: GameResult) => dispatch({ type: 'END', result }),
      onExit: exit,
    }),
    [exit],
  );

  const startMatch = (players: Player[], difficulty: Difficulty | null) => {
    if (difficulty) dispatch({ type: 'SET_DIFFICULTY', difficulty });
    dispatch({ type: 'SET_PLAYERS', players });
    dispatch({ type: 'BEGIN' });
  };

  // ---- Pre-match screens ----
  if (!inMatch) {
    return (
      <main className="flex min-h-[100dvh] flex-col bg-bg text-fg" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="container-page flex h-14 items-center">
          <button type="button" className="btn btn-ghost !px-3" onClick={exit}>
            <ExitIcon className="rotate-180" /> Back
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center">
          {state.phase === 'setup' && state.mode ? (
            <PlayerSetup
              game={game}
              mode={state.mode}
              initialDifficulty={state.difficulty}
              onBack={() => dispatch({ type: 'BACK_TO_MENU' })}
              onStart={startMatch}
            />
          ) : (
            <ModeMenu game={game} onSelect={(m: GameMode) => dispatch({ type: 'SELECT_MODE', mode: m })} />
          )}
        </div>
      </main>
    );
  }

  // ---- In-match shell ----
  const running = state.phase === 'playing';
  const modeLabel =
    state.mode === 'ai' && state.difficulty ? `Vs AI · ${DIFFICULTY_LABEL[state.difficulty]}` : state.mode ? MODE_LABEL[state.mode] : '';
  const status = { loading: 'Loading', ready: 'Ready', playing: 'Playing', paused: 'Paused', gameOver: 'Game over', menu: '', setup: '' }[state.phase];

  const gameProps: GameProps | null =
    sdk && state.mode
      ? {
          mode: state.mode,
          players: state.players,
          difficulty: state.difficulty ?? undefined,
          // true until the match is running: games must not advance while paused is true
          paused: !running,
          muted,
          sdk,
          ...handlers,
        }
      : null;

  return (
    <div className="flex h-[100dvh] flex-col bg-bg text-fg" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <div className="mr-auto min-w-0">
          <h1 className="truncate text-sm font-semibold sm:text-base">{game.name}</h1>
          <p className="text-xs text-muted" aria-live="polite">
            {modeLabel} · {status}
          </p>
        </div>

        <ul className="flex flex-wrap items-center gap-2" aria-label="Scoreboard">
          {state.players.map((p) => (
            <li key={p.id} className="chip !py-1.5 text-fg">
              <span className="mr-2 max-w-[8rem] truncate">
                {p.name}
                {p.kind === 'ai' && <span className="ml-1 text-accent">AI</span>}
              </span>
              <span className="font-semibold tabular-nums">{state.scores[p.id] ?? 0}</span>
            </li>
          ))}
        </ul>

        <div className="flex items-center">
          {(running || state.phase === 'paused') && (
            <button type="button" className="btn btn-ghost !px-3" aria-label={running ? 'Pause' : 'Resume'} onClick={() => dispatch({ type: running ? 'PAUSE' : 'RESUME' })}>
              {running ? <PauseIcon /> : <PlayIcon />}
            </button>
          )}
          <button type="button" className="btn btn-ghost !px-3" aria-label="Restart" onClick={() => dispatch({ type: 'RESTART' })}>
            <RestartIcon />
          </button>
          <button type="button" className="btn btn-ghost !px-3" aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted} onClick={() => setMuted((m) => !m)}>
            {muted ? <VolumeOffIcon /> : <VolumeIcon />}
          </button>
          {canFullscreen && (
            <button type="button" className="btn btn-ghost !px-3" aria-label="Toggle fullscreen" onClick={toggleFullscreen}>
              <FullscreenIcon />
            </button>
          )}
          <button type="button" className="btn btn-ghost !px-3" aria-label="Exit game" onClick={exit}>
            <ExitIcon />
          </button>
        </div>
      </header>

      <div ref={viewportRef} className="relative flex-1 overflow-hidden bg-surface">
        {gameProps && (
          <ErrorBoundary
            key={state.matchId}
            fallback={(error) => (
              <Overlay title="This game hit a problem" body={error.message || 'Something went wrong while running the game.'}>
                <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'RESTART' })}>
                  Restart
                </button>
                <button type="button" className="btn btn-secondary" onClick={exit}>
                  Exit
                </button>
              </Overlay>
            )}
          >
            <Suspense fallback={<LoadingMark label="Loading game" />}>
              <Game {...gameProps} />
            </Suspense>
          </ErrorBoundary>
        )}

        <AnimatePresence>
          {state.phase === 'ready' && (
            <Overlay key="ready" title="Ready?" body={state.players.map((p) => p.name).join(' vs ')}>
              <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'START' })} autoFocus>
                <PlayIcon width={16} height={16} /> Start
              </button>
            </Overlay>
          )}
          {state.phase === 'paused' && (
            <Overlay key="paused" title="Paused" body="Take a break. Your match is waiting.">
              <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'RESUME' })} autoFocus>
                Resume
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'RESTART' })}>
                Restart
              </button>
              <button type="button" className="btn btn-ghost" onClick={exit}>
                Exit
              </button>
            </Overlay>
          )}
          {state.phase === 'gameOver' && state.result && (
            <Overlay key="over" title="Game over" body={state.result.summary ?? resultText(state.result, state.players)}>
              <ul className="mb-2 w-full max-w-xs space-y-1 text-sm">
                {state.players.map((p) => (
                  <li key={p.id} className="flex justify-between">
                    <span>{p.name}</span>
                    <span className="font-semibold tabular-nums">{state.scores[p.id] ?? 0}</span>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'REMATCH' })} autoFocus>
                Rematch
              </button>
              <button type="button" className="btn btn-secondary" onClick={exit}>
                Exit
              </button>
            </Overlay>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function resultText(result: GameResult, players: Player[]): string {
  if (!result.winnerId) return 'It is a draw.';
  const w = players.find((p) => p.id === result.winnerId);
  return `${w?.name ?? 'Winner'} wins.`;
}

function Overlay({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      role="dialog"
      aria-modal="false"
      aria-label={title}
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-bg/80 px-6 text-center backdrop-blur-sm"
    >
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      <p className="max-w-sm text-sm text-muted">{body}</p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-3">{children}</div>
    </motion.div>
  );
}
