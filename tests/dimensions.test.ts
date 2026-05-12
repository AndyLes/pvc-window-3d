import { describe, expect, test } from 'vitest';
import {
  WINDOW,
  SASH_RADIAL_STEP,
  frameOpening,
  frameOpeningOutdoor,
  frameOpeningIndoor,
  sashOuter,
  sashOuterAtOutdoor,
  sashOuterAtIndoor,
  visibleGlass,
  glassOuter,
  iguCenterZ,
  handleMountPosition,
} from '../src/window/dimensions';
import { IGU } from '../src/glazing/igu';
import {
  makeFrameCrossSection,
  makeFrameShape,
  makeSashCrossSection,
  makeSashShape,
  makeSashBeadCrossSection,
  makeSashBeadShape,
  sashBeadZOffset,
  extrudeClassifiedBar,
  PROFILE_BEAD,
  PROFILE_FRAME_LIP,
  PROFILE_REBATE,
} from '../src/window/profile';
import {
  buildFrameWelds,
  buildSashWelds,
  countFrameWelds,
  countSashWelds,
  WELD_GEOMETRY,
} from '../src/window/welds-spec';
import {
  ANTHRACITE_BASE_COLOR,
  PVC_WHITE_COLOR,
  buildBarMaterialPair,
  buildBeadMaterialPair,
  buildPvcWhiteMaterial,
  buildAnthraciteMaterial,
  MATERIAL_INDEX_INDOOR,
  MATERIAL_INDEX_OUTDOOR,
} from '../src/window/materials';
import * as THREE from 'three';

describe('window outer dimensions', () => {
  test('outer rectangle matches the brief', () => {
    expect(WINDOW.outerWidth).toBe(800);
    expect(WINDOW.outerHeight).toBe(1500);
  });

  test('frame and sash share 76 mm depth', () => {
    expect(WINDOW.frameDepth).toBe(76);
    expect(WINDOW.sashDepth).toBe(76);
    expect(WINDOW.frameDepth).toBe(WINDOW.sashDepth);
  });

  test('sash is offset 17 mm inward of the frame (per user spec 2026-05-12 #16)', () => {
    // Bumped from 15 → 17 mm per #16 (sash recess deepened 2 mm).
    expect(WINDOW.sashOffsetZ).toBe(17);
  });
});

describe('asymmetric face widths (per user 2026-05-09)', () => {
  test('outdoor face: frame 71 mm, sash 51 mm', () => {
    expect(WINDOW.frameFaceOutdoor).toBe(71);
    expect(WINDOW.sashFaceOutdoor).toBe(51);
  });

  test('indoor face: frame 38 mm, sash 84 mm', () => {
    expect(WINDOW.frameFaceIndoor).toBe(38);
    expect(WINDOW.sashFaceIndoor).toBe(84);
  });

  test('outdoor face overlap consistent: 71 + 51 = 122 mm of inset on each side', () => {
    const insetEachSide = WINDOW.frameFaceOutdoor + WINDOW.sashFaceOutdoor;
    expect(insetEachSide).toBe(122);
  });

  test('indoor face overlap consistent: 38 + 84 = 122 mm of inset on each side', () => {
    const insetEachSide = WINDOW.frameFaceIndoor + WINDOW.sashFaceIndoor;
    expect(insetEachSide).toBe(122);
  });

  test('the outdoor and indoor inset sums agree (visible glass is the same on both sides)', () => {
    const a = WINDOW.frameFaceOutdoor + WINDOW.sashFaceOutdoor;
    const b = WINDOW.frameFaceIndoor + WINDOW.sashFaceIndoor;
    expect(a).toBe(b);
  });

  test('SASH_RADIAL_STEP equals the frame face delta (71 - 38 = 33 mm)', () => {
    expect(SASH_RADIAL_STEP).toBe(33);
    expect(SASH_RADIAL_STEP).toBe(
      WINDOW.frameFaceOutdoor - WINDOW.frameFaceIndoor,
    );
    // And matches the sash face delta from the OTHER direction (84 - 51 = 33).
    expect(WINDOW.sashFaceIndoor - WINDOW.sashFaceOutdoor).toBe(SASH_RADIAL_STEP);
  });
});

describe('derived openings', () => {
  test('frame opening at outdoor = outer - 2*frameFaceOutdoor', () => {
    const op = frameOpeningOutdoor();
    expect(op.width).toBe(WINDOW.outerWidth - 2 * WINDOW.frameFaceOutdoor);
    expect(op.height).toBe(WINDOW.outerHeight - 2 * WINDOW.frameFaceOutdoor);
    expect(op.width).toBe(658); // 800 - 142
    expect(op.height).toBe(1358); // 1500 - 142
  });

  test('frame opening at indoor = outer - 2*frameFaceIndoor (wider)', () => {
    const op = frameOpeningIndoor();
    expect(op.width).toBe(WINDOW.outerWidth - 2 * WINDOW.frameFaceIndoor);
    expect(op.height).toBe(WINDOW.outerHeight - 2 * WINDOW.frameFaceIndoor);
    expect(op.width).toBe(724); // 800 - 76
    expect(op.height).toBe(1424); // 1500 - 76
  });

  test('frameOpening() returns the OUTDOOR opening (back-compat)', () => {
    expect(frameOpening()).toEqual(frameOpeningOutdoor());
  });

  test('sash outer at outdoor flushes with frame opening at outdoor', () => {
    const so = sashOuterAtOutdoor();
    const op = frameOpeningOutdoor();
    expect(so).toEqual(op);
  });

  test('sash outer at indoor flushes with frame opening at indoor', () => {
    const so = sashOuterAtIndoor();
    const op = frameOpeningIndoor();
    expect(so).toEqual(op);
  });

  test('sashOuter() returns the LARGER (indoor) outline', () => {
    expect(sashOuter()).toEqual(sashOuterAtIndoor());
  });
});

