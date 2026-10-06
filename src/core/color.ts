import type { RGBA } from '../shared/inventory/schema';

export type Oklab = [number, number, number];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Channel 0..1 → 0..255 integer, the precision Figma shows in the UI. */
export function to8bit(v: number): number {
  return Math.round(clamp01(v) * 255);
}

function hex2(v: number): string {
  return to8bit(v).toString(16).padStart(2, '0').toUpperCase();
}

/** '#RRGGBB', or '#RRGGBBAA' when alpha < 1 and withAlpha is set. */
export function rgbaToHex(rgba: RGBA, withAlpha = false): string {
  const [r, g, b, a] = rgba;
  const base = `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  return withAlpha && to8bit(a) < 255 ? base + hex2(a) : base;
}

/** Accepts #rgb, #rgba, #rrggbb and #rrggbbaa (case-insensitive, '#' optional). */
export function hexToRgba(hex: string): RGBA | null {
  let h = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-f]+$/i.test(h)) return null;
  if (h.length === 3 || h.length === 4) h = h.replace(/./g, (c) => c + c);
  if (h.length === 6) h += 'ff';
  if (h.length !== 8) return null;
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
  return [n(0), n(2), n(4), n(6)];
}

/** Same colour as displayed by Figma: equal at 8 bits per channel, alpha included. */
export function sameColor8bit(a: RGBA, b: RGBA): boolean {
  return a.every((v, i) => to8bit(v) === to8bit(b[i]!));
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** sRGB (0..1) → OKLab (Björn Ottosson, 2020). */
export function rgbToOklab(rgba: RGBA): Oklab {
  const r = srgbToLinear(clamp01(rgba[0]));
  const g = srgbToLinear(clamp01(rgba[1]));
  const b = srgbToLinear(clamp01(rgba[2]));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Euclidean distance in OKLab (ΔEok). ~0.02 is roughly a just-noticeable difference. */
export function deltaEOK(a: Oklab, b: Oklab): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Perceptual distance including alpha, so a 50% tint is not "the same" as the solid colour. */
export function colorDistance(a: RGBA, b: RGBA, labA = rgbToOklab(a), labB = rgbToOklab(b)): number {
  return deltaEOK(labA, labB) + Math.abs(clamp01(a[3]) - clamp01(b[3])) * 0.5;
}
