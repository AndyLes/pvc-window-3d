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
import { extrudeMiteredBar, extrudeOutwardMiteredBar } from './profile';
import { gasketBulbReach } from './gasket-geometry';
import { polygonToClassifiedShape } from './gasket-geometry';
import type {
  ClassifiedShape,
  FrameGasketSpec,
  GasketCrossSectionId,
  GasketPolygon,
  ProfileSystem,
  SashGasketSpec,
} from './profile-systems/types';

/**
 * Per-gasket-type cross-section loader for the FIVE canonical gaskets of
 * the VEKA SOFTLINE 76 MD (and the synthetic teardrop fallback used by
 * `generic-76`). Each gasket cross-section is supplied by the active
 * profile system as a polygon in GASKET-LOCAL mm:
 *
 *   - Anchor point at (0, 0) (the dovetail base that mates with the
 *     host profile's anchor groove).
 *   - +Y points OUTWARD from the host profile (into the sash↔frame gap
 *     or against the IGU face), so the bulb extends in +Y.
 *
 * The polygon is converted into a `ClassifiedShape` (every edge tagged
 * 'indoor' — gaskets don't follow the bicolor scheme) and extruded
 * along the bar perimeter using `extrudeMiteredBar`. The miters are
 * BAKED INTO the geometry so adjacent bars meet at perfect 45° corner
 * joints with NO clipping-plane post-process.
 *
 * --- 2026-05-12 corner-join fix (per user spec) -----------------------
 * The previous renderer had a sign bug on the RIGHT bar's cross-section
 * Y-axis when `bulbInward=true`. The right bar at world X = +outerW/2 -
 * radialOffset should have its bulb pointing INWARD (toward window
 * centre, world -X) — but the basis was set to `X_AXIS` (world +X),
 * making the bulb point OUTWARD. Adjacent bars at the corner therefore
 * had their bulb tips offset by 2·y_max_cs in opposite directions.
 *
 * Fix: right bar's bulbInward direction is `X_NEG` (the negative of the
 * left bar's `X_AXIS`). After this fix the bulb-tip points of adjacent
 * bars at the corner coincide pairwise within numerical noise (<0.01 mm).
 * See `tests/profile-systems.test.ts` → 'gasket loop corner join'.
 * ----------------------------------------------------------------------
 *
 * Pass `target='frame'` for the FRAME gaskets (outer rain + middle MD).
 * Pass `target='sash'` for the SASH gaskets (inner + outer + bead/IGU).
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

/**
 * Render a 4-bar mitered gasket loop around a rectangle of size
 * (outerW × outerH), at radial offset `radialOffset` inward from the
 * perimeter, at world Z = `anchorZ`. The bulb extends INWARD radially
 * (toward the rectangle centre) when `bulbInward` is true, OUTWARD
 * (away from centre) when false.
 *
 * Bar length = full perimeter side - 2 * radialOffset; the 45° miter
 * cuts baked into the bar geometry trim each end so adjacent bars meet
 * exactly at the inner corner (bulb-tip-to-bulb-tip).
 */
