import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  DIM,
  getHandlePositions,
  type HandlePosition,
  type HingeSide,
} from './dimensions';

/**
 * Hoppe "Amsterdam" tilt-and-turn window handle.
 *
 * VENDORED from C:\SuperWork\projects\hoppe-amsterdam-3d\src\handle\Handle.tsx
 * Keep in sync if the source project updates. Do not edit independently.
 *
 * Local coordinate convention (the handle is drawn in its own frame; the
 * window assembly applies a transform to mount it on the sash):
 * - Window/sash surface is the XY plane at z = 0.
 * - Rosette extrudes toward +Z (away from window, toward viewer).
 * - Rosette long axis is Y.
 * - Spindle axis (also lever-rotation axis) is +Z.
 * - In the closed position the lever drops along -Y from the elbow.
 */
interface HandleProps {
  position?: HandlePosition;
  /**
   * Optional animated-angle source. If supplied, the lever's Z-rotation is
   * driven from `angleRef.current` every frame instead of snapping to
   * `getHandlePositions(hingeSide)[position]`. Used by the sash animation
   * hook to make the handle visibly rotate during a transition's
   * Phase-1 (handle phase), before the sash starts moving.
   *
   * Per user spec 2026-05-11 #13.
   */
  angleRef?: React.RefObject<number>;
  /**
   * Which side carries the swing hinges. The `open` lever angle mirrors
   * with this prop — the lever always points toward the hinges.
   * Defaults to 'right' (DIN-LEFT, lever points right when open).
   * Per user spec 2026-05-12.
   */
  hingeSide?: HingeSide;
}

function makeStadiumShape(width: number, height: number, radius: number): THREE.Shape {
  const r = Math.min(radius, width / 2, height / 2);
  const w = width / 2;
  const h = height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(w, h - r);
  shape.lineTo(w, -h + r);
  shape.absarc(w - r, -h + r, r, 0, -Math.PI / 2, true);
  shape.lineTo(-w + r, -h);
  shape.absarc(-w + r, -h + r, r, -Math.PI / 2, -Math.PI, true);
  shape.lineTo(-w, h - r);
  shape.absarc(-w + r, h - r, r, Math.PI, Math.PI / 2, true);
  shape.lineTo(w - r, h);
  shape.absarc(w - r, h - r, r, Math.PI / 2, 0, true);
  return shape;
}

function makeMiteredPipe(
  radius: number,
  length: number,
  miterTop: { ny: number; nz: number } | null,
  segments = 64,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const topY = (theta: number): number => {
    if (!miterTop) return length;
    return length - (miterTop.nz / miterTop.ny) * radius * Math.sin(theta);
  };

  const sideStart = positions.length / 3;
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const cx = Math.cos(theta);
    const sx = Math.sin(theta);
    positions.push(radius * cx, 0, radius * sx);
    normals.push(cx, 0, sx);
    positions.push(radius * cx, topY(theta), radius * sx);
    normals.push(cx, 0, sx);
  }
  for (let i = 0; i < segments; i++) {
    const a = sideStart + i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const bottomCenterIdx = positions.length / 3;
  positions.push(0, 0, 0);
  normals.push(0, -1, 0);
  const bottomRingStart = positions.length / 3;
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    positions.push(radius * Math.cos(theta), 0, radius * Math.sin(theta));
    normals.push(0, -1, 0);
  }
  for (let i = 0; i < segments; i++) {
    indices.push(bottomCenterIdx, bottomRingStart + i, bottomRingStart + i + 1);
  }

  const capNormal = miterTop
    ? new THREE.Vector3(0, miterTop.ny, miterTop.nz).normalize()
    : new THREE.Vector3(0, 1, 0);
  const topCenterIdx = positions.length / 3;
  positions.push(0, length, 0);
  normals.push(capNormal.x, capNormal.y, capNormal.z);
  const topRingStart = positions.length / 3;
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    positions.push(radius * Math.cos(theta), topY(theta), radius * Math.sin(theta));
    normals.push(capNormal.x, capNormal.y, capNormal.z);
  }
  for (let i = 0; i < segments; i++) {
    indices.push(topCenterIdx, topRingStart + i + 1, topRingStart + i);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  return geom;
}

