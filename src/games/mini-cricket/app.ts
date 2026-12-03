import type { Difficulty, GameProps } from '@/types/game';
import { makeGameAudio, type GameAudio } from './audio';
import { CricketAI, type Personality } from './physics/ai';
import type { ShotAim } from './physics/bat';
import { BOWL_LABEL, type BowlType, type DeliverySpec, SPEED_RANGE } from './physics/bowling';
import { PITCH_HALF } from './physics/constants';
import type { FieldPreset } from './physics/field';
import { FIELD_LABEL } from './physics/field';
import { gauss, mulberry32 } from './physics/rng';
import { MatchSim, type Phase, type SimEvent, type Team } from './physics/sim';
import { GameRenderer, type CamRole } from './render/GameRenderer';
import { QualityGovernor, type QualityLevel, type QualitySetting } from '../mini-ping-pong/render/quality';

export interface HudState {
  phase: Phase;
  battingTeam: Team;
  role: 'bat' | 'bowl' | 'both' | 'watch';
  names: [string, string];
  runs: number; wkts: number; overs: string; ballsLeft: number; maxWk: number; oversTotal: number;
  target: number | null; need: number | null; rrr: string | null; crr: string;
  over: string[]; free: boolean; innings: 1 | 2; firstInnings: string | null;
  striker: { runs: number; balls: number }; non: { runs: number; balls: number };
  bowl: { type: BowlType; typeLabel: string; pace: number; swing: number; field: FieldPreset; fieldLabel: string; lenLabel: string; ok: boolean };
  aim: { az: number; loft: number; block: boolean };
  meter: number | null;
  toss: { winner: Team; pending: boolean } | null;
  foot: 'auto' | 'front' | 'back';
  card: boolean;
  series: { total: number; wins: [number, number]; played: number } | null;
  replay: { on: boolean; label: string } | null;
  sheet: { team: string; runs: number; wkts: number; overs: string; balls: string[]; batters: { n: number; runs: number; balls: number; out: boolean; fours: number; sixes: number }[] }[] | null;
  shot: { text: string; id: number } | null;
  banner: { title: string; sub?: string; tone: 'good' | 'bad' | 'neutral'; id: number } | null;
  prompt: string | null;
  tutorial: boolean;
  announce: string;
  quality: QualityLevel;
  personality: Personality | null;
}

export interface AppOptions { host: HTMLElement; props: () => GameProps; onHud: (s: HudState) => void; onContextLost: () => void }
export const isTouchDevice = () => typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches ?? false);

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lenLabel = (len: number) => (len < 2.2 ? 'Yorker' : len < 4 ? 'Full' : len < 6.6 ? 'Good length' : len < 8.6 ? 'Short' : 'Bouncer');
const TYPES: BowlType[] = ['fast', 'medium', 'off', 'leg'];
const PRESETS: FieldPreset[] = ['attacking', 'balanced', 'defensive'];
const ASSIST: Record<Difficulty, number> = { easy: 0.45, medium: 0.35, hard: 0.25, expert: 0.18 };

export class MiniCricketApp {
  sim!: MatchSim;
  renderer!: GameRenderer;
  audio!: GameAudio;
  gov!: QualityGovernor;
  ai: CricketAI | null = null;
  personality: Personality | null = null;
  private hud!: HudState;
  private raf = 0; private last = 0;
  private disposed = false; private finished = false;
  private bannerId = 0; private bannerUntil = 0; private shotId = 0; private shotUntil = 0;
  private hudT = 0;
  private cleanup: (() => void)[] = [];
  private keys = new Set<string>();
  private aim = { az: 0, loft: 0.25, block: false };
  private sel = { type: 'fast' as BowlType, pace: 0.7, swing: 0, x: 0.2, len: 6, field: 'balanced' as FieldPreset };
  private bowlRng = mulberry32(99);
  private released = false;
  private lastScore: [number, number] = [-1, -1];
  private lastBallN = 0;
  private resizeObs: ResizeObserver | null = null;
  private frameMs = 16;
  private mode: 'ai' | 'local' = 'ai';
  private difficulty: Difficulty = 'medium';
  private endTimer: number | null = null;
  private nextTimer: number | null = null;
  /** Instant replays after wickets and boundaries (set false in tests / via the Instant replays option). */
  replayOn = true;
  replay: { label: string; t: number } | null = null;
  private highlight: 'wicket' | 'boundary' | null = null;
  private lastRendered = 0;
  private touch = false;
  /** Test hook: >1 runs the simulation faster than real time (software-GL browsers are slow). */
  timeScale = 1;
  private toss: { winner: Team; pending: boolean } | null = null;
  private foot: 'auto' | 'front' | 'back' = 'auto';
  private showCard = false;
  series = { total: 1, wins: [0, 0] as [number, number], played: 0, firstBat0: 0 as Team };
  private seedBase = 0; private cfg = { overs: 2, wickets: 3 };

