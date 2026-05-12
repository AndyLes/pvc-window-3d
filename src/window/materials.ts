/**
 * Materials for the PVC window — frame, sash, bead, weld beads.
 *
 * --- Bicolor (zweifarbig) support, 2026-05-09 #3 -----------------------
 * Real PVC windows are often laminated with a Renolit foil — the foil can
 * be on the OUTDOOR side only, the INDOOR side only, or BOTH. We model
 * that here with a per-face-CLASS material map: each component's geometry
 * is tagged so each triangle ends up in either the "outdoor" group or the
 * "indoor" group, and the renderer feeds it a multi-material array
 * `[indoorMaterial, outdoorMaterial]`.
 *
 * `buildBarMaterialPair({ outdoorAnthracite, indoorAnthracite })` returns
 * the indoor + outdoor material for one bar. The two flags are
 * independent: any combination is valid. When BOTH flags are off, both
 * slots are the white PVC material, so the multi-material setup degrades
 * to a uniform white surface for free.
 * ----------------------------------------------------------------------
 */

import { useMemo } from 'react';
import * as THREE from 'three';

/** Renolit "Anthracite Grey" foil approximation (RAL 7016 woodgrain).
 *
 * Slightly bluer-grey than literal RAL 7016; matches the swatch the user
 * referenced in the conversation (~#3d4044). The procedural fallback
 * builds its woodgrain striations around this base. */
export const ANTHRACITE_BASE_COLOR = '#3d4044';
/** White PVC base color (matches the rest of the profile). */
export const PVC_WHITE_COLOR = '#f4f4f2';

/** Material indices for multi-material extruded meshes. */
export const MATERIAL_INDEX_INDOOR = 0;
export const MATERIAL_INDEX_OUTDOOR = 1;

/**
 * Edge / face class for a perimeter segment of a profile cross-section.
 *
 * `'outdoor'` → triangles that sit on the outdoor-facing side of the
 *   profile when assembled. They flip to anthracite when the toggle is on.
 * `'indoor'` → everything else: indoor face, indoor lip, rebate interior,
 *   chamber walls visible at the miter, outdoor-half outer wall on the
 *   indoor side, etc. Always white.
 *
 * Note: hole walls (chamber interiors) and the extrusion end-caps (which
 * become the miter cuts at corners) are ALWAYS classified as 'indoor' so
 * the chambers and the cross-section visible at the miter stay white.
 */
export type EdgeClass = 'outdoor' | 'indoor';

/**
 * Build a small repeating canvas-generated normal map / albedo perturbation
 * to suggest the faint vertical woodgrain striations of the Renolit
 * Anthracite foil. Kept tiny (64 × 256) and tiled — generated as a
 * `THREE.DataTexture` so the project stays asset-free.
 */