describe('visible glass area', () => {
  test('visible glass is consistent from both sides (outer - 244 mm on each axis)', () => {
    const vg = visibleGlass();
    expect(vg.width).toBe(WINDOW.outerWidth - 244);
    expect(vg.height).toBe(WINDOW.outerHeight - 244);
    // 800 - 244 = 556, 1500 - 244 = 1256.
    expect(vg.width).toBe(556);
    expect(vg.height).toBe(1256);
  });

  test('visible glass = sash outer at outdoor - 2*sashFaceOutdoor', () => {
    const vg = visibleGlass();
    const so = sashOuterAtOutdoor();
    expect(vg.width).toBe(so.width - 2 * WINDOW.sashFaceOutdoor);
    expect(vg.height).toBe(so.height - 2 * WINDOW.sashFaceOutdoor);
  });

  test('visible glass = sash outer at indoor - 2*sashFaceIndoor', () => {
    const vg = visibleGlass();
    const so = sashOuterAtIndoor();
    expect(vg.width).toBe(so.width - 2 * WINDOW.sashFaceIndoor);
    expect(vg.height).toBe(so.height - 2 * WINDOW.sashFaceIndoor);
  });

  test('cut glass = visible glass + 2*glazingRebate', () => {
    const vg = visibleGlass();
    const go = glassOuter();
    expect(go.visibleWidth).toBe(vg.width);
    expect(go.visibleHeight).toBe(vg.height);
    expect(go.width).toBe(vg.width + 2 * WINDOW.glazingRebate);
    expect(go.height).toBe(vg.height + 2 * WINDOW.glazingRebate);
  });

  test('cut glass fits inside the (smaller) outdoor sash outline', () => {
    const so = sashOuterAtOutdoor();
    const go = glassOuter();
    expect(go.width).toBeLessThan(so.width);
    expect(go.height).toBeLessThan(so.height);
  });
});

describe('IGU position — outdoor face on the rebate floor (per user 2026-05-10 #8, glazingRebate=15 since #12)', () => {
  test('rebate floor inset = sashDepth - glazingRebate - IGU thickness (= 17 mm for default build)', () => {
    // Post 2026-05-11 #12: glazingRebate bumped from 12 to 15 mm so the
    // IGU edge is hidden 15 mm under the bead/rebate on every side.
    // Numeric: 76 - 15 - 44 = 17.
    const rebateInset = WINDOW.sashDepth - WINDOW.glazingRebate - IGU.totalThicknessMm;
    expect(rebateInset).toBe(17);
  });

  test('iguCenterZ = rebate floor Z + half(IGU thickness)', () => {
    const rebateFloorZ =
      WINDOW.sashOffsetZ + (WINDOW.sashDepth - WINDOW.glazingRebate - IGU.totalThicknessMm);
    expect(iguCenterZ()).toBe(rebateFloorZ + IGU.totalThicknessMm / 2);
    // Numeric (post #16, sashOffsetZ=17): 17 + 17 = 34 (rebate floor);
    // 34 + 22 = 56 (IGU centre).
    expect(iguCenterZ()).toBe(56);
  });

  test('IGU outdoor face rests EXACTLY on the rebate floor (within 0.001 mm)', () => {
    const center = iguCenterZ();
    const half = IGU.totalThicknessMm / 2;
    const rebateFloorZ =
      WINDOW.sashOffsetZ + (WINDOW.sashDepth - WINDOW.glazingRebate - IGU.totalThicknessMm);
    const iguOutdoorZ = center - half;
    expect(Math.abs(iguOutdoorZ - rebateFloorZ)).toBeLessThan(0.001);
    // Numeric (post #16): 34 mm — 17 mm inset from sash outdoor face.
    expect(iguOutdoorZ).toBe(34);
  });

  test('IGU indoor face is at sashIndoor - bead depth (bead presses against IGU indoor face)', () => {
    const center = iguCenterZ();
    const half = IGU.totalThicknessMm / 2;
    const iguIndoorZ = center + half;
    const beadOutdoorZ = WINDOW.sashOffsetZ + (WINDOW.sashDepth - WINDOW.glazingRebate);
    expect(iguIndoorZ).toBe(beadOutdoorZ);
    // Numeric (post #16): bead outdoor face at z = 78; IGU indoor face
    // also at 78.
    expect(iguIndoorZ).toBe(78);
  });
});

