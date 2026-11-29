/** ITTF-accurate dimensions. Units: metres, kilograms, seconds, radians. X = width, Y = up, Z = length. */
export const TABLE_W = 1.525;
export const TABLE_L = 2.74;
export const TOP = 0.76;
export const NET_H = 0.1525;
export const NET_HALF_W = 0.915;
export const BALL_R = 0.02;
export const BALL_M = 0.0027;
export const BALL_I = (2 / 3) * BALL_M * BALL_R * BALL_R; // hollow sphere
export const GRAVITY = 9.81;
export const AIR_RHO = 1.2;
export const BALL_AREA = Math.PI * BALL_R * BALL_R;
export const CD = 0.4;
export const DRAG_K = (0.5 * AIR_RHO * CD * BALL_AREA) / BALL_M; // ≈ 0.1117 1/m
export const CL_MAX = 0.8;
export const S0 = 0.6;
export const MAGNUS_K = (0.5 * AIR_RHO * BALL_AREA) / BALL_M;

export const TABLE_E = 0.87; // 30.5 cm drop -> ~23 cm (ITTF)
export const TABLE_MU = 0.25;
export const PADDLE_E = 0.85;
export const PADDLE_MU = 0.9;
export const PADDLE_RADIUS = 0.075;
export const FLOOR_E = 0.6;
export const FLOOR_MU = 0.5;

export const STEP = 1 / 240;
/** Player 0 defends the +Z half, player 1 the -Z half. */
export const sideOfZ = (z: number): 0 | 1 => (z >= 0 ? 0 : 1);
