import { useMemo } from 'react';
import * as THREE from 'three';
import {
  glassOuterFor,
  iguCenterZFor,
  sashOuterAtIndoorFor,
} from './dimensions';
import { IGU } from '../glazing/igu';
import { useWindowConfig } from './WindowConfigContext';
import { GASKET_COLOR_VALUES, type GasketColor } from './gasket-colors';
import { extrudeMiteredBar } from './profile';
import type {
  ClassifiedEdge,
  ClassifiedShape,
  FrameGasketSpec,
  SashGasketSpec,
} from './profile-systems/types';

/**
 * Three-gasket layout for a VEKA SOFTLINE 76 MD ("MD" = middle gasket
 * variant) — total 3 gaskets per the manufacturer drawing:
 *
 *   1. OUTER (rain) seal (Anschlagdichtung)  — anchored on the FRAME at
 *      the outdoor end of the sash-rebate floor. Compresses against the
 *      sash OUTDOOR FACE when the window is closed.
 *   2. MIDDLE (MD) seal (Mitteldichtung)     — anchored on the FRAME in
 *      the middle of the sash-rebate floor (V-notch on the rebate-facing
 *      wall). Compresses against the SASH OUTER PERIMETER WALL.
 *   3. INNER seal (Innendichtung)            — anchored on the SASH at a
 *      V-notch on the sash perimeter wall, near the INDOOR side. Bulb
 *      compresses against the FRAME indoor lip.
 *
 * Plus a separate BEAD GLAZING SEAL (Verglasungsdichtung) anchored on the
 * snap-on glazing bead — this isn't one of the three "frame↔sash" gaskets
 * but it's still rendered here for completeness.
 *
 * --- 2026-05-11 #12 corner-segmentation update -------------------------
 * Each gasket is rendered as FOUR SEPARATE corner-mitered BARS (top,
 * bottom, left, right) instead of one continuous extruded ring. Real PVC
 * gaskets are extruded strips that butt against each other at the 45°
 * miter joint of the underlying profile, NOT a single continuous loop
 * that wraps through the corner. The bars use `extrudeMiteredBar` (same
 * helper as the sash/frame profile bars) so the 45° corner cuts are
 * baked into the geometry.
 * ----------------------------------------------------------------------
 *
 * Pass `target='frame'` to render the FRAME gaskets (outer + middle).
 * Pass `target='sash'` to render the SASH-anchored gaskets (inner seal +
 * bead glazing seal).
 */

function useGasketMaterial(color: GasketColor) {
  return useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: GASKET_COLOR_VALUES[color],
        metalness: 0.0,
        roughness: 0.9,
      }),
    [color],
  );
}

const BULB_DIAMETER = 3.5; // mm visible bulb (after compression)
const STEM_WIDTH = 1.2;    // mm dovetail-stem cross-section width
/**
 * Stem height (mm). Per user spec 2026-05-11 #13 the bulb must protrude
 * past the host profile's outer perimeter into the sash-frame gap. The
 * sash's V-notch dovetail anchor sits ~6.2 mm inside the sash perimeter
 * (SASH_GASKET_INNER.y), and the equivalent for the frame's dovetails is
 * comparable. With a 7 mm stem and 1.75 mm bulb radius, total reach from
 * anchor to bulb tip = 8.75 mm — comfortably past the perimeter wall, so
 * the bulb is visible in the gap from both indoor and outdoor views.
 */
const STEM_HEIGHT = 7.0;

export const GASKET_BULB_RADIUS = BULB_DIAMETER / 2;
export const GASKET_STEM_HEIGHT = STEM_HEIGHT;

/**
 * Bulb-and-stem cross-section as a `ClassifiedShape` consumable by
 * `extrudeMiteredBar`.
 *
 * --- 2026-05-11 #13 origin shift ---------------------------------------
 * Origin is at the STEM ROOT (deep inside the dovetail). Stem extends in
 * +Y from y=0 to y=stemH, bulb sits at the outer end (y=stemH..stemH+2r),
 * with bulb CENTER at y = stemH + r.
 *
 * In the host bar's local frame, cross-section +Y is mapped to the
 * OUTWARD radial direction (the lipDirection — outward toward the
 * sash↔frame gap), so the entire stem-bulb body extends outward from the
 * dovetail anchor and the bulb tip protrudes past the perimeter wall.
 *
 * Pre-#13 the origin was at the stem-bulb interface (mid-body) which
 * placed the bulb only `bulb_r` past the anchor — invisibly inside the
 * host material since the dovetail anchor itself sits a few mm inside
 * the perimeter.
 * ----------------------------------------------------------------------
 *
 * Edges are tagged 'indoor' uniformly — gaskets don't follow the bicolor
 * scheme.
 */
