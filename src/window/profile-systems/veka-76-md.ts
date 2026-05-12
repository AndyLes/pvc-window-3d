/**
 * VEKA SOFTLINE 76 MD profile system.
 *
 * The frame, sash, and glazing-bead cross-section outlines are EXTRACTED
 * directly from the manufacturer's official technical drawing
 * (`C:\Users\andre\Downloads\veka 76 MD.pdf`) by `scripts/extract-veka-
 * outlines.py`. The script renders only the heavy black profile strokes
 * onto a 300 DPI canvas (filtering out grey dimension lines, hatching,
 * and text annotations), then runs `cv2.findContours` to recover the
 * profile silhouettes as ordered polylines.
 *
 * The two largest closed contours are identified as the FRAME (lower) and
 * SASH (upper) cross-sections; their immediate child contours (per
 * `RETR_CCOMP` hierarchy) become CHAMBERS (modelled as `holes` on the
 * THREE.Shape). A small (~13 × 31 mm) outline adjacent to the rebate is
 * the snap-on glazing BEAD.
 *
 * Vertex counts (post 0.4 mm collinear-simplification):
 *   - Frame outline:   ~80 verts, 9 chambers (sub-2 mm² noise dropped)
 *   - Sash  outline:   ~70 verts, 8 chambers
 *   - Bead  outline:   ~18 verts
 *
 * Coordinate convention: profile-local mm.
 *   +X = depth toward indoors (0..76 for both frame and sash)
 *   +Y = radial / face direction (0..71 frame; 0..84 sash)
 * Origin = outdoor-outer corner of the profile.
 *
 * Edge classification (used by the bicolor multi-material extruder):
 *   - 'outdoor' = the OUTDOOR FACE STRIP (segments where x ≈ 0 throughout)
 *                 PLUS the OUTER PERIMETER WALL (segments where y ≈ 0)
 *   - 'indoor'  = everything else (rebate floor, bead seam, indoor face,
 *                 chamber walls, miter end-caps).
 *
 * The numeric spec (`VEKA_76_MD_DEPTHS`, `VEKA_76_MD_FACES`, etc.) is
 * still sourced from `../veka76md-spec.ts` so the front-elevation face
 * widths used by `dimensions.ts` stay decoupled from the cross-section
 * geometry.
 */

import * as THREE from 'three';
import type {
  ClassifiedEdge,
  ClassifiedShape,
  FrameGasketSpec,
  ProfileSystem,
  SashGasketSpec,
} from './types';
import {
  VEKA_76_MD_BEAD,
  VEKA_76_MD_CHAMBERS,
  VEKA_76_MD_DEPTHS,
  VEKA_76_MD_FACES,
  VEKA_76_MD_STEEL,
} from '../veka76md-spec';
import {
  FRAME_OUTLINE,
  FRAME_CHAMBERS,
  SASH_OUTLINE,
  SASH_CHAMBERS,
  BEAD_OUTLINE,
  FRAME_GASKET_OUTER,
  FRAME_GASKET_MIDDLE,
  SASH_GASKET_INNER,
  SASH_GASKET_OUTER,
  GASKET_CROSS_SECTIONS,
  type Pt,
} from './veka-76-md.outlines';

const FRAME_DEPTH = VEKA_76_MD_DEPTHS.frameDepth;
const SASH_DEPTH = VEKA_76_MD_DEPTHS.sashDepth;
const SASH_OFFSET_Z = VEKA_76_MD_DEPTHS.sashOffsetZ;
const SASH_RADIAL_OFFSET = VEKA_76_MD_DEPTHS.sashRadialOffset;
const GLAZING_REBATE = VEKA_76_MD_DEPTHS.glazingRebate;

const FRAME_FACE_OUTDOOR = VEKA_76_MD_FACES.frameFaceOutdoor;
const FRAME_FACE_INDOOR = VEKA_76_MD_FACES.frameFaceIndoor;
const SASH_FACE_OUTDOOR = VEKA_76_MD_FACES.sashFaceOutdoor;
const SASH_FACE_INDOOR = VEKA_76_MD_FACES.sashFaceIndoor;