  constructor(private o: AppOptions) {}
  private p() { return this.o.props(); }

  async init(onProgress: (p: number) => void) {
    const props = this.p(); const s = props.settings ?? {};
    this.mode = props.mode === 'local' ? 'local' : 'ai';
    this.difficulty = props.difficulty ?? 'medium';
    this.touch = isTouchDevice();
    const seed = (Math.random() * 2 ** 31) | 0;
    const firstBat: Team = this.mode === 'ai' ? (Math.random() < 0.5 ? 0 : 1) : 0;
    this.replayOn = (s.replay ?? 'on') !== 'off';
    this.series.total = Number(s.series ?? '1') || 1; this.series.firstBat0 = firstBat;
    this.seedBase = seed; this.cfg = { overs: Number(s.overs ?? '2'), wickets: Number(s.wickets ?? '3') };
    const winner: Team = Math.random() < 0.5 ? 0 : 1;
    this.toss = { winner, pending: this.mode === 'ai' && winner === 0 };
    this.sim = new MatchSim(this.cfg, firstBat, seed);
    this.bowlRng = mulberry32(seed ^ 0xabcdef);
    if (this.mode === 'ai') {
      const pick = s.personality && s.personality !== 'random' ? (s.personality as Personality) : (['attacking', 'balanced', 'defensive'] as Personality[])[Math.floor(this.bowlRng() * 3)];
      this.personality = pick;
      this.ai = new CricketAI(this.difficulty, pick, seed);
    }
    this.gov = new QualityGovernor((s.quality as QualitySetting) ?? 'auto', this.touch);
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.renderer = new GameRenderer(this.o.host, { level: this.gov.level, reducedMotion: !!reduced });
    this.renderer.onContextLost = this.o.onContextLost;
    const rc = this.o.host.getBoundingClientRect(); this.renderer.setSize(rc.width, rc.height);
    await this.renderer.load(onProgress);
    this.audio = makeGameAudio(props.sdk.audio);
    this.bindInput();
    this.resizeObs = new ResizeObserver(() => { const r = this.o.host.getBoundingClientRect(); this.renderer.setSize(r.width, r.height); });
    this.resizeObs.observe(this.o.host);
    this.configureRoles();
    this.hud = this.buildHud(); this.hud.tutorial = true;
    const n = this.names();
    if (this.toss && !this.toss.pending) { const t = this.toss.winner; if (this.mode === 'ai') { const bats = Math.random() < 0.5; this.startWith(bats ? t : t === 0 ? 1 : 0); this.banner('Toss', `${n[t]} won the toss and chose to ${bats ? 'bat' : 'bowl'}`, 'neutral', 2600); } }
    this.emit();
    if (import.meta.env.DEV || (typeof location !== 'undefined' && /[?&]e2e=1/.test(location.search))) (window as unknown as Record<string, unknown>).__cricket = this;
  }

  start() {
    this.last = performance.now();
    const loop = (t: number) => { if (this.disposed) return; this.raf = requestAnimationFrame(loop); this.frame(t); };
    this.raf = requestAnimationFrame(loop);
  }

  /** Re-create the match with the chosen first batting team (toss). */
  private startWith(firstBat: Team) {
    this.sim = new MatchSim(this.cfg, firstBat, this.seedBase);
    this.configureRoles();
  }
  chooseToss(bat: boolean) {
    if (!this.toss?.pending) return;
    this.toss = { winner: this.toss.winner, pending: false };
    this.startWith(bat ? 0 : 1);
    const n = this.names();
    this.banner('Toss', `${n[0]} chose to ${bat ? 'bat' : 'bowl'} first`, 'neutral', 2200);
    this.emit();
  }
  toggleCard() { this.showCard = !this.showCard; this.emit(); this.syncHud(performance.now()); }
  setFoot(f: 'auto' | 'front' | 'back') { this.foot = f; }
  private sheet() {
    const sim = this.sim; const n = this.names();
    return sim.innings.map((inn, i) => {
      const cards = i === 0 ? (sim.cur === 0 ? sim.cards : sim.firstCards) : sim.cur === 1 ? sim.cards : null;
      const batters = (cards ?? []).map((c, k) => ({ n: k + 1, ...c })).filter((c) => c.balls > 0 || c.out || c.runs > 0);
      return { team: n[inn.batting], runs: inn.runs, wkts: inn.wickets, overs: sim.overText(inn), balls: inn.log.map((l) => l.label), batters };
    });
  }

