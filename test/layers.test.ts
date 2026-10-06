import { describe, expect, it } from 'vitest';
import { detectLayers, hasTokenLayers } from '../src/core/layers';
import { collection, colorVar } from './fixtures/inventory';

const alias = (targetKey: string) => ({ kind: 'alias' as const, targetKey, resolved: null });

describe('detectLayers', () => {
  it('detects primitives referenced by a semantic collection', () => {
    const cols = [collection({ key: 'prim' }), collection({ key: 'sem' })];
    const vars = [
      colorVar('blue-500', 'prim', [0, 0, 1, 1]),
      colorVar('gray-0', 'prim', [1, 1, 1, 1]),
      colorVar('bg/brand', 'sem', [0, 0, 0, 1], { values: { m1: alias('blue-500') } }),
      colorVar('bg/surface', 'sem', [0, 0, 0, 1], { values: { m1: alias('gray-0') } }),
    ];
    expect(detectLayers(cols, vars)).toEqual({ prim: 'primitive', sem: 'semantic' });
  });

  it('marks a hidden raw collection as primitive when a semantic layer exists', () => {
    const cols = [collection({ key: 'raw', hidden: true }), collection({ key: 'sem' })];
    const vars = [
      colorVar('a', 'raw', [0, 0, 1, 1]),
      colorVar('b', 'sem', [0, 0, 0, 1], { values: { m1: alias('external-key') } }),
    ];
    expect(detectLayers(cols, vars)).toEqual({ raw: 'primitive', sem: 'semantic' });
  });

  it('detects a semantic collection that mixes raw values and aliases across modes', () => {
    const twoModes = { modes: [{ id: 'l', name: 'Light' }, { id: 'd', name: 'Dark' }], defaultModeId: 'l' };
    const cols = [collection({ key: 'prim' }), collection({ key: 'sem', ...twoModes })];
    const raw = { kind: 'color' as const, rgba: [0, 0, 0, 1] as [number, number, number, number] };
    const vars = [
      colorVar('gray-0', 'prim', [1, 1, 1, 1]),
      colorVar('text', 'sem', [0, 0, 0, 1], { values: { l: raw, d: alias('gray-0') } }),
      colorVar('surface', 'sem', [0, 0, 0, 1], { values: { l: alias('gray-0'), d: raw } }),
      { ...colorVar('space', 'sem', [0, 0, 0, 1]), type: 'FLOAT' as const, values: { l: { kind: 'number' as const, value: 16 }, d: { kind: 'number' as const, value: 16 } } },
    ];
    expect(detectLayers(cols, vars)).toEqual({ prim: 'primitive', sem: 'semantic' });
  });

  it('leaves a single flat collection as unknown', () => {
    const cols = [collection({ key: 'only' })];
    const vars = [colorVar('a', 'only', [0, 0, 1, 1])];
    expect(detectLayers(cols, vars)).toEqual({ only: 'unknown' });
  });

  it('requires both layers for hasTokenLayers', () => {
    expect(hasTokenLayers([{ layer: 'primitive' }, { layer: 'semantic' }])).toBe(true);
    expect(hasTokenLayers([{ layer: 'semantic' }, { layer: 'unknown' }])).toBe(false);
  });
});
