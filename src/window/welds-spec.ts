/**
 * Numeric / non-component exports from the Welds module.
 *
 * Split out so `Welds.tsx` only exports React components (keeps Vite's
 * react-refresh plugin happy).
 *
 * --- 2026-05-10 #7 refactor -----------------------------------------------
 * `buildFrameWelds` / `buildSashWelds` now take a `(system, outer)`
 * parameter pair so they work for any active profile system. Zero-arg
 * back-compat wrappers (`buildFrameWelds()`, `buildSashWelds()`) delegate
 * to the DEFAULT system + DEFAULT outer for tests.
 * ----------------------------------------------------------------------
 */

import * as THREE from 'three';
import {
  WINDOW,
  DEFAULT_OUTER,
  sashOuterAtIndoorFor,
  type OuterDims,
} from './dimensions';
import { DEFAULT_PROFILE_SYSTEM, type ProfileSystem } from './profile-systems';
import { type EdgeClass } from './materials';

export const WELD_WIDTH = 3;
/**
 * Weld GROOVE depth (mm) — the post-weld cleaning ("Schweißnaht-
 * bearbeitung") leaves a thin V-shaped trough at every miter join.
 * Negative-depth name retained as `WELD_PROUD` for back-compat with
 * the test file, but the value is now the GROOVE depth (the bead box
 * sits BELOW the face plane by this amount, see Welds.tsx).
 */
export const WELD_PROUD = 0.5;
/** Same value, exported under the new name for clarity in new code. */
export const WELD_GROOVE_DEPTH = WELD_PROUD;

/**
 * Geometry constants only — colour is no longer carried here. Welds now
 * inherit the EXACT material of the surrounding profile face (see
 * Welds.tsx + materials.ts::useMaterials), so when bicolor toggles flip
 * the welds follow automatically. The previous `WELD_COLOR` /
 * `WELD_GEOMETRY.color` constants were deleted per user spec
 * 2026-05-11 #13.
 */
export const WELD_GEOMETRY = {
  width: WELD_WIDTH,
  proud: WELD_PROUD,
  grooveDepth: WELD_GROOVE_DEPTH,
} as const;

export interface Weld {
  position: [number, number, number];
  length: number;
  rotation: [number, number, number];
  class: EdgeClass;
}

export function buildCornerFaceWeld(
  corner: THREE.Vector3,
  faceNormal: THREE.Vector3,
  inPlaneU: THREE.Vector3,
  inPlaneV: THREE.Vector3,
  extentU: number,
  extentV: number,
  cls: EdgeClass,
): Weld {
  const inner = new THREE.Vector3()
    .copy(corner)
    .addScaledVector(inPlaneU, extentU)
    .addScaledVector(inPlaneV, extentV);
  // Weld GROOVE: indent the bead INTO the face by WELD_GROOVE_DEPTH/2
  // (the bead box is centred on the face plane minus half its depth, so
  // the visible top of the bead sits FLUSH with the face and the bead
  // body extends inward — looks like a thin shadow line). Was previously
  // PROUD (centre offset OUTWARD) which gave a raised ridge.
  //
  // Per user spec 2026-05-12 #17: the weld groove must stay INSIDE the
  // host bar's silhouette. The bead box's WELD_WIDTH (= 3 mm)
  // perpendicular extent (1.5 mm each side of the diagonal) would
  // otherwise cross the bar's outer edge near the corner. We INSET
  // both ends of the diagonal by WELD_WIDTH/2 mm so the perpendicular
  // edge of the box at each end lands exactly ON the bar's outer edge,
  // never past it. The diagonal length therefore shrinks by WELD_WIDTH.
  const diagonalFull = new THREE.Vector3().subVectors(inner, corner);
  const diagonalLengthFull = diagonalFull.length();
  const dirAlong = diagonalFull.clone().normalize();
  // Inset each end by WELD_WIDTH/2 — the weld box's perpendicular side
  // walls then meet the bar's outer edge at a clean 45° corner. Without
  // this inset the box's PERP extent (3 mm wide) would protrude past
  // the silhouette by WELD_WIDTH/2 = 1.5 mm at each corner end.
  const insetEachEnd = WELD_WIDTH / 2;
  const length = Math.max(0, diagonalLengthFull - 2 * insetEachEnd);
  const startInset = corner
    .clone()
    .addScaledVector(dirAlong, insetEachEnd);
  const endInset = inner
    .clone()
    .addScaledVector(dirAlong, -insetEachEnd);
  const center = new THREE.Vector3()
    .addVectors(startInset, endInset)
    .multiplyScalar(0.5)
    .addScaledVector(faceNormal, -WELD_GROOVE_DEPTH / 2);

  const dirPerp = new THREE.Vector3().crossVectors(faceNormal, dirAlong).normalize();
  const m = new THREE.Matrix4();
  m.makeBasis(dirAlong, dirPerp, faceNormal);
  const e = new THREE.Euler().setFromRotationMatrix(m);

  return {
    position: [center.x, center.y, center.z],
    length,
    rotation: [e.x, e.y, e.z],
    class: cls,
  };
}

