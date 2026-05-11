import { useMemo } from 'react';
import * as THREE from 'three';
import { glassOuterFor, iguCenterZFor } from '../window/dimensions';
import { useWindowConfig } from '../window/WindowConfigContext';
import { IGU } from './igu';
import { SPACER_COLOR_VALUES, type SpacerColor } from './spacer-colors';

/**
 * IGU pane materials.
 *
 * Per user spec 2026-05-11 #13: full transmission (1.0) + envMapIntensity
 * (1.0) so the procedural sky from Scene.tsx reflects and transmits
 * through the IGU correctly. Each pane is a `MeshPhysicalMaterial` with
 * `transmission=1` (real glass-like refraction), `envMapIntensity=1`
 * (sky reflection) and a thin tint multiplier on `attenuationColor` for
 * the low-e and solar coatings.
 */
const PANE_MATERIALS = IGU.panes.map(
  (p) =>
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      metalness: 0.0,
      roughness: 0.05,
      transmission: 1.0,
      thickness: p.thickness,
      ior: 1.52,
      attenuationColor: new THREE.Color(p.tintColor),
      attenuationDistance: 800,
      envMapIntensity: 1.0,
      transparent: true,
      opacity: 0.5 * p.tintFactor,
      side: THREE.DoubleSide,
    }),
);

const GAS_MATERIAL = new THREE.MeshBasicMaterial({
  color: '#dde7ec',
  transparent: true,
  opacity: 0.05,
  side: THREE.DoubleSide,
});

function useSpacerMaterial(color: SpacerColor): THREE.MeshStandardMaterial {
  return useMemo(() => {
    const cfg = SPACER_COLOR_VALUES[color];
    return new THREE.MeshStandardMaterial({
      color: cfg.color,
      metalness: cfg.metalness,
      roughness: cfg.roughness,
    });
  }, [color]);
}

/**
 * IGU — three glass panes + two argon-filled gaps + spacer-bar perimeter.
 *
 * Refactored 2026-05-10 #7 to derive its position from the active profile
 * system + outer rectangle via `useWindowConfig()`. The IGU is mounted
 * inside the SASH group (in `Window.tsx`) so it moves with the sash when
 * the window opens.
 */
interface GlazingProps {
  /** IGU spacer-bar colour. Default 'aluminum' (factory standard). */
  spacerColor?: SpacerColor;
}

