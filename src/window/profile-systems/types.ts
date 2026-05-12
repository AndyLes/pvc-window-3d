/**
 * Common interface shared by every PVC profile system the project supports.
 *
 * A "profile system" bundles the cross-section dimensions, the cross-section
 * `THREE.Shape` builders for the frame/sash/glazing-bead, and a few
 * system-specific tuning constants. Components consume the active system
 * via `ProfileSystemContext` (defaulting to `veka-76-md`).
 */

import type * as THREE from 'three';

/**
 * Per-edge classification used by the bicolor multi-material extruder.
 * Mirrored from `materials.ts` to avoid a circular import.
 */
export type EdgeClass = 'outdoor' | 'indoor';

export interface ClassifiedEdge {
  to: { x: number; y: number };
  class: EdgeClass;
}

export interface ClassifiedShape {
  shape: THREE.Shape;
  start: { x: number; y: number };
  edges: ClassifiedEdge[];
}

/** Raw numeric constants for a profile system (dimensions in mm). */
export interface ProfileSystemSpec {
  /** Stable identifier — also the leva selector value. */
  readonly system: 'generic-76' | 'veka-76-md';
  /** Human-readable name (used in UI labels, screenshots, headers). */
  readonly displayName: string;

  // --- Cross-section depth (Z) -------------------------------------------
  readonly frameDepth: number;
  readonly sashDepth: number;
  /** Sash recess from frame outdoor face, world-Z. */
  readonly sashOffsetZ: number;
  /**
   * Sash RADIAL offset (mm) — displacement of the sash perim INWARD
   * from the canonical "flush with frame indoor opening" position.
   *
   * Negative value moves the sash perim OUTWARD (toward frame outer
   * perim); positive moves it INWARD (toward sash centre). Per user
   * spec 2026-05-12 #16, VEKA 76 MD uses -5 mm so the sash's visible
   * outline grows 10 mm radially over the previous iteration.
   *
   * Defaults to 0 for systems that don't specify (preserves the
   * pre-#16 sash placement for back-compat).
   */
  readonly sashRadialOffset: number;

  // --- Visible front-elevation face widths -------------------------------
  readonly frameFaceOutdoor: number;
  readonly frameFaceIndoor: number;
  readonly sashFaceOutdoor: number;
  readonly sashFaceIndoor: number;

  /** Bite of the IGU edge into the sash glazing-rebate notch. */
  readonly glazingRebate: number;

  // --- Bead visible face / depth (read by Sash.tsx) ----------------------
  /** Visible face width of the snap-on glazing bead (Y in cross-section). */
  readonly beadFace: number;
  /** Depth of the bead extrusion (X in cross-section). Equal to glazingRebate. */
  readonly beadDepth: number;

  /**
   * How far (mm) the bead's INNER face overruns past the sash inner
   * perim into the visible glass area. Per user spec 2026-05-12 #17:
   * VEKA bead grew from 24 → 29 mm radially; the extra 5 mm extends
   * inward (toward glass centre) while the outer edge stays anchored
   * at the rebate floor. Defaults to 0 for systems where the bead is
   * flush with the sash inner perim.
   *
   * Read by `Sash.tsx` to compute `beadInsetY = sashFaceIndoor +
   * beadRadialOverrun` so the bead matrix places the inner edge that
   * many mm closer to the glass centre.
   */
  readonly beadRadialOverrun: number;

  /** Z offset of bead origin within the sash-local frame. */
  readonly beadZOffsetWithinSash: number;

  // --- Gasket sizes -------------------------------------------------------
  /** Cross-section side of each EPDM gasket bead (square approximation). */
  readonly gasketSize: number;

  // --- Hardware -----------------------------------------------------------
  /** Handle stile inset (X from sash left edge to handle spindle). */
  readonly handleStileInset: number;
}

/**
 * One frame-side gasket — used by `Gaskets.tsx` to render perimeter loops.
 * `anchorXZ` is in profile-local mm (x = depth toward indoors, y = radial
 * with y=0 = outer perimeter, y_max = sash-rebate side). The bulb sits
 * on top of the anchor point in the `lipDirection` direction.
 */
export interface FrameGasketSpec {
  readonly id: string;
  /** Profile-local 2D anchor point [x_depth, y_radial] in mm. */
  readonly anchorXZ: readonly [number, number];
  /** Unit vector (profile-local) pointing from anchor toward the bulb. */
  readonly lipDirection: readonly [number, number];
  readonly profileType: 'rain' | 'middle' | 'frame-sash-legacy';
  /**
   * Which gasket-cross-section polygon to use (from
   * `ProfileSystem.gasketCrossSections`). Defaults to a sensible
   * choice per profileType when omitted.
   */
  readonly crossSectionId?: GasketCrossSectionId;
}

