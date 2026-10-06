import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../src/ui/i18n/locales/en.json';
import es from '../src/ui/i18n/locales/es.json';
import { detectLocale } from '../src/ui/i18n';

const UI_DIR = resolve(import.meta.dirname, '../src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('translations', () => {
  it('have the same keys in every language', () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  });

  it('contain every literal key used in code', () => {
    const keys = new Set(Object.keys(en));
    const used = new Set<string>();
    for (const file of sourceFiles(UI_DIR)) {
      const text = readFileSync(file, 'utf8');
      for (const [, key] of text.matchAll(/\bt\(\s*'([^'$]+)'/g)) used.add(key!);
      for (const [, key] of text.matchAll(/\bkey:\s*'([a-z]+\.[^'$]+)'/g)) used.add(key!);
    }
    expect([...used].filter((k) => !keys.has(k))).toEqual([]);
  });

  it('starts in the language of Figma: the first supported one, else English', () => {
    expect(detectLocale(['es-CO', 'en-US'])).toBe('es');
    expect(detectLocale(['en-GB'])).toBe('en');
    expect(detectLocale(['pt-BR', 'es'])).toBe('es');
    expect(detectLocale(['ja-JP'])).toBe('en');
  });
});
