/**
 * PVC profile cross-sections — multi-system facade.
 *
 * --- 2026-05-10 #7 refactor -----------------------------------------------
 * The cross-section builders (`makeFrameShape`, `makeSashShape`,
 * `makeSashBeadShape`) used to live here as monolithic functions. They now
 * live per-system under `./profile-systems/{generic-76,veka-76-md}.ts`.
 *
 * This module retains:
 *   - The `extrudeClassifiedBar()` helper — a generic geometry post-process
 *     that's identical regardless of which profile system supplied the
 *     classified shape.
 *   - Back-compat thin wrappers (`makeFrameShape()` etc.) that delegate to
 *     the DEFAULT system. These are still imported by tests + by the
 *     glazing module.
 *   - Numeric constant exports (`PROFILE_BEAD`, `PROFILE_FRAME_LIP`,
 *     `PROFILE_REBATE`) sourced from the default system.
 *
 * Components rendering a specific window should call `system.makeFrameShape()`
 * via `useProfileSystem()` rather than these wrappers.
 * ----------------------------------------------------------------------
 */

import * as THREE from 'three';
import { DEFAULT_PROFILE_SYSTEM } from './profile-systems';
import { type EdgeClass } from './materials';

// Re-export the classified-shape types so existing imports still resolve.
export type { ClassifiedEdge, ClassifiedShape } from './profile-systems/types';

// --- Default-system cross-section wrappers -------------------------------

/**
 * Build the FRAME cross-section using the DEFAULT profile system.
 * For non-default systems call `system.makeFrameShape()` directly.
 */
export function makeFrameShape() {
  return DEFAULT_PROFILE_SYSTEM.makeFrameShape();
}

export function makeFrameCrossSection(): THREE.Shape {
  return makeFrameShape().shape;
}

export function makeSashShape() {
  return DEFAULT_PROFILE_SYSTEM.makeSashShape();
}

export function makeSashCrossSection(): THREE.Shape {
  return makeSashShape().shape;
}

export function makeSashBeadShape() {
  return DEFAULT_PROFILE_SYSTEM.makeBeadShape();
}

export function makeSashBeadCrossSection(): THREE.Shape {
  return makeSashBeadShape().shape;
}

/** Bead Z-offset within the sash for the default system. */
export function sashBeadZOffset(): number {
  return DEFAULT_PROFILE_SYSTEM.beadZOffsetWithinSash;
}

// --- Back-compat numeric constants (default system) ----------------------

export const PROFILE_BEAD = {
  face: DEFAULT_PROFILE_SYSTEM.beadFace,
  depth: DEFAULT_PROFILE_SYSTEM.beadDepth,
  hook: 3,
  hookRise: 3,
  vGroove: 0.5,
} as const;

export const PROFILE_FRAME_LIP = {
  depth: 4,
  recess: 5,
} as const;

export const PROFILE_REBATE = {
  faceY: DEFAULT_PROFILE_SYSTEM.beadFace,
} as const;

// ------------------------------------------------------------------------
// Multi-material extruded geometry — generic, works for any system
// ------------------------------------------------------------------------

import type { ClassifiedShape } from './profile-systems/types';

