/**
 * Gasket colour palette — exported separately from `Gaskets.tsx` so the
 * Vite react-refresh plugin can keep the component file isolated to
 * React-component exports.
 *
 * Real VEKA installations ship BLACK EPDM by default; light-grey is a
 * less common variant offered for a more discreet visual against white
 * profile bodies. Both are exposed via a leva enum.
 */

export type GasketColor = 'light-grey' | 'black';

export const GASKET_COLOR_VALUES: Record<GasketColor, string> = {
  'light-grey': '#bcbfc2',
  black: '#1a1a1a',
};
