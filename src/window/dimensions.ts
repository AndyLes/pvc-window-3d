/**
 * Window dimensions — parametric helpers driven by the active profile system.
 *
 * --- 2026-05-10 #7 refactor ----------------------------------------------
 * The cross-section dimensions formerly hard-coded in this file have moved
 * to per-system modules under `./profile-systems/`. Two systems are now
 * supported in the same project:
 *
 *   - `generic-76`   : the original face-width interpretation
 *   - `veka-76-md`   : the verified VEKA SOFTLINE 76 MD geometry
 *
 * To keep the existing test suite + back-compat surface working, this
 * module still exports a `WINDOW` const — but it is now built from the
 * DEFAULT system (currently `veka-76-md`) at module load. The face values
 * happen to be identical between the two 76 mm systems, so the legacy
 * tests assert against the same numbers either way.
 *
 * Components inside the React tree should NOT read `WINDOW` directly —
 * they should consume the active system via `useProfileSystem()` and the
 * outer rectangle via `useWindowOuter()` (or be passed both through a
 * higher-order helper). The geometry helpers exported here all accept
 * `system` + outer dims as arguments so they work in tests and outside
 * React contexts too.
 * ----------------------------------------------------------------------
 */

import {
  DEFAULT_PROFILE_SYSTEM,
  type ProfileSystem,
} from './profile-systems';

// --- Outer rectangle defaults --------------------------------------------

/**
 * Default outer rectangle. Was 800 × 1500 mm in the legacy single-window
 * build. Still 800 × 1500 in the back-compat `WINDOW` alias so the test
 * suite continues to pass; the new VEKA window in Scene.tsx uses
 * 1000 × 1500 via the leva controls.
 */
export interface OuterDims {
  outerWidth: number;
  outerHeight: number;
}

export const DEFAULT_OUTER: OuterDims = {
  outerWidth: 800,
  outerHeight: 1500,
} as const;

// --- Back-compat WINDOW alias --------------------------------------------

/**
 * Back-compat alias replicating the previous flat WINDOW constant. Built
 * from the DEFAULT system + 800 × 1500 outer so existing tests and modules
 * that still read `WINDOW.foo` continue to work unmodified.
 */
export const WINDOW = {
  outerWidth: DEFAULT_OUTER.outerWidth,
  outerHeight: DEFAULT_OUTER.outerHeight,
  frameDepth: DEFAULT_PROFILE_SYSTEM.frameDepth,
  sashDepth: DEFAULT_PROFILE_SYSTEM.sashDepth,
  sashOffsetZ: DEFAULT_PROFILE_SYSTEM.sashOffsetZ,
  frameFaceOutdoor: DEFAULT_PROFILE_SYSTEM.frameFaceOutdoor,
  frameFaceIndoor: DEFAULT_PROFILE_SYSTEM.frameFaceIndoor,
  sashFaceOutdoor: DEFAULT_PROFILE_SYSTEM.sashFaceOutdoor,
  sashFaceIndoor: DEFAULT_PROFILE_SYSTEM.sashFaceIndoor,
  glazingRebate: DEFAULT_PROFILE_SYSTEM.glazingRebate,
  gasketSize: DEFAULT_PROFILE_SYSTEM.gasketSize,
  handleStileInset: DEFAULT_PROFILE_SYSTEM.handleStileInset,
  /** Side length of the faint reference floor plane shown under the window. */
  floorPlaneSize: 3000,
} as const;

export const PROFILE_DEPTH = WINDOW.frameDepth;
export const WINDOW_PROFILE_DEPTH = WINDOW.frameDepth;

/**
 * Sash radial step from outdoor to indoor — equals the frame face delta.
 * Stays a constant for back-compat; both supported systems share the same
 * face values so the number is the same either way.
 */
export const SASH_RADIAL_STEP =
  DEFAULT_PROFILE_SYSTEM.frameFaceOutdoor - DEFAULT_PROFILE_SYSTEM.frameFaceIndoor;

// --- System-aware geometry helpers ---------------------------------------

/**
 * Frame opening as visible from the OUTDOOR side, for an arbitrary system
 * and outer rectangle.
 */
export function frameOpeningOutdoorFor(
  system: ProfileSystem,
  outer: OuterDims,
) {
  return {
    width: outer.outerWidth - 2 * system.frameFaceOutdoor,
    height: outer.outerHeight - 2 * system.frameFaceOutdoor,
  };
}

export function frameOpeningIndoorFor(
  system: ProfileSystem,
  outer: OuterDims,
) {
  return {
    width: outer.outerWidth - 2 * system.frameFaceIndoor,
    height: outer.outerHeight - 2 * system.frameFaceIndoor,
  };
}

export function sashOuterAtOutdoorFor(
  system: ProfileSystem,
  outer: OuterDims,
) {
  return frameOpeningOutdoorFor(system, outer);
}

export function sashOuterAtIndoorFor(
  system: ProfileSystem,
  outer: OuterDims,
) {
  return frameOpeningIndoorFor(system, outer);
}

export function visibleGlassFor(
  system: ProfileSystem,
  outer: OuterDims,
): { width: number; height: number } {
  const fromOutdoor = outer.outerWidth - 2 * (system.frameFaceOutdoor + system.sashFaceOutdoor);
  const fromIndoor = outer.outerWidth - 2 * (system.frameFaceIndoor + system.sashFaceIndoor);
  if (fromOutdoor !== fromIndoor) {
    throw new Error(
      `Visible glass width inconsistent for ${system.system}: outdoor=${fromOutdoor}, indoor=${fromIndoor}`,
    );
  }
  const height = outer.outerHeight - 2 * (system.frameFaceOutdoor + system.sashFaceOutdoor);
  return { width: fromOutdoor, height };
}

