export type QualitySetting = 'auto' | 'low' | 'medium' | 'high';
export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  pixelRatioCap: number;
  shadows: boolean;
  shadowMap: number;
  smallTextures: boolean;
  trail: boolean;
  opponentShadows: boolean;
}

export const PRESETS: Record<QualityLevel, QualityPreset> = {
  low: { pixelRatioCap: 1, shadows: false, shadowMap: 0, smallTextures: true, trail: false, opponentShadows: false },
  medium: { pixelRatioCap: 1.5, shadows: true, shadowMap: 1024, smallTextures: false, trail: true, opponentShadows: false },
  high: { pixelRatioCap: 2, shadows: true, shadowMap: 2048, smallTextures: false, trail: true, opponentShadows: true },
};

/** Frame-time governor for "auto": starts at medium, steps down after sustained slow frames, never back up (no flapping). */
export class QualityGovernor {
  level: QualityLevel;
  private slow = 0;
  private fast = 0;
  private frames = 0;
  private sum = 0;
  constructor(setting: QualitySetting, mobile: boolean) {
    this.level = setting === 'auto' ? (mobile ? 'medium' : 'high') : setting;
    this.auto = setting === 'auto';
  }
  readonly auto: boolean;
  /** Returns the new level when it changes. */
  sample(frameMs: number): QualityLevel | null {
    if (!this.auto) return null;
    this.frames++; this.sum += Math.min(frameMs, 100);
    if (this.frames < 90) return null;
    const avg = this.sum / this.frames;
    this.frames = 0; this.sum = 0;
    if (avg > 24) this.slow++; else this.slow = 0;
    void this.fast;
    if (this.slow >= 2 && this.level !== 'low') {
      this.slow = 0;
      this.level = this.level === 'high' ? 'medium' : 'low';
      return this.level;
    }
    return null;
  }
}