const SASH_BEAD_FACE = VEKA_76_MD_BEAD.face;
const SASH_BEAD_DEPTH = VEKA_76_MD_BEAD.depth;

/** 2D point in profile-local (mm) coordinates. */
export interface ProfilePoint {
  readonly x: number;
  readonly y: number;
}

/** Convert a `[x, y]` tuple to a `ProfilePoint` for callers that want it. */
function toPP(p: Pt): ProfilePoint {
  return { x: p[0], y: p[1] };
}

// ====================================================================
//   Indoor-face flatten (per user spec 2026-05-11 #13)
// ====================================================================

/**
 * The PDF contour-trace produces sub-millimetre zigzag along the indoor
 * face strip (vertices oscillate between e.g. x=75.83, 75.48, 75.91, 76.0
 * etc. instead of a clean x = 76 line). At the rendered scale this
 * shows up as a perceptible jagged silhouette on the indoor face.
 *
 * `flattenIndoorFace` walks an outline once and snaps every vertex
 * that lies within `tol` mm of the canonical indoor face plane
 * (x = `indoorX`) to exactly `indoorX`. The same is applied to the
 * outdoor face plane (x = 0, snapped via `tol`) so both perimeter
 * faces read as straight lines.
 *
 * Returns a NEW polyline; original input untouched. Vertex count is
 * preserved (no merging) so chamber-aligned chamber walls stay
 * connected in the right places. The number of distinct Y values on
 * the indoor face strip stays the same; the number of distinct X
 * values collapses to exactly 1 (the canonical indoor X plane).
 */
export function flattenIndoorFace(
  outline: readonly Pt[],
  indoorX: number,
  tol = 1.5,
): readonly Pt[] {
  return outline.map(([x, y]) => {
    const onIndoor = Math.abs(x - indoorX) <= tol;
    const onOutdoor = Math.abs(x) <= tol;
    return [
      onIndoor ? indoorX : onOutdoor ? 0 : x,
      y,
    ] as Pt;
  });
}

/**
 * Count how many distinct X values appear along the canonical indoor
 * face strip of an outline (vertices within `tol` mm of `indoorX`).
 * Used by the test that confirms the indoor face is now a single
 * straight line (count must equal 1 post-flatten).
 */
export function countDistinctIndoorXValues(
  outline: readonly Pt[],
  indoorX: number,
  tol = 1.5,
): number {
  const xs = outline
    .filter(([x]) => Math.abs(x - indoorX) <= tol)
    .map(([x]) => x);
  return new Set(xs).size;
}

const SASH_FLAT_INDOOR_X = SASH_DEPTH; // 76
const FRAME_FLAT_INDOOR_X = FRAME_DEPTH; // 76

const FRAME_OUTLINE_FLAT: readonly Pt[] = flattenIndoorFace(
  FRAME_OUTLINE,
  FRAME_FLAT_INDOOR_X,
);
const SASH_OUTLINE_FLAT: readonly Pt[] = flattenIndoorFace(
  SASH_OUTLINE,
  SASH_FLAT_INDOOR_X,
);

// Bead's indoor face is at x = beadDepth in the NORMALISED bead outline.
// We flatten in normalised space inside makeBeadShape() (after normalisation)
// so the snap target is always the spec beadDepth — see normalisedBeadOutline().

// Re-export the extracted outlines under semantic names so external
// consumers (tests, doc tooling) can read them.
// Use the FLATTENED variants — sub-mm zigzag on the indoor face was
// fixed per user spec 2026-05-11 #13.
export const VEKA_FRAME_OUTLINE: readonly ProfilePoint[] = FRAME_OUTLINE_FLAT.map(toPP);
export const VEKA_FRAME_CHAMBERS: readonly (readonly ProfilePoint[])[] = FRAME_CHAMBERS.map((c) =>
  c.map(toPP),
);
export const VEKA_SASH_OUTLINE: readonly ProfilePoint[] = SASH_OUTLINE_FLAT.map(toPP);
export const VEKA_SASH_CHAMBERS: readonly (readonly ProfilePoint[])[] = SASH_CHAMBERS.map((c) =>
  c.map(toPP),
);
export const VEKA_BEAD_OUTLINE: readonly ProfilePoint[] = BEAD_OUTLINE.map(toPP);