export function buildFrameWeldsFor(system: ProfileSystem, outer: OuterDims): Weld[] {
  const W = outer.outerWidth;
  const H = outer.outerHeight;
  const D = system.frameDepth;
  const Fo = system.frameFaceOutdoor;
  const Fi = system.frameFaceIndoor;

  const welds: Weld[] = [];

  const corners = [
    { id: 'BL', x: -W / 2, y: -H / 2 },
    { id: 'BR', x: W / 2, y: -H / 2 },
    { id: 'TL', x: -W / 2, y: H / 2 },
    { id: 'TR', x: W / 2, y: H / 2 },
  ] as const;

  for (const c of corners) {
    const sx = Math.sign(c.x);
    const sy = Math.sign(c.y);

    const inX = new THREE.Vector3(-sx, 0, 0);
    const inY = new THREE.Vector3(0, -sy, 0);
    const inZ = new THREE.Vector3(0, 0, 1);
    const outZ = new THREE.Vector3(0, 0, -1);

    welds.push(
      buildCornerFaceWeld(
        new THREE.Vector3(c.x, c.y, 0),
        outZ,
        inX,
        inY,
        Fo,
        Fo,
        'outdoor',
      ),
    );
    welds.push(
      buildCornerFaceWeld(
        new THREE.Vector3(c.x, c.y, D),
        inZ,
        inX,
        inY,
        Fi,
        Fi,
        'indoor',
      ),
    );
  }

  return welds;
}

export function buildSashWeldsFor(system: ProfileSystem, outer: OuterDims): Weld[] {
  const so = sashOuterAtIndoorFor(system, outer);
  // Per user spec 2026-05-12 #18: the sash bars (in Sash.tsx) use the
  // EXPANDED bbox `SW = so.width - 2*sashRadialOffset` (with VEKA's
  // radialOffset=-5 mm, SW = so.width + 10 mm). The welds were
  // previously positioned at the UN-EXPANDED bbox, so they sat 5 mm
  // INSIDE the actual sash bar's outer edge. From the indoor view,
  // this read as the weld V-groove sitting 5 mm OUTSIDE the visible
  // sash band — protruding past both outdoor and indoor face planes
  // because the bar extends past the weld's anchor corner. Fix:
  // mirror the Sash.tsx expansion so the weld corners coincide with
  // the actual bar corners.
  const radialOff = system.sashRadialOffset;
  const SW = so.width - 2 * radialOff;
  const SH = so.height - 2 * radialOff;
  const D = system.sashDepth;
  const Zo = system.sashOffsetZ;
  const So = system.sashFaceOutdoor;
  const Si = system.sashFaceIndoor;

  const welds: Weld[] = [];

  const corners = [
    { id: 'BL', x: -SW / 2, y: -SH / 2 },
    { id: 'BR', x: SW / 2, y: -SH / 2 },
    { id: 'TL', x: -SW / 2, y: SH / 2 },
    { id: 'TR', x: SW / 2, y: SH / 2 },
  ] as const;

  for (const c of corners) {
    const sx = Math.sign(c.x);
    const sy = Math.sign(c.y);

    const inX = new THREE.Vector3(-sx, 0, 0);
    const inY = new THREE.Vector3(0, -sy, 0);
    const inZ = new THREE.Vector3(0, 0, 1);
    const outZ = new THREE.Vector3(0, 0, -1);

    const outdoorCornerX = c.x - sx * (Si - So);
    const outdoorCornerY = c.y - sy * (Si - So);
    welds.push(
      buildCornerFaceWeld(
        new THREE.Vector3(outdoorCornerX, outdoorCornerY, Zo),
        outZ,
        inX,
        inY,
        So,
        So,
        'outdoor',
      ),
    );
    welds.push(
      buildCornerFaceWeld(
        new THREE.Vector3(c.x, c.y, Zo + D),
        inZ,
        inX,
        inY,
        Si,
        Si,
        'indoor',
      ),
    );
  }

  return welds;
}

// Back-compat zero-arg wrappers (default system + 800x1500 outer).
export function buildFrameWelds(): Weld[] {
  return buildFrameWeldsFor(DEFAULT_PROFILE_SYSTEM, DEFAULT_OUTER);
}
export function buildSashWelds(): Weld[] {
  return buildSashWeldsFor(DEFAULT_PROFILE_SYSTEM, DEFAULT_OUTER);
}

export function countFrameWelds(): number {
  return buildFrameWelds().length;
}
export function countSashWelds(): number {
  return buildSashWelds().length;
}

// Quiet the unused-import lint when nothing in this module references WINDOW
// at runtime (it's only referenced via DEFAULT_OUTER paths). Keeping the
// import silent makes future debugging easier — `WINDOW` shows up on tab-
// complete in this file.
void WINDOW;
