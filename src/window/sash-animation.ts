/**
 * Sash opening animation.
 *
 * --- 2026-05-11 #13 rewrite (per user) ----------------------------------
 * Replaces the single-target tween with a STEP QUEUE that supports:
 *
 *   1. Routing tilt ↔ open transitions THROUGH the closed state. A direct
 *      tilt → open or open → tilt is enqueued as TWO steps (→ closed,
 *      then → target). closed ↔ tilt and closed ↔ open stay as a single
 *      step. This matches the real tilt-and-turn mechanism — the latch
 *      can only switch mode while in the closed position.
 *
 *   2. Splitting EVERY transition into TWO sub-phases:
 *        Phase 1 (handlePhase): handle rotates to its new target angle
 *                                (~0.5 s).
 *        Phase 2 (sashPhase):   sash transforms to its new position
 *                                (~0.7 s).
 *      Phase 1 always precedes phase 2 (in BOTH directions). Real
 *      tilt-and-turn behaviour: handle engages mechanism first, then
 *      sash motion.
 *
 *   3. Demo cycle: closed → tilt → closed → open → closed (5 leva
 *      handlePosition assignments) with hold delays between each.
 *      Demo updates the leva control (caller supplies a setter), so the
 *      handle visibly rotates AS THE DEMO PLAYS.
 *
 * The hook now exposes both the sash transform (consumed by `Window`'s
 * animated group) AND the interpolated handle angle (consumed by the
 * `<Handle>` component, replacing its previous direct prop-driven
 * rotation). The handle's visible angle is therefore tied to the animation
 * timeline, not the leva control's instantaneous value.
 * ----------------------------------------------------------------------
 *
 * Carry-over from the previous iteration (still valid):
 *   - One animated group hosts every part that moves with the sash —
 *     no follower split, no 1-frame lag.
 *   - tilt: rotate around bottom-X axis (bottom edge fixed, top swings in)
 *   - swing: rotate around right-Y axis (right edge fixed, left swings in)
 *   - hinge axes: 12 mm offset from sash bbox + 12 mm past frame indoor
 *     face per D15 v2.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getHandlePositions,
  type HandlePosition,
  type HingeSide as HandleHingeSide,
} from '../handle/dimensions';
import { sashOuterAtIndoorFor, type OuterDims } from './dimensions';
import type { ProfileSystem } from './profile-systems';

/**
 * Target top-of-sash horizontal displacement when fully tilted (mm).
 */
export const TILT_TOP_OFFSET_MM = 150;

/**
 * Per-user-spec offset (mm) of the hinge axis from the sash bounding box.
 */
export const HINGE_AXIS_OFFSET_MM = 12;

/**
 * Compute the tilt rotation angle for a given sash inner height.
 */
export function tiltAngleForSashHeight(sashInnerHeightMm: number): number {
  const radius = sashInnerHeightMm + HINGE_AXIS_OFFSET_MM;
  const ratio = Math.min(1, TILT_TOP_OFFSET_MM / radius);
  return Math.asin(ratio);
}

/** Back-compat constant — tilt angle for the LEGACY 800 x 1500 outer. */
export const TILT_RADIANS = tiltAngleForSashHeight(1500 - 2 * 38);

/** Maximum swing angle when 'open' (handle-side edge into the room). */
export const SWING_RADIANS = THREE.MathUtils.degToRad(85);

// --- Phase timings (ms) -----------------------------------------------------

/**
 * Handle rotation phase duration. Per user spec 2026-05-11 #13: ~0.5 s.
 */
export const HANDLE_PHASE_MS = 500;
/**
 * Sash transform phase duration. Per user spec 2026-05-11 #13: ~0.7 s.
 */
export const SASH_PHASE_MS = 700;
/** Total per-step transition duration (handle + sash, sequential). */
export const STEP_DURATION_MS = HANDLE_PHASE_MS + SASH_PHASE_MS;

/** Hold delay (ms) at each waypoint of the demo cycle. */
export const DEMO_HOLD_MS = 800;

// --- Hinge axes -------------------------------------------------------------

/** Which side of the sash carries the hinges (opposite the handle). */
export type HingeSide = 'right' | 'left';

export interface SashHingeAxes {
  bottomHingeY: number;
  sideHingeX: number;
  hingePlaneZ: number;
  hingeSide: HingeSide;
}

export function computeHingeAxes(
  system: ProfileSystem,
  outer: OuterDims,
  hingeSide: HingeSide = 'right',
): SashHingeAxes {
  const sash = sashOuterAtIndoorFor(system, outer);
  const sideSign = hingeSide === 'right' ? +1 : -1;
  return {
    bottomHingeY: -sash.height / 2 - HINGE_AXIS_OFFSET_MM,
    sideHingeX: sideSign * (sash.width / 2 + HINGE_AXIS_OFFSET_MM),
    hingePlaneZ: system.frameDepth + HINGE_AXIS_OFFSET_MM,
    hingeSide,
  };
}

