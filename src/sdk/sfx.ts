/**
 * Procedural sound effects. Pure Web Audio synthesis: no audio files, no network, no storage.
 * Every voice is `(ctx, out, t, opts) => durationSeconds` and only touches the BaseAudioContext it is given,
 * so the same code runs on a live AudioContext and on an OfflineAudioContext (used by the browser tests).
 */
export type SfxName = 'click' | 'hover' | 'tick' | 'score' | 'win' | 'lose' | 'error' | 'countdown' | 'powerup';

export const SFX_NAMES: readonly SfxName[] = ['click', 'hover', 'tick', 'score', 'win', 'lose', 'error', 'countdown', 'powerup'];

export interface SfxOptions {
  /** Pitch multiplier (1 = default). `countdown` with pitch 2 is the "go" beep. */
  pitch?: number;
  /** Extra gain on top of the master volume (0..1.5). */
  gain?: number;
}

export type Voice = (ctx: BaseAudioContext, out: AudioNode, t: number, opts: Required<SfxOptions>) => number;

interface ToneSpec {
  f: number;
  /** Optional end frequency for a glide. */
  to?: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
  attack?: number;
  /** Optional lowpass cutoff. */
  lp?: number;
  detune?: number;
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    const len = Math.floor(ctx.sampleRate * 0.5);
    b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    // Deterministic LCG so renders are repeatable (and tests are stable).
    let seed = 1234567;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      d[i] = (seed / 0xffffffff) * 2 - 1;
    }
    noiseCache.set(ctx, b);
  }
  return b;
}

function tone(ctx: BaseAudioContext, out: AudioNode, t: number, s: ToneSpec): void {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = s.type ?? 'sine';
  osc.frequency.setValueAtTime(s.f, t);
  if (s.to && s.to !== s.f) osc.frequency.exponentialRampToValueAtTime(s.to, t + s.dur);
  if (s.detune) osc.detune.value = s.detune;
  const vol = s.vol ?? 0.5;
  const atk = Math.min(s.attack ?? 0.004, s.dur / 2);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + s.dur);
  let node: AudioNode = osc;
  if (s.lp) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = s.lp;
    osc.connect(f);
    node = f;
  }
  node.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + s.dur + 0.03);
}

function noise(ctx: BaseAudioContext, out: AudioNode, t: number, dur: number, vol: number, type: BiquadFilterType, freq: number, q = 1): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t);
  src.stop(t + dur + 0.02);
}

// Equal-tempered notes (Hz).
const N = { G3: 196.0, C4: 261.63, E4: 329.63, G4: 392.0, C5: 523.25, E5: 659.25, G5: 783.99, B5: 987.77, C6: 1046.5, E6: 1318.5, G6: 1568.0 };

