# Decisions

## D1 - Stack identical to `hoppe-amsterdam-3d`

**Decision.** Vite + React 19 + TypeScript + three.js + @react-three/fiber +
@react-three/drei + leva, plus vitest for parametric tests.

**Why.** The Hoppe Amsterdam handle is a vendored module from
`hoppe-amsterdam-3d`. Using the same stack means the handle source compiles
and renders unchanged - no API translation needed.

**Trade-off.** None worth flagging. The handle project's stack was already
chosen with this kind of assembly use in mind.

## D2 - Sash opening style: tilt-and-turn, handle on LEFT stile (DIN-left)

**Decision.** The window is a tilt-and-turn casement. The handle is mounted
on the LEFT stile of the sash (when viewed from indoors), at vertical
mid-height. The sash opens inward (turns to the right and tilts at top).

**Why.**
- The HOPE Amsterdam handle as authored in `hoppe-amsterdam-3d` is
  explicitly a tilt-and-turn handle (`HANDLE_POSITIONS = closed | tilt | open`,
  matching the Euro tilt-and-turn standard's three positions).
- The handle's "closed" position has the lever pointing DOWN (-Y in its
  local frame). On a tilt-and-turn window the lever points DOWN when the
  window is locked, regardless of left/right hand. So the handle's closed
  orientation is correct without rotation.
- Choosing LEFT vs RIGHT for the stile is arbitrary in absence of a hand
  spec from the user. DIN-left (handle on the left when looking from the
  room) is more common for new installs in Europe; we picked it.
- The mid-height mounting (~750 mm from sash bottom of a 1500 mm window,
  exactly 730 mm in our case after frame inset) matches Euro hardware
  convention - typical handle height is 1000-1100 mm from finished floor
  for ergonomic reach, and a window installed with sill at ~900 mm puts
  mid-sash at exactly that height.

**Reversibility.** To swap to RIGHT stile, change `handleStileInset` in
`window/dimensions.ts` to compute from the right edge instead, or wrap
`handleMountPosition()` to mirror across X. The handle itself does not
need a horizontal mirror (its rosette is symmetric).

## D3 - Vendor the handle module instead of cross-project import

