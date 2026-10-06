import type { Locale } from '../../shared/messages';
import en from './locales/en.json';
import es from './locales/es.json';

// To add a language: create locales/<code>.json with the same keys, register it
// here and add the code to the Locale type in src/shared/messages.ts.

type Dictionary = Record<string, string>;

const DICTIONARIES: Record<Locale, Dictionary> = { es, en };

export const LOCALES: Locale[] = ['es', 'en'];

export type Params = Record<string, string | number | undefined>;

/**
 * Language until the user picks one (their choice is remembered in prefs). The
 * plugin API does not expose Figma's language, so this follows the languages the
 * plugin window reports (the app's / browser's): the first supported one, else English.
 */
export function detectLocale(languages: readonly string[] = navigator.languages?.length ? navigator.languages : [navigator.language]): Locale {
  for (const language of languages) {
    const code = language.toLowerCase().slice(0, 2);
    if ((LOCALES as string[]).includes(code)) return code as Locale;
  }
  return 'en';
}

/**
 * Looks up `key` (falling back to English, then to the key itself) and fills
 * {placeholders}. With a numeric `count` param, `key.one` / `key.other` variants
 * are used when present (Intl.PluralRules categories).
 */
export function translate(locale: Locale, key: string, params?: Params): string {
  const dict = DICTIONARIES[locale];
  let template: string | undefined;
  if (typeof params?.count === 'number') {
    const category = new Intl.PluralRules(locale).select(params.count);
    template = dict[`${key}.${category}`] ?? dict[`${key}.other`] ?? DICTIONARIES.en[`${key}.${category}`];
  }
  template ??= dict[key] ?? DICTIONARIES.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    params?.[name] !== undefined ? expandParam(locale, String(params[name])) : match,
  );
}

/** Params like "t:group.radius,group.fill" are lists of keys to translate ("radio, relleno"). */
function expandParam(locale: Locale, value: string): string {
  if (!value.startsWith('t:')) return value;
  return value
    .slice(2)
    .split(',')
    .map((key) => (hasKey(locale, key) ? translate(locale, key) : (key.split('.').pop() ?? key)))
    .join(', ');
}

export function hasKey(locale: Locale, key: string): boolean {
  return key in DICTIONARIES[locale] || key in DICTIONARIES.en;
}