// ====================================================================
//   Frame gasket dovetail positions (extracted from PDF outline)
// ====================================================================

/**
 * One frame gasket — a TPE bulb seal anchored in a dovetail groove on the
 * frame profile, perpendicular to the rebate floor.
 *
 * Coordinate convention is profile-local mm (matches the outline data):
 *   - `anchorXZ`: 2D position of the dovetail groove on the frame
 *     cross-section. `x` = depth (0..76, +X = indoors); `y` = radial
 *     (0..71, +Y = sash-rebate side). The bulb of the gasket extends
 *     from this anchor point in the +Y direction (perpendicular to the
 *     rebate floor) and compresses against the SASH when closed.
 *   - `lipDirection`: the unit vector (in profile-local 2D) pointing
 *     outward from the anchor toward the bulb's free end.
 *   - `profileType`: `'rain'` (outer Anschlagdichtung) or
 *     `'middle'` (Mitteldichtung / MD seal).
 *
 * Numeric values are auto-detected by `scripts/extract-veka-outlines.py`
 * from the PDF outline; exported as `FRAME_GASKET_OUTER` /
 * `FRAME_GASKET_MIDDLE` in the auto-generated outlines module.
 */
/**
 * The two frame-side gaskets of the VEKA SOFTLINE 76 MD profile.
 * - OUTER (rain) seal at the outdoor end of the rebate floor (rises
 *   perpendicular to the floor, compresses against the SASH OUTDOOR
 *   FACE when the window is closed).
 * - MIDDLE (MD = "Mittlere Dichtung") seal at the indoor end of the
 *   rebate floor (compresses against the SASH OUTER PERIMETER WALL).
 *
 * The third gasket of the system (the IGU glazing seal) lives on the
 * BEAD, not on the frame — see `Gaskets.tsx`.
 */
export const VEKA_FRAME_GASKETS: readonly FrameGasketSpec[] = [
  {
    id: 'outer-rain',
    anchorXZ: [FRAME_GASKET_OUTER.x, FRAME_GASKET_OUTER.y],
    lipDirection: [0, 1], // bulb extends in +Y (toward sash)
    profileType: 'rain',
    crossSectionId: 'outer_frame',
  },
  {
    id: 'middle-md',
    anchorXZ: [FRAME_GASKET_MIDDLE.x, FRAME_GASKET_MIDDLE.y],
    lipDirection: [0, 1],
    profileType: 'middle',
    crossSectionId: 'middle_frame',
  },
] as const;

/**
 * The TWO sash-side gaskets of the VEKA SOFTLINE 76 MD profile (per user
 * 2026-05-12 #14). Both anchored in V-notch dovetails on the sash's
 * outer perimeter / step walls. The bulbs extend in -Y (profile-local)
 * — outward from the sash body into the sash-frame gap — so they
 * compress against the matching frame surfaces when the window is closed.
 *
 *  • INNER (Innendichtung, BLUE) — V-notch on the perim wall near the
 *    INDOOR end of the sash. Bulb compresses against the FRAME's indoor
 *    lip. Anchor: SASH_GASKET_INNER (auto-detected V-notch peak).
 *  • OUTER (Aussendichtung, RED) — V-notch on the perim-step wall near
 *    the OUTDOOR end of the sash. Bulb compresses against the FRAME's
 *    OUTER rebate wall. Anchor: SASH_GASKET_OUTER (auto-detected V-min).
 *
 * Anchor coordinates are read from the SASH outline's V-notch peaks —
 * see SASH_GASKET_INNER + SASH_GASKET_OUTER in `veka-76-md.outlines.ts`.
 */
