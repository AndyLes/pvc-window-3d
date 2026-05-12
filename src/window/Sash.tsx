import { useMemo } from 'react';
import * as THREE from 'three';
import { sashOuterAtIndoorFor } from './dimensions';
import { extrudeMiteredBar } from './profile';
import { buildBarMaterialPair, buildBeadMaterialPair } from './materials';
import { useBicolor } from './BicolorContext';
import { useWindowConfig } from './WindowConfigContext';

/**
 * Operable sash — four bars + four glazing-bead bars, mitered, multi-
 * materialised for bicolor.
 *
 * --- 2026-05-10 #9 update ---------------------------------------------
 * Reverted the `forwardRef` wrapping introduced in iteration #7. The
 * sash is now placed inside a single SHARED animated group in
 * `Window.tsx` (alongside Glazing, Welds, Gaskets, Handle, Hinges) so
 * the parent group holds the animation ref and every sash-moving child
 * inherits the same transform automatically. The Sash component is back
 * to being a leaf factory of meshes.
 * ----------------------------------------------------------------------
 */

function basisMatrix(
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

export function Sash() {
  const { system, outerWidth, outerHeight } = useWindowConfig();
  const cs = useMemo(() => system.makeSashShape(), [system]);
  const beadCs = useMemo(() => system.makeBeadShape(), [system]);
  const { outdoorAnthracite, indoorAnthracite } = useBicolor();

  const so = useMemo(
    () => sashOuterAtIndoorFor(system, { outerWidth, outerHeight }),
    [system, outerWidth, outerHeight],
  );
  // Per user spec 2026-05-12 #16: the sash perim is shifted radially by
  // `system.sashRadialOffset` mm INWARD (negative = OUTWARD, toward
  // frame outer perim). VEKA 76 MD uses -5 mm so the sash visible
  // outline grows 10 mm radially. The SASH BAR lengths/origins use
  // the EXPANDED dimensions. Per user 2026-05-12 #18, the BEAD also
  // anchors to the EXPANDED bbox (was anchored to un-expanded SH_BEAD
  // pre-#18, which left a 5 mm gap between bead inner edge and sash
  // inner perim that user reported).
  const radialOff = system.sashRadialOffset;
  const SW = so.width - 2 * radialOff;
  const SH = so.height - 2 * radialOff;
  const Zo = system.sashOffsetZ;

  // 2026-05-11 #11: switched from extrudeClassifiedBar (which relied on
  // material.clippingPlanes for the 45° miters) to extrudeMiteredBar
  // (miters baked into geometry). The clipping-plane approach used WORLD-
  // space planes that didn't rotate with the sash group during animation,
  // so corner mitres tore apart on open/tilt. Baked-in miters move with
  // the parent group automatically — see DECISIONS D5 v3.
  const horizontalGeom = useMemo(() => extrudeMiteredBar(cs, SW), [cs, SW]);
  const verticalGeom = useMemo(() => extrudeMiteredBar(cs, SH), [cs, SH]);

  // ---- Bead bar lengths (per user 2026-05-12 corner-miter fix) ----------
  // The bead loop mirrors the FRAME loop pattern: each bar's origin sits
  // at the OUTER corner of the bead loop (where adjacent bars' hook
  // edges meet — analogous to the frame's outer perim corner). The bars
  // extrude INWARD from that outer corner; the 45° miter cut runs from
  // the outer corner diagonally to the inner-perim corner, so adjacent
  // bars share the ENTIRE diagonal face (not just the inner-edge point).
  //
  // Outer corner of the bead loop is at radial position
  //   `beadInsetY - beadFace` mm from the sash perim (= sashFaceIndoor +
  //    beadRadialOverrun - beadFace, post 2026-05-12 #17 = 89-29 = 60).
  // So the bottom bar's outer-perim length spans from world X
  //   -SW/2 + (beadInsetY - beadFace)  to  +SW/2 - (beadInsetY - beadFace)
  // = SW - 2*(beadInsetY - beadFace).
  //
  // Pre-fix: bar length was `SW - 2*beadInsetY` (= inner-perim length)
  // and origin was at the inner corner with negated radial axes. That
  // put bar bodies in OPPOSITE quadrants of the inner corner, leaving
  // no shared face for the miter to butt against — the visible gap the
  // user reported. See render-bead-corner-detail.py for the diagnostic
  // overlay (compare BEFORE vs AFTER).
  const beadInsetY = system.sashFaceIndoor + system.beadRadialOverrun;
  const beadOuterInset = beadInsetY - system.beadFace;
  const SW_BEAD_BAR = SW - 2 * beadOuterInset;
  const SH_BEAD_BAR = SH - 2 * beadOuterInset;
  const beadHorizontalGeom = useMemo(
    () => extrudeMiteredBar(beadCs, SW_BEAD_BAR),
    [beadCs, SW_BEAD_BAR],
  );
  const beadVerticalGeom = useMemo(
    () => extrudeMiteredBar(beadCs, SH_BEAD_BAR),
    [beadCs, SH_BEAD_BAR],
  );

  const X = new THREE.Vector3(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const Xn = new THREE.Vector3(-1, 0, 0);
  const Yn = new THREE.Vector3(0, -1, 0);

  // ----- Sash bar matrices --------------------------------------------------
  // Post 2026-05-11 fix (DECISIONS D20): the SASH cross-section data now
  // shares the FRAME's "y=0 = OUTER PERIMETER, y=Si = inner / IGU side"
  // convention. Matrices mirror Frame.tsx: bottom uses +Y axis with origin
  // at -SH/2 (so profile y=0 lands at world Y = -SH/2 = outer perimeter).
  // Miter clipping planes are NO LONGER NEEDED — the geometry from
  // extrudeMiteredBar already has the 45° corner cuts baked in.
  const bottomMatrix = basisMatrix(
    Z.clone(),
    Y.clone(),
    X.clone(),
    new THREE.Vector3(-SW / 2, -SH / 2, Zo),
  );

  const topMatrix = basisMatrix(
    Z.clone(),
    Yn.clone(),
    X.clone(),
    new THREE.Vector3(-SW / 2, SH / 2, Zo),
  );

  const leftMatrix = basisMatrix(
    Z.clone(),
    X.clone(),
    Y.clone(),
    new THREE.Vector3(-SW / 2, -SH / 2, Zo),
  );

  const rightMatrix = basisMatrix(
    Z.clone(),
    Xn.clone(),
    Y.clone(),
    new THREE.Vector3(SW / 2, -SH / 2, Zo),
  );

  const bottomMats = useMemo(
    () => buildBarMaterialPair({ outdoorAnthracite, indoorAnthracite }),
    [outdoorAnthracite, indoorAnthracite],
  );
  const topMats = useMemo(
    () => buildBarMaterialPair({ outdoorAnthracite, indoorAnthracite }),
    [outdoorAnthracite, indoorAnthracite],
  );
  const leftMats = useMemo(
    () => buildBarMaterialPair({ outdoorAnthracite, indoorAnthracite }),
    [outdoorAnthracite, indoorAnthracite],
  );
  const rightMats = useMemo(
    () => buildBarMaterialPair({ outdoorAnthracite, indoorAnthracite }),
    [outdoorAnthracite, indoorAnthracite],
  );

  // ---- Glazing bead matrices ----------------------------------------
  // Bead profile y range is 0..beadFace (29 mm post 2026-05-12 #17) in
  // its own local coords. Post-corner-miter fix: y=0 = HOOK (outer
  // perim of bead loop, engages sash bead-receiver groove); y=beadFace
  // = chamfered visible face (inner perim, against IGU). Each bead bar
  // mirrors the FRAME bar pattern — origin at the OUTER corner of the
  // bead loop, positive radial axis pointing toward the inner perim.
  // The 45° baked-in miter then runs from outer corner diagonally to
  // inner corner, producing a clean butt-joint with NO gap between
  // adjacent bead bars.
  const beadZ = Zo + system.beadZOffsetWithinSash;

  // Outer corner of the bead loop, in world coords. The bead loop's
  // outer perim sits at `beadOuterInset = beadInsetY - beadFace` mm
  // from the sash perim (post-#17 = 89-29 = 60 mm). The bottom bar's
  // outer perim corner at the BL is at world Y = -SH/2 + beadOuterInset
  // (and analogously for the other corners).
  const beadBottomMatrix = basisMatrix(
    Z.clone(),
    Y.clone(),
    X.clone(),
    new THREE.Vector3(-SW / 2 + beadOuterInset, -SH / 2 + beadOuterInset, beadZ),
  );
  const beadTopMatrix = basisMatrix(
    Z.clone(),
    Yn.clone(),
    X.clone(),
    new THREE.Vector3(-SW / 2 + beadOuterInset, SH / 2 - beadOuterInset, beadZ),
  );
  const beadLeftMatrix = basisMatrix(
    Z.clone(),
    X.clone(),
    Y.clone(),
    new THREE.Vector3(-SW / 2 + beadOuterInset, -SH / 2 + beadOuterInset, beadZ),
  );
  const beadRightMatrix = basisMatrix(
    Z.clone(),
    Xn.clone(),
    Y.clone(),
    new THREE.Vector3(SW / 2 - beadOuterInset, -SH / 2 + beadOuterInset, beadZ),
  );

  // Bead miters are also baked into the geometry (extrudeMiteredBar),
  // so no runtime clipping planes are needed here either.
  const beadBottomMats = useMemo(
    () => buildBeadMaterialPair({ indoorAnthracite }),
    [indoorAnthracite],
  );
  const beadTopMats = useMemo(
    () => buildBeadMaterialPair({ indoorAnthracite }),
    [indoorAnthracite],
  );
  const beadLeftMats = useMemo(
    () => buildBeadMaterialPair({ indoorAnthracite }),
    [indoorAnthracite],
  );
  const beadRightMats = useMemo(
    () => buildBeadMaterialPair({ indoorAnthracite }),
    [indoorAnthracite],
  );

  return (
    <group name="Sash">
      <mesh
        geometry={horizontalGeom}
        material={[bottomMats.indoor, bottomMats.outdoor]}
        matrix={bottomMatrix}
        matrixAutoUpdate={false}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={horizontalGeom}
        material={[topMats.indoor, topMats.outdoor]}
        matrix={topMatrix}
        matrixAutoUpdate={false}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={verticalGeom}
        material={[leftMats.indoor, leftMats.outdoor]}
        matrix={leftMatrix}
        matrixAutoUpdate={false}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={verticalGeom}
        material={[rightMats.indoor, rightMats.outdoor]}
        matrix={rightMatrix}
        matrixAutoUpdate={false}
        castShadow
        receiveShadow
      />

      <group name="GlazingBead">
        <mesh
          geometry={beadHorizontalGeom}
          material={[beadBottomMats.indoor, beadBottomMats.outdoor]}
          matrix={beadBottomMatrix}
          matrixAutoUpdate={false}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={beadHorizontalGeom}
          material={[beadTopMats.indoor, beadTopMats.outdoor]}
          matrix={beadTopMatrix}
          matrixAutoUpdate={false}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={beadVerticalGeom}
          material={[beadLeftMats.indoor, beadLeftMats.outdoor]}
          matrix={beadLeftMatrix}
          matrixAutoUpdate={false}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={beadVerticalGeom}
          material={[beadRightMats.indoor, beadRightMats.outdoor]}
          matrix={beadRightMatrix}
          matrixAutoUpdate={false}
          castShadow
          receiveShadow
        />
      </group>
    </group>
  );
}
