# Architecture

## High level

`pvc-window-3d` is a Vite + React + three.js single-page app that renders an
interactive 3D model of a single-sash 800 x 1500 mm PVC window with a
triple-pane IGU and a Hoppe Amsterdam tilt-and-turn handle. The geometry is
fully parametric - every dimension lives in `src/window/dimensions.ts` and
`src/glazing/igu.ts`, so the same project will render any other size by
editing those two files.

```
+----------------+     +-------------------+
|   index.html   | --> |   src/main.tsx    |
+----------------+     +---------+---------+
                                 |
                                 v
                       +---------+---------+
                       |    src/App.tsx    |
                       +---------+---------+
                                 |
                                 v
                       +---------+---------+
                       |   src/Scene.tsx   |
                       |  Canvas + lights  |
                       |  + leva controls  |
                       +---------+---------+
                                 |
                                 v
                  +--------------+--------------+
                  |  src/window/Window.tsx      |
                  |  - Frame                    |
                  |  - Sash                     |
                  |  - Gaskets                  |
                  |  - Glazing (IGU)            |
                  |  - Handle (vendored)        |
                  +-----------------------------+
```

## Frontend stack

Identical to `hoppe-amsterdam-3d` so the handle module ports cleanly:

| Concern              | Choice                              |
|----------------------|-------------------------------------|
| Build / dev server   | Vite 8                              |
| UI framework         | React 19 + TypeScript               |
| 3D renderer          | three.js                            |
| 3D React bindings    | @react-three/fiber v9               |
| 3D helpers           | @react-three/drei (Environment,     |
|                      | OrbitControls, ContactShadows,      |
|                      | PerspectiveCamera)                  |
| UI controls          | leva                                |
| Test runner          | vitest (parametric geometry only)   |

## Module layout

| Path                              | Purpose                                                                 |
|-----------------------------------|-------------------------------------------------------------------------|
| `src/main.tsx`                    | React root.                                                             |
| `src/App.tsx`                     | Layout shell, header + footer overlays, mounts `Scene`.                 |
| `src/Scene.tsx`                   | Three.js scene: canvas, camera presets, lights, leva controls.          |
| `src/window/dimensions.ts`        | All window dimensions + derived geometry helpers + handle mount pos.    |
| `src/window/profile.ts`           | Frame and sash cross-section `THREE.Shape` builders.                    |
| `src/window/Frame.tsx`            | Outer frame - 4 mitered bars (clipping-plane miters at 45°).            |
| `src/window/Sash.tsx`             | Operable sash - 4 mitered bars + 4 snap-on glazing-bead bars.           |
| `src/window/Gaskets.tsx`          | Two perimeter gasket loops (frame-sash + sash-glass).                   |
| `src/window/Welds.tsx`            | Corner welds (зварні шви) - 32 weld beads (16 frame + 16 sash).         |
| `src/window/welds-spec.ts`        | Weld geometry helpers + constants (split for react-refresh).            |
| `src/window/Hinges.tsx`           | Two minimal hinges on the RIGHT (hinge-side) stile (D13, 2026-05-10).   |
| `src/window/sash-animation.ts`    | useSashAnimation hook + tilt/swing matrix builder + demo cycle (D15).   |
| `src/window/profile-systems/`     | Per-system geometry: generic-76 + veka-76-md (D14, 2026-05-10).         |
| `src/window/veka76md-spec.ts`     | Source-cited dimensions extracted from the official VEKA PDF.           |
| `src/window/WindowConfigContext.tsx` | React context: { system, outerWidth, outerHeight }.                  |
| `src/window/Window.tsx`           | Top-level assembly: composes Frame + Sash + Gaskets + Glazing + Handle + Hinges. |
| `src/glazing/igu.ts`              | IGU spec from the Guardian certificate.                                 |
| `src/glazing/Glazing.tsx`         | Three glass panes + two gas-fill volumes + perimeter spacer bars.       |
| `src/handle/dimensions.ts`        | VENDORED from `hoppe-amsterdam-3d`.                                     |
| `src/handle/Handle.tsx`           | VENDORED from `hoppe-amsterdam-3d`.                                     |
| `tests/dimensions.test.ts`        | Vitest parametric checks for all derived geometry.                      |

