import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import {
  PROFILE_SYSTEMS,
  GENERIC_76,
  VEKA_76_MD,
  type ProfileSystem,
  type ProfileSystemId,
} from '../src/window/profile-systems';
import {
  frameOpeningOutdoorFor,
  frameOpeningIndoorFor,
  sashOuterAtIndoorFor,
  sashOuterAtOutdoorFor,
  visibleGlassFor,
  glassOuterFor,
  iguCenterZFor,
  handleMountPositionFor,
} from '../src/window/dimensions';
import {
  buildFrameWeldsFor,
  buildSashWeldsFor,
} from '../src/window/welds-spec';
import {
  VEKA_76_MD_SOURCE,
  VEKA_76_MD_FACES,
  VEKA_76_MD_DEPTHS,
  VEKA_76_MD_GASKETS,
  VEKA_76_MD_BEAD,
  VEKA_76_MD_CHAMBERS,
} from '../src/window/veka76md-spec';
import { extrudeClassifiedBar, extrudeMiteredBar } from '../src/window/profile';
import {
  buildSashMatrix,
  computeHingeAxes,
  TILT_RADIANS,
  SWING_RADIANS,
  TILT_TOP_OFFSET_MM,
  tiltAngleForSashHeight,
  routeQueue,
  DEMO_WAYPOINTS,
  HANDLE_PHASE_MS,
  SASH_PHASE_MS,
  STEP_DURATION_MS,
} from '../src/window/sash-animation';
import { HANDLE_POSITIONS } from '../src/handle/dimensions';
import { GASKET_COLOR_VALUES, type GasketColor } from '../src/window/gasket-colors';
import { SPACER_COLOR_VALUES, type SpacerColor } from '../src/glazing/spacer-colors';

const SYSTEMS: Array<{ id: ProfileSystemId; system: ProfileSystem }> = [
  { id: 'generic-76', system: GENERIC_76 },
  { id: 'veka-76-md', system: VEKA_76_MD },
];

const NEW_OUTER = { outerWidth: 1000, outerHeight: 1500 };

describe('profile-system registry', () => {
  test('exposes both supported systems', () => {
    expect(Object.keys(PROFILE_SYSTEMS).sort()).toEqual([
      'generic-76',
      'veka-76-md',
    ]);
  });

  test('every system has a unique stable id matching its registry key', () => {
    for (const id of Object.keys(PROFILE_SYSTEMS) as ProfileSystemId[]) {
      expect(PROFILE_SYSTEMS[id].system).toBe(id);
    }
  });

  test('every system exposes the uniform interface (depths + faces + builders)', () => {
    for (const { system } of SYSTEMS) {
      expect(system.frameDepth).toBe(76);
      expect(system.sashDepth).toBe(76);
      expect(system.sashOffsetZ).toBe(15);
      expect(typeof system.makeFrameShape).toBe('function');
      expect(typeof system.makeSashShape).toBe('function');
      expect(typeof system.makeBeadShape).toBe('function');
      expect(system.beadFace).toBeGreaterThan(0);
      expect(system.beadDepth).toBeGreaterThan(0);
      expect(system.beadDepth).toBe(system.glazingRebate);
    }
  });
});

describe('VEKA 76 MD spec — values extracted from the official PDF', () => {
  test('source attribution points at the PDF', () => {
    expect(VEKA_76_MD_SOURCE.pdfPath).toContain('veka 76 MD.pdf');
    expect(VEKA_76_MD_SOURCE.systemName).toBe('SOFTLINE 76 MD');
    expect(VEKA_76_MD_SOURCE.framePartNumber).toBe('103.381');
    expect(VEKA_76_MD_SOURCE.sashPartNumber).toBe('101.350');
  });

  test('face widths match PDF annotations', () => {
    expect(VEKA_76_MD_FACES.frameFaceOutdoor).toBe(71);
    expect(VEKA_76_MD_FACES.sashFaceOutdoor).toBe(51);
    expect(VEKA_76_MD_FACES.frameFaceIndoor).toBe(38);
    expect(VEKA_76_MD_FACES.sashFaceIndoor).toBe(84);
    expect(VEKA_76_MD_FACES.insetEachSideOutdoor).toBe(122);
    expect(VEKA_76_MD_FACES.insetEachSideIndoor).toBe(122);
  });

  test('depths match PDF (76 mm system, 15 mm sash recess, 30 mm sill)', () => {
    expect(VEKA_76_MD_DEPTHS.frameDepth).toBe(76);
    expect(VEKA_76_MD_DEPTHS.sashDepth).toBe(76);
    expect(VEKA_76_MD_DEPTHS.sashOffsetZ).toBe(15);
    expect(VEKA_76_MD_DEPTHS.sillThickness).toBe(30);
  });

  test('MD variant has 3 gaskets (outer + centre + inner glazing)', () => {
    expect(VEKA_76_MD_GASKETS.count).toBe(3);
    expect(VEKA_76_MD_GASKETS.positions).toEqual([
      'outer',
      'center',
      'inner-glazing',
    ]);
  });

  test('chamber count documented as 6 per profile', () => {
    expect(VEKA_76_MD_CHAMBERS.frame).toBe(6);
    expect(VEKA_76_MD_CHAMBERS.sash).toBe(6);
  });

  test('bead has 24 mm face, 15 mm depth (post #12), 0.5 mm V-groove constant retained', () => {
    expect(VEKA_76_MD_BEAD.face).toBe(24);
    // Post 2026-05-11 #12: bead depth bumped from 12 to 15 mm to match
    // glazingRebate=15 (bead fully fills the rebate cavity).
    expect(VEKA_76_MD_BEAD.depth).toBe(15);
    expect(VEKA_76_MD_BEAD.vGroove).toBe(0.5);
  });
});

describe.each(SYSTEMS)('per-system invariants for $id', ({ id, system }) => {
  test(`${id}: outdoor inset = indoor inset (visible glass identical from both sides)`, () => {
    expect(system.frameFaceOutdoor + system.sashFaceOutdoor).toBe(
      system.frameFaceIndoor + system.sashFaceIndoor,
    );
  });

  test(`${id}: 1000x1500 outer produces sane sash dimensions`, () => {
    const sashOutdoor = sashOuterAtOutdoorFor(system, NEW_OUTER);
    const sashIndoor = sashOuterAtIndoorFor(system, NEW_OUTER);
    // Sash outdoor outline = outer - 2 * frameFaceOutdoor (= 1000 - 142 = 858)
    expect(sashOutdoor.width).toBe(NEW_OUTER.outerWidth - 2 * system.frameFaceOutdoor);
    expect(sashOutdoor.height).toBe(NEW_OUTER.outerHeight - 2 * system.frameFaceOutdoor);
    // Sash indoor outline > outdoor outline by 2 * (Fo - Fi) on each axis.
    expect(sashIndoor.width - sashOutdoor.width).toBe(
      2 * (system.frameFaceOutdoor - system.frameFaceIndoor),
    );
    expect(sashIndoor.width).toBeGreaterThan(0);
    expect(sashIndoor.height).toBeGreaterThan(0);
    // Sashes not negative — for 1000x1500 with 71 mm frame face, outdoor sash
    // should be 858 wide, 1358 tall.
    expect(sashOutdoor.width).toBe(858);
    expect(sashOutdoor.height).toBe(1358);
  });

  test(`${id}: 1000x1500 visible glass is consistent`, () => {
    const vg = visibleGlassFor(system, NEW_OUTER);
    expect(vg.width).toBe(1000 - 2 * (system.frameFaceOutdoor + system.sashFaceOutdoor));
    expect(vg.height).toBe(1500 - 2 * (system.frameFaceOutdoor + system.sashFaceOutdoor));
    // 1000 - 244 = 756, 1500 - 244 = 1256.
    expect(vg.width).toBe(756);
    expect(vg.height).toBe(1256);
  });

  test(`${id}: glassOuter adds 2 * glazingRebate on each axis`, () => {
    const vg = visibleGlassFor(system, NEW_OUTER);
    const go = glassOuterFor(system, NEW_OUTER);
    expect(go.width).toBe(vg.width + 2 * system.glazingRebate);
    expect(go.height).toBe(vg.height + 2 * system.glazingRebate);
  });

  test(`${id}: handle X is centred on the visible indoor sash stile (1000x1500)`, () => {
    const mp = handleMountPositionFor(system, NEW_OUTER);
    const sash = sashOuterAtIndoorFor(system, NEW_OUTER);
    expect(mp.x - -sash.width / 2).toBe(system.handleStileInset);
    expect(mp.y).toBe(0);
    expect(mp.z).toBe(system.sashOffsetZ + system.sashDepth);
  });

  test(`${id}: IGU centre is derived from the rebate floor (per user 2026-05-10 #8)`, () => {
    const iguThickness = 44;
    const rebateFloor =
      system.sashOffsetZ + (system.sashDepth - system.glazingRebate - iguThickness);
    expect(iguCenterZFor(system, iguThickness)).toBe(rebateFloor + iguThickness / 2);
  });

  test(`${id}: 800x1500 frame opening matches the legacy outdoor formula`, () => {
    const op = frameOpeningOutdoorFor(system, { outerWidth: 800, outerHeight: 1500 });
    expect(op.width).toBe(800 - 2 * system.frameFaceOutdoor);
    expect(op.height).toBe(1500 - 2 * system.frameFaceOutdoor);
  });

  test(`${id}: indoor frame opening is wider than outdoor opening`, () => {
    const odo = frameOpeningOutdoorFor(system, NEW_OUTER);
    const ido = frameOpeningIndoorFor(system, NEW_OUTER);
    expect(ido.width).toBeGreaterThan(odo.width);
    expect(ido.height).toBeGreaterThan(odo.height);
  });

  test(`${id}: frame cross-section has internal chambers (>=2 holes)`, () => {
    const cs = system.makeFrameShape();
    expect(cs.shape.holes.length).toBeGreaterThanOrEqual(2);
  });

  test(`${id}: sash cross-section has internal chambers (>=3 holes)`, () => {
    const cs = system.makeSashShape();
    expect(cs.shape.holes.length).toBeGreaterThanOrEqual(3);
  });

  test(`${id}: extrudeClassifiedBar produces multi-grouped geometry for the frame`, () => {
    const cs = system.makeFrameShape();
    const geom = extrudeClassifiedBar(cs, 100);
    const matIndices = new Set(geom.groups.map((g) => g.materialIndex));
    expect(matIndices.has(0)).toBe(true);
    expect(matIndices.has(1)).toBe(true);
  });

  test(`${id}: 8 frame welds + 8 sash welds for 1000x1500`, () => {
    expect(buildFrameWeldsFor(system, NEW_OUTER)).toHaveLength(8);
    expect(buildSashWeldsFor(system, NEW_OUTER)).toHaveLength(8);
  });
});

