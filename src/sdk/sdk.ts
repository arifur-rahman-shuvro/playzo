import { createAudio, type AudioController } from './audio';
import { createCleanup, type Cleanup } from './cleanup';

/** Shared services handed to every game. One instance per mounted game. */
export interface GameSDK {
  cleanup: Cleanup;
  audio: AudioController;
}

export function createGameSDK(muted = false, volume = 0.7): GameSDK & { dispose: () => void } {
  const cleanup = createCleanup();
  const audio = createAudio(muted, volume);
  return {
    cleanup,
    audio,
    dispose: () => {
      cleanup.dispose();
      audio.dispose();
    },
  };
}