export function extrudeClassifiedBar(
  cs: ClassifiedShape,
  length: number,
): THREE.ExtrudeGeometry {
  const STEPS = 1;
  const BEVEL_SEGMENTS = 0;
  const geom = new THREE.ExtrudeGeometry(cs.shape, {
    depth: length,
    bevelEnabled: false,
    curveSegments: 1,
    steps: STEPS,
  });

  geom.clearGroups();
  const totalVerts = geom.attributes.position.count;

  const trisPerEdge = 2 * (STEPS + BEVEL_SEGMENTS * 2);
  const vertsPerEdge = trisPerEdge * 3;

  const extracted = cs.shape.extractPoints(1);
  let contour: THREE.Vector2[] = mergeOverlappingPoints(extracted.shape.slice());
  const holes: THREE.Vector2[][] = extracted.holes.map((h) =>
    mergeOverlappingPoints(h.slice()),
  );
  const isCCW = !THREE.ShapeUtils.isClockWise(contour);
  if (isCCW) {
    contour = contour.slice().reverse();
  }
  for (let i = 0; i < holes.length; i++) {
    if (THREE.ShapeUtils.isClockWise(holes[i])) {
      holes[i] = holes[i].slice().reverse();
    }
  }

  const outerVertexCount = contour.length;
  const holesVertexCount = holes.reduce((acc, h) => acc + h.length, 0);
  const totalSideVerts = (outerVertexCount + holesVertexCount) * vertsPerEdge;
  const sideStart = totalVerts - totalSideVerts;
  if (sideStart < 0) {
    geom.addGroup(0, totalVerts, 0);
    return geom;
  }

  type ForwardEdge = { mid: THREE.Vector2; cls: EdgeClass };
  const forwardEdges: ForwardEdge[] = [];
  let prev = new THREE.Vector2(cs.start.x, cs.start.y);
  for (const e of cs.edges) {
    const next = new THREE.Vector2(e.to.x, e.to.y);
    forwardEdges.push({
      mid: new THREE.Vector2((prev.x + next.x) / 2, (prev.y + next.y) / 2),
      cls: e.class,
    });
    prev = next;
  }

  function classifyEmittedEdge(a: THREE.Vector2, b: THREE.Vector2): EdgeClass {
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    let best = forwardEdges[0];
    let bestD = Infinity;
    for (const fe of forwardEdges) {
      const dx = fe.mid.x - mx;
      const dy = fe.mid.y - my;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = fe;
      }
    }
    return best.cls;
  }

  if (sideStart > 0) geom.addGroup(0, sideStart, 0);

  let runStart = sideStart;
  let runMatIdx = -1;
  let runLength = 0;
  function flushRun() {
    if (runLength > 0 && runMatIdx >= 0) {
      geom.addGroup(runStart, runLength, runMatIdx);
    }
  }
  for (let i = outerVertexCount - 1; i >= 0; i--) {
    const a = contour[i];
    const k = i - 1 < 0 ? outerVertexCount - 1 : i - 1;
    const b = contour[k];
    const cls = classifyEmittedEdge(a, b);
    const matIdx = cls === 'outdoor' ? 1 : 0;
    if (matIdx === runMatIdx) {
      runLength += vertsPerEdge;
    } else {
      flushRun();
      runStart = sideStart + (outerVertexCount - 1 - i) * vertsPerEdge;
      runMatIdx = matIdx;
      runLength = vertsPerEdge;
    }
  }
  flushRun();

  if (holesVertexCount > 0) {
    const holesStart = sideStart + outerVertexCount * vertsPerEdge;
    geom.addGroup(holesStart, holesVertexCount * vertsPerEdge, 0);
  }

  return geom;
}

function mergeOverlappingPoints(points: THREE.Vector2[]): THREE.Vector2[] {
  const THRESHOLD = 1e-10;
  const THRESHOLD_SQ = THRESHOLD * THRESHOLD;
  let prevPos = points[0];
  for (let i = 1; i <= points.length; i++) {
    const currentIndex = i % points.length;
    const currentPos = points[currentIndex];
    const dx = currentPos.x - prevPos.x;
    const dy = currentPos.y - prevPos.y;
    const distSq = dx * dx + dy * dy;
    const scale = Math.max(
      Math.abs(currentPos.x),
      Math.abs(currentPos.y),
      Math.abs(prevPos.x),
      Math.abs(prevPos.y),
    );
    const thresholdSqScaled = THRESHOLD_SQ * scale * scale;
    if (distSq <= thresholdSqScaled) {
      points.splice(currentIndex, 1);
      i--;
      continue;
    }
    prevPos = currentPos;
  }
  return points;
}

