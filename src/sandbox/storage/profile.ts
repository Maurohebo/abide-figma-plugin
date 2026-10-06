import { compactProfile, type Profile } from '../../shared/config';
import type { ProfileState } from '../../shared/messages';
import { isReadOnly } from '../env';
import { AbideError } from '../errors';
import { getActiveInventory } from '../system';

// The audited file's own rule settings, over the active system's profile. Stored
// in the file so everyone auditing it gets the same configuration.

const KEY = 'config:profile:v1';

export function readDocumentProfile(): Profile | null {
  try {
    const raw = figma.root.getPluginData(KEY);
    return raw ? compactProfile(JSON.parse(raw) as Profile) : null;
  } catch {
    return null;
  }
}

export async function getProfiles(): Promise<ProfileState> {
  const inventory = await getActiveInventory();
  return { system: inventory?.profile ?? null, document: readDocumentProfile() };
}

export async function setDocumentProfile(profile: Profile | null): Promise<ProfileState> {
  if (isReadOnly()) throw new AbideError('profile/read-only');
  const compact = compactProfile(profile);
  figma.root.setPluginData(KEY, compact ? JSON.stringify(compact) : '');
  return getProfiles();
}