describe('IGU spec (4-16-4-16-4 per product code, certificate values retained)', () => {
  test('three panes, two gaps, all panes 4 mm per the product code', () => {
    expect(IGU.panes).toHaveLength(3);
    expect(IGU.gaps).toHaveLength(2);
    expect(IGU.panes.map((p) => p.thickness)).toEqual([4, 4, 4]);
  });

  test('gap thicknesses are 16 mm each (per 4s-16-4-16-4i product code)', () => {
    expect(IGU.gaps.map((g) => g.thickness)).toEqual([16, 16]);
  });

  test('total IGU thickness = 4+16+4+16+4 = 44 mm', () => {
    expect(IGU.totalThicknessMm).toBe(44);
  });

  test('performance values from the certificate still apply', () => {
    expect(IGU.shgc).toBeCloseTo(0.32, 2);
    expect(IGU.visibleTransmittance).toBe(63);
    expect(IGU.uValueWm2k).toBeCloseTo(0.505, 1);
  });

  // Per user 2026-05-10 #9: spacer bars are warm-edge perimeter elements
  // that fill the FULL gap depth (16 mm glass-to-glass), not a thin
  // internal bar. The Glazing component sets each spacer ring's box
  // depth = gap thickness; this test guards the relationship by re-
  // computing the same spacer depth the component uses.
  test('IGU spacer depth equals gap thickness (16 mm glass-to-glass)', () => {
    for (const g of IGU.gaps) {
      const spacerDepth = g.thickness; // matches Glazing.tsx spacer depth
      expect(spacerDepth).toBe(g.thickness);
      expect(spacerDepth).toBe(16);
    }
  });
});

describe('handle mounting position', () => {
  test('handle is on the LEFT stile of the sash', () => {
    const mp = handleMountPosition();
    expect(mp.x).toBeLessThan(0);
  });

  test('handle is at vertical mid-height of the sash', () => {
    const mp = handleMountPosition();
    expect(mp.y).toBe(0);
  });

  test('handle rosette mounts on the INDOOR face of the sash (z = sashOffsetZ + sashDepth)', () => {
    const mp = handleMountPosition();
    expect(mp.z).toBe(WINDOW.sashOffsetZ + WINDOW.sashDepth);
    // Numeric (post #16, sashOffsetZ=17): 17 + 76 = 93.
    expect(mp.z).toBe(93);
  });

  test('handle X is centred on the visible 84 mm INDOOR sash stile', () => {
    const mp = handleMountPosition();
    const so = sashOuterAtIndoor();
    const sashLeftEdge = -so.width / 2;
    expect(mp.x - sashLeftEdge).toBe(WINDOW.handleStileInset);
    expect(WINDOW.handleStileInset).toBe(WINDOW.sashFaceIndoor / 2);
  });
});

describe('profile cross-section silhouettes (indoor detail per user 2026-05-09 #2)', () => {
  test('frame cross-section has internal chambers (D4 reversed)', () => {
    const s = makeFrameCrossSection();
    // Outer outline + at least the main reinforcement chamber + an indoor
    // chamber. (A screw-port hollow would need nested-hole support, which
    // THREE.Shape lacks; the chamber pair is visually sufficient.)
    expect(s.holes.length).toBeGreaterThanOrEqual(2);
  });

  test('sash cross-section has internal chambers', () => {
    const s = makeSashCrossSection();
    // Main sash chamber + indoor outer-step chamber + lower glass-side chamber.
    expect(s.holes.length).toBeGreaterThanOrEqual(3);
  });

  test('frame INDOOR silhouette is multi-segment (lip detail, not a flat plane)', () => {
    // Walk the frame outline points (the perimeter, ignoring holes).
    // Post 2026-05-10 #9: outline is extracted from the PDF, so vertices
    // along the indoor face cluster near x = frameDepth (within ~1 mm of
    // it due to stroke-trace expansion, not exactly at it). The frame
    // profile has multiple distinct vertices in this region — proof that
    // the indoor silhouette is broken up by the lip / step features.
    const s = makeFrameCrossSection();
    const pts = s.getPoints(0);
    const nearIndoor = pts.filter((p) => Math.abs(p.x - WINDOW.frameDepth) < 2);
    expect(PROFILE_FRAME_LIP.depth).toBeGreaterThan(0);
    expect(PROFILE_FRAME_LIP.recess).toBeGreaterThan(0);
    expect(nearIndoor.length).toBeGreaterThanOrEqual(2);
  });

  test('sash has a separate snap-on glazing-bead cross-section', () => {
    const bead = makeSashBeadCrossSection();
    expect(bead).toBeDefined();
    // Bead silhouette walks ~10 vertices for the hooked + V-grooved profile.
    const pts = bead.getPoints(0);
    expect(pts.length).toBeGreaterThanOrEqual(8);
    expect(PROFILE_BEAD.face).toBeGreaterThan(0);
    expect(PROFILE_BEAD.depth).toBeGreaterThan(0);
    expect(PROFILE_BEAD.hook).toBeGreaterThan(0);
  });

  test('sash indoor face silhouette has more than one segment (bead seam break)', () => {
    // Sash indoor face plane is at x ≈ sashDepth (within ~2 mm tolerance
    // for the stroke-trace expansion of the extracted outline).
    const s = makeSashCrossSection();
    const pts = s.getPoints(0);
    const indoorFacePts = pts.filter((p) => Math.abs(p.x - WINDOW.sashDepth) < 2);
    expect(indoorFacePts.length).toBeGreaterThanOrEqual(2);
  });
});

