import type { Difficulty, GameProps } from '@/types/game';
import { makeGameAudio, type GameAudio } from './audio';
import { InputManager } from './input';
import { AIBrain, PERSONALITY_LABEL, PROFILES, attachAI, type Personality } from './physics/ai';
import { MatchSim, mulberry32, type SimEvent } from './physics/sim';
import { GameRenderer, type CameraPreset } from './render/GameRenderer';
import { PRESETS, QualityGovernor, type QualityLevel, type QualitySetting } from './render/quality';

export interface HudState {
  score: [number, number];
  games: [number, number];
  gamesToWin: number;
  gameNo: number;
  server: 0 | 1;
  phase: 'serve' | 'rally' | 'pause' | 'break' | 'over';
  prompt: string | null;
  banner: { title: string; sub?: string; tone: 'good' | 'bad' | 'neutral'; id: number } | null;
  rally: number;
  gamePoint: 0 | 1 | null;
  matchPoint: 0 | 1 | null;
  personality: Personality | null;
  quality: QualityLevel;
  announce: string;
  tutorial: boolean;
  /** Short feedback after one of your shots, e.g. "Topspin · 3200 rpm · 41 km/h". */
  shot: { text: string; id: number } | null;
}

const REASON: Record<string, string> = {
  'serve-fault': 'Serve fault', volley: 'Hit before the bounce', 'double-hit': 'Double hit', 'own-side': 'Bounced on own side',
  out: 'Out', 'no-return': 'Not returned', 'double-bounce': 'Double bounce', net: 'Net',
};

export interface AppOptions {
  host: HTMLElement;
  props: () => GameProps;
  onHud: (s: HudState) => void;
  onContextLost: () => void;
}

export const isTouchDevice = () => typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches ?? false);

export class MiniPingPongApp {
  sim!: MatchSim;
  renderer!: GameRenderer;
  input!: InputManager;
  audio!: GameAudio;
  gov!: QualityGovernor;
  brain: AIBrain | null = null;
  personality: Personality | null = null;
  private hud!: HudState;
  private raf = 0;
  private last = 0;
  private hitStop = 0;
  private bannerId = 0;
  private bannerUntil = 0;
  private gameScores: string[] = [];
  private finished = false;
  private startedOnce = false;
  private lastRendered = 0;
  private disposed = false;
  private resizeObs: ResizeObserver | null = null;
  private frameMs = 16;
  private endTimer: number | null = null;
  private lastScoreSent: [number, number] = [-1, -1];

  constructor(private o: AppOptions) {}

  private p() { return this.o.props(); }

  async init(onProgress: (p: number) => void) {
    const props = this.p();
    const s = props.settings ?? {};
    const mode = props.mode === 'local' ? 'local' : 'ai';
    const bo = Number(s.match ?? '3');
    const seed = (Math.random() * 2 ** 31) | 0;
    this.sim = new MatchSim({ gamesToWin: Math.ceil(bo / 2), pointsToWin: 11 }, Math.random() < 0.5 ? 0 : 1, seed);
    const rng = mulberry32(seed ^ 0x9e3779b9);
    if (mode === 'ai') {
      const diff: Difficulty = props.difficulty ?? 'medium';
      const pick = s.personality && s.personality !== 'random' ? (s.personality as Personality) : (['defensive', 'balanced', 'aggressive'] as Personality[])[Math.floor(rng() * 3)];
      this.personality = pick;
      this.brain = attachAI(this.sim, 1, diff, pick, seed);
    }
    const mobile = isTouchDevice();
    this.gov = new QualityGovernor((s.quality as QualitySetting) ?? 'auto', mobile);
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const diffCue = mode === 'ai' ? ({ easy: 1, medium: 0.55, hard: 0, expert: 0 } as const)[props.difficulty ?? 'medium'] : 0;
    this.renderer = new GameRenderer(this.o.host, {
      mode, cameraPreset: (s.camera as CameraPreset) ?? 'standard', level: this.gov.level, reducedMotion: !!reduced, cue: diffCue,
    });
    this.renderer.onContextLost = this.o.onContextLost;
    const rc = this.o.host.getBoundingClientRect();
    this.renderer.setSize(rc.width, rc.height);
    await this.renderer.load(onProgress);
    this.audio = makeGameAudio(props.sdk.audio);
    const humanErr = { easy: 0.1, medium: 0.16, hard: 0.2, expert: 0.24 }[props.difficulty ?? 'medium'];
    this.input = new InputManager(this.o.host, this.renderer, this.sim, {
      mode, humanErr: mode === 'local' ? 0.16 : humanErr,
      onActivity: () => { if (this.hud.tutorial) { this.hud.tutorial = false; this.emit(); } props.sdk.audio.unlock(); },
      onSwing: (_p, t) => { if (t !== 'serve') this.audio.swish(0.6); },
    });
    this.resizeObs = new ResizeObserver(() => {
      const r = this.o.host.getBoundingClientRect();
      this.renderer.setSize(r.width, r.height);
    });
    this.resizeObs.observe(this.o.host);
    this.hud = {
      score: [0, 0], games: [0, 0], gamesToWin: this.sim.config.gamesToWin, gameNo: 1, server: this.sim.rules.server, phase: 'serve',
      prompt: null, banner: null, shot: null, rally: 0, gamePoint: null, matchPoint: null, personality: this.personality, quality: this.gov.level,
      announce: '', tutorial: true,
    };
    this.emit();
    if (import.meta.env.DEV || (typeof location !== 'undefined' && /[?&]e2e=1/.test(location.search))) (window as unknown as Record<string, unknown>).__pingpong = this;
  }