export function extrudeBar(shape: THREE.Shape, length: number): THREE.ExtrudeGeometry {
  return new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
    curveSegments: 1,
  });
}

/**
 * Per-triangle plane-clip a non-indexed BufferGeometry in-place. The plane is
 * given as a world-space `THREE.Plane`; vertices on the POSITIVE half-space
 * (signed distance > 0) are kept; negative-half vertices are clipped. Mixed
 * triangles are split at the plane intersection.
 *
 * Preserves the per-triangle material group assignment (each output triangle
 * inherits its source triangle's group). Group offsets / counts are
 * recomputed to match the new triangle count.
 *
 * Used to BAKE the 45° miter cut into the bar geometry — instead of relying
 * on `material.clippingPlanes` (world-space), the miters are now part of the
 * geometry itself and rotate correctly with the parent group during sash
 * animation. (See DECISIONS D5 v3 — 2026-05-11 #11.)
 */
export function clipGeometryByPlane(
  geom: THREE.BufferGeometry,
  plane: THREE.Plane,
): THREE.BufferGeometry {
  // Make sure we're working with a non-indexed geometry — easier to clip
  // when each triangle's three vertices are independent.
  const src = geom.index ? geom.toNonIndexed() : geom;
  const posAttr = src.getAttribute('position') as THREE.BufferAttribute;
  const normalAttr = src.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uvAttr = src.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const triCount = posAttr.count / 3;

  // Inherit the source's material groups, but track which triangles map to
  // which group so we can rebuild groups on the clipped output.
  const triGroup: number[] = new Array(triCount).fill(0);
  if (src.groups && src.groups.length > 0) {
    for (const g of src.groups) {
      const startTri = Math.floor(g.start / 3);
      const triCountG = Math.floor(g.count / 3);
      for (let i = 0; i < triCountG; i++) triGroup[startTri + i] = g.materialIndex ?? 0;
    }
  }

  const outPos: number[] = [];
  const outNormal: number[] = [];
  const outUv: number[] = [];
  const outTriGroup: number[] = [];

  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const uv = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
  const d: number[] = [0, 0, 0];

  function pushVert(p: THREE.Vector3, nrm: THREE.Vector3, u: THREE.Vector2): void {
    outPos.push(p.x, p.y, p.z);
    if (normalAttr) outNormal.push(nrm.x, nrm.y, nrm.z);
    if (uvAttr) outUv.push(u.x, u.y);
  }

  function emitTri(
    a: THREE.Vector3, an: THREE.Vector3, au: THREE.Vector2,
    b: THREE.Vector3, bn: THREE.Vector3, bu: THREE.Vector2,
    c: THREE.Vector3, cn: THREE.Vector3, cu: THREE.Vector2,
    grp: number,
  ): void {
    pushVert(a, an, au);
    pushVert(b, bn, bu);
    pushVert(c, cn, cu);
    outTriGroup.push(grp);
  }

  function lerpV3(a: THREE.Vector3, b: THREE.Vector3, t: number): THREE.Vector3 {
    return new THREE.Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
  }
  function lerpV2(a: THREE.Vector2, b: THREE.Vector2, t: number): THREE.Vector2 {
    return new THREE.Vector2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  }

  for (let t = 0; t < triCount; t++) {
    for (let k = 0; k < 3; k++) {
      const idx = t * 3 + k;
      v[k].set(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
      d[k] = plane.distanceToPoint(v[k]);
      if (normalAttr) n[k].set(normalAttr.getX(idx), normalAttr.getY(idx), normalAttr.getZ(idx));
      if (uvAttr) uv[k].set(uvAttr.getX(idx), uvAttr.getY(idx));
    }
    const inside = [d[0] >= 0, d[1] >= 0, d[2] >= 0];
    const insideCount = (inside[0] ? 1 : 0) + (inside[1] ? 1 : 0) + (inside[2] ? 1 : 0);
    const grp = triGroup[t];
    if (insideCount === 0) continue; // fully clipped
    if (insideCount === 3) {
      emitTri(v[0], n[0], uv[0], v[1], n[1], uv[1], v[2], n[2], uv[2], grp);
      continue;
    }
    // Mixed triangle — clip to the plane.
    // Reorder so [a] is alone on one side and [b, c] on the other.
    let a, b, c;
    let na, nb, nc;
    let uva, uvb, uvc;
    let da, db, dc;
    if (insideCount === 1) {
      // The single inside vertex is "a"; the other two are outside.
      const i = inside[0] ? 0 : inside[1] ? 1 : 2;
      a = v[i]; na = n[i]; uva = uv[i]; da = d[i];
      const j = (i + 1) % 3, k = (i + 2) % 3;
      b = v[j]; nb = n[j]; uvb = uv[j]; db = d[j];
      c = v[k]; nc = n[k]; uvc = uv[k]; dc = d[k];
    } else {
      // 2 inside, 1 outside — single OUT vertex is "a"; b, c are inside.
      const i = !inside[0] ? 0 : !inside[1] ? 1 : 2;
      a = v[i]; na = n[i]; uva = uv[i]; da = d[i];
      const j = (i + 1) % 3, k = (i + 2) % 3;
      b = v[j]; nb = n[j]; uvb = uv[j]; db = d[j];
      c = v[k]; nc = n[k]; uvc = uv[k]; dc = d[k];
    }
    // Compute intersection points along edges a→b and a→c.
    // Plane crossing is at t = da / (da - db).
    const tab = da / (da - db);
    const tac = da / (da - dc);
    const pab = lerpV3(a, b, tab);
    const pac = lerpV3(a, c, tac);
    const nab = lerpV3(na, nb, tab); nab.normalize();
    const nac = lerpV3(na, nc, tac); nac.normalize();
    const uvab = lerpV2(uva, uvb, tab);
    const uvac = lerpV2(uva, uvc, tac);
    if (insideCount === 1) {
      // Keep small triangle (a, pab, pac) — preserve a's winding.
      emitTri(a, na, uva, pab, nab, uvab, pac, nac, uvac, grp);
    } else {
      // Keep quad (b, c, pac, pab) — split into two triangles, preserving
      // CCW winding from the original (a, b, c).
      emitTri(pab, nab, uvab, b, nb, uvb, c, nc, uvc, grp);
      emitTri(pab, nab, uvab, c, nc, uvc, pac, nac, uvac, grp);
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  if (normalAttr) out.setAttribute('normal', new THREE.Float32BufferAttribute(outNormal, 3));
  if (uvAttr) out.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  // Rebuild material groups — runs of consecutive triangles with the same
  // group index get collapsed into one BufferGeometry group.
  if (outTriGroup.length > 0) {
    let runStart = 0;
    let runGroup = outTriGroup[0];
    for (let i = 1; i <= outTriGroup.length; i++) {
      if (i === outTriGroup.length || outTriGroup[i] !== runGroup) {
        out.addGroup(runStart * 3, (i - runStart) * 3, runGroup);
        if (i < outTriGroup.length) {
          runStart = i;
          runGroup = outTriGroup[i];
        }
      }
    }
  }
  return out;
}

/**
 * Extrude a classified bar AND bake the 45° miter cuts into the geometry.
 *
 * Convention: the cross-section is in (x, y) profile-local mm with `y=0`
 * at the OUTER PERIMETER side (frame-facing for the sash, building-exterior
 * for the frame). The bar is extruded along +Z by `length` mm.
 *
 * Two miter planes are baked in:
 *   - LEFT  (z=0): keep half-space `z >= y`  (outward 45°)
 *   - RIGHT (z=L): keep half-space `z <= L - y`
 *
 * The result is a non-indexed `BufferGeometry` with material groups
 * preserved from the source. Because the miters are PART OF the geometry
 * (no runtime clipping planes), the bar can be rotated arbitrarily — the
 * corners always meet cleanly even during sash open/tilt animation.
 *
 * (Replaces the previous `extrudeClassifiedBar` + `material.clippingPlanes`
 * combo for the SASH; FRAME bars use this too for consistency. See
 * DECISIONS D5 v3 — 2026-05-11 #11.)
 */
export function extrudeMiteredBar(
  cs: ClassifiedShape,
  length: number,
): THREE.BufferGeometry {
  let geom: THREE.BufferGeometry = extrudeClassifiedBar(cs, length);
  // LEFT miter: plane normal points toward (+Z, -Y) at 45°, passing
  // through origin. Half-space `z >= y` <=> `z - y >= 0` <=> normal·p >= 0
  // with normal = (0, -1, 1)/sqrt(2), constant = 0.
  const nLeft = new THREE.Vector3(0, -1, 1).normalize();
  const planeLeft = new THREE.Plane(nLeft, 0);
  geom = clipGeometryByPlane(geom, planeLeft);
  // RIGHT miter: half-space `z <= L - y` <=> `(L - y) - z >= 0` <=>
  // normal·p + L >= 0 with normal = (0, -1, -1)/sqrt(2).
  const nRight = new THREE.Vector3(0, -1, -1).normalize();
  const planeRight = new THREE.Plane(nRight, length / Math.SQRT2);
  geom = clipGeometryByPlane(geom, planeRight);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Variant of `extrudeMiteredBar` for cross-sections whose +Y side is
 * the OUTER perimeter of the loop (i.e. the bulb-tip side faces AWAY
 * from the loop interior — used by sash gaskets that extend outward
 * from the sash silhouette into the sash↔frame gap).
 *
 * The miter cuts are REVERSED relative to `extrudeMiteredBar`:
 *   - LEFT  (z=0): keep half-space `z >= yMax - y`  (so y=yMax ends at z=0; y=0 ends at z=yMax)
 *   - RIGHT (z=L): keep half-space `z <= L - (yMax - y)`  = `z <= L - yMax + y`
 *
 * With this scheme, at the corner the BULB-TIP edge (cs_y=yMax) runs
 * full length L (so adjacent bars' bulb-tips meet), and the DOVETAIL-
 * BASE edge (cs_y=0) is receded by yMax from each end.
 *
 * `yMax` must be the maximum Y in the cross-section (= bulb reach).
 */
export function extrudeOutwardMiteredBar(
  cs: ClassifiedShape,
  length: number,
  yMax: number,
): THREE.BufferGeometry {
  let geom: THREE.BufferGeometry = extrudeClassifiedBar(cs, length);
  // LEFT miter: `z >= yMax - y` <=> `z + y - yMax >= 0` <=> normal·p + (-yMax/sqrt(2)) >= 0
  // with normal = (0, 1, 1)/sqrt(2). The plane constant for THREE.Plane
  // is the SIGNED DISTANCE from origin (i.e. normal·origin = -constant
  // when point is at origin), so we want normal·p + constant >= 0
  // to mean `z + y >= yMax`, i.e. constant = -yMax/sqrt(2)... but
  // THREE.Plane's distanceToPoint(p) returns normal·p + constant.
  // We want distanceToPoint(p) >= 0 iff z+y-yMax >= 0, so
  // constant = -yMax/sqrt(2) (after normalising n).
  const nLeft = new THREE.Vector3(0, 1, 1).normalize();
  const planeLeft = new THREE.Plane(nLeft, -yMax / Math.SQRT2);
  geom = clipGeometryByPlane(geom, planeLeft);
  // RIGHT miter: `z <= L - yMax + y` <=> `(L - yMax + y) - z >= 0`
  // <=> normal·p + constant >= 0 with normal = (0, 1, -1)/sqrt(2),
  // constant = (L - yMax)/sqrt(2).
  const nRight = new THREE.Vector3(0, 1, -1).normalize();
  const planeRight = new THREE.Plane(nRight, (length - yMax) / Math.SQRT2);
  geom = clipGeometryByPlane(geom, planeRight);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}
