import { useMemo } from 'react';
import * as THREE from 'three';
import {
  buildFrameWeldsFor,
  buildSashWeldsFor,
  WELD_WIDTH,
  WELD_GROOVE_DEPTH,
  type Weld,
} from './welds-spec';
import { useBicolor } from './BicolorContext';
import { useWindowConfig } from './WindowConfigContext';
import { useMaterials } from './materials';

/**
 * Corner welds — same as before, but the per-corner spec now derives from
 * the active profile system + outer rectangle via `useWindowConfig()`.
 *
 * The Welds group is rendered in two halves:
 *   - FrameWelds — child of the static frame (don't move with the sash)
 *   - SashWelds  — child of the animated Sash group (move with the sash)
 * That split is enforced by Window.tsx; this component returns just the
 * group named by its `target` prop, since the frame and sash halves need
 * to live in different parents in the scene graph.
 *
 * --- 2026-05-11 #13 update --------------------------------------------
 * The weld bar now shares the SAME material as the surrounding profile
 * face — when bicolor toggles flip, the weld follows automatically.
 * The bar is a thin slab inset 0.5 mm INWARD from the face plane (so it
 * reads as a shadow line / V-trough). It has no visible top surface
 * (the slab top sits exactly at face level), only narrow side walls
 * inside the groove. With the same material as the host face, the slab
 * disappears into the surface and only the 0.5 mm vertical reveal
 * around its edge reads as a shadow line.
 * ----------------------------------------------------------------------
 */

function WeldMesh({
  weld,
  material,
}: {
  weld: Weld;
  material: THREE.Material;
}) {
  return (
    <mesh
      position={weld.position}
      rotation={weld.rotation}
      material={material}
      castShadow
    >
      <boxGeometry args={[weld.length, WELD_WIDTH, WELD_GROOVE_DEPTH]} />
    </mesh>
  );
}

interface WeldsProps {
  /** Which set of welds to render in this instance. */
  target: 'frame' | 'sash';
}

export function Welds({ target }: WeldsProps) {
  const { system, outerWidth, outerHeight } = useWindowConfig();
  const { outdoorAnthracite, indoorAnthracite } = useBicolor();
  // Welds use the SAME materials as the surrounding profile face — so
  // when the bicolor flag flips, the welds follow automatically. Built
  // by `useMaterials` (the same factory used for the bars), so a
  // weld-side material has identical colour / roughness / clearcoat to
  // the host face material (passes the new equality test in tests).
  const { indoor, outdoor } = useMaterials(outdoorAnthracite, indoorAnthracite);
  const welds = useMemo(() => {
    const outer = { outerWidth, outerHeight };
    return target === 'frame'
      ? buildFrameWeldsFor(system, outer)
      : buildSashWeldsFor(system, outer);
  }, [target, system, outerWidth, outerHeight]);

  return (
    <group name={target === 'frame' ? 'FrameWelds' : 'SashWelds'}>
      {welds.map((w, i) => (
        <WeldMesh
          key={`${target}-w-${i}`}
          weld={w}
          material={w.class === 'outdoor' ? outdoor : indoor}
        />
      ))}
    </group>
  );
}

// Re-exports (back-compat) — referenced by tests but no longer load-bearing
// internally since the weld now uses the host face material.
export { WELD_WIDTH, WELD_GROOVE_DEPTH };
