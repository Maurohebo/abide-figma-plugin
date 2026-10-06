import { describe, expect, it } from 'vitest';
import { buildInventoryIndex, colorCandidates, numberCandidates, resolveVariable } from '../src/core/inventory-index';
import { decodeInventory, encodeInventory } from '../src/shared/inventory/codec';
import { InventoryFormatError, parseInventory } from '../src/shared/inventory/migrate';
import { collection, colorVar, inventory } from './fixtures/inventory';

describe('parseInventory', () => {
  it('accepts a valid inventory', () => {
    const inv = inventory();
    expect(parseInventory(JSON.parse(JSON.stringify(inv)))).toEqual(inv);
  });

  it('rejects foreign JSON', () => {
    expect(() => parseInventory({ hello: 'world' })).toThrow(InventoryFormatError);
  });

  it('rejects newer schemas with a specific code', () => {
    try {
      parseInventory({ ...inventory(), schemaVersion: 99 });
      expect.unreachable();
    } catch (e) {
      expect((e as InventoryFormatError).code).toBe('newer-schema');
    }
  });

  it('reports missing fields', () => {
    const broken = { ...inventory(), variables: [{ key: 'a' }] };
    expect(() => parseInventory(broken)).toThrow(/variables\[0\]\.name/);
  });
});

describe('codec', () => {
  it('round-trips and compresses', () => {
    const vars = Array.from({ length: 500 }, (_, i) => colorVar(`color/${i}`, 'c', [i / 500, 0.5, 0.5, 1]));
    const inv = inventory({ collections: [collection({ key: 'c', name: 'Colores ñ' })], variables: vars });
    const bytes = encodeInventory(inv);
    expect(decodeInventory(bytes)).toEqual(inv);
    expect(bytes.length).toBeLessThan(JSON.stringify(inv).length / 4);
  });
});

describe('colorCandidates', () => {
  const twoModes = collection({
    key: 'sem',
    layer: 'semantic',
    modes: [
      { id: 'light', name: 'Light' },
      { id: 'dark', name: 'Dark' },
    ],
    defaultModeId: 'light',
  });
  const bg = colorVar('bg', 'sem', [1, 1, 1, 1], {
    scopes: ['FRAME_FILL'],
    values: {
      light: { kind: 'color', rgba: [1, 1, 1, 1] },
      dark: { kind: 'alias', targetKey: 'gray-900', resolved: { kind: 'color', rgba: [0.1, 0.1, 0.1, 1] } },
    },
  });
  const text = colorVar('text', 'sem', [0, 0, 0, 1], {
    scopes: ['TEXT_FILL'],
    values: { light: { kind: 'color', rgba: [0, 0, 0, 1] }, dark: { kind: 'color', rgba: [1, 1, 1, 1] } },
  });
  const hidden = colorVar('hidden', 'sem', [1, 1, 1, 1], { hidden: true, values: { light: { kind: 'color', rgba: [1, 1, 1, 1] } } });
  const index = buildInventoryIndex(inventory({ collections: [twoModes], variables: [bg, text, hidden] }));

  it('filters by scope and skips hidden variables', () => {
    expect(colorCandidates(index, 'frame-fill', () => undefined).map((c) => c.variable.key)).toEqual(['bg']);
    expect(colorCandidates(index, 'text-fill', () => undefined).map((c) => c.variable.key)).toEqual(['text']);
  });

  it('uses the node mode, resolving aliases', () => {
    const [dark] = colorCandidates(index, 'frame-fill', () => 'dark');
    expect(dark?.rgba).toEqual([0.1, 0.1, 0.1, 1]);
    expect(dark?.modeId).toBe('dark');
  });

  it('falls back to the default mode for unknown modes', () => {
    expect(colorCandidates(index, 'frame-fill', () => 'nope')[0]?.modeId).toBe('light');
  });

  it('skips unpublished variables unless the inventory includes them', () => {
    const unpublished = colorVar('u', 'sem', [1, 0, 0, 1], { published: false, values: { light: { kind: 'color', rgba: [1, 0, 0, 1] } } });
    const strict = buildInventoryIndex(inventory({ collections: [twoModes], variables: [unpublished] }));
    const loose = buildInventoryIndex(inventory({ collections: [twoModes], variables: [unpublished], includesUnpublished: true }));
    expect(strict.suggestible).toHaveLength(0);
    expect(loose.suggestible).toHaveLength(1);
  });
});

describe('multi-brand resolution', () => {
  // Like a multi-brand system: one semantic mode aliasing into a primitive collection whose modes are brands.
  const prim = collection({
    key: 'prim',
    layer: 'primitive',
    modes: [
      { id: 'white', name: 'Marca Blanca' },
      { id: 'brand', name: 'Brand' },
    ],
    defaultModeId: 'white',
  });
  const sem = collection({ key: 'sem', layer: 'semantic', modes: [{ id: 's1', name: 'Mode 1' }], defaultModeId: 's1' });
  const p50 = colorVar('p50', 'prim', [0, 0, 0, 1], {
    scopes: [],
    values: { white: { kind: 'color', rgba: [0.47, 0.46, 0.54, 1] }, brand: { kind: 'color', rgba: [0, 0.537, 0.318, 1] } },
  });
  const brandAction = colorVar('brand-action', 'prim', [0, 0, 0, 1], {
    scopes: [],
    values: {
      white: { kind: 'alias', targetKey: 'p50', resolved: { kind: 'color', rgba: [0.47, 0.46, 0.54, 1] } },
      brand: { kind: 'alias', targetKey: 'p50', resolved: { kind: 'color', rgba: [0, 0.537, 0.318, 1] } },
    },
  });
  const action = colorVar('action', 'sem', [0, 0, 0, 1], {
    values: { s1: { kind: 'alias', targetKey: 'brand-action', resolved: { kind: 'color', rgba: [0.47, 0.46, 0.54, 1] } } },
  });
  const index = buildInventoryIndex(inventory({ collections: [prim, sem], variables: [p50, brandAction, action] }));

  it('resolves semantic aliases with the brand mode of the primitive collection', () => {
    expect(resolveVariable(index, action, () => undefined)).toEqual({ kind: 'color', rgba: [0.47, 0.46, 0.54, 1] });
    expect(resolveVariable(index, action, (k) => (k === 'prim' ? 'brand' : undefined))).toEqual({
      kind: 'color',
      rgba: [0, 0.537, 0.318, 1],
    });
  });

  it('suggests only bindable semantic tokens, valued in the node brand', () => {
    const candidates = colorCandidates(index, 'frame-fill', (k) => (k === 'prim' ? 'brand' : undefined));
    expect(candidates.map((c) => [c.variable.key, c.rgba])).toEqual([['action', [0, 0.537, 0.318, 1]]]);
  });
});

describe('numberCandidates', () => {
  it('filters by type and scope', () => {
    const c = collection({ key: 'c' });
    const gap = { ...colorVar('gap/md', 'c', [0, 0, 0, 1]), type: 'FLOAT' as const, scopes: ['GAP' as const], values: { m1: { kind: 'number' as const, value: 16 } } };
    const radius = { ...gap, key: 'radius/md', scopes: ['CORNER_RADIUS' as const] };
    const index = buildInventoryIndex(inventory({ collections: [c], variables: [gap, radius] }));
    expect(numberCandidates(index, 'gap', () => undefined).map((n) => [n.variable.key, n.value])).toEqual([['gap/md', 16]]);
    expect(numberCandidates(index, 'corner-radius', () => undefined).map((n) => n.variable.key)).toEqual(['radius/md']);
  });
});
