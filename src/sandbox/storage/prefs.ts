import type { Prefs } from '../../shared/messages';

const PREFS_KEY = 'abide:prefs';
const DEFAULT_PREFS: Prefs = { locale: null };

export async function getPrefs(): Promise<Prefs> {
  try {
    const stored = (await figma.clientStorage.getAsync(PREFS_KEY)) as Partial<Prefs> | undefined;
    return { ...DEFAULT_PREFS, ...stored };
  } catch (error) {
    console.warn('[abide] clientStorage unavailable', error);
    return DEFAULT_PREFS;
  }
}

export async function setPrefs(patch: Partial<Prefs>): Promise<Prefs> {
  const next = { ...(await getPrefs()), ...patch };
  await figma.clientStorage.setAsync(PREFS_KEY, next);
  return next;
}