export const VEKA_SASH_GASKETS: readonly SashGasketSpec[] = [
  {
    id: 'inner-seal',
    anchorXZ: [SASH_GASKET_INNER.x, SASH_GASKET_INNER.y],
    lipDirection: [0, -1], // bulb extends in -Y (toward outer perimeter / sash-frame gap)
    profileType: 'inner-seal',
    crossSectionId: 'inner_sash',
  },
  {
    id: 'outer-seal',
    anchorXZ: [SASH_GASKET_OUTER.x, SASH_GASKET_OUTER.y],
    lipDirection: [0, -1], // bulb extends in -Y (toward outer perimeter / sash-frame gap)
    profileType: 'outer-seal',
    crossSectionId: 'outer_sash',
  },
] as const;

// ====================================================================
//   Edge classification
// ====================================================================

/**
 * The contour-trace polyline alternates between segments along the
 * outdoor face strip (x ≈ 0), the outer perimeter wall (y ≈ 0), the
 * indoor face strip (x ≈ depth), and the various interior shoulders /
 * the rebate notch. We classify each emitted edge by its midpoint:
 *
 *   - midpoint x ≤ 1.5 mm  →  'outdoor' face strip
 *   - midpoint y ≤ 1.5 mm  →  'outdoor' (outer perimeter wall)
 *   - else                 →  'indoor'
 *
 * The 1.5 mm tolerance accounts for the contour expansion from the
 * 1.42 pt stroke width plus 0.4 mm simplification jitter. Anything
 * thicker is genuinely "inside" the profile body.
 */
const OUTDOOR_TOL = 1.5;

function classifyEdge(from: Pt | ProfilePoint, to: Pt | ProfilePoint): 'outdoor' | 'indoor' {
  const fx = Array.isArray(from) ? from[0] : (from as ProfilePoint).x;
  const fy = Array.isArray(from) ? from[1] : (from as ProfilePoint).y;
  const tx = Array.isArray(to) ? to[0] : (to as ProfilePoint).x;
  const ty = Array.isArray(to) ? to[1] : (to as ProfilePoint).y;
  const mx = (fx + tx) / 2;
  const my = (fy + ty) / 2;
  if (mx <= OUTDOOR_TOL) return 'outdoor';
  if (my <= OUTDOOR_TOL) return 'outdoor';
  return 'indoor';
}

// ====================================================================
//   ClassifiedShape builders
// ====================================================================

/** Build a THREE.Path from a closed polyline. */
function pathFromOutline(pts: readonly Pt[]): THREE.Path | null {
  if (pts.length < 3) return null;
  const path = new THREE.Path();
  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    path.lineTo(pts[i][0], pts[i][1]);
  }
  // Close back to start.
  path.lineTo(pts[0][0], pts[0][1]);
  return path;
}

function buildClassifiedShape(
  outline: readonly Pt[],
  chambers: readonly (readonly Pt[])[] = [],
): ClassifiedShape {
  const start = outline[0];
  const edges: ClassifiedEdge[] = [];
  let prev = start;
  for (let i = 1; i < outline.length; i++) {
    const to = outline[i];
    edges.push({
      to: { x: to[0], y: to[1] },
      class: classifyEdge(prev, to),
    });
    prev = to;
  }

  const shape = new THREE.Shape();
  shape.moveTo(start[0], start[1]);
  for (let i = 1; i < outline.length; i++) {
    shape.lineTo(outline[i][0], outline[i][1]);
  }

  for (const chamber of chambers) {
    const path = pathFromOutline(chamber);
    if (path) shape.holes.push(path);
  }

  return { shape, start: { x: start[0], y: start[1] }, edges };
}