// --- Sash transform ---------------------------------------------------------

interface ChannelTargets {
  tilt: number;
  swing: number;
}

function targetsForPosition(
  position: HandlePosition,
  tiltRadians: number,
): ChannelTargets {
  switch (position) {
    case 'tilt':
      return { tilt: tiltRadians, swing: 0 };
    case 'open':
      return { tilt: 0, swing: SWING_RADIANS };
    case 'closed':
    default:
      return { tilt: 0, swing: 0 };
  }
}

export function buildSashMatrix(
  tilt: number,
  swing: number,
  axes: SashHingeAxes,
): THREE.Matrix4 {
  const { bottomHingeY, sideHingeX, hingePlaneZ, hingeSide } = axes;
  const target = new THREE.Matrix4().identity();

  if (tilt !== 0) {
    const tToOrigin = new THREE.Matrix4().makeTranslation(0, -bottomHingeY, -hingePlaneZ);
    const rotX = new THREE.Matrix4().makeRotationX(+tilt);
    const tBack = new THREE.Matrix4().makeTranslation(0, bottomHingeY, hingePlaneZ);
    target.multiply(tBack).multiply(rotX).multiply(tToOrigin);
  }

  if (swing !== 0) {
    const swingSign = hingeSide === 'right' ? +1 : -1;
    const tToOrigin = new THREE.Matrix4().makeTranslation(-sideHingeX, 0, -hingePlaneZ);
    const rotY = new THREE.Matrix4().makeRotationY(swingSign * swing);
    const tBack = new THREE.Matrix4().makeTranslation(sideHingeX, 0, hingePlaneZ);
    target.multiply(tBack).multiply(rotY).multiply(tToOrigin);
  }

  return target;
}

// --- Easing -----------------------------------------------------------------

function easeInOut(t: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t)));
}

// --- Step queue routing -----------------------------------------------------

/**
 * One animation step — the sash + handle should reach `targetPosition`
 * by the end of this step. Routing through the closed position (when
 * required by tilt ↔ open) is enforced by `routeQueue` which inserts a
 * 'closed' step between any tilt → open / open → tilt direct transition.
 */
export interface AnimationStep {
  targetPosition: HandlePosition;
  /** Total duration (ms) of the step (handle + sash phase together). */
  durationMs: number;
}

/**
 * Build the queue of steps to go from `current` → `target`. If the
 * transition needs to pass through closed (tilt → open or open → tilt),
 * the queue contains TWO steps: → closed, then → target. Otherwise the
 * queue contains a single step.
 *
 * Returns an empty array if `current === target` (nothing to animate).
 *
 * Exported for tests.
 */
export function routeQueue(
  current: HandlePosition,
  target: HandlePosition,
): AnimationStep[] {
  if (current === target) return [];
  // Direct tilt ↔ open is illegal — must pass through closed.
  if (
    (current === 'tilt' && target === 'open') ||
    (current === 'open' && target === 'tilt')
  ) {
    return [
      { targetPosition: 'closed', durationMs: STEP_DURATION_MS },
      { targetPosition: target, durationMs: STEP_DURATION_MS },
    ];
  }
  return [{ targetPosition: target, durationMs: STEP_DURATION_MS }];
}

// --- Demo cycle -------------------------------------------------------------

/**
 * Demo cycle waypoints — 5 leva.set() calls with hold delays.
 * Per user spec: closed → tilt → closed → open → closed.
 *
 * Exported as length 5 (matches the test in the brief).
 */
export const DEMO_WAYPOINTS: ReadonlyArray<HandlePosition> = [
  'closed',
  'tilt',
  'closed',
  'open',
  'closed',
] as const;

// --- Hook -------------------------------------------------------------------

interface UseSashAnimationParams {
  handlePosition: HandlePosition;
  system: ProfileSystem;
  outer: OuterDims;
  /**
   * Bumped by the leva "Demo cycle" button. When non-zero and changed,
   * starts the demo sequence — which calls `setHandlePosition` for each
   * waypoint with hold delays in between.
   */
  demoTrigger: number;
  /** Setter for the leva `handlePosition` control. Used by the demo cycle
   *  to drive the visible handle through every waypoint. */
  setHandlePosition?: (pos: HandlePosition) => void;
  hingeSide?: HingeSide;
}

