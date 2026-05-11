/**
 * Hinges (зашивні петлі) — minimal schematic geometry on the hinge-side
 * stile of the sash.
 *
 * For the DIN-LEFT tilt-and-turn convention used throughout this project
 * (handle on the LEFT stile per D2), hinges live on the RIGHT stile. Two
 * hinges are rendered: one near the top, one near the bottom, set in the
 * gap between the sash outer-wall and the frame inner-wall so they are
 * barely visible when the window is closed but become obvious during
 * tilt/swing motion.
 *
 * Each hinge is a cylindrical pivot pin + a small bracket plate. The pin's
 * axis is vertical (Y) — that's the rotation axis for the swing-open
 * motion, so the pin geometrically represents the swing hinge axis. The
 * tilt axis (bottom horizontal) is implied; a real tilt-and-turn uses the
 * SAME bottom hinge plus a stay-arm at the top, but we don't render the
 * stay arm here (kept minimal per spec).
 *
 * Hinges are PART OF THE SASH conceptually for the swing motion — they
 * stay in their nominal world position when the sash tilts (they're
 * attached to the frame side at the pivot plate) and they rotate with the
 * sash when it swings (because the sash rotates around their pin). For
 * simplicity we render them inside the static `<group name="Hinges">`
 * (children of the static frame) — the visual "rotation with the sash"
 * during swing is provided by the sash leaf passing right next to them,
 * which is correct for what the user can observe at this scale.
 *
 * Per `docs/DECISIONS.md` D2 update (2026-05-10 #7): hinges ARE rendered
 * (previously they were not — the pre-animation iteration had a static
 * sash so hinge geometry was redundant).
 */

import { useMemo } from 'react';
import * as THREE from 'three';
import { sashOuterAtIndoorFor } from './dimensions';
import { useWindowConfig } from './WindowConfigContext';
import type { HingeSide } from './sash-animation';

const HINGE_METAL = new THREE.MeshStandardMaterial({
  color: '#2c2f33',
  metalness: 0.85,
  roughness: 0.45,
});

const HINGE_PIN_RADIUS = 6;
const HINGE_PIN_HEIGHT = 70;
const HINGE_BRACKET_W = 22;
const HINGE_BRACKET_H = 90;
const HINGE_BRACKET_T = 4;

/**
 * Hinge X coordinate in world: just inside the frame inner wall on the
 * right side. The sash outer-wall (right edge) sits at +sashOuter.width/2;
 * the frame inner-wall sits a few mm beyond that; the pin centre lives in
 * between in the gap.
 */
function HingePair({ hingeSide = 'right' }: { hingeSide?: HingeSide }) {
  const { system, outerWidth, outerHeight } = useWindowConfig();
  const sash = useMemo(
    () => sashOuterAtIndoorFor(system, { outerWidth, outerHeight }),
    [system, outerWidth, outerHeight],
  );

  const sideSign = hingeSide === 'right' ? +1 : -1;
  const pinX = sideSign * (sash.width / 2 + HINGE_PIN_RADIUS + 1); // 1 mm gap from sash
  const pinZ = system.sashOffsetZ + system.sashDepth / 2; // mid-sash depth
  const bracketSign = sideSign; // bracket plate sits OUTSIDE the pin (toward the frame reveal)

  // Place hinges at 12 % from top and bottom of the sash (Euro convention).
  const topY = sash.height / 2 - sash.height * 0.12;
  const bottomY = -sash.height / 2 + sash.height * 0.12;

  return (
    <group name="HingePair">
      {[topY, bottomY].map((y, i) => (
        <group key={i} position={[pinX, y, pinZ]}>
          <mesh material={HINGE_METAL} castShadow>
            <cylinderGeometry
              args={[HINGE_PIN_RADIUS, HINGE_PIN_RADIUS, HINGE_PIN_HEIGHT, 24]}
            />
          </mesh>
          {/* Bracket plate — flat rectangle attached to the frame side. */}
          <mesh
            material={HINGE_METAL}
            position={[bracketSign * (HINGE_PIN_RADIUS + HINGE_BRACKET_T / 2), 0, 0]}
            castShadow
          >
            <boxGeometry
              args={[HINGE_BRACKET_T, HINGE_BRACKET_H, HINGE_BRACKET_W]}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function Hinges({ hingeSide = 'right' }: { hingeSide?: HingeSide } = {}) {
  return <HingePair hingeSide={hingeSide} />;
}