**Decision.** Copy `Handle.tsx` and `dimensions.ts` from
`C:\SuperWork\projects\hoppe-amsterdam-3d\src\handle\` into this project's
`src/handle/` with a header banner marking them as VENDORED.

**Why.**
- `hoppe-amsterdam-3d` is not packaged as an npm package (no `name` export,
  no published artefact).
- A relative import (`../../hoppe-amsterdam-3d/src/handle/...`) would
  hard-couple this project to the source project's location on disk.
- The handle source is small (under 250 lines combined) and rarely changes.

**Cost.** Manual sync if the source project updates the handle. Mitigated
by the file-header banner pointing back to the canonical source.

**Future.** If the team starts producing more reusable parametric
hardware parts, extract them to a `@superwork/window-hardware` workspace
package and convert all consumers to npm imports.

## D4 - Profile cross-section MODELS the major internal chambers

**Status.** REVERSED 2026-05-09 (#2) — the original "outer silhouette only"
decision was wrong. The mitered corner exposes the cross-section at 45°,
and the user wants the chambers visible at that join.

**Decision (current).** `makeFrameCrossSection` and `makeSashCrossSection`
model the outer silhouette PLUS the major internal voids of the
multi-chamber PVC profile, encoded as `holes` on the THREE.Shape:
  - frame: main reinforcement chamber, indoor secondary chamber, screw-port
    hollow (3 holes)
  - sash: main sash chamber, indoor outer-step chamber, lower glass-side
    chamber (3 holes)
Micro-ribs and minor gasket-channel notches are still omitted.

**Why.** The corners are now mitered (D5 reversed; see D10) and the cut
end-face exposes the profile cross-section. A solid silhouette there
reads as a thick blob of plastic and contradicts the cross-section
drawing. With the chambers as `holes` on the extrude shape, the mitered
end-face shows the multi-chamber profile correctly.

**Cost.** ~3x more triangles per bar than the silhouette-only build. At
the rendered scale this is negligible.

## D5 - Bars are MITERED via geometry baking (45° true miter, no runtime clipping)

**Status.** REVERSED 2026-05-09 (#2) — moved from butt joints to clipping
planes. **Re-revised 2026-05-11 (#11)** — moved from clipping planes to
BAKED-IN miters, because the world-space clipping planes did NOT rotate
with the sash group during animation, causing the corner mitres to
visibly "tear apart" during open/tilt. Baking the cuts into the geometry
buffer makes the miters part of the rigid sash body, so they rotate
cleanly with no runtime clipping.

**Decision (current, 2026-05-11 #11).** `extrudeMiteredBar(cs, length)`
builds a `BufferGeometry` whose vertices are pre-clipped against two
profile-LOCAL 45° miter planes:
  - LEFT  miter (z=0): keep half-space `z >= y` (where y = cross-section
    radial distance from the OUTER PERIMETER side).
  - RIGHT miter (z=L): keep half-space `z <= L - y`.
Mixed triangles are split at the plane intersection (tri-list emit per-
triangle, 1- or 2-out splits emit 1 or 2 sub-triangles respectively).
Material groups are preserved — each output triangle inherits its source
triangle's group index, so the bicolor extrusion still picks the right
[indoor, outdoor] material. There is no longer any `clippingPlanes`
property on the bar materials, and `Canvas`'s `localClippingEnabled` is
no longer required for bar miters (kept enabled for back-compat).

**Why baked-in vs. runtime clipping.**
- World-space clipping planes don't follow rotated parents — the sash
  open/tilt animation rotates the sash group, but the miter planes
  remain in the un-rotated world frame, slicing through the rotated
  bars in the wrong places. Result: visible corner separation during
  animation. (User-reported bug, 2026-05-11.)
- LOCAL clipping planes via `Object3D.clippingPlanes` would require
  per-frame updates to track the sash's animated transform — fragile.
- CSG libraries (three-bvh-csg etc.) would also work but add a runtime
  dep and produce CLOSED cross-sections (hiding the chambers — the
  opposite of D4's intent). Per-triangle plane-clip preserves chamber
  walls AS the cross-section visible at the cut.

**Cost.** ~3-5x more triangles per bar than the un-clipped extrude
(triangles split at the plane create new vertices). Negligible at the
rendered scale; no runtime performance impact.

**Code.**
- `src/window/profile.ts` :: `extrudeMiteredBar(cs, length)` —
  geometry-with-baked-miters factory; uses `clipGeometryByPlane(geom,
  plane)` (same module) for the per-triangle clip.
- `src/window/Frame.tsx` + `src/window/Sash.tsx` — call
  `extrudeMiteredBar` instead of `extrudeClassifiedBar`; remove all
  `THREE.Plane` and `clippingPlanes` usage.
- `tests/profile-systems.test.ts` :: "baked-in miter geometry" describe
  block — asserts the Z-extent shrinks at the miter cuts, every vertex
  satisfies the miter constraints, and rotated bars meet at coincident
  corners under arbitrary rigid-body transforms.

## D6 - IGU geometry is **4-16-4-16-4 (44 mm)** per the product code

**Status.** UPDATED 2026-05-09 (#2). The user confirmed the spec was
always 4 mm panes — the certificate's product NAME (`4s-…-4i`) is the
authoritative geometric description. The page-1 illustration that labels
each pane 1/4 in (6 mm) is a stock diagram, NOT a measurement of this
build, and should be ignored for geometry.

**Decision (current).** IGU build is **4-16-4-16-4 mm** (three 4 mm panes,
two 16 mm 90 % argon-fill gaps), total **44 mm**. The certificate's
optical / thermal / acoustic performance values still apply:
SHGC 0.32, U ≈ 0.51 W/m²K, VLT 63 %, Guardian Sun 39 on S2,
ClimaGuard Premium2 on S5.

**Geometric placement.** With a 44 mm IGU centred in the 76 mm sash
depth, clearance is **16 mm per face** (was 10 mm with the old 56 mm
build).

**Previous (wrong) interpretation.** D6 originally modelled 6-18-6-20-6
(56 mm) on the basis of the certificate's page-1 diagram. The user has
since clarified that the diagram is illustrative-only and should not
override the product code.

## D7 - vitest for parametric tests, no react-three-fiber test render

**Decision.** Tests live in `tests/dimensions.test.ts` and verify the
parametric helpers (`frameOpening`, `sashOuter`, `glassOuter`,
`handleMountPosition`) plus the IGU build, using vitest in Node mode.

**Why.** The geometry math is the part that goes wrong silently. A test
that says "frame opening width = 658, sash outer = 760, glass cut = 616"
catches off-by-one errors in the inset chain immediately. Rendering tests
(visual diff) are out of scope - the dev server preview is the visual
verification.

## D9 - Asymmetric face widths + sash recess (user clarification 2026-05-09)

**Decision.** Replace the previous symmetric-face cross-section with an
asymmetric one driven by SIX user-supplied numbers:

| Field              | Value | Meaning                                       |
|--------------------|------:|-----------------------------------------------|
| `frameDepth`       | 76 mm | Frame profile depth (Z)                       |
| `sashDepth`        | 76 mm | Sash profile depth (equal to frame)           |
| `sashOffsetZ`      | 15 mm | Sash recessed inward of frame outdoor face    |
| `frameFaceOutdoor` | 71 mm | Visible frame face from outdoor view          |
| `frameFaceIndoor`  | 38 mm | Visible frame face from indoor view           |
| `sashFaceOutdoor`  | 51 mm | Visible sash face from outdoor view           |
| `sashFaceIndoor`   | 84 mm | Visible sash face from indoor view            |

The IGU is centred in the SASH depth (not the rebate notch), giving 10 mm
of clearance on each face within the 76 mm sash for a 56 mm IGU.

**Why.** The user clarified that the cross-section drawing is asymmetric:
71 + 51 = 122 mm of inset on the outdoor side, 38 + 84 = 122 mm on the
indoor side. Both reduce to 244 mm of total inset on each axis, so the
visible glass area is the same from both sides (556 x 1256 mm for the
800 x 1500 mm window). The previous symmetric model (single
`frameFaceWidth = 71` and `sashFaceWidth = 84`) hid this and produced an
overstated visible glass.

**Replaces.** `WINDOW.profileDepth` -> split into `frameDepth` /
`sashDepth`. `WINDOW.frameFaceWidth` -> split into `frameFaceOutdoor` /
`frameFaceIndoor`. `WINDOW.sashFaceWidth` -> split into `sashFaceOutdoor` /
`sashFaceIndoor`. The constant `SASH_OVERLAP` (51) is removed; the new
`SASH_RADIAL_STEP` (33) describes how much the sash outer outline expands
from outdoor to indoor.

**Profile shape.** Both the frame inner edge and the sash outer edge now
have a 33 mm radial step at half the profile depth (z = 38 in
profile-local coords). The exact step depth is invisible from either
elevation; only the radial height (33 mm) matters for the front views.

**Hinges.** Per the same user clarification, hinges were NOT rendered in
this iteration. **Reversed 2026-05-10 #7** — hinges are now drawn (see D13)
because the sash is animated and the hinge axes need to read visually.

**Reversibility.** All six numbers are inputs to `WINDOW`. To revert to
the symmetric interpretation, set `frameFaceOutdoor = frameFaceIndoor`
and `sashFaceOutdoor = sashFaceIndoor`, and `sashOffsetZ = 0`.

## D8 - World axes: +Z toward interior, +Y up

**Decision.** World convention: +X right (looking from outdoors), +Y up,
+Z toward interior.

**Why.** This convention is "screen-coordinates with depth into the
screen", aligning the outdoor view (default camera) with familiar 2D
window-elevation conventions. The handle's local +Z (rosette extrusion,
spindle axis) maps directly to world +Z (interior face), so the handle
mounts with a position translation only.

**Cost.** None significant. Worth noting for any future architectural-
drawing import: most CAD programs use +Z = up (gravity), not +Z = depth.
A coordinate-system adapter would be needed if importing from such a tool.

## D10 - Corner welds: indented GROOVES (Schweißnaht-bearbeitung), not proud beads

**Status.** UPDATED 2026-05-10 #8 — welds are now INDENTED grooves, not
proud beads. Real PVC frames are welded then mechanically cleaned; the
post-cleaning ("Schweißnaht-bearbeitung") leaves a thin V-shaped trough
across the weld bead, not a raised ridge.

**Decision (current).** At every miter joint of the frame and sash,
render a thin shadow-line GROOVE along the 45° join, on the outdoor and
indoor visible faces of the profile.

**Geometry.**
- Width (perpendicular to the diagonal): **3 mm**.
- Depth (recessed below the face surface): **0.5 mm**.
- Length: the diagonal across the corresponding face of the profile
  (e.g. on the frame outdoor face, length = `frameFaceOutdoor * sqrt(2)`
  ≈ 100 mm).
- Centre offset: the bead box is offset by `-grooveDepth/2` along the
  inward face normal so its top is flush with the face plane and its
  body sits BELOW the surface.
- Material: a darker shade than the surrounding surface so it reads as
  a recess regardless of lighting angle. White surface → mid-grey
  groove (`#bcbdb9`); anthracite → near-black groove (`#1a1c1f`).

**Count.** Unchanged from D10 (16 grooves total — 8 frame corners × 2
visible front faces).

**Why a groove, not a proud bead.** The user clarified that the visible
artefact at a real weld is the cleaning groove, not the convex bead
(which is largely trimmed in finishing). Tinting the groove darker than
the surface keeps it readable as a recess; using the same white as the
profile would make it invisible.

**Files.** `src/window/Welds.tsx` (component) +
`src/window/welds-spec.ts` (geometry helpers and constants, including
`WELD_GROOVE_DEPTH` exported alongside the back-compat `WELD_PROUD`
name).

## D16 - VEKA cross-sections traced from the official PDF (2026-05-10 #8)

**Status.** SUPERSEDED 2026-05-10 #9 by **D19** — outlines are now
EXTRACTED programmatically from the PDF rather than hand-traced from
dimensional annotations. The hand-traced 9-vertex frame and 15-vertex
sash silhouettes were too simplified — the rendered miter corners read
as plain rectangles with no VEKA character (no chambers visible, no
characteristic stepped/curved indoor lip). See D19 for the new method.