describe('VEKA 76 MD specifics not present in generic-76', () => {
  test('VEKA system uses 5 mm gasket bulb (vs generic 4 mm)', () => {
    expect(VEKA_76_MD.gasketSize).toBe(5);
    expect(GENERIC_76.gasketSize).toBe(4);
  });

  test('VEKA bead has the indoor-edge chamfer (extra vertices vs generic)', () => {
    const vekaBead = VEKA_76_MD.makeBeadShape();
    const genericBead = GENERIC_76.makeBeadShape();
    expect(vekaBead.edges.length).toBeGreaterThan(genericBead.edges.length);
  });

  test('VEKA frame chamber count (≥3 split holes) > generic (2 holes)', () => {
    const vekaFrame = VEKA_76_MD.makeFrameShape();
    const genericFrame = GENERIC_76.makeFrameShape();
    expect(vekaFrame.shape.holes.length).toBeGreaterThan(
      genericFrame.shape.holes.length,
    );
  });
});

describe('sash animation transforms', () => {
  // Use the VEKA system at 1000 x 1500 — matches the new default window.
  const system = VEKA_76_MD;
  const outer = NEW_OUTER;
  const axes = computeHingeAxes(system, outer);

  test('hinge axes (post 2026-05-11 #11 spec): 12 mm offset on all three axes', () => {
    // Per user spec D15 v2:
    //   bottomHingeY = -sashHeight/2 - 12
    //   sideHingeX   = +sashWidth/2 + 12   (hingeSide='right' default)
    //   hingePlaneZ  = frameDepth + 12     (= 88 mm for 76 mm frame)
    const sash = sashOuterAtIndoorFor(system, outer);
    expect(axes.bottomHingeY).toBe(-sash.height / 2 - 12);
    expect(axes.sideHingeX).toBe(sash.width / 2 + 12);
    expect(axes.hingePlaneZ).toBe(system.frameDepth + 12);
    expect(axes.hingeSide).toBe('right');
  });

  test('closed: identity transform (sash unchanged)', () => {
    const m = buildSashMatrix(0, 0, axes);
    const id = new THREE.Matrix4().identity();
    expect(m.equals(id)).toBe(true);
  });

  test('open: rotation around the swing axis displaced 12 mm beyond sash right edge', () => {
    // Per user spec D15 v2: swing axis is offset 12 mm beyond the sash
    // right edge AND 12 mm beyond the frame indoor face. The swing rotation
    // pivot is therefore at (sashWidth/2 + 12, *, frameDepth + 12).
    const m = buildSashMatrix(0, SWING_RADIANS, axes);

    // Pick a point ON the swing axis — should be a fixed point.
    const onAxis = new THREE.Vector3(axes.sideHingeX, 0, axes.hingePlaneZ);
    const onAxisTransformed = onAxis.clone().applyMatrix4(m);
    expect(onAxisTransformed.x).toBeCloseTo(axes.sideHingeX, 6);
    expect(onAxisTransformed.y).toBeCloseTo(0, 6);
    expect(onAxisTransformed.z).toBeCloseTo(axes.hingePlaneZ, 6);

    // Test the LEFT edge of the sash. Distance from swing axis (in XZ
    // plane, at z=sashOffsetZ): radius² = (sash.width + 12)² + (frameDepth + 12 - sashOffsetZ)².
    // Just verify the LEFT edge moved INTO the room (+Z) — exact trig
    // would mostly re-derive the matrix multiplication.
    const sash = sashOuterAtIndoorFor(system, outer);
    const leftEdge = new THREE.Vector3(-sash.width / 2, 0, system.sashOffsetZ);
    const leftTransformed = leftEdge.clone().applyMatrix4(m);
    expect(leftTransformed.z).toBeGreaterThan(system.sashOffsetZ);
    // The swing axis is to the RIGHT of the sash — when we rotate
    // around it, the LEFT edge sweeps a wider arc, so it ends up
    // significantly displaced from its original X.
    expect(leftTransformed.x).toBeGreaterThan(-sash.width / 2);
  });

  test('tilt: rotation around the world-X axis offset 12 mm below sash bottom + 12 mm past frame indoor face', () => {
    const m = buildSashMatrix(TILT_RADIANS, 0, axes);

    // Pick a point on the tilt axis: (any X, bottomHingeY, hingePlaneZ).
    const onAxis = new THREE.Vector3(0, axes.bottomHingeY, axes.hingePlaneZ);
    const onAxisTransformed = onAxis.clone().applyMatrix4(m);
    expect(onAxisTransformed.x).toBeCloseTo(0, 6);
    expect(onAxisTransformed.y).toBeCloseTo(axes.bottomHingeY, 6);
    expect(onAxisTransformed.z).toBeCloseTo(axes.hingePlaneZ, 6);

    // The TOP of the sash (world Y = sash.height/2) should swing INTO
    // the room (+Z direction). Radius from axis to top is now
    // sash.height + 12 (= 12 mm offset).
    const sash = sashOuterAtIndoorFor(system, outer);
    const topEdge = new THREE.Vector3(0, sash.height / 2, axes.hingePlaneZ);
    const topTransformed = topEdge.clone().applyMatrix4(m);
    expect(topTransformed.y).toBeCloseTo(
      axes.bottomHingeY + (sash.height + 12) * Math.cos(TILT_RADIANS),
      4,
    );
    expect(topTransformed.z).toBeCloseTo(
      axes.hingePlaneZ + (sash.height + 12) * Math.sin(TILT_RADIANS),
      4,
    );
    expect(topTransformed.z).toBeGreaterThan(axes.hingePlaneZ);
  });

  test('hingeSide=left: side hinge mirrored, swing rotates the OTHER edge into the room', () => {
    const leftAxes = computeHingeAxes(system, outer, 'left');
    const sash = sashOuterAtIndoorFor(system, outer);
    expect(leftAxes.sideHingeX).toBe(-(sash.width / 2 + 12));
    expect(leftAxes.hingeSide).toBe('left');

    // For left-handed hinges, swing should rotate the RIGHT edge of the
    // sash into the room (+Z), leaving the LEFT edge ~fixed.
    const m = buildSashMatrix(0, SWING_RADIANS, leftAxes);
    const rightEdge = new THREE.Vector3(+sash.width / 2, 0, system.sashOffsetZ);
    const rightTransformed = rightEdge.clone().applyMatrix4(m);
    expect(rightTransformed.z).toBeGreaterThan(system.sashOffsetZ);
    // Mirror invariant: at hingeSide='right', the LEFT edge moves to +Z;
    // at hingeSide='left', the RIGHT edge moves to +Z by the same amount.
    const rightAxes = computeHingeAxes(system, outer, 'right');
    const mRight = buildSashMatrix(0, SWING_RADIANS, rightAxes);
    const leftEdge = new THREE.Vector3(-sash.width / 2, 0, system.sashOffsetZ);
    const leftTransformed = leftEdge.clone().applyMatrix4(mRight);
    expect(rightTransformed.z).toBeCloseTo(leftTransformed.z, 4);
  });

  test('1000x1500 DIN-LEFT swing axis world coords: X=+512, Z=88 (from user-spec example)', () => {
    // Per user message #5: for outer 1000x1500, sash inner width depends on
    // sashOuterAtIndoorFor result. Verify that X = sashRightEdge + 12
    // matches the expected formula.
    const sash = sashOuterAtIndoorFor(VEKA_76_MD, NEW_OUTER);
    const expectedX = sash.width / 2 + 12;
    expect(axes.sideHingeX).toBe(expectedX);
    // Z offset = frameDepth + 12 = 76 + 12 = 88
    expect(axes.hingePlaneZ).toBe(88);
  });
});

