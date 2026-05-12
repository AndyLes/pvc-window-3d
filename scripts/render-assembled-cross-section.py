"""
Render the canonical assembled cross-section of the VEKA SOFTLINE 76 MD
window — frame + sash + bead + IGU + 2 frame gaskets — overlaid in
their world-Z positions.

Output: scripts/assembled-cross-section.png

This is the PROOF ARTIFACT for D20 (sash orientation fix + dual-gasket
rendering). Should reproduce the PDF page-1 cross-section as closely as
the extracted outlines allow.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import matplotlib.pyplot as plt
import matplotlib.patches as patches

JSON_PATH = Path(__file__).parent.parent / "src/window/profile-systems/veka-76-md.outlines.json"
OUT = Path(__file__).parent / "assembled-cross-section.png"

# Spec values mirrored from src/window/veka76md-spec.ts and dimensions.ts.
# Per user spec 2026-05-12 #16: sashOffsetZ bumped 15→17; SASH_Y_OFFSET
# (script-only) drops 43→38 to reflect the new sashRadialOffset=-5 mm
# (sash perim now 5 mm closer to frame outer perim).
SASH_OFFSET_Z = 17.0
GLAZING_REBATE = 15.0
SASH_DEPTH = 76.0
FRAME_DEPTH = 76.0
SASH_FACE_OUTDOOR = 51.0
SASH_FACE_INDOOR = 84.0
FRAME_FACE_OUTDOOR = 71.0
FRAME_FACE_INDOOR = 38.0
IGU_THICKNESS = 44.0
# Per user spec 2026-05-12 #17: bead radial face bumped 24 → 29 mm. The
# extra 5 mm extends INWARD past the sash inner perim into the visible
# glass area; the outer edge stays anchored at the rebate floor.
BEAD_FACE = 29.0
BEAD_RADIAL_OVERRUN = 5.0
BEAD_DEPTH = 15.0
GASKET_BULB_DIAM = 3.5

# Derived
REBATE_FLOOR_Z = SASH_OFFSET_Z + (SASH_DEPTH - GLAZING_REBATE - IGU_THICKNESS)  # = 35
IGU_OUTDOOR_Z = REBATE_FLOOR_Z
IGU_INDOOR_Z = IGU_OUTDOOR_Z + IGU_THICKNESS  # = 79
SASH_INDOOR_FACE_Z = SASH_OFFSET_Z + SASH_DEPTH  # = 91
BEAD_OUTDOOR_Z = SASH_OFFSET_Z + (SASH_DEPTH - GLAZING_REBATE)  # = 79
BEAD_INDOOR_Z = SASH_INDOOR_FACE_Z


def main() -> None:
    data = json.loads(JSON_PATH.read_text())
    frame_outline = data["frame_outline_mm"]
    frame_chambers = data["frame_chambers_mm"]
    sash_outline = data["sash_outline_mm"]
    sash_chambers = data["sash_chambers_mm"]
    bead_outline = data["bead_outline_mm"]
    gasket_outer = data["frame_gasket_outer_mm"]
    gasket_middle = data["frame_gasket_middle_mm"]
    sash_gasket_inner = data.get("sash_gasket_inner_mm", {"x": 20, "y": 5.21})
    sash_gasket_outer = data.get("sash_gasket_outer_mm", {"x": 16, "y": 87})

    fig, ax = plt.subplots(figsize=(13, 11))
    ax.set_aspect("equal")
    ax.set_xlabel("World Z (depth, +Z = indoors) [mm]")
    ax.set_ylabel("World Y (radial — pretend the section is the bottom rail) [mm]")

    # ----- FRAME -----
    # Frame profile-local: x = depth, y = radial. World mapping (per
    # Frame.tsx bottom bar): world Z = profile X, world Y = profile Y -
    # outerH/2. We use a NOMINAL outer height of 0 here (just plot at
    # world Y = profile Y) so the frame sits with y=0 = world Y = 0
    # and y=71 = world Y = 71.
    def frame_to_world(p):
        # world Z = profile X, world Y = profile Y
        return (p[0], p[1])

    fxs = [frame_to_world(p)[0] for p in frame_outline]
    fys = [frame_to_world(p)[1] for p in frame_outline]
    fxs.append(fxs[0]); fys.append(fys[0])
    ax.fill(fxs, fys, color="#f0f0ee", edgecolor="#444", linewidth=1.4, label="frame (white PVC)")
    for ch in frame_chambers:
        cxs = [frame_to_world(p)[0] for p in ch]
        cys = [frame_to_world(p)[1] for p in ch]
        cxs.append(cxs[0]); cys.append(cys[0])
        ax.fill(cxs, cys, color="white", edgecolor="#444", linewidth=0.6)

    # ----- SASH -----
    # Sash profile-local: x = depth, y = radial. World mapping (per
    # Sash.tsx bottom bar AFTER 2026-05-11 #10 fix): world Z = profile X +
    # sashOffsetZ, world Y = profile Y + (-outerH/2 + sashOffsetY = 0).
    # We position the sash so its OUTER PERIMETER (profile y=0) lines up
    # WITH the FRAME's REBATE FLOOR (frame profile y ≈ 43). The sash sits
    # in the rebate cavity with a small gasket-compression gap.
    SASH_Y_OFFSET = 38.0  # world-Y of sash outer perim (post #16: was 43, now 38; sash sits 5 mm closer to frame outer perim)

    def sash_to_world(p):
        return (p[0] + SASH_OFFSET_Z, p[1] + SASH_Y_OFFSET)

    sxs = [sash_to_world(p)[0] for p in sash_outline]
    sys_ = [sash_to_world(p)[1] for p in sash_outline]
    sxs.append(sxs[0]); sys_.append(sys_[0])
    ax.fill(sxs, sys_, color="#e8e8e2", edgecolor="#444", linewidth=1.4, label="sash (white PVC)")
    for ch in sash_chambers:
        cxs = [sash_to_world(p)[0] for p in ch]
        cys = [sash_to_world(p)[1] for p in ch]
        cxs.append(cxs[0]); cys.append(cys[0])
        ax.fill(cxs, cys, color="white", edgecolor="#444", linewidth=0.6)

    # ----- BEAD (renormalised to fit beadDepth × beadFace) -----
    # The bead sits at world Z = sashOffsetZ + sashDepth - beadDepth (= 79)
    # and its INDOOR face is flush with the sash indoor face (z = 91).
    bxs_raw = [p[0] for p in bead_outline]
    bys_raw = [p[1] for p in bead_outline]
    bx_min, bx_max = min(bxs_raw), max(bxs_raw)
    by_min, by_max = min(bys_raw), max(bys_raw)
    sx_norm = BEAD_DEPTH / max(1e-6, bx_max - bx_min)
    sy_norm = BEAD_FACE / max(1e-6, by_max - by_min)
    # 2026-05-12: bead Y-axis flipped at normalisation time per the bead
    # orientation fix in veka-76-md.ts (chamfered face at y=0, hook at
    # y=beadFace). Mirror the same flip here so the visualization matches
    # the rendered scene.
    bead_norm = [
        ((p[0] - bx_min) * sx_norm, BEAD_FACE - (p[1] - by_min) * sy_norm)
        for p in bead_outline
    ]
    # Per user spec 2026-05-12 #18: the bead is anchored to the EXPANDED
    # sash bbox (world coords), so its visible inner edge sits exactly
    # `beadRadialOverrun` (5 mm) past the sash visible inner perim.
    # Pre-#18 the bead used the un-expanded SH_BEAD reference and the
    # sash used the expanded SH, leaving a 5 mm gap (10 mm overrun
    # instead of the intended 5 mm). The script now plots the bead at
    # world Y = sash inner perim + overrun = (SASH_Y_OFFSET + SASH_FACE_INDOOR)
    # + BEAD_RADIAL_OVERRUN = 38 + 84 + 5 = 127.
    SASH_INNER_Y_WORLD = SASH_Y_OFFSET + SASH_FACE_INDOOR + BEAD_RADIAL_OVERRUN

    def bead_to_world(p):
        return (BEAD_OUTDOOR_Z + p[0], SASH_INNER_Y_WORLD - p[1])

    bxs = [bead_to_world(p)[0] for p in bead_norm]
    bys = [bead_to_world(p)[1] for p in bead_norm]
    bxs.append(bxs[0]); bys.append(bys[0])
    ax.fill(bxs, bys, color="#f0f0ee", edgecolor="#222", linewidth=1.4, label="bead")

    # ----- IGU -----
    # 4-16-4-16-4 mm panes. World Z range: IGU_OUTDOOR_Z .. IGU_INDOOR_Z (35..79).
    # World Y: spans the visible glass area. We're showing one edge so
    # plot it as a vertical band starting at sash inner perim minus bead
    # face = SASH_INNER_Y_WORLD - BEAD_FACE = 127 - 24 = 103, extending
    # away from the bead to fill the visible area for the rendering.
    igu_y_lo = SASH_INNER_Y_WORLD - BEAD_FACE - 80  # extend to right edge of visualization
    igu_y_hi = SASH_INNER_Y_WORLD - BEAD_FACE
    pane_specs = [(0, 4), (20, 4), (40, 4)]  # (offset from outdoor face, thickness)
    gap_specs = [(4, 16), (24, 16)]
    for off, t in pane_specs:
        rect = patches.Rectangle(
            (IGU_OUTDOOR_Z + off, igu_y_lo),
            t, igu_y_hi - igu_y_lo,
            facecolor="#cfe7f0", edgecolor="#234", alpha=0.6, linewidth=0.7,
        )
        ax.add_patch(rect)
    for off, t in gap_specs:
        rect = patches.Rectangle(
            (IGU_OUTDOOR_Z + off, igu_y_lo),
            t, igu_y_hi - igu_y_lo,
            facecolor="#dde7ec", edgecolor="none", alpha=0.2,
        )
        ax.add_patch(rect)
    # IGU outer outline + label
    rect_igu = patches.Rectangle(
        (IGU_OUTDOOR_Z, igu_y_lo),
        IGU_THICKNESS, igu_y_hi - igu_y_lo,
        facecolor="none", edgecolor="#1a4080", linewidth=1.2, linestyle="--",
    )
    ax.add_patch(rect_igu)
    ax.text(IGU_OUTDOOR_Z + IGU_THICKNESS / 2, igu_y_lo - 4,
            "IGU 4-16-4-16-4 (44 mm)", color="#1a4080",
            ha="center", va="top", fontsize=9, weight="bold")

    # ----- FRAME GASKETS (GREEN x 2) -----
    # Each gasket's anchor is at FRAME profile (gasket.x, gasket.y) which
    # maps directly to world (Z = gasket.x, Y = gasket.y). Bulb extends
    # in +Y direction (toward sash) per lipDirection.
    GREEN = "#2eaa3e"
    RED = "#d8242c"
    BLUE = "#1f5fff"
    ORANGE = "#ff8a1f"
    for label, g, color in [("GREEN #1 — OUTER (rain)\nAnschlagdichtung\nframe-anchored", gasket_outer, GREEN),
                            ("GREEN #2 — MIDDLE (MD)\nMitteldichtung\nframe-anchored", gasket_middle, GREEN)]:
        gx, gy = g["x"], g["y"]
        # Stem (small rect, extending DOWN from anchor into frame body)
        stem = patches.Rectangle(
            (gx - 0.6, gy - 2.0), 1.2, 2.0,
            facecolor=color, edgecolor="#222", linewidth=0.5, zorder=4,
        )
        ax.add_patch(stem)
        # Bulb (circle, extending UP from anchor toward sash)
        bulb = patches.Circle(
            (gx, gy + GASKET_BULB_DIAM / 2),
            GASKET_BULB_DIAM / 2,
            facecolor=color, edgecolor="#222", linewidth=0.5, zorder=4,
        )
        ax.add_patch(bulb)
        ax.annotate(
            label, xy=(gx, gy + GASKET_BULB_DIAM),
            xytext=(gx - 18, gy + GASKET_BULB_DIAM + 14),
            fontsize=7, color="#155522",
            arrowprops=dict(arrowstyle="->", color="#155522"),
        )

    # ----- SASH GASKETS (BLUE inner + RED outer) -----
    # Each sash gasket's anchor is at SASH profile (gasket.x, gasket.y),
    # which maps to world (Z = sashOffsetZ + gasket.x, Y = SASH_Y_OFFSET +
    # gasket.y). Bulb extends in -Y direction (away from sash centre,
    # toward outer perim / sash-frame gap).
    for label, g, color in [
        ("BLUE — INNER seal\nIndoor draught seal\n(sash-anchored)",
         sash_gasket_inner, BLUE),
        ("RED — OUTER seal\nOutdoor rain seal\n(sash-anchored)",
         sash_gasket_outer, RED),
    ]:
        gx_world = SASH_OFFSET_Z + g["x"]
        gy_world = SASH_Y_OFFSET + g["y"]
        # Stem extends inward INTO the sash body (in +Y from anchor in
        # profile-local, since the V-notch peak is the apex of the
        # dovetail). For visual rendering, place the stem from anchor in
        # the +Y direction (into sash body) and the bulb in -Y (out of
        # sash body, into the gap toward frame).
        stem = patches.Rectangle(
            (gx_world - 0.6, gy_world), 1.2, 2.0,
            facecolor=color, edgecolor="#222", linewidth=0.5, zorder=4,
        )
        ax.add_patch(stem)
        bulb = patches.Circle(
            (gx_world, gy_world - GASKET_BULB_DIAM / 2),
            GASKET_BULB_DIAM / 2,
            facecolor=color, edgecolor="#222", linewidth=0.5, zorder=4,
        )
        ax.add_patch(bulb)
        ax.annotate(
            label, xy=(gx_world, gy_world - GASKET_BULB_DIAM),
            xytext=(gx_world - 8, gy_world - 18),
            fontsize=7,
            color=("#155599" if color == BLUE else "#881114"),
            arrowprops=dict(arrowstyle="->",
                            color=("#155599" if color == BLUE else "#881114")),
        )

    # ----- BEAD GLAZING GASKET (ORANGE) -----
    # Sits between the bead's body and the IGU indoor face. Anchored on
    # the bead's groove; bulb compresses against IGU indoor face.
    beadGasketAnchorZ = IGU_INDOOR_Z + 1.0  # ~1 mm beyond IGU indoor face
    beadGasketAnchorY = igu_y_hi  # close to the bead-IGU corner
    # Stem
    stem_bead = patches.Rectangle(
        (beadGasketAnchorZ - 0.6, beadGasketAnchorY),
        1.2, 2.0,
        facecolor=ORANGE, edgecolor="#222", linewidth=0.5, zorder=4,
    )
    ax.add_patch(stem_bead)
    bulb_bead = patches.Circle(
        (beadGasketAnchorZ, beadGasketAnchorY - GASKET_BULB_DIAM / 2),
        GASKET_BULB_DIAM / 2,
        facecolor=ORANGE, edgecolor="#222", linewidth=0.5, zorder=4,
    )
    ax.add_patch(bulb_bead)
    ax.annotate(
        "ORANGE — BEAD GLAZING SEAL\nVerglasungsdichtung\n(bead-anchored)",
        xy=(beadGasketAnchorZ, beadGasketAnchorY - GASKET_BULB_DIAM),
        xytext=(beadGasketAnchorZ + 6, beadGasketAnchorY - 25),
        fontsize=7, color="#aa5500",
        arrowprops=dict(arrowstyle="->", color="#aa5500"),
    )

    # ----- ANNOTATIONS / LABELS -----
    ax.axhline(0, color="grey", linestyle=":", alpha=0.4)
    ax.text(-2, 0, "frame outer perim (y=0)", color="grey",
            ha="right", va="center", fontsize=8)
    ax.text(0, FRAME_FACE_OUTDOOR + 2, "frame outdoor face\n71 mm",
            color="grey", ha="center", va="bottom", fontsize=8)
    ax.text(FRAME_DEPTH, FRAME_FACE_INDOOR / 2, "frame\nindoor\nface\n38 mm",
            color="grey", ha="left", va="center", fontsize=8)
    ax.text(SASH_OFFSET_Z, SASH_Y_OFFSET + SASH_FACE_OUTDOOR / 2,
            "sash\noutdoor\nface\n51 mm",
            color="#3050a0", ha="right", va="center", fontsize=8, weight="bold")
    ax.text(SASH_INDOOR_FACE_Z, SASH_INNER_Y_WORLD - 5,
            "sash indoor face\n84 mm visible",
            color="#3050a0", ha="left", va="top", fontsize=8, weight="bold")

    # World-Z dimension lines
    for z, label in [(SASH_OFFSET_Z, f"sash outdoor (Zo={int(SASH_OFFSET_Z)})"),
                     (REBATE_FLOOR_Z, f"rebate floor (Z={int(REBATE_FLOOR_Z)})"),
                     (IGU_INDOOR_Z, f"IGU indoor (Z={int(IGU_INDOOR_Z)})"),
                     (SASH_INDOOR_FACE_Z, f"sash indoor (Z={int(SASH_INDOOR_FACE_Z)})")]:
        ax.axvline(z, color="#a08020", alpha=0.25, linewidth=0.7)
        ax.text(z, -10, label, color="#a08020", fontsize=7,
                rotation=90, ha="center", va="top")

    ax.set_xlim(-10, 110)
    ax.set_ylim(-30, 145)
    ax.grid(True, alpha=0.2)

    title = (
        "VEKA SOFTLINE 76 MD — assembled cross-section (sill section, bottom-rail view)\n"
        "FRAME + SASH + BEAD + IGU + 5 GASKETS (2 frame [GREEN] + 2 sash [BLUE+RED] + 1 bead [ORANGE])\n"
        "Triple-seal arrangement: outer (red+green1) | middle (green2 = MD) | inner (blue) | bead-IGU (orange)"
    )
    ax.set_title(title, fontsize=10)
    ax.legend(loc="lower left", fontsize=8)
    fig.tight_layout()
    fig.savefig(OUT, dpi=110)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