function buildAnthraciteAlbedoTexture(): THREE.DataTexture {
  const W = 64;
  const H = 256;
  const data = new Uint8Array(W * H * 4);
  // Base RGB matching ANTHRACITE_BASE_COLOR.
  const base = new THREE.Color(ANTHRACITE_BASE_COLOR);
  const r0 = Math.round(base.r * 255);
  const g0 = Math.round(base.g * 255);
  const b0 = Math.round(base.b * 255);

  // Per-column striation: each column gets a small offset (-6..+6) to
  // simulate the woodgrain. Within a column, fine vertical noise (-2..+2)
  // breaks the striation up so it doesn't look like rigid stripes.
  const colOffset = new Int8Array(W);
  let acc = 0;
  for (let x = 0; x < W; x++) {
    // Smoothed random walk so adjacent columns vary gently.
    acc = Math.max(-6, Math.min(6, acc + (Math.random() * 2 - 1) * 1.2));
    colOffset[x] = Math.round(acc);
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const noise = (Math.random() - 0.5) * 4;
      const delta = colOffset[x] + noise;
      const idx = (y * W + x) * 4;
      data[idx + 0] = Math.max(0, Math.min(255, r0 + delta));
      data[idx + 1] = Math.max(0, Math.min(255, g0 + delta));
      data[idx + 2] = Math.max(0, Math.min(255, b0 + delta));
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8); // tile across long bars
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Companion normal map: small height bumps along the same column-noise
 * pattern so light catches the striations. The bumps are tiny (mostly
 * Z-up) so the surface still reads as smooth foil.
 */
function buildAnthraciteNormalTexture(): THREE.DataTexture {
  const W = 64;
  const H = 256;
  const data = new Uint8Array(W * H * 4);

  // Per-column slight slope along X (sideways) for the woodgrain ridges.
  const colSlope = new Float32Array(W);
  let acc = 0;
  for (let x = 0; x < W; x++) {
    acc = Math.max(-0.18, Math.min(0.18, acc + (Math.random() * 2 - 1) * 0.04));
    colSlope[x] = acc;
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const nx = colSlope[x] + (Math.random() - 0.5) * 0.04;
      const ny = (Math.random() - 0.5) * 0.02;
      // Pack as 0..255 (0.5 = flat). Z always near 1.0.
      const idx = (y * W + x) * 4;
      data[idx + 0] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = 255;
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.needsUpdate = true;
  return tex;
}

// Module-level singletons for the procedural textures (built once per
// page-load, shared across all materials).
let cachedAnthraciteAlbedo: THREE.Texture | null = null;
let cachedAnthraciteNormal: THREE.Texture | null = null;
/** Set to `true` once the file-based loader has populated the albedo. */
let usingFileSwatch = false;

/**
 * Candidate paths (in order) for the user-supplied Renolit Anthracite
 * Grey swatch. Drop any of these files into `public/textures/` and the
 * material loader will pick it up automatically — no code change needed.
 *
 * The conversation referenced a screenshot of a Renolit Anthracite
 * woodgrain (~570x570 dark grey, vertical striations); save it as one
 * of these names to replace the procedural fallback.
 */
const ANTHRACITE_FILE_CANDIDATES = [
  '/textures/renolit-anthracite.jpg',
  '/textures/renolit-anthracite.png',
  '/textures/renolit-anthracite.webp',
] as const;

/** Tile size (mm) — repeat the swatch every 200 mm along the bar length. */
const ANTHRACITE_TILE_MM = 200;

/**
 * Try loading the user-provided Renolit swatch. Runs FIRE-AND-FORGET on
 * module init: if any candidate URL resolves, we hot-swap the cached
 * albedo + a derived normal. Until then (and on hard-fail), the
 * procedurally generated DataTexture remains in use.
 */
function tryLoadAnthraciteSwatch(): void {
  // SSR / test-runner safety: only attempt the loader in a real browser.
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  const loader = new THREE.TextureLoader();
  let attempt = 0;
  const tryNext = () => {
    if (attempt >= ANTHRACITE_FILE_CANDIDATES.length) {
      // None of the candidates resolved — keep the procedural fallback.
      console.warn(
        '[anthracite] User-provided Renolit swatch not found in public/textures/. ' +
          'Save the swatch to public/textures/renolit-anthracite.jpg to replace ' +
          'the procedural fallback. Tried: ' +
          ANTHRACITE_FILE_CANDIDATES.join(', '),
      );
      return;
    }
    const url = ANTHRACITE_FILE_CANDIDATES[attempt++];
    loader.load(
      url,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        // Repeat density set by Frame/Sash bars at material build time (per
        // bar length); we set a sensible default tile ratio here.
        tex.repeat.set(8, 8);
        tex.needsUpdate = true;
        cachedAnthraciteAlbedo = tex;
        usingFileSwatch = true;
        console.info(`[anthracite] Loaded Renolit swatch from ${url}`);
        // Derived normal map: reuse the swatch as a luminance-based
        // pseudo-normal. We don't bother computing a true derivative —
        // sharing the texture as both map and normalMap with a tiny
        // normalScale gives enough surface variation for the foil
        // appearance. If the user later wants a real normal map, drop
        // it next to the swatch as `renolit-anthracite-normal.<ext>`.
        cachedAnthraciteNormal = tex;
      },
      undefined,
      () => {
        // 404 / load error — try the next candidate extension.
        tryNext();
      },
    );
  };
  tryNext();
}

// Kick off the swatch load on module init (browser only).
tryLoadAnthraciteSwatch();

function getAnthraciteAlbedo(): THREE.Texture {
  if (!cachedAnthraciteAlbedo) {
    cachedAnthraciteAlbedo = buildAnthraciteAlbedoTexture();
  }
  return cachedAnthraciteAlbedo;
}
function getAnthraciteNormal(): THREE.Texture {
  if (!cachedAnthraciteNormal) {
    cachedAnthraciteNormal = buildAnthraciteNormalTexture();
  }
  return cachedAnthraciteNormal;
}

/**
 * True iff the file-based Renolit swatch is currently in use (vs the
 * procedural fallback). Useful for tests and dev overlays.
 */
export function isUsingAnthraciteFileSwatch(): boolean {
  return usingFileSwatch;
}

/** The tile period (mm) used for the Renolit swatch repeat. */
export const ANTHRACITE_TILE_PERIOD_MM = ANTHRACITE_TILE_MM;

export interface BuildMaterialOptions {
  /** Clipping planes for the 45° miter trim. */
  planes?: THREE.Plane[];
  /** Outdoor surfaces switch to anthracite when this is true. */
  outdoorAnthracite: boolean;
  /** Indoor surfaces switch to anthracite when this is true. */
  indoorAnthracite: boolean;
}

export interface ProfileMaterialPair {
  /** Material assigned to triangles classified as 'indoor' / neutral. */
  indoor: THREE.Material;
  /** Material assigned to triangles classified as 'outdoor'. */
  outdoor: THREE.Material;
}

/**
 * Profile materials' envMapIntensity (per user spec 2026-05-12 #15).
 * Reduced from 1.0 to 0.4 to prevent the procedural sky env-map from
 * washing out the white profile's surface detail. The IGU glass keeps
 * envMapIntensity=1.0 (set in `glazing/Glazing.tsx`) for realistic
 * window reflections.
 */
export const PROFILE_ENV_MAP_INTENSITY = 0.4;

/** Build the indoor white PVC material (MeshPhysical with clearcoat). */
export function buildPvcWhiteMaterial(planes?: THREE.Plane[]): THREE.MeshPhysicalMaterial {
  const params: THREE.MeshPhysicalMaterialParameters = {
    color: PVC_WHITE_COLOR,
    metalness: 0.0,
    roughness: 0.45,
    clearcoat: 0.15,
    clearcoatRoughness: 0.4,
    clipShadows: true,
    side: THREE.DoubleSide,
    envMapIntensity: PROFILE_ENV_MAP_INTENSITY,
  };
  if (planes) params.clippingPlanes = planes;
  return new THREE.MeshPhysicalMaterial(params);
}

/**
 * Build the bead's white PVC material — same color as the sash, but with
 * higher roughness and no clearcoat so the bead reads as a distinct
 * extrusion against the sash structural body even at full-window distance
 * where the 0.5 mm V-groove between them is sub-pixel. Real glazing beads
 * are a separately-extruded snap-on part with a different finish than the
 * structural sash, so the visual contrast is physically motivated.
 */
export function buildPvcBeadMaterial(planes?: THREE.Plane[]): THREE.MeshPhysicalMaterial {
  const params: THREE.MeshPhysicalMaterialParameters = {
    color: PVC_WHITE_COLOR,
    metalness: 0.0,
    roughness: 0.7,
    clearcoat: 0.0,
    clipShadows: true,
    side: THREE.DoubleSide,
    envMapIntensity: PROFILE_ENV_MAP_INTENSITY,
  };
  if (planes) params.clippingPlanes = planes;
  return new THREE.MeshPhysicalMaterial(params);
}

/** Build the outdoor anthracite material (textured MeshStandard). */
export function buildAnthraciteMaterial(planes?: THREE.Plane[]): THREE.MeshStandardMaterial {
  const albedo = getAnthraciteAlbedo();
  const normal = getAnthraciteNormal();
  const params: THREE.MeshStandardMaterialParameters = {
    color: ANTHRACITE_BASE_COLOR,
    map: albedo,
    normalMap: normal,
    // Smaller normal scale when the same texture is used for both
    // (file-swatch path) so the surface doesn't get over-bumped.
    normalScale: new THREE.Vector2(albedo === normal ? 0.15 : 0.4, albedo === normal ? 0.15 : 0.4),
    metalness: 0.0,
    roughness: 0.55,
    clipShadows: true,
    side: THREE.DoubleSide,
    envMapIntensity: PROFILE_ENV_MAP_INTENSITY,
  };
  if (planes) params.clippingPlanes = planes;
  return new THREE.MeshStandardMaterial(params);
}

/**
 * Build the [indoor, outdoor] material pair for a single bar's mesh,
 * suitable for a multi-material `<mesh>` whose geometry is grouped by
 * `MATERIAL_INDEX_INDOOR` / `MATERIAL_INDEX_OUTDOOR`. Each slot
 * independently picks white or anthracite based on the matching flag.
 */
export function buildBarMaterialPair(
  options: BuildMaterialOptions,
): ProfileMaterialPair {
  const indoor = options.indoorAnthracite
    ? buildAnthraciteMaterial(options.planes)
    : buildPvcWhiteMaterial(options.planes);
  const outdoor = options.outdoorAnthracite
    ? buildAnthraciteMaterial(options.planes)
    : buildPvcWhiteMaterial(options.planes);
  return { indoor, outdoor };
}

/**
 * Build the [indoor, outdoor] material pair for the GLAZING BEAD. The
 * bead lives entirely in the indoor plane (every cross-section edge is
 * classified `'indoor'`), so its material follows the `indoorAnthracite`
 * flag. The outdoor slot uses the same material instance — geometry
 * never references it because the bead has no outdoor-classified
 * triangles, but supplying a real material keeps three.js happy with
 * the multi-material array.
 *
 * The white slot uses `buildPvcBeadMaterial` (rougher, clearcoat-free)
 * so the bead reads as a distinct extrusion against the sash body. When
 * anthracite, the bead picks up the same Renolit material as the rest
 * of the indoor surfaces — real bicolor windows have a continuous foil
 * across the bead seam.
 */
export function buildBeadMaterialPair(
  options: { planes?: THREE.Plane[]; indoorAnthracite: boolean },
): ProfileMaterialPair {
  const mat = options.indoorAnthracite
    ? buildAnthraciteMaterial(options.planes)
    : buildPvcBeadMaterial(options.planes);
  return { indoor: mat, outdoor: mat };
}

/**
 * Hook returning all materials needed to render the window, parameterized
 * by both bicolor toggles. Each side independently swaps between the
 * white PVC material and the anthracite foil.
 *
 * Note: the returned materials have NO clipping planes — clipping is
 * applied per-bar (different planes per bar) by the Frame/Sash components,
 * which use `buildBarMaterialPair` directly. This hook is for components
 * that don't need clipping (currently used by tests and by the weld
 * material, which gets per-face classification at the spec level).
 */
export function useMaterials(
  outdoorAnthracite: boolean,
  indoorAnthracite: boolean = false,
): {
  indoor: THREE.Material;
  outdoor: THREE.Material;
} {
  return useMemo(() => {
    const indoor = indoorAnthracite
      ? buildAnthraciteMaterial()
      : buildPvcWhiteMaterial();
    const outdoor = outdoorAnthracite
      ? buildAnthraciteMaterial()
      : buildPvcWhiteMaterial();
    return { indoor, outdoor };
  }, [outdoorAnthracite, indoorAnthracite]);
}