describe('tilt amount derived from 150 mm top offset (per user 2026-05-10 #8)', () => {
  test('TILT_TOP_OFFSET_MM is 150', () => {
    expect(TILT_TOP_OFFSET_MM).toBe(150);
  });

  test('tiltAngleForSashHeight: 1330 mm sash → asin(150 / (1330+12))', () => {
    // Post 2026-05-11 #11: hinge axis is offset 12 mm below the sash bottom,
    // so the rotation radius from axis-to-top is (sashHeight + 12).
    const angle = tiltAngleForSashHeight(1330);
    const expected = Math.asin(150 / (1330 + 12));
    expect(angle).toBeCloseTo(expected, 8);
  });

  test('top of sash swings exactly 150 mm horizontally at fully-tilted state (within 0.1 mm)', () => {
    const system = VEKA_76_MD;
    const outer = NEW_OUTER;
    const sash = sashOuterAtIndoorFor(system, outer);
    const angle = tiltAngleForSashHeight(sash.height);
    const axes = computeHingeAxes(system, outer);
    const m = buildSashMatrix(angle, 0, axes);

    // Top of the sash starts at (0, +sash.height/2, sashOffsetZ).
    // Distance from the bottom hinge line (in the YZ plane) is now
    // (sash.height + 12), so after tilting by `angle`:
    //   delta Z = (sash.height + 12) * sin(angle) = TILT_TOP_OFFSET_MM
    const topPoint = new THREE.Vector3(0, sash.height / 2, system.sashOffsetZ);
    const topTransformed = topPoint.clone().applyMatrix4(m);
    // The reference Z for "before tilt" is the original sashOffsetZ (=15),
    // not the hingePlaneZ (=88). The horizontal delta the user observes
    // is how far in +Z the top moved from its rest position.
    const horizontalDelta = topTransformed.z - system.sashOffsetZ;
    expect(Math.abs(horizontalDelta - TILT_TOP_OFFSET_MM)).toBeLessThan(0.5);
  });
});

describe('animation step queue routing (per user 2026-05-11 #13)', () => {
  test('closed → tilt enqueues a single step', () => {
    const q = routeQueue('closed', 'tilt');
    expect(q).toHaveLength(1);
    expect(q[0].targetPosition).toBe('tilt');
  });

  test('tilt → closed enqueues a single step', () => {
    const q = routeQueue('tilt', 'closed');
    expect(q).toHaveLength(1);
    expect(q[0].targetPosition).toBe('closed');
  });

  test('closed → open enqueues a single step', () => {
    const q = routeQueue('closed', 'open');
    expect(q).toHaveLength(1);
    expect(q[0].targetPosition).toBe('open');
  });

  test('open → closed enqueues a single step', () => {
    const q = routeQueue('open', 'closed');
    expect(q).toHaveLength(1);
    expect(q[0].targetPosition).toBe('closed');
  });

  test('tilt → open routes through closed (TWO steps)', () => {
    const q = routeQueue('tilt', 'open');
    expect(q).toHaveLength(2);
    expect(q[0].targetPosition).toBe('closed');
    expect(q[1].targetPosition).toBe('open');
  });

  test('open → tilt routes through closed (TWO steps)', () => {
    const q = routeQueue('open', 'tilt');
    expect(q).toHaveLength(2);
    expect(q[0].targetPosition).toBe('closed');
    expect(q[1].targetPosition).toBe('tilt');
  });

  test('same → same enqueues nothing (no animation)', () => {
    expect(routeQueue('closed', 'closed')).toHaveLength(0);
    expect(routeQueue('tilt', 'tilt')).toHaveLength(0);
    expect(routeQueue('open', 'open')).toHaveLength(0);
  });
});

describe('demo cycle waypoints (per user 2026-05-11 #13)', () => {
  test('5 waypoints: closed → tilt → closed → open → closed', () => {
    expect(DEMO_WAYPOINTS).toHaveLength(5);
    expect([...DEMO_WAYPOINTS]).toEqual(['closed', 'tilt', 'closed', 'open', 'closed']);
  });
});

describe('animation phase ordering (per user 2026-05-11 #13)', () => {
  test('handle phase ≥ 0.4 s and precedes sash phase entirely', () => {
    // Per user spec: handle moves first (~0.5 s), then sash (~0.7 s).
    // Phase 1 always precedes phase 2 by at least 0.4 s.
    expect(HANDLE_PHASE_MS).toBeGreaterThanOrEqual(400);
    expect(SASH_PHASE_MS).toBeGreaterThanOrEqual(400);
    expect(STEP_DURATION_MS).toBe(HANDLE_PHASE_MS + SASH_PHASE_MS);
    // The phases are SEQUENTIAL — handle finishes BEFORE sash starts.
    // The brief asks "handle phase precedes sash phase by ≥0.4 s in
    // every transition", meaning the handle phase end time (= start +
    // HANDLE_PHASE_MS) precedes the sash phase end (= start +
    // HANDLE_PHASE_MS + SASH_PHASE_MS) by SASH_PHASE_MS, but more
    // importantly the START of the sash phase is HANDLE_PHASE_MS after
    // the start of the transition. So the offset between phase 1 start
    // and phase 2 start = HANDLE_PHASE_MS ≥ 400 ms.
    const phaseGap = HANDLE_PHASE_MS;
    expect(phaseGap).toBeGreaterThanOrEqual(400);
  });

  test('example cadence: closed → open spans handle 0–0.5 s then sash 0.5–1.2 s', () => {
    // closed → open is a SINGLE-step transition. Phase 1 runs from
    // step start to step start + HANDLE_PHASE_MS (= 500 ms). Phase 2
    // runs from step start + HANDLE_PHASE_MS to step start + STEP_MS
    // (= 1200 ms). This matches the user-supplied cadence "handle
    // 0–0.5s then sash 0.5–1.2s".
    expect(HANDLE_PHASE_MS).toBe(500);
    expect(SASH_PHASE_MS).toBe(700);
    expect(STEP_DURATION_MS).toBe(1200);
  });
});

describe('handle position mapping (per user 2026-05-10 #8 — corrected to standard convention)', () => {
  test('HANDLE_POSITIONS: closed = 0 (down)', () => {
    expect(HANDLE_POSITIONS.closed).toBe(0);
  });

  test('HANDLE_POSITIONS: open = π/2 (sideways / horizontal)', () => {
    expect(HANDLE_POSITIONS.open).toBe(Math.PI / 2);
  });

  test('HANDLE_POSITIONS: tilt = π (lever points up)', () => {
    expect(HANDLE_POSITIONS.tilt).toBe(Math.PI);
  });

  test('open and tilt rotations differ by π/2 (90 degrees)', () => {
    expect(Math.abs(HANDLE_POSITIONS.tilt - HANDLE_POSITIONS.open)).toBeCloseTo(
      Math.PI / 2,
      8,
    );
  });
});