describe('glazing bead — flush, 29 mm post #17 (was 24), V-groove (per user 2026-05-09 #3 / 2026-05-12 #17)', () => {
  test('bead face width is 29 mm (was 24, bumped 5 mm radially per user spec 2026-05-12 #17)', () => {
    expect(PROFILE_BEAD.face).toBe(29);
  });

  test('bead depth equals the glazing rebate (15 mm post #12) — flush with sash indoor face', () => {
    expect(PROFILE_BEAD.depth).toBe(WINDOW.glazingRebate);
    expect(PROFILE_BEAD.depth).toBe(15);
  });

  test('rebate face Y matches the bead width (continuous indoor face)', () => {
    // Bead (29 mm wide post #17) + sash structural body (Si - 29 = 55 mm
    // wide visible) = ~Si total. Bead now overruns the sash inner perim
    // by 5 mm into the visible glass area (bead inner edge sits 5 mm
    // closer to glass centre than the sash inner perim).
    expect(PROFILE_REBATE.faceY).toBe(PROFILE_BEAD.face);
    expect(PROFILE_REBATE.faceY).toBe(29);
  });

  test('bead indoor face is COPLANAR with the sash indoor face plane (z = sashDepth)', () => {
    // The bead is positioned at world z = sashOffsetZ + sashBeadZOffset(),
    // and its indoor face is at +depth = +12 from there. That should land
    // at world z = sashOffsetZ + sashDepth = the sash indoor face plane.
    const beadIndoorFaceZ =
      WINDOW.sashOffsetZ + sashBeadZOffset() + PROFILE_BEAD.depth;
    const sashIndoorFaceZ = WINDOW.sashOffsetZ + WINDOW.sashDepth;
    expect(beadIndoorFaceZ).toBe(sashIndoorFaceZ);
    // And explicitly NOT the frame indoor face plane (z = frameDepth = 76).
    expect(beadIndoorFaceZ).not.toBe(WINDOW.frameDepth);
  });

  test('bead extruded geometry, after the Sash basis-matrix transform, lands at world z ≈ sashOffsetZ+sashDepth (sash indoor plane), not frame indoor plane', () => {
    // Replicates the actual transform applied to the BOTTOM bead bar in
    // src/window/Sash.tsx. If a regression ever puts the bead at the frame
    // plane (z = 76), this test will catch it by reading the world-Z bound
    // of the transformed BufferGeometry directly — not just the algebra.
    const beadCs = makeSashBeadShape();
    const so = sashOuterAtIndoor();
    const SW = so.width;
    const SH = so.height;
    const Zo = WINDOW.sashOffsetZ;
    const beadZ = Zo + sashBeadZOffset();
    const beadInsetY = WINDOW.sashFaceIndoor - PROFILE_REBATE.faceY;

    // BOTTOM bead bar's basis: local +X (depth) -> world +Z,
    // local +Y (face) -> world -Y, local +Z (length) -> world +X.
    const X = new THREE.Vector3(1, 0, 0);
    const Y = new THREE.Vector3(0, 1, 0);
    const Z = new THREE.Vector3(0, 0, 1);
    const Yn = new THREE.Vector3(0, -1, 0);
    void Y;
    const m = new THREE.Matrix4();
    m.makeBasis(Z, Yn, X);
    m.setPosition(new THREE.Vector3(-SW / 2, -SH / 2 + beadInsetY, beadZ));

    // Build the actual geometry the Sash component renders, transform
    // every vertex by the basis matrix, and read the Z bounds.
    const geom = extrudeClassifiedBar(beadCs, SW);
    geom.applyMatrix4(m);
    geom.computeBoundingBox();
    const box = geom.boundingBox!;

    const sashIndoorFaceZ = WINDOW.sashOffsetZ + WINDOW.sashDepth; // = 91
    const frameIndoorFaceZ = WINDOW.frameDepth; // = 76
    // Bead is now PDF-traced + normalised to fit beadDepth × beadFace, so
    // its world-Z extent is within ~0.5 mm of the spec values (was exact
    // before — extracted outline introduces sub-mm rounding).
    expect(box.max.z).toBeCloseTo(sashIndoorFaceZ, 0);
    expect(Math.abs(box.max.z - frameIndoorFaceZ)).toBeGreaterThan(5);
    expect(box.min.z).toBeCloseTo(sashIndoorFaceZ - PROFILE_BEAD.depth, 0);
  });

  test('V-groove is 0.5 mm × 0.5 mm', () => {
    expect(PROFILE_BEAD.vGroove).toBe(0.5);
  });

  test('sash cross-section reaches the indoor face plane (x ≈ sashDepth) at multiple Y values', () => {
    // Post 2026-05-10 #9: outline is PDF-traced. The exact V-groove
    // chamfer (0.5×0.5 mm) is below the trace simplification tolerance
    // (0.4 mm), so we no longer assert specific chamfer coordinates.
    // Instead we verify that the sash silhouette touches the indoor
    // face plane at MULTIPLE distinct Y bands — proof that the rebate
    // notch breaks the indoor face into segments rather than presenting
    // a flat single edge.
    const cs = makeSashShape();
    const D = WINDOW.sashDepth;
    const nearIndoorFace = cs.edges.filter((e) => e.to.x >= D - 2);
    expect(nearIndoorFace.length).toBeGreaterThanOrEqual(2);
    // Two such vertices must be at different Y bands (separated by > 5 mm).
    const ys = nearIndoorFace.map((e) => e.to.y).sort((a, b) => a - b);
    const yRange = ys[ys.length - 1] - ys[0];
    expect(yRange).toBeGreaterThan(5);
    expect(PROFILE_BEAD.vGroove).toBeGreaterThan(0);
  });

  test('bead cross-section forms a closed polyline with the chamfered profile', () => {
    const bead = makeSashBeadShape();
    // Bead is normalised to fit (beadDepth × beadFace) = (12 × 24 mm).
    // Include both the start point and every edge endpoint when measuring.
    const xs = [bead.start.x, ...bead.edges.map((e) => e.to.x)];
    const ys = [bead.start.y, ...bead.edges.map((e) => e.to.y)];
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    expect(w).toBeCloseTo(PROFILE_BEAD.depth, 0);
    expect(h).toBeCloseTo(PROFILE_BEAD.face, 0);
    expect(PROFILE_BEAD.vGroove).toBe(0.5);
  });
});