export function Glazing({ spacerColor = 'aluminum' }: GlazingProps = {}) {
  const { system, outerWidth, outerHeight } = useWindowConfig();
  const outer = { outerWidth, outerHeight };
  const go = glassOuterFor(system, outer);
  const SPACER_MATERIAL = useSpacerMaterial(spacerColor);
  const stackCenterZ = iguCenterZFor(system, IGU.totalThicknessMm);
  const stackStartZ = stackCenterZ - IGU.totalThicknessMm / 2;

  const layers: { z: number; thickness: number; kind: 'pane' | 'gap'; idx: number }[] = [];
  let cursor = stackStartZ;
  IGU.panes.forEach((p, i) => {
    layers.push({ z: cursor + p.thickness / 2, thickness: p.thickness, kind: 'pane', idx: i });
    cursor += p.thickness;
    if (i < IGU.gaps.length) {
      const g = IGU.gaps[i];
      layers.push({ z: cursor + g.thickness / 2, thickness: g.thickness, kind: 'gap', idx: i });
      cursor += g.thickness;
    }
  });

  /**
   * Spacer geometry per user 2026-05-10 #9:
   *   - Glass-to-glass spacer width = the FULL gap depth (16 mm). The
   *     spacer fills the entire space between adjacent panes; previously
   *     the code rendered it at `gap * 0.6` (≈ 9.6 mm) which read as a
   *     thin internal bar instead of the warm-edge perimeter element.
   *   - Radial inset from the IGU edge = ~10 mm visible from outside,
   *     matching the typical sight-line to the spacer.
   *
   * Each spacer is a closed rectangular ring around the IGU perimeter.
   * Its DEPTH-direction (Z) dimension equals the gap thickness exactly;
   * its RADIAL-direction (X/Y) thickness is the visible bar width.
   */
  const spacerInset = 8; // mm from glass edge to spacer outer edge
  const spacerVisibleWidth = 10; // mm visible bar width (radial)
  const spacers: { z: number; thickness: number }[] = layers
    .filter((l) => l.kind === 'gap')
    .map((g) => ({ z: g.z, thickness: g.thickness }));

  // Per user spec 2026-05-11 #12: the IGU's outer edges are hidden under
  // the bead+rebate by `glazingRebate` mm on every side. Render the IGU
  // at the GLASS-OUTER size (visible aperture + 2 * glazingRebate), not
  // at the visible-aperture size — this puts the actual IGU edge under
  // the bead with the visible aperture being the cropped centre that
  // shows through the bead.
  const iguWidth = go.width;
  const iguHeight = go.height;

  return (
    <group name="Glazing">
      {layers.map((l) => {
        if (l.kind === 'pane') {
          return (
            <mesh
              key={`pane-${l.idx}`}
              position={[0, 0, l.z]}
              material={PANE_MATERIALS[l.idx]}
            >
              <boxGeometry args={[iguWidth, iguHeight, l.thickness]} />
            </mesh>
          );
        }
        return (
          <mesh key={`gap-${l.idx}`} position={[0, 0, l.z]} material={GAS_MATERIAL}>
            <boxGeometry args={[iguWidth - 2, iguHeight - 2, l.thickness * 0.98]} />
          </mesh>
        );
      })}

      {spacers.map((sp, i) => {
        const spOuterW = iguWidth - 2 * spacerInset;
        const spOuterH = iguHeight - 2 * spacerInset;
        // Spacer DEPTH = full gap thickness (16 mm) — fills glass-to-glass.
        const spacerDepth = sp.thickness;
        return (
          <group key={`spacer-${i}`} position={[0, 0, sp.z]} name={`spacer-ring-${i}`}>
            <mesh
              name="spacer-top"
              material={SPACER_MATERIAL}
              position={[0, spOuterH / 2 - spacerVisibleWidth / 2, 0]}
            >
              <boxGeometry args={[spOuterW, spacerVisibleWidth, spacerDepth]} />
            </mesh>
            <mesh
              name="spacer-bottom"
              material={SPACER_MATERIAL}
              position={[0, -spOuterH / 2 + spacerVisibleWidth / 2, 0]}
            >
              <boxGeometry args={[spOuterW, spacerVisibleWidth, spacerDepth]} />
            </mesh>
            <mesh
              name="spacer-right"
              material={SPACER_MATERIAL}
              position={[spOuterW / 2 - spacerVisibleWidth / 2, 0, 0]}
            >
              <boxGeometry args={[spacerVisibleWidth, spOuterH, spacerDepth]} />
            </mesh>
            <mesh
              name="spacer-left"
              material={SPACER_MATERIAL}
              position={[-spOuterW / 2 + spacerVisibleWidth / 2, 0, 0]}
            >
              <boxGeometry args={[spacerVisibleWidth, spOuterH, spacerDepth]} />
            </mesh>
          </group>
        );
      })}

      {[stackStartZ - 0.5, stackStartZ + IGU.totalThicknessMm + 0.5].map((z, i) => (
        <mesh key={`rim-${i}`} position={[0, 0, z]}>
          <ringGeometry
            args={[
              Math.min(go.visibleWidth, go.visibleHeight) / 2 - 4,
              Math.min(go.visibleWidth, go.visibleHeight) / 2,
              4,
            ]}
          />
          <meshBasicMaterial color="#2a2c2f" transparent opacity={0.0} />
        </mesh>
      ))}
    </group>
  );
}
