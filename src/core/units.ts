// Unit conversions. Physics runs in stage pixels; 100 px = 1 m. See CLAUDE.md "Physics gotchas".
export const PX_PER_M = 100;
export const STAGE_W = 1600;
export const STAGE_H = 900;
export const GROUND_Y = 860;
export const STEP_S = 1 / 60;
export const STEP_MS = 1000 / 60;
/** Max speed in px per step (anti-tunnelling). */
export const SPEED_CAP = 45;

export const pxToM = (px: number): number => px / PX_PER_M;
export const mToPx = (m: number): number => m * PX_PER_M;

/** Matter velocity is px per 16.67 ms step. */
export const stepVelToMs = (vPxPerStep: number): number => (vPxPerStep * 60) / PX_PER_M;
export const msToStepVel = (ms: number): number => (ms * PX_PER_M) / 60;

/** Matter's engine.gravity.y for a gravity of g m/s² (gravity.scale = 0.001). */
export const gToEngine = (g: number): number => g / 10;
export const engineToG = (gy: number): number => gy * 10;

/**
 * Matter force units per newton. Matter adds force/mass·dt² (dt = 16.667 ms) to the px/step velocity.
 * 1 N on 1 kg for one step gives Δv = 1/60 m/s = 100/3600 px/step, so 1 N = (100/3600)/16.667² = 1e-4.
 * Gravity agrees: gravity.y·scale·m = (g/10)·0.001·m = m·g·1e-4.
 */
export const NEWTON = 1e-4;
export const newtonsToMatter = (n: number): number => n * NEWTON;
export const matterToNewtons = (f: number): number => f / NEWTON;

/** Height above ground in metres for a stage y (px). */
export const heightM = (yPx: number): number => (GROUND_Y - yPx) / PX_PER_M;

export const GRAVITY_PRESETS = [
  { name: 'Earth', g: 9.81 },
  { name: 'Moon', g: 1.62 },
  { name: 'Mars', g: 3.71 },
  { name: 'Jupiter', g: 24.79 },
  { name: 'Zero-g', g: 0 },
] as const;