  /** Delivery presets: yorker / bouncer / slower ball / wide yorker. */
  setVariation(v: 'yorker' | 'bouncer' | 'slower' | 'wide') {
    const s = this.sel;
    if (v === 'yorker') { s.len = 1.2; if (s.x > 0.5 || s.x < -0.4) s.x = 0.1; }
    if (v === 'bouncer') { s.len = 9.6; if (s.type === 'off' || s.type === 'leg') s.type = 'fast'; s.x = 0.2; }
    if (v === 'slower') s.pace = clamp(s.pace * 0.55, 0, 1);
    if (v === 'wide') { s.len = 1.4; s.x = 0.9; }
  }

  // ------------------------------------------------------------------ roles
  private names(): [string, string] { const p = this.p().players; return [p[0]?.name ?? 'Player 1', p[1]?.name ?? (this.mode === 'ai' ? 'Computer' : 'Player 2')]; }
  humanBats(): boolean { return this.mode === 'local' || this.sim.battingTeam === 0; }
  humanBowls(): boolean { return this.mode === 'local' || this.sim.bowlingTeam === 0; }
  private role(): HudState['role'] {
    const b = this.humanBats(), w = this.humanBowls();
    return b && w ? 'both' : b ? 'bat' : w ? 'bowl' : 'watch';
  }
  private configureRoles() {
    const sim = this.sim;
    if (this.mode === 'ai') {
      const humanBat = sim.battingTeam === 0;
      sim.fieldDifficulty = humanBat ? this.difficulty : 'medium';
      sim.assist = ASSIST[this.difficulty];
      sim.manualRuns = humanBat;
      sim.humanField = !humanBat;
      sim.batterRisk = humanBat ? 0.28 : 0.38;
    } else { sim.fieldDifficulty = 'medium'; sim.assist = 0.3; sim.batterRisk = 0.3; sim.manualRuns = true; sim.humanField = false; }
  }

