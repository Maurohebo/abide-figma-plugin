import { describe, expect, it } from 'vitest';
import { colorDistance, deltaEOK, hexToRgba, rgbaToHex, rgbToOklab, sameColor8bit, to8bit } from '../src/core/color';

describe('hex conversion', () => {
  it('round-trips 6 and 8 digit hex', () => {
    expect(rgbaToHex(hexToRgba('#1a73e8')!)).toBe('#1A73E8');
    expect(rgbaToHex(hexToRgba('#1A73E880')!, true)).toBe('#1A73E880');
  });

  it('expands short forms and omits opaque alpha', () => {
    expect(hexToRgba('#fff')).toEqual([1, 1, 1, 1]);
    expect(rgbaToHex(hexToRgba('f008')!, true)).toBe('#FF000088');
    expect(rgbaToHex([1, 0, 0, 1], true)).toBe('#FF0000');
  });

  it('rejects invalid input', () => {
    expect(hexToRgba('#12345')).toBeNull();
    expect(hexToRgba('zzzzzz')).toBeNull();
  });

  it('clamps and rounds channels like Figma', () => {
    expect(to8bit(1.2)).toBe(255);
    expect(to8bit(-0.1)).toBe(0);
    expect(to8bit(0.5)).toBe(128);
  });
});

describe('sameColor8bit', () => {
  it('treats sub-8-bit float noise as equal', () => {
    expect(sameColor8bit([0.2, 0.4, 0.6, 1], [0.2005, 0.4005, 0.5995, 1])).toBe(true);
  });

  it('distinguishes alpha', () => {
    expect(sameColor8bit([1, 0, 0, 1], [1, 0, 0, 0.5])).toBe(false);
  });
});

describe('OKLab', () => {
  it('matches reference values', () => {
    const [L, a, b] = rgbToOklab([1, 0, 0, 1]);
    expect(L).toBeCloseTo(0.62796, 4);
    expect(a).toBeCloseTo(0.22486, 4);
    expect(b).toBeCloseTo(0.12585, 4);
    const white = rgbToOklab([1, 1, 1, 1]);
    expect(white[0]).toBeCloseTo(1, 4);
    expect(white[1]).toBeCloseTo(0, 4);
  });

  it('measures distance', () => {
    expect(deltaEOK(rgbToOklab([0, 0, 0, 1]), rgbToOklab([1, 1, 1, 1]))).toBeCloseTo(1, 3);
    expect(colorDistance([1, 0, 0, 1], [1, 0, 0, 1])).toBe(0);
    expect(colorDistance([1, 0, 0, 1], [1, 0, 0, 0.5])).toBeCloseTo(0.25, 5);
  });
});