function makeGasketCrossSection(): ClassifiedShape {
  const r = BULB_DIAMETER / 2;
  const w = STEM_WIDTH;
  const stemH = STEM_HEIGHT;
  const segments = 12;
  const cy = stemH + r; // bulb centre Y (in cross-section local coords)

  const start = { x: -w / 2, y: 0 };
  const edges: ClassifiedEdge[] = [];
  // Stem outline (counter-clockwise): bottom-right, up the right side to
  // the bulb-base, then around the bulb (semicircle), down the left side.
  edges.push({ to: { x: +w / 2, y: 0 }, class: 'indoor' });
  edges.push({ to: { x: +w / 2, y: stemH }, class: 'indoor' });
  edges.push({ to: { x: +r, y: stemH }, class: 'indoor' });
  for (let i = 1; i <= segments; i++) {
    const t = (i / segments) * Math.PI;
    edges.push({
      to: { x: r * Math.cos(t), y: cy + r * Math.sin(t) },
      class: 'indoor',
    });
  }
  edges.push({ to: { x: -w / 2, y: stemH }, class: 'indoor' });
  edges.push({ to: { x: -w / 2, y: 0 }, class: 'indoor' });

  const shape = new THREE.Shape();
  shape.moveTo(start.x, start.y);
  for (const e of edges) shape.lineTo(e.to.x, e.to.y);

  return { shape, start, edges };
}

const GASKET_CS = makeGasketCrossSection();

/**
 * Render one mitered-corner bar of a gasket loop.
 *
 * The bar's geometry comes from `extrudeMiteredBar(cs, length)` with the
 * cross-section's Y axis aligned to the bar's radial-inward direction
 * (toward the centre of the loop). The 45° miters baked into the
 * geometry mean adjacent bars butt cleanly at the inner corner.
 *
 * `length` should equal `outerSideLength - 2 * radialOffset` so the bars
 * meet exactly at the corner mitre line.
 */
function GasketBar({
  geometry,
  matrix,
  material,
  name,
}: {
  geometry: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
  material: THREE.Material;
  name: string;
}) {
  return (
    <mesh
      geometry={geometry}
      material={material}
      matrix={matrix}
      matrixAutoUpdate={false}
      name={name}
    />
  );
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const X_NEG = new THREE.Vector3(-1, 0, 0);
const Y_NEG = new THREE.Vector3(0, -1, 0);

function buildMatrix(
  xAxis: THREE.Vector3,
  yAxis: THREE.Vector3,
  zAxis: THREE.Vector3,
  origin: THREE.Vector3,
): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  m.makeBasis(xAxis, yAxis, zAxis);
  m.setPosition(origin);
  return m;
}

/**
 * Render a 4-bar mitered gasket loop around a rectangle of size
 * (outerW × outerH), at radial offset `radialOffset` inward from the
 * outer perimeter, at world Z = `anchorZ`. The bulb extends INWARD
 * radially (toward the rectangle centre) when `bulbInward` is true,
 * or OUTWARD (away from centre) when false.
 *
 * Each bar's length = outer side - 2 * radialOffset, so the bars meet at
 * the inner corner. The cross-section's Y axis is aligned to the
 * radial direction (positive = away from the bulb side, negative = toward
 * the bulb tip), so the baked-in 45° miters cut the bulb side correctly.
 */
