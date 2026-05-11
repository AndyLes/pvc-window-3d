"""
Render a TOP-DOWN (X-Z plane) schematic of the sash + frame + hinge axes
at world-Y = 0 (mid-height of the window). The sash is shown both
CLOSED and at the OPEN (swing) state to make the hinge pivot location
obvious.

Output: scripts/hinge-axis-topview.png

This is the proof artifact for the hinge-axis fix (D15 v2, 2026-05-11
#11): the swing axis is offset 12 mm OUTSIDE the sash hinge-side edge
(in X) AND 12 mm BEYOND the frame indoor face (in Z). The dashed line
labelled "swing axis" is at world (X = sashWidth/2 + 12, Z = frameDepth + 12).
"""
from __future__ import annotations

import math
from pathlib import Path

import matplotlib.pyplot as plt
import matplotlib.patches as patches

OUT = Path(__file__).parent / "hinge-axis-topview.png"

# Spec values mirrored from src/window/veka76md-spec.ts and dimensions.ts
FRAME_DEPTH = 76.0
FRAME_FACE_OUTDOOR = 71.0
FRAME_FACE_INDOOR = 38.0
SASH_DEPTH = 76.0
SASH_OFFSET_Z = 15.0
SASH_FACE_OUTDOOR = 51.0
SASH_FACE_INDOOR = 84.0

# DIN-LEFT 1000x1500 example (per user spec in message #5)
OUTER_WIDTH = 1000.0
OUTER_HEIGHT = 1500.0  # not used in top-view but kept for reference

# Sash outer dims at indoor face — frame inner reveal is the sash outer
# fit. Per dimensions.ts: sashOuter at indoor = outerWidth - 2 * (frameFaceIndoor)
# (approx — uses both frame face values; we use indoor face for the
# 'fits the rebate' position that matches the swing geometry).
# For a real consistent computation we'd call sashOuterAtIndoorFor; here
# we recreate it from the visible-face widths.
SASH_W = OUTER_WIDTH - 2 * FRAME_FACE_INDOOR  # 1000 - 76 = 924 mm
SASH_RIGHT = SASH_W / 2  # = 462 mm

HINGE_OFFSET = 12.0
SWING_AXIS_X = SASH_RIGHT + HINGE_OFFSET  # = 474 mm
SWING_AXIS_Z = FRAME_DEPTH + HINGE_OFFSET  # = 88 mm

SWING_RAD = math.radians(85)


