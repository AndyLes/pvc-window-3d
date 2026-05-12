/**
 * Generic 76 mm profile system — the original (pre-VEKA) geometry shipped
 * by this project. Encodes the user-supplied 71/51/38/84/76/15 face values
 * with two coarse internal chambers per profile and a flush 24 mm glazing
 * bead with a 0.5 mm V-groove at the seam.
 *
 * This module is the legacy fallback: real-world projects should prefer
 * `veka-76-md` (the verified VEKA SOFTLINE 76 MD geometry from the
 * manufacturer's technical drawing).
 *
 * Constants formerly lived in `dimensions.ts` + `profile.ts`. Moved here
 * verbatim 2026-05-10 #7 as part of the multi-system refactor.
 */

import * as THREE from 'three';
import type {
  ClassifiedEdge,
  ClassifiedShape,
  FrameGasketSpec,
  GasketCrossSectionId,
  GasketPolygon,
  ProfileSystem,
} from './types';

// --- Numeric spec ---------------------------------------------------------

const FRAME_DEPTH = 76;
const SASH_DEPTH = 76;
const SASH_OFFSET_Z = 15;
const FRAME_FACE_OUTDOOR = 71;
const FRAME_FACE_INDOOR = 38;
const SASH_FACE_OUTDOOR = 51;
const SASH_FACE_INDOOR = 84;
const GLAZING_REBATE = 15;
const GASKET_SIZE = 4;
const HANDLE_STILE_INSET = 42;

const FRAME_INNER_STEP_Z = FRAME_DEPTH / 2;
const SASH_OUTER_STEP_Z = SASH_DEPTH / 2;
const WALL = 2.5;

const FRAME_INDOOR_LIP_DEPTH = 4;
const FRAME_INDOOR_LIP_RECESS = 5;

const SASH_BEAD_FACE = 24;
const SASH_BEAD_DEPTH = GLAZING_REBATE;
const SASH_BEAD_HOOK = 3;
const SASH_BEAD_HOOK_RISE = 3;
const SASH_VGROOVE = 0.5;
const REBATE_FACE_Y = SASH_BEAD_FACE;

// --- Frame cross-section --------------------------------------------------

function makeFrameShape(): ClassifiedShape {
  const D = FRAME_DEPTH;
  const Fo = FRAME_FACE_OUTDOOR;
  const Fi = FRAME_FACE_INDOOR;
  const Sz = FRAME_INNER_STEP_Z;
  const lipD = FRAME_INDOOR_LIP_DEPTH;
  const lipR = FRAME_INDOOR_LIP_RECESS;

  const start = { x: 0, y: Fo };
  const edges: ClassifiedEdge[] = [
    { to: { x: 0, y: 0 }, class: 'outdoor' },
    { to: { x: D, y: 0 }, class: 'outdoor' },
    { to: { x: D, y: Fi }, class: 'indoor' },
    { to: { x: Sz + lipD, y: Fi }, class: 'indoor' },
    { to: { x: Sz + lipD, y: Fo - lipR }, class: 'indoor' },
    { to: { x: Sz, y: Fo - lipR }, class: 'indoor' },
    { to: { x: Sz, y: Fo }, class: 'indoor' },
    { to: { x: 0, y: Fo }, class: 'outdoor' },
  ];

  const s = new THREE.Shape();
  s.moveTo(start.x, start.y);
  for (const e of edges) s.lineTo(e.to.x, e.to.y);

  // Two internal chambers (main + indoor secondary).
  const mainHole = new THREE.Path();
  mainHole.moveTo(WALL, WALL);
  mainHole.lineTo(Sz - WALL, WALL);
  mainHole.lineTo(Sz - WALL, Fo - WALL);
  mainHole.lineTo(WALL, Fo - WALL);
  mainHole.lineTo(WALL, WALL);
  s.holes.push(mainHole);

  const indoorHole = new THREE.Path();
  const ih_x0 = Sz + lipD + WALL;
  const ih_x1 = D - WALL;
  const ih_y0 = WALL;
  const ih_y1 = Fi - WALL;
  if (ih_x1 - ih_x0 > 4 && ih_y1 - ih_y0 > 4) {
    indoorHole.moveTo(ih_x0, ih_y0);
    indoorHole.lineTo(ih_x1, ih_y0);
    indoorHole.lineTo(ih_x1, ih_y1);
    indoorHole.lineTo(ih_x0, ih_y1);
    indoorHole.lineTo(ih_x0, ih_y0);
    s.holes.push(indoorHole);
  }

  return { shape: s, start, edges };
}

