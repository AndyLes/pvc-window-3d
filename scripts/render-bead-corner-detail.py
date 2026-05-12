"""
Render a top-down (X-Y plane, looking down +Z) detail of the FOUR bead
bars meeting at a corner of the bead loop. Plots each bar's WORLD-SPACE
footprint as a coloured polygon, with the 45° miter cut faces overlaid
in dark lines.

Output: scripts/bead-corner-detail.png

Plots BOTH the OLD (broken) and NEW (fixed) layouts side-by-side, so
the difference is visually obvious. The OLD layout placed the bar
ORIGINS at the inner-perim corner with negated radial axes — bar
bodies ended up in OPPOSITE QUADRANTS of the corner, leaving an
empty wedge between them where the user saw the gap. The NEW layout
mirrors the FRAME pattern: origins at the OUTER perim corner, positive
radial axes; the 45° miter then bisects the corner cleanly and adjacent
bars share the entire diagonal face.

Geometry assumptions (must mirror src/window/Sash.tsx):
  beadFace      = 29 mm
  beadInsetY    = sashFaceIndoor + beadRadialOverrun = 84 + 5 = 89 mm
  beadOuterInset = beadInsetY - beadFace = 60 mm
  Sample SW, SH = 1000, 1500 mm (default outer)

Detail is plotted only at the BOTTOM-LEFT corner of the bead loop —
the other three are mirrors.
"""
from __future__ import annotations

import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from pathlib import Path

OUT = Path(__file__).parent / "bead-corner-detail.png"

SW = 1000.0
SH = 1500.0
SASH_FACE_INDOOR = 84.0
BEAD_FACE = 29.0
BEAD_RADIAL_OVERRUN = 5.0
BEAD_INSET_Y = SASH_FACE_INDOOR + BEAD_RADIAL_OVERRUN  # 89
BEAD_OUTER_INSET = BEAD_INSET_Y - BEAD_FACE             # 60