interface SashAnimationHandle {
  groupRef: React.RefObject<THREE.Group | null>;
  /** Returns the current interpolated handle angle (radians). Reactive
   *  via subscription is overkill; the Handle component reads it via
   *  `handleAngleRef.current` in its own render. */
  handleAngleRef: React.RefObject<number>;
  getCurrent: () => { tilt: number; swing: number; handleAngle: number };
  isDemoRunning: () => boolean;
  /** Returns the currently-pending step queue (length). For tests. */
  getQueueLength: () => number;
}

interface QueuedStep {
  targetPosition: HandlePosition;
  /** Sash channel targets (computed from targetPosition + tiltRadians). */
  targetTilt: number;
  targetSwing: number;
  /** Handle target angle (radians). */
  targetHandleAngle: number;
  /** Step start timestamps (filled in when the step becomes active). */
  startMs: number;
  /** Phase durations (ms). */
  handlePhaseMs: number;
  sashPhaseMs: number;
  /** Snapshots of the previous-state values at the moment this step starts. */
  fromTilt: number;
  fromSwing: number;
  fromHandleAngle: number;
}

export function useSashAnimation({
  handlePosition,
  system,
  outer,
  demoTrigger,
  setHandlePosition,
  hingeSide = 'right',
}: UseSashAnimationParams): SashAnimationHandle {
  const groupRef = useRef<THREE.Group | null>(null);
  // Per user spec 2026-05-12: handle 'open' angle mirrors with hingeSide.
  // For DIN-LEFT (hingeSide='right') open = +π/2; for DIN-RIGHT
  // (hingeSide='left') open = -π/2 (lever swings the other way toward
  // the LEFT hinges).
  const handlePositionAngles = getHandlePositions(hingeSide as HandleHingeSide);
  const handleAngleRef = useRef<number>(handlePositionAngles[handlePosition]);

  // Compute initial sash channel targets so the animation state matches
  // the leva initial handlePosition (e.g. when ?handlePos=open is passed
  // via URL params — the sash should be open from frame 1, not snap from
  // closed to open via animation).
  const initialTilt = handlePosition === 'tilt'
    ? tiltAngleForSashHeight(sashOuterAtIndoorFor(system, outer).height)
    : 0;
  const initialSwing = handlePosition === 'open' ? SWING_RADIANS : 0;

  const animState = useRef<{
    tilt: number;
    swing: number;
    handleAngle: number;
    queue: QueuedStep[];
    activeIdx: number;
    activeStartedAt: number;
    /** Tracks the leva position our last step targeted. Used to detect
     *  user-driven leva changes vs demo-driven changes. */
    lastTargetPosition: HandlePosition;
    demoActive: boolean;
    demoWaypointIdx: number;
    demoNextActionAt: number;
  }>({
    tilt: initialTilt,
    swing: initialSwing,
    handleAngle: handlePositionAngles[handlePosition],
    queue: [],
    activeIdx: -1,
    activeStartedAt: 0,
    lastTargetPosition: handlePosition,
    demoActive: false,
    demoWaypointIdx: 0,
    demoNextActionAt: 0,
  });

  const axes = useMemo(
    () => computeHingeAxes(system, outer, hingeSide),
    [system, outer, hingeSide],
  );
  const sashHeight = useMemo(
    () => sashOuterAtIndoorFor(system, outer).height,
    [system, outer],
  );
  const tiltRadians = useMemo(() => tiltAngleForSashHeight(sashHeight), [sashHeight]);

  /** Convert a step (target position) into a `QueuedStep` populated from
   *  the current (live) state. `startMs` is filled in when the step
   *  becomes active. */
  function makeQueuedStep(step: AnimationStep): QueuedStep {
    const t = targetsForPosition(step.targetPosition, tiltRadians);
    const targetHandleAngle = handlePositionAngles[step.targetPosition];
    return {
      targetPosition: step.targetPosition,
      targetTilt: t.tilt,
      targetSwing: t.swing,
      targetHandleAngle,
      startMs: 0,
      handlePhaseMs: HANDLE_PHASE_MS,
      sashPhaseMs: SASH_PHASE_MS,
      fromTilt: 0,
      fromSwing: 0,
      fromHandleAngle: 0,
    };
  }

  /** Begin the next step in the queue (snapshot the FROM values from
   *  the live anim state and stamp `startMs`). */
  function beginNextStep(now: number) {
    const st = animState.current;
    if (st.activeIdx + 1 >= st.queue.length) {
      st.activeIdx = -1;
      return;
    }
    st.activeIdx += 1;
    const step = st.queue[st.activeIdx];
    step.startMs = now;
    step.fromTilt = st.tilt;
    step.fromSwing = st.swing;
    step.fromHandleAngle = st.handleAngle;
  }

  /** Replace the queue with a freshly-routed sequence ending at `target`.
   *  Drops any in-progress step (so the next step starts from the live
   *  state, which `beginNextStep` snapshots). */
  function enqueueRouteTo(target: HandlePosition, now: number) {
    const st = animState.current;
    const steps = routeQueue(st.lastTargetPosition, target);
    if (steps.length === 0) {
      st.queue = [];
      st.activeIdx = -1;
      return;
    }
    st.queue = steps.map(makeQueuedStep);
    st.activeIdx = -1;
    st.lastTargetPosition = target;
    beginNextStep(now);
  }

  // Watch leva-driven handlePosition changes (skipped while demo is
  // running — demo drives leva itself, and we don't want to re-enqueue
  // on every demo-driven leva tick).
  useEffect(() => {
    const st = animState.current;
    if (st.demoActive) return;
    if (handlePosition === st.lastTargetPosition && st.activeIdx === -1) return;
    enqueueRouteTo(handlePosition, performance.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handlePosition, tiltRadians]);

  // Demo trigger — start the cycle. The cycle waits in `useFrame` for
  // each waypoint's hold delay before calling `setHandlePosition` to
  // advance to the next. Initial waypoint is set immediately.
  useEffect(() => {
    if (demoTrigger === 0) return;
    const st = animState.current;
    st.demoActive = true;
    st.demoWaypointIdx = 0;
    const now = performance.now();
    // Drive the leva control to the FIRST demo waypoint immediately.
    if (setHandlePosition) {
      setHandlePosition(DEMO_WAYPOINTS[0]);
    }
    // Schedule the next waypoint in (handle + sash phase + hold) ms.
    st.demoNextActionAt = now + STEP_DURATION_MS + DEMO_HOLD_MS;
    // Manually enqueue (since the leva-watch effect is skipped while
    // demo is active — it won't fire from the setHandlePosition above
    // anyway, since we set demoActive=true first).
    enqueueRouteTo(DEMO_WAYPOINTS[0], now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoTrigger, tiltRadians]);

  useFrame(() => {
    const st = animState.current;
    const now = performance.now();

    // --- Demo cycle stepping ---
    if (st.demoActive && now >= st.demoNextActionAt) {
      st.demoWaypointIdx += 1;
      if (st.demoWaypointIdx >= DEMO_WAYPOINTS.length) {
        st.demoActive = false;
      } else {
        const next = DEMO_WAYPOINTS[st.demoWaypointIdx];
        if (setHandlePosition) setHandlePosition(next);
        // The setHandlePosition causes the leva-watch effect to fire
        // ONLY if demoActive is false. Since it's still true here, we
        // must enqueue manually:
        enqueueRouteTo(next, now);
        st.demoNextActionAt = now + STEP_DURATION_MS + DEMO_HOLD_MS;
      }
    }

    // --- Step interpolation ---
    if (st.activeIdx >= 0 && st.activeIdx < st.queue.length) {
      const step = st.queue[st.activeIdx];
      const elapsed = now - step.startMs;
      // Phase 1: handle rotates (0..handlePhaseMs).
      const handleT = Math.max(
        0,
        Math.min(1, elapsed / step.handlePhaseMs),
      );
      const handleEased = easeInOut(handleT);
      st.handleAngle =
        step.fromHandleAngle +
        (step.targetHandleAngle - step.fromHandleAngle) * handleEased;
      // Phase 2: sash transforms (handlePhaseMs..handlePhaseMs+sashPhaseMs).
      const sashElapsed = elapsed - step.handlePhaseMs;
      const sashT = Math.max(0, Math.min(1, sashElapsed / step.sashPhaseMs));
      const sashEased = easeInOut(sashT);
      st.tilt = step.fromTilt + (step.targetTilt - step.fromTilt) * sashEased;
      st.swing = step.fromSwing + (step.targetSwing - step.fromSwing) * sashEased;
      // Step finished?
      if (elapsed >= step.handlePhaseMs + step.sashPhaseMs) {
        // Snap to exact targets to avoid drift.
        st.handleAngle = step.targetHandleAngle;
        st.tilt = step.targetTilt;
        st.swing = step.targetSwing;
        beginNextStep(now);
      }
    }

    // --- Apply ---
    handleAngleRef.current = st.handleAngle;
    if (groupRef.current) {
      const m = buildSashMatrix(st.tilt, st.swing, axes);
      groupRef.current.matrix.copy(m);
      groupRef.current.matrixAutoUpdate = false;
    }
  });

  return {
    groupRef,
    handleAngleRef,
    getCurrent: () => ({
      tilt: animState.current.tilt,
      swing: animState.current.swing,
      handleAngle: animState.current.handleAngle,
    }),
    isDemoRunning: () => animState.current.demoActive,
    getQueueLength: () =>
      Math.max(0, animState.current.queue.length - Math.max(0, animState.current.activeIdx + 1)) +
      (animState.current.activeIdx >= 0 ? 1 : 0),
  };
}
