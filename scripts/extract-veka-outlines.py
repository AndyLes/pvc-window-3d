"""
Extract VEKA SOFTLINE 76 MD profile outlines from the manufacturer's PDF.

Source: C:/Users/andre/Downloads/veka 76 MD.pdf

Strategy
--------
1. Re-render the PDF page including ONLY the heavy black outline strokes
   (filtering out grey dimension lines, hatching, text annotations).
2. Run cv2.findContours on the binarised raster — the algorithm returns
   the closed silhouettes of each profile in the section drawing as
   ordered polylines.
3. The two largest contours are the FRAME (lower) and SASH (upper)
   profile cross-sections; the two next-biggest "child" contours
   (per RETR_CCOMP hierarchy) are their CENTRAL REINFORCEMENT CHAMBERS.
4. Calibrate scale using the frame depth (76 mm = horizontal bbox of
   the frame contour). This matches the manufacturer-spec depth.
5. Convert each contour from raster pixels to profile-local mm with the
   convention used elsewhere in the codebase:
     +X  =  depth toward indoors
     +Y  =  radial / face direction
   Origin = outdoor-outer corner of the profile.

Output
------
src/window/profile-systems/veka-76-md.outlines.json — frame_outline_mm,
frame_chambers_mm, sash_outline_mm, sash_chambers_mm, bead_outline_mm
(bead derived from a small contour adjacent to the sash rebate).
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

# Force UTF-8 output so the f-strings with arrows print on Windows.
sys.stdout.reconfigure(encoding="utf-8")

import cv2
import fitz  # PyMuPDF
import numpy as np
from PIL import Image, ImageDraw


PDF_PATH = Path(r"C:/Users/andre/Downloads/veka 76 MD.pdf")
OUT_PATH = Path(__file__).parent.parent / "src/window/profile-systems/veka-76-md.outlines.json"
DEBUG_DIR = Path(__file__).parent

DPI = 300


def render_heavy_strokes_to_image(pdf_path: Path):
    doc = fitz.open(pdf_path)
    page = doc[0]
    drws = page.get_drawings()

    keep = []
    for d in drws:
        if d.get("type") != "s":
            continue
        w = d.get("width")
        c = d.get("color")
        if w is None or round(w, 2) != 1.42:
            continue
        if c is None or c != (0.0, 0.0, 0.0):
            continue
        keep.append(d)

    x0 = y0 = math.inf
    x1 = y1 = -math.inf
    for d in keep:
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
    line_w = max(1, int(round(1.42 * pt_to_px)))

    def to_px(pt):
        return ((pt.x - x0) * pt_to_px, (pt.y - y0) * pt_to_px)

    for d in keep:
        for it in d["items"]:
            kind = it[0]
            if kind == "l":
                p0, p1 = it[1], it[2]
                draw.line([to_px(p0), to_px(p1)], fill=0, width=line_w)
            elif kind == "c":
                p0, p1, p2, p3 = it[1], it[2], it[3], it[4]
                samples = 12
                pts = []
                for s in range(samples + 1):
                    t = s / samples; mt = 1 - t
                    x = mt**3*p0.x + 3*mt**2*t*p1.x + 3*mt*t**2*p2.x + t**3*p3.x
                    y = mt**3*p0.y + 3*mt**2*t*p1.y + 3*mt*t**2*p2.y + t**3*p3.y
                    pts.append(((x - x0) * pt_to_px, (y - y0) * pt_to_px))
                draw.line(pts, fill=0, width=line_w)
            elif kind == "re":
                r = it[1]
                draw.rectangle([to_px(fitz.Point(r.x0, r.y0)), to_px(fitz.Point(r.x1, r.y1))], outline=0, width=line_w)

    return img


def find_contours_with_hierarchy(img: Image.Image):
    arr = np.array(img)
    _, bw = cv2.threshold(arr, 200, 255, cv2.THRESH_BINARY_INV)
    kernel = np.ones((2, 2), np.uint8)
    bw = cv2.dilate(bw, kernel, iterations=1)
    h, w = bw.shape
    flood = bw.copy()
    cv2.floodFill(flood, np.zeros((h + 2, w + 2), np.uint8), (0, 0), 128)
    interior = (flood == 0).astype(np.uint8) * 255
    contours, hierarchy = cv2.findContours(interior, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_TC89_L1)
    return contours, hierarchy[0] if hierarchy is not None else []


def simplify_contour(c, epsilon_px: float):
    return cv2.approxPolyDP(c, epsilon_px, True)


def contour_to_mm(simplified, image_origin_px, mm_per_px, *, flip_x=False, flip_y=False, swap_xy=False):
    out = []
    ox, oy = image_origin_px
    for pt in simplified:
        px, py = pt[0]
        x_mm = (px - ox) * mm_per_px
        y_mm = (py - oy) * mm_per_px
        if flip_x: x_mm = -x_mm
        if flip_y: y_mm = -y_mm
        if swap_xy: x_mm, y_mm = y_mm, x_mm
        out.append((round(x_mm, 2), round(y_mm, 2)))
    return out


def main():
    img = render_heavy_strokes_to_image(PDF_PATH)
    img.save(DEBUG_DIR / "veka-heavy-strokes.png")

    contours, hierarchy = find_contours_with_hierarchy(img)
    print(f"contours: {len(contours)}")

    sized = sorted(((cv2.contourArea(c), i, c) for i, c in enumerate(contours)), reverse=True)
    print("=== top 10 contours ===")
    for area, idx, c in sized[:10]:
        x, y, w, h = cv2.boundingRect(c)
        parent = hierarchy[idx][3] if len(hierarchy) else -1
        print(f"  idx={idx} area={area:8.0f} x={x:4d} y={y:4d} w={w:4d} h={h:4d} parent={parent}")

    if len(sized) < 2:
        raise SystemExit("Could not find both frame and sash contours")

    # Two largest contours are FRAME and SASH.
    big_two = sized[:2]
    big_two.sort(key=lambda t: cv2.boundingRect(t[2])[1])  # ascending y → top first
    sash_t = big_two[0]
    frame_t = big_two[1]
    sash_idx = sash_t[1]; sash_c = sash_t[2]
    frame_idx = frame_t[1]; frame_c = frame_t[2]
    sx, sy, sw, sh = cv2.boundingRect(sash_c)
    fx, fy, fw, fh = cv2.boundingRect(frame_c)
    print(f"\nFrame (lower): area={frame_t[0]:.0f} bbox x={fx} y={fy} w={fw} h={fh}")
    print(f"Sash  (upper): area={sash_t[0]:.0f} bbox x={sx} y={sy} w={sw} h={sh}")

    # Calibrate scale: depth = 76 mm = horizontal extent of the FRAME
    # contour. (Sash horizontal extent matches; in the PDF section view
    # depth runs horizontally, and the 76 mm dimension callout at the
    # bottom of the page agrees.)
    mm_per_px = 76.0 / fw
    print(f"\nscale: mm_per_px = {mm_per_px:.4f}  (76 mm / {fw} px)")
    print(f"Frame mm: {fw*mm_per_px:.1f} x {fh*mm_per_px:.1f}")
    print(f"Sash  mm: {sw*mm_per_px:.1f} x {sh*mm_per_px:.1f}")

    # Simplification tolerance: 0.4 mm
    epsilon_px = max(1.0, 0.4 / mm_per_px)
    print(f"simplification eps: {epsilon_px:.2f} px = 0.4 mm")

    # ---- FRAME --------------------------------------------------------
    # Profile-local convention: +X = depth (indoors), +Y = radial face.
    # Frame outdoor-outer corner = the BOTTOM-LEFT of its bbox in the
    # raster (image x increases right, y increases down).
    # We map: profile_x = (img_x - fx) * mm_per_px (depth, indoors right)
    #        profile_y = (img_y_bottom - img_y) * mm_per_px (radial up)
    # Where img_y_bottom = fy + fh.
    frame_simplified = simplify_contour(frame_c, epsilon_px)
    frame_local = contour_to_mm(
        frame_simplified,
        image_origin_px=(fx, fy + fh),
        mm_per_px=mm_per_px,
        flip_y=True,
    )

    # ---- SASH ---------------------------------------------------------
    # PDF orientation (this is a SILL section): the SASH silhouette sits
    # ABOVE the frame. The SASH's OUTER PERIMETER WALL (the side that
    # mates against the frame's gaskets / sits in the frame rebate) is
    # the BOTTOM edge of the sash silhouette in the image, and the
    # SASH's IGU-rebate / inner side is the TOP edge of the sash bbox.
    #
    # CONVENTION (2026-05-11 #11, replaces D20 #10):
    #   sash data y=0  = OUTER PERIMETER (= frame-facing side of the sash
    #                                       bar)
    #   sash data y=Si = IGU/REBATE SIDE (= window-center-facing side
    #                                       where the bead snaps in)
    # This mirrors the FRAME convention (y=0 = outer perimeter), so
    # `Sash.tsx`'s matrices (origin at world Y = -SH/2 with profile +Y
    # axis pointing toward window center) place the OUTER perim of each
    # sash bar at the OUTER edge of the sash rectangle. The bead, IGU,
    # and frame's middle gasket all then land on the correct sides.
    #
    # In the raster: image_y INCREASES downward, sash bbox-top at
    # image_y=sy is the IGU-rebate side (= OUR y=Si), and sash bbox-
    # bottom at image_y=sy+sh is the OUTER PERIMETER (= OUR y=0). So
    # we use `image_origin_px=(sx, sy + sh)` + `flip_y=True` — SAME as
    # the frame extraction. This is the OPPOSITE of the D20 #10 attempt,
    # which (correctly) produced y=0=IGU but downstream `Sash.tsx`
    # placed THAT side at the OUTER perim, rotating the sash 180°. The
    # right fix is at the DATA level: keep y=0 = outer perim, like the
    # frame, so all consumer code stays consistent.
    sash_simplified = simplify_contour(sash_c, epsilon_px)
    sash_local = contour_to_mm(
        sash_simplified,
        image_origin_px=(sx, sy + sh),
        mm_per_px=mm_per_px,
        flip_y=True,
    )

    # ---- FRAME chambers (children of the frame contour) ----------------
    frame_chambers_local = []
    for area, idx, c in sized[2:]:
        if hierarchy[idx][3] == frame_idx:
            if area * mm_per_px * mm_per_px < 8:
                continue  # below 8 mm² — skip render-scale noise
            cs = simplify_contour(c, epsilon_px)
            frame_chambers_local.append(
                contour_to_mm(cs, (fx, fy + fh), mm_per_px, flip_y=True)
            )

    sash_chambers_local = []
    for area, idx, c in sized[2:]:
        if hierarchy[idx][3] == sash_idx:
            if area * mm_per_px * mm_per_px < 8:
                continue
            cs = simplify_contour(c, epsilon_px)
            # SASH CHAMBERS: same convention as the sash outline (2026-05-
            # 11 #11): origin at bbox-bottom-left, flip_y=True, so y=0
            # lands at the OUTER PERIMETER (frame-facing side) consistent
            # with the FRAME extraction.
            sash_chambers_local.append(
                contour_to_mm(cs, (sx, sy + sh), mm_per_px, flip_y=True)
            )

    # ---- Bead --------------------------------------------------------
    # Look for the small contour (~120-400 px area) that sits OUTSIDE
    # the sash and frame contours, near the sash. The bead is a snap-in
    # piece in the rebate, drawn as a separate small profile in the PDF.
    bead_local = None
    for area, idx, c in sized:
        if idx in (sash_idx, frame_idx):
            continue
        if hierarchy[idx][3] != -1:
            # Only top-level contours
            continue
        x, y, w, h = cv2.boundingRect(c)
        wmm = w * mm_per_px; hmm = h * mm_per_px
        # Bead is roughly 12-20 mm depth × 18-30 mm face
        if 8 < wmm < 22 and 14 < hmm < 35:
            cs = simplify_contour(c, epsilon_px)
            bead_local = contour_to_mm(cs, (x, y + h), mm_per_px, flip_y=True)
            print(f"\nBead: w={wmm:.1f}mm h={hmm:.1f}mm verts={len(bead_local)}")
            break

    print(f"\nFrame outline verts: {len(frame_local)}")
    print(f"Frame chambers: {len(frame_chambers_local)} (sizes: {[len(c) for c in frame_chambers_local]})")
    print(f"Sash outline verts: {len(sash_local)}")
    print(f"Sash chambers: {len(sash_chambers_local)} (sizes: {[len(c) for c in sash_chambers_local]})")

    # --- Frame gasket dovetail detection -------------------------------
    # The VEKA 76 MD frame carries TWO gaskets in dovetail grooves on its
    # sash-rebate wall:
    #   1. OUTER (rain) seal (Anschlagdichtung) — at the outdoor end of
    #      the rebate floor; rises perpendicular to the floor.
    #   2. MIDDLE (MD) seal (Mitteldichtung) — at the indoor end of the
    #      rebate floor; smaller rise.
    #
    # The rebate floor sits at y ≈ 38..43 mm in profile-local coords.
    # Each dovetail is visible as a LOCAL Y-MAXIMUM cluster on the
    # rebate-floor wall, with the gasket bulb mounting on top of the
    # raised tab. We find them by scanning the outline for vertices
    # whose local Y is a local maximum and exceeds the rebate-floor
    # baseline by at least 1 mm (the tab rise). This is robust to the
    # 0.4 mm contour-trace simplification jitter.
    rebate_floor_baseline = 43.0   # rebate floor average y (per PDF inspection)
    rebate_y_max = 55.0            # above = sash-side wall, irrelevant
    rebate_x_min = 16.0            # below = outdoor end / inner-lip, irrelevant
    rebate_x_max = 75.0            # above = indoor face strip
    # Scan for clusters of ABOVE-baseline rises in the [x_min, x_max] window.
    candidate_peaks = []  # list of (x_center, y_peak)
    in_peak = False
    peak_xs = []
    peak_ys = []
    for x, y in frame_local:
        if (rebate_x_min < x < rebate_x_max
                and rebate_floor_baseline < y < rebate_y_max):
            in_peak = True
            peak_xs.append(x)
            peak_ys.append(y)
        else:
            if in_peak and len(peak_xs) >= 1:
                cx = sum(peak_xs) / len(peak_xs)
                cy = max(peak_ys)
                candidate_peaks.append((round(cx, 2), round(cy, 2)))
            in_peak = False
            peak_xs = []
            peak_ys = []
    if in_peak and len(peak_xs) >= 1:
        candidate_peaks.append((
            round(sum(peak_xs) / len(peak_xs), 2),
            round(max(peak_ys), 2),
        ))
    # Detection corrected (2026-05-11 #11) per user feedback: the previous
    # logic picked the indoor-edge peak at x≈65.6/y≈45.6 as the "middle"
    # gasket — that's wrong. That feature is the indoor lip / corner notch,
    # NOT the MD (Mittel-Dichtung) gasket dovetail. The actual MD gasket
    # sits in the MIDDLE of the rebate floor (the user specified profile-X
    # ≈ 35-45 mm zone — i.e. mid-depth of the 76 mm profile).
    #
    # Looking at the candidate peaks for the VEKA 76 MD outline:
    #   (73.09, 45.46) — indoor-corner peak (NOT a gasket)
    #   (65.56, 45.63) — also indoor-edge feature (NOT a gasket; was wrong)
    #   (35.63, 44.43) — V-notch peak in the MIDDLE of the rebate floor
    #                    (= MD dovetail, anchors the Mitteldichtung)
    #   (33.71, 51.33) — peak of the sloped tab (= OUTER dovetail / rain
    #                    seal, anchors the Anschlagdichtung)
    #
    # Strategy: pick the two REBATE peaks. The OUTER one is the highest
    # peak with x in [16, 50] (rebate window, outer half). The MIDDLE is
    # the next-highest peak with x in [16, 50] (still rebate window, but
    # excluding indoor-corner / indoor-edge features above x=50).
    REAL_DOVETAIL_MIN_RISE = 1.0  # mm above baseline
    REBATE_X_OUTER_HALF_MIN = 16.0
    REBATE_X_MIDDLE_HALF_MAX = 50.0  # exclude indoor lip/corner features
    rebate_dovetails = sorted(
        [
            (cx, cy)
            for (cx, cy) in candidate_peaks
            if cy - rebate_floor_baseline >= REAL_DOVETAIL_MIN_RISE
            and REBATE_X_OUTER_HALF_MIN < cx < REBATE_X_MIDDLE_HALF_MAX
        ],
        key=lambda p: -p[1],  # tallest peak first
    )
    if len(rebate_dovetails) >= 2:
        # Two distinct dovetails in the rebate window. Outer = the taller
        # peak (sloped tab); middle = the shorter peak (V-notch in middle).
        a, b = rebate_dovetails[0], rebate_dovetails[1]
        # OUTER = the one with the bigger Y (higher tab)
        if a[1] >= b[1]:
            gasket_outer = {"x": a[0], "y": a[1]}
            gasket_middle = {"x": b[0], "y": b[1]}
        else:
            gasket_outer = {"x": b[0], "y": b[1]}
            gasket_middle = {"x": a[0], "y": a[1]}
    elif len(rebate_dovetails) == 1:
        # Only one peak found — use it as outer, hardcode middle from PDF.
        gasket_outer = {"x": rebate_dovetails[0][0], "y": rebate_dovetails[0][1]}
        gasket_middle = {"x": 35.6, "y": 44.4}  # hand-traced middle V-notch
    else:
        # Full fallback: hand-coded approximate positions per PDF inspection.
        gasket_outer = {"x": 33.7, "y": 51.3}
        gasket_middle = {"x": 35.6, "y": 44.4}
    print(f"\nFRAME gasket dovetails (auto-detected from outline):")
    print(f"  outer (rain)  : x={gasket_outer['x']:.2f} mm, y={gasket_outer['y']:.2f} mm")
    print(f"  middle (MD)   : x={gasket_middle['x']:.2f} mm, y={gasket_middle['y']:.2f} mm")
    print(f"  candidate peaks found: {candidate_peaks}")

    # --- SASH gasket dovetail detection ---------------------------------
    # The VEKA 76 MD SASH carries TWO gaskets in dovetail grooves on its
    # OUTER PERIMETER WALL:
    #   1. INNER (Innendichtung) - already documented; sits in a V-notch
    #      on the outer perim wall near the INDOOR end (peak at high X
    #      with low Y). Auto-detected as the deepest local-y MIN cluster
    #      with x > 50.
    #   2. OUTER (Aussendichtung) - per user spec 2026-05-12 #14;
    #      sits in a V-notch on the outer perim wall near the OUTDOOR
    #      end (peak at low X with low Y on the perim-step wall).
    #      Auto-detected as a local-y MIN cluster with x in [3, 25] on
    #      the outer-perim step wall.
    #
    # Detection strategy: scan the sash outline for vertices that form a
    # V-notch — i.e. a local Y-MINIMUM (dip downward) bounded by higher-Y
    # neighbours on both sides. We look for two such notches:
    #   - INNER seal: x in [50, 76]; expected dip to y ~ 6 mm
    #   - OUTER seal: x in [3, 25];  expected dip to y ~ 28-29 mm
    # Detection: walk the outline looking for a "V-notch peak" — a vertex
    # whose Y is GREATER than at least one neighbour AND less than another
    # neighbour at sufficient distance, in a way that signals the deepest
    # tip of an inward-dipping dovetail. We use a windowed approach: for
    # each vertex compare against neighbours +/- k positions away, and
    # require the candidate to be the LOCAL MAX-Y in a small neighbourhood
    # AND fall on the dovetail trapezoid wall (its X is between its two
    # k-distant neighbours' X values within the candidate window).
    #
    # For the SASH dovetails specifically, the V-notch peak is the
    # vertex that has STRICTLY GREATER Y than 2-vertex neighbours on
    # both sides (the dovetail trapezoid's "apex" sticks INTO the body
    # the furthest in the +Y direction relative to its neighbours).
    #
    # Inner seal V-notch (per existing canonical anchor):
    #   peak = (67.37, 6.21) — deepest IN the body (highest Y) of a
    #   trapezoid bounded by [62.11,3.54] and [64.7,9.92].
    # Outer seal V-notch (new for 2026-05-12 #14):
    #   peak = (11.9, 28.47) — deepest IN the body of a trapezoid
    #   bounded by [2.5,30.37] and [12.94,30.37].
    #
    # Wait — re-examining: the "dovetail PEAK" actually corresponds to
    # the OUTLINE vertex that pokes the FURTHEST into the body. For the
    # inner seal, the peak (67.37, 6.21) is the vertex with the LARGEST
    # X, not necessarily extreme Y. The trapezoid sides converge from
    # the outer perim at high X going INWARD (lower X) into the body
    # then the apex is at (67.37, 6.21). Detection: look for a vertex
    # whose X is a local MAX in the [50, 76] window with low Y.
    sash_inner_dovetail = None
    sash_outer_dovetail = None
    n = len(sash_local)
    for i in range(n):
        x_prev, y_prev = sash_local[(i - 1) % n]
        x_curr, y_curr = sash_local[i]
        x_next, y_next = sash_local[(i + 1) % n]
        # INNER seal candidate: in window, X is local-MAX (apex sticking
        # OUT toward indoor)
        if 50 < x_curr < 76 and 0 < y_curr < 12:
            if x_curr > x_prev + 0.3 and x_curr > x_next + 0.3:
                if sash_inner_dovetail is None or x_curr > sash_inner_dovetail[0]:
                    sash_inner_dovetail = (round(x_curr, 2), round(y_curr, 2))
        # OUTER seal candidate: in window, Y is local-MIN (apex dipping
        # OUT toward outer perim — opposite-direction dovetail vs inner)
        if 3 < x_curr < 25 and 20 < y_curr < 35:
            if y_curr < y_prev - 0.3 and y_curr < y_next - 0.3:
                if sash_outer_dovetail is None or y_curr < sash_outer_dovetail[1]:
                    sash_outer_dovetail = (round(x_curr, 2), round(y_curr, 2))

    # Fallbacks if auto-detect fails — hand-traced from PDF:
    if sash_inner_dovetail is None:
        sash_inner_dovetail = (67.37, 6.21)
    if sash_outer_dovetail is None:
        # Hand-placed from the PDF's red-marker position on the sash's
        # outdoor-facing perimeter step. The sash perimeter step at low
        # X (outdoor end) is at y ~ 28-30 mm; the V-notch peak is the
        # deepest point of that step.
        sash_outer_dovetail = (11.9, 28.47)

    sash_gasket_inner = {"x": sash_inner_dovetail[0], "y": sash_inner_dovetail[1]}
    sash_gasket_outer = {"x": sash_outer_dovetail[0], "y": sash_outer_dovetail[1]}
    print(f"\nSASH gasket dovetails (auto-detected from outline):")
    print(f"  inner seal    : x={sash_gasket_inner['x']:.2f} mm, y={sash_gasket_inner['y']:.2f} mm")
    print(f"  outer seal    : x={sash_gasket_outer['x']:.2f} mm, y={sash_gasket_outer['y']:.2f} mm")

    out = {
        "source_pdf": str(PDF_PATH),
        "extraction_method": "raster contour trace at 300 DPI of heavy-black strokes; calibrated to 76 mm depth",
        "mm_per_px": mm_per_px,
        "frame_outline_mm": [list(p) for p in frame_local],
        "frame_chambers_mm": [[list(p) for p in c] for c in frame_chambers_local],
        "sash_outline_mm": [list(p) for p in sash_local],
        "sash_chambers_mm": [[list(p) for p in c] for c in sash_chambers_local],
        "bead_outline_mm": [list(p) for p in bead_local] if bead_local else None,
        "frame_gasket_outer_mm": gasket_outer,
        "frame_gasket_middle_mm": gasket_middle,
        "sash_gasket_inner_mm": sash_gasket_inner,
        "sash_gasket_outer_mm": sash_gasket_outer,
        "notes": (
            "Profile-local frame: +X = depth toward indoors, +Y = radial / face. "
            "Origin at outdoor-outer corner. Coordinates in mm. "
            "Each polyline is closed: the last vertex equals the first. "
            "Chambers are listed as separate inner-hole polylines. "
            "FRAME and SASH share the same Y convention (y=0 = OUTER PERIMETER, "
            "y=Si = sash-rebate / IGU side) — see SASH extraction comment."
        ),
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(out, indent=2))
    print(f"\nwrote {OUT_PATH}")

    # Also emit a TypeScript companion module — the project's tsconfig does
    # not enable resolveJsonModule, so we generate a typed re-export.
    ts_path = OUT_PATH.with_suffix(".ts")

    def emit_pts(pts):
        return "[" + ",".join(f"[{p[0]},{p[1]}]" for p in pts) + "]"

    lines = [
        "/**",
        " * VEKA SOFTLINE 76 MD profile outlines.",
        " *",
        " * AUTO-GENERATED by scripts/extract-veka-outlines.py.",
        " * Do NOT hand-edit; re-run the script when the source PDF changes.",
        " *",
        f" * Source PDF: {out['source_pdf']}",
        f" * Method:     {out['extraction_method']}",
        f" * Scale:      {out['mm_per_px']:.5f} mm/px",
        " *",
        " * Coordinates: profile-local mm. +X = depth toward indoors,",
        " * +Y = radial / face direction. Origin at outdoor-outer corner.",
        " * Each polyline is closed (last vertex == first).",
        " */",
        "",
        "export type Pt = readonly [number, number];",
        "",
        f"/** Frame outline ({len(out['frame_outline_mm'])} verts). */",
        f"export const FRAME_OUTLINE: readonly Pt[] = {emit_pts(out['frame_outline_mm'])} as const;",
        "",
        f"/** Frame chambers ({len(out['frame_chambers_mm'])} chambers). */",
        "export const FRAME_CHAMBERS: readonly (readonly Pt[])[] = [",
    ]
    for c in out["frame_chambers_mm"]:
        lines.append(f"  {emit_pts(c)},")
    lines.append("] as const;")
    lines.append("")
    lines.append(f"/** Sash outline ({len(out['sash_outline_mm'])} verts). */")
    lines.append(f"export const SASH_OUTLINE: readonly Pt[] = {emit_pts(out['sash_outline_mm'])} as const;")
    lines.append("")
    lines.append(f"/** Sash chambers ({len(out['sash_chambers_mm'])} chambers). */")
    lines.append("export const SASH_CHAMBERS: readonly (readonly Pt[])[] = [")
    for c in out["sash_chambers_mm"]:
        lines.append(f"  {emit_pts(c)},")
    lines.append("] as const;")
    lines.append("")
    if out.get("bead_outline_mm"):
        lines.append(f"/** Bead outline ({len(out['bead_outline_mm'])} verts). */")
        lines.append(f"export const BEAD_OUTLINE: readonly Pt[] = {emit_pts(out['bead_outline_mm'])} as const;")
    lines.append("")
    lines.append(
        f"/** Frame OUTER (rain) gasket dovetail position — profile-local mm. */"
    )
    lines.append(
        f"export const FRAME_GASKET_OUTER: {{ readonly x: number; readonly y: number }} = "
        f"{{ x: {gasket_outer['x']}, y: {gasket_outer['y']} }} as const;"
    )
    lines.append(
        f"/** Frame MIDDLE (MD) gasket dovetail position — profile-local mm. */"
    )
    lines.append(
        f"export const FRAME_GASKET_MIDDLE: {{ readonly x: number; readonly y: number }} = "
        f"{{ x: {gasket_middle['x']}, y: {gasket_middle['y']} }} as const;"
    )
    lines.append(
        "/**\n"
        " * Sash INNER seal dovetail position — profile-local mm. The third gasket\n"
        " * of the MD variant lives on the SASH (not the frame), in a V-notch on\n"
        " * the sash perimeter wall near the INDOOR end. The bulb extends OUTWARD\n"
        " * (toward the sash-frame gap, in the -Y direction) and compresses against\n"
        " * the FRAME indoor lip when the window is closed.\n"
        " *\n"
        " * Anchor coordinate is the V-notch peak read from the SASH_OUTLINE\n"
        " * traced from the PDF — between the sash outline vertices [62.11,3.54],\n"
        " * [63.23,1.38], [64.35,1.47], [67.37,6.21], [64.7,9.92] which form the\n"
        " * dovetail trapezoid.\n"
        " */"
    )
    lines.append(
        f"export const SASH_GASKET_INNER: {{ readonly x: number; readonly y: number }} = "
        f"{{ x: {sash_gasket_inner['x']}, y: {sash_gasket_inner['y']} }} as const;"
    )
    lines.append(
        "/**\n"
        " * Sash OUTER seal dovetail position — profile-local mm. The RED gasket\n"
        " * (per user 2026-05-12 #14) anchored on the SASH at the OUTDOOR end of\n"
        " * the outer-perimeter step wall. Sits in a V-notch dip on the perim-step\n"
        " * face. The bulb extends OUTWARD (-Y direction in profile-local) and\n"
        " * compresses against the FRAME's outer rebate wall when the window is\n"
        " * closed, forming the OUTER seal line of the triple-seal arrangement.\n"
        " *\n"
        " * Anchor is auto-detected as a local-Y MIN on the sash outline within\n"
        " * x ∈ [3, 25] AND y ∈ [20, 35]. Hand-fallback is (11.9, 28.47) — read\n"
        " * directly from the PDF V-notch peak.\n"
        " */"
    )
    lines.append(
        f"export const SASH_GASKET_OUTER: {{ readonly x: number; readonly y: number }} = "
        f"{{ x: {sash_gasket_outer['x']}, y: {sash_gasket_outer['y']} }} as const;"
    )
    ts_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"wrote {ts_path}")

    # --- Debug visualization: extracted-outlines.png -------------------
    # Re-renders the FRAME + SASH (+ bead) silhouettes side-by-side in
    # profile-local mm, with axis labels + corner annotations + the
    # detected gasket positions marked as orange dots. Used as the proof
    # artifact for the orientation fix (D20 in DECISIONS.md).
    try:
        import matplotlib.pyplot as plt  # type: ignore

        viz_path = DEBUG_DIR / "extracted-outlines.png"
        fig, axes = plt.subplots(1, 2, figsize=(20, 10))

        def _plot(ax, outline, chambers, color, title, ymax):
            xs = [p[0] for p in outline] + [outline[0][0]]
            ys = [p[1] for p in outline] + [outline[0][1]]
            ax.plot(xs, ys, color=color, linewidth=1.6)
            for c in chambers:
                cxs = [p[0] for p in c] + [c[0][0]]
                cys = [p[1] for p in c] + [c[0][1]]
                ax.plot(cxs, cys, color=color, linewidth=0.7, linestyle=":")
            ax.set_aspect("equal")
            ax.set_xlabel("X (depth, +X = indoors) [mm]")
            ax.set_ylabel("Y (radial, +Y = sash-rebate / IGU side) [mm]")
            ax.set_title(title)
            ax.grid(True, alpha=0.3)
            ax.text(0, -3, "x=0 (outdoor)", color="grey", ha="left", fontsize=9)
            ax.text(76, -3, "x=76 (indoor)", color="grey", ha="right", fontsize=9)
            ax.text(-3, 0, "y=0 (outer perim)", color="grey", ha="right", va="center", fontsize=9, rotation=90)
            ax.text(-3, ymax, f"y={ymax} (rebate)", color="grey", ha="right", va="center", fontsize=9, rotation=90)
            ax.set_xlim(-15, 90)
            ax.set_ylim(-10, ymax + 10)

        _plot(axes[0], frame_local, frame_chambers_local, "red",
              f"FRAME ({len(frame_local)} verts, {len(frame_chambers_local)} chambers)", 71)
        _plot(axes[1], sash_local, sash_chambers_local, "blue",
              f"SASH ({len(sash_local)} verts, {len(sash_chambers_local)} chambers)", 84)
        # Mark detected SASH gasket positions on the SASH panel.
        axes[1].scatter([sash_gasket_inner["x"], sash_gasket_outer["x"]],
                        [sash_gasket_inner["y"], sash_gasket_outer["y"]],
                        s=120, marker="o",
                        color=["#1f5fff", "#ff2020"], edgecolors="black",
                        zorder=10, label="sash gasket dovetails")
        axes[1].annotate("INNER (BLUE)\nIndoor seal",
                         xy=(sash_gasket_inner["x"], sash_gasket_inner["y"]),
                         xytext=(sash_gasket_inner["x"] - 15, sash_gasket_inner["y"] - 10),
                         fontsize=8, color="#1f5fff",
                         arrowprops=dict(arrowstyle="->", color="#1f5fff"))
        axes[1].annotate("OUTER (RED)\nOutdoor seal",
                         xy=(sash_gasket_outer["x"], sash_gasket_outer["y"]),
                         xytext=(sash_gasket_outer["x"] - 5, sash_gasket_outer["y"] - 18),
                         fontsize=8, color="#ff2020",
                         arrowprops=dict(arrowstyle="->", color="#ff2020"))
        axes[1].legend(loc="lower right")
        # Mark detected FRAME gasket positions on the FRAME panel.
        axes[0].scatter([gasket_outer["x"], gasket_middle["x"]],
                        [gasket_outer["y"], gasket_middle["y"]],
                        s=120, marker="o", color="orange", edgecolors="black",
                        zorder=10, label="gasket dovetails")
        axes[0].annotate("OUTER (rain)\nAnschlagdichtung",
                         xy=(gasket_outer["x"], gasket_outer["y"]),
                         xytext=(gasket_outer["x"] - 5, gasket_outer["y"] + 18),
                         fontsize=8, color="darkorange",
                         arrowprops=dict(arrowstyle="->", color="darkorange"))
        axes[0].annotate("MIDDLE (MD)\nMitteldichtung",
                         xy=(gasket_middle["x"], gasket_middle["y"]),
                         xytext=(gasket_middle["x"] + 2, gasket_middle["y"] + 18),
                         fontsize=8, color="darkorange",
                         arrowprops=dict(arrowstyle="->", color="darkorange"))
        axes[0].legend(loc="lower right")

        if bead_local:
            bxs = [p[0] for p in bead_local] + [bead_local[0][0]]
            bys = [p[1] for p in bead_local] + [bead_local[0][1]]
            axes[1].plot([b + 80 for b in bxs], bys, color="green", linewidth=1.2,
                         label=f"bead ({len(bead_local)} verts, +80 X offset)")
            axes[1].legend(loc="lower right")

        fig.suptitle(
            "VEKA SOFTLINE 76 MD — extracted profile outlines (post 2026-05-10 #10 sash Y-flip)\n"
            "Profile-local mm, +X = depth toward indoors, +Y = radial (0 = outer perim, max = rebate/IGU side)\n"
            "Both frame and sash use the SAME y=0=outer convention.",
            fontsize=11,
        )
        fig.tight_layout()
        fig.savefig(viz_path, dpi=110)
        plt.close(fig)
        print(f"wrote debug viz: {viz_path}")
    except ImportError:
        print("(matplotlib not available; skipped debug viz generation)")


if __name__ == "__main__":
    main()