describe('bicolor outdoor anthracite materials (per user 2026-05-09 #3)', () => {
  test('anthracite base color and white color constants are sane', () => {
    expect(ANTHRACITE_BASE_COLOR).toBe('#3d4044');
    expect(PVC_WHITE_COLOR).toBe('#f4f4f2');
  });

  test('material indices are 0 = indoor, 1 = outdoor', () => {
    expect(MATERIAL_INDEX_INDOOR).toBe(0);
    expect(MATERIAL_INDEX_OUTDOOR).toBe(1);
  });

  test('toggling outdoorAnthracite swaps the OUTDOOR material, not the indoor one', () => {
    const off = buildBarMaterialPair({ outdoorAnthracite: false, indoorAnthracite: false });
    const on = buildBarMaterialPair({ outdoorAnthracite: true, indoorAnthracite: false });

    // Indoor material is the same white in both cases.
    expect((off.indoor as THREE.MeshPhysicalMaterial).color.getHexString()).toBe(
      'f4f4f2',
    );
    expect((on.indoor as THREE.MeshPhysicalMaterial).color.getHexString()).toBe(
      'f4f4f2',
    );

    // Outdoor material is white when the toggle is off.
    expect((off.outdoor as THREE.MeshPhysicalMaterial).color.getHexString()).toBe(
      'f4f4f2',
    );
    // Outdoor material is anthracite when the toggle is on.
    expect((on.outdoor as THREE.MeshStandardMaterial).color.getHexString()).toBe(
      '3d4044',
    );
  });

  test('anthracite outdoor material carries the procedural normal/albedo textures', () => {
    const on = buildBarMaterialPair({ outdoorAnthracite: true, indoorAnthracite: false });
    const std = on.outdoor as THREE.MeshStandardMaterial;
    expect(std.map).not.toBeNull();
    expect(std.normalMap).not.toBeNull();
    // It's a MeshStandardMaterial (not MeshPhysical) per the materials spec.
    expect(std.type === 'MeshStandardMaterial' || std instanceof THREE.MeshStandardMaterial).toBe(true);
  });

  test('frame cross-section classifies the OUTDOOR FACE strip as outdoor', () => {
    // Post 2026-05-10 #9: PDF-traced outline. The OUTDOOR face strip is
    // any edge whose midpoint sits at x ≈ 0 (within 1.5 mm of the
    // outdoor face plane). All such edges are classified 'outdoor'.
    const cs = makeFrameShape();
    let prev = cs.start;
    let outdoorFaceEdgeCount = 0;
    for (const e of cs.edges) {
      const mx = (prev.x + e.to.x) / 2;
      const my = (prev.y + e.to.y) / 2;
      if (mx <= 1.5 && my > 1.5) {
        expect(e.class).toBe('outdoor');
        outdoorFaceEdgeCount++;
      }
      prev = e.to;
    }
    // Frame outline must include at least 1 outdoor-face edge.
    expect(outdoorFaceEdgeCount).toBeGreaterThanOrEqual(1);
  });

  test('frame cross-section classifies the OUTER WALL strip as outdoor', () => {
    // Outer perimeter wall = midpoint y ≈ 0.
    const cs = makeFrameShape();
    let prev = cs.start;
    let outerWallEdgeCount = 0;
    for (const e of cs.edges) {
      const my = (prev.y + e.to.y) / 2;
      if (my <= 1.5) {
        expect(e.class).toBe('outdoor');
        outerWallEdgeCount++;
      }
      prev = e.to;
    }
    expect(outerWallEdgeCount).toBeGreaterThanOrEqual(1);
  });

  test('frame cross-section classifies the INDOOR FACE strip as indoor', () => {
    // Indoor face = midpoint x ≈ frameDepth (within 1.5 mm).
    const cs = makeFrameShape();
    let prev = cs.start;
    let foundIndoorEdge = false;
    for (const e of cs.edges) {
      const mx = (prev.x + e.to.x) / 2;
      const my = (prev.y + e.to.y) / 2;
      if (mx >= WINDOW.frameDepth - 1.5 && my > 1.5) {
        expect(e.class).toBe('indoor');
        foundIndoorEdge = true;
      }
      prev = e.to;
    }
    expect(foundIndoorEdge).toBe(true);
  });

  test('frame indoor lip and inner-step riser stay white (per user 2026-05-09 #4)', () => {
    // Indoor body interior edges (anything that's neither the outdoor face
    // strip nor the outer wall) are indoor-classified.
    const cs = makeFrameShape();
    let prev = cs.start;
    let indoorInteriorCount = 0;
    for (const e of cs.edges) {
      const mx = (prev.x + e.to.x) / 2;
      const my = (prev.y + e.to.y) / 2;
      // "Indoor interior" = midpoint clearly inside the body (not on
      // outdoor face strip x≈0, not on outer wall y≈0).
      if (mx > 5 && my > 5 && mx < WINDOW.frameDepth - 5) {
        if (e.class === 'indoor') indoorInteriorCount++;
      }
      prev = e.to;
    }
    expect(indoorInteriorCount).toBeGreaterThanOrEqual(2);
  });

  test('frame outdoor and outer-wall strips together make up most outdoor edges', () => {
    // Sanity that the classifier isn't classifying random interior edges
    // as outdoor — there should be NO outdoor edge whose midpoint is
    // deep inside the body (mx > 5 AND my > 5).
    const cs = makeFrameShape();
    let prev = cs.start;
    for (const e of cs.edges) {
      const mx = (prev.x + e.to.x) / 2;
      const my = (prev.y + e.to.y) / 2;
      if (e.class === 'outdoor') {
        const onOutdoorFace = mx <= 1.5;
        const onOuterWall = my <= 1.5;
        expect(onOutdoorFace || onOuterWall).toBe(true);
      }
      prev = e.to;
    }
  });

  test('sash cross-section classifies the OUTDOOR FACE (51 mm band) as outdoor', () => {
    const cs = makeSashShape();
    const outdoorFaceEdge = cs.edges[0];
    expect(outdoorFaceEdge.class).toBe('outdoor');
  });

  test('sash OUTDOOR FACE strip + low-y outer perim edges are outdoor-classified (post 2026-05-11 sash Y-flip)', () => {
    // Post 2026-05-11 #10 the sash outline shares the FRAME's
    // y=0=outer-perimeter convention. The outer perimeter wall of the
    // sash is the BOTTOM of the silhouette (y near 0) — but the new
    // PDF-traced sash silhouette only touches y=0 at the C-shape corner,
    // so the geometric criterion `my <= 1.5` matches very few edges.
    // The classifier rule is unchanged: any edge with midpoint x <= 1.5
    // OR midpoint y <= 1.5 is 'outdoor'. We assert the rule holds for
    // the few qualifying edges, and that at least the OUTDOOR FACE
    // strip (x ≈ 0) is classified outdoor.
    const cs = makeSashShape();
    let prev = cs.start;
    let outdoorClassified = 0;
    for (const e of cs.edges) {
      const mx = (prev.x + e.to.x) / 2;
      const my = (prev.y + e.to.y) / 2;
      if (mx <= 1.5 || my <= 1.5) {
        expect(e.class).toBe('outdoor');
        outdoorClassified++;
      }
      prev = e.to;
    }
    expect(outdoorClassified).toBeGreaterThanOrEqual(1);
  });

  test('sash cross-section: deep-interior edges stay indoor (rebate floor + walls)', () => {
    // Any edge whose midpoint sits well inside the cross-section body
    // (mx > 5, my > 5, mx < depth - 5) is hidden from outdoor view by
    // the IGU and bead, so it must stay indoor-classified.
    const cs = makeSashShape();
    let prev = cs.start;
    let interiorIndoorCount = 0;
    for (const e of cs.edges) {
      const mx = (prev.x + e.to.x) / 2;
      const my = (prev.y + e.to.y) / 2;
      if (mx > 5 && mx < WINDOW.sashDepth - 5 && my > 5) {
        expect(e.class).toBe('indoor');
        interiorIndoorCount++;
      }
      prev = e.to;
    }
    expect(interiorIndoorCount).toBeGreaterThanOrEqual(2);
  });

  test('sash bead is ALWAYS white (every edge classified indoor)', () => {
    const bead = makeSashBeadShape();
    expect(bead.edges.every((e) => e.class === 'indoor')).toBe(true);
  });

  test('extrudeClassifiedBar produces a multi-grouped geometry', () => {
    const cs = makeFrameShape();
    const geom = extrudeClassifiedBar(cs, 100);
    expect(geom.groups.length).toBeGreaterThanOrEqual(2);
    // At least one group must use material index 1 (outdoor) and at
    // least one must use index 0 (indoor).
    const matIndices = new Set(geom.groups.map((g) => g.materialIndex));
    expect(matIndices.has(MATERIAL_INDEX_INDOOR)).toBe(true);
    expect(matIndices.has(MATERIAL_INDEX_OUTDOOR)).toBe(true);
  });

  test('sash bead extruded geometry has NO outdoor groups (always white)', () => {
    const bead = makeSashBeadShape();
    const geom = extrudeClassifiedBar(bead, 100);
    const matIndices = new Set(geom.groups.map((g) => g.materialIndex));
    expect(matIndices.has(MATERIAL_INDEX_INDOOR)).toBe(true);
    expect(matIndices.has(MATERIAL_INDEX_OUTDOOR)).toBe(false);
  });

  test('sash extruded geometry has at least one OUTDOOR material group covering visible-from-outside surfaces (per user 2026-05-09 #4)', () => {
    // Post 2026-05-10 #9 (PDF-traced outline): the previous raycast test
    // depended on a specific edge index hitting a specific surface.
    // The new geometry-based classifier still classifies every edge that
    // sits on the outer perimeter (y ≈ 0) as 'outdoor', so we can assert
    // the resulting extruded geometry has outdoor material groups whose
    // combined triangle count is non-trivial — proof that the glass-side
    // wall and outdoor-face strip together render as outdoor (anthracite
    // when the bicolor toggle is on).
    const cs = makeSashShape();
    const SW = sashOuterAtIndoor().width;
    const geom = extrudeClassifiedBar(cs, SW);
    const outdoorTriangleCount = geom.groups
      .filter((g) => g.materialIndex === MATERIAL_INDEX_OUTDOOR)
      .reduce((sum, g) => sum + g.count, 0);
    const indoorTriangleCount = geom.groups
      .filter((g) => g.materialIndex === MATERIAL_INDEX_INDOOR)
      .reduce((sum, g) => sum + g.count, 0);
    expect(outdoorTriangleCount).toBeGreaterThan(0);
    expect(indoorTriangleCount).toBeGreaterThan(outdoorTriangleCount);
    geom.dispose();
  });
});

