/**
 * Insulating Glass Unit (IGU) specification.
 *
 * Source: Guardian Performance Calculator certificate
 *   C:\1. Work\Windows US\_Glass\4s-18-4-20-4i-G.pdf
 *
 * Per user clarification (2026-05-09 #2): the product NAME is authoritative —
 * the panes really are 4 mm. The page-1 illustration (which labels each pane
 * 1/4 in / 6 mm) is a stock diagram, NOT a measurement of this build. The
 * geometric build modelled here therefore follows the product code:
 *   4-16-4-16-4 (44 mm total).
 * The certificate's optical / thermal performance values still apply as-is
 * (SHGC 0.32, U 0.089 Btu/hr.ft^2.F = 0.51 W/m^2.K, VLT 63 %).
 *
 * Build (outdoors -> indoors):
 *   GLASS 1: 4 mm Guardian ExtraClear, S2 = Guardian Sun 39 (CE) solar coating
 *   GAP 1:   16 mm 10% air / 90% argon
 *   GLASS 2: 4 mm Guardian ExtraClear (clear)
 *   GAP 2:   16 mm 10% air / 90% argon
 *   GLASS 3: 4 mm Guardian ExtraClear, S5 = ClimaGuard Premium2 (CE) low-e
 *
 * Performance (NFRC 2010 nominal centre-of-glass):
 *   SHGC: 0.32
 *   U-Value: 0.089 Btu/hr.ft^2.F  =  ~0.505 W/m^2.K
 *   Visible Transmittance: 63 %
 *   Visible Reflectance (out): 14 %
 *   Solar Transmittance: 28 %
 *   Solar Reflectance (out): 44 %
 *   Glazing weight: 8.62 lb/ft^2 (nominal certificate value, slightly high
 *   for a 4 mm build but retained per the certificate's documentation).
 */

export interface IguPane {
  /** Pane nominal thickness in mm. */
  thickness: number;
  /** Substrate description (for tooltip / docs only). */
  substrate: string;
  /**
   * Visible-light tint factor for the rendered material. 1.0 = perfectly clear.
   * Lower values mean the pane darkens what's behind it; the solar-control
   * outdoor pane uses the certificate's 63% Tv (combined IGU value, not the
   * per-pane value, but it's a reasonable visual proxy applied to one face).
   */
  tintFactor: number;
  /** Optional CSS hex tint applied as a faint hue overlay. */
  tintColor: string;
}

export interface IguGap {
  /** Gap thickness in mm. */
  thickness: number;
  /** Fill description (for docs only). */
  fill: string;
}

export interface IguSpec {
  label: string;
  panes: IguPane[];
  gaps: IguGap[];
  /** Sum of all pane and gap thicknesses (mm). */
  totalThicknessMm: number;
  /** Solar Heat Gain Coefficient (NFRC 2010). */
  shgc: number;
  /** U-value in W/m^2.K (converted from 0.089 Btu/hr.ft^2.F). */
  uValueWm2k: number;
  /** Visible light transmittance, percent. */
  visibleTransmittance: number;
  /** Glazing weight in kg/m^2 (converted from 8.62 lb/ft^2). */
  weightKgPerM2: number;
}

const PANES: IguPane[] = [
  // Outdoor pane: solar-control coating gives a faint blue-grey reflection.
  {
    thickness: 4,
    substrate: 'Guardian ExtraClear (CE) + Sun 39 (CE) on S2',
    tintFactor: 0.78,
    tintColor: '#cfdde2',
  },
  // Middle pane: clear.
  {
    thickness: 4,
    substrate: 'Guardian ExtraClear (CE)',
    tintFactor: 0.95,
    tintColor: '#e6ecee',
  },
  // Indoor pane: low-e coating - very faint warm tint.
  {
    thickness: 4,
    substrate: 'Guardian ExtraClear (CE) + ClimaGuard Premium2 (CE) on S5',
    tintFactor: 0.85,
    tintColor: '#e2e6df',
  },
];

const GAPS: IguGap[] = [
  { thickness: 16, fill: '10% Air, 90% Argon' },
  { thickness: 16, fill: '10% Air, 90% Argon' },
];

const totalMm =
  PANES.reduce((s, p) => s + p.thickness, 0) +
  GAPS.reduce((s, g) => s + g.thickness, 0);

export const IGU: IguSpec = {
  label: '4s-16-4-16-4i-G (44 mm)',
  panes: PANES,
  gaps: GAPS,
  totalThicknessMm: totalMm,
  shgc: 0.32,
  // 0.089 Btu/hr.ft^2.F * 5.678 = 0.505 W/m^2.K
  uValueWm2k: 0.51,
  visibleTransmittance: 63,
  // 8.62 lb/ft^2 * 4.882 = 42.1 kg/m^2
  weightKgPerM2: 42.1,
};