def main() -> None:
    fig, ax = plt.subplots(figsize=(13, 10))
    ax.set_aspect("equal")
    ax.set_xlabel("World X (window plane, +X = right) [mm]")
    ax.set_ylabel("World Z (depth, +Z = indoors) [mm]")

    # ----- FRAME -----
    # Top-down (X-Z plane): frame is the outer rectangle, sash is the
    # inner rectangle. We're slicing through mid-height (Y=0).
    frame_outer = OUTER_WIDTH / 2
    # Frame visible outdoor band (71 mm) on outer perimeter; rebate is
    # the cavity between frame inner reveal and the outdoor face. We
    # render the frame as two L-shapes at the ends (the side jambs) at
    # mid-height in X-Z.
    # Left jamb (X from -frame_outer to -frame_inner_reveal, Z from 0 to
    # frameDepth). Right jamb mirrored.
    frame_inner_reveal = OUTER_WIDTH / 2 - FRAME_FACE_OUTDOOR
    # Left jamb
    ax.add_patch(patches.Rectangle(
        (-frame_outer, 0), FRAME_FACE_OUTDOOR, FRAME_DEPTH,
        facecolor="#f0f0ee", edgecolor="#444", linewidth=1.4,
    ))
    # Right jamb
    ax.add_patch(patches.Rectangle(
        (frame_inner_reveal, 0), FRAME_FACE_OUTDOOR, FRAME_DEPTH,
        facecolor="#f0f0ee", edgecolor="#444", linewidth=1.4,
        label="frame (top-down, mid-height slice)",
    ))

    # ----- SASH (CLOSED) -----
    # Sash sits inside the frame opening, recessed by sashOffsetZ.
    sash_color_closed = "#cfcfc8"
    ax.add_patch(patches.Rectangle(
        (-SASH_RIGHT, SASH_OFFSET_Z), SASH_W, SASH_DEPTH,
        facecolor=sash_color_closed, edgecolor="#444", linewidth=1.4,
        alpha=0.7, label="sash (CLOSED)",
    ))

    # ----- SASH (OPEN, rotated by SWING_RAD around the swing axis) -----
    # The sash rectangle's four corners are rotated about the swing axis
    # (SWING_AXIS_X, SWING_AXIS_Z) by SWING_RAD.
    sash_corners = [
        (-SASH_RIGHT, SASH_OFFSET_Z),
        (+SASH_RIGHT, SASH_OFFSET_Z),
        (+SASH_RIGHT, SASH_OFFSET_Z + SASH_DEPTH),
        (-SASH_RIGHT, SASH_OFFSET_Z + SASH_DEPTH),
    ]

    def rotate_around_axis(pt, ax_x, ax_z, theta):
        cos = math.cos(theta)
        sin = math.sin(theta)
        x = pt[0] - ax_x
        z = pt[1] - ax_z
        # Rotation in X-Z plane: x' = x cos + z sin, z' = -x sin + z cos
        # (this matches Ry(+theta) sending the LEFT edge into the room)
        rx = x * cos + z * sin
        rz = -x * sin + z * cos
        return (rx + ax_x, rz + ax_z)

    rot_corners = [
        rotate_around_axis(p, SWING_AXIS_X, SWING_AXIS_Z, SWING_RAD)
        for p in sash_corners
    ]
    sash_open_poly = patches.Polygon(
        rot_corners, closed=True,
        facecolor="#9cd0e8", edgecolor="#1a4080", linewidth=1.4,
        alpha=0.55, label=f"sash (OPEN, +{math.degrees(SWING_RAD):.0f}°)",
    )
    ax.add_patch(sash_open_poly)

    # ----- SWING AXIS -----
    ax.scatter([SWING_AXIS_X], [SWING_AXIS_Z],
               s=180, marker="o", color="orange",
               edgecolors="black", zorder=10, label="swing axis (Y direction)")
    # Vertical (Y) axis projects as a single point in this top-down view,
    # so we annotate with crosshairs to make it obvious.
    ax.axvline(SWING_AXIS_X, color="orange", alpha=0.3, linewidth=0.7,
               linestyle="--")
    ax.axhline(SWING_AXIS_Z, color="orange", alpha=0.3, linewidth=0.7,
               linestyle="--")
    ax.annotate(
        f"swing axis\nX = sashRight + 12 = {SWING_AXIS_X:.0f}\n"
        f"Z = frameDepth + 12 = {SWING_AXIS_Z:.0f}",
        xy=(SWING_AXIS_X, SWING_AXIS_Z),
        xytext=(SWING_AXIS_X + 60, SWING_AXIS_Z + 100),
        fontsize=10, color="#a04500", weight="bold",
        arrowprops=dict(arrowstyle="->", color="#a04500", lw=1.4),
    )

    # ----- LABELS -----
    ax.axhline(0, color="grey", linestyle=":", alpha=0.4)
    ax.axhline(FRAME_DEPTH, color="grey", linestyle=":", alpha=0.4)
    ax.text(-frame_outer - 10, 0, "z=0 (outdoor face)",
            color="grey", ha="right", fontsize=9)
    ax.text(-frame_outer - 10, FRAME_DEPTH, f"z={FRAME_DEPTH:.0f} (frame indoor face)",
            color="grey", ha="right", fontsize=9)
    ax.text(-frame_outer - 10, SWING_AXIS_Z, f"z={SWING_AXIS_Z:.0f} (swing axis Z)",
            color="#a04500", ha="right", fontsize=9, weight="bold")

    # Mark the sash right edge for reference
    ax.axvline(SASH_RIGHT, color="grey", alpha=0.3, linewidth=0.7,
               linestyle=":")
    ax.text(SASH_RIGHT, -25, f"sash right edge\nx={SASH_RIGHT:.0f}",
            color="grey", ha="center", va="top", fontsize=9)

    # Mark the gap between sash and swing axis
    ax.annotate(
        "",
        xy=(SWING_AXIS_X, SASH_OFFSET_Z + SASH_DEPTH / 2),
        xytext=(SASH_RIGHT, SASH_OFFSET_Z + SASH_DEPTH / 2),
        arrowprops=dict(arrowstyle="<->", color="#a04500", lw=1.0),
    )
    ax.text((SASH_RIGHT + SWING_AXIS_X) / 2, SASH_OFFSET_Z + SASH_DEPTH / 2 + 5,
            "12 mm", color="#a04500", fontsize=9, ha="center", weight="bold")

    ax.set_xlim(-frame_outer - 100, frame_outer + 200)
    ax.set_ylim(-50, 350)
    ax.grid(True, alpha=0.2)
    ax.legend(loc="lower right", fontsize=9)
    title = (
        "VEKA SOFTLINE 76 MD — top-down view (X-Z plane, mid-height slice)\n"
        f"DIN-LEFT, outer 1000x1500 mm — swing axis @ X={SWING_AXIS_X:.0f}, Z={SWING_AXIS_Z:.0f} mm\n"
        "Per user spec D15 v2 (2026-05-11 #11): hinge axis is 12 mm beyond sash hinge-side edge AND 12 mm beyond frame indoor face."
    )
    ax.set_title(title, fontsize=10)
    fig.tight_layout()
    fig.savefig(OUT, dpi=110)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
