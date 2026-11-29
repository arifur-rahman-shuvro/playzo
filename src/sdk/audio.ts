/** Tiny Web Audio wrapper. No audio files, no network. The context is created lazily on first use. */
export interface AudioController {
  setMuted: (muted: boolean) => void;
  readonly muted: boolean;
  /** Play a short synthesized tone. No-op while muted or if Web Audio is unavailable. */
  beep: (frequency?: number, durationMs?: number, type?: OscillatorType, volume?: number) => void;
  dispose: () => void;
}

export function createAudio(initialMuted = false): AudioController {
  let ctx: AudioContext | null = null;
  let muted = initialMuted;

  const getCtx = (): AudioContext | null => {
    if (ctx) return ctx;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    return ctx;
  };

  return {
    setMuted: (m) => {
      muted = m;
    },
    get muted() {
      return muted;
    },
    beep: (frequency = 440, durationMs = 120, type = 'sine', volume = 0.08) => {
      if (muted) return;
      const c = getCtx();
      if (!c) return;
      if (c.state === 'suspended') void c.resume();
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.value = frequency;
      const now = c.currentTime;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      osc.stop(now + durationMs / 1000 + 0.02);
    },
    dispose: () => {
      if (ctx && ctx.state !== 'closed') void ctx.close();
      ctx = null;
    },
  };
}
