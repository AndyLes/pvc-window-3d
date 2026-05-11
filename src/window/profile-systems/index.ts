/**
 * Profile-system registry + React context.
 *
 * The active profile system is selected by the user via a leva dropdown in
 * `Scene.tsx`. Components down the tree consume the active system through
 * `useProfileSystem()`; the system carries dimensions + cross-section
 * builders, replacing the previous module-level `WINDOW`/`profile.ts`
 * imports.
 *
 * Defaults to `veka-76-md` because the user's current focus is the real
 * VEKA window. The legacy generic geometry remains selectable for
 * back-compat verification.
 */

import { createContext, useContext } from 'react';
import { GENERIC_76 } from './generic-76';
import { VEKA_76_MD } from './veka-76-md';
import type { ProfileSystem } from './types';

export type { ProfileSystem, ClassifiedShape, ClassifiedEdge, EdgeClass } from './types';
export { GENERIC_76 } from './generic-76';
export { VEKA_76_MD } from './veka-76-md';

export type ProfileSystemId = 'generic-76' | 'veka-76-md';

/** Read-only registry of every profile system the project knows about. */
export const PROFILE_SYSTEMS: Readonly<Record<ProfileSystemId, ProfileSystem>> = {
  'generic-76': GENERIC_76,
  'veka-76-md': VEKA_76_MD,
} as const;

/** Default profile system used when no `<ProfileSystemContext.Provider>` is present. */
export const DEFAULT_PROFILE_SYSTEM: ProfileSystem = VEKA_76_MD;

export const ProfileSystemContext = createContext<ProfileSystem>(DEFAULT_PROFILE_SYSTEM);

export function useProfileSystem(): ProfileSystem {
  return useContext(ProfileSystemContext);
}

/** Lookup helper, useful for tests + leva selector wiring. */
export function getProfileSystem(id: ProfileSystemId): ProfileSystem {
  return PROFILE_SYSTEMS[id];
}