function GasketLoop({
  outerW,
  outerH,
  radialOffset,
  anchorZ,
  bulbInward,
  material,
  name,
}: {
  outerW: number;
  outerH: number;
  radialOffset: number;
  anchorZ: number;
  bulbInward: boolean;
  material: THREE.Material;
  name: string;
}) {
  // Bar length = perimeter side at the gasket's anchor radial offset.
  const horizLength = Math.max(0, outerW - 2 * radialOffset);
  const vertLength = Math.max(0, outerH - 2 * radialOffset);

  const horizGeom = useMemo(
    () => extrudeMiteredBar(GASKET_CS, horizLength),
    [horizLength],
  );
  const vertGeom = useMemo(
    () => extrudeMiteredBar(GASKET_CS, vertLength),
    [vertLength],
  );

  // For each bar:
  //   - extrusion direction (cross-section local +Z) = bar length axis (world)
  //   - cross-section local +Y = INWARD radial direction (toward rectangle
  //     centre) when bulbInward=true, OUTWARD when false. The bulb
  //     extends in +Y_local (per makeGasketCrossSection), so flipping
  //     the sign of Y_local flips which way the bulb points.
  //   - cross-section local +X = perpendicular within the cross-section
  //     plane (any in-plane perpendicular works since cross-section is
  //     centred on its own X)
  //
  // The bar starts at z=0 in local frame and extends to z=L. Place the
  // origin at the start of the bar so the bar spans from start to end.
  // Because the miters are baked at z=0 (left) and z=L (right), the bar's
  // outer edge spans the full L; this is exactly the perimeter side
  // length at the gasket's radial offset.

  // BOTTOM bar: world Y = -outerH/2 + radialOffset, extrudes along world +X
  // from x = -horizLength/2 to +horizLength/2 (origin at left end).
  const bottomMatrix = buildMatrix(
    Z_AXIS,
    bulbInward ? Y_AXIS : Y_NEG,
    X_AXIS,
    new THREE.Vector3(-horizLength / 2, -outerH / 2 + radialOffset, anchorZ),
  );
  const topMatrix = buildMatrix(
    Z_AXIS,
    bulbInward ? Y_NEG : Y_AXIS,
    X_AXIS,
    new THREE.Vector3(-horizLength / 2, outerH / 2 - radialOffset, anchorZ),
  );
  const leftMatrix = buildMatrix(
    Z_AXIS,
    bulbInward ? X_AXIS : X_NEG,
    Y_AXIS,
    new THREE.Vector3(-outerW / 2 + radialOffset, -vertLength / 2, anchorZ),
  );
  const rightMatrix = buildMatrix(
    Z_AXIS,
    bulbInward ? X_NEG : X_AXIS,
    Y_AXIS,
    new THREE.Vector3(outerW / 2 - radialOffset, -vertLength / 2, anchorZ),
  );

  return (
    <group name={name}>
      <GasketBar
        geometry={horizGeom}
        matrix={bottomMatrix}
        material={material}
        name="bottom"
      />
      <GasketBar
        geometry={horizGeom}
        matrix={topMatrix}
        material={material}
        name="top"
      />
      <GasketBar
        geometry={vertGeom}
        matrix={leftMatrix}
        material={material}
        name="left"
      />
      <GasketBar
        geometry={vertGeom}
        matrix={rightMatrix}
        material={material}
        name="right"
      />
    </group>
  );
}

/**
 * Frame gasket loop — anchored on the FRAME, so the loop is sized to the
 * frame's outer rectangle (the leva-supplied outer width/height). The
 * gasket sits at radial offset `gasket.anchorXZ[1]` inward from the
 * outer perimeter, at world Z = `gasket.anchorXZ[0]`. The bulb extends
 * INWARD toward the sash.
 */
function FrameGasketLoop({
  gasket,
  outerW,
  outerH,
  material,
}: {
  gasket: FrameGasketSpec;
  outerW: number;
  outerH: number;
  material: THREE.Material;
}) {
  const anchorZ = gasket.anchorXZ[0];
  const radialOffset = gasket.anchorXZ[1];
  return (
    <GasketLoop
      outerW={outerW}
      outerH={outerH}
      radialOffset={radialOffset}
      anchorZ={anchorZ}
      bulbInward={true}
      material={material}
      name={`frame-gasket-${gasket.id}`}
    />
  );
}

