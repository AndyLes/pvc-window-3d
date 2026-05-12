/**
 * Pure-geometry helpers for the perimeter-gasket loops. Lives in its
 * own module so `Gaskets.tsx` keeps to component exports only (react-
 * refresh "fast-refresh only exports components" rule).
 */

import * as THREE from 'three';
import type {
  ClassifiedEdge,
  ClassifiedShape,
  GasketPolygon,
} from './profile-systems/types';

/**
 * Build a `ClassifiedShape` from a closed polygon. Every edge is tagged
 * 'indoor' — gaskets don't follow the bicolor scheme.
 */
export function polygonToClassifiedShape(poly: GasketPolygon): ClassifiedShape {
  const verts = poly.length >= 2
    && poly[0][0] === poly[poly.length - 1][0]
    && poly[0][1] === poly[poly.length - 1][1]
    ? poly.slice(0, -1)
    : poly;
  const start = { x: verts[0][0], y: verts[0][1] };
  const edges: ClassifiedEdge[] = [];
  for (let i = 1; i < verts.length; i++) {
    edges.push({ to: { x: verts[i][0], y: verts[i][1] }, class: 'indoor' });
  }
  edges.push({ to: { x: verts[0][0], y: verts[0][1] }, class: 'indoor' });

  const shape = new THREE.Shape();
  shape.moveTo(start.x, start.y);
  for (let i = 1; i < verts.length; i++) {
    shape.lineTo(verts[i][0], verts[i][1]);
  }
  shape.lineTo(verts[0][0], verts[0][1]);

  return { shape, start, edges };
}

/** Maximum Y extent of a gasket polygon (bulb tip Y above anchor). */
export function gasketBulbReach(poly: GasketPolygon): number {
  let max = 0;
  for (const [, y] of poly) if (y > max) max = y;
  return max;
}

/**
 * Predicted bulb-tip world coordinates at each corner of a gasket loop
 * for both adjacent bars (the horizontal and vertical bar that share
 * the corner). Returns 8 points (4 corners × 2 bars). With a correct
 * corner-join, each pair must coincide to within numerical noise.
 *
 * Used by the corner-gap regression test in
 * `tests/profile-systems.test.ts` and by the visualization script
 * `scripts/render-gasket-loop.py`.
 */
export function gasketLoopCornerJoinPoints(
  outerW: number,
  outerH: number,
  radialOffset: number,
  yMax: number,
  bulbInward: boolean,
): Array<{ corner: string; from: 'horiz' | 'vert'; x: number; y: number }> {
  // For bulbInward=true (frame): bars extrude over `side - 2*ro`. The
  // bulb-tip side is mitered (receded) at each end; tips meet at the
  // inner-corner bisector point displaced by (±yMax, ±yMax) from the
  // dovetail-base corner.
  //
  // For bulbInward=false (sash): bars extrude over `side - 2*ro + 2*yMax`.
  // The bulb-tip side runs full length; tips meet at the outer-corner
  // bisector point.
  const horizLength = bulbInward
    ? Math.max(0, outerW - 2 * radialOffset)
    : Math.max(0, outerW - 2 * radialOffset + 2 * yMax);
  const vertLength = bulbInward
    ? Math.max(0, outerH - 2 * radialOffset)
    : Math.max(0, outerH - 2 * radialOffset + 2 * yMax);

  // Bottom/top bar bulb-tip world Y (after miter); right/left bar bulb-
  // tip world X.
  //   bulbInward=true:  bulb in +Y direction from anchor → +yMax above bottomY
  //   bulbInward=false: bulb in -Y direction from anchor → -yMax below bottomY
  const yEff = bulbInward ? yMax : -yMax;
  const bottomY = -outerH / 2 + radialOffset + yEff;
  const topY = outerH / 2 - radialOffset - yEff;
  const rightX = outerW / 2 - radialOffset - yEff;
  const leftX = -outerW / 2 + radialOffset + yEff;

  // Bulb-tip X position at the END of each horizontal bar (right/left
  // ends after miter). For bulbInward=true, miter cuts to z=L-yMax at
  // cs_y=yMax → bulb-tip end X = -horizLength/2 + (L - yMax) for the
  // RIGHT end. For bulbInward=false, the bulb-tip side runs FULL length
  // (z=L), so the bulb-tip end X = -horizLength/2 + L = horizLength/2.
  const horizRightTipX = bulbInward
    ? -horizLength / 2 + (horizLength - yMax)
    : horizLength / 2;
  const horizLeftTipX = bulbInward
    ? -horizLength / 2 + yMax
    : -horizLength / 2;
  const vertTopTipY = bulbInward
    ? vertLength / 2 - yMax
    : vertLength / 2;
  const vertBottomTipY = bulbInward
    ? -vertLength / 2 + yMax
    : -vertLength / 2;

  const points: Array<{ corner: string; from: 'horiz' | 'vert'; x: number; y: number }> = [];
  // BR
  points.push({ corner: 'BR', from: 'horiz', x: horizRightTipX, y: bottomY });
  points.push({ corner: 'BR', from: 'vert', x: rightX, y: vertBottomTipY });
  // BL
  points.push({ corner: 'BL', from: 'horiz', x: horizLeftTipX, y: bottomY });
  points.push({ corner: 'BL', from: 'vert', x: leftX, y: vertBottomTipY });
  // TR
  points.push({ corner: 'TR', from: 'horiz', x: horizRightTipX, y: topY });
  points.push({ corner: 'TR', from: 'vert', x: rightX, y: vertTopTipY });
  // TL
  points.push({ corner: 'TL', from: 'horiz', x: horizLeftTipX, y: topY });
  points.push({ corner: 'TL', from: 'vert', x: leftX, y: vertTopTipY });
  return points;
}
