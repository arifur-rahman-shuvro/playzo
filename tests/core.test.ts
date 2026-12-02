// Run with: npm test  (uses tsx + node:test; no browser needed)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateManifest, validateRegistry } from '../src/registry/index.ts';
import { games } from '../src/registry/games.ts';
import { defaultPlayers, initialSession, sessionReducer, type SessionState } from '../src/sdk/session.ts';
import type { GameManifest } from '../src/types/game.ts';

const fake = (over: Partial<GameManifest> = {}): GameManifest => ({
  id: 't',
  slug: 'test-game',
  name: 'Test',
  description: 'd',
  category: 'x',
  modes: ['solo'],
  players: { min: 1, max: 1 },
  loader: () => Promise.reject(new Error('not used')),
  ...over,
});

describe('registry', () => {
  it('only contains games the owner has named, each with a valid manifest', () => {
    assert.deepEqual(games.map((g) => g.slug), ['mini-ping-pong', 'mini-cricket']);
    for (const g of games) assert.deepEqual(validateManifest(g), []);
  });
  it('rejects AI mode without difficulties', () => {
    assert.ok(validateManifest(fake({ modes: ['ai'] })).some((p) => p.includes('ai mode requires difficulties')));
    assert.deepEqual(validateManifest(fake({ modes: ['ai'], difficulties: ['easy'], players: { min: 1, max: 2 } })), []);
  });
  it('rejects bad slugs, bad player ranges and local mode with one seat', () => {
    assert.ok(validateManifest(fake({ slug: 'Bad Slug' })).length > 0);
    assert.ok(validateManifest(fake({ players: { min: 2, max: 1 } })).length > 0);
    assert.ok(validateManifest(fake({ modes: ['local'] })).length > 0);
  });
  it('detects duplicate ids and slugs', () => {
    assert.ok(validateRegistry([fake(), fake()]).length >= 2);
  });
});

describe('session lifecycle', () => {
  const players = defaultPlayers('ai', fake({ modes: ['ai'], difficulties: ['easy'], players: { min: 1, max: 2 } }), 'easy');
  const reduce = (s: SessionState, ...a: Parameters<typeof sessionReducer>[1][]) => a.reduce(sessionReducer, s);

  it('walks menu -> setup -> loading -> ready -> playing -> paused -> playing -> gameOver', () => {
    let s = reduce(initialSession, { type: 'SELECT_MODE', mode: 'ai' }, { type: 'SET_PLAYERS', players }, { type: 'BEGIN' });
    assert.equal(s.phase, 'loading');
    s = reduce(s, { type: 'READY' });
    assert.equal(s.phase, 'ready');
    s = reduce(s, { type: 'START' }, { type: 'PAUSE' });
    assert.equal(s.phase, 'paused');
    s = reduce(s, { type: 'RESUME' }, { type: 'SCORE', playerId: 'p1', score: 3 });
    assert.equal(s.scores.p1, 3);
    s = reduce(s, { type: 'END', result: { winnerId: 'p1', scores: { p1: 3, ai: 1 } } });
    assert.equal(s.phase, 'gameOver');
    assert.equal(s.history.length, 1);
  });

  it('ignores illegal transitions', () => {
    assert.equal(reduce(initialSession, { type: 'START' }).phase, 'menu');
    assert.equal(reduce(initialSession, { type: 'BEGIN' }).phase, 'menu');
    assert.equal(reduce(initialSession, { type: 'END', result: { winnerId: null, scores: {} } }).phase, 'menu');
  });

  it('rematch resets scores, bumps matchId, keeps in-visit history', () => {
    let s = reduce(initialSession, { type: 'SELECT_MODE', mode: 'ai' }, { type: 'SET_PLAYERS', players }, { type: 'BEGIN' }, { type: 'START' });
    s = reduce(s, { type: 'SCORE', playerId: 'p1', score: 5 }, { type: 'END', result: { winnerId: 'p1', scores: { p1: 5, ai: 0 } } });
    const id = s.matchId;
    s = reduce(s, { type: 'REMATCH' });
    assert.equal(s.phase, 'loading');
    assert.equal(s.matchId, id + 1);
    assert.equal(s.scores.p1, 0);
    assert.equal(s.history.length, 1);
  });

  it('leaving the game wipes the whole session', () => {
    let s = reduce(initialSession, { type: 'SELECT_MODE', mode: 'solo' }, { type: 'SET_PLAYERS', players: defaultPlayers('solo', fake()) });
    s = reduce(s, { type: 'BACK_TO_MENU' });
    assert.deepEqual(s, initialSession);
  });

  it('default players per mode', () => {
    assert.equal(defaultPlayers('solo', fake()).length, 1);
    assert.equal(defaultPlayers('local', fake({ modes: ['local'], players: { min: 2, max: 4 } })).length, 2);
    const ai = defaultPlayers('ai', fake(), 'hard');
    assert.deepEqual(ai.map((p) => p.kind), ['human', 'ai']);
  });
});