/**
 * Sash gasket loop — anchored on the SASH, so the loop is sized to the
 * sash's outer rectangle (sashOuterAtIndoor). The dovetail sits at
 * `gasket.anchorXZ[1]` inward from the SASH outer perimeter, at world
 * Z = sashOffsetZ + `gasket.anchorXZ[0]`. The bulb extends OUTWARD
 * (away from the sash, toward the frame's indoor lip).
 */
function SashGasketLoop({
  gasket,
  sashW,
  sashH,
  sashOffsetZ,
  material,
}: {
  gasket: SashGasketSpec;
  sashW: number;
  sashH: number;
  sashOffsetZ: number;
  material: THREE.Material;
}) {
  const anchorZ = sashOffsetZ + gasket.anchorXZ[0];
  const radialOffset = gasket.anchorXZ[1];
  return (
    <GasketLoop
      outerW={sashW}
      outerH={sashH}
      radialOffset={radialOffset}
      anchorZ={anchorZ}
      bulbInward={false} // bulb extends OUTWARD (toward sash-frame gap)
      material={material}
      name={`sash-gasket-${gasket.id}`}
    />
  );
}

interface GasketsProps {
  /** Which gaskets to render in this instance. */
  target: 'frame' | 'sash';
  /** Gasket colour — 'black' (default for VEKA) or 'light-grey'. */
  color?: GasketColor;
}

/**
 * Bead/IGU glazing seal — sits in the bead's groove, compresses against
 * the IGU INDOOR face. Rendered as 4 separate mitered bars (same
 * approach as the other gaskets). The loop is sized to the IGU's edge
 * inset by the gasket size so the bars sit just inside the bead.
 */
function BeadGlazingGasket({
  material,
}: {
  material: THREE.Material;
}) {
  const { system, outerWidth, outerHeight } = useWindowConfig();
  const outer = { outerWidth, outerHeight };
  const go = glassOuterFor(system, outer);

  const iguCenter = iguCenterZFor(system, IGU.totalThicknessMm);
  const iguHalf = IGU.totalThicknessMm / 2;
  const iguIndoorFaceZ = iguCenter + iguHalf;
  // The bulb sits just inboard of the IGU indoor face — anchor at the
  // bulb-stem interface plus half the gasket size puts the bulb tip in
  // contact with the IGU face plane.
  const T = system.gasketSize;
  const beadGasketZ = iguIndoorFaceZ + T / 2;

  // Loop dimensions: matches the IGU edge (which the bulb compresses
  // against). The radial offset of the gasket is from the bead loop
  // edge, but for rendering simplicity we treat the IGU as the
  // perimeter and place the gasket at zero radial offset.
  const loopWidth = go.width;
  const loopHeight = go.height;
  const radialOffset = T / 2; // small inset so the bars sit on the IGU edge

  return (
    <GasketLoop
      outerW={loopWidth}
      outerH={loopHeight}
      radialOffset={radialOffset}
      anchorZ={beadGasketZ}
      bulbInward={false} // bulb extends radially outward, into the bead pocket
      material={material}
      name="bead-glazing-gasket"
    />
  );
}

export function Gaskets({ target, color = 'black' }: GasketsProps) {
  const { system, outerWidth, outerHeight } = useWindowConfig();
  const material = useGasketMaterial(color);
  const outer = { outerWidth, outerHeight };

  if (target === 'frame') {
    // Render every frame gasket the system declares (1 for generic-76,
    // 2 for veka-76-md).
    return (
      <group name="FrameGaskets">
        {system.frameGaskets.map((g) => (
          <FrameGasketLoop
            key={g.id}
            gasket={g}
            outerW={outerWidth}
            outerH={outerHeight}
            material={material}
          />
        ))}
      </group>
    );
  }

  // Sash side: every sash-anchored gasket (e.g. VEKA's inner seal) plus
  // the bead's IGU-glazing gasket.
  const so = sashOuterAtIndoorFor(system, outer);
  return (
    <group name="SashGaskets">
      {system.sashGaskets.map((g) => (
        <SashGasketLoop
          key={g.id}
          gasket={g}
          sashW={so.width}
          sashH={so.height}
          sashOffsetZ={system.sashOffsetZ}
          material={material}
        />
      ))}
      <BeadGlazingGasket material={material} />
    </group>
  );
}