export function glassOuterFor(system: ProfileSystem, outer: OuterDims) {
  const v = visibleGlassFor(system, outer);
  return {
    width: v.width + 2 * system.glazingRebate,
    height: v.height + 2 * system.glazingRebate,
    visibleWidth: v.width,
    visibleHeight: v.height,
  };
}

/**
 * IGU centre Z (world coords) — derived from the SASH REBATE FLOOR.
 *
 * Per VEKA SOFTLINE 76 MD (PDF page 1) and the structurally equivalent
 * `generic-76` cross-section: the IGU outdoor face rests on the glazing
 * REBATE FLOOR, an interior shelf in the sash on the OUTDOOR side. The
 * IGU body extends from the rebate floor toward indoors, with the
 * snap-on glazing bead capturing its indoor face.
 *
 * Self-consistent dimensions (sash bottom rail, looking outdoors→indoors):
 *   rebate floor at z = sashOffsetZ + (sashDepth - glazingRebate - IGUthickness)
 *   IGU outdoor face = rebate floor
 *   IGU indoor face = rebate floor + IGUthickness
 *   bead outdoor face = IGU indoor face = sashDepth - glazingRebate from sash outdoor
 *   bead indoor face = sash indoor face plane
 *
 * Numeric (post user spec 2026-05-12 #16; 44 mm IGU, 76 mm sash,
 * 15 mm rebate, sashOffsetZ = 17):
 *   rebate floor inset from sash outdoor = 76 - 15 - 44 = 17 mm
 *   rebate floor world Z = 17 + 17 = 34 mm
 *   IGU spans z = 34..78
 *   bead spans z = 78..93 (= sash indoor face)
 *
 * Replaces the previous "centre the IGU in the sash depth" formula,
 * which gave centre = 53 mm (off by 4 mm vs the rebate-derived 57 mm
 * because the bead and outdoor lip are not equal thickness).
 */
export function iguCenterZFor(
  system: ProfileSystem,
  iguThicknessMm: number,
): number {
  const rebateFloorZ = iguOutdoorFaceZFor(system, iguThicknessMm);
  return rebateFloorZ + iguThicknessMm / 2;
}

/**
 * World-Z of the rebate floor — the surface the IGU outdoor face rests
 * on. See `iguCenterZFor` doc for the derivation.
 */
export function iguOutdoorFaceZFor(
  system: ProfileSystem,
  iguThicknessMm: number,
): number {
  return system.sashOffsetZ + (system.sashDepth - system.glazingRebate - iguThicknessMm);
}

/**
 * Compute the handle's mount position in world coordinates.
 *
 * `hingeSide` controls which stile carries the handle:
 *   - 'right' (DIN-LEFT, default): handle on LEFT stile, hinges on RIGHT.
 *   - 'left'  (DIN-RIGHT, mirrored): handle on RIGHT stile, hinges on LEFT.
 *
 * The handle is always on the OPPOSITE side of the hinges (per Euro
 * tilt-and-turn convention).
 */
export function handleMountPositionFor(
  system: ProfileSystem,
  outer: OuterDims,
  hingeSide: 'right' | 'left' = 'right',
): { x: number; y: number; z: number } {
  const sash = sashOuterAtIndoorFor(system, outer);
  const x =
    hingeSide === 'right'
      ? -sash.width / 2 + system.handleStileInset // handle on LEFT stile
      : +sash.width / 2 - system.handleStileInset; // handle on RIGHT stile
  return {
    x,
    y: 0,
    z: system.sashOffsetZ + system.sashDepth,
  };
}

// --- Back-compat zero-arg helpers (use DEFAULT system + DEFAULT outer) ---

export function frameOpeningOutdoor() {
  return frameOpeningOutdoorFor(DEFAULT_PROFILE_SYSTEM, DEFAULT_OUTER);
}
export function frameOpeningIndoor() {
  return frameOpeningIndoorFor(DEFAULT_PROFILE_SYSTEM, DEFAULT_OUTER);
}
export function frameOpening() {
  return frameOpeningOutdoor();
}
export function sashOuterAtOutdoor() {
  return sashOuterAtOutdoorFor(DEFAULT_PROFILE_SYSTEM, DEFAULT_OUTER);
}
export function sashOuterAtIndoor() {
  return sashOuterAtIndoorFor(DEFAULT_PROFILE_SYSTEM, DEFAULT_OUTER);
}
export function sashOuter() {
  return sashOuterAtIndoor();
}
export function visibleGlass() {
  return visibleGlassFor(DEFAULT_PROFILE_SYSTEM, DEFAULT_OUTER);
}
export function glassOuter() {
  return glassOuterFor(DEFAULT_PROFILE_SYSTEM, DEFAULT_OUTER);
}
/**
 * Default IGU thickness used by the zero-arg back-compat `iguCenterZ()`
 * helper. Mirrors `IGU.totalThicknessMm` from `../glazing/igu` (44 mm =
 * 4-16-4-16-4 build) — duplicated here to avoid a circular dep, with a
 * test in `dimensions.test.ts` asserting the two numbers stay in sync.
 */
export const DEFAULT_IGU_THICKNESS_MM = 44;

export function iguCenterZ() {
  return iguCenterZFor(DEFAULT_PROFILE_SYSTEM, DEFAULT_IGU_THICKNESS_MM);
}
export function handleMountPosition() {
  return handleMountPositionFor(DEFAULT_PROFILE_SYSTEM, DEFAULT_OUTER);
}