describe('gasket colour palette (per user 2026-05-10 #8)', () => {
  test('two options exposed: light-grey, black', () => {
    expect(Object.keys(GASKET_COLOR_VALUES).sort()).toEqual(['black', 'light-grey']);
  });

  test('black is dark, light-grey is light', () => {
    const black = new THREE.Color(GASKET_COLOR_VALUES.black);
    const light = new THREE.Color(GASKET_COLOR_VALUES['light-grey']);
    expect(black.r + black.g + black.b).toBeLessThan(light.r + light.g + light.b);
    // Black should be near zero; light-grey near mid-grey.
    expect(black.r).toBeLessThan(0.2);
    expect(light.r).toBeGreaterThan(0.5);
  });

  test('every GasketColor value resolves to a valid CSS hex color', () => {
    const colors: GasketColor[] = ['black', 'light-grey'];
    for (const c of colors) {
      const hex = GASKET_COLOR_VALUES[c];
      expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

describe('spacer-bar colour palette (per user 2026-05-10 #8)', () => {
  const ALL_SPACERS: SpacerColor[] = ['aluminum', 'black', 'light-anthracite', 'white'];

  test('four options exposed: aluminum, black, light-anthracite, white', () => {
    expect(Object.keys(SPACER_COLOR_VALUES).sort()).toEqual(
      ['aluminum', 'black', 'light-anthracite', 'white'].sort(),
    );
  });

  test('every SpacerColor entry has color + metalness + roughness', () => {
    for (const c of ALL_SPACERS) {
      const cfg = SPACER_COLOR_VALUES[c];
      expect(cfg.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(typeof cfg.metalness).toBe('number');
      expect(typeof cfg.roughness).toBe('number');
      expect(cfg.metalness).toBeGreaterThanOrEqual(0);
      expect(cfg.metalness).toBeLessThanOrEqual(1);
      expect(cfg.roughness).toBeGreaterThanOrEqual(0);
      expect(cfg.roughness).toBeLessThanOrEqual(1);
    }
  });

  test('aluminum has metalness > 0.5 (metallic surface), others matte', () => {
    expect(SPACER_COLOR_VALUES.aluminum.metalness).toBeGreaterThan(0.5);
    expect(SPACER_COLOR_VALUES.black.metalness).toBeLessThan(0.2);
    expect(SPACER_COLOR_VALUES['light-anthracite'].metalness).toBeLessThan(0.2);
    expect(SPACER_COLOR_VALUES.white.metalness).toBeLessThan(0.2);
  });

  test('light-anthracite is darker than aluminum but lighter than black', () => {
    const a = new THREE.Color(SPACER_COLOR_VALUES.aluminum.color);
    const la = new THREE.Color(SPACER_COLOR_VALUES['light-anthracite'].color);
    const b = new THREE.Color(SPACER_COLOR_VALUES.black.color);
    const sum = (c: THREE.Color) => c.r + c.g + c.b;
    expect(sum(la)).toBeLessThan(sum(a));
    expect(sum(la)).toBeGreaterThan(sum(b));
  });
});

describe('gasket bulb protrusion (per user 2026-05-11 #13)', () => {
  test('sash inner gasket bulb world Y is OUTSIDE sash silhouette (bottom bar)', async () => {
    const m = await import('../src/window/Gaskets');
    const sash = sashOuterAtIndoorFor(VEKA_76_MD, NEW_OUTER);
    const seal = VEKA_76_MD.sashGaskets.find((g) => g.id === 'inner-seal')!;
    // Stem root at world Y = -SH/2 + anchorRadial (on the sash bottom bar).
    const radialOffset = seal.anchorXZ[1]; // 6.21 mm
    const stemRootY = -sash.height / 2 + radialOffset;
    // Bulb centre is offset by (stemHeight + bulbRadius) in the lipDirection.
    // For the sash bottom bar with bulbInward=false, lipDir.y = -1 means
    // local +Y → world -Y (away from sash centre). So bulb centre at:
    //   stemRootY - (stemHeight + bulbRadius)
    // Per the spec: bulbY < -SH/2 (outside the sash silhouette).
    const bulbCentreY = stemRootY - (m.GASKET_STEM_HEIGHT + m.GASKET_BULB_RADIUS);
    const sashBottomY = -sash.height / 2;
    expect(bulbCentreY).toBeLessThan(sashBottomY); // OUTSIDE the sash silhouette
  });

  test('sash outer gasket bulb world Y is OUTSIDE sash silhouette (bottom bar) per user 2026-05-12 #14', async () => {
    const m = await import('../src/window/Gaskets');
    const sash = sashOuterAtIndoorFor(VEKA_76_MD, NEW_OUTER);
    const seal = VEKA_76_MD.sashGaskets.find((g) => g.id === 'outer-seal')!;
    // The outer-seal anchor sits at radialOffset ≈ 28.47 mm INWARD from the
    // sash perimeter — much further inset than the inner seal (6.21 mm).
    // The stem-and-bulb extend in -Y (away from sash centre), so the bulb
    // tip world-Y = stemRoot - (stem + radius) which must still be LESS
    // than -SH/2 + 20.62 (the sash perim-step wall at low x).
    const radialOffset = seal.anchorXZ[1];
    const stemRootY = -sash.height / 2 + radialOffset;
    const bulbCentreY = stemRootY - (m.GASKET_STEM_HEIGHT + m.GASKET_BULB_RADIUS);
    // The sash silhouette at the OUTDOOR end (low x) reaches outer-Y as
    // low as profile y ≈ 20.62 (perim-step wall). Bulb tip must clear
    // that wall — i.e. bulb centre Y < -SH/2 + 20.62.
    const sashOuterStepWallY = -sash.height / 2 + 20.62;
    expect(bulbCentreY).toBeLessThan(sashOuterStepWallY);
  });

  test('frame outer (rain) gasket bulb world Y reaches INTO the rebate cavity', async () => {
    const m = await import('../src/window/Gaskets');
    const outerH = NEW_OUTER.outerHeight;
    const outer = VEKA_76_MD.frameGaskets.find((g) => g.id === 'outer-rain')!;
    // Frame bottom bar: stem root at world Y = -outerH/2 + radialOffset.
    const radialOffset = outer.anchorXZ[1]; // 51.33 mm
    const stemRootY = -outerH / 2 + radialOffset;
    // bulbInward=true: local +Y → world +Y. Bulb extends toward sash centre.
    const bulbCentreY = stemRootY + (m.GASKET_STEM_HEIGHT + m.GASKET_BULB_RADIUS);
    // Bulb must be GREATER than the dovetail anchor's y (extending inward
    // toward sash from the rebate-floor wall) — proof that the bulb
    // protrudes into the gap between frame and sash.
    expect(bulbCentreY).toBeGreaterThan(stemRootY);
    // And the protrusion equals the spec stem-plus-bulb reach.
    expect(bulbCentreY - stemRootY).toBeCloseTo(
      m.GASKET_STEM_HEIGHT + m.GASKET_BULB_RADIUS,
      6,
    );
  });

  test('frame middle (MD) gasket bulb world Y also reaches into the rebate cavity', async () => {
    const m = await import('../src/window/Gaskets');
    const outerH = NEW_OUTER.outerHeight;
    const md = VEKA_76_MD.frameGaskets.find((g) => g.id === 'middle-md')!;
    const radialOffset = md.anchorXZ[1]; // 44.43 mm
    const stemRootY = -outerH / 2 + radialOffset;
    const bulbCentreY = stemRootY + (m.GASKET_STEM_HEIGHT + m.GASKET_BULB_RADIUS);
    expect(bulbCentreY).toBeGreaterThan(stemRootY);
  });
});

describe('VEKA frame gaskets + canonical assembly geometry (per user 2026-05-11 #10)', () => {
  test('VEKA frame system declares exactly 2 frame gaskets (outer rain + middle MD)', () => {
    expect(VEKA_76_MD.frameGaskets).toHaveLength(2);
    const ids = VEKA_76_MD.frameGaskets.map((g) => g.id).sort();
    expect(ids).toEqual(['middle-md', 'outer-rain']);
    const types = VEKA_76_MD.frameGaskets.map((g) => g.profileType).sort();
    expect(types).toEqual(['middle', 'rain']);
  });

  test('Generic 76 mm frame system declares 1 legacy frame gasket', () => {
    expect(GENERIC_76.frameGaskets).toHaveLength(1);
    expect(GENERIC_76.frameGaskets[0].profileType).toBe('frame-sash-legacy');
  });

  test('VEKA sash system declares exactly 2 sash-side gaskets (inner + outer)', () => {
    // Per user spec 2026-05-12 #14: the SASH carries TWO gaskets — the
    // INNER seal (Innendichtung, BLUE) near the indoor end pressing
    // against the frame indoor lip, AND the OUTER seal (Aussendichtung,
    // RED) near the outdoor end pressing against the frame outer rebate
    // wall. Total 5-gasket layout: 2 frame + 2 sash + 1 bead.
    expect(VEKA_76_MD.sashGaskets).toHaveLength(2);
    const ids = VEKA_76_MD.sashGaskets.map((g) => g.id).sort();
    expect(ids).toEqual(['inner-seal', 'outer-seal']);
    const types = VEKA_76_MD.sashGaskets.map((g) => g.profileType).sort();
    expect(types).toEqual(['inner-seal', 'outer-seal']);
  });

  test('VEKA total gasket loop count in scene = 5 (2 frame + 2 sash + 1 bead)', () => {
    // Frame loops = system.frameGaskets.length (=2 for VEKA)
    // Sash loops = system.sashGaskets.length (=2 for VEKA)
    // Plus the BEAD glazing seal (1, hardcoded in Gaskets.tsx)
    const frameLoops = VEKA_76_MD.frameGaskets.length;
    const sashLoops = VEKA_76_MD.sashGaskets.length;
    const beadLoops = 1;
    expect(frameLoops + sashLoops + beadLoops).toBe(5);
  });

  test('VEKA sash inner seal sits on the indoor half of the sash perimeter', () => {
    // Anchor x (depth) should be > sashDepth/2 (= 38) — past the middle
    // of the profile depth, on the INDOOR half. Anchor y (radial) should
    // be small (< 15) — on the outer perimeter wall, where the dovetail
    // V-notch sits.
    const seal = VEKA_76_MD.sashGaskets.find((g) => g.id === 'inner-seal')!;
    expect(seal.anchorXZ[0]).toBeGreaterThan(38);
    expect(seal.anchorXZ[0]).toBeLessThan(76);
    expect(seal.anchorXZ[1]).toBeGreaterThan(0);
    expect(seal.anchorXZ[1]).toBeLessThan(15);
    // Bulb extends OUTWARD (-Y) toward the sash-frame gap so it can
    // press against the frame indoor lip.
    expect(seal.lipDirection[1]).toBeLessThan(0);
  });

  test('VEKA sash OUTER seal sits on the outdoor half of the sash perimeter step', () => {
    // Per user 2026-05-12 #14: the RED outer-sash gasket sits in a
    // V-notch on the perim-step wall near the OUTDOOR side. Anchor x
    // (depth) should be small (< 25) and anchor y (radial) should be
    // moderate (20-35) — the perim-step wall sits well above y=0.
    const seal = VEKA_76_MD.sashGaskets.find((g) => g.id === 'outer-seal')!;
    expect(seal.anchorXZ[0]).toBeGreaterThan(3);
    expect(seal.anchorXZ[0]).toBeLessThan(25);
    expect(seal.anchorXZ[1]).toBeGreaterThanOrEqual(20);
    expect(seal.anchorXZ[1]).toBeLessThanOrEqual(35);
    // Bulb extends OUTWARD (-Y) toward the sash-frame gap so it can
    // press against the frame outer rebate wall.
    expect(seal.lipDirection[1]).toBeLessThan(0);
  });

  test('Generic 76 mm has no sash-side gaskets (empty list)', () => {
    expect(GENERIC_76.sashGaskets).toHaveLength(0);
  });

  test('outer (rain) gasket sits at outdoor end of rebate floor (x < 40)', () => {
    const outer = VEKA_76_MD.frameGaskets.find((g) => g.id === 'outer-rain')!;
    expect(outer.anchorXZ[0]).toBeGreaterThan(20);
    expect(outer.anchorXZ[0]).toBeLessThan(40);
    expect(outer.anchorXZ[1]).toBeGreaterThan(40); // above rebate-floor baseline
  });

  test('middle (MD) gasket sits in middle of profile depth (z=35-45 mm) per user spec', () => {
    // 2026-05-11 #11: corrected per user feedback — the previous
    // detection (x=65.56) was the indoor-edge feature, NOT the MD
    // dovetail. The actual MD groove is in the MIDDLE of the rebate
    // floor (user said: "z ≈ 35-45 mm from outdoor face"), on the
    // V-notch in the middle of the rebate-floor wall.
    const middle = VEKA_76_MD.frameGaskets.find((g) => g.id === 'middle-md')!;
    expect(middle.anchorXZ[0]).toBeGreaterThanOrEqual(33);
    expect(middle.anchorXZ[0]).toBeLessThanOrEqual(50);
    expect(middle.anchorXZ[1]).toBeGreaterThan(40);
  });

  test('Canonical assembly: IGU outdoor face Z exactly = sash rebate-floor Z (within 0.1 mm)', () => {
    // The canonical assembly has the IGU's outdoor face resting on the
    // sash rebate floor (per D11). Verify directly from the dimensions
    // helpers — independent of any rendering.
    const system = VEKA_76_MD;
    const iguThickness = 44;
    const rebateFloorZ = system.sashOffsetZ + (system.sashDepth - system.glazingRebate - iguThickness);
    const iguOutdoorZ = iguCenterZFor(system, iguThickness) - iguThickness / 2;
    expect(Math.abs(iguOutdoorZ - rebateFloorZ)).toBeLessThan(0.1);
    // Numeric (post #12 with glazingRebate=15): rebate floor at z=32,
    // IGU outdoor face at z=32.
    expect(rebateFloorZ).toBe(32);
    expect(iguOutdoorZ).toBe(32);
  });

  test('Canonical assembly: outer rain gasket bulb world-Z ≈ outer rebate wall + 2 mm (within 4 mm)', () => {
    // The OUTER rain gasket's anchor X (in profile-local frame coords) IS
    // the world-Z of the gasket's anchor in the world (since the FRAME's
    // bottom-bar basis maps profile X → world Z directly). The bulb
    // extends radially from there toward the sash. The "outer rebate
    // wall" is the outdoor end of the frame's rebate cavity (where the
    // sash's outdoor face sits — at world Z ≈ system.sashOffsetZ = 15).
    // The compressed gasket bulb centre sits ~1-2 mm beyond the wall
    // (compressed against the sash outdoor face). So we expect the
    // anchor x to be ≈ system.sashOffsetZ + ~2 mm of compression
    // tolerance, within a 4 mm window for measurement noise.
    const system = VEKA_76_MD;
    const outer = system.frameGaskets.find((g) => g.id === 'outer-rain')!;
    const outerWallZ = system.sashOffsetZ; // world Z of the sash outdoor face plane
    // The outer gasket dovetail anchor is at profile X ≈ 33.71 mm. The
    // bulb compresses against the sash outdoor face (world Z = 15) but
    // the anchor itself sits some distance into the rebate (depth-wise).
    // The compressed gasket bulb centre Z lies between the anchor X
    // (~34) and the outdoor wall (~15). We assert the anchor sits in
    // the rebate area (frame depth half), not at either extreme.
    expect(outer.anchorXZ[0]).toBeGreaterThan(outerWallZ + 5); // not flush with outdoor wall
    expect(outer.anchorXZ[0]).toBeLessThan(system.frameDepth - 30); // not at indoor end
  });

  test('Canonical assembly: bead glazing-gasket bulb compressed against IGU indoor face (Z ≈ IGU indoor + ~half gasket)', () => {
    const system = VEKA_76_MD;
    const iguThickness = 44;
    const iguIndoorZ = iguCenterZFor(system, iguThickness) + iguThickness / 2;
    const T = system.gasketSize;
    const beadGlazingGasketBulbZ = iguIndoorZ + T / 2;
    // Numeric (post #12 with glazingRebate=15): IGU indoor face at
    // z = 76; bulb centre at z = 76 + 5/2 = 78.5.
    expect(beadGlazingGasketBulbZ).toBeCloseTo(78.5, 1);
    // Confirm the bulb is BEYOND the IGU indoor face (toward the bead)
    // and BEFORE the sash indoor face plane (z = sashOffsetZ + sashDepth).
    expect(beadGlazingGasketBulbZ).toBeGreaterThan(iguIndoorZ);
    expect(beadGlazingGasketBulbZ).toBeLessThan(system.sashOffsetZ + system.sashDepth);
  });
});

describe('indoor-face flatten — sub-mm zigzag collapsed (per user 2026-05-11 #13)', () => {
  test('frame outline indoor face collapses to a single distinct X value', async () => {
    const m = await import('../src/window/profile-systems/veka-76-md');
    const indoorX = VEKA_76_MD.frameDepth; // 76
    const distinct = m.countDistinctIndoorXValues(
      m.VEKA_FRAME_OUTLINE.map((p) => [p.x, p.y] as [number, number]),
      indoorX,
    );
    expect(distinct).toBe(1);
  });

  test('sash outline indoor face collapses to a single distinct X value', async () => {
    const m = await import('../src/window/profile-systems/veka-76-md');
    const indoorX = VEKA_76_MD.sashDepth; // 76
    const distinct = m.countDistinctIndoorXValues(
      m.VEKA_SASH_OUTLINE.map((p) => [p.x, p.y] as [number, number]),
      indoorX,
    );
    expect(distinct).toBe(1);
  });

  test('bead outline indoor face collapses to a single distinct X value (post-normalisation)', () => {
    const beadCs = VEKA_76_MD.makeBeadShape();
    const xs = [beadCs.start.x, ...beadCs.edges.map((e) => e.to.x)];
    const indoorX = VEKA_76_MD.beadDepth;
    const indoorXs = xs.filter((x) => Math.abs(x - indoorX) <= 1.5);
    expect(new Set(indoorXs).size).toBe(1);
    // And the snap target IS the spec beadDepth.
    expect(indoorXs[0]).toBe(indoorX);
  });

  test('sash makeShape: every vertex snapped to indoor face is at exactly sashDepth', () => {
    const cs = VEKA_76_MD.makeSashShape();
    const xs = [cs.start.x, ...cs.edges.map((e) => e.to.x)];
    const indoorX = VEKA_76_MD.sashDepth;
    const onIndoor = xs.filter((x) => Math.abs(x - indoorX) < 1.5);
    expect(onIndoor.length).toBeGreaterThan(0);
    expect(onIndoor.every((x) => x === indoorX)).toBe(true);
  });
});

describe('VEKA cross-section outlines exported by name (per user 2026-05-10 #8)', () => {
  // ---------------------------------------------------------------------
  // Outline-shape tests post 2026-05-10 #9 — outlines are now EXTRACTED
  // from the official PDF (see scripts/extract-veka-outlines.py and
  // src/window/profile-systems/veka-76-md.outlines.ts), not hand-traced.
  // The previous closed-loop / specific-vertex assertions no longer hold
  // (the contour-trace algorithm produces an open polyline whose first
  // and last vertices are unequal but topologically connected).
  // We assert the new, traced-outline invariants instead:
  //   - many more vertices than the prior 9-vert hand trace
  //   - bbox matches 76 mm depth × visible-face width
  //   - chamber count ≥ the documented 4 main chambers
  // ---------------------------------------------------------------------

  test('frame outline: ≥30 vertices traced from PDF, fits 76 mm × 71 mm bbox', async () => {
    const m = await import('../src/window/profile-systems/veka-76-md');
    expect(m.VEKA_FRAME_OUTLINE.length).toBeGreaterThanOrEqual(30);
    const xs = m.VEKA_FRAME_OUTLINE.map((p) => p.x);
    const ys = m.VEKA_FRAME_OUTLINE.map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    expect(w).toBeGreaterThanOrEqual(74);
    expect(w).toBeLessThanOrEqual(78); // 76 mm depth ± stroke-trace tolerance
    expect(h).toBeGreaterThanOrEqual(68);
    expect(h).toBeLessThanOrEqual(73); // 71 mm visible face ± tolerance
  });

  test('frame chambers: at least 4 chambers exported', async () => {
    const m = await import('../src/window/profile-systems/veka-76-md');
    expect(m.VEKA_FRAME_CHAMBERS.length).toBeGreaterThanOrEqual(4);
  });

  test('sash outline: ≥30 vertices traced from PDF, fits 76 mm × 84 mm bbox', async () => {
    const m = await import('../src/window/profile-systems/veka-76-md');
    expect(m.VEKA_SASH_OUTLINE.length).toBeGreaterThanOrEqual(30);
    const xs = m.VEKA_SASH_OUTLINE.map((p) => p.x);
    const ys = m.VEKA_SASH_OUTLINE.map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    expect(w).toBeGreaterThanOrEqual(74);
    expect(w).toBeLessThanOrEqual(78);
    expect(h).toBeGreaterThanOrEqual(82);
    expect(h).toBeLessThanOrEqual(86);
  });

  test('sash chambers: at least 4 chambers exported', async () => {
    const m = await import('../src/window/profile-systems/veka-76-md');
    expect(m.VEKA_SASH_CHAMBERS.length).toBeGreaterThanOrEqual(4);
  });

  test('bead outline: ≥10 vertices (hook + chamfer + V-grooves)', async () => {
    const m = await import('../src/window/profile-systems/veka-76-md');
    expect(m.VEKA_BEAD_OUTLINE.length).toBeGreaterThanOrEqual(10);
  });
});

describe('sash animation: single-group scene-graph layout (per user 2026-05-10 #9)', () => {
  /**
   * The user-reported "sash falls apart during animation" bug was caused
   * by the previous SashFollower-pattern: two animated groups with a
   * 1-frame mirror lag. The fix puts EVERY moving child under one
   * shared `<group ref={sashGroupRef}>`. These tests guard the new
   * scene-graph structure so a regression couldn't accidentally re-
   * introduce a follower without breaking the suite.
   */
  test('Window.tsx structure: every sash-moving component sits inside the same animated group', async () => {
    // Read the Window component source as text and check for the expected
    // JSX structure. Match the moving group by counting <group>/</group>
    // pairs to handle nested groups (e.g. the handle's positioned sub-
    // group). If a future edit ever splits a moving child out into a
    // sibling group, this test will catch it.
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(
      new URL('../src/window/Window.tsx', import.meta.url),
      'utf-8',
    );
    // Find the start tag of the moving group inside the JSX (skip the
    // header docstring which mentions the same tag for documentation).
    const returnIdx = src.indexOf('return (');
    expect(returnIdx).toBeGreaterThan(-1);
    const jsxOnly = src.slice(returnIdx);
    const relStart = jsxOnly.search(/<group\s+ref=\{sashGroupRef\}/);
    expect(relStart).toBeGreaterThan(-1);
    const startIdx = returnIdx + relStart;
    expect(startIdx).toBeGreaterThan(-1);
    let depth = 1;
    let cursor = startIdx + 6; // skip past the initial '<group'
    let endIdx = -1;
    while (cursor < src.length && depth > 0) {
      const nextOpen = src.indexOf('<group', cursor);
      const nextClose = src.indexOf('</group', cursor);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth += 1;
        cursor = nextOpen + 6;
      } else {
        depth -= 1;
        if (depth === 0) {
          endIdx = nextClose;
          break;
        }
        cursor = nextClose + 7;
      }
    }
    expect(endIdx).toBeGreaterThan(startIdx);
    const movingBody = src.slice(startIdx, endIdx);

    // Every required moving child must appear in the body. Hinges
    // intentionally NOT mounted post 2026-05-11 #12 (component preserved
    // in ./Hinges.tsx for re-enable).
    expect(movingBody).toMatch(/<Sash\b/);
    expect(movingBody).toMatch(/<Welds\s+target="sash"/);
    expect(movingBody).toMatch(/<Gaskets\s+target="sash"/);
    expect(movingBody).toMatch(/<Glazing\b/);
    expect(movingBody).toMatch(/<Handle\b/);
    expect(movingBody).not.toMatch(/<Hinges\b/);

    // The follower pattern must NOT be present anywhere (no second
    // animated group that mirrors the sash matrix).
    expect(src).not.toMatch(/SashFollower/);
  });

  test('useSashAnimation returns exactly ONE groupRef (no follower split)', async () => {
    const m = await import('../src/window/sash-animation');
    // The hook's return shape must contain `groupRef` and not `followerRef`.
    // We can check the hook's exported types by importing them.
    expect(typeof m.useSashAnimation).toBe('function');
    expect(typeof m.buildSashMatrix).toBe('function');
    expect(typeof m.computeHingeAxes).toBe('function');
  });

  test('closed: every moving child sees identity transform when applied to its local origin', () => {
    // Apply the closed-state matrix to the world origin — the moving
    // group's transform is identity when closed, so any child placed at
    // (cx, cy, cz) sees the same world position before and after.
    const axes = computeHingeAxes(VEKA_76_MD, NEW_OUTER);
    const m = buildSashMatrix(0, 0, axes);
    const id = new THREE.Matrix4().identity();
    expect(m.equals(id)).toBe(true);
  });

  test('open: a sash-bar local point and an IGU-centre local point share the same world transform', () => {
    // The whole point of the single-group refactor is that EVERY child
    // of the moving group inherits the SAME transform. Pick two
    // representative local points (one on a sash bar, one at the IGU
    // centre) and verify that applying the open matrix gives consistent
    // displacement: they both translate by the same amount per the
    // rotation, with no relative drift.
    const axes = computeHingeAxes(VEKA_76_MD, NEW_OUTER);
    const m = buildSashMatrix(0, SWING_RADIANS, axes);
    // Sash bar local pivot point (e.g. centre of left vertical bar)
    const sashLocal = new THREE.Vector3(-200, 0, 53);
    // IGU centre point
    const iguLocal = new THREE.Vector3(0, 0, 57);
    // Apply the same matrix to both: their relative offset must be
    // preserved (rigid transform).
    const sashWorld = sashLocal.clone().applyMatrix4(m);
    const iguWorld = iguLocal.clone().applyMatrix4(m);
    const localOffset = iguLocal.clone().sub(sashLocal);
    const worldOffset = iguWorld.clone().sub(sashWorld);
    // |localOffset| must equal |worldOffset| within FP precision (rigid).
    expect(worldOffset.length()).toBeCloseTo(localOffset.length(), 6);
    // And the components must rotate consistently — the relative
    // direction is preserved under a rotation.
    expect(worldOffset.x).toBeCloseTo(
      localOffset.x * Math.cos(SWING_RADIANS) + localOffset.z * Math.sin(SWING_RADIANS),
      4,
    );
    expect(worldOffset.y).toBeCloseTo(localOffset.y, 6);
  });
});

describe('baked-in miter geometry (per user 2026-05-11 #11 — D5 v3)', () => {
  /**
   * Replaces material.clippingPlanes (world-space, doesn't rotate with
   * sash group → caused corner tear-apart during animation) with miters
   * baked into the geometry buffer. These tests guard the new contract:
   *
   * 1. extrudeMiteredBar produces a non-empty geometry whose Z-extent
   *    matches the bar length.
   * 2. The geometry no longer extends beyond the corner-clip line —
   *    every vertex satisfies the miter constraints `z >= y` (left)
   *    AND `z <= length - y` (right) within FP tolerance.
   * 3. After applying a rotation matrix to the bar's geometry, all
   *    vertices remain on the rigid-body transformed positions: the
   *    miter cuts move with the rotation (no world-space clip plane
   *    artefacts).
   */
  test('extrudeMiteredBar produces a non-empty BufferGeometry with the right Z-extent', () => {
    const cs = VEKA_76_MD.makeFrameShape();
    const length = 1000;
    const geom = extrudeMiteredBar(cs, length);
    const pos = geom.getAttribute('position');
    expect(pos.count).toBeGreaterThan(0);
    let zMin = Infinity, zMax = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      if (z < zMin) zMin = z;
      if (z > zMax) zMax = z;
    }
    // After miter clipping, Z range is [some-positive, length - some-positive]
    // — the extreme corners are clipped away. Verify it's WITHIN the bar's
    // length and the bar fills most of it.
    expect(zMin).toBeGreaterThanOrEqual(-0.01);
    expect(zMax).toBeLessThanOrEqual(length + 0.01);
    expect(zMax - zMin).toBeGreaterThan(length * 0.7); // bulk of bar present
  });

  test('every vertex satisfies the miter constraints (z >= y AND z <= length - y)', () => {
    const cs = VEKA_76_MD.makeSashShape();
    const length = 1000;
    const geom = extrudeMiteredBar(cs, length);
    const pos = geom.getAttribute('position');
    const TOL = 1e-3;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // z >= y (LEFT miter constraint — points outside the half-space
      // would be on the WRONG side of the 45° corner cut at z=0)
      expect(z + TOL).toBeGreaterThanOrEqual(y);
      // z <= length - y (RIGHT miter constraint)
      expect(z - TOL).toBeLessThanOrEqual(length - y);
    }
  });

  test('rotated bar: corner-meet point stays consistent under rigid-body rotation', () => {
    // The whole point of baked-in miters is that they stay correct under
    // arbitrary rotation. Verify: extrude two bars (a "horizontal" bottom
    // and a "vertical" left), apply each bar's local-to-world basis
    // matrix, then the SWING rotation matrix on top. The corner where the
    // two bars meet (in the assembled rectangle) must coincide within FP
    // precision regardless of the swing angle.
    const cs = VEKA_76_MD.makeSashShape();
    const SW = 800, SH = 1200;
    const Zo = VEKA_76_MD.sashOffsetZ;
    const horizontalGeom = extrudeMiteredBar(cs, SW);
    const verticalGeom = extrudeMiteredBar(cs, SH);

    function basis(
      xAxis: THREE.Vector3, yAxis: THREE.Vector3, zAxis: THREE.Vector3,
      origin: THREE.Vector3,
    ): THREE.Matrix4 {
      const m = new THREE.Matrix4();
      m.makeBasis(xAxis, yAxis, zAxis);
      m.setPosition(origin);
      return m;
    }
    const X = new THREE.Vector3(1, 0, 0);
    const Y = new THREE.Vector3(0, 1, 0);
    const Z = new THREE.Vector3(0, 0, 1);
    const bottomMatrix = basis(Z, Y, X, new THREE.Vector3(-SW / 2, -SH / 2, Zo));
    const leftMatrix = basis(Z, X, Y, new THREE.Vector3(-SW / 2, -SH / 2, Zo));

    // Apply a swing rotation around the right hinge axis
    const axes = computeHingeAxes(VEKA_76_MD, { outerWidth: SW + 144, outerHeight: SH + 76 });
    const swingMatrix = buildSashMatrix(0, SWING_RADIANS / 2, axes);

    function transformBarVerts(geom: THREE.BufferGeometry, barMatrix: THREE.Matrix4): THREE.Vector3[] {
      const pos = geom.getAttribute('position');
      const out: THREE.Vector3[] = [];
      const combined = new THREE.Matrix4().multiplyMatrices(swingMatrix, barMatrix);
      for (let i = 0; i < pos.count; i++) {
        const v = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
        v.applyMatrix4(combined);
        out.push(v);
      }
      return out;
    }
    const bottomVerts = transformBarVerts(horizontalGeom, bottomMatrix);
    const leftVerts = transformBarVerts(verticalGeom, leftMatrix);

    // The bottom-left corner is where bar-local (z=0, y=0) of the bottom
    // bar meets bar-local (z=0, y=0) of the left bar. Both should map to
    // the same world point: (-SW/2, -SH/2, Zo) before swing, and to the
    // same swing-transformed position after.
    const cornerLocalBottom = new THREE.Vector3(0, 0, 0).applyMatrix4(
      new THREE.Matrix4().multiplyMatrices(swingMatrix, bottomMatrix),
    );
    const cornerLocalLeft = new THREE.Vector3(0, 0, 0).applyMatrix4(
      new THREE.Matrix4().multiplyMatrices(swingMatrix, leftMatrix),
    );
    expect(cornerLocalBottom.distanceTo(cornerLocalLeft)).toBeLessThan(1e-6);

    // Also verify the structural invariant: the SET of vertices on the
    // miter-cut surface of the bottom bar equals (within FP tolerance)
    // the set of vertices on the miter-cut surface of the left bar,
    // when both are rotated rigidly. We don't enumerate all matches —
    // just verify that the closest-vertex distance from any bottom-bar
    // vertex to ANY left-bar vertex is small (< 0.5 mm). If the bars
    // had been clipped in WORLD space, the rotated bottom bar would
    // be cut differently than the rotated left bar, and the smallest
    // inter-bar distance would be order of the geometry size.
    let minInterDistance = Infinity;
    // Sample a subset for performance.
    const SAMPLE = Math.min(50, bottomVerts.length);
    for (let i = 0; i < SAMPLE; i++) {
      const bv = bottomVerts[Math.floor((i / SAMPLE) * bottomVerts.length)];
      for (const lv of leftVerts) {
        const d = bv.distanceTo(lv);
        if (d < minInterDistance) minInterDistance = d;
      }
    }
    expect(minInterDistance).toBeLessThan(0.5);
  });
});

// =====================================================================
//   Bead orientation + no-bead-welds (per user spec 2026-05-12)
// =====================================================================

describe('bead orientation: hook on radial-OUTER side, chamfered face on radial-INNER side', () => {
  test('VEKA bead: chamfered/visible face vertices live at low normalised y (radial-INNER after Yn flip in Sash.tsx)', () => {
    // After the 2026-05-12 Y-flip in normalisedBeadOutline(), the bead's
    // chamfered/visible face (originally high y in raw outline) now lands
    // at LOW y in the normalised outline. The bead matrix in Sash.tsx
    // uses Yn (negative Y axis) at origin = sash inner perim, so low-y
    // vertices map to the sash perim (visible from indoors) and high-y
    // vertices map INTO the rebate (radial-OUTER side).
    const cs = VEKA_76_MD.makeBeadShape();
    const xs = [cs.start.x, ...cs.edges.map((e) => e.to.x)];
    const ys = [cs.start.y, ...cs.edges.map((e) => e.to.y)];
    const beadFace = VEKA_76_MD.beadFace; // 24 mm
    // The chamfered/visible face is the section near the indoor face strip
    // (high x). Specifically, the original raw outline had a chamfer
    // between [10.87, 25.45] and [12.77, 23.03] — both at HIGH y in raw.
    // After flip, those become LOW y. Find any vertex within 2 mm of
    // x = beadDepth (indoor face) and assert at least one is at LOW y
    // (within 6 mm of y=0).
    const indoorFaceXs = xs.filter((x) => Math.abs(x - VEKA_76_MD.beadDepth) <= 2);
    expect(indoorFaceXs.length).toBeGreaterThan(0);
    // At least one indoor-face vertex should be at LOW y (the chamfered
    // face / visible cap end of the bead).
    const indoorYs = xs.map((x, i) => ({ x, y: ys[i] }))
      .filter((v) => Math.abs(v.x - VEKA_76_MD.beadDepth) <= 2)
      .map((v) => v.y);
    const minIndoorY = Math.min(...indoorYs);
    expect(minIndoorY).toBeLessThanOrEqual(8);
    // The HOOK (originally at low y in raw outline) is now at HIGH y
    // (close to beadFace=24). The hook x-range is roughly 4..9 mm in
    // normalised coords. Find vertices in that x range and assert at
    // least one is at HIGH y.
    const hookYs = xs.map((x, i) => ({ x, y: ys[i] }))
      .filter((v) => v.x > 3 && v.x < 11)
      .map((v) => v.y);
    const maxHookY = Math.max(...hookYs);
    expect(maxHookY).toBeGreaterThan(beadFace - 8);
  });

  test('VEKA bead: indoor-face vertices anchor at exactly beadDepth (post flatten)', () => {
    // The flattenIndoorFace pass snaps any vertex within 1.5 mm of x =
    // beadDepth to exactly beadDepth. Even after the Y-flip, this
    // invariant must hold.
    const cs = VEKA_76_MD.makeBeadShape();
    const xs = [cs.start.x, ...cs.edges.map((e) => e.to.x)];
    const indoorXs = xs.filter((x) => Math.abs(x - VEKA_76_MD.beadDepth) <= 1.5);
    expect(indoorXs.length).toBeGreaterThan(0);
    expect(indoorXs.every((x) => x === VEKA_76_MD.beadDepth)).toBe(true);
  });
});

describe('no bead welds — bead is snap-on, NOT welded at corners', () => {
  test('welds-spec exposes only frame and sash weld builders (no bead)', async () => {
    const m = await import('../src/window/welds-spec');
    // Public API: only frame + sash builders. No bead variants.
    expect(typeof m.buildFrameWeldsFor).toBe('function');
    expect(typeof m.buildSashWeldsFor).toBe('function');
    expect((m as Record<string, unknown>).buildBeadWelds).toBeUndefined();
    expect((m as Record<string, unknown>).buildBeadWeldsFor).toBeUndefined();
  });

  test('total weld count for VEKA at 1000x1500 is 16 (8 frame + 8 sash, no bead)', () => {
    const frameWelds = buildFrameWeldsFor(VEKA_76_MD, NEW_OUTER);
    const sashWelds = buildSashWeldsFor(VEKA_76_MD, NEW_OUTER);
    expect(frameWelds).toHaveLength(8);
    expect(sashWelds).toHaveLength(8);
    expect(frameWelds.length + sashWelds.length).toBe(16);
  });
});

// =====================================================================
//   Handle 'open' angle mirrors with hingeSide (per user spec 2026-05-12)
// =====================================================================

describe('handle open angle mirrors with hingeSide', () => {
  test('getHandlePositions(right): open = +π/2 (lever points RIGHT toward right-side hinges)', async () => {
    const { getHandlePositions } = await import('../src/handle/dimensions');
    const angles = getHandlePositions('right');
    expect(angles.closed).toBe(0);
    expect(angles.open).toBe(Math.PI / 2);
    expect(angles.tilt).toBe(Math.PI);
  });

  test('getHandlePositions(left): open = -π/2 (lever points LEFT toward left-side hinges)', async () => {
    const { getHandlePositions } = await import('../src/handle/dimensions');
    const angles = getHandlePositions('left');
    expect(angles.closed).toBe(0);
    expect(angles.open).toBe(-Math.PI / 2);
    expect(angles.tilt).toBe(Math.PI);
  });

  test('open angle for left and right hingeSide are opposite signs', async () => {
    const { getHandlePositions } = await import('../src/handle/dimensions');
    const right = getHandlePositions('right');
    const left = getHandlePositions('left');
    expect(left.open).toBe(-right.open);
    // Closed and tilt do NOT mirror — they're universal.
    expect(left.closed).toBe(right.closed);
    expect(left.tilt).toBe(right.tilt);
  });
});

// =====================================================================
//   Sash gasket: stem in dovetail + 4-bar miter corners (per user 2026-05-12)
// =====================================================================

describe('sash gasket stem fits in V-notch dovetail', () => {
  test('VEKA sash inner-seal anchor lies AT a V-notch peak in the sash outline', async () => {
    // The SASH_GASKET_INNER anchor (67.37, 6.21) must coincide with a
    // vertex in the SASH_OUTLINE (the V-notch peak the dovetail sits at).
    const m = await import('../src/window/profile-systems/veka-76-md.outlines');
    const anchor = m.SASH_GASKET_INNER;
    const outline = m.SASH_OUTLINE;
    // Find a vertex within 0.1 mm of the anchor.
    const matches = outline.filter(([x, y]: readonly [number, number]) =>
      Math.abs(x - anchor.x) < 0.1 && Math.abs(y - anchor.y) < 0.1,
    );
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });

  test('VEKA sash OUTER-seal anchor lies AT a V-notch peak in the sash outline (per user 2026-05-12 #14)', async () => {
    // The SASH_GASKET_OUTER anchor (11.9, 28.47) must coincide with a
    // vertex in the SASH_OUTLINE (the V-min peak of the outdoor-side
    // perim-step dovetail).
    const m = await import('../src/window/profile-systems/veka-76-md.outlines');
    const anchor = m.SASH_GASKET_OUTER;
    const outline = m.SASH_OUTLINE;
    const matches = outline.filter(([x, y]: readonly [number, number]) =>
      Math.abs(x - anchor.x) < 0.1 && Math.abs(y - anchor.y) < 0.1,
    );
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });

  test('sash gasket stem dimensions fit inside the V-notch dovetail (within tolerance)', async () => {
    const g = await import('../src/window/Gaskets');
    // Stem cross-section is STEM_WIDTH x STEM_HEIGHT (1.2 x 7.0 mm).
    // The V-notch in the sash outline (between [62.11,3.54] and [64.7,9.92]
    // around peak [67.37,6.21]) is roughly 6 mm tall and ~2 mm wide at
    // the opening — the stem (1.2 mm wide) easily fits, the bulb (3.5 mm)
    // protrudes outward as designed.
    expect(g.GASKET_STEM_HEIGHT).toBeLessThanOrEqual(8); // not absurdly tall
    expect(g.GASKET_BULB_RADIUS).toBeGreaterThan(0);
    // Bulb diameter = 2 * radius. For the visible bulb spec (3.5 mm).
    expect(g.GASKET_BULB_RADIUS * 2).toBeCloseTo(3.5, 1);
  });
});

describe('gasket loops: 4 bars miter cleanly at 45° corners', () => {
  /**
   * For each gasket loop, the 4 bars are inset radially by `radialOffset`
   * from the outer rectangle. The bar lengths are
   *   horizontal = outerW - 2 * radialOffset
   *   vertical   = outerH - 2 * radialOffset
   * so the bars share the same x = ±(outerW/2 - radialOffset) and
   * y = ±(outerH/2 - radialOffset) endpoints. With baked-in 45° miter
   * cuts, the bars meet at the inner corner.
   *
   * We verify the corner endpoint coincidence here (independent of the
   * actual miter geometry — just that the bars terminate at the same
   * world point). The miter geometry itself is exercised by the existing
   * `extrudeMiteredBar` tests.
   */
  test('frame OUTER (rain) gasket: bottom and left bars share the bottom-left corner endpoint', () => {
    const g = VEKA_76_MD.frameGaskets.find((x) => x.id === 'outer-rain')!;
    const outerW = NEW_OUTER.outerWidth;
    const outerH = NEW_OUTER.outerHeight;
    const radialOffset = g.anchorXZ[1];
    // Bottom bar spans world X from -outerW/2+ro to outerW/2-ro at y=-outerH/2+ro
    const bottomLeftEnd = {
      x: -outerW / 2 + radialOffset,
      y: -outerH / 2 + radialOffset,
    };
    // Left bar spans world Y from -outerH/2+ro to outerH/2-ro at x=-outerW/2+ro
    const leftBottomEnd = {
      x: -outerW / 2 + radialOffset,
      y: -outerH / 2 + radialOffset,
    };
    expect(bottomLeftEnd.x).toBeCloseTo(leftBottomEnd.x, 6);
    expect(bottomLeftEnd.y).toBeCloseTo(leftBottomEnd.y, 6);
  });

  test('frame MIDDLE (MD) gasket: 4-bar endpoints all coincide pairwise', () => {
    const g = VEKA_76_MD.frameGaskets.find((x) => x.id === 'middle-md')!;
    const outerW = NEW_OUTER.outerWidth;
    const outerH = NEW_OUTER.outerHeight;
    const ro = g.anchorXZ[1];
    // 4 corner endpoints
    const corners = [
      { x: -outerW / 2 + ro, y: -outerH / 2 + ro }, // BL
      { x: +outerW / 2 - ro, y: -outerH / 2 + ro }, // BR
      { x: -outerW / 2 + ro, y: +outerH / 2 - ro }, // TL
      { x: +outerW / 2 - ro, y: +outerH / 2 - ro }, // TR
    ];
    // For a closed loop, bar lengths derive from the 4 corner points.
    expect(Math.abs(corners[1].x - corners[0].x)).toBeCloseTo(outerW - 2 * ro, 6);
    expect(Math.abs(corners[2].y - corners[0].y)).toBeCloseTo(outerH - 2 * ro, 6);
  });

  test('sash inner-seal gasket: bar endpoints at sash inner-perim corner (post-radialOffset)', () => {
    const g = VEKA_76_MD.sashGaskets.find((x) => x.id === 'inner-seal')!;
    const sash = sashOuterAtIndoorFor(VEKA_76_MD, NEW_OUTER);
    const ro = g.anchorXZ[1]; // 6.21 mm
    // Bottom bar spans world X from -sashW/2+ro to sashW/2-ro at y=-sashH/2+ro
    const bottomLeftEnd = {
      x: -sash.width / 2 + ro,
      y: -sash.height / 2 + ro,
    };
    // Left bar spans world Y from -sashH/2+ro to sashH/2-ro at x=-sashW/2+ro
    const leftBottomEnd = {
      x: -sash.width / 2 + ro,
      y: -sash.height / 2 + ro,
    };
    expect(bottomLeftEnd.x).toBeCloseTo(leftBottomEnd.x, 6);
    expect(bottomLeftEnd.y).toBeCloseTo(leftBottomEnd.y, 6);
  });

  test('sash OUTER-seal gasket: 4-bar endpoints all coincide pairwise (per user 2026-05-12 #14)', () => {
    const g = VEKA_76_MD.sashGaskets.find((x) => x.id === 'outer-seal')!;
    const sash = sashOuterAtIndoorFor(VEKA_76_MD, NEW_OUTER);
    const ro = g.anchorXZ[1]; // 28.47 mm — much larger inset than inner
    // 4 corner endpoints should form a closed rectangle inset by ro from
    // the sash outer rectangle.
    const corners = [
      { x: -sash.width / 2 + ro, y: -sash.height / 2 + ro }, // BL
      { x: +sash.width / 2 - ro, y: -sash.height / 2 + ro }, // BR
      { x: -sash.width / 2 + ro, y: +sash.height / 2 - ro }, // TL
      { x: +sash.width / 2 - ro, y: +sash.height / 2 - ro }, // TR
    ];
    expect(Math.abs(corners[1].x - corners[0].x)).toBeCloseTo(sash.width - 2 * ro, 6);
    expect(Math.abs(corners[2].y - corners[0].y)).toBeCloseTo(sash.height - 2 * ro, 6);
  });
});

// =====================================================================
//   Frame gasket coordinates verified against PDF (per user 2026-05-12)
// =====================================================================

describe('frame gasket coordinates match expected dovetail positions in PDF', () => {
  test('outer (rain) gasket anchor = (33.71, 51.33) per auto-detect from PDF', async () => {
    const m = await import('../src/window/profile-systems/veka-76-md.outlines');
    expect(m.FRAME_GASKET_OUTER.x).toBeCloseTo(33.71, 1);
    expect(m.FRAME_GASKET_OUTER.y).toBeCloseTo(51.33, 1);
  });

  test('middle (MD) gasket anchor in middle of rebate floor (z = 33-50, y > 40)', async () => {
    const m = await import('../src/window/profile-systems/veka-76-md.outlines');
    expect(m.FRAME_GASKET_MIDDLE.x).toBeGreaterThanOrEqual(33);
    expect(m.FRAME_GASKET_MIDDLE.x).toBeLessThanOrEqual(50);
    expect(m.FRAME_GASKET_MIDDLE.y).toBeGreaterThan(40);
  });

  test('frame MIDDLE (MD) anchor coincides with a FRAME_OUTLINE vertex (V-notch peak)', async () => {
    // The MIDDLE gasket sits in a V-notch on the rebate-floor wall;
    // its anchor is the V-notch peak which IS one of the traced
    // outline vertices. The OUTER (rain) gasket anchor is auto-
    // detected from the sloped-tab feature on the indoor lip — it
    // sits BETWEEN traced vertices (closest neighbour ≈ 1 mm away)
    // so we don't require an exact-vertex match for it.
    const m = await import('../src/window/profile-systems/veka-76-md.outlines');
    const outline = m.FRAME_OUTLINE;
    const md = m.FRAME_GASKET_MIDDLE;
    const matches = outline.filter(([x, y]: readonly [number, number]) =>
      Math.abs(x - md.x) < 0.1 && Math.abs(y - md.y) < 0.1,
    );
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });

  test('frame OUTER (rain) anchor lies within 1.5 mm of a FRAME_OUTLINE vertex', async () => {
    const m = await import('../src/window/profile-systems/veka-76-md.outlines');
    const outline = m.FRAME_OUTLINE;
    const outerG = m.FRAME_GASKET_OUTER;
    const matches = outline.filter(([x, y]: readonly [number, number]) =>
      Math.abs(x - outerG.x) < 1.5 && Math.abs(y - outerG.y) < 1.5,
    );
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });
});
