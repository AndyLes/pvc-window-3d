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
  const SW = so.width;
  const SH = so.height;
  const Zo = system.sashOffsetZ;

  // 2026-05-11 #11: switched from extrudeClassifiedBar (which relied on
  // material.clippingPlanes for the 45° miters) to extrudeMiteredBar
  // (miters baked into geometry). The clipping-plane approach used WORLD-
  // space planes that didn't rotate with the sash group during animation,
  // so corner mitres tore apart on open/tilt. Baked-in miters move with
  // the parent group automatically — see DECISIONS D5 v3.
  const horizontalGeom = useMemo(() => extrudeMiteredBar(cs, SW), [cs, SW]);
  const verticalGeom = useMemo(() => extrudeMiteredBar(cs, SH), [cs, SH]);

  const beadHorizontalGeom = useMemo(
    () => extrudeMiteredBar(beadCs, SW),
    [beadCs, SW],
  );
  const beadVerticalGeom = useMemo(
    () => extrudeMiteredBar(beadCs, SH),
    [beadCs, SH],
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

  // ---- Glazing bead --------------------------------------------------
  // Bead profile y range is 0..beadFace (24 mm) in its own local coords;
  // its profile y=0 is the IGU-hook side (sits at the SASH inner perim
  // = world Y -SH/2 + sashFaceIndoor) and profile y=24 is the outer end
  // (toward the sash body's rebate floor). With the negated Y axis
  // (Yn), profile y=0 lands at the inset Y origin and profile y=24
  // lands 24 mm closer to the outer perim. The matrix style is
  // unchanged from pre-2026-05-11; only the SASH bar matrices flipped.
  const beadZ = Zo + system.beadZOffsetWithinSash;
  const beadInsetY = system.sashFaceIndoor;

  const beadBottomMatrix = basisMatrix(
    Z.clone(),
    Yn.clone(),
    X.clone(),
    new THREE.Vector3(-SW / 2, -SH / 2 + beadInsetY, beadZ),
  );
  const beadTopMatrix = basisMatrix(
    Z.clone(),
    Y.clone(),
    X.clone(),
    new THREE.Vector3(-SW / 2, SH / 2 - beadInsetY, beadZ),
  );
  const beadLeftMatrix = basisMatrix(
    Z.clone(),
    Xn.clone(),
    Y.clone(),
    new THREE.Vector3(-SW / 2 + beadInsetY, -SH / 2, beadZ),
  );
  const beadRightMatrix = basisMatrix(
    Z.clone(),
    X.clone(),
    Y.clone(),
    new THREE.Vector3(SW / 2 - beadInsetY, -SH / 2, beadZ),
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
