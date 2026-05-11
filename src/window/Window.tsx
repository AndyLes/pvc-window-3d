import { useMemo } from 'react';
import { Frame } from './Frame';
import { Sash } from './Sash';
import { Gaskets } from './Gaskets';
import type { GasketColor } from './gasket-colors';
import { Welds } from './Welds';
// Hinges intentionally not rendered per user spec 2026-05-11 #12. The
// `Hinges` component is preserved in `./Hinges.tsx` for future re-enable.
// import { Hinges } from './Hinges';
import { Glazing } from '../glazing/Glazing';
import type { SpacerColor } from '../glazing/spacer-colors';
import { Handle } from '../handle/Handle';
import { type HandlePosition } from '../handle/dimensions';
import { handleMountPositionFor } from './dimensions';
import { BicolorContext } from './BicolorContext';
import {
  ProfileSystemContext,
  type ProfileSystem,
  DEFAULT_PROFILE_SYSTEM,
} from './profile-systems';
import {
  WindowConfigContext,
  type WindowConfig,
} from './WindowConfigContext';
import { useSashAnimation, type HingeSide } from './sash-animation';

interface WindowProps {
  handlePosition?: HandlePosition;
  outdoorAnthracite?: boolean;
  indoorAnthracite?: boolean;
  /** Active profile system (selected via leva). */
  system?: ProfileSystem;
  outerWidth?: number;
  outerHeight?: number;
  /** Bumped by the leva "Demo cycle" button to trigger an automated sequence. */
  demoTrigger?: number;
  /**
   * Setter for the leva `handlePosition` control. Used by the demo
   * cycle to drive the visible handle through every waypoint
   * (closed → tilt → closed → open → closed). Per user spec
   * 2026-05-11 #13.
   */
  setHandlePosition?: (pos: HandlePosition) => void;
  /** EPDM gasket colour. */
  gasketColor?: GasketColor;
  /** IGU spacer-bar colour. */
  spacerColor?: SpacerColor;
  /** Which side carries the swing hinges (default 'right' = DIN-left). */
  hingeSide?: HingeSide;
}

/**
 * Single-sash PVC window assembly.
 *
 * --- 2026-05-10 #9 update (per user) -----------------------------------
 * Scene-graph refactor for the open/tilt animation. The previous
 * iteration used TWO animated groups: the `<Sash>` group (mutated via a
 * forwarded ref) PLUS a sibling follower group that mirrored the sash
 * matrix one frame later. The follower hosted the IGU, sash welds,
 * sash-side gaskets, and the handle.
 *
 * The split caused a visible "sash-falls-apart" bug during animation:
 *   - The follower applied the sash's matrix one frame LATE, so during
 *     fast transitions the IGU + handle visibly lagged the sash bars by
 *     ~1 frame.
 *   - The hinges lived in the static frame group, so the visible pin
 *     stayed put while the leaf rotated around it.
 *
 * The new layout puts EVERY part that moves with the sash inside ONE
 * animated `<group ref={sashGroupRef}>`. R3F's parent→child render order
 * means all children inherit the same animated transform in the same
 * frame, so the sash assembly always renders as a single rigid body.
 *
 * Layout:
 *   <group name="Window">
 *     <group name="window-static">           ← stays put
 *       <Frame /> <FrameWelds /> <FrameGaskets />
 *     </group>
 *     <group ref={sashGroupRef} name="window-moving">  ← animated
 *       <Sash />              (sash bars + glazing bead)
 *       <SashWelds />
 *       <SashGaskets />
 *       <Glazing />           (IGU + spacer rings)
 *       <Handle />
 *       <Hinges />            (travels with sash so the pin reads on
 *                              the leaf during open/tilt motion)
 *     </group>
 *   </group>
 *
 * `useSashAnimation` mutates the moving group's matrix every frame via
 * `useFrame`. There is no follower; the parent-pivot trick is encoded in
 * `buildSashMatrix` (T(pivot) · R · T(-pivot)).
 * ----------------------------------------------------------------------
 */
export function Window({
  handlePosition = 'closed',
  outdoorAnthracite = false,
  indoorAnthracite = false,
  system = DEFAULT_PROFILE_SYSTEM,
  outerWidth = 1000,
  outerHeight = 1500,
  demoTrigger = 0,
  setHandlePosition,
  gasketColor = 'black',
  spacerColor = 'aluminum',
  hingeSide = 'right',
}: WindowProps) {
  const config: WindowConfig = useMemo(
    () => ({ system, outerWidth, outerHeight }),
    [system, outerWidth, outerHeight],
  );

  const bicolor = useMemo(
    () => ({ outdoorAnthracite, indoorAnthracite }),
    [outdoorAnthracite, indoorAnthracite],
  );

  const mount = handleMountPositionFor(system, { outerWidth, outerHeight }, hingeSide);

  const { groupRef: sashGroupRef, handleAngleRef } = useSashAnimation({
    handlePosition,
    system,
    outer: { outerWidth, outerHeight },
    demoTrigger,
    setHandlePosition,
    hingeSide,
  });

  return (
    <ProfileSystemContext.Provider value={system}>
      <WindowConfigContext.Provider value={config}>
        <BicolorContext.Provider value={bicolor}>
          <group name="Window">
            {/* Static parts — frame, frame welds, frame-side gaskets. */}
            <group name="window-static">
              <Frame />
              <Welds target="frame" />
              <Gaskets target="frame" color={gasketColor} />
            </group>

            {/* Animated sash group — every moving child sits here so
                they all inherit the same transform every frame. */}
            <group ref={sashGroupRef} name="window-moving">
              <Sash />
              <Welds target="sash" />
              <Gaskets target="sash" color={gasketColor} />
              <Glazing spacerColor={spacerColor} />
              <group position={[mount.x, mount.y, mount.z]}>
                <Handle
                  position={handlePosition}
                  angleRef={handleAngleRef}
                  hingeSide={hingeSide}
                />
              </group>
              {/* Hinges intentionally hidden per user spec 2026-05-11 #12.
                  Component is kept in ./Hinges.tsx for re-enable. */}
            </group>
          </group>
        </BicolorContext.Provider>
      </WindowConfigContext.Provider>
    </ProfileSystemContext.Provider>
  );
}
