/**
 * VEKA SOFTLINE 76 MD — authoritative profile dimensions.
 *
 * Source: VEKA official cross-section drawing
 *   `C:\Users\andre\Downloads\veka 76 MD.pdf`
 * (read 2026-05-10; 1-page horizontal section through the middle bottom
 *  rail of a single-sash casement, with center-seal "MD" gasket variant).
 *
 * The drawing identifies two extruded part numbers visible in the section:
 *   - Frame profile  : VEKA part **103.381**
 *   - Sash profile   : VEKA part **101.350**
 *   - Sill / threshold accessory : 30 mm extruded base
 *
 * Front-elevation visible bands (annotated on the PDF):
 *   - Frame outdoor face: **71 mm**
 *   - Sash  outdoor face: **51 mm**     (sums to 122 mm of outdoor inset)
 *   - Frame indoor  face: **38 mm**
 *   - Sash  indoor  face: **84 mm**     (also 122 mm of indoor inset)
 *
 * Profile depth: **76 mm** for both frame and sash (the system's "76" model
 * number is literal). Total visible inset: 122 mm per side, identical on
 * both elevations — the visible glass is the same from outdoors and
 * indoors.
 *
 * Gasket count: **3** total (this is the "MD" = Middle gasket variant):
 *   1. OUTER seal — frame outdoor lip against the sash outdoor face
 *      (closes the outdoor air gap; visible as a black bulb between the
 *      71 mm frame band and the 51 mm sash band).
 *   2. CENTER seal — extra gasket inboard of the outer seal, sitting in
 *      the frame–sash rebate plane (the defining feature of the MD
 *      variant; absent on the AD = "without middle gasket" version).
 *   3. INNER glazing seal — sash glazing rebate against IGU outdoor face
 *      (and a matching inner one under the snap-on bead).
 *
 * Chamber count: visible in the cross-section
 *   - FRAME (103.381): central reinforcement chamber (rectangular, holds
 *     the steel insert) flanked by 5 secondary chambers — 2 along the
 *     outdoor side, 1 indoor secondary, 1 lower step chamber, 1 small
 *     hollow above the inner-step lip. Total: 6 chambers including the
 *     reinforcement.
 *   - SASH (101.350): similar layout — central reinforcement chamber +
 *     5 secondary chambers (outdoor band hollow, indoor band hollow,
 *     glass-side hollow, two stepped chambers along the outer wall).
 *
 * Steel reinforcement: a hollow rectangular insert lives in the central
 * chamber of both the frame and the sash. From the section it measures
 * approximately 30 × 30 mm (frame) and 28 × 28 mm (sash), with ~1.5 mm
 * wall thickness — typical "U-profile" galvanised steel reinforcement.
 *
 * Bead silhouette: VEKA's snap-on bead has a characteristic curved /
 * stepped front face — NOT a flat plane:
 *   - Indoor face starts narrow at the rebate side, then steps OUT and
 *     curves toward the IGU before terminating at the hook return.
 *   - Approximate face width: 24 mm visible, 12 mm depth (matches the
 *     glazing rebate).
 *   - Hook: 3 × 3 mm catch into the rebate at the IGU side.
 *   - V-groove at the bead/sash seam.
 *
 * Notes / not modelled:
 *   - Mullion / transom profiles — not needed for the single-sash brief.
 *   - Hardware-routing channels in the sash — present in the PDF as small
 *     L-shaped notches on the outdoor side; omitted (sub-mm at render
 *     scale).
 *   - Co-extruded gasket lip detail (TPE outer skin) — gaskets render as
 *     bulb seals; the lip seam is hidden inside the bulb.
 *
 * All dimensions in mm. 1 three.js unit = 1 mm.
 */

export const VEKA_76_MD_SOURCE = {
  pdfPath: 'C:\\Users\\andre\\Downloads\\veka 76 MD.pdf',
  read: '2026-05-10',
  manufacturer: 'VEKA AG',
  systemName: 'SOFTLINE 76 MD',
  framePartNumber: '103.381',
  sashPartNumber: '101.350',
  variant: 'MD (Middle gasket / center seal)',
} as const;

/** Front-elevation visible bands (mm). */
export const VEKA_76_MD_FACES = {
  frameFaceOutdoor: 71,
  sashFaceOutdoor: 51,
  frameFaceIndoor: 38,
  sashFaceIndoor: 84,
  /** Sum on each side — outdoor 71+51 = 122; indoor 38+84 = 122 (verified). */
  insetEachSideOutdoor: 122,
  insetEachSideIndoor: 122,
} as const;

