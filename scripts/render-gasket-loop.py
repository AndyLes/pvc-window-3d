"""
Render a top-down 2D view of one gasket loop's 4 mitered bars assembled
at all 4 corners — visual proof that the loop forms a CLOSED, CONTINUOUS,
GAP-FREE perimeter post the 2026-05-12 #15 corner-join fix.

We draw the loop for both an INWARD-pointing gasket (frame outer-rain)
and an OUTWARD-pointing gasket (sash outer-seal) so both miter schemes
are exercised.

Output: scripts/gasket-loop-corners.png
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import matplotlib.patches as patches
import matplotlib.pyplot as plt

JSON_PATH = Path(__file__).parent.parent / "src/window/profile-systems/veka-76-md.outlines.json"
OUT = Path(__file__).parent / "gasket-loop-corners.png"


def render_one_loop(
    ax,
    poly,
    outer_w,
    outer_h,
    radial_offset,
    bulb_inward: bool,
    title: str,
    color: str,
):
    """Render one rectangular gasket loop with the 4 mitered bars."""
    xs_p = [p[0] for p in poly]
    ys_p = [p[1] for p in poly]
    y_max = max(ys_p)

    # Bar lengths per the corner-join scheme.
    if bulb_inward:
        h_len = max(0, outer_w - 2 * radial_offset)
        v_len = max(0, outer_h - 2 * radial_offset)
    else:
        h_len = max(0, outer_w - 2 * radial_offset + 2 * y_max)
        v_len = max(0, outer_h - 2 * radial_offset + 2 * y_max)

    # World position of each bar's "anchor centerline" (where cs_y=0
    # lies in world).
    h_center_y_bottom = -outer_h / 2 + radial_offset
    h_center_y_top = +outer_h / 2 - radial_offset
    v_center_x_left = -outer_w / 2 + radial_offset
    v_center_x_right = +outer_w / 2 - radial_offset

    sign = 1 if bulb_inward else -1

    def render_bar_horizontal(world_y_anchor: float, bulb_dir: int):
        """Bar extruded along world X; bulb extends in `bulb_dir * +Y`."""
        # Build the polygon in world coords. The bar extrudes along world
        # +X from x = -h_len/2 to +h_len/2. At each cross-section y_cs,
        # the bar exists for z_local in [miter_left, miter_right].
        verts_world = []
        # Outward miter (sash, bulbInward=false): y=y_max → z spans [0,L]; y=0 → z spans [yMax, L-yMax].
        # Inward miter (frame, bulbInward=true): y=0 → z spans [0,L]; y=yMax → z spans [yMax, L-yMax].
        for cs_x, cs_y in poly:
            if bulb_inward:
                z_lo = cs_y; z_hi = h_len - cs_y
            else:
                z_lo = y_max - cs_y; z_hi = h_len - (y_max - cs_y)
            # We won't render every point per cs_y; we'll render the OUTLINE
            # of the bar's TOP-VIEW silhouette. The bar's footprint in
            # world XY is the rectangle of the cross-section's Y-extent
            # mapped through the bar's basis. For a top-down view we
            # ignore the cross-section's X (depth) and just project the
            # cross-section onto its Y axis (the radial direction).
            world_x_lo = -h_len / 2 + z_lo
            world_x_hi = -h_len / 2 + z_hi
            world_y = world_y_anchor + bulb_dir * cs_y
            verts_world.append((world_x_lo, world_y))
            # Save the second (right) end too — we'll close after.
        # The above produced one vertex per cs vertex on the LEFT miter
        # side. To draw the polygon we walk the cross-section twice:
        # forward along the LEFT miter (z_lo for each cs_y), then BACKWARD
        # along the RIGHT miter (z_hi). This gives a closed top-view
        # silhouette of the bar.
        verts = []
        for cs_x, cs_y in poly:
            if bulb_inward:
                z_lo = cs_y
            else:
                z_lo = y_max - cs_y
            world_x = -h_len / 2 + z_lo
            world_y = world_y_anchor + bulb_dir * cs_y
            verts.append((world_x, world_y))
        for cs_x, cs_y in reversed(poly):
            if bulb_inward:
                z_hi = h_len - cs_y
            else:
                z_hi = h_len - (y_max - cs_y)
            world_x = -h_len / 2 + z_hi
            world_y = world_y_anchor + bulb_dir * cs_y
            verts.append((world_x, world_y))
        return verts

    def render_bar_vertical(world_x_anchor: float, bulb_dir: int):
        """Bar extruded along world Y; bulb extends in `bulb_dir * +X`."""
        verts = []
        for cs_x, cs_y in poly:
            if bulb_inward:
                z_lo = cs_y
            else:
                z_lo = y_max - cs_y
            world_y = -v_len / 2 + z_lo
            world_x = world_x_anchor + bulb_dir * cs_y
            verts.append((world_x, world_y))
        for cs_x, cs_y in reversed(poly):
            if bulb_inward:
                z_hi = v_len - cs_y
            else:
                z_hi = v_len - (y_max - cs_y)
            world_y = -v_len / 2 + z_hi
            world_x = world_x_anchor + bulb_dir * cs_y
            verts.append((world_x, world_y))
        return verts

    bottom = render_bar_horizontal(h_center_y_bottom, +sign)
    top = render_bar_horizontal(h_center_y_top, -sign)
    left = render_bar_vertical(v_center_x_left, +sign)
    right = render_bar_vertical(v_center_x_right, -sign)

    for verts, label in [(bottom, "bottom"), (top, "top"), (left, "left"), (right, "right")]:
        xs = [p[0] for p in verts] + [verts[0][0]]
        ys = [p[1] for p in verts] + [verts[0][1]]
        ax.fill(xs, ys, color=color, alpha=0.45, edgecolor="black", linewidth=0.6)

    # Draw reference rectangles.
    inner = patches.Rectangle(
        (-outer_w / 2 + radial_offset, -outer_h / 2 + radial_offset),
        outer_w - 2 * radial_offset, outer_h - 2 * radial_offset,
        facecolor="none", edgecolor="grey", linestyle="--", linewidth=0.7,
    )
    ax.add_patch(inner)
    outer_rect = patches.Rectangle(
        (-outer_w / 2, -outer_h / 2),
        outer_w, outer_h,
        facecolor="none", edgecolor="lightgrey", linestyle=":", linewidth=0.7,
    )
    ax.add_patch(outer_rect)

    ax.set_aspect("equal")
    ax.set_title(title, fontsize=10)
    ax.grid(True, alpha=0.2)
    margin = max(20, y_max * 1.5)
    ax.set_xlim(-outer_w / 2 - margin, outer_w / 2 + margin)
    ax.set_ylim(-outer_h / 2 - margin, outer_h / 2 + margin)
    ax.set_xlabel("World X (mm)")
    ax.set_ylabel("World Y (mm)")


def main():
    data = json.loads(JSON_PATH.read_text())
    cs = data["gasket_cross_sections_mm"]

    fig, axes = plt.subplots(2, 2, figsize=(16, 14))

    # Top row: full loop view. Bottom row: zoom on bottom-right corner.
    cases = [
        {
            "poly": cs["outer_frame"],
            "outer_w": 1000.0,
            "outer_h": 1500.0,
            "radial_offset": 51.33,
            "bulb_inward": True,
            "title_full": (
                "FRAME OUTER (rain) gasket loop — bulbInward=true\n"
                f"outer 1000×1500, ro=51.33 mm, {len(cs['outer_frame']) - 1} verts"
            ),
            "title_zoom": "BR corner zoom — bulbs converge inward at miter bisector",
            "color": "#2eaa3e",
        },
        {
            "poly": cs["outer_sash"],
            "outer_w": 910.0,
            "outer_h": 1410.0,
            "radial_offset": 28.47,
            "bulb_inward": False,
            "title_full": (
                "SASH OUTER-seal gasket loop — bulbInward=false\n"
                f"sash 910×1410, ro=28.47 mm, {len(cs['outer_sash']) - 1} verts"
            ),
            "title_zoom": "BR corner zoom — bulb-tip side runs full length, dovetail receded",
            "color": "#d8242c",
        },
    ]

    for col, c in enumerate(cases):
        render_one_loop(
            axes[0, col],
            poly=c["poly"],
            outer_w=c["outer_w"],
            outer_h=c["outer_h"],
            radial_offset=c["radial_offset"],
            bulb_inward=c["bulb_inward"],
            title=c["title_full"],
            color=c["color"],
        )
        # Corner zoom (BR corner)
        render_one_loop(
            axes[1, col],
            poly=c["poly"],
            outer_w=c["outer_w"],
            outer_h=c["outer_h"],
            radial_offset=c["radial_offset"],
            bulb_inward=c["bulb_inward"],
            title=c["title_zoom"],
            color=c["color"],
        )
        ymax = max(p[1] for p in c["poly"])
        zoom = max(60, ymax * 4)
        axes[1, col].set_xlim(c["outer_w"] / 2 - zoom, c["outer_w"] / 2 + zoom)
        axes[1, col].set_ylim(-c["outer_h"] / 2 - zoom, -c["outer_h"] / 2 + zoom)

    fig.suptitle(
        "Gasket loop top-down view — 4 mitered bars assembled at corners.\n"
        "Top row = full loop. Bottom row = bottom-right corner zoom.\n"
        "Bars colored; inner dashed = dovetail-anchor rectangle; outer dotted = host rectangle.",
        fontsize=11,
    )
    fig.tight_layout()
    fig.savefig(OUT, dpi=110)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