function useBrushedMetal() {
  return useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#c9ccd0',
        metalness: 0.92,
        roughness: 0.35,
        clearcoat: 0,
        reflectivity: 0.6,
      }),
    [],
  );
}

function useAccentMetal() {
  return useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#8c8f93',
        metalness: 0.95,
        roughness: 0.45,
      }),
    [],
  );
}

export function Handle({
  position = 'closed',
  angleRef,
  hingeSide = 'right',
}: HandleProps) {
  const metal = useBrushedMetal();
  const accent = useAccentMetal();
  const leverGroupRef = useRef<THREE.Group | null>(null);

  // If an animated-angle source is supplied, drive the lever group's
  // Z-rotation each frame from the ref. Otherwise the lever snaps to
  // the static prop-driven angle (back-compat path).
  useFrame(() => {
    if (angleRef && leverGroupRef.current) {
      leverGroupRef.current.rotation.z = angleRef.current;
    }
  });

  const rosetteShape = useMemo(
    () => makeStadiumShape(DIM.rosetteWidth, DIM.rosetteHeight, DIM.rosetteCornerRadius),
    [],
  );

  const neckGeom = useMemo(
    () => makeMiteredPipe(DIM.neckDiameter / 2, DIM.neckLength, { ny: 1, nz: 1 }),
    [],
  );

  const leverGeom = useMemo(
    () =>
      makeMiteredPipe(DIM.leverDiameter / 2, DIM.leverLength, { ny: 1, nz: -1 }),
    [],
  );

  const pivotZ = DIM.rosetteDepth + DIM.neckLength;
  const rotZ = getHandlePositions(hingeSide)[position];

  return (
    <group>
      <mesh material={metal} castShadow receiveShadow>
        <extrudeGeometry
          args={[
            rosetteShape,
            {
              depth: DIM.rosetteDepth,
              bevelEnabled: true,
              bevelThickness: 1.2,
              bevelSize: 1.2,
              bevelSegments: 6,
              curveSegments: 48,
            },
          ]}
        />
      </mesh>

      {[+1, -1].map((s) => (
        <mesh
          key={`cover-${s}`}
          position={[0, s * (DIM.rosetteHeight / 2 - 11), DIM.rosetteDepth + DIM.screwCoverHeight / 2]}
          rotation={[Math.PI / 2, 0, 0]}
          material={metal}
          castShadow
        >
          <cylinderGeometry
            args={[
              DIM.screwCoverDiameter / 2,
              DIM.screwCoverDiameter / 2,
              DIM.screwCoverHeight,
              24,
            ]}
          />
        </mesh>
      ))}

      <mesh
        position={[0, DIM.hexScrewOffsetY - DIM.rosetteHeight / 2, DIM.rosetteDepth + 0.05]}
        rotation={[Math.PI / 2, 0, 0]}
        material={accent}
      >
        <cylinderGeometry args={[DIM.hexScrewDiameter / 2, DIM.hexScrewDiameter / 2, 0.6, 6]} />
      </mesh>

      {[+1, -1].map((s) => (
        <mesh
          key={`screwhole-${s}`}
          position={[0, s * (DIM.screwHoleSpacing / 2), -0.05]}
          rotation={[Math.PI / 2, 0, 0]}
          material={accent}
        >
          <cylinderGeometry
            args={[DIM.screwHoleDiameter / 2, DIM.screwHoleDiameter / 2, 0.6, 24]}
          />
        </mesh>
      ))}

      <mesh
        position={[0, 0, -DIM.spindlePegLength / 2]}
        material={accent}
        castShadow
      >
        <boxGeometry
          args={[DIM.spindlePegSize, DIM.spindlePegSize, DIM.spindlePegLength]}
        />
      </mesh>

      <group ref={leverGroupRef} rotation={[0, 0, angleRef ? 0 : rotZ]}>
        <mesh
          position={[0, 0, DIM.rosetteDepth]}
          rotation={[Math.PI / 2, 0, 0]}
          geometry={neckGeom}
          material={metal}
          castShadow
        />
        <mesh
          position={[0, -DIM.leverLength, pivotZ]}
          geometry={leverGeom}
          material={metal}
          castShadow
        />
      </group>
    </group>
  );
}
