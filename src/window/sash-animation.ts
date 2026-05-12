/**
 * Sash opening animation.
 *
 * --- 2026-05-12 #18 update (per user) -----------------------------------
 * The animation phase ORDER now depends on transition DIRECTION:
 *
 *   • OPENING  (closed → open, closed → tilt): handle rotates first
 *     (0.5 s), then sash moves (0.7 s). Total 1.2 s.
 *   • CLOSING  (open → closed, tilt → closed): sash moves first
 *     (0.7 s), then handle rotates (0.5 s). Total 1.2 s.
 *
 * Critical invariant: HANDLE ROTATION CAN ONLY HAPPEN WHILE THE SASH IS
 * AT THE CLOSED POSITION. If the sash is in motion (tilting or swinging
 * mid-way), the handle stays static. Real tilt-and-turn hardware locks
 * the handle once the sash starts to move — this models that.
 *
 * tilt ↔ open routing (must pass through closed per #14) expands as:
 *   tilt → open  : sash-closes (0.7s) → handle tilt→closed (0.5s)
 *                  → CLOSED_PAUSE (0.2s)
 *                  → handle closed→open (0.5s) → sash-opens (0.7s)
 *                  Total = 2.6 s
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
 *   2. Splitting EVERY transition into TWO sub-phases (order per #18):
 *        OPENING — handle then sash; CLOSING — sash then handle.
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

/**
 * Pause inserted at the closed waypoint when a multi-step transition
 * routes through closed (e.g. tilt → open).
 *
 * Per user spec 2026-05-12 #17: real tilt-and-turn hardware briefly
 * locks at the closed position before the latch can be re-engaged for
 * the next mode. This pause makes the queued tilt → closed → open
 * sequence visibly settle at closed for ~200 ms before the next
 * step begins. Total cadence from tilt to open:
 *   tilt-close-handle (0.5 s)
 *   + tilt-sash-close (0.7 s)
 *   + CLOSED_PAUSE     (0.2 s)
 *   + open-handle      (0.5 s)
 *   + open-sash        (0.7 s)
 *   = 2.6 s
 */
export const CLOSED_PAUSE_MS = 200;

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
 * Direction of a single animation step. 'opening' means the sash is
 * leaving the closed state (handle rotates FIRST, then sash moves).
 * 'closing' means the sash is returning to closed (sash moves FIRST,
 * then handle rotates). Per user spec 2026-05-12 #18.
 */
export type StepDirection = 'opening' | 'closing';

/**
 * One animation step — the sash + handle should reach `targetPosition`
 * by the end of this step. Routing through the closed position (when
 * required by tilt ↔ open) is enforced by `routeQueue` which inserts a
 * 'closed' step between any tilt → open / open → tilt direct transition.
 *
 * `direction` controls phase order:
 *   - 'opening': handle phase (0..HANDLE_PHASE_MS), then sash phase
 *                (HANDLE_PHASE_MS..STEP_DURATION_MS).
 *   - 'closing': sash phase (0..SASH_PHASE_MS), then handle phase
 *                (SASH_PHASE_MS..STEP_DURATION_MS).
 */
export interface AnimationStep {
  targetPosition: HandlePosition;
  /** Total duration (ms) of the step (handle + sash phase together). */
  durationMs: number;
  /** Phase ordering convention — see `StepDirection`. */
  direction: StepDirection;
}

/**
 * Classify a single transition's direction.
 *   - target === 'closed' → CLOSING (sash moves first, handle rotates last)
 *   - else → OPENING (handle rotates first, sash moves last)
 *
 * Special case for tilt ↔ open routing through closed: the FIRST step
 * (→ closed) is a CLOSING step; the SECOND step (closed → open or
 * closed → tilt) is an OPENING step.
 */
function directionForTarget(target: HandlePosition): StepDirection {
  return target === 'closed' ? 'closing' : 'opening';
}