function makeFrameShape(): ClassifiedShape {
  // Per user spec 2026-05-11 #13: snap the indoor-face zigzag vertices
  // (sub-mm contour-trace noise) to the canonical x = frameDepth plane.
  return buildClassifiedShape(FRAME_OUTLINE_FLAT, FRAME_CHAMBERS);
}

function makeSashShape(): ClassifiedShape {
  // Per user spec 2026-05-11 #13: same indoor-face flatten as the frame.
  return buildClassifiedShape(SASH_OUTLINE_FLAT, SASH_CHAMBERS);
}

/**
 * Normalise the extracted bead outline so its X (depth) extent matches the
 * spec `beadDepth` and Y (face) extent matches `beadFace`. The raw
 * contour-trace expands the silhouette by ~half a stroke width (~0.7 mm)
 * on each side, which inflates the bbox slightly. Scaling preserves the
 * chamber/hook geometry while keeping the IGU rebate positioning maths in
 * `Sash.tsx` self-consistent (bead indoor face flush with sash indoor
 * face at z = sashOffsetZ + sashDepth).
 *
 * --- 2026-05-11 #12 update: flatten the sash-side V-notch -------------
 * The PDF-traced bead outline carried a V-dip on its sash-facing edge
 * (the 0.5×0.5 mm seam V-groove documented in D11). Per user spec the
 * bead must butt FLUSH against the sash structural body with no visible
 * groove between them. We replace the V-notch vertices in the raw
 * outline with a straight flat edge before the bbox normalisation.
 * ----------------------------------------------------------------------
 */
function flattenedBeadOutline(): readonly Pt[] {
  // Drop any vertex whose Y sits in the V-notch region (raw bead outline
  // y < 4 with x in 3..9 — the extracted V-dip). Replace the V with a
  // straight edge connecting the two surrounding vertices on the
  // sash-facing edge (low-y wall).
  const out: Pt[] = [];
  for (const [x, y] of BEAD_OUTLINE) {
    // Vertices that form the V-notch (raw bead outline coords): the dip
    // hangs below y ≈ 4 mm with x roughly in [3..9]. Skip them; the bead
    // outline traverses the sash-facing edge as a single straight line
    // between the two corners (`[2.59, 6.64]` and `[12.34, 6.12]` in raw
    // outline coords). Suppress every intermediate vertex.
    const inVNotch = y < 5 && x > 2 && x < 10;
    if (!inVNotch) out.push([x, y]);
  }
  return out;
}

function normalisedBeadOutline(): readonly Pt[] {
  const flat = flattenedBeadOutline();
  const xs = flat.map((p) => p[0]);
  const ys = flat.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const sx = SASH_BEAD_DEPTH / Math.max(1e-6, maxX - minX);
  const sy = SASH_BEAD_FACE / Math.max(1e-6, maxY - minY);
  // ---- 2026-05-12 bead orientation (post-corner-miter fix) --------------
  // The raw PDF-extracted bead outline has its HOOK feature at LOW y
  // (vertices around y=0..6 in raw coords) and its visible chamfered face
  // at HIGH y (vertices around y=23..30). We KEEP the raw orientation
  // here — y=0 = hook (outer perim of bead loop), y=beadFace = chamfered
  // face (inner perim toward glass).
  //
  // Sash.tsx places each bead bar with its origin at the OUTER corner of
  // the bead loop (where adjacent bars' hook edges meet) and uses
  // POSITIVE radial axes (Y for bottom, X for left, etc.). This matches
  // the FRAME bar pattern: profile y=0 lives at the outer-perim corner,
  // profile y=beadFace lives at the inner-perim corner. The 45° miter
  // cut produced by `extrudeMiteredBar` then bisects the corner from
  // outer-perim point to inner-perim point — adjacent bars share the
  // ENTIRE diagonal face (not just the corner endpoint), so they butt
  // flush with no gap.
  //
  // Pre-fix: the bead was Y-flipped here (y=0 = chamfered face) and
  // Sash.tsx used Yn/Xn axes at origin = INNER corner. That put the
  // bar bodies in opposite quadrants of the inner corner with no
  // overlap → adjacent miter faces extended into empty space → visible
  // gap between bead bars. See `scripts/render-bead-corner-detail.py`
  // for the diagnostic visualisation that surfaced this.
  const scaled: Pt[] = flat.map(([x, y]) => [
    +(((x - minX) * sx).toFixed(3)),
    +(((y - minY) * sy).toFixed(3)),
  ] as Pt);
  // Per user spec 2026-05-11 #13: flatten the indoor-face zigzag of
  // the bead too — snap any vertex within 1.5 mm of x = beadDepth to
  // exactly beadDepth (and same for x = 0 outdoor face). Sub-mm
  // post-normalisation jitter would otherwise show as a jagged
  // silhouette where the bead meets the sash indoor face.
  return flattenIndoorFace(scaled, SASH_BEAD_DEPTH);
}