/**
 * One sash-side gasket — a TPE bulb seal anchored in a dovetail groove on
 * the SASH profile, perpendicular to the sash outer-perimeter wall, on the
 * INDOOR half of the sash. Compresses against the FRAME indoor lip when
 * the window is closed.
 *
 * Coordinate convention is profile-local mm (matches the SASH outline data
 * post the 2026-05-11 #10 Y-flip):
 *   - `anchorXZ`: 2D position of the dovetail groove on the sash
 *     cross-section. `x` = depth (0..76, +X = indoors); `y` = radial
 *     (0..84 with y=0 at the OUTER PERIMETER side). The bulb extends from
 *     this anchor in the -Y direction (toward outer perimeter, i.e. into
 *     the sash-frame gap) and compresses against the frame's indoor lip.
 *   - `lipDirection`: the unit vector (in profile-local 2D) pointing
 *     outward from the anchor toward the bulb's free end.
 */
export interface SashGasketSpec {
  readonly id: string;
  readonly anchorXZ: readonly [number, number];
  readonly lipDirection: readonly [number, number];
  /**
   * Per the VEKA 76 MD MD-variant:
   *   - 'inner-seal' (BLUE) — sash perimeter dovetail near INDOOR end,
   *     bulb compresses against frame indoor lip.
   *   - 'outer-seal' (RED) — sash perimeter dovetail near OUTDOOR end,
   *     bulb compresses against frame outer rebate wall.
   */
  readonly profileType: 'inner-seal' | 'outer-seal';
  /** Which gasket-cross-section polygon to use. */
  readonly crossSectionId?: GasketCrossSectionId;
}

/**
 * Gasket cross-section identifiers. Each profile system declares a
 * polygon for each of the five canonical gasket positions plus the
 * bead's IGU seal. Polygons are in GASKET-LOCAL mm with the dovetail
 * anchor at (0, 0) and the bulb extending in +Y (outward from the host
 * profile). See `veka-76-md.outlines.ts` → `GASKET_CROSS_SECTIONS`.
 */
export type GasketCrossSectionId =
  | 'outer_frame'
  | 'middle_frame'
  | 'outer_sash'
  | 'inner_sash'
  | 'glazing_bead';

/** Per-gasket polygon — gasket-local mm, closed (last vertex == first). */
export type GasketPolygon = readonly (readonly [number, number])[];

/**
 * The full profile system: spec + shape builders + welded-edge metadata.
 *
 * The shape builders are pure functions of the spec (no React, no state) so
 * they can be invoked from tests and module init alike.
 */
export interface ProfileSystem extends ProfileSystemSpec {
  /** Build the frame cross-section as a `ClassifiedShape`. */
  makeFrameShape(): ClassifiedShape;
  /** Build the sash structural-body cross-section. */
  makeSashShape(): ClassifiedShape;
  /** Build the snap-on glazing bead cross-section. */
  makeBeadShape(): ClassifiedShape;
  /**
   * Frame-side gaskets — gaskets anchored in dovetail grooves on the
   * frame profile. VEKA 76 MD has TWO (outer rain seal +
   * middle/MD seal); generic-76 has ONE (legacy frame–sash centre seal).
   * The IGU glazing seal lives on the BEAD, not the frame.
   */
  readonly frameGaskets: readonly FrameGasketSpec[];
  /**
   * Sash-side gaskets — gaskets anchored on the SASH profile (per the
   * VEKA 76 MD MD-variant, the third gasket is the sash inner seal which
   * presses against the frame's indoor lip). Empty for systems that
   * carry no sash-side gaskets (e.g. generic-76).
   */
  readonly sashGaskets: readonly SashGasketSpec[];

  /**
   * Gasket cross-section polygons keyed by gasket id. Each polygon is
   * in gasket-local mm (dovetail anchor at origin, bulb in +Y). The
   * renderer (`Gaskets.tsx`) extrudes the polygon along the bar
   * perimeter via `extrudeMiteredBar`.
   *
   * VEKA 76 MD supplies all 5 polygons from the manufacturer PDF.
   * Generic-76 supplies a synthetic stem-and-bulb teardrop keyed
   * under every id (no real-world manufacturer spec).
   */
  readonly gasketCrossSections: Readonly<Record<GasketCrossSectionId, GasketPolygon>>;
}