/**
 * Build the queue of steps to go from `current` → `target`. If the
 * transition needs to pass through closed (tilt → open or open → tilt),
 * the queue contains TWO steps: → closed (CLOSING), then → target
 * (OPENING). Otherwise the queue contains a single step whose direction
 * is `directionForTarget(target)`.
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
      { targetPosition: 'closed', durationMs: STEP_DURATION_MS, direction: 'closing' },
      { targetPosition: target, durationMs: STEP_DURATION_MS, direction: 'opening' },
    ];
  }
  return [{
    targetPosition: target,
    durationMs: STEP_DURATION_MS,
    direction: directionForTarget(target),
  }];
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
  /** Direction tag — controls phase order (handle-first vs sash-first). */
  direction: StepDirection;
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
  /**
   * Hold (ms) AFTER the step's sash phase finishes before the next step
   * begins. Used to insert the CLOSED_PAUSE between a routed
   * tilt → closed → open queue's two steps. 0 for the final step (or
   * for single-step queues).
   */
  holdAfterMs: number;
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
  function makeQueuedStep(step: AnimationStep, holdAfterMs = 0): QueuedStep {
    const t = targetsForPosition(step.targetPosition, tiltRadians);
    const targetHandleAngle = handlePositionAngles[step.targetPosition];
    return {
      targetPosition: step.targetPosition,
      direction: step.direction,
      targetTilt: t.tilt,
      targetSwing: t.swing,
      targetHandleAngle,
      startMs: 0,
      handlePhaseMs: HANDLE_PHASE_MS,
      sashPhaseMs: SASH_PHASE_MS,
      holdAfterMs,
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
   *  state, which `beginNextStep` snapshots).
   *
   *  When the route has multiple steps (i.e. the request had to be
   *  routed through closed because the sash wasn't already there),
   *  insert a `CLOSED_PAUSE_MS` hold after every step EXCEPT the last
   *  one. This makes the closed waypoint visible — the sash settles for
   *  ~200 ms before the next phase begins, matching real tilt-and-turn
   *  hardware behaviour where the latch must lock at closed before the
   *  next mode can be engaged. */
  function enqueueRouteTo(target: HandlePosition, now: number) {
    const st = animState.current;
    const steps = routeQueue(st.lastTargetPosition, target);
    if (steps.length === 0) {
      st.queue = [];
      st.activeIdx = -1;
      return;
    }
    st.queue = steps.map((step, i) =>
      makeQueuedStep(step, i < steps.length - 1 ? CLOSED_PAUSE_MS : 0),
    );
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
      // Per user spec 2026-05-12 #18, phase order depends on direction:
      //   - 'opening': handle phase first (0..handlePhaseMs), then
      //                sash phase (handlePhaseMs..stepEndMs)
      //   - 'closing': sash phase first (0..sashPhaseMs), then
      //                handle phase (sashPhaseMs..stepEndMs)
      // Critical invariant: the handle never animates while the sash is
      // mid-motion. Each phase is exclusive — when the active phase is
      // sash, the handle holds its from-angle; when active is handle,
      // the sash holds its from-pose.
      let handlePhaseStart: number;
      let sashPhaseStart: number;
      if (step.direction === 'opening') {
        handlePhaseStart = 0;
        sashPhaseStart = step.handlePhaseMs;
      } else {
        // closing
        sashPhaseStart = 0;
        handlePhaseStart = step.sashPhaseMs;
      }
      const handleElapsed = elapsed - handlePhaseStart;
      const handleT = Math.max(
        0,
        Math.min(1, handleElapsed / step.handlePhaseMs),
      );
      const handleEased = easeInOut(handleT);
      st.handleAngle =
        step.fromHandleAngle +
        (step.targetHandleAngle - step.fromHandleAngle) * handleEased;
      const sashElapsed = elapsed - sashPhaseStart;
      const sashT = Math.max(0, Math.min(1, sashElapsed / step.sashPhaseMs));
      const sashEased = easeInOut(sashT);
      st.tilt = step.fromTilt + (step.targetTilt - step.fromTilt) * sashEased;
      st.swing = step.fromSwing + (step.targetSwing - step.fromSwing) * sashEased;
      // Step finished? Honour the per-step `holdAfterMs` so the sash
      // visibly rests at the intermediate waypoint (e.g. the closed
      // pause between tilt → closed → open) before the next step.
      const stepEndMs = step.handlePhaseMs + step.sashPhaseMs;
      if (elapsed >= stepEndMs + step.holdAfterMs) {
        // Snap to exact targets to avoid drift.
        st.handleAngle = step.targetHandleAngle;
        st.tilt = step.targetTilt;
        st.swing = step.targetSwing;
        beginNextStep(now);
      } else if (elapsed >= stepEndMs) {
        // In the hold window — snap to targets and idle.
        st.handleAngle = step.targetHandleAngle;
        st.tilt = step.targetTilt;
        st.swing = step.targetSwing;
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