// --- Sash cross-section ---------------------------------------------------

function makeSashShape(): ClassifiedShape {
  const D = SASH_DEPTH;
  const So = SASH_FACE_OUTDOOR;
  const Si = SASH_FACE_INDOOR;
  const stepZ = SASH_OUTER_STEP_Z;
  const rebateZ = D - GLAZING_REBATE;
  const ry = REBATE_FACE_Y;
  // V-groove on the bead seam removed per user spec 2026-05-11 #12 —
  // bead butts flush against the sash structural body. Constant retained
  // for back-compat with PROFILE_BEAD.vGroove export.
  void SASH_VGROOVE;

  const start = { x: 0, y: 0 };
  const edges: ClassifiedEdge[] = [
    { to: { x: 0, y: So }, class: 'outdoor' },
    { to: { x: stepZ, y: So }, class: 'outdoor' },
    { to: { x: stepZ, y: Si }, class: 'indoor' },
    { to: { x: D, y: Si }, class: 'indoor' },
    { to: { x: D, y: ry }, class: 'indoor' },
    { to: { x: rebateZ, y: ry }, class: 'indoor' },
    { to: { x: rebateZ, y: 0 }, class: 'indoor' },
    { to: { x: 0, y: 0 }, class: 'outdoor' },
  ];

  const s = new THREE.Shape();
  s.moveTo(start.x, start.y);
  for (const e of edges) s.lineTo(e.to.x, e.to.y);

  const mainHole = new THREE.Path();
  const mh_x0 = WALL;
  const mh_x1 = rebateZ - WALL;
  const mh_y0 = ry + WALL;
  const mh_y1 = So - WALL;
  if (mh_x1 - mh_x0 > 4 && mh_y1 - mh_y0 > 4) {
    mainHole.moveTo(mh_x0, mh_y0);
    mainHole.lineTo(mh_x1, mh_y0);
    mainHole.lineTo(mh_x1, mh_y1);
    mainHole.lineTo(mh_x0, mh_y1);
    mainHole.lineTo(mh_x0, mh_y0);
    s.holes.push(mainHole);
  }

  const indoorHole = new THREE.Path();
  const ih_x0 = stepZ + WALL;
  const ih_x1 = D - WALL;
  const ih_y0 = So + WALL;
  const ih_y1 = Si - WALL;
  if (ih_x1 - ih_x0 > 4 && ih_y1 - ih_y0 > 4) {
    indoorHole.moveTo(ih_x0, ih_y0);
    indoorHole.lineTo(ih_x1, ih_y0);
    indoorHole.lineTo(ih_x1, ih_y1);
    indoorHole.lineTo(ih_x0, ih_y1);
    indoorHole.lineTo(ih_x0, ih_y0);
    s.holes.push(indoorHole);
  }

  const lowerHole = new THREE.Path();
  const lh_x0 = WALL;
  const lh_x1 = rebateZ - WALL;
  const lh_y0 = WALL;
  const lh_y1 = ry - WALL;
  if (lh_x1 - lh_x0 > 4 && lh_y1 - lh_y0 > 4) {
    lowerHole.moveTo(lh_x0, lh_y0);
    lowerHole.lineTo(lh_x1, lh_y0);
    lowerHole.lineTo(lh_x1, lh_y1);
    lowerHole.lineTo(lh_x0, lh_y1);
    lowerHole.lineTo(lh_x0, lh_y0);
    s.holes.push(lowerHole);
  }

  return { shape: s, start, edges };
}

// --- Bead cross-section ---------------------------------------------------

function makeBeadShape(): ClassifiedShape {
  const Bf = SASH_BEAD_FACE;
  const Bd = SASH_BEAD_DEPTH;
  const Bh = SASH_BEAD_HOOK;
  const Br = SASH_BEAD_HOOK_RISE;
  // V-groove constant retained for back-compat with PROFILE_BEAD export,
  // but the bead outline no longer includes the chamfer per user spec
  // 2026-05-11 #12 (bead butts flush against sash).
  void SASH_VGROOVE;

  const start = { x: 0, y: 0 };
  const edges: ClassifiedEdge[] = [
    { to: { x: 0, y: Bh }, class: 'indoor' },
    { to: { x: Bh, y: Bh }, class: 'indoor' },
    { to: { x: Bh, y: Bh + Br }, class: 'indoor' },
    { to: { x: 0, y: Bh + Br }, class: 'indoor' },
    { to: { x: 0, y: Bf }, class: 'indoor' },
    { to: { x: Bd, y: Bf }, class: 'indoor' },
    { to: { x: Bd, y: 0 }, class: 'indoor' },
    { to: { x: 0, y: 0 }, class: 'indoor' },
  ];

  const s = new THREE.Shape();
  s.moveTo(start.x, start.y);
  for (const e of edges) s.lineTo(e.to.x, e.to.y);

  return { shape: s, start, edges };
}

