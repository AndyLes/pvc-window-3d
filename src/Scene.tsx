import { useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import {
  OrbitControls,
  ContactShadows,
  PerspectiveCamera,
  Sky,
  Environment,
} from '@react-three/drei';
import { useControls, button, folder } from 'leva';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { Window } from './window/Window';
import { PROFILE_SYSTEMS, type ProfileSystemId } from './window/profile-systems';
import type { HandlePosition } from './handle/dimensions';
import type { GasketColor } from './window/gasket-colors';
import type { SpacerColor } from './glazing/spacer-colors';
import { Clouds } from './scene/Clouds';

const FRAME_DEPTH = 76;

/**
 * Outer rectangle is hardcoded per user spec 2026-05-11 #12 (the resize
 * sliders were removed from leva). The underlying parametric code in
 * `dimensions.ts` and `Window.tsx` still accepts arbitrary outer dims so
 * the controls can be re-added later if needed.
 */
const OUTER_WIDTH = 1000;
const OUTER_HEIGHT = 1500;

const DEFAULT_CAMERA = {
  position: [1500, 500, -2400] as [number, number, number],
  target: [0, 0, FRAME_DEPTH / 2] as [number, number, number],
  fov: 35,
};

const INTERIOR_CAMERA = {
  position: [-1300, 400, 2400] as [number, number, number],
  target: [-200, 0, FRAME_DEPTH] as [number, number, number],
  fov: 35,
};

// Read URL query params once at module load so leva's initial values can be
// overridden externally (used by scripts/screenshot.mjs to drive the scene
// without clicking through the leva UI).
function readQueryOverrides() {
  if (typeof window === 'undefined') return {} as Record<string, string>;
  const out: Record<string, string> = {};
  const sp = new URLSearchParams(window.location.search);
  for (const [k, v] of sp.entries()) out[k] = v;
  return out;
}
const Q = readQueryOverrides();
const qBool = (k: string, dflt: boolean) =>
  k in Q ? Q[k] === 'true' || Q[k] === '1' : dflt;
const qStr = <T extends string>(k: string, dflt: T): T =>
  (k in Q ? (Q[k] as T) : dflt);

export function Scene() {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  // demoTrigger increments on every "Demo cycle" button click; passed to
  // Window which re-fires the animation sequence each time it changes.
  const [demoTrigger, setDemoTrigger] = useState(0);

  // Function-form of useControls returns [values, set, get]. The `set`
  // callback is needed by the Demo cycle so it can drive the leva
  // handlePosition through every waypoint (per user spec 2026-05-11 #13).
  const [
    {
      handlePosition,
      viewSide,
      showFloor,
      profileSystem,
      outdoorAnthracite,
      indoorAnthracite,
      gasketColor,
      spacerColor,
      hingeSide,
    },
    setControl,
  ] = useControls('Window', () => ({
    profileSystem: {
      value: 'veka-76-md' as ProfileSystemId,
      options: {
        'VEKA SOFTLINE 76 MD': 'veka-76-md',
        'Generic 76 mm': 'generic-76',
      },
      label: 'Profile system',
    },
    handlePosition: {
      value: qStr<HandlePosition>('handlePos', 'closed'),
      options: { Closed: 'closed', Tilt: 'tilt', Open: 'open' },
      label: 'Handle position',
    },
    hingeSide: {
      value: qStr<'right' | 'left'>('hingeSide', 'right'),
      options: { 'Right (DIN-LEFT)': 'right', 'Left (DIN-RIGHT)': 'left' },
      label: 'Hinge side',
    },
    'Demo cycle': button(() => {
      setDemoTrigger((n) => n + 1);
    }),
    viewSide: {
      value: qStr('camera', 'outdoor'),
      options: {
        Outdoor: 'outdoor',
        Interior: 'interior',
      },
      label: 'Camera preset',
    },
    showFloor: { value: qBool('showFloor', true), label: 'Show floor' },
    Bicolor: folder({
      outdoorAnthracite: {
        value: qBool('outdoorAnthracite', false),
        label: 'Outdoor anthracite',
      },
      indoorAnthracite: {
        value: qBool('indoorAnthracite', false),
        label: 'Indoor anthracite',
      },
    }),
    Gaskets: folder({
      gasketColor: {
        value: 'black' as GasketColor,
        options: { Black: 'black', 'Light grey': 'light-grey' },
        label: 'Gasket colour',
      },
    }),
    Spacers: folder({
      spacerColor: {
        value: 'aluminum' as SpacerColor,
        options: {
          Aluminum: 'aluminum',
          Black: 'black',
          'Light anthracite': 'light-anthracite',
          White: 'white',
        },
        label: 'Spacer colour',
      },
    }),
    'Reset camera': button((get) => {
      const c = controlsRef.current;
      if (!c) return;
      const v = (get('Window.viewSide') as string | undefined) ?? 'outdoor';
      const preset = v === 'interior' ? INTERIOR_CAMERA : DEFAULT_CAMERA;
      c.object.position.set(...preset.position);
      c.target.set(...preset.target);
      c.update();
    }),
  }));

  /** Setter function for the demo cycle to drive leva's handlePosition. */
  const setHandlePosition = (pos: HandlePosition) => {
    setControl({ handlePosition: pos });
  };

  const system = PROFILE_SYSTEMS[profileSystem as ProfileSystemId];

  const camPreset = viewSide === 'interior' ? INTERIOR_CAMERA : DEFAULT_CAMERA;

  useEffect(() => {
    const c = controlsRef.current;
    if (!c) return;
    c.object.position.set(...camPreset.position);
    c.target.set(...camPreset.target);
    c.update();
  }, [camPreset]);

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      gl={{ localClippingEnabled: true }}
    >
      <PerspectiveCamera
        makeDefault
        fov={camPreset.fov}
        position={camPreset.position}
        near={10}
        far={20000}
      />

      {/* Drei <Sky> — fully procedural Preetham shader; no external assets. */}
      <Sky
        distance={45000}
        turbidity={10}
        rayleigh={3}
        mieCoefficient={0.005}
        mieDirectionalG={0.7}
        sunPosition={[100, 30, 100]}
      />

      {/*
        <Environment> with a child sky generates an env map by snapshotting
        the scene's procedural sky into a cube render target on mount. This
        gives the IGU's MeshPhysicalMaterial (with transmission=1) and any
        anthracite/white profile (envMapIntensity > 0) a real sky reflection
        WITHOUT any network calls. `frames={1}` snapshots once.
      */}
      <Environment frames={1} resolution={256} background={false}>
        <Sky
          distance={45000}
          turbidity={10}
          rayleigh={3}
          mieCoefficient={0.005}
          mieDirectionalG={0.7}
          sunPosition={[100, 30, 100]}
        />
      </Environment>

      {/* Procedural cloud blobs — simple meshes, no external assets. */}
      <Clouds />

      {/*
        Lighting (per user spec 2026-05-12 #15): the previous values
        (hemi 0.55 + ambient 0.25 + directional 1.4 + Environment env-
        map ~1.0) over-exposed the white profile and washed out the
        welded miter grooves and V-cuts. Lower each component:
          hemi 0.55 → 0.35
          ambient 0.25 → 0.12
          directional 1.4 → 0.85 (warm white #fff5e8 — gentle paper
            warmth on the otherwise clinical PVC white)
      */}
      <hemisphereLight args={['#ffffff', '#9aa1a8', 0.35]} />
      <ambientLight intensity={0.12} />
      <directionalLight
        position={[1500, 2500, -1500]}
        color="#fff5e8"
        intensity={0.85}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={500}
        shadow-camera-far={6000}
        shadow-camera-left={-1500}
        shadow-camera-right={1500}
        shadow-camera-top={1500}
        shadow-camera-bottom={-1500}
      />

      {showFloor && (
        <mesh
          position={[0, -OUTER_HEIGHT / 2 - 5, FRAME_DEPTH / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[3000, 3000]} />
          {/* Slight green tint so the floor harmonises with the sky-lit
              outdoor view (Preetham sky has a faint blue cast which a pure
              grey floor would clash with). */}
          <meshStandardMaterial color="#bcc1bf" roughness={0.85} metalness={0} />
        </mesh>
      )}

      <ContactShadows
        position={[0, -OUTER_HEIGHT / 2 - 4, FRAME_DEPTH / 2]}
        opacity={0.3}
        scale={2000}
        blur={2.6}
        far={400}
        rotation={[-Math.PI / 2, 0, 0]}
      />

      <Window
        handlePosition={handlePosition as HandlePosition}
        outdoorAnthracite={outdoorAnthracite}
        indoorAnthracite={indoorAnthracite}
        system={system}
        outerWidth={OUTER_WIDTH}
        outerHeight={OUTER_HEIGHT}
        demoTrigger={demoTrigger}
        setHandlePosition={setHandlePosition}
        gasketColor={gasketColor as GasketColor}
        spacerColor={spacerColor as SpacerColor}
        hingeSide={hingeSide as 'right' | 'left'}
      />

      <OrbitControls
        ref={controlsRef}
        target={camPreset.target}
        enableDamping
        dampingFactor={0.08}
        minDistance={300}
        maxDistance={6000}
      />
    </Canvas>
  );
}
