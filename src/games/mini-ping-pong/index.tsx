import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameProps } from '@/types/game';
import { MiniPingPongApp, isTouchDevice, type HudState } from './app';
import { PERSONALITY_LABEL } from './physics/ai';

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const TONE: Record<string, string> = { good: 'border-emerald-400/60 bg-emerald-500/20', bad: 'border-rose-400/60 bg-rose-500/20', neutral: 'border-white/30 bg-black/55' };

export default function MiniPingPong(props: GameProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const appRef = useRef<MiniPingPongApp | null>(null);
  const [progress, setProgress] = useState(0);
  const [hud, setHud] = useState<HudState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [scout, setScout] = useState(true);
  const touch = isTouchDevice();
  const mode = props.mode === 'local' ? 'local' : 'ai';

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (!webglAvailable()) { setError('Your browser or device cannot run the 3D table (WebGL is unavailable).'); return; }
    setError(null); setLost(false); setProgress(0);
    const app = new MiniPingPongApp({
      host,
      props: () => propsRef.current,
      onHud: setHud,
      onContextLost: () => setLost(true),
    });
    appRef.current = app;
    let cancelled = false;
    const dispose = propsRef.current.sdk.cleanup.add(() => app.dispose());
    app.init(setProgress).then(() => {
      if (cancelled) return;
      app.start();
      propsRef.current.onReady();
    }).catch((e: unknown) => {
      if (!cancelled) setError(e instanceof Error ? `Could not load the game assets (${e.message}).` : 'Could not load the game assets.');
    });
    return () => { cancelled = true; dispose(); app.dispose(); appRef.current = null; };
  }, [attempt]);

  useEffect(() => {
    if (!scout) return;
    const t = window.setTimeout(() => setScout(false), 6500);
    return () => clearTimeout(t);
  }, [scout]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  const names = [props.players[0]?.name ?? 'Player 1', props.players[1]?.name ?? 'Player 2'];

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05070b] text-white" data-testid="pingpong-root" data-mode={mode}
      data-phase={hud?.phase ?? 'loading'} data-score={hud ? `${hud.score[0]}-${hud.score[1]}` : ''} data-games={hud ? `${hud.games[0]}-${hud.games[1]}` : ''}>
      <div ref={hostRef} className="absolute inset-0" />

      {!hud && !error && (
        <div className="absolute inset-x-6 bottom-8 mx-auto max-w-sm text-center" role="status">
          <div className="mb-2 text-sm text-white/80">Setting up the table… {Math.round(progress * 100)}%</div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-violet-400 transition-[width]" style={{ width: `${progress * 100}%` }} /></div>
        </div>
      )}

      {(error || lost) && (
        <div role="alert" className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center">
          <p className="max-w-sm text-base">{lost ? 'The graphics context was lost (the device was low on memory or the tab was in the background).' : error}</p>
          <div className="flex gap-2">
            {!error?.includes('WebGL') && <button type="button" className="btn btn-primary" onClick={retry}>{lost ? 'Restore the table' : 'Try again'}</button>}
            <button type="button" className="btn btn-secondary" onClick={props.onExit}>Back</button>
          </div>
        </div>
      )}

      {hud && (
        <>
          {/* Match strip: games, server, rally */}
          <div className="pointer-events-none absolute left-1/2 top-2 z-10 max-w-[96%] -translate-x-1/2 whitespace-nowrap rounded-full border border-white/15 bg-black/55 px-3 py-1 text-xs backdrop-blur-sm sm:text-sm" aria-hidden="true">
            <span className={hud.server === 0 ? 'font-semibold text-amber-300' : 'text-white/80'}>{hud.server === 0 ? '● ' : ''}{names[0]}</span>
            <span className="mx-2 font-mono text-base font-semibold tabular-nums sm:text-lg">{hud.score[0]} – {hud.score[1]}</span>
            <span className={hud.server === 1 ? 'font-semibold text-amber-300' : 'text-white/80'}>{names[1]}{hud.server === 1 ? ' ●' : ''}</span>
            <span className="ml-2 hidden text-white/55 sm:inline">Game {hud.gameNo} · games {hud.games[0]}–{hud.games[1]} · first to {hud.gamesToWin}</span>
          </div>
          {hud.rally >= 3 && <div className="pointer-events-none absolute right-3 top-2 z-10 rounded-full bg-black/55 px-2.5 py-1 text-xs text-white/80" aria-hidden="true">Rally {hud.rally}</div>}
          {(hud.gamePoint !== null) && hud.phase !== 'over' && hud.phase !== 'break' && (
            <div className="pointer-events-none absolute left-3 top-2 z-10 rounded-full bg-amber-400/90 px-2.5 py-1 text-xs font-semibold text-black" aria-hidden="true">
              {hud.matchPoint !== null ? 'Match point' : 'Game point'}
            </div>
          )}

          {/* Opponent scouting card (AI mode) */}
          {mode === 'ai' && hud.personality && scout && (
            <div className="pointer-events-none absolute left-1/2 top-12 z-10 w-[min(92%,26rem)] -translate-x-1/2 rounded-xl border border-white/15 bg-black/65 px-3 py-2 text-center text-xs backdrop-blur-sm sm:text-sm">
              <span className="font-semibold">{names[1]}</span> · {PERSONALITY_LABEL[hud.personality]}
            </div>
          )}

          {/* Banner */}
          {hud.shot && (
            <div key={hud.shot.id} className="pointer-events-none absolute bottom-[18%] left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur-sm motion-safe:animate-[ppshot_1.6s_ease-out_forwards] sm:text-sm">{hud.shot.text}</div>
          )}
          {hud.banner && (
            <div key={hud.banner.id} className={`pointer-events-none absolute left-1/2 top-[34%] z-10 -translate-x-1/2 rounded-2xl border px-5 py-3 text-center backdrop-blur-sm motion-safe:animate-[ppfade_.25s_ease-out] ${TONE[hud.banner.tone]}`}>
              <div className="text-lg font-semibold sm:text-2xl">{hud.banner.title}</div>
              {hud.banner.sub && <div className="text-xs text-white/80 sm:text-sm">{hud.banner.sub}</div>}
            </div>
          )}

          {/* Serve prompt / tutorial */}
          {hud.prompt && !hud.banner && (
            <div className="pointer-events-none absolute inset-x-0 bottom-16 z-10 mx-auto w-fit max-w-[92%] rounded-full bg-black/65 px-4 py-2 text-center text-sm backdrop-blur-sm" data-testid="pp-prompt">{hud.prompt}</div>
          )}
          {hud.tutorial && !props.paused && (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 mx-auto max-w-md rounded-xl border border-white/15 bg-black/70 p-3 text-xs leading-relaxed backdrop-blur-sm sm:text-sm" data-testid="pp-tutorial">
              {mode === 'ai' ? (
                touch
                  ? <p><b>Drag</b> to move your paddle. <b>Tap</b> to toss and swing; time it as the ball bounces back. A <b>second finger</b> (or the Push button) plays a safe backspin push. Swipe sideways while you swing to aim.</p>
                  : <p><b>Move the mouse</b> (or WASD / arrows) to place your paddle. <b>Click / Space</b> to toss, then to swing as the ball comes back; <b>right-click / Q</b> for a backspin push. Move sideways while you swing to aim.</p>
              ) : (
                <p><b>{names[0]}</b> plays the bottom/left half, <b>{names[1]}</b> the top/right. Touch or mouse: drag to move, tap/click to swing. Keyboard: {names[0]} WASD + Space (Q push), {names[1]} arrows + Enter (. push).</p>
              )}
              <button type="button" className="btn btn-secondary pointer-events-auto mt-2 !min-h-[36px] !px-3 !text-xs" onClick={() => setHud((h) => (h ? { ...h, tutorial: false } : h))}>Got it</button>
            </div>
          )}

          {/* Single-finger push button for touch play */}
          {touch && mode === 'ai' && !hud.tutorial && hud.phase !== 'over' && (
            <button type="button" aria-label="Push (backspin)" className="btn btn-secondary absolute bottom-4 right-4 z-10 !h-14 !min-h-0 !w-14 !rounded-full !p-0 text-xs"
              onPointerDown={(e) => { e.stopPropagation(); appRef.current?.pushNow(); }}>Push</button>
          )}

          <div className="sr-only" aria-live="polite" role="status">{hud.announce}</div>
        </>
      )}
      <style>{'@keyframes ppshot{0%{opacity:0;transform:translate(-50%,6px)}12%{opacity:1;transform:translate(-50%,0)}70%{opacity:1}100%{opacity:0}}@keyframes ppfade{from{opacity:0;transform:translate(-50%,6px)}to{opacity:1;transform:translate(-50%,0)}}'}</style>
    </div>
  );
}
