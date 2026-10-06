import type { InvCollection, Inventory, InvVariable, RGBA } from '../../src/shared/inventory/schema';

export function collection(partial: Partial<InvCollection> & { key: string }): InvCollection {
  return {
    name: partial.key,
    modes: [{ id: 'm1', name: 'Light' }],
    defaultModeId: 'm1',
    hidden: false,
    layer: 'unknown',
    layerSource: 'detected',
    ...partial,
  };
}

export function colorVar(key: string, collectionKey: string, rgba: RGBA, partial: Partial<InvVariable> = {}): InvVariable {
  return {
    key,
    name: key,
    collectionKey,
    type: 'COLOR',
    scopes: ['ALL_SCOPES'],
    hidden: false,
    published: true,
    values: { m1: { kind: 'color', rgba } },
    ...partial,
  };
}

export function inventory(partial: Partial<Inventory> = {}): Inventory {
  return {
    format: 'abide-inventory',
    schemaVersion: 1,
    id: 'inv-1',
    name: 'Test DS',
    revision: 1,
    createdAt: '2026-10-05T00:00:00.000Z',
    updatedAt: '2026-10-05T00:00:00.000Z',
    origin: 'registry',
    source: { fileName: 'DS', signature: 'abc', pluginVersion: '0.1.0' },
    coverage: { variables: true, styles: true, components: true },
    includesUnpublished: false,
    collections: [],
    variables: [],
    styles: [],
    components: [],
    ...partial,
  };
}
