import { describe, expect, it } from 'vitest';
import { matchColor, matchNumber } from '../src/core/match';
import type { Layer, RGBA } from '../src/shared/inventory/schema';

const c = (name: string, rgba: RGBA, layer: Layer = 'unknown') => ({ name, rgba, layer });

describe('matchColor', () => {
  const blue = c('blue', [0.1, 0.45, 0.91, 1]);
  const blueish = c('blueish', [0.12, 0.46, 0.9, 1]);
  const red = c('red', [0.9, 0.1, 0.1, 1]);

  it('returns an exact match', () => {
    const r = matchColor([0.1, 0.45, 0.91, 1], [red, blue, blueish], { maxDistance: 0.1 });
    expect(r).toMatchObject({ match: 'exact', distance: 0, alternatives: [] });
    expect(r?.candidate.name).toBe('blue');
  });

  it('falls back to the nearest candidate within the threshold', () => {
    const r = matchColor([0.11, 0.45, 0.905, 1], [red, blueish], { maxDistance: 0.1 });
    expect(r?.match).toBe('nearest');
    expect(r?.candidate.name).toBe('blueish');
    expect(r?.distance).toBeGreaterThan(0);
  });

  it('suggests nothing beyond the threshold', () => {
    expect(matchColor([0, 1, 0, 1], [red, blue], { maxDistance: 0.05 })).toBeNull();
  });

  it('prefers the requested layer and reports ambiguity inside it', () => {
    const prim = c('prim', [1, 1, 1, 1], 'primitive');
    const surface = c('surface', [1, 1, 1, 1], 'semantic');
    const inverse = c('inverse', [1, 1, 1, 1], 'semantic');
    const r = matchColor([1, 1, 1, 1], [prim, surface, inverse], { maxDistance: 0.1, preferLayer: 'semantic' });
    expect(r?.candidate.name).toBe('surface');
    expect(r?.alternatives.map((a) => a.name)).toEqual(['inverse']);
  });

  it('uses other layers when the preferred one has no match', () => {
    const prim = c('prim', [1, 1, 1, 1], 'primitive');
    const r = matchColor([1, 1, 1, 1], [prim, c('sem', [0, 0, 0, 1], 'semantic')], {
      maxDistance: 0.1,
      preferLayer: 'semantic',
    });
    expect(r).toMatchObject({ match: 'exact' });
    expect(r?.candidate.name).toBe('prim');
  });

  it('does not treat a translucent tint as exact', () => {
    const r = matchColor([0.1, 0.45, 0.91, 0.5], [blue], { maxDistance: 0.5 });
    expect(r?.match).toBe('nearest');
  });
});

describe('matchNumber', () => {
  const n = (value: number, layer: Layer = 'unknown') => ({ value, layer });

  it('matches exactly at 1/100 precision', () => {
    expect(matchNumber(16.001, [n(8), n(16)], { maxDistance: 4 })?.match).toBe('exact');
  });

  it('picks the nearest value and ties as alternatives', () => {
    const r = matchNumber(12, [n(8), n(16), n(24)], { maxDistance: 4 });
    expect(r?.match).toBe('nearest');
    expect(r?.candidate.value).toBe(8);
    expect(r?.alternatives.map((a) => a.value)).toEqual([16]);
  });

  it('respects maxDistance', () => {
    expect(matchNumber(40, [n(8), n(16)], { maxDistance: 4 })).toBeNull();
  });
});
