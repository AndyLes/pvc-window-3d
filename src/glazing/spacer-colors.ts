/**
 * IGU perimeter spacer-bar colour palette — exported separately from
 * `Glazing.tsx` so the Vite react-refresh plugin can keep the component
 * file isolated to React-component exports.
 *
 * `aluminum` is the most common factory spec; `black` and
 * `light-anthracite` are popular warm-edge specs; `white` matches white
 * profile bodies.
 */

export type SpacerColor = 'aluminum' | 'black' | 'light-anthracite' | 'white';

export interface SpacerMaterialConfig {
  color: string;
  metalness: number;
  roughness: number;
}

export const SPACER_COLOR_VALUES: Record<SpacerColor, SpacerMaterialConfig> = {
  aluminum: { color: '#9ca0a3', metalness: 0.7, roughness: 0.4 },
  black: { color: '#1a1a1a', metalness: 0.0, roughness: 0.85 },
  'light-anthracite': { color: '#5a5d62', metalness: 0.0, roughness: 0.85 },
  white: { color: '#f0f0ee', metalness: 0.0, roughness: 0.85 },
};