export const VOICES: Record<SfxName, Voice> = {
  /** Crisp UI press: a tiny body thump plus a high tick. */
  click(ctx, out, t, o) {
    tone(ctx, out, t, { f: 520 * o.pitch, to: 280 * o.pitch, dur: 0.06, type: 'triangle', vol: 0.55 });
    noise(ctx, out, t, 0.02, 0.25, 'highpass', 3500);
    return 0.09;
  },
  /** Soft, short rise for pointer hover / focus moves. */
  hover(ctx, out, t, o) {
    tone(ctx, out, t, { f: 880 * o.pitch, to: 990 * o.pitch, dur: 0.04, type: 'sine', vol: 0.18, attack: 0.008 });
    return 0.06;
  },
  /** Clock-like tick for timers. */
  tick(ctx, out, t, o) {
    noise(ctx, out, t, 0.03, 0.55, 'bandpass', 2400 * o.pitch, 4);
    tone(ctx, out, t, { f: 1500 * o.pitch, dur: 0.025, type: 'square', vol: 0.12, lp: 3000 });
    return 0.05;
  },
  /** Two rising bell notes with a soft octave overtone. */
  score(ctx, out, t, o) {
    const p = o.pitch;
    tone(ctx, out, t, { f: N.E5 * p, dur: 0.16, type: 'sine', vol: 0.45 });
    tone(ctx, out, t, { f: N.E5 * 2 * p, dur: 0.1, type: 'sine', vol: 0.1 });
    tone(ctx, out, t + 0.08, { f: N.B5 * p, dur: 0.24, type: 'sine', vol: 0.45 });
    tone(ctx, out, t + 0.08, { f: N.B5 * 2 * p, dur: 0.14, type: 'sine', vol: 0.1 });
    return 0.34;
  },
  /** Major arpeggio fanfare ending on a held chord and a sparkle. */
  win(ctx, out, t, o) {
    const p = o.pitch;
    [N.C5, N.E5, N.G5, N.C6].forEach((f, i) => tone(ctx, out, t + i * 0.09, { f: f * p, dur: 0.22, type: 'triangle', vol: 0.4 }));
    const t2 = t + 0.4;
    [N.C5, N.E5, N.G5, N.C6].forEach((f) => tone(ctx, out, t2, { f: f * p, dur: 0.75, type: 'triangle', vol: 0.22, attack: 0.01 }));
    [N.E6, N.G6, N.C6 * 2].forEach((f, i) => tone(ctx, out, t2 + 0.12 + i * 0.07, { f: f * p, dur: 0.18, type: 'sine', vol: 0.12 }));
    return 1.2;
  },
  /** Sad descending slide through a lowpassed saw. */
  lose(ctx, out, t, o) {
    const p = o.pitch;
    tone(ctx, out, t, { f: N.G4 * p, to: N.E4 * p, dur: 0.22, type: 'sawtooth', vol: 0.3, lp: 1400 });
    tone(ctx, out, t + 0.24, { f: N.E4 * p, to: N.C4 * p, dur: 0.22, type: 'sawtooth', vol: 0.3, lp: 1100 });
    tone(ctx, out, t + 0.48, { f: N.C4 * p, to: N.G3 * p, dur: 0.5, type: 'sawtooth', vol: 0.32, lp: 800 });
    return 1.0;
  },
  /** Low double buzz. */
  error(ctx, out, t, o) {
    tone(ctx, out, t, { f: 170 * o.pitch, dur: 0.09, type: 'square', vol: 0.3, lp: 900 });
    tone(ctx, out, t + 0.12, { f: 150 * o.pitch, dur: 0.14, type: 'square', vol: 0.3, lp: 800 });
    return 0.28;
  },
  /** One countdown beep. Use pitch 2 for the final "go". */
  countdown(ctx, out, t, o) {
    tone(ctx, out, t, { f: 660 * o.pitch, dur: 0.14, type: 'triangle', vol: 0.5, attack: 0.006 });
    tone(ctx, out, t, { f: 1320 * o.pitch, dur: 0.08, type: 'sine', vol: 0.1 });
    return 0.18;
  },
  /** Rising sweep with a sparkle arpeggio on top. */
  powerup(ctx, out, t, o) {
    const p = o.pitch;
    tone(ctx, out, t, { f: 300 * p, to: 1250 * p, dur: 0.3, type: 'square', vol: 0.16, lp: 2600 });
    tone(ctx, out, t, { f: 450 * p, to: 1900 * p, dur: 0.3, type: 'sine', vol: 0.25 });
    [N.E5, N.G5, N.C6, N.E6].forEach((f, i) => tone(ctx, out, t + 0.22 + i * 0.05, { f: f * p, dur: 0.14, type: 'sine', vol: 0.2 }));
    return 0.6;
  },
};

/** Per-voice minimum spacing (ms) so held keys / rapid hovers cannot stack into noise. */
export const MIN_INTERVAL_MS: Record<SfxName, number> = {
  click: 25,
  hover: 70,
  tick: 40,
  score: 60,
  win: 300,
  lose: 300,
  error: 90,
  countdown: 100,
  powerup: 120,
};

export function withDefaults(o?: SfxOptions): Required<SfxOptions> {
  return { pitch: o?.pitch ?? 1, gain: o?.gain ?? 1 };
}