## Coordinate system

- 1 three.js unit = 1 mm (matches `hoppe-amsterdam-3d`).
- World axes:
  - **+X** = right (looking from outdoors toward the window).
  - **+Y** = up.
  - **+Z** = toward interior (handle/room side).
- Outer frame outdoor face at `z = 0`; interior face at `z = WINDOW.frameDepth` (= 76).
- Sash recessed inward by `WINDOW.sashOffsetZ` (= 15), so sash outdoor face is at `z = 15` and indoor face at `z = 91`.
- Window centred at `(0, 0)` in the XY plane.

## Cross-section profile model

The profile cross-sections (`makeFrameCrossSection`, `makeSashCrossSection`)
model the outer silhouette PLUS the major internal chambers of the
multi-chamber PVC profile, encoded as `holes` on the THREE.Shape. The
chambers are visible at the mitered corners (the 45° clipped end-face
exposes the cross-section). See DECISIONS.md D4 (reversed) and D10/D11
for details. The sash also has a SEPARATE snap-on glazing-bead shape
(`makeSashBeadCrossSection`).

Each cross-section is a `THREE.Shape` in the XY plane:
- shape **X axis** = profile **depth** (0 -> 76 mm, outdoor to interior)
- shape **Y axis** = section **face position** (frame: 0 = outer wall, up to
  71 mm at the outdoor inner edge with a step down to 38 mm at the indoor
  inner edge; sash: 0 = glass-side, up to 51 mm at the outdoor outer corner
  stepping out to 84 mm at the indoor outer corner)

`extrudeBar(shape, length)` then sweeps the section along its local +Z by
`length` mm. Each frame/sash has 4 such bars - top, bottom, left, right -
placed by an explicit basis matrix (`Matrix4.makeBasis`) that maps each
bar's local axes to world axes. Using a basis matrix per side instead of
Euler angles keeps the orientation logic readable and correct.

## Mitering

Each bar is extruded the FULL outer dimension of the perimeter (so
adjacent bars overlap at the corners), and the bar's material is given
two `THREE.Plane` clipping planes — one at each end — oriented at 45°
from the outer corner. The fragment shader trims everything outside the
diagonal, producing a true mitered corner that exposes the chambered
cross-section as open voids. The Canvas is created with
`gl={{ localClippingEnabled: true }}` so material-level clipping planes
are honoured. See DECISIONS.md D5 (reversed).

## Welds

Real PVC frames and sashes are corner-welded; a small bead of squeezed
plastic remains visible on each face of the profile at every miter
joint. `Welds.tsx` renders 32 such beads (4 corners × 4 faces × {frame,
sash}), each a 3 mm-wide × 0.5 mm-proud box along the 45° diagonal.
See DECISIONS.md D10.

## Handle integration

The Hoppe Amsterdam handle module (`Handle.tsx` + `dimensions.ts`) is
**vendored** (copied) from `C:\SuperWork\projects\hoppe-amsterdam-3d\src\handle\`
under `src/handle/` here. Reasons:
1. The source project is not packaged for npm.
2. A relative cross-project import would tie this project to the source
   project's path on disk, breaking portability.
3. The handle source is small (~250 lines) and stable.

To sync future changes from the source project, copy the two files over
manually. The vendored files have a `VENDORED from ...` header banner.

The handle's local frame matches this project's world frame exactly (Z is
spindle, lever drops along -Y in 'closed') so it mounts with a simple
position translation - no rotation needed.

## Testing

`npm run test` (vitest, headless Node) runs parametric geometry checks:
- frame opening + sash overlap math
- IGU layer build matches the Guardian certificate
- handle mount position (left stile, mid-height, interior face)

All tests are pure-function; no react-three-fiber rendering required.