function GasketLoop({
  cs,
  poly,
  outerW,
  outerH,
  radialOffset,
  anchorZ,
  bulbInward,
  material,
  name,
}: {
  cs: ClassifiedShape;
  poly: GasketPolygon;
  outerW: number;
  outerH: number;
  radialOffset: number;
  anchorZ: number;
  bulbInward: boolean;
  material: THREE.Material;
  name: string;
}) {
  // Bar lengths (per user spec 2026-05-12 #15 corner-join fix):
  //   - bulbInward=true (frame): bulbs point toward loop centre, miter
  //     cuts on the bulb side. Bar length = side - 2 * ro; bulb tips
  //     converge on the corner bisector (`extrudeMiteredBar`).
  //   - bulbInward=false (sash): bulbs extend OUTWARD from the loop;
  //     the bulb-tip perimeter is LARGER than the dovetail-anchor
  //     perimeter. To make bulb tips meet at the corner bisector,
  //     bar length = side - 2 * ro + 2 * yMax (so the bulb-tip line
  //     reaches the outer corner) and the OUTWARD miter scheme runs
  //     the bulb-tip side full length while receding the dovetail
  //     side (`extrudeOutwardMiteredBar`).
  const yMax = gasketBulbReach(poly);
  const horizLength = bulbInward
    ? Math.max(0, outerW - 2 * radialOffset)
    : Math.max(0, outerW - 2 * radialOffset + 2 * yMax);
  const vertLength = bulbInward
    ? Math.max(0, outerH - 2 * radialOffset)
    : Math.max(0, outerH - 2 * radialOffset + 2 * yMax);

  const horizGeom = useMemo(
    () => bulbInward
      ? extrudeMiteredBar(cs, horizLength)
      : extrudeOutwardMiteredBar(cs, horizLength, yMax),
    [cs, horizLength, bulbInward, yMax],
  );
  const vertGeom = useMemo(
    () => bulbInward
      ? extrudeMiteredBar(cs, vertLength)
      : extrudeOutwardMiteredBar(cs, vertLength, yMax),
    [cs, vertLength, bulbInward, yMax],
  );

  // For each bar: cross-section local +Z = bar tangent (world);
  // cross-section local +Y = radial direction (toward rectangle center
  // when bulbInward=true, away from center when false); cross-section
  // local +X = in-plane perpendicular (any consistent choice; we use
  // the depth-Z direction).
  //
  // Corner-join fix (2026-05-12): right and top bars share the same
  // SIGN PATTERN as left and bottom respectively. The right bar's
  // basis was previously wrong (X_AXIS instead of X_NEG when bulbInward
  // — opposite sign of left). Now corrected so all 4 bars' bulbs point
  // consistently inward (or outward).
  //
  //   bottom bar at Y = -outerH/2 + r,  bulb in (bulbInward ? +Y : -Y)
  //   top    bar at Y = +outerH/2 - r,  bulb in (bulbInward ? -Y : +Y)
  //   left   bar at X = -outerW/2 + r,  bulb in (bulbInward ? +X : -X)
  //   right  bar at X = +outerW/2 - r,  bulb in (bulbInward ? -X : +X)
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
    bulbInward ? X_NEG : X_AXIS, // fixed: was wrongly sharing left bar's sign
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
 * Resolve a gasket spec to its cross-section polygon. Reads
 * `crossSectionId` from the spec when present; otherwise picks a
 * sensible default based on `profileType`.
 */
function resolveCrossSection(
  system: ProfileSystem,
  spec: FrameGasketSpec | SashGasketSpec,
): GasketPolygon {
  let id: GasketCrossSectionId;
  if (spec.crossSectionId) {
    id = spec.crossSectionId;
  } else {
    switch (spec.profileType) {
      case 'rain':
        id = 'outer_frame';
        break;
      case 'middle':
      case 'frame-sash-legacy':
        id = 'middle_frame';
        break;
      case 'inner-seal':
        id = 'inner_sash';
        break;
      case 'outer-seal':
        id = 'outer_sash';
        break;
      default:
        id = 'middle_frame';
    }
  }
  return system.gasketCrossSections[id];
}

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
  const { system } = useWindowConfig();
  const anchorZ = gasket.anchorXZ[0];
  const radialOffset = gasket.anchorXZ[1];
  const poly = resolveCrossSection(system, gasket);
  const cs = useMemo(() => polygonToClassifiedShape(poly), [poly]);
  return (
    <GasketLoop
      cs={cs}
      poly={poly}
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
  const { system } = useWindowConfig();
  const anchorZ = sashOffsetZ + gasket.anchorXZ[0];
  const radialOffset = gasket.anchorXZ[1];
  const poly = resolveCrossSection(system, gasket);
  const cs = useMemo(() => polygonToClassifiedShape(poly), [poly]);
  return (
    <GasketLoop
      cs={cs}
      poly={poly}
      outerW={sashW}
      outerH={sashH}
      radialOffset={radialOffset}
      anchorZ={anchorZ}
      bulbInward={false}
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

function BeadGlazingGasket({ material }: { material: THREE.Material }) {
  const { system, outerWidth, outerHeight } = useWindowConfig();
  const outer = { outerWidth, outerHeight };
  const go = glassOuterFor(system, outer);

  const iguCenter = iguCenterZFor(system, IGU.totalThicknessMm);
  const iguHalf = IGU.totalThicknessMm / 2;
  const iguIndoorFaceZ = iguCenter + iguHalf;
  const T = system.gasketSize;
  const beadGasketZ = iguIndoorFaceZ + T / 2;

  const loopWidth = go.width;
  const loopHeight = go.height;
  const radialOffset = T / 2;

  const poly = system.gasketCrossSections.glazing_bead;
  const cs = useMemo(() => polygonToClassifiedShape(poly), [poly]);

  return (
    <GasketLoop
      cs={cs}
      poly={poly}
      outerW={loopWidth}
      outerH={loopHeight}
      radialOffset={radialOffset}
      anchorZ={beadGasketZ}
      bulbInward={false}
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