  start() {
    this.last = performance.now();
    const loop = (t: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      this.frame(t);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private emit() { this.o.onHud({ ...this.hud, banner: this.hud.banner }); }

  private frame(t: number) {
    const dtMs = t - this.last; this.last = t;
    const dt = Math.min(0.05, Math.max(0, dtMs / 1000));
    const props = this.p();
    const running = !props.paused && !this.finished;
    if (running) {
      if (!this.startedOnce) { this.startedOnce = true; }
      this.input.update(dt);
      if (this.hitStop > 0) this.hitStop -= dt;
      else this.sim.update(dt);
      this.handleEvents();
      this.syncHud(t);
      const lvl = this.gov.sample(dtMs);
      if (lvl) { this.renderer.applyQuality(lvl); this.hud.quality = lvl; this.emit(); }
      this.frameMs = this.frameMs * 0.9 + dtMs * 0.1;
    } else if (t - this.lastRendered < 180) return; // paused: refresh at ~5 fps
    this.lastRendered = t;
    this.input.enabled = running;
    this.renderer.render(this.sim, dt, 1);
  }

  private shotId = 0;
  /** Tell the player what their shot did (spin type, rpm, speed): the ball is tiny, the spin must be readable. */
  private shotFeedback(player: 0 | 1) {
    const { v, w } = this.sim.engine.ball;
    const hs = Math.hypot(v.x, v.z) || 1, dx = v.x / hs, dz = v.z / hs;
    const top = w.z * dx * -1 + w.x * dz; // component about the axis perpendicular to the flight direction (y x d)
    const side = w.y;
    const rpm = (r: number) => Math.round((Math.abs(r) * 60) / (2 * Math.PI) / 100) * 100;
    const parts: string[] = [];
    if (rpm(top) >= 600) parts.push(`${top > 0 ? 'Topspin' : 'Backspin'} ${rpm(top)} rpm`);
    if (rpm(side) >= 500) parts.push(`Sidespin ${rpm(side)} rpm`);
    if (!parts.length) parts.push('Flat');
    parts.push(`${Math.round(Math.hypot(v.x, v.y, v.z) * 3.6)} km/h`);
    this.hud.shot = { text: parts.join(' · '), id: ++this.shotId };
    this.emit();
    void player;
  }

  private banner(title: string, sub: string | undefined, tone: 'good' | 'bad' | 'neutral', ms: number) {
    this.hud.banner = { title, sub, tone, id: ++this.bannerId };
    this.bannerUntil = performance.now() + ms;
  }

  private names() { const p = this.p().players; return [p[0]?.name ?? 'Player 1', p[1]?.name ?? 'Player 2'] as const; }

  private handleEvents() {
    const sim = this.sim; const props = this.p(); const mode = props.mode === 'local' ? 'local' : 'ai';
    const [n0, n1] = this.names();
    for (const ev of sim.events.splice(0) as SimEvent[]) {
      switch (ev.type) {
        case 'hit': {
          this.audio.hit(ev.speed, ev.stroke === 'push', ev.offCentre);
          const b = sim.engine.ball.p;
          this.renderer.impact('hit', b.x, b.y, b.z, ev.speed);
          if (ev.speed > 9) this.hitStop = 0.035; // short hit-stop on hard shots
          if (ev.player === 0 || mode === 'local') this.shotFeedback(ev.player);
          if (ev.player === 0 && ev.speed > 6) { try { navigator.vibrate?.(ev.speed > 11 ? 18 : 10); } catch { /* unsupported */ } }
          break;
        }
        case 'bounce': {
          this.audio.bounce(ev.speed);
          const b = sim.engine.ball.p;
          this.renderer.impact('bounce', b.x, 0.76, b.z, ev.speed);
          break;
        }
        case 'net': this.audio.net(ev.speed); if (ev.cord) this.banner('Net cord', undefined, 'neutral', 900); break;
        case 'floor': this.audio.floor(ev.speed); break;
        case 'toss': this.audio.toss(); break;
        case 'let': this.banner('Let', 'Serve again', 'neutral', 1300); this.hud.announce = 'Let. Serve again.'; break;
        case 'point': {
          const w = ev.winner; const name = w === 0 ? n0 : n1;
          const humanWon = mode === 'ai' ? w === 0 : true;
          this.banner(`${name} scores`, REASON[ev.reason] ?? '', mode === 'ai' ? (humanWon ? 'good' : 'bad') : 'neutral', 1500);
          this.hud.announce = `${name} scores. ${REASON[ev.reason] ?? ''}. ${ev.score[0]} to ${ev.score[1]}.`;
          const ids = props.players.map((p) => p.id);
          if (ev.score[0] !== this.lastScoreSent[0] || ev.score[1] !== this.lastScoreSent[1]) {
            props.onScoreUpdate(ids[0], ev.score[0]); props.onScoreUpdate(ids[1], ev.score[1]);
            this.lastScoreSent = [ev.score[0], ev.score[1]];
          }
          if (mode === 'ai') props.sdk.audio.play(humanWon ? 'score' : 'error', { gain: 0.5 });
          break;
        }
        case 'game': {
          this.gameScores.push(`${sim.rules.score[0]}–${sim.rules.score[1]}`);
          const name = ev.winner === 0 ? n0 : n1;
          this.banner(`${name} wins the game`, `Games ${ev.games[0]}–${ev.games[1]}`, 'neutral', 2600);
          break;
        }
        case 'match': this.finishMatch(ev.winner); break;
        default: break;
      }
    }
  }

  private finishMatch(winner: 0 | 1) {
    if (this.finished) return;
    this.finished = true;
    const props = this.p(); const ids = props.players.map((p) => p.id);
    const g = this.sim.rules.games;
    const name = this.names()[winner];
    this.endTimer = window.setTimeout(() => {
      if (this.disposed) return;
      props.onGameEnd({
        winnerId: ids[winner],
        scores: { [ids[0]]: g[0], [ids[1]]: g[1] },
        summary: `${name} wins ${Math.max(g[0], g[1])}–${Math.min(g[0], g[1])} (${this.gameScores.join(', ')})`,
      });
    }, 1800);
  }

  private syncHud(now: number) {
    const sim = this.sim; const r = sim.rules; const h = this.hud;
    const phase: HudState['phase'] = sim.state === 'serve' ? 'serve' : sim.state === 'rally' ? 'rally' : sim.state === 'pointPause' ? 'pause' : sim.state === 'gameBreak' ? 'break' : 'over';
    const sv = r.server;
    const n = r.config.pointsToWin;
    const isGP = (p: 0 | 1) => r.score[p] + 1 >= n && r.score[p] + 1 - r.score[p === 0 ? 1 : 0] >= 2;
    const gp0 = isGP(0), gp1 = isGP(1);
    const mp = (p: 0 | 1) => (p === 0 ? gp0 : gp1) && r.games[p] + 1 >= r.config.gamesToWin;
    const gamePoint: 0 | 1 | null = gp0 ? 0 : gp1 ? 1 : null;
    const matchPoint: 0 | 1 | null = mp(0) ? 0 : mp(1) ? 1 : null;
    let prompt: string | null = null;
    const props = this.p();
    const touch = isTouchDevice();
    if (phase === 'serve') {
      const human = props.mode === 'local' || sv === 0;
      if (human) {
        const [a, b] = this.names(); const who = props.mode === 'local' ? (sv === 0 ? a : b) : null;
        prompt = (who ? `${who}: ` : '') + (sim.tossed ? (touch ? 'Tap to hit the serve' : 'Press Space / click to hit') : (touch ? 'Tap to toss the ball' : 'Press Space / click to toss'));
      }
    }
    if (h.banner && now > this.bannerUntil) h.banner = null;
    const changed = h.score[0] !== r.score[0] || h.score[1] !== r.score[1] || h.games[0] !== r.games[0] || h.games[1] !== r.games[1] || h.server !== sv ||
      h.phase !== phase || h.prompt !== prompt || h.gamePoint !== gamePoint || h.matchPoint !== matchPoint || h.rally !== (phase === 'rally' ? sim.rallyHits : 0) || h.gameNo !== r.gameIndex + 1;
    if (changed || (h.banner === null && this.hudHadBanner)) {
      h.score = [r.score[0], r.score[1]]; h.games = [r.games[0], r.games[1]]; h.server = sv; h.phase = phase; h.prompt = prompt;
      h.gamePoint = gamePoint; h.matchPoint = matchPoint; h.rally = phase === 'rally' ? sim.rallyHits : 0; h.gameNo = r.gameIndex + 1;
      this.emit();
    } else if (!!h.banner !== this.hudHadBanner) this.emit();
    this.hudHadBanner = !!h.banner;
  }
  private hudHadBanner = false;
  pushNow() { this.input.push(0); }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    if (this.endTimer) clearTimeout(this.endTimer);
    this.resizeObs?.disconnect();
    this.input?.dispose();
    this.renderer?.dispose();
    const w = window as unknown as Record<string, unknown>;
    if (w.__pingpong === this) delete w.__pingpong;
  }
}
void PERSONALITY_LABEL; void PROFILES; void PRESETS;
