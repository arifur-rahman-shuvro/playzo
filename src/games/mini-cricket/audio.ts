import type { AudioController, Voice } from '@/sdk';

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    const len = Math.floor(ctx.sampleRate * 2.2);
    b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0); let s = 24681357;
    for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 0xffffffff) * 2 - 1; }
    noiseCache.set(ctx, b);
  }
  return b;
}
function burst(ctx: BaseAudioContext, out: AudioNode, t: number, o: { dur: number; vol: number; type: BiquadFilterType; f: number; f2?: number; q?: number; attack?: number }) {
  const src = ctx.createBufferSource(); src.buffer = noise(ctx);
  const flt = ctx.createBiquadFilter(); flt.type = o.type; flt.frequency.setValueAtTime(o.f, t); flt.Q.value = o.q ?? 1;
  if (o.f2) flt.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
  const g = ctx.createGain(); const a = o.attack ?? 0.002;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(flt).connect(g).connect(out); src.start(t, Math.random() * 0.5, o.dur + 0.02);
}
function ping(ctx: BaseAudioContext, out: AudioNode, t: number, o: { f: number; to?: number; dur: number; vol: number; type?: OscillatorType }) {
  const osc = ctx.createOscillator(); osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f, t); if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  osc.connect(g).connect(out); osc.start(t); osc.stop(t + o.dur + 0.02);
}

/** Willow-on-leather: sharp crack on a good middle, dull thud on a mistime. pitch ≈ quality. */
export const batCrack: Voice = (ctx, out, t, o) => {
  burst(ctx, out, t, { dur: 0.03, vol: 0.9, type: 'bandpass', f: 2400 * o.pitch, q: 1.4 });
  ping(ctx, out, t, { f: 640 * o.pitch, to: 420 * o.pitch, dur: 0.09, vol: 0.55 });
  ping(ctx, out, t, { f: 1700 * o.pitch, to: 900 * o.pitch, dur: 0.04, vol: 0.25, type: 'triangle' });
  return 0.12;
};
export const padThud: Voice = (ctx, out, t, o) => { burst(ctx, out, t, { dur: 0.08, vol: 0.5, type: 'lowpass', f: 900 * o.pitch }); ping(ctx, out, t, { f: 180 * o.pitch, dur: 0.07, vol: 0.3 }); return 0.1; };
export const pitchThud: Voice = (ctx, out, t, o) => { burst(ctx, out, t, { dur: 0.05, vol: 0.35, type: 'lowpass', f: 700 * o.pitch }); ping(ctx, out, t, { f: 140 * o.pitch, to: 90 * o.pitch, dur: 0.06, vol: 0.28 }); return 0.07; };
export const grassRoll: Voice = (ctx, out, t, o) => { burst(ctx, out, t, { dur: 0.06, vol: 0.12, type: 'lowpass', f: 500 * o.pitch }); return 0.07; };
export const stumpsHit: Voice = (ctx, out, t, o) => {
  burst(ctx, out, t, { dur: 0.25, vol: 0.5, type: 'bandpass', f: 1800 * o.pitch, q: 0.7 });
  for (let i = 0; i < 4; i++) ping(ctx, out, t + i * 0.035, { f: (900 + i * 330) * o.pitch, dur: 0.07, vol: 0.2, type: 'square' });
  return 0.4;
};
export const keeperGlove: Voice = (ctx, out, t, o) => { burst(ctx, out, t, { dur: 0.06, vol: 0.45, type: 'lowpass', f: 1300 * o.pitch }); return 0.08; };
export const swishV: Voice = (ctx, out, t, o) => { burst(ctx, out, t, { dur: 0.16, vol: 0.18, type: 'bandpass', f: 400 * o.pitch, f2: 1800 * o.pitch, q: 0.9 }); return 0.18; };
export const crowdRoar: Voice = (ctx, out, t, o) => {
  burst(ctx, out, t, { dur: 1.6 * o.pitch, vol: 0.22 * o.gain, type: 'bandpass', f: 520, q: 0.5, attack: 0.35 });
  burst(ctx, out, t, { dur: 1.4 * o.pitch, vol: 0.12 * o.gain, type: 'highpass', f: 1800, attack: 0.4 });
  return 1.7;
};
export const crowdGroan: Voice = (ctx, out, t) => { burst(ctx, out, t, { dur: 1.0, vol: 0.16, type: 'lowpass', f: 480, f2: 220, attack: 0.15 }); return 1.1; };
export const throwWhip: Voice = (ctx, out, t, o) => { burst(ctx, out, t, { dur: 0.1, vol: 0.12, type: 'bandpass', f: 900 * o.pitch, f2: 2600 * o.pitch }); return 0.12; };

export function makeGameAudio(audio: AudioController) {
  const g = (v: number, lo: number, hi: number) => Math.min(1.3, Math.max(0.3, lo + (v / 40) * (hi - lo)));
  return {
    bat: (speed: number, quality: number) => audio.playVoice(batCrack, { key: 'bat', minIntervalMs: 80, gain: g(speed, 0.5, 1.2), pitch: 0.7 + quality * 0.45 }),
    pad: (s: number) => audio.playVoice(padThud, { key: 'pad', gain: g(s, 0.5, 1) }),
    bounce: (s: number, grass: boolean) => audio.playVoice(grass ? grassRoll : pitchThud, { key: 'bnc', minIntervalMs: 35, gain: g(s, 0.3, 1), pitch: 0.9 + Math.min(0.3, s / 90) }),
    stumps: () => audio.playVoice(stumpsHit, { key: 'stp', minIntervalMs: 200 }),
    glove: () => audio.playVoice(keeperGlove, { key: 'glv', minIntervalMs: 100 }),
    swish: (p: number) => audio.playVoice(swishV, { key: 'sw', minIntervalMs: 120, gain: 0.5 + p * 0.5, pitch: 0.9 + p * 0.3 }),
    roar: (big: boolean) => audio.playVoice(crowdRoar, { key: 'roar', minIntervalMs: 800, gain: big ? 1.3 : 0.8, pitch: big ? 1.2 : 0.8 }),
    groan: () => audio.playVoice(crowdGroan, { key: 'groan', minIntervalMs: 800 }),
    whip: () => audio.playVoice(throwWhip, { key: 'whip', minIntervalMs: 200 }),
  };
}
export type GameAudio = ReturnType<typeof makeGameAudio>;
