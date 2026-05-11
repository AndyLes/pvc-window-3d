/**
 * Hoppe "Amsterdam" tilt-and-turn window handle - parametric dimensions.
 *
 * VENDORED from C:\SuperWork\projects\hoppe-amsterdam-3d\src\handle\dimensions.ts
 * Keep in sync if the source project updates. Do not edit independently.
 *
 * All values in millimetres (1 three.js unit = 1 mm).
 * Source: manufacturer technical drawing + product photography.
 */
export const DIM = {
  // --- Rosette (escutcheon) -------------------------------------------------
  rosetteWidth: 29,
  rosetteHeight: 68,
  rosetteDepth: 15,
  rosetteCornerRadius: 14.5,

  screwHoleSpacing: 43,
  screwHoleDiameter: 4,

  spindlePegSize: 7,
  spindlePegLength: 18,

  screwCoverDiameter: 4.5,
  screwCoverHeight: 0.4,

  hexScrewDiameter: 3,
  hexScrewOffsetY: 26,

  // --- Neck + lever ---------------------------------------------------------
  neckLength: 57,
  neckDiameter: 20,

  leverDiameter: 20,
  leverLength: 125,

  // --- Scene ---------------------------------------------------------------
  /** Reference window-surface plane size; unused when handle is mounted on a real sash. */
  windowPlaneSize: 400,
} as const;

/**
 * Lever rotation presets (radians) about the spindle (Z) axis.
 *
 * Standard tilt-and-turn convention (corrected 2026-05-10 #8 per user
 * feedback — the vendored module previously had `tilt` and `open`
 * swapped):
 *   - `closed` = 0     (lever points DOWN -Y)
 *   - `open`   = ±π/2  (lever points SIDEWAYS / horizontal: +X for
 *                       hingeSide='right' (DIN-LEFT, handle on LEFT
 *                       stile, hinges on RIGHT — lever points RIGHT
 *                       toward the hinges); -X for hingeSide='left'
 *                       (DIN-RIGHT, mirrored — lever points LEFT toward
 *                       the hinges).
 *   - `tilt`   = π     (lever points UP +Y)
 *
 * This is the universal European tilt-and-turn convention; the previous
 * mapping (tilt sideways, open up) was a bug in the vendored handle
 * project. The handle's rosette is symmetric so no other geometry needs
 * to change to match.
 *
 * --- 2026-05-12 hingeSide-aware open angle (per user spec) -------------
 * `HANDLE_POSITIONS` is the back-compat constant (DIN-LEFT). For DIN-
 * RIGHT (hingeSide='left') use `getHandlePositions('left')` — only the
 * `open` value mirrors. `closed` always points DOWN and `tilt` always
 * points UP regardless of hingeSide (the lever swings horizontally
 * toward whichever stile the hinges are on, and that's the only
 * difference).
 * ----------------------------------------------------------------------
 */
export const HANDLE_POSITIONS = {
  closed: 0,
  open: Math.PI / 2,
  tilt: Math.PI,
} as const;

export type HandlePosition = keyof typeof HANDLE_POSITIONS;

/** Which side carries the swing hinges (the open lever points toward this side). */
export type HingeSide = 'right' | 'left';

/**
 * Lever rotation presets keyed by hingeSide. Same angles as
 * HANDLE_POSITIONS for the default 'right' (DIN-LEFT) case. For 'left'
 * (DIN-RIGHT, hinges on left stile), the `open` angle is mirrored to
 * -π/2 so the lever swings the OTHER way (toward the LEFT hinges).
 *
 * Closed and tilt do not depend on hingeSide:
 *   - closed = 0 (down) is the universal locked position
 *   - tilt = π (up) is the universal tilt-mode indicator
 */
export function getHandlePositions(
  hingeSide: HingeSide = 'right',
): Record<HandlePosition, number> {
  const openSign = hingeSide === 'right' ? +1 : -1;
  return {
    closed: 0,
    open: openSign * (Math.PI / 2),
    tilt: Math.PI,
  };
}