/** Cross-section depths (mm). */
export const VEKA_76_MD_DEPTHS = {
  frameDepth: 76,
  sashDepth: 76,
  /**
   * Sash recess from frame outdoor face — derived from PDF section.
   * Bumped from 15 → 17 mm per user spec 2026-05-12 #16 (gasket-
   * repositioning corrections): the sash sits 2 mm deeper into the
   * frame rebate than the previous iteration.
   */
  sashOffsetZ: 17,
  /**
   * Sash RADIAL offset (mm) — how far the sash perim is INWARD from
   * the canonical "perim flush with frame indoor opening" position.
   *
   * Negative value means the sash perim is OUTWARD of the canonical
   * position (closer to frame outer perim). Per user spec 2026-05-12
   * #16: -5 mm (sash bottom rail drops 5 mm toward frame outer perim;
   * top rises 5 mm; left/right move outward 5 mm). Net effect: the
   * sash visible outline grows 10 mm radially.
   */
  sashRadialOffset: -5,
  /**
   * Glazing rebate / IGU edge overlap (mm). The IGU edge is hidden under
   * the bead+rebate by this amount on every side (per user spec
   * 2026-05-11 #12: "IGU should hide 15 mm in the niche between the
   * bead and the sash"). Was 12 mm in earlier iterations; bumped to 15
   * mm to match the typical VEKA 76 MD installation.
   */
  glazingRebate: 15,
  /** Sill / threshold accessory profile thickness (per PDF dimension). */
  sillThickness: 30,
} as const;

/** Gasket layout (3-gasket "MD" variant). */
export const VEKA_76_MD_GASKETS = {
  count: 3,
  /**
   * Position labels for the three gaskets, in order from outdoor → indoor.
   * Each gasket is a TPE bulb seal in the real profile; the renderer
   * approximates with thin square-section bars.
   */
  positions: ['outer', 'center', 'inner-glazing'] as const,
  /** Approximate bulb cross-section size (mm). */
  bulbSize: 5,
} as const;

/** Steel reinforcement (rectangular galvanised-steel insert in main chamber). */
export const VEKA_76_MD_STEEL = {
  /** Frame steel insert outer dimensions, mm. */
  frame: { width: 30, depth: 30, wallThickness: 1.5 },
  /** Sash steel insert outer dimensions, mm. */
  sash: { width: 28, depth: 28, wallThickness: 1.5 },
} as const;

/** Bead geometry (snap-on, stepped/curved front face). */
export const VEKA_76_MD_BEAD = {
  /**
   * Bead visible-face radial width (mm). Bumped from 24 → 29 per user
   * spec 2026-05-12 #17: the bead must be 5 mm taller radially. The
   * extra 5 mm extends INWARD toward the glass centre — the IGU stays
   * the same physical size, but the bead now overlaps 5 mm more of the
   * visible glass area on each side (visible glass aperture reduces by
   * 10 mm in each dimension).
   */
  face: 29,
  /**
   * Bead depth (X-direction). Bumped from 12 to 15 mm 2026-05-11 #12 to
   * match the new glazingRebate=15 (the bead fully fills the rebate so
   * its indoor face stays flush with the sash indoor face). UNCHANGED
   * by 2026-05-12 #17 — only the radial face grows, depth is fixed.
   */
  depth: 15,
  /**
   * How far the bead extends INWARD past the sash inner perim (mm) —
   * equivalently, `face - 24` where 24 mm was the historical bead face
   * baseline. Used by `Sash.tsx` to offset the bead position so the
   * outer edge (at the rebate floor) stays anchored while the inner
   * edge moves toward the glass centre.
   */
  radialOverrun: 5,
  hook: 3,
  hookRise: 3,
  /**
   * Curve radius at the indoor edge of the bead — the bead's front face
   * eases into the indoor plane with a small radius rather than a sharp
   * corner. Approximated with a 2-segment chamfer in the cross-section.
   */
  indoorRadius: 1.5,
  /** V-groove width/height at the sash seam. */
  vGroove: 0.5,
} as const;

/** Chamber counts visible in the PDF section. */
export const VEKA_76_MD_CHAMBERS = {
  frame: 6, // 1 reinforcement + 5 secondary
  sash: 6, // 1 reinforcement + 5 secondary
} as const;
