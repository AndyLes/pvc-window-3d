"""
Extract the FIVE VEKA SOFTLINE 76 MD gasket cross-section outlines from
the manufacturer's PDF (`C:/Users/andre/Downloads/veka 76 MD.pdf`).

Method
------
The PDF draws each gasket with THIN BLACK STROKES (width 0.57 or 0.74
pt) — separate from the heavy-stroke profile bodies (width 1.42 pt) and
the grey dimension lines. We:

  1. Render ONLY the thin black strokes onto a 300 DPI canvas (same
     crop as the heavy-stroke extraction so coordinates align).
  2. Run `cv2.findContours` (RETR_EXTERNAL) on the binarised raster.
  3. For each known gasket anchor (in profile-local mm), find the
     contour whose centroid is closest. Simplify to ~20 vertices via
     approxPolyDP (epsilon = 0.25 mm).
  4. Re-express the polygon in GASKET-LOCAL mm by subtracting the
     anchor point — so anchor sits at (0,0) and the bulb extends in
     +Y (outward from the host profile, into the sash↔frame gap).
  5. If a gasket has no detectable contour in the thin-strokes layer
     (e.g. the middle-frame MD seal, which is integrated into the
     frame profile's V-notch and not drawn separately in the PDF),
     fall back to a HAND-TRACED polygon (visually accurate, ~15-20
     verts).

Output
------
  - `src/window/profile-systems/veka-76-md.outlines.json` — adds
    `gasket_cross_sections_mm` block.
  - `src/window/profile-systems/veka-76-md.outlines.ts` — adds
    `GASKET_CS_*` polygon exports + `GASKET_CROSS_SECTIONS` map.
  - `scripts/veka-thin-strokes.png` — debug raster of the thin-strokes
    layer used for auto-detection.
  - `scripts/gasket-cross-sections-viz.png` — debug overlay of each
    extracted polygon, anchor point, and source (auto vs hand-traced).
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

import cv2
import fitz  # PyMuPDF
import numpy as np
from PIL import Image, ImageDraw


PDF_PATH = Path(r"C:/Users/andre/Downloads/veka 76 MD.pdf")
OUT_JSON = Path(__file__).parent.parent / "src/window/profile-systems/veka-76-md.outlines.json"
OUT_TS = OUT_JSON.with_suffix(".ts")
DEBUG_DIR = Path(__file__).parent

DPI = 300


# Anchors in profile-local mm (must agree with veka-76-md.outlines.ts).
# Per user spec 2026-05-12 #16: positions shifted/relocated.
ANCHORS = {
    "outer_frame": ("frame", (35.71, 46.33)),  # Anschlagdichtung (rain) — shifted (+2, -5)
    "middle_frame": ("frame", (15.0, 60.0)),    # Mitteldichtung MD — relocated to outdoor wall
    "outer_sash": ("sash", (16.0, 87.0)),       # outer sash (RED) — relocated to top edge
    "inner_sash": ("sash", (61.0, 5.21)),       # inner sash (BLUE) — relocated to indoor half (Z=78 world)
}

# Hand-traced fallback polygons (gasket-local mm, anchor at origin, bulb
# extends in +Y away from host profile, into the sash↔frame gap). Used
# when the PDF doesn't draw the gasket as a separate thin-stroke outline.
HAND_TRACED = {
    # Per user spec 2026-05-12 #16: middle/MD seal re-traced as a
    # FLAT-LIP + HOLLOW TUBE (was a teardrop). Anchor at (0,0); bulb
    # extends in +Y; tube outer R≈2.4, stem ≈1.0 wide × 1.4 tall.
    "middle_frame": [
        (-0.6,  0.0),
        (-1.3, -0.5),
        (-1.3, -1.4),
        (-0.6, -1.7),
        ( 0.6, -1.7),
        ( 1.3, -1.4),
        ( 1.3, -0.5),
        ( 0.6,  0.0),
        ( 0.5,  1.4),
        ( 2.4,  2.0),
        ( 2.7,  3.6),
        ( 2.0,  5.1),
        ( 0.0,  5.7),
        (-2.0,  5.1),
        (-2.7,  3.6),
        (-2.4,  2.0),
        (-0.5,  1.4),
        (-0.6,  0.0),
    ],
    # Per user spec 2026-05-12 #16: bead glazing seal re-traced as a
    # FLAT FIN against the IGU (was a teardrop). Anchor at (0,0);
    # fin extends in +Y; fin ≈ 5.6 mm wide × 1.6 mm tall.
    "glazing_bead": [
        (-0.5,  0.0),
        (-1.0, -0.5),
        (-1.0, -1.2),
        (-0.4, -1.5),
        ( 0.4, -1.5),
        ( 1.0, -1.2),
        ( 1.0, -0.5),
        ( 0.5,  0.0),
        ( 0.6,  1.0),
        ( 2.8,  1.3),
        ( 2.5,  2.4),
        ( 1.0,  2.6),
        (-1.0,  2.6),
        (-2.5,  2.4),
        (-2.8,  1.3),
        (-0.6,  1.0),
        (-0.5,  0.0),
    ],
}


def render_thin_strokes(pdf_path: Path):
    """Render thin BLACK strokes (gasket layer) onto an L-mode PIL image."""
    doc = fitz.open(pdf_path)
    page = doc[0]
    drws = page.get_drawings()

    heavy = [
        d for d in drws
        if d.get("type") == "s"
        and d.get("width") and round(d["width"], 2) == 1.42
        and d.get("color") == (0.0, 0.0, 0.0)
    ]
    x0 = y0 = math.inf
    x1 = y1 = -math.inf
    for d in heavy:
        r = d["rect"]
        x0 = min(x0, r.x0); y0 = min(y0, r.y0)
        x1 = max(x1, r.x1); y1 = max(y1, r.y1)
    margin_pt = 6.0
    x0 -= margin_pt; y0 -= margin_pt; x1 += margin_pt; y1 += margin_pt

    pt_to_px = DPI / 72.0
    width_px = int(round((x1 - x0) * pt_to_px))
    height_px = int(round((y1 - y0) * pt_to_px))

    img = Image.new("L", (width_px, height_px), 255)
    draw = ImageDraw.Draw(img)

    def to_px(pt):
        return ((pt.x - x0) * pt_to_px, (pt.y - y0) * pt_to_px)

    thin = [
        d for d in drws
        if d.get("type") == "s"
        and d.get("width") and round(d["width"], 2) in (0.57, 0.74)
        and d.get("color") == (0.0, 0.0, 0.0)
    ]
    for d in thin:
        w = d["width"]
        line_w = max(1, int(round(w * pt_to_px)))
        for it in d["items"]:
            kind = it[0]
            if kind == "l":
                p0, p1 = it[1], it[2]
                draw.line([to_px(p0), to_px(p1)], fill=0, width=line_w)
            elif kind == "c":
                p0, p1, p2, p3 = it[1], it[2], it[3], it[4]
                samples = 16
                pts = []
                for s in range(samples + 1):
                    t = s / samples; mt = 1 - t
                    x = mt**3*p0.x + 3*mt**2*t*p1.x + 3*mt*t**2*p2.x + t**3*p3.x
                    y = mt**3*p0.y + 3*mt**2*t*p1.y + 3*mt*t**2*p2.y + t**3*p3.y
                    pts.append(((x - x0) * pt_to_px, (y - y0) * pt_to_px))
                draw.line(pts, fill=0, width=line_w)
            elif kind == "re":
                r = it[1]
                draw.rectangle([to_px(fitz.Point(r.x0, r.y0)),
                                to_px(fitz.Point(r.x1, r.y1))],
                               outline=0, width=line_w)
    return img


def derive_profile_bboxes():
    """Recover FRAME / SASH bounding rects in raster pixels from the
    heavy-strokes PNG (same one extract-veka-outlines.py emits)."""
    heavy = np.array(Image.open(DEBUG_DIR / "veka-heavy-strokes.png").convert("L"))
    _, hbw = cv2.threshold(heavy, 200, 255, cv2.THRESH_BINARY_INV)
    h, w = hbw.shape
    flood = hbw.copy()
    cv2.floodFill(flood, np.zeros((h + 2, w + 2), np.uint8), (0, 0), 128)
    interior = (flood == 0).astype(np.uint8) * 255
    contours, _ = cv2.findContours(interior, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_TC89_L1)
    sized = sorted(
        ((cv2.contourArea(c), i, c) for i, c in enumerate(contours)),
        key=lambda t: -t[0],
    )
    big_two = sized[:2]
    big_two.sort(key=lambda t: cv2.boundingRect(t[2])[1])  # ascending y
    sash_c = big_two[0][2]
    frame_c = big_two[1][2]
    return cv2.boundingRect(frame_c), cv2.boundingRect(sash_c)


def main():
    img = render_thin_strokes(PDF_PATH)
    img.save(DEBUG_DIR / "veka-thin-strokes.png")
    print(f"wrote {DEBUG_DIR / 'veka-thin-strokes.png'}")

    arr = np.array(img)
    _, bw = cv2.threshold(arr, 200, 255, cv2.THRESH_BINARY_INV)
    contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_TC89_L1)
    print(f"thin-strokes contours: {len(contours)}")

    data = json.loads(OUT_JSON.read_text())
    mm_per_px = data["mm_per_px"]
    (fx, fy, fw, fh), (sx, sy, sw, sh) = derive_profile_bboxes()

    def raster_to_frame_mm(px, py):
        return ((px - fx) * mm_per_px, ((fy + fh) - py) * mm_per_px)

    def raster_to_sash_mm(px, py):
        return ((px - sx) * mm_per_px, ((sy + sh) - py) * mm_per_px)

    # Pre-compute each contour's centroid in BOTH frame-mm and sash-mm,
    # plus its simplified polygon (≤25 verts).
    eps_px = max(1.0, 0.25 / mm_per_px)
    candidates = []
    for c in contours:
        a = cv2.contourArea(c)
        if a < 1500 or a > 10000:
            continue  # skip IGU panes (huge) and noise (tiny)
        M = cv2.moments(c)
        if M["m00"] == 0:
            continue
        cx_px = M["m10"] / M["m00"]
        cy_px = M["m01"] / M["m00"]
        simplified = cv2.approxPolyDP(c, eps_px, True)
        verts_frame = [raster_to_frame_mm(p[0][0], p[0][1]) for p in simplified]
        verts_sash = [raster_to_sash_mm(p[0][0], p[0][1]) for p in simplified]
        candidates.append({
            "area": a,
            "centroid_frame": raster_to_frame_mm(cx_px, cy_px),
            "centroid_sash": raster_to_sash_mm(cx_px, cy_px),
            "verts_frame": verts_frame,
            "verts_sash": verts_sash,
        })
    print(f"candidate contours (1500 < area < 10000): {len(candidates)}")

    extracted = {}
    sources = {}
    used = set()
    for name, (host, anchor) in ANCHORS.items():
        cx_a, cy_a = anchor
        best = None
        best_d = math.inf
        for i, cand in enumerate(candidates):
            if i in used:
                continue
            if host == "frame":
                cx, cy = cand["centroid_frame"]
            else:
                cx, cy = cand["centroid_sash"]
            d = math.hypot(cx - cx_a, cy - cy_a)
            if d < best_d:
                best_d = d
                best = (i, cand)
        # Accept if centroid is within 18 mm of anchor (the bulb body
        # extends 4-8 mm from the dovetail base, and the PDF often
        # positions the gasket-symbol centroid offset from the anchor).
        # Hand-traced fallback is only used for gaskets where the PDF
        # doesn't draw a separate symbol (middle-frame / glazing-bead).
        if best is not None and best_d < 18.0 and name not in HAND_TRACED:
            i, cand = best
            used.add(i)
            verts = cand["verts_frame"] if host == "frame" else cand["verts_sash"]
            # Convention: gasket-local +Y must point OUTWARD from the
            # host profile (into the sash↔frame gap or against IGU).
            # For FRAME gaskets, profile-local +Y already points toward
            # the sash (away from frame body), so no flip needed. For
            # SASH gaskets, profile-local +Y points toward IGU (INTO
            # the sash); we negate Y so +Y_local points away from sash.
            sign_y = 1.0 if host == "frame" else -1.0
            # Re-centre on the polygon's BBOX (X-axis only) — the
            # symmetry axis of every gasket cross-section is the radial
            # line through its dovetail anchor and bulb tip. The PDF's
            # gasket symbols are drawn at arbitrary in-plane positions
            # near (but not exactly at) the anchor, so re-centring on
            # the polygon's own X-bbox-centre gives the geometrically
            # correct gasket-local origin. Y origin is the dovetail-
            # base (lowest Y vertex), so the gasket grows in +Y from 0.
            xs = [v[0] for v in verts]
            ys = [v[1] for v in verts]
            cx_poly = (min(xs) + max(xs)) / 2.0
            # Y origin: pick whichever of (max, min) is on the dovetail
            # side. Dovetail side = the side closest to host anchor.
            #   For frame gaskets (+Y outward), dovetail is at MIN Y of
            #   polygon (closest to rebate floor); bulb sits at MAX Y.
            #   For sash gaskets (after sign_y flip), dovetail is at
            #   MAX Y (closest to outer perim wall before flip); we
            #   want gasket-local dovetail at y=0 and bulb in +Y.
            if sign_y > 0:
                y_origin = min(ys)
            else:
                y_origin = max(ys)
            local = [
                (round(v[0] - cx_poly, 3), round(sign_y * (v[1] - y_origin), 3))
                for v in verts
            ]
            # Drop final closing vertex if duplicated.
            if local[-1] == local[0]:
                local = local[:-1]
            # If sash (negated Y), reverse vertex order to preserve CCW.
            if sign_y < 0:
                local = local[::-1]
            # Add explicit closing vertex.
            local.append(local[0])
            extracted[name] = local
            sources[name] = (
                f"auto (PDF, anchor centroid dist {best_d:.2f} mm, "
                f"X-recentred, {len(local)-1} verts)"
            )
            print(f"  {name:14s}: AUTO {len(local)-1} verts, centroid dist {best_d:.2f} mm")
        else:
            # Hand-traced fallback.
            if name in HAND_TRACED:
                extracted[name] = list(HAND_TRACED[name])
                sources[name] = f"hand-traced fallback ({len(HAND_TRACED[name])-1} verts)"
                print(f"  {name:14s}: HAND-TRACED ({len(HAND_TRACED[name])-1} verts)")
            else:
                # Generic teardrop fallback as last resort.
                fallback = [
                    (-0.6, 0.0), (-1.3, -0.6), (-1.3, -1.4), (0.0, -1.7),
                    (1.3, -1.4), (1.3, -0.6), (0.6, 0.0),
                    (1.8, 1.5), (2.4, 3.0), (1.8, 4.5), (0.0, 5.0),
                    (-1.8, 4.5), (-2.4, 3.0), (-1.8, 1.5), (-0.6, 0.0),
                ]
                extracted[name] = fallback
                sources[name] = "GENERIC FALLBACK"
                print(f"  {name:14s}: GENERIC FALLBACK ({len(fallback)-1} verts)")

    # Glazing bead — hand-traced (PDF doesn't show it; sits on bead groove).
    extracted["glazing_bead"] = list(HAND_TRACED["glazing_bead"])
    sources["glazing_bead"] = f"hand-traced ({len(HAND_TRACED['glazing_bead'])-1} verts)"
    print(f"  {'glazing_bead':14s}: HAND-TRACED ({len(HAND_TRACED['glazing_bead'])-1} verts)")

    # ---- Visualization ----------------------------------------------------
    try:
        import matplotlib.pyplot as plt
        fig, ax = plt.subplots(figsize=(10, 10))
        ax.set_aspect("equal")
        colors = {
            "outer_frame": "#2eaa3e",
            "middle_frame": "#1f8030",
            "outer_sash": "#d8242c",
            "inner_sash": "#1f5fff",
            "glazing_bead": "#ff8a1f",
        }
        # Layout the 5 cross-sections in a row, each translated by 12mm
        # horizontally so they don't overlap.
        for i, (name, poly) in enumerate(extracted.items()):
            ox = i * 14
            xs = [p[0] + ox for p in poly]
            ys = [p[1] for p in poly]
            ax.fill(xs, ys, alpha=0.4, color=colors.get(name, "grey"),
                    label=f"{name} ({len(poly) - 1} verts) — {sources[name]}")
            ax.plot(xs, ys, color="black", linewidth=0.8)
            ax.plot(ox, 0, marker="x", color="black")  # anchor
            ax.text(ox, -3.5, name, ha="center", fontsize=8)
        ax.legend(loc="lower right", fontsize=7)
        ax.grid(True, alpha=0.3)
        ax.set_title("VEKA 76 MD — gasket cross-sections (gasket-local mm, anchor=X)")
        ax.set_xlabel("X (mm, perpendicular to bar)")
        ax.set_ylabel("Y (mm, outward from host profile)")
        fig.tight_layout()
        viz_path = DEBUG_DIR / "gasket-cross-sections-viz.png"
        fig.savefig(viz_path, dpi=120)
        plt.close(fig)
        print(f"wrote {viz_path}")
    except ImportError:
        print("matplotlib not available; skipped viz")

    # ---- Write back ------------------------------------------------------
    data["gasket_cross_sections_mm"] = {
        k: [list(p) for p in v] for k, v in extracted.items()
    }
    OUT_JSON.write_text(json.dumps(data, indent=2))
    print(f"updated {OUT_JSON}")

    ts_text = OUT_TS.read_text(encoding="utf-8")
    marker = "\n// --- Gasket cross-sections"
    if marker in ts_text:
        ts_text = ts_text.split(marker)[0].rstrip() + "\n"

    def emit_pts(pts):
        return "[" + ",".join(f"[{p[0]:.3f},{p[1]:.3f}]" for p in pts) + "]"

    lines = [
        "",
        marker.strip("\n"),
        "// Each polygon is in GASKET-LOCAL mm with the dovetail anchor at",
        "// (0, 0) and the bulb extending in +Y (outward from the host",
        "// profile, into the sash-frame gap). Polygons are CLOSED (last",
        "// vertex equals first). See scripts/extract-gasket-cross-sections.py.",
    ]
    for name in ["outer_frame", "middle_frame", "outer_sash", "inner_sash", "glazing_bead"]:
        poly = extracted[name]
        lines.append(
            f"/** {name} ({len(poly) - 1} verts, {sources[name]}). */"
        )
        lines.append(
            f"export const GASKET_CS_{name.upper()}: readonly Pt[] = {emit_pts(poly)} as const;"
        )
    lines.append("")
    lines.append(
        "/** All five VEKA 76 MD gasket cross-sections keyed by gasket id. */"
    )
    lines.append("export const GASKET_CROSS_SECTIONS: Readonly<Record<")
    lines.append("  'outer_frame' | 'middle_frame' | 'outer_sash' | 'inner_sash' | 'glazing_bead',")
    lines.append("  readonly Pt[]")
    lines.append(">> = {")
    for name in ["outer_frame", "middle_frame", "outer_sash", "inner_sash", "glazing_bead"]:
        lines.append(f"  {name}: GASKET_CS_{name.upper()},")
    lines.append("} as const;")
    ts_text = ts_text.rstrip() + "\n\n" + "\n".join(lines) + "\n"
    OUT_TS.write_text(ts_text, encoding="utf-8")
    print(f"updated {OUT_TS}")


if __name__ == "__main__":
    main()
