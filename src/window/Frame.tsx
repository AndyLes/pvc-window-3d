import { useMemo } from 'react';
import * as THREE from 'three';
import { extrudeMiteredBar } from './profile';
import { buildBarMaterialPair } from './materials';
import { useBicolor } from './BicolorContext';
import { useWindowConfig } from './WindowConfigContext';

/**
 * PVC outer frame — four bars (top, bottom, left, right) extruded from
 * the active profile system's frame cross-section, mitered at the corners
 * via 45° clipping planes, multi-materialised for bicolor support.
 *
 * --- 2026-05-10 #7 refactor -------------------------------------------
 * Cross-section + dimensions now come from `useWindowConfig()` instead of
 * the module-level `WINDOW`/`profile` imports. The module is otherwise
 * unchanged from the previous iteration.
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

export function Frame() {
  const { system, outerWidth: W, outerHeight: H } = useWindowConfig();
  const cs = useMemo(() => system.makeFrameShape(), [system]);
  const { outdoorAnthracite, indoorAnthracite } = useBicolor();

  // 2026-05-11 #11: switched from extrudeClassifiedBar + clipping planes
  // to extrudeMiteredBar (miters baked into geometry). The Frame doesn't
  // animate, so the rotation issue doesn't apply here, but we use the
  // same path for consistency with Sash + simpler material pipeline.
  const horizontalGeom = useMemo(() => extrudeMiteredBar(cs, W), [cs, W]);
  const verticalGeom = useMemo(() => extrudeMiteredBar(cs, H), [cs, H]);

  const X = new THREE.Vector3(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const Xn = new THREE.Vector3(-1, 0, 0);
  const Yn = new THREE.Vector3(0, -1, 0);

  const bottomMatrix = basisMatrix(
    Z.clone(),
    Y.clone(),
    X.clone(),
    new THREE.Vector3(-W / 2, -H / 2, 0),
  );

  const topMatrix = basisMatrix(
    Z.clone(),
    Yn.clone(),
    X.clone(),
    new THREE.Vector3(-W / 2, H / 2, 0),
  );

  const leftMatrix = basisMatrix(
    Z.clone(),
    X.clone(),
    Y.clone(),
    new THREE.Vector3(-W / 2, -H / 2, 0),
  );

  const rightMatrix = basisMatrix(
    Z.clone(),
    Xn.clone(),
    Y.clone(),
    new THREE.Vector3(W / 2, -H / 2, 0),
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

  return (
    <group name="Frame">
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
    </group>
  );
}