function makeBeadShape(): ClassifiedShape {
  const norm = normalisedBeadOutline();
  // Bead is fully indoor-classified — it lives in the rebate, not on the
  // outer perimeter.
  const start = norm[0];
  const edges: ClassifiedEdge[] = [];
  for (let i = 1; i < norm.length; i++) {
    const to = norm[i];
    edges.push({ to: { x: to[0], y: to[1] }, class: 'indoor' });
  }
  const shape = new THREE.Shape();
  shape.moveTo(start[0], start[1]);
  for (let i = 1; i < norm.length; i++) {
    shape.lineTo(norm[i][0], norm[i][1]);
  }
  return { shape, start: { x: start[0], y: start[1] }, edges };
}

// --- Module-level integrity check (touch chamber + steel constants) ------
void VEKA_76_MD_CHAMBERS;
void VEKA_76_MD_STEEL;
void FRAME_FACE_OUTDOOR;
void FRAME_FACE_INDOOR;
void SASH_FACE_OUTDOOR;
void SASH_FACE_INDOOR;

// --- Compatibility: glazing-rebate floor (used for IGU positioning) -------

/**
 * Profile-local Z (= world Z minus sashOffsetZ) of the rebate FLOOR for
 * a default 44 mm IGU build. The actual position is now computed by
 * `iguOutdoorFaceZFor(system, iguThicknessMm)` so it stays correct for
 * any IGU thickness; this constant is kept for tests + back-compat.
 */
export const VEKA_REBATE_FLOOR_Z = SASH_DEPTH - GLAZING_REBATE - 44;

// --- Export ---------------------------------------------------------------

export const VEKA_76_MD: ProfileSystem = {
  system: 'veka-76-md',
  displayName: 'VEKA SOFTLINE 76 MD',

  frameDepth: FRAME_DEPTH,
  sashDepth: SASH_DEPTH,
  sashOffsetZ: SASH_OFFSET_Z,
  sashRadialOffset: SASH_RADIAL_OFFSET,

  frameFaceOutdoor: FRAME_FACE_OUTDOOR,
  frameFaceIndoor: FRAME_FACE_INDOOR,
  sashFaceOutdoor: SASH_FACE_OUTDOOR,
  sashFaceIndoor: SASH_FACE_INDOOR,
  glazingRebate: GLAZING_REBATE,

  beadFace: SASH_BEAD_FACE,
  beadDepth: SASH_BEAD_DEPTH,
  beadRadialOverrun: VEKA_76_MD_BEAD.radialOverrun,
  beadZOffsetWithinSash: SASH_DEPTH - SASH_BEAD_DEPTH,

  // 5 mm bulb seal vs the legacy 4 mm — matches VEKA's published gasket size.
  gasketSize: 5,
  // Handle inset centred on the 84 mm visible indoor sash stile.
  handleStileInset: 42,

  makeFrameShape,
  makeSashShape,
  makeBeadShape,

  frameGaskets: VEKA_FRAME_GASKETS,
  sashGaskets: VEKA_SASH_GASKETS,

  gasketCrossSections: GASKET_CROSS_SECTIONS,
};
