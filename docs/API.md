# API

This project has no backend, no HTTP API, and no persisted data. The "API"
that's worth documenting is:
1. The parametric inputs (`WINDOW`, `IGU`) that drive every geometry decision.
2. The component contract for `Window`.
3. The leva control schema in `Scene.tsx`.

## Parametric inputs

### `WINDOW` (src/window/dimensions.ts)

| Field              | Default | Unit | Effect                                                |
|--------------------|--------:|------|-------------------------------------------------------|
| `outerWidth`       |     800 | mm   | Outer X dimension of the frame.                       |
| `outerHeight`      |    1500 | mm   | Outer Y dimension of the frame.                       |
| `frameDepth`       |      76 | mm   | Frame thickness (Z), per the cross-section.           |
| `sashDepth`        |      76 | mm   | Sash thickness (Z); equal to frame depth.             |
| `sashOffsetZ`      |      15 | mm   | Sash recess inward of the frame's outdoor face.       |
| `frameFaceOutdoor` |      71 | mm   | Visible FRAME face on the OUTDOOR side, each side.    |
| `frameFaceIndoor`  |      38 | mm   | Visible FRAME face on the INDOOR side, each side.     |
| `sashFaceOutdoor`  |      51 | mm   | Visible SASH face on the OUTDOOR side, each side.     |
| `sashFaceIndoor`   |      84 | mm   | Visible SASH face on the INDOOR side, each side.      |
| `glazingRebate`    |      12 | mm   | Depth of the glazing rebate cut into the sash.        |
| `gasketSize`       |       4 | mm   | Square cross-section of the bulb-seal gaskets.        |
| `handleStileInset` |      42 | mm   | X offset of handle spindle from sash left edge.       |
| `floorPlaneSize`   |    3000 | mm   | Reference floor plane size below the window.          |

`SASH_RADIAL_STEP` (constant = `frameFaceOutdoor - frameFaceIndoor` = 33 mm)
is the lateral distance the sash outer outline expands from the outdoor face
to the indoor face on each side, matching the step in the frame's inner edge.

Helper functions:
- `frameOpeningOutdoor()` -> `{ width, height }` opening at the outdoor face
- `frameOpeningIndoor()` -> `{ width, height }` opening at the indoor face
- `frameOpening()` -> back-compat alias for `frameOpeningOutdoor()`
- `sashOuterAtOutdoor()` -> `{ width, height }` sash outer outline at outdoor face
- `sashOuterAtIndoor()` -> `{ width, height }` sash outer outline at indoor face
- `sashOuter()` -> alias for `sashOuterAtIndoor()` (the larger outline)
- `visibleGlass()` -> `{ width, height }` visible glass area (same on both sides)
- `glassOuter()` -> `{ width, height, visibleWidth, visibleHeight }`
- `iguCenterZ()` -> world Z of the IGU stack centre (centred in sash depth)
- `handleMountPosition()` -> `{ x, y, z }` world coordinates of rosette centre

### `IGU` (src/glazing/igu.ts)

Per the Guardian Performance Calculator certificate
`4s-18-4-20-4i-G.pdf`. **Note:** the certificate diagram clearly shows all
three panes are **6 mm** (1/4"), not 4 mm. The product code is misleading.

| Field                  | Value                                               |
|------------------------|-----------------------------------------------------|
| `label`                | `4s-18-4-20-4i-G (per certificate: 6-18-6-20-6)`    |
| `panes`                | 3 panes, each 6 mm Guardian ExtraClear              |
| `gaps`                 | [18 mm, 20 mm], both 10% air / 90% argon            |
| `totalThicknessMm`     | 56                                                  |
| `shgc`                 | 0.32                                                |
| `uValueWm2k`           | 0.51 (= 0.089 Btu/hr.ft^2.F * 5.678)                |
| `visibleTransmittance` | 63 (%)                                              |
| `weightKgPerM2`        | 42.1                                                |

Coatings:
- **S2** (face 2, outdoor side) = Guardian Sun 39 (CE) - solar control
- **S5** (face 5, indoor side)  = ClimaGuard Premium2 (CE) - low-e

## Component: `Window`

`src/window/Window.tsx`

```ts
interface WindowProps {
  handlePosition?: 'closed' | 'tilt' | 'open'; // default: 'closed'
  /** Flip OUTDOOR-facing surfaces to Renolit Anthracite foil. */
  outdoorAnthracite?: boolean; // default: false
  /** Flip INDOOR-facing surfaces (incl. glazing bead and indoor welds)
   *  to Renolit Anthracite foil. Independent of outdoorAnthracite. */
  indoorAnthracite?: boolean;  // default: false
}
```

Renders the entire assembly centred at world (0, 0, 0). The handle position
prop is forwarded to the vendored `Handle` component.

The two bicolor flags are independent — any of the four combinations
(white/white, white/anthracite, anthracite/white, anthracite/anthracite)
is valid. See D12 in DECISIONS.md for the per-edge classification logic.

## leva control schema

`Scene.tsx` exposes the following under the `Window` folder:

| Key                          | Type     | Default   | Effect                                              |
|------------------------------|----------|-----------|-----------------------------------------------------|
| `handlePosition`             | select   | `closed`  | Drives `Window.handlePosition`.                     |
| `viewSide`                   | select   | `outdoor` | Switches camera preset (outdoor / interior / etc.). |
| `showFloor`                  | boolean  | `true`    | Hides/shows the reference floor.                    |
| `Bicolor.outdoorAnthracite`  | boolean  | `false`   | Drives `Window.outdoorAnthracite`.                  |
| `Bicolor.indoorAnthracite`   | boolean  | `false`   | Drives `Window.indoorAnthracite`.                   |
| `Reset camera`               | button   | -         | Restores the active preset.                         |

## Camera presets

| Preset     | Position               | Target                        | FOV |
|------------|------------------------|-------------------------------|-----|
| `outdoor`  | `[1500, 500, -2400]`   | `[0, 0, frameDepth/2]`        | 35  |
| `interior` | `[-1300, 400, 2400]`   | `[-200, 0, frameDepth]`       | 35  |

## Scaling to other window sizes

Edit `WINDOW.outerWidth` and `WINDOW.outerHeight` in
`src/window/dimensions.ts`. All derived geometry (frame opening, sash outer,
glass area, handle mount X) is computed from these values. The handle
remains at vertical mid-height of the sash.

To change the IGU build, edit `IGU.panes` and `IGU.gaps` in
`src/glazing/igu.ts`. The total thickness is recomputed automatically. If
the new IGU exceeds the sash glazing rebate's clearance, the renderer will
still draw it - real-world clearance must be verified separately.