  // ------------------------------------------------------------------ input
  private bindInput() {
    const host = this.o.host;
    const on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void) => { host.addEventListener(t, f as EventListener, { passive: false }); this.cleanup.push(() => host.removeEventListener(t, f as EventListener)); };
    on('pointermove', (e) => this.pointer(e, false));
    on('pointerdown', (e) => { if ((e.target as HTMLElement).closest('[data-ui]')) return; e.preventDefault(); this.pointer(e, true); });
    on('contextmenu', (e) => e.preventDefault());
    const kd = (e: KeyboardEvent) => this.keyDown(e); const ku = (e: KeyboardEvent) => { this.keys.delete(e.code); };
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    this.cleanup.push(() => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); });
  }

  private pointer(e: PointerEvent, down: boolean) {
    if (this.replay) { if (down) this.skipReplay(); return; }
    if (this.p().paused || this.finished) return;
    this.p().sdk.audio.unlock();
    if (this.hud.tutorial) { this.hud.tutorial = false; }
    const rc = this.o.host.getBoundingClientRect();
    const nx = (e.clientX - rc.left) / rc.width, ny = (e.clientY - rc.top) / rc.height;
    const sim = this.sim;
    if (down && sim.phase === 'play' && this.humanBats() && !(this.mode === 'local' && false)) { sim.callRun(); return; }
    const batting = this.humanBats() && (sim.phase === 'runup' || sim.phase === 'flight' || sim.phase === 'ready');
    const bowling = this.humanBowls() && this.mode === 'ai';
    if (batting && (this.mode === 'local' || !bowling || !this.humanBowls())) {
      this.aim.az = clamp((nx - 0.5) * 2 * 1.95, -2.2, 2.2);
      this.aim.loft = clamp((0.78 - ny) / 0.5, 0, 1);
      if (down) {
        this.aim.block = e.button === 2 || e.shiftKey;
        this.doSwing();
      }
      return;
    }
    if (bowling && sim.phase === 'play' && sim.humanField) {
      const g = this.renderer.groundAt(e.clientX, e.clientY);
      if (g) sim.setCtlTarget(g.x, g.z);
      if (down && sim.ctl !== null) sim.dive();
      return;
    }
    if (bowling) {
      const g = this.renderer.groundAt(e.clientX, e.clientY);
      if (g && sim.phase === 'ready') { this.sel.x = clamp(g.x, -1.6, 1.8); this.sel.len = clamp(PITCH_HALF - g.z, 0.8, 10.8); }
      if (down) this.bowlPress();
    }
  }

  private keyDown(e: KeyboardEvent) {
    if (this.replay) { if (['Space', 'Enter', 'Escape'].includes(e.code)) { e.preventDefault(); this.skipReplay(); } return; }
    if (this.p().paused || this.finished) return;
    if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(e.code)) e.preventDefault();
    this.p().sdk.audio.unlock();
    this.hud.tutorial = false;
    if (e.repeat && (e.code === 'Space' || e.code === 'Enter')) return;
    this.keys.add(e.code);
    const local = this.mode === 'local';
    const sim = this.sim;
    if (sim.phase === 'play' && this.humanBats()) { if (e.code === 'Space') sim.callRun(); if (e.code === 'KeyX' || e.code === 'KeyS') sim.callStay(); }
    if (sim.phase === 'play' && sim.humanField) {
      if (e.code === 'KeyC') this.cycleFielder();
      if (e.code === 'Space') sim.dive();
      if (e.code === 'KeyQ') sim.commandThrow(0);
      if (e.code === 'KeyE') sim.commandThrow(1);
      return;
    }
    if (e.code === 'Space') { if (this.humanBats() && (sim.phase === 'runup' || sim.phase === 'flight')) { this.aim.block = e.shiftKey; this.doSwing(); } else if (this.humanBowls() && !local) this.bowlPress(); }
    if (e.code === 'Enter' && local && this.humanBowls()) this.bowlPress();
    if (e.code === 'Tab') { e.preventDefault(); this.toggleCard(); }
    if (e.code === 'KeyZ' && this.humanBats() && !this.humanBowls()) this.foot = this.foot === 'front' ? 'auto' : 'front';
    if (e.code === 'KeyX' && this.humanBats() && !this.humanBowls()) this.foot = this.foot === 'back' ? 'auto' : 'back';
    if (this.humanBowls()) { const v = ({ Digit5: 'yorker', Digit6: 'bouncer', Digit7: 'slower', Digit8: 'wide' } as const)[e.code as 'Digit5']; if (v) this.setVariation(v); }
    if (this.humanBowls()) {
      const n = e.code.startsWith('Digit') ? Number(e.code.slice(5)) : 0;
      if (n >= 1 && n <= 4) this.sel.type = TYPES[n - 1];
      if (e.code === 'KeyQ') this.sel.swing = clamp(this.sel.swing - 0.5, -1, 1);
      if (e.code === 'KeyE') this.sel.swing = clamp(this.sel.swing + 0.5, -1, 1);
      if (e.code === 'KeyF') this.cycleField();
      if (e.code === 'BracketLeft') this.sel.pace = clamp(this.sel.pace - 0.1, 0, 1);
      if (e.code === 'BracketRight') this.sel.pace = clamp(this.sel.pace + 0.1, 0, 1);
    }
  }

  private keyAxis(dt: number) {
    const k = this.keys; const local = this.mode === 'local';
    const L = k.has('ArrowLeft') || (!local && k.has('KeyA')), R = k.has('ArrowRight') || (!local && k.has('KeyD'));
    const U = k.has('ArrowUp') || (!local && k.has('KeyW')), D = k.has('ArrowDown') || (!local && k.has('KeyS'));
    if (this.humanBats() && !(this.humanBowls() && !local && this.sim.phase === 'ready')) {
      if (L) this.aim.az = clamp(this.aim.az - dt * 2.2, -2.2, 2.2);
      if (R) this.aim.az = clamp(this.aim.az + dt * 2.2, -2.2, 2.2);
      if (U) this.aim.loft = clamp(this.aim.loft + dt * 1.5, 0, 1);
      if (D) this.aim.loft = clamp(this.aim.loft - dt * 1.5, 0, 1);
    }
    if (this.humanBowls() && this.sim.phase === 'ready') {
      const l = local ? k.has('KeyA') : L, r = local ? k.has('KeyD') : R, u = local ? k.has('KeyW') : U, d = local ? k.has('KeyS') : D;
      if (l) this.sel.x = clamp(this.sel.x - dt * 1.2, -1.6, 1.8);
      if (r) this.sel.x = clamp(this.sel.x + dt * 1.2, -1.6, 1.8);
      if (u) this.sel.len = clamp(this.sel.len + dt * 4, 0.8, 10.8);
      if (d) this.sel.len = clamp(this.sel.len - dt * 4, 0.8, 10.8);
    }
  }

  cycleField() { this.sel.field = PRESETS[(PRESETS.indexOf(this.sel.field) + 1) % 3]; this.sim.setField(this.sel.field); }
  setBowlType(t: BowlType) { this.sel.type = t; }
  setPace(p: number) { this.sel.pace = clamp(p, 0, 1); }
  setSwing(s: number) { this.sel.swing = clamp(s, -1, 1); }
  setAimTarget(x: number, len: number) { this.sel.x = clamp(x, -1.6, 1.8); this.sel.len = clamp(len, 0.8, 10.8); }
  cycleFielder() { this.sim.cycleCtl(); }
  fieldDive() { return this.sim.dive(); }
  fieldThrow(end: 0 | 1) { return this.sim.commandThrow(end); }
  callRun() { return this.sim.callRun(); }
  callStay() { return this.sim.callStay(); }
  blockNow() { this.aim.block = true; this.aim.loft = 0; this.doSwing(); }

  /** Swing the bat with the current aim. */
  doSwing(): boolean {
    const a: ShotAim = { az: this.aim.az, loft: this.aim.block ? 0 : this.aim.loft, block: this.aim.block, foot: this.foot === 'auto' ? undefined : this.foot };
    const ok = this.sim.swingAt(a);
    this.aim.block = false;
    return ok;
  }

  /** First press starts the run-up; a second press during it releases (the nearer to the green window, the more accurate). */
  bowlPress() {
    const sim = this.sim;
    if (sim.canBowl() && !this.released) {
      this.released = false;
      sim.setField(this.sel.field);
      sim.bowl(this.spec(0.5));
      return;
    }
    if (sim.phase === 'runup' && !this.released) {
      this.released = true;
      const e = Math.abs(sim.phaseT - 0.98);
      const sigma = e < 0.06 ? 0.06 : 0.06 + (e - 0.06) * 3.2;
      sim.retarget(this.spec(Math.min(0.9, sigma)));
      this.toast(e < 0.06 ? 'Perfect release' : e < 0.2 ? 'Good release' : sim.phaseT < 0.98 ? 'Released early' : 'Released late');
    }
  }

  private spec(sigma: number): DeliverySpec {
    const r = this.bowlRng, s = this.sel;
    const k = (1 + s.pace * 0.5) * sigma;
    const x = s.x + gauss(r) * k * 0.55, len = s.len + gauss(r) * k * 1.5;
    return { type: s.type, x, len: clamp(len, 0.6, 11.4), pace: s.pace, swing: s.swing };
  }

  private toast(text: string) { this.hud.shot = { text, id: ++this.shotId }; this.shotUntil = performance.now() + 1600; this.emit(); }
  private banner(title: string, sub: string | undefined, tone: 'good' | 'bad' | 'neutral', ms: number) { this.hud.banner = { title, sub, tone, id: ++this.bannerId }; this.bannerUntil = performance.now() + ms; this.emit(); }

  // ------------------------------------------------------------------ frame
  private frame(t: number) {
    const dtMs = t - this.last; this.last = t;
    const dt = Math.min(0.05, Math.max(0, dtMs / 1000));
    const props = this.p();
    if (this.replay) {
      if (!props.paused) {
        this.replay.t += dt;
        this.renderer.render(this.sim, dt, { role: 'bat', battingTeam: this.sim.battingTeam, aim: null });
        if (this.renderer.replayDone() || this.replay.t > 9) this.endReplay();
      }
      return;
    }
    const running = !props.paused && !this.finished && !this.toss?.pending;
    if (running) {
      this.keyAxis(dt);
      const sim = this.sim;
      if (this.mode === 'ai' && this.ai) {
        if (!this.humanBowls()) this.ai.tickBowl(sim);
        if (!this.humanBats()) this.ai.tickBat(sim);
      }
      if (sim.phase === 'ready' && !sim.canBowl()) this.released = false;
      const phaseBefore = sim.phase;
      sim.update(dt * this.timeScale);
      if (phaseBefore !== 'flight' && sim.phase === 'flight') this.released = false;
      this.handleEvents();
      if (sim.phase === 'ready') this.configureRoles();
      this.hudT -= dt;
      if (this.hudT <= 0) { this.hudT = 0.1; this.syncHud(t); }
      const lvl = this.gov.sample(dtMs);
      if (lvl) { this.renderer.applyQuality(lvl); this.hud.quality = lvl; this.emit(); }
      this.frameMs = this.frameMs * 0.9 + dtMs * 0.1;
    } else if (t - this.lastRendered < 180) return;
    this.lastRendered = t;
    const sim = this.sim;
    const role: CamRole = this.mode === 'local' ? (sim.phase === 'ready' ? 'bowl' : 'bat') : this.humanBowls() ? 'bowl' : 'bat';
    const aimVisible = this.humanBowls() && sim.phase === 'ready' && sim.canBowl();
    this.renderer.render(sim, dt, { role, battingTeam: sim.battingTeam, aim: aimVisible ? { x: this.sel.x, z: PITCH_HALF - this.sel.len, ok: Math.abs(this.sel.x) < 1.1 } : null });
  }

  /** Start an instant replay of the delivery that just ended (also used by tests). */
  startReplay(kind: 'wicket' | 'boundary'): boolean {
    if (!this.renderer.startReplay(kind)) return false;
    this.replay = { label: kind === 'wicket' ? 'REPLAY · WICKET' : 'REPLAY · BOUNDARY', t: 0 };
    this.hud.banner = null; this.syncHud(performance.now()); return true;
  }
  skipReplay() { if (this.replay) this.endReplay(); }
  private endReplay() { this.renderer.stopReplay(); this.replay = null; this.last = performance.now(); this.syncHud(performance.now()); }

  private handleEvents() {
    const sim = this.sim; const props = this.p();
    const names = this.names();
    const humanTeamBats = this.mode === 'local' || sim.battingTeam === 0;
    for (const ev of sim.events.splice(0) as SimEvent[]) {
      this.renderer.event(ev, sim);
      switch (ev.type) {
        case 'release': this.audio.whip(); break;
        case 'swing': if (ev.quality === 'air' || ev.quality === 'miss') this.audio.swish(0.7); break;
        case 'contact': {
          const q = { perfect: 1, good: 0.85, ok: 0.6, poor: 0.4, mistimed: 0.2, miss: 0 }[ev.contact.quality];
          this.audio.bat(ev.speed, q);
          if (humanTeamBats) {
            const label = ev.contact.kind === 'edge' ? ev.contact.shot : `${ev.contact.quality === 'perfect' ? 'Perfect' : ev.contact.quality === 'good' ? 'Good timing' : ev.contact.quality === 'ok' ? 'Okay' : ev.contact.quality === 'poor' ? 'Mistimed' : 'Scrappy'} · ${ev.contact.shot}`;
            this.hud.shot = { text: `${label} · ${Math.round(ev.speed * 3.6)} km/h`, id: ++this.shotId }; this.shotUntil = performance.now() + 1800; this.emit();
            try { navigator.vibrate?.(ev.speed > 25 ? 20 : 10); } catch { /* unsupported */ }
          }
          break;
        }
        case 'bounce': this.audio.bounce(ev.speed, ev.surface === 'grass'); break;
        case 'pad': this.audio.pad(ev.speed); break;
        case 'stumps': this.audio.stumps(); break;
        case 'fielded': this.audio.glove(); break;
        case 'caught': this.audio.glove(); break;
        case 'rope': if (!this.highlight) this.highlight = 'boundary'; this.audio.roar(ev.runs === 6); this.banner(ev.runs === 6 ? 'SIX!' : 'FOUR!', undefined, humanTeamBats ? 'good' : 'bad', 1500); break;
        case 'run': this.hud.announce = `${ev.n} run${ev.n > 1 ? 's' : ''}`; break;
        case 'wicket': {
          this.audio.groan(); this.highlight = 'wicket';
          const how = { bowled: 'Bowled!', caught: 'Caught!', lbw: 'LBW!', runout: 'Run out!' }[ev.how];
          this.banner(`OUT — ${how}`, undefined, humanTeamBats ? 'bad' : 'good', 1800);
          this.hud.announce = `Wicket. ${how}`; break;
        }
        case 'wide': this.banner('Wide', '+1 run, bowl again', 'neutral', 1200); break;
        case 'noball': this.banner('No ball', '+1 run · free hit next', 'neutral', 1400); break;
        case 'ball': {
          const r = ev.record;
          if (r.runs > 0 && r.runs < 4 && !r.wicket) this.banner(`${r.runs} run${r.runs > 1 ? 's' : ''}`, undefined, 'neutral', 900);
          this.lastBallN++;
          if (this.highlight && this.replayOn && this.sim.phase !== 'over' && !this.sim.innings[this.sim.cur].done) this.startReplay(this.highlight);
          this.highlight = null;
          break;
        }
        case 'overEnd': this.banner('End of over', undefined, 'neutral', 1500); break;
        case 'inningsEnd': this.banner('Innings break', ev.summary, 'neutral', 3000); break;
        case 'matchEnd': this.finishMatch(ev.winner, ev.summary); break;
      }
    }
    const runs: [number, number] = [0, 0];
    runs[sim.innings[0].batting] = sim.innings[0].runs; runs[sim.innings[1].batting] = sim.innings[1].runs;
    if (runs[0] !== this.lastScore[0] || runs[1] !== this.lastScore[1]) {
      const ids = props.players.map((p) => p.id);
      props.onScoreUpdate(ids[0], runs[0]); props.onScoreUpdate(ids[1], runs[1]);
      this.lastScore = runs;
    }
    void names;
  }

  private finishMatch(winner: Team | null, summary: string) {
    if (this.finished || this.nextTimer !== null) return;
    const props = this.p(); const ids = props.players.map((p) => p.id); const n = this.names();
    const sim = this.sim;
    const runs: [number, number] = [0, 0];
    runs[sim.innings[0].batting] = sim.innings[0].runs; runs[sim.innings[1].batting] = sim.innings[1].runs;
    const sr = this.series; sr.played++; if (winner !== null) sr.wins[winner]++;
    const need = Math.floor(sr.total / 2) + 1;
    const decided = sr.total === 1 || sr.wins[0] >= need || sr.wins[1] >= need || sr.played >= sr.total;
    const matchLine = winner === null ? `Match tied ${runs[0]}–${runs[1]}` : `${n[winner]} ${summary} (${runs[0]} – ${runs[1]})`;
    if (!decided) {
      this.banner(`Match ${sr.played} of ${sr.total}`, `${matchLine} · Series ${sr.wins[0]}–${sr.wins[1]}`, 'neutral', 3200);
      this.nextTimer = window.setTimeout(() => { this.nextTimer = null; if (!this.disposed) this.nextMatch(); }, 3600);
      return;
    }
    this.finished = true;
    const seriesWinner: Team | null = sr.total === 1 ? winner : sr.wins[0] === sr.wins[1] ? null : sr.wins[0] > sr.wins[1] ? 0 : 1;
    this.endTimer = window.setTimeout(() => {
      if (this.disposed) return;
      props.onGameEnd({
        winnerId: seriesWinner === null ? null : ids[seriesWinner],
        scores: sr.total === 1 ? { [ids[0]]: runs[0], [ids[1]]: runs[1] } : { [ids[0]]: sr.wins[0], [ids[1]]: sr.wins[1] },
        summary: sr.total === 1 ? matchLine : `${seriesWinner === null ? 'Series drawn' : `${n[seriesWinner]} won the series`} ${sr.wins[0]}–${sr.wins[1]} · last match: ${matchLine}`,
        outcome: seriesWinner === null ? 'draw' : this.mode === 'ai' ? (seriesWinner === 0 ? 'win' : 'lose') : undefined,
      });
    }, 2200);
  }

  /** Series: start the next match in memory (alternate who bats first). No data is stored anywhere. */
  private nextMatch() {
    const seed = (Math.random() * 2 ** 31) | 0;
    this.seedBase = seed;
    const firstBat: Team = (this.series.played % 2 === 0 ? this.series.firstBat0 : this.series.firstBat0 === 0 ? 1 : 0) as Team;
    this.toss = null;
    this.sim = new MatchSim(this.cfg, firstBat, seed);
    this.bowlRng = mulberry32(seed ^ 0xabcdef);
    this.lastScore = [-1, -1]; this.lastBallN = 0; this.released = false; this.showCard = false;
    this.configureRoles();
    this.banner(`Match ${this.series.played + 1}`, `${this.names()[firstBat]} bat first`, 'neutral', 2200);
    this.syncHud(performance.now());
  }

  // ------------------------------------------------------------------ HUD
  private buildHud(): HudState {
    const sim = this.sim; const inn = sim.inn; const n = this.names();
    const b = sim.cards[sim.striker], nb = sim.cards[sim.nonStriker];
    const need = sim.required;
    const rrr = need !== null && sim.ballsLeft > 0 ? ((need / sim.ballsLeft) * 6).toFixed(1) : null;
    const crr = inn.legalBalls > 0 ? ((inn.runs / inn.legalBalls) * 6).toFixed(1) : '0.0';
    const prompt = this.prompt();
    return {
      phase: sim.phase, battingTeam: sim.battingTeam, role: this.role(), names: n,
      runs: inn.runs, wkts: inn.wickets, overs: sim.overText(inn), ballsLeft: sim.ballsLeft, maxWk: sim.config.wickets, oversTotal: sim.config.overs,
      target: inn.target, need, rrr, crr, over: [...inn.over], free: sim.freeHit, innings: sim.cur === 0 ? 1 : 2,
      firstInnings: sim.cur === 1 ? `${n[sim.innings[0].batting]} ${sim.innings[0].runs}/${sim.innings[0].wickets}` : null,
      striker: { runs: b.runs, balls: b.balls }, non: { runs: nb.runs, balls: nb.balls },
      bowl: { type: this.sel.type, typeLabel: BOWL_LABEL[this.sel.type], pace: this.sel.pace, swing: this.sel.swing, field: this.sel.field, fieldLabel: FIELD_LABEL[this.sel.field], lenLabel: lenLabel(this.sel.len), ok: true },
      aim: { ...this.aim },
      meter: this.humanBowls() && sim.phase === 'runup' && !this.released ? Math.min(1, sim.phaseT / 1.05) : null,
      series: this.series.total > 1 ? { total: this.series.total, wins: [...this.series.wins] as [number, number], played: this.series.played } : null, replay: this.replay ? { on: true, label: this.replay.label } : null,
      toss: this.toss, foot: this.foot, card: this.showCard, sheet: this.showCard ? this.sheet() : null,
      shot: this.hud?.shot ?? null, banner: this.hud?.banner ?? null, prompt, tutorial: this.hud?.tutorial ?? true,
      announce: this.hud?.announce ?? '', quality: this.gov.level, personality: this.personality,
    };
  }

  private prompt(): string | null {
    const sim = this.sim; const touch = this.touch; const local = this.mode === 'local';
    if (sim.phase === 'play' && sim.humanField && sim.ctl !== null) return sim.holding ? (touch ? 'Throw: tap Bowler end / Keeper end' : 'Q = throw to bowler end · E = throw to keeper end') : (touch ? 'Drag to steer the fielder, tap Dive near the ball' : 'Move the mouse to steer · Space = dive · C = switch fielder');
    if (sim.phase === 'play' && this.humanBats() && sim.manualRuns && sim.play?.outcome === 'runs') return touch ? 'Tap Run to take a run, Stay to hold' : 'Space / click = run · X = stay or turn back';
    if (sim.phase === 'ready' && this.humanBowls() && sim.canBowl()) return local ? 'Bowler: aim the spot (WASD), Enter to run up, Enter again in the green window' : touch ? 'Drag to aim the spot, tap Bowl, tap again in the green' : 'Move the mouse to aim, click to run up, click again in the green window';
    if (sim.phase === 'runup' && this.humanBowls() && !this.released) return 'Release now in the green window!';
    if ((sim.phase === 'ready' || sim.phase === 'runup' || sim.phase === 'flight') && this.humanBats() && !sim.swing) return touch ? 'Touch where you want to hit — time it as the ball arrives' : 'Aim with the mouse, click as the ball reaches you';
    return null;
  }

  private syncHud(now: number) {
    const keep = { banner: this.hud.banner, shot: this.hud.shot, tutorial: this.hud.tutorial, announce: this.hud.announce };
    if (keep.banner && now > this.bannerUntil) keep.banner = null;
    if (keep.shot && now > this.shotUntil) keep.shot = null;
    this.hud = { ...this.buildHud(), ...keep };
    this.o.onHud({ ...this.hud });
  }
  private emit() { if (this.hud) this.o.onHud({ ...this.hud }); }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    if (this.endTimer) clearTimeout(this.endTimer);
    if (this.nextTimer) clearTimeout(this.nextTimer);
    this.resizeObs?.disconnect();
    this.cleanup.forEach((f) => f()); this.cleanup = [];
    this.renderer?.dispose();
    const w = window as unknown as Record<string, unknown>;
    if (w.__cricket === this) delete w.__cricket;
  }
}
void SPEED_RANGE;