(Original 2026-05-10 #8 entry retained below for history.)

**Decision (original 2026-05-10 #8).** The VEKA SOFTLINE 76 MD frame,
sash, and bead cross-sections were exported as ordered arrays of 2D
polyline points in `src/window/profile-systems/veka-76-md.ts`,
hand-traced from the PDF page-1 dimensional annotations
(71/51/38/84 mm visible bands; 76 mm depth; 15 mm sash recess;
12 mm glazing rebate; 24 mm bead face).

**Sash gasket-seating notch (Dichtungs-Nut).** The hand-traced sash
rebate floor included a 2 mm × 1 mm gasket-seating notch. The new
PDF-extracted outline (D19) doesn't reproduce this exact notch
geometry (it's below the 0.4 mm trace simplification tolerance), but
the surrounding rebate-floor surface lands at the same Z plane.

## D19 - VEKA cross-sections EXTRACTED programmatically from PDF (2026-05-10 #9)

**Decision.** Replace the hand-traced D16 outlines with outlines
extracted directly from the manufacturer's PDF by a Python script
(`scripts/extract-veka-outlines.py`). The script:

1. Opens the PDF with PyMuPDF (`fitz`) and filters out grey dimension
   lines, hatching, and text — keeping only the heavy black profile
   strokes (width 1.42 pt).
2. Re-renders those strokes onto a 300 DPI white canvas (no annotations,
   just the profile silhouettes).
3. Runs `cv2.findContours(RETR_CCOMP)` on the binarised raster. The two
   largest closed contours are the FRAME (lower) and SASH (upper)
   cross-sections; their immediate child contours per the CCOMP
   hierarchy are the CHAMBERS. A small (~13 × 31 mm) outline adjacent
   to the rebate is the snap-on glazing BEAD.
4. Calibrates scale from the FRAME contour's bounding-box width = 76 mm
   (the documented profile depth). Resulting scale: ~0.0863 mm/px.
5. Simplifies each polyline with cv2.approxPolyDP at 0.4 mm tolerance.
6. Re-orients into profile-local mm: +X = depth toward indoors (0..76),
   +Y = radial / face direction (0..71 frame; 0..84 sash). Origin at
   outdoor-outer corner.
7. Emits both `veka-76-md.outlines.json` (for tooling) and the typed TS
   re-export `veka-76-md.outlines.ts` (since `tsconfig.app.json` lacks
   `resolveJsonModule`).

**Vertex counts (post-simplification).**
  - Frame outline: ~80 verts; 9 chambers (sub-2 mm² noise dropped)
  - Sash outline:  ~70 verts; 8 chambers
  - Bead outline:  ~18 verts (normalised to fit 12 × 24 mm spec)

The bead is renormalised (X scaled to `beadDepth = 12 mm`, Y to
`beadFace = 24 mm`) so the IGU rebate positioning maths in `Sash.tsx`
stay self-consistent: bead indoor face flush with sash indoor face at
`z = sashOffsetZ + sashDepth`. The frame and sash outlines are NOT
renormalised — they sit naturally inside the spec depth (76 mm).

**Edge classification.** The bicolor multi-material extruder still
needs each cross-section edge tagged 'outdoor' or 'indoor'. The new
classifier is geometry-based instead of edge-index-based:
  - midpoint x ≤ 1.5 mm  → 'outdoor' (= outdoor face strip)
  - midpoint y ≤ 1.5 mm  → 'outdoor' (= outer perimeter wall)
  - else                 → 'indoor' (rebate floor, indoor face,
                            chamber walls, miter end-caps)

The 1.5 mm tolerance accounts for the contour expansion from the
1.42 pt stroke width plus 0.4 mm simplification jitter.

**Bead is fully indoor-classified** — it lives inside the rebate, not
on the outer perimeter, so all its edges go to the 'indoor' material
slot regardless of the bicolor toggle (matches D12's invariant).

**Files.**
  - `scripts/extract-veka-outlines.py` — extraction script (re-runnable
    when the source PDF changes).
  - `src/window/profile-systems/veka-76-md.outlines.json` — extracted
    polyline data (auto-generated, version-controlled).
  - `src/window/profile-systems/veka-76-md.outlines.ts` — typed re-export
    (auto-generated; import target).
  - `src/window/profile-systems/veka-76-md.ts` — `ProfileSystem` impl
    that wraps the extracted outlines into `ClassifiedShape`s.

**Why the prior D16 outlines were insufficient.** D16's 9-vertex frame
was a slightly-stepped rectangle. At the rendered scale, the mitered
corner exposed a flat end-face with no chambers visible, contradicting
the user's request to read as a real VEKA section at the corner.
D19's ~80-vertex frame outline includes the screw chamber, central
reinforcement chamber, indoor secondary chamber, the gasket-seat lip,
and the characteristic VEKA shoulder profile — so the corner now
exposes the multi-chamber cross-section as the user intended.

## D11 - Indoor silhouette: frame lip + flush sash glazing bead + IGU on rebate floor

**Status.** UPDATED 2026-05-10 #8 — IGU position is now derived from the
sash REBATE FLOOR (not the sash-depth midpoint). Bead geometry and
indoor frame lip are unchanged.

**IGU position (2026-05-10 #8).** `iguCenterZFor(system, iguThicknessMm)`
now returns `sashOffsetZ + (sashDepth - glazingRebate - iguThicknessMm) +
iguThicknessMm/2`. Numeric for the default 44 mm IGU + 76 mm sash:
rebate floor at world Z = 35 mm; IGU spans 35..79 mm; bead spans 79..91
(= sash indoor face). The IGU outdoor face REST exactly on the rebate
floor (within 0.001 mm tolerance, asserted in tests).

**Why.** Real European tilt-and-turn glazing seats the IGU on a
rebate-floor shelf inside the sash (outdoor side), with the bead
capturing the indoor face. The previous "centre the IGU in the sash
depth" formula put the outdoor face at z = 31 mm — close to the correct
rebate-floor position, but not derived from any documented surface in
the cross-section. The new derivation makes the position physically
self-consistent and stays correct for any IGU thickness.

(Original D11 status from 2026-05-09 #3, retained below.)

**Decision (current).** Bead is FLUSH with the sash indoor face (was
18 mm proud snap-on hook profile), 24 mm wide (was 16), with a
0.5 × 0.5 mm V-groove at the seam.

**Decision (current).**

- **Frame indoor face:** unchanged from #2 — the inner-edge step from
  `frameFaceOutdoor` (71 mm) down to `frameFaceIndoor` (38 mm) is broken
  into a small decorative LIP that projects 4 mm toward the indoor face
  before a 5 mm shoulder drops to the indoor rim
  (`FRAME_INDOOR_LIP_DEPTH = 4`, `FRAME_INDOOR_LIP_RECESS = 5`).

- **Sash glazing bead (штапик):** flush with the sash structural body's
  indoor face. The bead is a SEPARATE THREE.Shape
  (`makeSashBeadShape`) extruded as 4 mitered bars, but its indoor face
  is COPLANAR with the sash indoor face plane (`sashOuterAtIndoor()`'s
  Z plane). Bead is coplanar with sash indoor face
  (z = sashOffsetZ + sashDepth = 91 mm), NOT frame indoor face
  (z = 76 mm). The 15 mm sash projection past the frame on the indoor
  side carries the bead with it. Geometry:
  - face width: **24 mm** (was 16)
  - depth: **12 mm** (= `WINDOW.glazingRebate`; the bead fills the
    rebate notch entirely so its indoor face lands at z = sash indoor)
  - hook return: 3 × 3 mm into the rebate at the IGU side (captures
    the glass)
  - V-groove: **0.5 × 0.5 mm** inscribed triangular notch at the seam
    where the bead meets the sash structural body. Implemented as a 45°
    chamfer on BOTH the bead's outer corner (`(Bd, Bf)`) and the sash
    body's inner corner (`(D, REBATE_FACE_Y)`); together they form the
    inscribed V. A second V-groove is modelled at the outdoor seam
    (rebate floor) for completeness, even though it is hidden from
    indoors.
  - The rebate notch's radial extent (`REBATE_FACE_Y`) is locked to
    the bead's face width so bead + sash body together cover the
    entire indoor plane continuously, separated only by the V-groove.

**Why flush, not protruding.** Real European PVC tilt-and-turn windows
(Veka Softline 76, Rehau Synego, etc.) almost always present a
continuous indoor face — the bead's indoor face is co-extruded to be
flush with the sash body's indoor face, with only a thin reveal
between them. The previous 18 mm proud bead read as a separate strap
and was geometrically wrong (extending 6 mm INSIDE the IGU rebate
floor's outdoor end).

**Why a separate mesh.** The bead remains a distinct mesh because it
really is a separately-mounted piece — easier to swap, easier to apply
a different miter pattern, and the V-groove is the visible seam
between the two extrusions.

## D12 - Bicolor anthracite via per-edge classified extrusion (BIDIRECTIONAL)

**Status.** UPDATED 2026-05-10 #6 — bicolor is now BIDIRECTIONAL: an
`indoorAnthracite: boolean` toggle was added alongside `outdoorAnthracite`,
both independent. Real PVC windows can be foiled outdoor-only,
indoor-only, both sides, or neither — the model now supports all four
combinations.

**Decision (current).** Two independent boolean toggles —
`outdoorAnthracite` and `indoorAnthracite` — flip the OUTDOOR-facing
and INDOOR-facing surfaces (respectively) of the frame, sash, glazing
bead, and corner welds to a Renolit "Anthracite Grey" RAL 7016 foil
approximation. The two flags are independent; any of the 4 combinations
is valid:

| outdoor | indoor | result                                            |
|---------|--------|---------------------------------------------------|
| false   | false  | uniform white (default)                           |
| true    | false  | exterior anthracite, interior white (common EU)   |
| false   | true   | exterior white, interior anthracite               |
| true    | true   | uniformly anthracite both sides                   |

The `indoorAnthracite` flag also flips the glazing bead and the indoor
weld beads to anthracite (the bead's edges are tagged `'indoor'` since
they face the rebate, not outside; semantically they belong to the
"indoor visual world"). Chamber walls visible at the miter cross-section
also follow the indoor flag — a real bicolor laminate doesn't enter the
chamber, but if the user wants indoor anthracite they accept the chamber
walls being dark since they're internal and barely visible.

**Architecture.** A `BicolorContext` is provided by `Window.tsx` and
consumed by `Frame.tsx` / `Sash.tsx` / `Welds.tsx`. The context now
carries `{ outdoorAnthracite, indoorAnthracite }`. Each component reads
both flags and feeds them into `buildBarMaterialPair` (or
`buildBeadMaterialPair` / `useWeldMaterials`) to select the indoor and
outdoor material slots independently. The procedural anthracite albedo
and normal `THREE.DataTexture` instances are module-level singletons,
shared across all anthracite material instances (outdoor or indoor) —
no texture duplication.

**Per-edge classification at the geometry level.** Each cross-section
in `profile.ts` is now exported as a `ClassifiedShape`: the outline is
built as an array of `ClassifiedEdge { to, class: 'outdoor' | 'indoor' }`,
and a new helper `extrudeClassifiedBar(cs, length)` post-processes the
`ExtrudeGeometry`'s draw groups so each side-wall edge ends up in a
group with material index 0 (indoor) or 1 (outdoor). Holes (chamber
interiors) and end-caps (= the cross-section visible at the miter cut)
are always classified 'indoor', so chamber walls and the miter
cross-section stay white when the toggle is on. The mesh is rendered
with `material={[indoor, outdoor]}` (a two-material array).

**Edge classification.** Per the user's spec, only the OUTDOOR FACE
strip and the perimeter OUTER WALL are 'outdoor'. The frame's inner
lip and step ledges, the sash's outer-step riser, and the outer wall
on the indoor half are all 'indoor' (white). The sash bead is 100 %
'indoor'.

**Reclassification 2026-05-09 #4.** Two faces previously tagged
'indoor' are visible from outside between the visible 71/51 mm bands
and the IGU; they now pick up the anthracite foil so the bicolor view
has no white slivers at the glass perimeter:
  - Frame edge 8 (inner-step top) — the small ledge between the frame's
    71 mm outdoor band and where the sash sits, visible from outside as
    a short horizontal step.
  - Sash edge 10 (glass-side wall = rebate's outdoor wall) — the small
    return face from the sash visible 51 mm band down to the glass
    surface. The portion deeper than the IGU outdoor pane is hidden
    behind the IGU silicone edge, so blanket-classifying the wall
    'outdoor' has no adverse effect from indoors.

**Why per-edge groups, not split meshes.** The cross-section already
extrudes as a single multi-grouped buffer. Grouping is a one-line
property change; splitting would mean building two parallel
extrusions per bar (one per material) and would either duplicate the
hole walls or leave them un-rendered.

**Texture.** The anthracite material is a `MeshStandardMaterial` with
base color `#3c3f44`, a small (64 × 256) procedurally generated
`THREE.DataTexture` albedo for faint vertical woodgrain striations and
a matching normal map, both `RepeatWrapping` × 8. No binary assets —
the project stays asset-free.

**Welds.** Each weld bead carries a `class` tag matching the underlying
profile face. Outdoor-face and outer-wall welds switch to anthracite
with `outdoorAnthracite`; indoor-face and inner-step welds switch to
anthracite with `indoorAnthracite`. (Of the 8 frame + 8 sash welds, 4
are outdoor and 4 are indoor on each part.)

**Files added / modified.**
- `src/window/materials.ts` — material factories (white + anthracite),
  shared procedural textures, `buildBarMaterialPair({ outdoorAnthracite,
  indoorAnthracite })`, `buildBeadMaterialPair({ indoorAnthracite })`,
  `useMaterials(outdoor, indoor)` hook, edge-class type, color
  constants.
- `src/window/BicolorContext.tsx` — React context with `BicolorState =
  { outdoorAnthracite, indoorAnthracite }`.
- `src/window/profile.ts` — `ClassifiedShape`, `extrudeClassifiedBar`,
  per-edge classification on all three cross-sections.
- `src/window/{Frame,Sash,Welds}.tsx` — consume both flags from
  context, build per-bar material pairs.
- `src/window/Window.tsx` — accepts `outdoorAnthracite` and
  `indoorAnthracite` props, provides them via `BicolorContext`.
- `src/Scene.tsx` — both leva booleans wired up under a `Bicolor`
  folder.

## D13 - Hinges rendered as minimal schematic geometry (2026-05-10 #7)

**Status.** REVERSES the "no hinges" note in D9. With the sash now animated
(see D15), the hinge axes need to read visually so the open / tilt motion
is plausible.

**Decision.** Render two hinges on the hinge-side stile of the sash
(RIGHT stile — DIN-LEFT convention puts the handle on the LEFT, so
hinges go on the OPPOSITE side). Each hinge is a cylindrical pivot pin
(6 mm radius, 70 mm tall) plus a small bracket plate (22 × 90 × 4 mm).
Material: dark brushed steel (`#2c2f33`, metalness 0.85, roughness 0.45).

**Placement.** Top hinge at 12% from the sash top; bottom hinge at 12%
from the sash bottom (typical Euro tilt-and-turn proportions). X
position: `sashOuter.width/2 + pinRadius + 1` — just outside the sash's
RIGHT edge in the gap between sash and frame, so the hinges are barely
noticeable when closed but fully visible during open motion.

**Static placement.** The hinge component is a child of the static frame
(not the animated sash). In a real tilt-and-turn the bracket attaches to
the frame, the pin attaches to the sash, and the two halves separate
visually as the sash swings. Modelling that fully requires splitting the
hinge into a frame-side bracket + sash-side knuckle and rotating only
the sash-side; we stop short of that here (the user's spec is "minimal
geometry, schematic representation"). The combined hinge stays put while
the sash animates around it; the sash leaf passing right next to the
pin reads correctly at the rendered scale.

**Files.** `src/window/Hinges.tsx` (component); referenced from
`src/window/Window.tsx` as a sibling of `<Frame />`.

## D14 - Profile-system selector (multi-system project, 2026-05-10 #7)

**Decision.** Two PVC profile systems are now supported in the same
project, switchable via a leva `profileSystem` dropdown:
  - `generic-76`  — the original (pre-VEKA) face-width interpretation,
                     2 chambers per profile, 4 mm gasket, plain bead.
  - `veka-76-md`  — the verified VEKA SOFTLINE 76 MD geometry from the
                     manufacturer's official cross-section drawing
                     (`C:\Users\andre\Downloads\veka 76 MD.pdf`), 6
                     chambers per profile (3–4 modelled, balance below
                     render-scale), 5 mm gasket bulb, characteristic
                     stepped/chamfered bead front face.

Default system: `veka-76-md` (the user's current focus).

**Architecture.** Each system implements a uniform `ProfileSystem`
interface (`src/window/profile-systems/types.ts`):
```
{ system, displayName, frameDepth, sashDepth, sashOffsetZ,
  frameFaceOutdoor/Indoor, sashFaceOutdoor/Indoor, glazingRebate,
  beadFace, beadDepth, beadZOffsetWithinSash, gasketSize,
  handleStileInset,
  makeFrameShape(), makeSashShape(), makeBeadShape() }
```
The active system + outer rectangle are provided by `WindowConfigContext`;
components consume them via `useWindowConfig()`. Geometry helpers in
`dimensions.ts` come in two flavours: `*For(system, outer)` for tests and
non-React callers, and zero-arg back-compat wrappers (`frameOpening()`,
etc.) that target the DEFAULT system + DEFAULT 800×1500 outer so the
existing test suite keeps passing.

**Outer rectangle.** Width and height are now leva-driven inputs (range
400 – 2000 mm, step 10 mm). Default 1000 × 1500 mm — the new VEKA window
size from the brief. The frame, sash, IGU, welds, gaskets, and handle
positions all rederive from the active outer + system on every change.

**Bicolor, V-groove, miter chambers, weld beads, camera presets** all
work in both systems unchanged — they consume the system spec rather
than hard-coded constants.

**Source citation.** VEKA dimensions are extracted from the official
PDF; the spec module `src/window/veka76md-spec.ts` carries a header
banner with the full PDF path and the read date. Numeric values are
re-exported as `as const` records. Frame / sash part numbers (103.381 /
101.350) and the "MD" gasket variant identifier are documented in the
header banner and in `VEKA_76_MD_SOURCE`.

## D15 - Sash opening animation (tilt + swing) — 2026-05-10 #7

**Status.** UPDATED 2026-05-10 #8 — handle position mapping corrected to
the standard tilt-and-turn convention (was inverted from the standard).
Tilt amount derived from a fixed 150 mm top-of-sash displacement (was
hardcoded 12°).

**Decision (current).** The handle's three positions drive an animated
sash-group transform per the standard European tilt-and-turn convention:
  - `closed` (handle DOWN, rotZ = 0)              — sash flush, identity.
  - `open`   (handle SIDEWAYS, rotZ = π/2)        — sash rotates around
                                                    the RIGHT vertical
                                                    hinge axis (handle
                                                    LEFT → hinges RIGHT
                                                    by DIN convention)
                                                    by **85°**.
  - `tilt`   (handle UP, rotZ = π)                — sash tilts inward
                                                    around the BOTTOM
                                                    hinge axis; the TOP
                                                    of the sash swings
                                                    into the room by
                                                    exactly **150 mm**.

**Tilt amount derivation.** The tilt angle is computed per-sash from the
sash inner height: `tilt = asin(150 / sashInnerHeight)`. For the
default 1500 mm outer (sash inner ≈ 1424 mm) this gives ~6.05°. The
amount stays at 150 mm horizontal regardless of how the user changes
the outer rectangle via leva. Tested with a tolerance of 0.1 mm at the
top-of-sash sample point.

**Handle mapping correction (2026-05-10 #8).** Previously
`HANDLE_POSITIONS = { closed: 0, tilt: π/2, open: π }`, which had the
sideways position firing the tilt motion and the up position firing the
open motion — the OPPOSITE of the standard convention. Now
`HANDLE_POSITIONS = { closed: 0, open: π/2, tilt: π }`. Both the
visual handle rotation (driven by `HANDLE_POSITIONS[position]`) and the
sash transform (driven by `targetsForPosition`) read the corrected
mapping, so handle UP visually = tilt motion, handle SIDEWAYS = open.

**Open / swing kept at 85°** (just shy of full perpendicular).

(Original 2026-05-10 #7 implementation notes — animation hook,
SashFollower group, demo cycle — retained unchanged.)

**Animation.** Cosine-eased lerp between source and target tilt + swing
angles every frame, **1 second** transition duration. Implemented in
`src/window/sash-animation.ts` with `useFrame` mutating the Sash group's
matrix imperatively (no React re-renders during animation; no new npm
deps — the project does not have react-spring and adding deps is out of
scope per Pixel's skill).

**Demo cycle.** A leva button `Demo cycle` triggers an automated
sequence: closed → tilt (1 s transition, 2 s hold) → closed (1 s, 1 s)
→ open (1 s, 2 s) → closed (1 s). Total ≈ 9 seconds. Implemented as a
demo step machine in the same hook; user dropdown changes are ignored
while the demo is playing.

**Scene-graph layout (UPDATED 2026-05-10 #9).** The previous SashFollower
pattern (sash forwardRef + sibling follower group mirroring the matrix
one frame later) caused a visible "sash falls apart" bug during fast
transitions — the IGU and handle lagged the sash bars by ~1 frame, and
the frame-attached hinges read as static while the leaf rotated around
them.

The new layout puts EVERY part that moves with the sash inside ONE
shared animated `<group ref={sashGroupRef}>`:

```jsx
<group name="window-static">         {/* stays put */}
  <Frame /> <Welds target="frame" /> <Gaskets target="frame" />
</group>
<group ref={sashGroupRef} name="window-moving">  {/* animated */}
  <Sash />               {/* sash bars + glazing bead */}
  <Welds target="sash" />
  <Gaskets target="sash" />
  <Glazing />            {/* IGU + spacer rings */}
  <Handle />
  <Hinges />             {/* travels with sash so the pin reads on
                              the leaf during open/tilt motion */}
</group>
```

R3F's parent→child render order means every child of the moving group
inherits the same animated transform in the same frame; no follower,
no 1-frame lag, no relative drift.

The pivot trick (parent group whose origin sits on the rotation axis)
is encoded in `buildSashMatrix` as `M = T(pivot) · R · T(-pivot)` —
this lets a single matrix represent rotation around either the bottom
hinge axis (tilt) or the right vertical hinge axis (swing) without
needing two nested pivot groups. (The two rotations are mutually
exclusive in normal use, so combining them in one matrix is safe.)

`<Sash>` is no longer `forwardRef`-wrapped — it's a plain leaf
component again. The frame-side gasket (frame-sash / centre seal)
stays with the static frame (bonded to the frame in real hardware).

**Hinge axes (UPDATED 2026-05-11 #11 per user spec — D15 v2).** All
three components of the hinge axes get a 12 mm offset from the sash
bounding box / frame indoor face, matching real Euro tilt-and-turn
hardware geometry where the hinge knuckle protrudes ~12 mm from the
rebate face into the sash-frame gap. Defined in
`src/window/sash-animation.ts` :: `computeHingeAxes(system, outer, hingeSide)`:
  - **Bottom hinge Y** (tilt axis): `-sashOuterAtIndoor.height / 2 - 12`
    (12 mm BELOW the sash bottom edge).
  - **Side hinge X** (swing axis): `±(sashOuterAtIndoor.width / 2 + 12)`
    where `+` is for `hingeSide='right'` (DIN-LEFT default) and `-` for
    `hingeSide='left'`. The swing axis sits 12 mm OUTSIDE the sash
    hinge-side edge in the gap toward the frame inner reveal.
  - **Hinge plane Z**: `system.frameDepth + 12 = 88 mm` (12 mm BEYOND
    the frame indoor face, on the indoor side).

The `tiltAngleForSashHeight(sashHeight)` helper now uses
`(sashHeight + 12)` as the rotation radius (was `sashHeight` pre-#11),
keeping the top-of-sash horizontal swing at the user-specified
TILT_TOP_OFFSET_MM = 150 mm regardless of the offset.

A new leva enum `hingeSide: 'right' | 'left'` (default 'right') flips
the swing axis to the opposite side AND mirrors the handle position
(via `handleMountPositionFor(system, outer, hingeSide)`). The hinges
component (`<Hinges hingeSide={...}>`) also mirrors the bracket plate
and pin position when the side flips.

For a 1000 × 1500 mm DIN-LEFT window:
  - `sashOuterAtIndoor.width` ≈ 924 mm, so swing axis world-X ≈ +474 mm
    (=`462 + 12`).
  - `sashOuterAtIndoor.height` ≈ 1424 mm, so tilt axis world-Y ≈ -724 mm.
  - Both at world-Z = 88 mm.

**Tested.** Five tests in `tests/profile-systems.test.ts` verify:
  1. `closed` produces an identity transform.
  2. `open` rotates around an axis 12 mm offset from sash right edge,
     12 mm past frame indoor face.
  3. `tilt` rotates around an axis 12 mm offset from sash bottom edge,
     12 mm past frame indoor face.
  4. `hingeSide='left'` mirrors the swing — RIGHT edge moves to +Z
     instead of LEFT, by the same magnitude.
  5. Numeric assertion: 1000×1500 DIN-LEFT swing axis at X = sashRight
     + 12, Z = 88 mm.

**Files added / modified.**
- `src/window/sash-animation.ts` (new) — `useSashAnimation` hook +
  `buildSashMatrix` + `computeHingeAxes` + demo state machine.
- `src/window/Window.tsx` — wires the hook, places the sash inside an
  animated group, and adds a `SashFollower` for IGU/Handle/sash welds/
  sash-side gaskets.
- `src/window/Sash.tsx` — converted to `forwardRef`.
- `src/Scene.tsx` — adds the `Demo cycle` button, `profileSystem`
  dropdown, and `outerWidth` / `outerHeight` sliders.

## D17 - Anthracite texture: file-based loader with procedural fallback (2026-05-10 #8)

**Decision.** The anthracite material now prefers a USER-PROVIDED
Renolit swatch image over the procedural `THREE.DataTexture`
approximation. The loader probes `public/textures/renolit-anthracite.{jpg,png,webp}`
on module init; if any candidate resolves the texture is hot-swapped
into the cached anthracite albedo + normal slots and a console.info is
emitted. If all candidates 404 a console.warn is emitted explaining
where to drop the file.

**File location.** `public/textures/renolit-anthracite.jpg` (or .png /
.webp). The directory is created (empty) so the location is
discoverable even before the user drops the file in.

**Loader settings.** `wrapS = wrapT = RepeatWrapping`,
`colorSpace = SRGBColorSpace`, default `repeat.set(8, 8)`. The same
texture is reused as both `map` and `normalMap` (with a smaller
`normalScale` of 0.15 vs 0.4 for the procedural pair) — a real luminance-
to-normal conversion is overkill for foil. If the user later wants a
real normal map, drop it next to the swatch as
`renolit-anthracite-normal.<ext>` and update the loader (out of scope
for this iteration).

**Procedural fallback.** Improved to better match the Renolit swatch
the user pasted (~570×570 dark grey woodgrain): base colour bumped
from `#3c3f44` to `#3d4044`, vertical striations with ~1–2 mm period,
low contrast, slight horizontal speckle. Same DataTexture pipeline as
before (64×256 texels, RepeatWrapping × 8).

**State as of 2026-05-10 #8.** No swatch file present; procedural
fallback in use. `isUsingAnthraciteFileSwatch()` exported for tests +
dev overlays.

**Files.** `src/window/materials.ts` — `tryLoadAnthraciteSwatch()`,
`isUsingAnthraciteFileSwatch()`, `ANTHRACITE_FILE_CANDIDATES`,
`ANTHRACITE_TILE_PERIOD_MM`.

## D20 - Sash orientation fix + dual frame gaskets (2026-05-11 #10)

**Decision.** Two corrections to the VEKA SOFTLINE 76 MD assembly,
both driven by the manufacturer's PDF cross-section
(`C:\Users\andre\Downloads\veka 76 MD.pdf`):

1. **Sash data Y-axis orientation fixed.** The previous extraction in
   `scripts/extract-veka-outlines.py` used `image_origin_px=(sx, sy + sh)` +
   `flip_y=True` for both frame and sash. This produced a sash whose
   Y convention was INVERTED relative to the frame: in sash data,
   y=0 ended up at the IGU/rebate side and y=84 at the outer perimeter,
   while the frame had the OPPOSITE (y=0=outer, y=71=rebate). The
   downstream consumer `Sash.tsx` was written assuming the frame
   convention (y=0=outer); the rendered sash therefore appeared
   ROTATED 180° from the PDF — outdoor face on the wrong side, rebate
   opening reversed, bead on the wrong side of the IGU. The fix:
   extract the sash with origin at the bbox TOP-LEFT (`flip_y=False`)
   so data y=0 lands at the OUTER PERIMETER side (matching the frame).
   `Sash.tsx` was then realigned with Frame.tsx's basis-matrix style
   (positive Y axis with origin at -SH/2 for the bottom bar, etc.) so
   the new convention renders correctly. Bead matrices unchanged.

2. **Two frame gaskets rendered (3 total per the MD variant).** The
   VEKA 76 MD frame profile carries TWO gaskets in dovetail grooves on
   its sash-rebate wall — the OUTER rain seal (Anschlagdichtung) and
   the MIDDLE seal (Mitteldichtung, the "MD" of the system name). The
   third gasket of the system, the IGU glazing seal, lives on the BEAD,
   not on the frame. Total: 2 frame gaskets + 1 bead gasket = 3 gaskets
   (matches `VEKA_76_MD_GASKETS.count = 3`).
   - The dovetail positions are AUTO-DETECTED by the extraction script
     by scanning the frame outline for local Y-maxima above the
     rebate-floor baseline (y ≈ 43 mm).
   - **MD POSITION CORRECTED 2026-05-11 #11**: the previous detection
     picked x=65.56 / y=45.63 (the indoor-edge / lip feature) as the
     MIDDLE gasket — that was WRONG per user feedback. The actual MD
     dovetail is in the MIDDLE of the rebate floor (user said "z ≈ 35-
     45 mm from outdoor face"), not at the indoor end. The detection
     logic now picks the V-notch peak in the rebate-floor middle, with
     fallback to hand-traced PDF coordinates if auto-detect fails.
   - Final positions (profile-local mm, +X = depth toward indoors,
     +Y = radial with y=0 = outer perimeter):
       OUTER (rain) : x = 33.71, y = 51.33 (sloped tab — Anschlagdichtung)
       MIDDLE (MD)  : x = 35.63, y = 44.43 (V-notch in middle of rebate)
   - Exposed in TS as `FRAME_GASKET_OUTER` / `FRAME_GASKET_MIDDLE` from
     `veka-76-md.outlines.ts`, wrapped in `VEKA_FRAME_GASKETS` (an
     `FrameGasketSpec[]`) inside `veka-76-md.ts`, and exposed on the
     `ProfileSystem` interface via the new `frameGaskets: FrameGasketSpec[]`
     field. Generic-76 declares one legacy gasket for back-compat.
   - `Gaskets.tsx` now reads `system.frameGaskets` and renders one
     perimeter loop per gasket. Each loop is a 4-bar mitered extrusion
     of a small bulb-and-stem cross-section (3.5 mm bulb + 1.2×2.0 mm
     stem). The SASH carries NO gasket grooves of its own except the
     bead-side glazing seal (which lives on the bead, not the sash).

**Source citations.**
- PDF: `C:\Users\andre\Downloads\veka 76 MD.pdf` page 1.
- Spec module: `src/window/veka76md-spec.ts`
  (`VEKA_76_MD_GASKETS = { count: 3, positions: ['outer', 'center', 'inner-glazing'] }`).
- Extraction script: `scripts/extract-veka-outlines.py` (re-runnable when
  PDF changes).

**Z offsets in `dimensions.ts`.** No changes needed — the canonical
assembly already places the IGU outdoor face on the rebate floor at
z = 35 mm (per D11), the bead from z = 79..91 mm, and the sash at
z = 15..91 mm. All match the PDF section once the sash is correctly
oriented.

**Tests added** (in `tests/profile-systems.test.ts`):
- `VEKA frame system declares exactly 2 frame gaskets`
- `outer (rain) gasket sits at outdoor end of rebate floor (x < 40)`
- `middle (MD) gasket sits at indoor end of rebate floor (x > 50)`
- `Canonical assembly: IGU outdoor face Z exactly = sash rebate-floor Z`
- `Canonical assembly: outer rain gasket bulb position vs outer rebate wall`
- `Canonical assembly: bead glazing-gasket bulb compressed against IGU`

**Test updated**: the legacy `sash GLASS-SIDE WALL is outdoor` test
referred to the OLD pre-flip convention where sash y=0 was the IGU
side. After the flip, the sash silhouette barely touches y=0 (only at
the C-shape bead-hook corner), so the test now asserts the more
general invariant that all `mx<=1.5 || my<=1.5` edges are
outdoor-classified, which still passes.

**Proof artifact.** `scripts/assembled-cross-section.png` (auto-
generated by `scripts/render-assembled-cross-section.py`) — overlays
frame + sash + bead + IGU + 2 frame gaskets in their world-Z assembled
positions for visual verification against the PDF. The script also
re-emits `scripts/extracted-outlines.png` showing both profiles
side-by-side with the gasket dovetails marked.

**Files added / modified.**
- `scripts/extract-veka-outlines.py` — sash extraction Y-flip; gasket
  detection; debug viz output.
- `scripts/render-assembled-cross-section.py` (new) — proof artifact
  generator.
- `src/window/profile-systems/veka-76-md.outlines.{json,ts}` — re-
  generated with new sash orientation + gasket position exports.
- `src/window/profile-systems/types.ts` — `FrameGasketSpec` interface
  + `frameGaskets` field on `ProfileSystem`.
- `src/window/profile-systems/veka-76-md.ts` — `VEKA_FRAME_GASKETS`
  export + `frameGaskets` on the system.
- `src/window/profile-systems/generic-76.ts` — legacy single-gasket
  declaration for back-compat.
- `src/window/Sash.tsx` — basis matrices realigned to use the same
  positive-Y / origin-at--SH/2 style as `Frame.tsx`.
- `src/window/Gaskets.tsx` — full rewrite: reads `system.frameGaskets`,
  renders one bulb-and-stem perimeter loop per gasket; sash side now
  renders only the bead-glazing seal (no sash-anchored gasket grooves).
- `tests/profile-systems.test.ts` — 7 new tests for gasket positions
  and assembly geometry.
- `tests/dimensions.test.ts` — one test updated for the new sash
  orientation convention.

## D18 - Gasket colour + IGU spacer colour leva controls (2026-05-10 #8)

**Decision.** Two new leva enum controls expose colour options for the
gaskets and the IGU spacer bars:

| Control      | Folder    | Options                                              | Default     |
|--------------|-----------|------------------------------------------------------|-------------|
| gasketColor  | Gaskets   | black, light-grey                                    | black       |
| spacerColor  | Spacers   | aluminum, black, light-anthracite, white             | aluminum    |

**Gasket colours.** Black `#1a1a1a` (default — matches the most common
EPDM shipped with VEKA windows); light-grey `#bcbfc2` (the previous
constant). Applied to all three gaskets (frame-sash centre seal,
sash-glass outdoor, sash-glass indoor) — the `Gaskets` component
accepts a single `color` prop and applies it uniformly.

**Spacer colours.**
- `aluminum`: `#9ca0a3`, metalness 0.7, roughness 0.4 — factory standard
- `black`: `#1a1a1a`, matte (warm-edge spec)
- `light-anthracite`: `#5a5d62`, matte (lighter than the foil
  anthracite, distinct enough so they don't blend)
- `white`: `#f0f0ee`, matte (matches white profile bodies)
Applied to BOTH spacer rings of the triple IGU.

**Spacer geometry (UPDATED 2026-05-10 #9).** The depth-direction
dimension of each spacer ring now equals the FULL gap thickness
(16 mm glass-to-glass), instead of the previous `gap * 0.6` (≈ 9.6 mm)
which read as a thin internal bar. Real warm-edge spacers fill the
entire perimeter gap from one pane's inner surface to the next, so
seeing them as full-depth bands matches how the IGU actually looks.
The radial visible-bar width is held to 10 mm (was 4 mm) so the spacer
reads cleanly from outside / indoors as a discrete perimeter element.
A test asserts `spacerDepth === gap.thickness === 16 mm` per gap.

**Architecture.** Constants live in dedicated modules
(`src/window/gasket-colors.ts`, `src/glazing/spacer-colors.ts`) so the
component files (`Gaskets.tsx`, `Glazing.tsx`) keep the react-refresh
plugin happy by exporting only React components. The active values
are passed top-down through `Window.tsx` props from `Scene.tsx`'s
leva controls; both default to the same value the `<Window>` component
receives by default (no implicit context).

**Tested.** Per-option unit tests assert the colour palette is
well-formed (all entries are valid CSS hex, metalness/roughness in
[0..1], aluminum is metallic + others matte, light-anthracite is
between aluminum and black in luminance, etc.).

## D-#16 Gasket repositioning corrections (2026-05-12)

**Decision.** Per user's overlay-diagnostic review, six gasket-related
positions were corrected:

1. **Sash shift +2 Z, -5 Y.** `sashOffsetZ` 15 → **17 mm**; new per-
   system `sashRadialOffset = -5 mm` (negative = sash perim shifts
   OUTWARD toward frame outer perim). `Sash.tsx` expands the sash bar
   matrices by `radialOffset` on each side; the BEAD stays anchored
   to the original (un-expanded) sash inner perim because the IGU
   rebate doesn't move with the sash radial expansion. Render-script
   `SASH_Y_OFFSET` 43 → 38.
2. **outer_frame anchor (33.71, 51.33) → (35.71, 46.33).** Pure
   2-mm-Z + 5-mm-Y shift to the existing dovetail; cross-section
   polygon unchanged.
3. **middle_frame anchor relocated to (15, 60) profile-local.** Now
   sits on the OUTDOOR-facing wall of the rebate (high in the rebate
   area) instead of in the middle of the rebate floor. Cross-section
   polygon **re-traced as a flat-lip + hollow-tube** (18 verts, hand-
   traced, replaces the 16-vert teardrop).
4. **inner_sash anchor (67.37, 6.21) → (67.37, 5.21).** World shift
   (+2 Z, -6 Y); profile-local x unchanged because sash and gasket
   shift together in Z. Profile-local y net -1 (sash -5, gasket -6).
   Anchor no longer coincides with an outline vertex (was previously
   exactly on a V-notch peak); tests relaxed to require within 1.5 mm
   of an outline vertex.
5. **outer_sash anchor relocated to (16, 87) profile-local.** New
   world coords (Z=33, Y=125) place this gasket on the topmost edge
   of the visible sash band, on the bead-glazing-rebate-facing side.
   y=87 is ~3 mm past the visible silhouette (max y ≈ 84.02 from the
   traced outline); user explicitly accepted this fall-back over
   snapping to the closest in-silhouette dovetail (no dovetail vertex
   exists in this region of the trace). Cross-section polygon
   unchanged.
6. **glazing_bead anchor relocated to (2, 7) bead-local.** New world
   coords (Z=81, Y=120). Cross-section polygon **re-traced as a flat
   fin** (16 verts, hand-traced, replaces the 13-vert teardrop).

**Tests updated.** 199 tests pass post-changes; existing tests
referencing the old anchors / `sashOffsetZ=15` / `iguIndoorZ=76` were
updated to the new values (`sashOffsetZ=17`, `iguIndoorZ=78`,
`rebateFloorZ=34`, etc.). The "sash anchor lies AT outline vertex"
tests for inner_sash and outer_sash were relaxed because the new
anchors don't coincide exactly with PDF-traced outline vertices. New
test `VEKA sash OUTER seal sits on the bead-glazing-rebate edge` and
the `frame middle (MD) gasket sits at outdoor wall (Z=15, Y=60)`
test capture the new placements.

**Files modified.**
- `src/window/veka76md-spec.ts` — `sashOffsetZ` 15→17; new
  `sashRadialOffset: -5`.
- `src/window/profile-systems/types.ts` — `sashRadialOffset` field
  added to `ProfileSystemSpec`.
- `src/window/profile-systems/veka-76-md.ts` — wires up the new
  field on the VEKA system.
- `src/window/profile-systems/generic-76.ts` — declares
  `sashRadialOffset: 0` (no change to legacy).
- `src/window/profile-systems/veka-76-md.outlines.{ts,json}` — all
  4 anchor positions updated; `middle_frame` and `glazing_bead`
  cross-section polygons re-traced.
- `src/window/Sash.tsx` — applies `radialOffset` to sash bar
  matrices; bead matrices use the un-expanded sash dimensions so
  the bead stays at the IGU rebate plane.
- `src/window/dimensions.ts` — comment updated for new numerics.
- `scripts/render-assembled-cross-section.py` — `SASH_OFFSET_Z 17`,
  `GLAZING_REBATE 15`, `BEAD_DEPTH 15`, `SASH_Y_OFFSET 38`.
- `scripts/extract-gasket-cross-sections.py` — anchor table +
  hand-traced fallback shapes updated to match.
- `tests/dimensions.test.ts`, `tests/profile-systems.test.ts` —
  numeric expectations updated; sash-vertex assertions relaxed for
  the shifted anchors.

## D-#19 Bead corner-miter fix + SASH_GASKET_INNER relocate to outdoor half (2026-05-12)

**Decision.** Two corrections to the VEKA SOFTLINE 76 MD assembly:

1. **Bead corner gap eliminated — bead bars now share their 45°
   diagonal miter face with adjacent bars.** The previous iteration
   (#17/#18) had bead bars whose ORIGINS sat at the inner-perim corner
   of the bead loop with NEGATED radial axes (Yn for bottom, Xn for
   left), and bar length = `SW - 2*beadInsetY` (= inner-perim length).
   Combined with a Y-flip in `normalisedBeadOutline()` that put the
   chamfered face at profile y=0, this placed the bottom bar's body in
   the LOWER-RIGHT quadrant of the inner corner and the left bar's body
   in the UPPER-LEFT quadrant — bar bodies were in OPPOSITE QUADRANTS
   with NO OVERLAP. The 45° miter cuts (which lie on the same world
   plane) extended to OPPOSITE SIDES of the shared corner endpoint, so
   adjacent bars met only at a single point and the user saw a visible
   wedge-shaped gap. See `scripts/bead-corner-detail.png` (left panel)
   for the diagnostic visualisation.

   Fix: rewrite the bead matrices to mirror the FRAME pattern.
   - Origin moved to the OUTER perim corner of the bead loop:
     `(-SW/2 + beadOuterInset, -SH/2 + beadOuterInset, beadZ)` where
     `beadOuterInset = beadInsetY - beadFace = 89 - 29 = 60 mm`.
   - Radial axes are now POSITIVE (Y for bottom, X for left, Yn for top,
     Xn for right) — profile +Y points from outer perim toward inner
     perim (toward the IGU centre).
   - Bar length = outer-perim length: `SW - 2*beadOuterInset` (was
     `SW - 2*beadInsetY`).
   - The Y-flip in `normalisedBeadOutline()` was REMOVED — profile y=0
     is again the HOOK (raw PDF orientation), profile y=beadFace is the
     CHAMFERED visible face.

   With these changes, the bead's 45° miter cut runs from the OUTER
   perim corner diagonally to the INNER perim corner. Both adjacent
   bars share the ENTIRE diagonal (not just the corner endpoint), so
   they butt flush with NO gap. New regression test
   `bead bars: sampled miter face coincidence ...` samples N points
   along each bar's miter face in WORLD space and asserts they all lie
   on the shared corner-bisector plane (`worldX - worldY = const`)
   within 0.05 mm AND that the two faces' world-XY bounding boxes
   overlap across the entire diagonal (not just touch at a point).

2. **SASH_GASKET_INNER (BLUE) relocated to outdoor half of the perim
   wall, world Z=37.** Per user spec, the previous indoor-side anchor
   at profile-local (67.37, 5.21) → world (Z=84.37, Y=43.21) was
   replaced by an outdoor-side anchor at profile-local (20, 5.21) →
   world (Z=37, Y=43.21). Y in profile-local is unchanged (5.21);
   only Z flipped from indoor to outdoor half. The anchor no longer
   coincides with a traced V-notch vertex — placement is intentional
   per user direction. The bulb still extends in -Y past the visible
   sash silhouette into the sash↔frame gap (lipDirection [0,-1] for
   the bottom bar).

   **Layout caveat**: with this change, BOTH sash gaskets now sit on
   the OUTDOOR half of the sash. INNER (BLUE) at profile-local (20,
   5.21) — outer perim wall, low Y. OUTER (RED) at profile-local
   (16, 87) — bead-glazing-rebate edge, high Y. They differ by 4 mm
   in Z and 82 mm in Y, so they're radially well-separated despite
   both being on the outdoor half. This is geometrically valid — the
   profile carries TWO independent grooves on its outdoor side — but
   it deviates from the typical Euro tilt-and-turn convention where
   the inner sash gasket sits on the INDOOR half (against the frame
   indoor lip) and the outer sash gasket sits on the OUTDOOR half
   (against the frame outer rebate wall). Flagged for user review;
   may want to swap roles if the convention is desired.

**Files modified.**
- `src/window/profile-systems/veka-76-md.ts` — Y-flip removed from
  `normalisedBeadOutline()`.
- `src/window/Sash.tsx` — bead matrices rewritten (origin at outer
  corner, positive radial axes, bar length = outer-perim length).
- `src/window/profile-systems/veka-76-md.outlines.{ts,json}` —
  `SASH_GASKET_INNER` updated to (20, 5.21).
- `scripts/extract-gasket-cross-sections.py` — anchor table sync.
- `scripts/render-assembled-cross-section.py` — fallback anchor sync.
- `scripts/render-bead-corner-detail.py` (new) — diagnostic
  visualisation comparing OLD (broken) vs NEW (fixed) layouts.
- `tests/profile-systems.test.ts` — bead orientation test updated for
  un-flipped Y; sash-inner-seal placement tests updated for outdoor
  half; bead-bar endpoint test rewritten as outer/inner corner pair
  test; new sampled face coincidence regression test.
