/**
 * React context carrying the active profile system + outer rectangle.
 *
 * Provided by `Window.tsx` (which wires the leva-controlled values from
 * `Scene.tsx`) and consumed by every component that needs dimensions —
 * Frame, Sash, Welds, Gaskets, Glazing, Hinges. This replaces the
 * previous module-level `WINDOW`/`profile` imports inside React components,
 * so swapping the profile system or resizing the window re-renders
 * everything correctly.
 *
 * Test code that just wants the geometry helpers calls the
 * `*For(system, outer)` functions in `dimensions.ts` directly, bypassing
 * the context.
 */

import { createContext, useContext } from 'react';
import {
  DEFAULT_PROFILE_SYSTEM,
  type ProfileSystem,
} from './profile-systems';
import { DEFAULT_OUTER, type OuterDims } from './dimensions';

export interface WindowConfig extends OuterDims {
  system: ProfileSystem;
}

export const DEFAULT_WINDOW_CONFIG: WindowConfig = {
  system: DEFAULT_PROFILE_SYSTEM,
  outerWidth: DEFAULT_OUTER.outerWidth,
  outerHeight: DEFAULT_OUTER.outerHeight,
};

export const WindowConfigContext = createContext<WindowConfig>(DEFAULT_WINDOW_CONFIG);

export function useWindowConfig(): WindowConfig {
  return useContext(WindowConfigContext);
}
