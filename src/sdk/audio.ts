/**
 * Web Audio wrapper for games and the shell. No audio files, no network, no storage:
 * mute and volume live in memory only. The AudioContext is created lazily on first use.
 */
import { MIN_INTERVAL_MS, VOICES, withDefaults, type SfxName, type SfxOptions, type Voice } from './sfx';

export type { SfxName, SfxOptions } from './sfx';
export { SFX_NAMES } from './sfx';

export interface AudioController {
  setMuted: (muted: boolean) => void;
  readonly muted: boolean;
  /** Master volume 0..1 (default 0.7). Applied with a perceptual (squared) curve. */
  setVolume: (volume: number) => void;
  readonly volume: number;
  /** Play a named procedural sound effect. No-op while muted or if Web Audio is unavailable. */
  play: (name: SfxName, options?: SfxOptions) => void;
  /**
   * Play a game-specific synthesized voice (same signature as the built-in ones, see `sfx.ts`).
   * `key` throttles repeats (`minIntervalMs`, default 25 ms); respects mute, volume and the polyphony cap.
   */
  playVoice: (voice: Voice, options?: SfxOptions & { key?: string; minIntervalMs?: number }) => void;
  /** Shortcuts for the common effects. */
  sfx: Record<SfxName, (options?: SfxOptions) => void>;
  /** Play a single short synthesized tone (kept for backwards compatibility). */
  beep: (frequency?: number, durationMs?: number, type?: OscillatorType, volume?: number) => void;
  /** Resume a suspended context (call from a user gesture if the browser blocked autoplay). */
  unlock: () => void;
  dispose: () => void;
}

const MAX_VOICES = 24;
const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

export function createAudio(initialMuted = false, initialVolume = 0.7): AudioController {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = initialMuted;
  let volume = clamp01(initialVolume);
  let active = 0;
  const last = new Map<SfxName, number>();

  const level = () => (muted ? 0 : volume * volume);

  const getCtx = (): AudioContext | null => {
    if (ctx) return ctx;
    if (typeof window === 'undefined') return null;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = level();
    // A gentle limiter keeps stacked effects from clipping.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.15;
    master.connect(comp).connect(ctx.destination);
    return ctx;
  };

  const applyLevel = () => {
    if (!ctx || !master) return;
    master.gain.setTargetAtTime(level(), ctx.currentTime, 0.015);
  };

  const unlock = () => {
    const c = getCtx();
    if (c && c.state === 'suspended') void c.resume();
  };

  const play = (name: SfxName, options?: SfxOptions) => {
    if (muted || volume <= 0) return;
    const voice = VOICES[name];
    if (!voice) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = last.get(name);
    if (prev !== undefined && now - prev < MIN_INTERVAL_MS[name]) return;
    if (active >= MAX_VOICES) return;
    const c = getCtx();
    if (!c || !master) return;
    if (c.state === 'suspended') void c.resume();
    last.set(name, now);
    const o = withDefaults(options);
    let out: AudioNode = master;
    if (o.gain !== 1) {
      const g = c.createGain();
      g.gain.value = Math.min(1.5, Math.max(0, o.gain));
      g.connect(master);
      out = g;
    }
    active++;
    const dur = voice(c, out, c.currentTime + 0.005, o);
    window.setTimeout(() => {
      active = Math.max(0, active - 1);
    }, Math.ceil((dur + 0.1) * 1000));
  };

  const lastCustom = new Map<string, number>();
  const playVoice: AudioController['playVoice'] = (voice, options) => {
    if (muted || volume <= 0) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const key = options?.key ?? '_';
    const prev = lastCustom.get(key);
    if (prev !== undefined && now - prev < (options?.minIntervalMs ?? 25)) return;
    if (active >= MAX_VOICES) return;
    const c = getCtx();
    if (!c || !master) return;
    if (c.state === 'suspended') void c.resume();
    lastCustom.set(key, now);
    const o = withDefaults(options);
    let out: AudioNode = master;
    if (o.gain !== 1) {
      const g = c.createGain();
      g.gain.value = Math.min(1.5, Math.max(0, o.gain));
      g.connect(master);
      out = g;
    }
    active++;
    const dur = voice(c, out, c.currentTime + 0.002, o);
    window.setTimeout(() => {
      active = Math.max(0, active - 1);
    }, Math.ceil((dur + 0.1) * 1000));
  };

  const sfx = {} as Record<SfxName, (options?: SfxOptions) => void>;
  (Object.keys(VOICES) as SfxName[]).forEach((n) => {
    sfx[n] = (options) => play(n, options);
  });

  return {
    setMuted: (m) => {
      muted = m;
      applyLevel();
    },
    get muted() {
      return muted;
    },
    setVolume: (v) => {
      volume = clamp01(v);
      applyLevel();
    },
    get volume() {
      return volume;
    },
    play,
    playVoice,
    sfx,
    unlock,
    beep: (frequency = 440, durationMs = 120, type = 'sine', vol = 0.08) => {
      if (muted || volume <= 0) return;
      const c = getCtx();
      if (!c || !master) return;
      if (c.state === 'suspended') void c.resume();
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.value = frequency;
      const now = c.currentTime;
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
      osc.connect(gain).connect(master);
      osc.start(now);
      osc.stop(now + durationMs / 1000 + 0.02);
    },
    dispose: () => {
      if (ctx && ctx.state !== 'closed') void ctx.close();
      ctx = null;
      master = null;
      active = 0;
    },
  };
}
