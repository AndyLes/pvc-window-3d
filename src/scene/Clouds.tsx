import { useMemo } from 'react';
import * as THREE from 'three';

/**
 * Low-poly white cloud blobs at altitude.
 *
 * Per user spec 2026-05-11 #13: simple meshes with `MeshBasicMaterial
 * color='white' opacity=0.85 transparent`. NO external assets — every
 * cloud is built from a few SphereGeometries clustered together.
 *
 * Placed far from the window (~3000-6000 mm) and high (Y > 1500 mm) so
 * they read as distant atmospheric perspective elements, not props near
 * the camera. Position values are deterministic (no Math.random) so the
 * scene renders identically across reloads / screenshots.
 */

interface BlobSpec {
  /** World position (mm). */
  position: [number, number, number];
  /** Radius scale of each lobe (mm). */
  scale: number;
  /** Per-blob lobe offsets (in local coords) and per-lobe radius scale. */
  lobes: ReadonlyArray<{ offset: [number, number, number]; r: number }>;
}

const CLOUDS: ReadonlyArray<BlobSpec> = [
  {
    position: [-2800, 2400, -1800],
    scale: 280,
    lobes: [
      { offset: [0, 0, 0], r: 1.0 },
      { offset: [0.9, 0.1, 0.05], r: 0.8 },
      { offset: [-0.85, 0.05, -0.1], r: 0.85 },
      { offset: [0.4, 0.5, 0.1], r: 0.7 },
      { offset: [-0.3, 0.45, -0.05], r: 0.65 },
    ],
  },
  {
    position: [2200, 1900, -2400],
    scale: 220,
    lobes: [
      { offset: [0, 0, 0], r: 1.0 },
      { offset: [0.95, 0.0, 0.0], r: 0.75 },
      { offset: [-0.8, 0.1, 0.05], r: 0.8 },
      { offset: [0.3, 0.45, 0.0], r: 0.65 },
    ],
  },
  {
    position: [800, 2700, -3200],
    scale: 320,
    lobes: [
      { offset: [0, 0, 0], r: 1.0 },
      { offset: [1.0, -0.05, 0.0], r: 0.85 },
      { offset: [-0.95, 0.05, -0.1], r: 0.85 },
      { offset: [0.5, 0.55, 0.0], r: 0.7 },
      { offset: [-0.4, 0.6, 0.0], r: 0.7 },
      { offset: [0, 0.85, -0.05], r: 0.55 },
    ],
  },
  {
    position: [-1600, 2100, -3500],
    scale: 200,
    lobes: [
      { offset: [0, 0, 0], r: 1.0 },
      { offset: [0.85, 0.05, 0.0], r: 0.8 },
      { offset: [-0.8, 0.0, 0.0], r: 0.75 },
    ],
  },
];

export function Clouds() {
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        fog: false,
      }),
    [],
  );

  return (
    <group name="Clouds">
      {CLOUDS.map((c, i) => (
        <group key={`cloud-${i}`} position={c.position}>
          {c.lobes.map((l, j) => (
            <mesh
              key={`lobe-${j}`}
              position={[
                l.offset[0] * c.scale,
                l.offset[1] * c.scale,
                l.offset[2] * c.scale,
              ]}
              material={material}
            >
              <sphereGeometry args={[l.r * c.scale, 14, 10]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}
