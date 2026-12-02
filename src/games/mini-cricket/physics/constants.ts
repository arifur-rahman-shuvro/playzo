/**
 * Mini Cricket constants. Units: metres, kilograms, seconds, radians.
 * X = across the pitch (+X = off side for the right-handed batter, screen-right from behind the batter),
 * Y = up, Z = along the pitch. The BATTER's end is +Z, the BOWLER's end is -Z; the ball is bowled towards +Z.
 */
export const STEP = 1 / 240;
export const GRAVITY = 9.81;

export const PITCH_HALF = 10.06; // stumps to stumps = 20.12 m
export const POPPING = 1.22; // popping crease distance from the stumps
export const BAT_CREASE_Z = PITCH_HALF - POPPING; // 8.84, batter's popping crease
export const BOWL_CREASE_Z = -(PITCH_HALF - POPPING);
export const PITCH_W = 3.05;
export const PITCH_Z = 11.6; // the worn strip extends this far from the centre
export const STUMP_H = 0.711;
export const STUMP_SPACING = 0.0914;
export const STUMP_R = 0.0175;
export const STUMP_HALF = STUMP_SPACING + STUMP_R; // outer edge of the outer stump ≈ 0.109 m
export const BOUNDARY = 62;
export const KEEPER_Z = PITCH_HALF + 2.6;
export const RUN_LEN = 2 * PITCH_HALF - 2 * POPPING; // 17.68 m between the batters' bats at each end

export const BALL_R = 0.0355;
export const BALL_M = 0.156;
export const BALL_I = 0.4 * BALL_M * BALL_R * BALL_R;
export const AIR_RHO = 1.2;
export const CD = 0.45;
export const BALL_AREA = Math.PI * BALL_R * BALL_R;
export const DRAG_K = (0.5 * AIR_RHO * CD * BALL_AREA) / BALL_M; // ≈ 0.0069 1/m
export const MAGNUS_K = (0.5 * AIR_RHO * BALL_AREA) / BALL_M;
export const CL_MAX = 0.6;
export const S0 = 0.6;
/** New-ball swing: lateral acceleration at 35 m/s per unit of `swing` (−1..1), only before the first bounce. */
export const SWING_A = 6;

export const PITCH_E = 0.58;
export const PITCH_MU = 0.5;
export const GRASS_E = 0.45;
export const GRASS_MU = 0.4;
/** Rolling resistance on the outfield (m/s²) once the ball is no longer bouncing. */
export const ROLL_DECEL = 2.6;

export const HAND_Y = 1.05;
export const BAT_STAND_Z = BAT_CREASE_Z + 0.25;
/** Where along the pitch the ball is ideally met (front of the crease). */
export const HIT_Z = BAT_CREASE_Z - 0.35;
export const SWING_T = 0.12;
export const RUN_T = 2.7; // seconds per completed run (incl. the turn)
export const RUN_REACT = 0.4;

export type Hand = 'right' | 'left';