def draw_layout(ax, *, mode: str) -> None:
    """Plot the 4 bead bars at the BL corner under the given layout mode."""
    # Inner-perim corner (where chamfered face / visible inner edges meet):
    iX = -SW / 2 + BEAD_INSET_Y     # = -411 for SW=1000
    iY = -SH / 2 + BEAD_INSET_Y     # = -661 for SH=1500
    # Outer-perim corner (where hook sides meet):
    oX = -SW / 2 + BEAD_OUTER_INSET # = -440
    oY = -SH / 2 + BEAD_OUTER_INSET # = -690

    # Pick a corner-region viewport
    xlim = (oX - 20, iX + 80)
    ylim = (oY - 20, iY + 80)

    if mode == "old":
        # OLD layout — origin at INNER corner, Yn / Xn radial axes,
        # bar length = SW - 2*BEAD_INSET_Y (inner-perim length).
        # Bottom bar: world X ∈ [iX, iX + SW - 2*BEAD_INSET_Y],
        #             world Y ∈ [iY - BEAD_FACE, iY].
        # Left bar:   world X ∈ [iX - BEAD_FACE, iX],
        #             world Y ∈ [iY, iY + SH - 2*BEAD_INSET_Y].
        # Miter cut on bottom bar's LEFT end: from (iX, iY) at profile y=0
        #   to (iX + BEAD_FACE, iY - BEAD_FACE) at profile y=BEAD_FACE
        # — the cut face is in the DOWN-RIGHT quadrant of (iX, iY).
        # Miter cut on left bar's BOTTOM end: from (iX, iY) at profile y=0
        #   to (iX - BEAD_FACE, iY + BEAD_FACE) at profile y=BEAD_FACE
        # — the cut face is in the UP-LEFT quadrant of (iX, iY).
        # The two miter faces share only the CORNER POINT (iX, iY); they
        # do NOT overlap as surfaces — adjacent bars don't butt against
        # each other → visible gap (the wedge at the LOWER-LEFT of (iX,iY)).
        bot_poly = [
            (iX, iY),
            (iX + BEAD_FACE, iY - BEAD_FACE),  # miter end at hook
            (iX + 70, iY - BEAD_FACE),
            (iX + 70, iY),
        ]
        left_poly = [
            (iX, iY),
            (iX, iY + 70),
            (iX - BEAD_FACE, iY + 70),
            (iX - BEAD_FACE, iY + BEAD_FACE),  # miter end at hook
        ]
        miter_lines = [
            ((iX, iY), (iX + BEAD_FACE, iY - BEAD_FACE)),  # bottom miter face
            ((iX, iY), (iX - BEAD_FACE, iY + BEAD_FACE)),  # left miter face
        ]
        title = "OLD (broken) — gap visible at lower-left wedge"
    else:
        # NEW layout — origin at OUTER corner, positive radial axes,
        # bar length = SW - 2*BEAD_OUTER_INSET (outer-perim length).
        # Bottom bar: world X ∈ [oX, oX + SW - 2*BEAD_OUTER_INSET],
        #             world Y ∈ [oY, oY + BEAD_FACE].
        # Left bar:   world X ∈ [oX, oX + BEAD_FACE],
        #             world Y ∈ [oY, oY + SH - 2*BEAD_OUTER_INSET].
        # Miter cut on bottom bar's LEFT end: from (oX, oY) at profile y=0
        #   to (oX + BEAD_FACE, oY + BEAD_FACE) = (iX, iY) at y=BEAD_FACE.
        # Miter cut on left bar's BOTTOM end: SAME segment from (oX, oY)
        #   to (iX, iY).
        # Adjacent bars share the ENTIRE diagonal — clean butt-joint, NO gap.
        bot_poly = [
            (oX, oY),                          # outer corner = miter start at hook
            (oX + 70, oY),
            (oX + 70, oY + BEAD_FACE),
            (iX, iY),                          # inner corner = miter end at chamfered face
        ]
        left_poly = [
            (oX, oY),                          # outer corner
            (iX, iY),                          # inner corner
            (oX + BEAD_FACE, oY + 70),
            (oX, oY + 70),
        ]
        miter_lines = [
            ((oX, oY), (iX, iY)),
            ((oX, oY), (iX, iY)),  # both bars share this exact segment
        ]
        title = "NEW (fixed) — bars share the diagonal cleanly"

    # Draw bar bodies
    bot_patch = mpatches.Polygon(bot_poly, closed=True,
                                 facecolor="#a8d8ff", edgecolor="#1f5fff",
                                 linewidth=1.4, alpha=0.7, label="bottom bar body")
    left_patch = mpatches.Polygon(left_poly, closed=True,
                                  facecolor="#ffc8a8", edgecolor="#cc5511",
                                  linewidth=1.4, alpha=0.7, label="left bar body")
    ax.add_patch(bot_patch)
    ax.add_patch(left_patch)

    # Highlight miter cut faces in dark lines
    for (a, b), col in zip(miter_lines, ["#0a3a99", "#883300"]):
        ax.plot([a[0], b[0]], [a[1], b[1]], color=col, linewidth=2.6,
                solid_capstyle="round")

    # Annotate the inner & outer perim corners
    ax.scatter([iX, oX], [iY, oY], s=40, c=["#222", "#222"], zorder=5)
    ax.annotate(f"INNER corner\n({iX:.0f}, {iY:.0f})\n[chamfered face / IGU side]",
                xy=(iX, iY), xytext=(iX + 14, iY + 22),
                fontsize=8, color="#222",
                arrowprops=dict(arrowstyle="->", color="#222"))
    ax.annotate(f"OUTER corner\n({oX:.0f}, {oY:.0f})\n[hook / sash bead-receiver]",
                xy=(oX, oY), xytext=(oX - 18, oY - 14),
                fontsize=8, color="#222",
                arrowprops=dict(arrowstyle="->", color="#222"))

    # Reference: corner area
    ax.add_patch(mpatches.Rectangle(
        (oX, oY), BEAD_FACE, BEAD_FACE,
        facecolor="none", edgecolor="#888", linewidth=0.7, linestyle="--",
    ))

    if mode == "old":
        # Highlight the empty wedge — the GAP the user reported
        gap_poly = [(oX, oY), (iX, iY), (oX, iY)]  # top-left triangle
        gap_poly2 = [(oX, oY), (iX, iY), (iX, oY)]  # bottom-right triangle
        ax.add_patch(mpatches.Polygon(gap_poly, closed=True,
                                      facecolor="#ff5555", alpha=0.35,
                                      edgecolor="#aa0000", linewidth=1.2))
        ax.add_patch(mpatches.Polygon(gap_poly2, closed=True,
                                      facecolor="#ff5555", alpha=0.35,
                                      edgecolor="#aa0000", linewidth=1.2))
        ax.text((oX + iX) / 2, (oY + iY) / 2 - 12,
                "GAP\n(empty wedge —\nadjacent bar miter\nfaces don't share\na surface)",
                ha="center", va="center", fontsize=9, color="#aa0000",
                weight="bold")

    ax.set_xlim(*xlim)
    ax.set_ylim(*ylim)
    ax.set_aspect("equal")
    ax.set_xlabel("World X [mm]")
    ax.set_ylabel("World Y [mm]")
    ax.set_title(title, fontsize=10)
    ax.grid(True, alpha=0.25)
    ax.legend(loc="upper right", fontsize=8)


def main() -> None:
    fig, axes = plt.subplots(1, 2, figsize=(15, 7))
    draw_layout(axes[0], mode="old")
    draw_layout(axes[1], mode="new")
    fig.suptitle(
        "Bead corner detail — top-down (X-Y plane), bottom-left corner\n"
        f"SW={SW:.0f}, SH={SH:.0f}, beadFace={BEAD_FACE}, "
        f"beadInsetY={BEAD_INSET_Y}, beadOuterInset={BEAD_OUTER_INSET}",
        fontsize=11,
    )
    fig.tight_layout()
    fig.savefig(OUT, dpi=120)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
