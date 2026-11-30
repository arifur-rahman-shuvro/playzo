import type { AudioController, Voice } from '@/sdk';

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    const len = Math.floor(ctx.sampleRate * 0.4);
    b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let s = 987654321;
    for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 0xffffffff) * 2 - 1; }
    noiseCache.set(ctx, b);
  }
  return b;
}

function burst(ctx: BaseAudioContext, out: AudioNode, t: number, o: { dur: number; vol: number; type: BiquadFilterType; f: number; f2?: number; q?: number }) {
  const src = ctx.createBufferSource(); src.buffer = noise(ctx);
  const flt = ctx.createBiquadFilter(); flt.type = o.type; flt.frequency.setValueAtTime(o.f, t); flt.Q.value = o.q ?? 1;
  if (o.f2) flt.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(flt).connect(g).connect(out); src.start(t, 0, o.dur + 0.02);
}
function ping(ctx: BaseAudioContext, out: AudioNode, t: number, o: { f: number; to?: number; dur: number; vol: number; type?: OscillatorType }) {
  const osc = ctx.createOscillator(); osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f, t); if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol, t + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  osc.connect(g).connect(out); osc.start(t); osc.stop(t + o.dur + 0.02);
}

/** Rubber-on-celluloid "pock": click transient + hollow body. pitch ~ stroke type, gain ~ speed. */
export const paddleHit: Voice = (ctx, out, t, o) => {
  burst(ctx, out, t, { dur: 0.018, vol: 0.55, type: 'bandpass', f: 2800 * o.pitch, q: 1.2 });
  ping(ctx, out, t, { f: 980 * o.pitch, to: 620 * o.pitch, dur: 0.05, vol: 0.5 });
  ping(ctx, out, t, { f: 1900 * o.pitch, to: 1400 * o.pitch, dur: 0.025, vol: 0.18, type: 'triangle' });
  return 0.07;
};
/** Harder "tick" on the table. */
export const tableBounce: Voice = (ctx, out, t, o) => {
  burst(ctx, out, t, { dur: 0.01, vol: 0.4, type: 'highpass', f: 3500 * o.pitch });
  ping(ctx, out, t, { f: 1250 * o.pitch, to: 900 * o.pitch, dur: 0.035, vol: 0.38 });
  ping(ctx, out, t, { f: 420 * o.pitch, dur: 0.05, vol: 0.12 });
  return 0.06;
};
export const netTap: Voice = (ctx, out, t, o) => {
  burst(ctx, out, t, { dur: 0.07, vol: 0.4, type: 'lowpass', f: 700 * o.pitch });
  ping(ctx, out, t, { f: 210 * o.pitch, dur: 0.06, vol: 0.2 });
  return 0.1;
};
export const floorBounce: Voice = (ctx, out, t, o) => {
  burst(ctx, out, t, { dur: 0.012, vol: 0.28, type: 'bandpass', f: 1800 * o.pitch, q: 0.8 });
  ping(ctx, out, t, { f: 520 * o.pitch, to: 380 * o.pitch, dur: 0.04, vol: 0.22 });
  return 0.06;
};
export const swish: Voice = (ctx, out, t, o) => {
  burst(ctx, out, t, { dur: 0.12, vol: 0.14, type: 'bandpass', f: 500 * o.pitch, f2: 2200 * o.pitch, q: 0.9 });
  return 0.14;
};
export const tossTick: Voice = (ctx, out, t, o) => {
  ping(ctx, out, t, { f: 1500 * o.pitch, to: 1100 * o.pitch, dur: 0.02, vol: 0.12 });
  return 0.04;
};

export function makeGameAudio(audio: AudioController) {
  const speedGain = (v: number, lo: number, hi: number) => Math.min(1.25, Math.max(0.35, lo + (v / 14) * (hi - lo)));
  return {
    hit: (speed: number, push: boolean, offCentre: number) =>
      audio.playVoice(paddleHit, { key: 'hit', minIntervalMs: 40, gain: speedGain(speed, 0.5, 1.2) * (1 - offCentre * 0.25), pitch: (push ? 0.86 : 1.02) + (1 - offCentre) * 0.06 }),
    bounce: (speed: number) => audio.playVoice(tableBounce, { key: 'bounce', minIntervalMs: 30, gain: speedGain(speed, 0.3, 1), pitch: 0.95 + Math.min(0.2, speed / 40) }),
    net: (speed: number) => audio.playVoice(netTap, { key: 'net', minIntervalMs: 60, gain: speedGain(speed, 0.5, 1) }),
    floor: (speed: number) => audio.playVoice(floorBounce, { key: 'floor', minIntervalMs: 60, gain: speedGain(speed, 0.2, 0.7) }),
    swish: (power: number) => audio.playVoice(swish, { key: 'swish', minIntervalMs: 120, gain: 0.4 + power * 0.5, pitch: 0.9 + power * 0.3 }),
    toss: () => audio.playVoice(tossTick, { key: 'toss', minIntervalMs: 100 }),
  };
}
export type GameAudio = ReturnType<typeof makeGameAudio>;