// --- Synthetic gasket cross-section ---------------------------------------

/**
 * Generic stem-and-bulb teardrop cross-section, used as a fallback when
 * no real-world manufacturer spec is available. Polygon is in gasket-
 * local mm: dovetail anchor at origin, bulb extends in +Y. Generated
 * at module init (12-segment semicircle = 14 verts).
 */
function buildSyntheticGasketPolygon(): GasketPolygon {
  const STEM_W = 1.2;
  const STEM_H = 7.0;
  const BULB_R = 1.75;
  const SEGMENTS = 12;
  const pts: Array<readonly [number, number]> = [];
  // Start at base-right, go CCW around stem then bulb then back to base-left.
  pts.push([+STEM_W / 2, 0]);
  pts.push([+STEM_W / 2, STEM_H]);
  pts.push([+BULB_R, STEM_H]);
  for (let i = 1; i <= SEGMENTS; i++) {
    const t = (i / SEGMENTS) * Math.PI;
    const x = BULB_R * Math.cos(t);
    const y = STEM_H + BULB_R + BULB_R * Math.sin(t);
    pts.push([+x.toFixed(3), +y.toFixed(3)]);
  }
  pts.push([-STEM_W / 2, STEM_H]);
  pts.push([-STEM_W / 2, 0]);
  pts.push(pts[0]); // close
  return pts;
}

const GENERIC_GASKET_POLYGON = buildSyntheticGasketPolygon();

const GENERIC_GASKET_CROSS_SECTIONS: Readonly<
  Record<GasketCrossSectionId, GasketPolygon>
> = {
  outer_frame: GENERIC_GASKET_POLYGON,
  middle_frame: GENERIC_GASKET_POLYGON,
  outer_sash: GENERIC_GASKET_POLYGON,
  inner_sash: GENERIC_GASKET_POLYGON,
  glazing_bead: GENERIC_GASKET_POLYGON,
};

// --- Export ---------------------------------------------------------------

export const GENERIC_76: ProfileSystem = {
  system: 'generic-76',
  displayName: 'Generic 76 mm',

  frameDepth: FRAME_DEPTH,
  sashDepth: SASH_DEPTH,
  sashOffsetZ: SASH_OFFSET_Z,
  /**
   * Generic-76 keeps the legacy zero radial offset — only the verified
   * VEKA system uses the -5 mm sash expansion (per user spec
   * 2026-05-12 #16).
   */
  sashRadialOffset: 0,

  frameFaceOutdoor: FRAME_FACE_OUTDOOR,
  frameFaceIndoor: FRAME_FACE_INDOOR,
  sashFaceOutdoor: SASH_FACE_OUTDOOR,
  sashFaceIndoor: SASH_FACE_INDOOR,
  glazingRebate: GLAZING_REBATE,

  beadFace: SASH_BEAD_FACE,
  beadDepth: SASH_BEAD_DEPTH,
  /**
   * Generic-76 keeps the legacy bead flush with the sash inner perim
   * (no inward overrun). Only the VEKA-76-MD system bumps this to 5 mm
   * per user spec 2026-05-12 #17.
   */
  beadRadialOverrun: 0,
  beadZOffsetWithinSash: SASH_DEPTH - SASH_BEAD_DEPTH,

  gasketSize: GASKET_SIZE,
  handleStileInset: HANDLE_STILE_INSET,

  makeFrameShape,
  makeSashShape,
  makeBeadShape,

  // Legacy generic-76: a single combined frame–sash gasket positioned on
  // the frame's inner step (mid-depth). Matches the pre-2026-05-11
  // single-gasket renderer behaviour.
  frameGaskets: [
    {
      id: 'frame-sash-legacy',
      anchorXZ: [FRAME_DEPTH / 2, FRAME_FACE_OUTDOOR],
      lipDirection: [0, 1],
      profileType: 'frame-sash-legacy',
    },
  ] satisfies readonly FrameGasketSpec[],

  // Legacy generic-76 has no sash-side gaskets (the third VEKA-MD seal
  // is system-specific). Empty so the type contract is satisfied.
  sashGaskets: [],

  gasketCrossSections: GENERIC_GASKET_CROSS_SECTIONS,
};
