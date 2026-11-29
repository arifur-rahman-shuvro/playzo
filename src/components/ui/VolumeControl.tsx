import { VolumeIcon, VolumeOffIcon } from '@/components/ui/Icons';

interface Props {
  muted: boolean;
  volume: number;
  onToggleMute: () => void;
  onVolume: (v: number) => void;
  /** Hide the slider on small screens (the mute button stays). */
  compact?: boolean;
}

export function VolumeControl({ muted, volume, onToggleMute, onVolume, compact = false }: Props) {
  return (
    <div className="flex items-center">
      <button type="button" className="btn btn-ghost !px-3" aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted} onClick={onToggleMute}>
        {muted ? <VolumeOffIcon /> : <VolumeIcon />}
      </button>
      {(
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(volume * 100)}
          aria-label="Volume"
          onChange={(e) => onVolume(Number(e.target.value) / 100)}
          className={`h-1.5 w-20 cursor-pointer accent-[rgb(var(--accent))] ${compact ? 'hidden sm:block' : ''}`}
        />
      )}
    </div>
  );
}