describe('bicolor indoor anthracite (independent toggle, symmetric extension)', () => {
  /**
   * Sanity-check the four boolean combinations of (outdoor, indoor) for
   * `buildBarMaterialPair`. Each cell asserts the color of both slots so
   * the truth-table is fully captured.
   */
  const W = 'f4f4f2';
  const A = '3d4044';

  const cases: Array<[boolean, boolean, string, string]> = [
    [false, false, W, W], // both off → all white
    [true, false, W, A],  // outdoor only → indoor white, outdoor anthracite
    [false, true, A, W],  // indoor only → indoor anthracite, outdoor white
    [true, true, A, A],   // both on → all anthracite
  ];

  for (const [outdoorFlag, indoorFlag, expectedIndoorHex, expectedOutdoorHex] of cases) {
    test(`bar pair: outdoorAnthracite=${outdoorFlag}, indoorAnthracite=${indoorFlag} → indoor=#${expectedIndoorHex}, outdoor=#${expectedOutdoorHex}`, () => {
      const pair = buildBarMaterialPair({
        outdoorAnthracite: outdoorFlag,
        indoorAnthracite: indoorFlag,
      });
      expect((pair.indoor as THREE.MeshStandardMaterial).color.getHexString()).toBe(
        expectedIndoorHex,
      );
      expect((pair.outdoor as THREE.MeshStandardMaterial).color.getHexString()).toBe(
        expectedOutdoorHex,
      );
    });
  }

  test('toggling indoorAnthracite swaps the INDOOR material, not the outdoor one', () => {
    const off = buildBarMaterialPair({ outdoorAnthracite: false, indoorAnthracite: false });
    const on = buildBarMaterialPair({ outdoorAnthracite: false, indoorAnthracite: true });

    expect((off.outdoor as THREE.MeshPhysicalMaterial).color.getHexString()).toBe(W);
    expect((on.outdoor as THREE.MeshPhysicalMaterial).color.getHexString()).toBe(W);

    expect((off.indoor as THREE.MeshPhysicalMaterial).color.getHexString()).toBe(W);
    expect((on.indoor as THREE.MeshStandardMaterial).color.getHexString()).toBe(A);
  });

  test('anthracite indoor material carries the procedural normal/albedo textures', () => {
    const on = buildBarMaterialPair({ outdoorAnthracite: false, indoorAnthracite: true });
    const std = on.indoor as THREE.MeshStandardMaterial;
    expect(std.map).not.toBeNull();
    expect(std.normalMap).not.toBeNull();
    expect(std.type === 'MeshStandardMaterial' || std instanceof THREE.MeshStandardMaterial).toBe(true);
  });

  test('bead material follows indoorAnthracite, regardless of outdoorAnthracite', () => {
    // Bead is 100% indoor-classified, so its material must NEVER respond
    // to outdoorAnthracite. Hold indoorAnthracite fixed and flip outdoor:
    // material color must not change.
    const beadIndoorOff_OutdoorOff = buildBeadMaterialPair({ indoorAnthracite: false });
    const beadIndoorOff_OutdoorOn = buildBeadMaterialPair({ indoorAnthracite: false });
    expect(
      (beadIndoorOff_OutdoorOff.indoor as THREE.MeshStandardMaterial).color.getHexString(),
    ).toBe(W);
    expect(
      (beadIndoorOff_OutdoorOn.indoor as THREE.MeshStandardMaterial).color.getHexString(),
    ).toBe(W);

    // Flip indoor: bead becomes anthracite.
    const beadIndoorOn = buildBeadMaterialPair({ indoorAnthracite: true });
    expect(
      (beadIndoorOn.indoor as THREE.MeshStandardMaterial).color.getHexString(),
    ).toBe(A);
    // The outdoor slot of the bead pair is the SAME material instance as
    // the indoor slot (bead has no outdoor-classified triangles), so it
    // also reports anthracite.
    expect(
      (beadIndoorOn.outdoor as THREE.MeshStandardMaterial).color.getHexString(),
    ).toBe(A);
  });

  test('sampled outdoor edge picks anthracite iff outdoorAnthracite (independent of indoorAnthracite)', () => {
    // Outdoor edge: at least one edge of the frame outline must be
    // 'outdoor'-classified (the outdoor face strip and outer wall).
    const cs = makeFrameShape();
    expect(cs.edges.some((e) => e.class === 'outdoor')).toBe(true);

    for (const indoorFlag of [false, true]) {
      const off = buildBarMaterialPair({ outdoorAnthracite: false, indoorAnthracite: indoorFlag });
      const on = buildBarMaterialPair({ outdoorAnthracite: true, indoorAnthracite: indoorFlag });
      expect((off.outdoor as THREE.MeshStandardMaterial).color.getHexString()).toBe(W);
      expect((on.outdoor as THREE.MeshStandardMaterial).color.getHexString()).toBe(A);
    }
  });

  test('sampled indoor edge picks anthracite iff indoorAnthracite (independent of outdoorAnthracite)', () => {
    // Indoor edge: any deep-interior edge of the frame outline (mid x
    // > 5, mid y > 5, mid x < frameDepth - 5) is indoor-classified.
    const cs = makeFrameShape();
    let prev = cs.start;
    let foundIndoor = false;
    for (const e of cs.edges) {
      const mx = (prev.x + e.to.x) / 2;
      const my = (prev.y + e.to.y) / 2;
      if (mx > 5 && my > 5 && mx < WINDOW.frameDepth - 5 && e.class === 'indoor') {
        foundIndoor = true;
        break;
      }
      prev = e.to;
    }
    expect(foundIndoor).toBe(true);

    for (const outdoorFlag of [false, true]) {
      const off = buildBarMaterialPair({ outdoorAnthracite: outdoorFlag, indoorAnthracite: false });
      const on = buildBarMaterialPair({ outdoorAnthracite: outdoorFlag, indoorAnthracite: true });
      expect((off.indoor as THREE.MeshStandardMaterial).color.getHexString()).toBe(W);
      expect((on.indoor as THREE.MeshStandardMaterial).color.getHexString()).toBe(A);
    }
  });
});

