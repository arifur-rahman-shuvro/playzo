import { KEEPER_Z, PITCH_HALF } from './constants';

export type FieldPreset = 'attacking' | 'balanced' | 'defensive';
export const FIELD_LABEL: Record<FieldPreset, string> = { attacking: 'Attacking', balanced: 'Balanced', defensive: 'Defensive' };

/** 9 outfielders (index 2..10); the keeper (0) and bowler (1) are added by `homePositions`. x: +off side, z: +behind the batter. */
const NINE: Record<FieldPreset, [number, number][]> = {
  attacking: [[1.6, 13.4], [3.0, 13.0], [5.0, 10.8], [9, 5.5], [12, -2], [10, -14], [-10, -14], [-13, -2], [-12, 7]],
  balanced: [[2.0, 13.5], [15, 5], [22, -4], [14, -24], [-14, -26], [-22, -4], [-17, 8], [-8, 32], [12, 32]],
  defensive: [[40, 38], [36, 8], [38, -12], [24, -50], [-24, -50], [-38, -12], [-36, 8], [-30, 40], [0, 50]],
};

export const FIELDER_NAMES = ['Keeper', 'Bowler', 'Slip', 'Point', 'Cover', 'Mid-off', 'Mid-on', 'Mid-wicket', 'Square leg', 'Fine leg', 'Third man'];

export function homePositions(preset: FieldPreset): { x: number; z: number }[] {
  return [{ x: 0.4, z: KEEPER_Z }, { x: 1.2, z: -PITCH_HALF + 1.0 }, ...NINE[preset].map(([x, z]) => ({ x, z }))];
}
