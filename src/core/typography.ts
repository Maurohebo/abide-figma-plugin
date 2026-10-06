import type { InvStyle, StyleSummary } from '../shared/inventory/schema';
import { bestMatch, type MatchResult } from './match';

export type TextSummary = Extract<StyleSummary, { kind: 'text' }>;
export type TextProps = Omit<TextSummary, 'kind'>;

/** Line height in px (AUTO stays null), so 150% at 16px equals 24px. */
export function lineHeightPx(lh: TextProps['lineHeight'], fontSize: number): number | null {
  if (lh.unit === 'AUTO') return null;
  return lh.unit === 'PIXELS' ? lh.value : (lh.value * fontSize) / 100;
}

export function letterSpacingPx(ls: TextProps['letterSpacing'], fontSize: number): number {
  return ls.unit === 'PIXELS' ? ls.value : (ls.value * fontSize) / 100;
}

const close = (a: number, b: number) => Math.abs(a - b) < 0.01;

export function sameTextProps(a: TextProps, b: TextProps): boolean {
  const lhA = lineHeightPx(a.lineHeight, a.fontSize);
  const lhB = lineHeightPx(b.lineHeight, b.fontSize);
  return (
    a.fontFamily === b.fontFamily &&
    a.fontStyle === b.fontStyle &&
    close(a.fontSize, b.fontSize) &&
    (lhA === null || lhB === null ? lhA === lhB : close(lhA, lhB)) &&
    close(letterSpacingPx(a.letterSpacing, a.fontSize), letterSpacingPx(b.letterSpacing, b.fontSize))
  );
}

/**
 * Distance between two text settings of the same family (Infinity otherwise):
 * font size counts fully, line height a quarter, a different font style 2.
 */
export function textDistance(a: TextProps, b: TextProps): number {
  if (a.fontFamily !== b.fontFamily) return Number.POSITIVE_INFINITY;
  const lhA = lineHeightPx(a.lineHeight, a.fontSize) ?? a.fontSize * 1.2;
  const lhB = lineHeightPx(b.lineHeight, b.fontSize) ?? b.fontSize * 1.2;
  return Math.abs(a.fontSize - b.fontSize) + Math.abs(lhA - lhB) / 4 + (a.fontStyle === b.fontStyle ? 0 : 2);
}

export function matchTextStyle(target: TextProps, styles: InvStyle[], maxDistance: number): MatchResult<InvStyle> | null {
  const scored = styles.flatMap((style) => {
    if (style.summary?.kind !== 'text') return [];
    const summary = style.summary;
    return [
      {
        candidate: { ...style, layer: 'unknown' as const },
        exact: sameTextProps(target, summary),
        distance: textDistance(target, summary),
      },
    ];
  });
  return bestMatch(scored, { maxDistance });
}