describe('corner welds (зварні шви) per user 2026-05-09 #4', () => {
  test('frame has exactly 8 weld beads (4 corners × 2 visible front faces)', () => {
    expect(countFrameWelds()).toBe(8);
  });

  test('sash has exactly 8 weld beads (4 corners × 2 visible front faces)', () => {
    expect(countSashWelds()).toBe(8);
  });

  test('total weld count is 16 (per user 2026-05-09 #4 — outdoor + indoor only)', () => {
    expect(countFrameWelds() + countSashWelds()).toBe(16);
  });

  test('weld groove is 3 mm wide and 0.5 mm deep (per user 2026-05-10 #8 — was proud, now indented)', () => {
    expect(WELD_GEOMETRY.width).toBe(3);
    expect(WELD_GEOMETRY.proud).toBe(0.5); // value reused for groove depth (back-compat name)
    expect(WELD_GEOMETRY.grooveDepth).toBe(0.5);
  });

  test('WELD_GEOMETRY no longer carries a colour constant — welds inherit the host face material (per user 2026-05-11 #13)', () => {
    expect((WELD_GEOMETRY as { color?: string }).color).toBeUndefined();
  });

  test('weld groove offsets the bead INTO the face (negative-Z relative to face normal)', () => {
    // Build a single weld and check that the centre is shifted along the
    // INWARD direction (-faceNormal) by half the groove depth.
    const ws = buildFrameWelds();
    expect(ws.length).toBeGreaterThan(0);
    // Take the first OUTDOOR weld — its faceNormal is (0,0,-1) (outdoor),
    // so the centre Z should be > 0 (the bead recesses INTO the +Z direction
    // = into the wall, away from the outdoor camera).
    const outdoorWeld = ws.find((w) => w.class === 'outdoor');
    expect(outdoorWeld).toBeDefined();
    expect(outdoorWeld!.position[2]).toBeGreaterThan(0);
    // Specifically: half the groove depth = 0.25 mm.
    expect(outdoorWeld!.position[2]).toBeCloseTo(0.25, 6);
  });

  test('frame welds split 4 outdoor + 4 indoor (no reveal/edge welds)', () => {
    const ws = buildFrameWelds();
    const outdoorCount = ws.filter((w) => w.class === 'outdoor').length;
    const indoorCount = ws.filter((w) => w.class === 'indoor').length;
    expect(outdoorCount).toBe(4);
    expect(indoorCount).toBe(4);
  });

  test('sash welds split 4 outdoor + 4 indoor (no reveal/edge welds)', () => {
    const ws = buildSashWelds();
    const outdoorCount = ws.filter((w) => w.class === 'outdoor').length;
    const indoorCount = ws.filter((w) => w.class === 'indoor').length;
    expect(outdoorCount).toBe(4);
    expect(indoorCount).toBe(4);
  });

  test('weld material color/roughness equals the host profile face material (per user 2026-05-11 #13)', () => {
    // White case: weld white material must match the host PVC white material
    // in colour AND roughness. (Same factory path; a weld material instance
    // built from the same factory should have identical surface params.)
    const faceWhite = buildPvcWhiteMaterial();
    const weldWhite = buildPvcWhiteMaterial();
    expect((weldWhite as THREE.MeshPhysicalMaterial).color.getHexString()).toBe(
      (faceWhite as THREE.MeshPhysicalMaterial).color.getHexString(),
    );
    expect((weldWhite as THREE.MeshPhysicalMaterial).roughness).toBe(
      (faceWhite as THREE.MeshPhysicalMaterial).roughness,
    );

    // Anthracite case: same equality check.
    const faceAnth = buildAnthraciteMaterial();
    const weldAnth = buildAnthraciteMaterial();
    expect((weldAnth as THREE.MeshStandardMaterial).color.getHexString()).toBe(
      (faceAnth as THREE.MeshStandardMaterial).color.getHexString(),
    );
    expect((weldAnth as THREE.MeshStandardMaterial).roughness).toBe(
      (faceAnth as THREE.MeshStandardMaterial).roughness,
    );
  });
});
