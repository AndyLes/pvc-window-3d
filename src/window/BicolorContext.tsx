import { createContext, useContext } from 'react';

/**
 * Bicolor (zweifarbig) toggle for anthracite foil — INDEPENDENT per side.
 *
 * Provided by `Window.tsx` and consumed by Frame / Sash / Welds. Defaults
 * are both `false` (uniform white) so nothing changes for legacy renders /
 * tests that mount components in isolation.
 *
 * The two flags are independent so the user can configure any of:
 *   - white inside / white outside (default)
 *   - white inside / anthracite outside
 *   - anthracite inside / white outside (a common Ukrainian/EU spec)
 *   - anthracite inside / anthracite outside (uniformly dark)
 */
export interface BicolorState {
  outdoorAnthracite: boolean;
  indoorAnthracite: boolean;
}

export const BicolorContext = createContext<BicolorState>({
  outdoorAnthracite: false,
  indoorAnthracite: false,
});

export function useBicolor(): BicolorState {
  return useContext(BicolorContext);
}

/**
 * Back-compat helper for callers that only need the outdoor flag.
 * Prefer `useBicolor()` for new code.
 */
export function useOutdoorAnthracite(): boolean {
  return useContext(BicolorContext).outdoorAnthracite;
}
