import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameProps } from '@/types/game';
import { MiniCricketApp, isTouchDevice, type HudState } from './app';
import { PERSONALITY_LABEL } from './physics/ai';

function webglAvailable(): boolean {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
const TONE: Record<string, string> = { good: 'border-emerald-400/60 bg-emerald-500/25', bad: 'border-rose-400/60 bg-rose-500/25', neutral: 'border-white/30 bg-black/60' };
const DOT: Record<string, string> = { W: 'bg-rose-500 text-white', '4': 'bg-emerald-500 text-black', '6': 'bg-violet-400 text-black', '•': 'bg-white/15 text-white/60' };

export default function MiniCricket(props: GameProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props); propsRef.current = props;
  const appRef = useRef<MiniCricketApp | null>(null);
  const [progress, setProgress] = useState(0);
  const [hud, setHud] = useState<HudState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const touch = isTouchDevice();

  useEffect(() => {
    const host = hostRef.current; if (!host) return;
    if (!webglAvailable()) { setError('Your browser or device cannot run the 3D stadium (WebGL is unavailable).'); return; }
    setError(null); setLost(false); setProgress(0);
    const app = new MiniCricketApp({ host, props: () => propsRef.current, onHud: setHud, onContextLost: () => setLost(true) });
    appRef.current = app;
    let cancelled = false;
    const dispose = propsRef.current.sdk.cleanup.add(() => app.dispose());
    app.init(setProgress).then(() => { if (cancelled) return; app.start(); propsRef.current.onReady(); })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? `Could not load the stadium (${e.message}).` : 'Could not load the stadium.'); });
    return () => { cancelled = true; dispose(); app.dispose(); appRef.current = null; };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  const app = appRef.current;
  const h = hud;
  const bowler = h && (h.role === 'bowl' || h.role === 'both');
  const batter = h && (h.role === 'bat' || h.role === 'both');
  const battingName = h ? h.names[h.battingTeam] : '';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05070b] text-white" data-testid="cricket-root" data-phase={h?.phase ?? 'loading'} data-runs={h ? `${h.runs}/${h.wkts}` : ''} data-innings={h?.innings ?? ''} data-role={h?.role ?? ''}>
      <div ref={hostRef} className="absolute inset-0" />
      {!h && !error && (
        <div className="absolute inset-x-6 bottom-8 mx-auto max-w-sm text-center" role="status">
          <div className="mb-2 text-sm text-white/80">Preparing the stadium… {Math.round(progress * 100)}%</div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-violet-400 transition-[width]" style={{ width: `${progress * 100}%` }} /></div>
        </div>
      )}
      {(error || lost) && (
        <div role="alert" className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center">
          <p className="max-w-sm text-base">{lost ? 'The graphics context was lost (low memory or background tab).' : error}</p>
          <div className="flex gap-2">
            {!error?.includes('WebGL') && <button type="button" className="btn btn-primary" onClick={retry}>{lost ? 'Restore the stadium' : 'Try again'}</button>}
            <button type="button" className="btn btn-secondary" onClick={props.onExit}>Back</button>
          </div>
        </div>
      )}
      {h && (
        <>
          {/* Broadcast-style scoreboard (original design) */}
          <div className="pointer-events-none absolute left-1/2 top-2 z-10 w-[min(96%,35rem)] -translate-x-1/2 text-white" aria-hidden="true" data-testid="cricket-board">
            <div className="flex overflow-hidden rounded-t-xl border border-white/15 bg-[#0B0D12]/88 shadow-lg backdrop-blur-sm">
              <div className="w-1.5 shrink-0" style={{ background: h.battingTeam === 0 ? '#8B7CFF' : '#F5A524' }} />
              <div className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1 sm:gap-3 sm:px-3">
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-bold uppercase tracking-wider sm:text-xs" style={{ color: h.battingTeam === 0 ? '#B8AEFF' : '#FFC25A' }}>{battingName}</div>
                  <div className="flex items-center gap-1 text-[9px] uppercase tracking-widest text-white/55"><span className="rounded bg-rose-500 px-1 font-bold text-white">LIVE</span>{h.innings === 1 ? '1st inn' : '2nd inn'}</div>
                </div>
                <div className="font-mono text-2xl font-extrabold tabular-nums sm:text-3xl" data-testid="cricket-score">{h.runs}/{h.wkts}</div>
                <div className="text-[10px] leading-tight text-white/65 sm:text-xs"><div className="uppercase tracking-wider text-white/45">Overs</div><div className="font-mono text-sm text-white">{h.overs}<span className="text-white/50">/{h.oversTotal}</span></div></div>
                <div className="ml-auto flex max-w-[44%] flex-wrap justify-end gap-0.5">
                  {h.over.map((l, i) => <span key={i} className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-semibold ${DOT[l] ?? 'bg-sky-400/80 text-black'}`}>{l}</span>)}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-b-xl border border-t-0 border-white/10 bg-black/70 px-3 py-1 text-[10px] text-white/80 backdrop-blur-sm sm:text-xs">
              <span className="font-mono">*{h.striker.runs} <span className="text-white/50">({h.striker.balls})</span> · {h.non.runs} <span className="text-white/50">({h.non.balls})</span></span>
              <span className="truncate text-center">
                {h.innings === 1 ? <>CRR {h.crr} · {h.maxWk} wkts</> : h.need !== null && h.need > 0 ? <>Target {h.target} · need <b className="text-white">{h.need}</b> from {h.ballsLeft}{h.rrr ? ` · RRR ${h.rrr}` : ''}</> : <>Target {h.target}</>}
                {h.free && <span className="ml-2 rounded bg-amber-400 px-1.5 font-bold text-black">FREE HIT</span>}
              </span>
              <span className="text-white/60">{h.series ? <>Series {h.series.wins[0]}–{h.series.wins[1]} · Bo{h.series.total}</> : h.firstInnings ?? ''}</span>
            </div>
          </div>
          {h.replay && (
            <>
              <div className="pointer-events-none absolute left-1/2 top-[78px] z-20 -translate-x-1/2 rounded-md bg-rose-600 px-3 py-1 text-xs font-extrabold tracking-widest" data-testid="cricket-replay">{h.replay.label}</div>
              <div data-ui className="absolute bottom-4 left-1/2 z-30 -translate-x-1/2"><button type="button" className="btn btn-secondary !min-h-[40px] !px-4" onClick={() => app?.skipReplay()}>Skip replay</button></div>
            </>
          )}
          {h.personality && <div className="pointer-events-none absolute right-2 top-[74px] z-10 rounded-full bg-black/55 px-2 py-1 text-[11px] text-white/75" aria-hidden="true">{h.names[1]} · {PERSONALITY_LABEL[h.personality]}</div>}

          {h.banner && (
            <div key={h.banner.id} className={`pointer-events-none absolute left-1/2 top-[30%] z-10 -translate-x-1/2 rounded-2xl border px-6 py-3 text-center backdrop-blur-sm motion-safe:animate-[ccfade_.25s_ease-out] ${TONE[h.banner.tone]}`}>
              <div className="text-2xl font-extrabold tracking-wide sm:text-4xl">{h.banner.title}</div>
              {h.banner.sub && <div className="text-xs text-white/85 sm:text-sm">{h.banner.sub}</div>}
            </div>
          )}
          {h.shot && <div key={h.shot.id} className="pointer-events-none absolute bottom-[26%] left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white/95 backdrop-blur-sm motion-safe:animate-[ccshot_1.8s_ease-out_forwards] sm:text-sm">{h.shot.text}</div>}
          {h.prompt && !h.banner && !h.tutorial && <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 mx-auto w-fit max-w-[70%] rounded-full bg-black/65 px-4 py-2 text-center text-xs backdrop-blur-sm sm:text-sm" data-testid="cricket-prompt">{h.prompt}</div>}

          {/* Batting aim widget */}
          {batter && (
            <div className="pointer-events-none absolute bottom-3 right-3 z-10 flex flex-col items-center gap-1" aria-hidden="true" data-testid="cricket-aim">
              <div className="relative h-[84px] w-[84px] rounded-full border border-white/25 bg-black/45">
                <div className="absolute inset-1 rounded-full border border-dashed border-white/15" />
                <div className="absolute left-1/2 top-1/2 h-[38px] w-[3px] origin-bottom rounded bg-emerald-400" style={{ transform: `translate(-50%,-100%) rotate(${h.aim.az}rad) scaleY(${0.45 + h.aim.loft * 0.55})` }} />
                <div className="absolute left-1/2 top-[3px] -translate-x-1/2 text-[9px] text-white/60">straight</div>
              </div>
              <div className="text-[10px] text-white/70">{h.aim.loft > 0.6 ? 'Lofted' : h.aim.loft > 0.25 ? 'Drive' : 'Ground'}</div>
              {touch && <button type="button" data-ui className="btn btn-secondary pointer-events-auto !min-h-[34px] !px-3 !text-xs" onPointerDown={(e) => { e.stopPropagation(); app?.blockNow(); }}>Block</button>}
            </div>
          )}

          {/* Bowling panel */}
          {bowler && h.phase !== 'over' && (
            <div data-ui className="absolute bottom-3 right-3 z-20 flex max-w-[min(94%,22rem)] flex-col gap-1.5 rounded-2xl border border-white/15 bg-black/65 p-2 text-xs backdrop-blur-sm" style={batter ? { bottom: 140 } : undefined} data-testid="cricket-bowl-panel">
              <div className="flex gap-1" role="group" aria-label="Delivery type">
                {(['fast', 'medium', 'off', 'leg'] as const).map((t, i) => (
                  <button key={t} type="button" aria-pressed={h.bowl.type === t} className={`btn !min-h-[34px] flex-1 !px-1 !text-[11px] ${h.bowl.type === t ? 'btn-primary' : 'btn-secondary'}`} onClick={() => app?.setBowlType(t)}>{i + 1} {t === 'off' ? 'Off spin' : t === 'leg' ? 'Leg spin' : t[0].toUpperCase() + t.slice(1)}</button>
                ))}
              </div>
              <label className="flex items-center gap-2">Pace
                <input type="range" min={0} max={1} step={0.05} value={h.bowl.pace} onChange={(e) => app?.setPace(Number(e.target.value))} className="flex-1 accent-violet-400" aria-label="Pace" />
              </label>
              <div className="flex items-center gap-1">
                {(h.bowl.type === 'fast' || h.bowl.type === 'medium') && <button type="button" className="btn btn-secondary !min-h-[32px] !px-2 !text-[11px]" onClick={() => app?.setSwing(h.bowl.swing >= 0.5 ? -1 : h.bowl.swing + 0.5)}>Swing {h.bowl.swing === 0 ? 'none' : h.bowl.swing > 0 ? `off ${Math.abs(h.bowl.swing) * 100}%` : `leg ${Math.abs(h.bowl.swing) * 100}%`}</button>}
                <button type="button" className="btn btn-secondary !min-h-[32px] !px-2 !text-[11px]" onClick={() => app?.cycleField()}>Field: {h.bowl.fieldLabel}</button>
                <span className="ml-auto text-white/70">{h.bowl.lenLabel}</span>
              </div>
              {(touch || h.role === 'bowl') && <button type="button" className="btn btn-primary !min-h-[40px]" data-testid="cricket-bowl-btn" onClick={() => app?.bowlPress()}>{h.meter !== null ? 'Release!' : 'Bowl'}</button>}
              {h.meter !== null && (
                <div className="relative h-3 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
                  <div className="absolute inset-y-0 bg-emerald-500/70" style={{ left: '88%', width: '12%' }} />
                  <div className="absolute inset-y-0 w-1 bg-white" style={{ left: `${h.meter * 100}%` }} />
                </div>
              )}
            </div>
          )}

          {h.toss?.pending && (
            <div data-ui className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 p-4" data-testid="cricket-toss">
              <div className="w-full max-w-xs rounded-2xl border border-white/20 bg-[#121722] p-5 text-center">
                <div className="text-lg font-bold">You won the toss!</div>
                <div className="mt-1 text-sm text-white/70">Choose what to do first</div>
                <div className="mt-4 flex gap-2">
                  <button type="button" className="btn btn-primary flex-1" onClick={() => app?.chooseToss(true)}>Bat</button>
                  <button type="button" className="btn btn-secondary flex-1" onClick={() => app?.chooseToss(false)}>Bowl</button>
                </div>
              </div>
            </div>
          )}
          {h && h.role === 'bowl' && h.phase === 'play' && (
            <div data-ui className="absolute bottom-[88px] right-3 z-20 flex flex-wrap justify-end gap-2" data-testid="cricket-field-buttons">
              <button type="button" className="btn btn-secondary !min-h-[44px] !px-3" onClick={() => app?.cycleFielder()}>Switch</button>
              <button type="button" className="btn btn-secondary !min-h-[44px] !px-3" onClick={() => app?.fieldDive()}>Dive</button>
              <button type="button" className="btn btn-primary !min-h-[44px] !px-3" onClick={() => app?.fieldThrow(0)}>Throw bowler end</button>
              <button type="button" className="btn btn-primary !min-h-[44px] !px-3" onClick={() => app?.fieldThrow(1)}>Throw keeper end</button>
            </div>
          )}
          {batter && h.phase === 'play' && (
            <div data-ui className="absolute bottom-[88px] right-3 z-20 flex gap-2" data-testid="cricket-run-buttons">
              <button type="button" className="btn btn-primary !min-h-[44px] !px-4" onClick={() => app?.callRun()}>Run</button>
              <button type="button" className="btn btn-secondary !min-h-[44px] !px-4" onClick={() => app?.callStay()}>Stay</button>
            </div>
          )}
          <button type="button" data-ui className="btn btn-secondary absolute left-2 top-[74px] z-20 !min-h-[30px] !px-2 !text-[11px]" onClick={() => app?.toggleCard()} aria-pressed={h.card}>Scorecard</button>
          {batter && !touch && <div className="pointer-events-none absolute bottom-3 left-[130px] z-10 flex gap-1 text-[10px]" aria-hidden="true">{(['front', 'back'] as const).map((f) => <span key={f} className={`rounded-full px-2 py-0.5 ${h.foot === f ? 'bg-violet-400 text-black' : 'bg-black/55 text-white/70'}`}>{f === 'front' ? 'Z front foot' : 'X back foot'}</span>)}</div>}
          {batter && touch && <div data-ui className="absolute bottom-3 left-[130px] z-20 flex gap-1">{(['front', 'back'] as const).map((f) => <button key={f} type="button" aria-pressed={h.foot === f} className={`btn !min-h-[30px] !px-2 !text-[10px] ${h.foot === f ? 'btn-primary' : 'btn-secondary'}`} onClick={() => app?.setFoot(h.foot === f ? 'auto' : f)}>{f === 'front' ? 'Front foot' : 'Back foot'}</button>)}</div>}
          {h.card && h.sheet && (
            <div data-ui className="absolute inset-x-3 top-14 z-30 mx-auto max-h-[70%] max-w-lg overflow-auto rounded-2xl border border-white/20 bg-[#0B0D12]/95 p-3 text-xs" data-testid="cricket-scorecard">
              <div className="mb-2 flex items-center justify-between"><b className="text-sm">Scorecard</b><button type="button" className="btn btn-secondary !min-h-[28px] !px-2 !text-[11px]" onClick={() => app?.toggleCard()}>Close</button></div>
              {h.sheet.map((s, i) => (
                <div key={i} className="mb-3">
                  <div className="flex justify-between border-b border-white/10 pb-1 font-semibold"><span>{s.team}</span><span>{s.runs}/{s.wkts} ({s.overs} ov)</span></div>
                  {s.batters.map((b) => <div key={b.n} className="flex justify-between py-0.5 text-white/80"><span>Batter {b.n}{b.out ? '' : ' *'}</span><span>{b.runs} ({b.balls}) · {b.fours}×4 {b.sixes}×6</span></div>)}
                  <div className="mt-1 flex flex-wrap gap-1">{s.balls.map((l, k) => <span key={k} className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-semibold ${DOT[l] ?? 'bg-sky-400/80 text-black'}`}>{l}</span>)}</div>
                </div>
              ))}
            </div>
          )}
          {bowler && !h.toss?.pending && (
            <div data-ui className="absolute left-2 top-24 z-20 flex flex-col gap-1">
              {([['yorker', '5 Yorker'], ['bouncer', '6 Bouncer'], ['slower', '7 Slower'], ['wide', '8 Wide yorker']] as const).map(([v, l]) => <button key={v} type="button" className="btn btn-secondary !min-h-[28px] !px-2 !text-[11px]" onClick={() => app?.setVariation(v)}>{l}</button>)}
            </div>
          )}
          {h.tutorial && !props.paused && !h.toss?.pending && (
            <div className="absolute inset-x-3 bottom-3 z-20 mx-auto max-w-md rounded-xl border border-white/15 bg-black/75 p-3 text-xs leading-relaxed backdrop-blur-sm sm:text-sm" data-testid="cricket-tutorial" data-ui>
              {h.role === 'bowl' ? <p><b>You bowl first.</b> Pick the delivery type and field, aim the green ring on the pitch, start the run-up and click/tap again inside the <b>green window</b> to release accurately.</p>
                : h.role === 'both' ? <p>Two players, one device. The <b>batter</b> uses the mouse/touch (aim + click to swing). The <b>bowler</b> uses WASD to aim, 1–4 for type, and Enter to run up then release.</p>
                : <p><b>You bat first.</b> Move the mouse (or touch) to aim: left/right = leg/off side, up = lofted. <b>Click / tap just as the ball reaches you</b>. Right-click / Shift / Block = defend.</p>}
              <button type="button" className="btn btn-secondary mt-2 !min-h-[34px] !px-3 !text-xs" onClick={() => setHud((x) => (x ? { ...x, tutorial: false } : x))}>Got it</button>
            </div>
          )}
          <div className="sr-only" aria-live="polite" role="status">{h.announce}</div>
        </>
      )}
      <style>{'@keyframes ccshot{0%{opacity:0;transform:translate(-50%,6px)}12%{opacity:1;transform:translate(-50%,0)}70%{opacity:1}100%{opacity:0}}@keyframes ccfade{from{opacity:0;transform:translate(-50%,6px)}to{opacity:1;transform:translate(-50%,0)}}'}</style>
    </div>
  );
}
