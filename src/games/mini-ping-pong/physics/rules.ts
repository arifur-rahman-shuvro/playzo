import type { PhysEvent } from './engine';

export type FaultReason =
  | 'serve-fault' | 'volley' | 'double-hit' | 'own-side' | 'out' | 'no-return' | 'double-bounce' | 'net';

export type RuleResult =
  | { kind: 'point'; winner: 0 | 1; reason: FaultReason }
  | { kind: 'let' }
  | { kind: 'valid-serve' }
  | null;

export interface MatchConfig { gamesToWin: number; pointsToWin: number }
export const DEFAULT_CONFIG: MatchConfig = { gamesToWin: 2, pointsToWin: 11 };

const other = (p: 0 | 1): 0 | 1 => (p === 0 ? 1 : 0);

/** Pure ITTF-style rule state machine driven by physics events. No time, no rendering. */
export class RuleEngine {
  score: [number, number] = [0, 0];
  games: [number, number] = [0, 0];
  gameIndex = 0;
  firstServer: 0 | 1;
  server: 0 | 1;
  phase: 'serve' | 'rally' | 'dead' = 'serve';
  private stage: 'toss' | 'hit' | 'ownBounce' = 'toss';
  private lastHitter: 0 | 1;
  private bouncedOpp = false;
  private netTouched = false;
  gameWinner: 0 | 1 | null = null;
  matchWinner: 0 | 1 | null = null;

  constructor(firstServer: 0 | 1 = 0, public config: MatchConfig = DEFAULT_CONFIG) {
    this.firstServer = firstServer;
    this.server = firstServer;
    this.lastHitter = firstServer;
  }

  /** Who serves for the current total score (every 2 points, every point from 10-10). */
  serverFor(total: number): 0 | 1 {
    const n = this.config.pointsToWin - 1;
    if (this.score[0] >= n && this.score[1] >= n) return ((this.firstServer + total) % 2) as 0 | 1;
    return ((this.firstServer + Math.floor(total / 2)) % 2) as 0 | 1;
  }

  startServe(): void {
    this.server = this.serverFor(this.score[0] + this.score[1]);
    this.phase = 'serve';
    this.stage = 'toss';
    this.lastHitter = this.server;
    this.bouncedOpp = false;
    this.netTouched = false;
  }

  /** Begin the next game of the match: first server alternates. */
  nextGame(): void {
    this.gameIndex++;
    this.score = [0, 0];
    this.gameWinner = null;
    this.firstServer = other(this.firstServer);
    this.startServe();
  }

  private award(winner: 0 | 1, reason: FaultReason): RuleResult {
    this.phase = 'dead';
    this.score[winner]++;
    const n = this.config.pointsToWin;
    if (this.score[winner] >= n && this.score[winner] - this.score[other(winner)] >= 2) {
      this.gameWinner = winner;
      this.games[winner]++;
      if (this.games[winner] >= this.config.gamesToWin) this.matchWinner = winner;
    }
    return { kind: 'point', winner, reason };
  }

  /** Total game length so the UI can show "game point" etc. */
  isGamePoint(p: 0 | 1): boolean {
    const n = this.config.pointsToWin;
    return this.score[p] + 1 >= n && this.score[p] + 1 - this.score[other(p)] >= 2;
  }

  onEvent(e: PhysEvent): RuleResult {
    if (this.phase === 'dead') return null;
    if (this.phase === 'serve') return this.onServeEvent(e);
    return this.onRallyEvent(e);
  }

  private onServeEvent(e: PhysEvent): RuleResult {
    const S = this.server, R = other(S);
    switch (e.type) {
      case 'paddle':
        if (this.stage === 'toss') {
          if (e.player !== S) return this.award(S, 'volley'); // receiver touched the toss
          this.stage = 'hit';
          return null;
        }
        // any second racket touch before the serve is valid
        return e.player === R ? this.award(S, 'volley') : this.award(R, 'double-hit');
      case 'table':
        if (this.stage === 'toss') return null; // ball dropping before the hit — ignore
        if (this.stage === 'hit') {
          if (e.side !== S) return this.award(R, 'serve-fault');
          this.stage = 'ownBounce';
          return null;
        }
        // after own bounce
        if (e.side === S) return this.award(R, 'serve-fault');
        if (this.netTouched) { this.startServe(); return { kind: 'let' }; }
        this.phase = 'rally';
        this.lastHitter = S;
        this.bouncedOpp = true;
        return { kind: 'valid-serve' };
      case 'net':
      case 'netcord':
        this.netTouched = true;
        return null;
      case 'floor':
        return this.award(R, this.stage === 'toss' ? 'serve-fault' : 'serve-fault');
    }
  }

  private onRallyEvent(e: PhysEvent): RuleResult {
    const P = this.lastHitter, Q = other(P);
    switch (e.type) {
      case 'paddle':
        if (e.player === P) return this.award(Q, 'double-hit');
        if (!this.bouncedOpp) return this.award(P, 'volley');
        this.lastHitter = Q;
        this.bouncedOpp = false;
        this.netTouched = false;
        return null;
      case 'table':
        if (e.side === P) return this.award(Q, 'own-side');
        if (this.bouncedOpp) return this.award(P, 'double-bounce');
        this.bouncedOpp = true;
        return null;
      case 'net':
        return null; // ball falls back; resolved by its next table/floor event
      case 'netcord':
        return null;
      case 'floor':
        return this.bouncedOpp ? this.award(P, 'no-return') : this.award(Q, 'out');
    }
  }
}