import { deriveOutcome } from '../src/sdk/outcome.ts';
import { SFX_NAMES, VOICES, withDefaults } from '../src/sdk/sfx.ts';
import type { Player } from '../src/types/game.ts';

describe('outcome', () => {
  const human: Player = { id: 'p1', name: 'A', kind: 'human' };
  const ai: Player = { id: 'ai', name: 'CPU', kind: 'ai' };
  it('human winner is a win, AI winner is a loss, no winner is a draw', () => {
    assert.equal(deriveOutcome({ winnerId: 'p1', scores: {} }, [human, ai], 'ai'), 'win');
    assert.equal(deriveOutcome({ winnerId: 'ai', scores: {} }, [human, ai], 'ai'), 'lose');
    assert.equal(deriveOutcome({ winnerId: null, scores: {} }, [human, ai], 'ai'), 'draw');
  });
  it('an explicit outcome from the game wins over derivation', () => {
    assert.equal(deriveOutcome({ winnerId: null, scores: {}, outcome: 'lose' }, [human], 'solo'), 'lose');
  });
});

describe('procedural sfx voices', () => {
  // Minimal recording stand-in for BaseAudioContext: proves every voice schedules sound without any file or network.
  function fakeCtx() {
    const log = { osc: 0, noise: 0, started: 0, maxStop: 0 };
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
    const node = (): Record<string, unknown> => {
      const n: Record<string, unknown> = { connect: (x: unknown) => x };
      return n;
    };
    const ctx = {
      sampleRate: 8000,
      createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
      createOscillator: () => {
        log.osc++;
        return { ...node(), type: 'sine', frequency: param(), detune: param(), start: () => log.started++, stop: (t: number) => (log.maxStop = Math.max(log.maxStop, t)) };
      },
      createBufferSource: () => {
        log.noise++;
        return { ...node(), buffer: null, start: () => log.started++, stop: (t: number) => (log.maxStop = Math.max(log.maxStop, t)) };
      },
      createGain: () => ({ ...node(), gain: param() }),
      createBiquadFilter: () => ({ ...node(), type: 'lowpass', frequency: param(), Q: param() }),
    };
    return { ctx: ctx as unknown as BaseAudioContext, log };
  }

  it('has a voice for every advertised effect name', () => {
    assert.deepEqual([...SFX_NAMES].sort(), Object.keys(VOICES).sort());
    assert.equal(SFX_NAMES.length, 9);
  });
  for (const name of SFX_NAMES) {
    it(`${name} schedules audio and reports a positive duration`, () => {
      const { ctx, log } = fakeCtx();
      const out = { connect: () => out } as unknown as AudioNode;
      const dur = VOICES[name](ctx, out, 0, withDefaults());
      assert.ok(dur > 0 && dur < 2, `duration ${dur}`);
      assert.ok(log.osc + log.noise > 0);
      assert.equal(log.started, log.osc + log.noise, 'every source is started');
      assert.ok(log.maxStop > 0);
    });
  }
});
