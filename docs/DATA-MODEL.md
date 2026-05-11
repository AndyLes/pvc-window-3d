# Data model

All values in millimetres unless otherwise noted. 1 three.js unit = 1 mm.

## Window cross-section (per user clarification 2026-05-09)

The cross-section is ASYMMETRIC: the visible frame and sash face widths
differ between the outdoor and indoor elevations, the sash is recessed 15 mm
inward of the frame's outdoor face, and the IGU sits centred in the sash
depth.

| Field                | Value | Meaning                                              |
|----------------------|------:|------------------------------------------------------|
| `frameDepth`         | 76 mm | Frame profile depth (Z, outdoor face -> indoor face) |
| `sashDepth`          | 76 mm | Sash profile depth (equal to frame)                  |
| `sashOffsetZ`        | 15 mm | Sash recess: sash outdoor face at world z = 15       |
| `frameFaceOutdoor`   | 71 mm | Visible frame face from OUTDOOR view, each side      |
| `frameFaceIndoor`    | 38 mm | Visible frame face from INDOOR view, each side       |
| `sashFaceOutdoor`    | 51 mm | Visible sash face from OUTDOOR view, each side       |
| `sashFaceIndoor`     | 84 mm | Visible sash face from INDOOR view, each side        |
| `glazingRebate`      | 12 mm | Glazing rebate notch depth                           |

Both faces show 122 mm of inset on each side (frame + sash):
`71 + 51 = 38 + 84 = 122 mm`. The sash outer outline is wider on the indoor
face than the outdoor face by `2 * (frameFaceOutdoor - frameFaceIndoor) = 66 mm`
on each axis.

Two gasket bulb seals visible in the drawing:
- one between frame and sash (sealed when window is closed)
- one between sash rebate and IGU outdoor face (glazing seal)

A typical PVC window has a SECOND glazing-side gasket on the indoor side
(under the snap-on glazing bead). The Gaskets module renders all three.

## Outer rectangle (the brief)

| Field         | Value     |
|---------------|----------:|
| `outerWidth`  | 800 mm    |
| `outerHeight` | 1500 mm   |

## Derived geometry chain

```
frameOpeningOutdoor = outerRect - 2 * frameFaceOutdoor
                    = 800 - 142 = 658 mm wide
                    = 1500 - 142 = 1358 mm tall

frameOpeningIndoor  = outerRect - 2 * frameFaceIndoor
                    = 800 - 76 = 724 mm wide
                    = 1500 - 76 = 1424 mm tall

sashOuterAtOutdoor  = frameOpeningOutdoor (sash flushes with frame opening
                    at the outdoor face)
                    = 658 x 1358 mm

sashOuterAtIndoor   = frameOpeningIndoor  (sash flushes with frame opening
                    at the indoor face — wider, the sash steps OUT here)
                    = 724 x 1424 mm

visibleGlass        = outerRect - 2 * (frameFaceOutdoor + sashFaceOutdoor)
                    = outerRect - 2 * (frameFaceIndoor  + sashFaceIndoor)
                    = 800 - 244 = 556 mm wide
                    = 1500 - 244 = 1256 mm tall

cutGlass            = visibleGlass + 2 * glazingRebate
                    = 556 + 24 = 580 mm wide
                    = 1256 + 24 = 1280 mm tall

iguCenterZ          = sashOffsetZ + sashDepth / 2 = 15 + 38 = 53 mm
                    (IGU stack centred in the sash depth; 44 mm IGU in a
                     76 mm sash leaves 16 mm clearance on each face)
```

## IGU build (per Guardian certificate `4s-16-4-16-4i-G`, geometry follows product code)

Triple-pane unit, outdoors -> indoors:

| Layer    | Thickness | Material / fill                              |
|----------|----------:|----------------------------------------------|
| GLASS 1  | 4 mm      | Guardian ExtraClear (CE), Sun 39 coating S2  |
| GAP 1    | 16 mm     | 10% air / 90% argon                          |
| GLASS 2  | 4 mm      | Guardian ExtraClear (CE), no coating         |
| GAP 2    | 16 mm     | 10% air / 90% argon                          |
| GLASS 3  | 4 mm      | Guardian ExtraClear (CE), ClimaGuard Premium2 S5 |
| **Total**| **44 mm** |                                              |

Performance (NFRC 2010 nominal centre-of-glass):

| Property                       | Value                            |
|--------------------------------|----------------------------------|
| Solar Heat Gain Coefficient    | 0.32                             |
| U-value                        | 0.089 Btu/hr.ft^2.F = 0.51 W/m^2K|
| Visible Light Transmittance    | 63 %                             |
| Visible Reflectance (outdoor)  | 14 %                             |
| Visible Reflectance (indoor)   | 16 %                             |
| Solar Transmittance            | 28 %                             |
| Solar Reflectance (outdoor)    | 44 %                             |
| Glazing weight                 | 8.62 lb/ft^2 = 42.1 kg/m^2       |

**Per user clarification 2026-05-09 #2** - the IGU build follows the
certificate's PRODUCT CODE (`4s-16-4-16-4i`), not the page-1
illustration. The illustration's "1/4 in" pane labels are stock graphic
and should be ignored for geometry. The certificate's optical / thermal
performance values (SHGC 0.32, U 0.089 Btu/hr.ft²·F = 0.51 W/m²K, VLT
63 %) still apply as-is. See DECISIONS.md D6.

## Materials

| Component                  | Material approximation                    |
|----------------------------|-------------------------------------------|
| Frame & sash (PVC)         | `MeshPhysicalMaterial`, color `#f4f4f2`,  |
|                            | roughness 0.45, clearcoat 0.15            |
| Gaskets (EPDM)             | `MeshStandardMaterial`, color `#bcbfc2`,  |
|                            | roughness 0.9, metalness 0.0              |
| Glass panes                | `MeshPhysicalMaterial`, transmission ~0.85,|
|                            | per-pane tint per `IguPane.tintColor`     |
| IGU spacer bars            | `MeshStandardMaterial`, color `#9ea3a8`,  |
|                            | metalness 0.7                             |
| Handle (vendored)          | brushed aluminium - see hoppe-amsterdam-3d|

## Handle position

| Axis | Value                        | Justification                                    |
|------|------------------------------|--------------------------------------------------|
| X    | `-sashOuter.width/2 + 42`    | Centred on the visible 84 mm sash left stile.   |
| Y    | `0`                          | Vertical mid-height of the sash (sash is centred|
|      |                              | at world Y = 0; 1460 mm tall sash -> handle at  |
|      |                              | 730 mm above bottom of sash).                   |
| Z    | `sashOffsetZ + sashDepth` (= 91) | Mounted on the interior face of the sash. |

The handle's local frame (rosette extrudes along +Z, lever drops along -Y
in 'closed') maps directly to world frame, so no rotation is needed.

## Confidence notes

- The six face/depth numbers (71, 51, 38, 84, 76, 15) come directly from
  the user (2026-05-09) reconciling the original drawing's asymmetric
  geometry. They supersede the previous symmetric interpretation.
- Internal chamber walls in the PVC profile are NOT modelled - they are
  invisible in an assembled window and only matter for thermal/structural
  analysis.
- Gasket cross-section is approximated as a 4 mm square; real bulb seals
  are more complex but the visual difference at viewing distance is small.
- The handle's stile inset (42 mm) is centred on the visible 84 mm INDOOR
  sash face. A real-world hardware spec sheet would override this.
- The frame inner step and matching sash outer step are placed at half the
  profile depth (z = 38 mm in profile-local). The exact step depth is not
  visible from either elevation; only the radial step height (33 mm)
  matters for the front views.
