import type { VariableScopeName } from '../scopes';
import type { Profile } from '../config';

/**
 * Inventory of a design system. Serialized as JSON for export/import, so every
 * change to this shape must bump INVENTORY_SCHEMA_VERSION and add a migration in
 * ./migrate.ts.
 */
export const INVENTORY_SCHEMA_VERSION = 1 as const;
export const INVENTORY_FORMAT = 'abide-inventory' as const;

/** 'registry': scanned inside the design system file. 'library-import': built from an enabled library (variables only). */
export type InventoryOrigin = 'registry' | 'library-import';

export interface Inventory {
  format: typeof INVENTORY_FORMAT;
  schemaVersion: typeof INVENTORY_SCHEMA_VERSION;
  /** Stable across revisions of the same design system. */
  id: string;
  name: string;
  /** Incremented each time the same design system is registered again. */
  revision: number;
  versionLabel?: string;
  createdAt: string;
  updatedAt: string;
  origin: InventoryOrigin;
  source: {
    fileName: string;
    libraryName?: string;
    /** Hash of the asset keys, used to recognise the same system on re-registration. */
    signature: string;
    pluginVersion: string;
  };
  /** Which asset kinds this inventory actually lists; rules needing a missing kind are skipped. */
  coverage: { variables: boolean; styles: boolean; components: boolean };
  /** When true, assets that are not published count as part of the system (useful for testing). */
  includesUnpublished: boolean;
  collections: InvCollection[];
  variables: InvVariable[];
  styles: InvStyle[];
  components: InvComponent[];
  profile?: Profile;
}

export type Layer = 'primitive' | 'semantic' | 'unknown';

export interface InvMode {
  id: string;
  name: string;
}

export interface InvCollection {
  key: string;
  name: string;
  modes: InvMode[];
  defaultModeId: string;
  hidden: boolean;
  layer: Layer;
  layerSource: 'detected' | 'user';
}

export type InvVariableType = 'COLOR' | 'FLOAT' | 'STRING' | 'BOOLEAN';

/** Channels in 0..1. */
export type RGBA = [number, number, number, number];

export type ResolvedValue =
  | { kind: 'color'; rgba: RGBA }
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'boolean'; value: boolean };

export type InvValue =
  | ResolvedValue
  | { kind: 'alias'; targetKey: string; targetName?: string; resolved: ResolvedValue | null };

export interface InvVariable {
  key: string;
  name: string;
  collectionKey: string;
  type: InvVariableType;
  scopes: VariableScopeName[];
  hidden: boolean;
  published: boolean;
  /** Keyed by InvMode.id of the variable's collection. */
  values: Record<string, InvValue>;
}

export type InvStyleType = 'PAINT' | 'TEXT' | 'EFFECT' | 'GRID';

export type StyleSummary =
  | { kind: 'paint'; colors: RGBA[] }
  | {
      kind: 'text';
      fontFamily: string;
      fontStyle: string;
      fontSize: number;
      lineHeight: { unit: 'AUTO' } | { unit: 'PIXELS' | 'PERCENT'; value: number };
      letterSpacing: { unit: 'PIXELS' | 'PERCENT'; value: number };
    }
  | { kind: 'effect'; effects: string[] };

export interface InvStyle {
  key: string;
  name: string;
  type: InvStyleType;
  published: boolean;
  summary?: StyleSummary;
}

export interface InvComponent {
  key: string;
  name: string;
  kind: 'COMPONENT' | 'COMPONENT_SET';
  published: boolean;
  /** For variants: key of the parent component set. */
  setKey?: string;
  variant?: Record<string, string>;
}

/** Lightweight listing entry, used by the catalog and the selection screen. */
export interface InventorySummary {
  id: string;
  name: string;
  revision: number;
  versionLabel?: string;
  updatedAt: string;
  origin: InventoryOrigin;
  libraryName?: string;
  sourceFileName: string;
  signature: string;
  coverage: Inventory['coverage'];
  /** Variable collection keys, to match the summary against enabled libraries. */
  collectionKeys: string[];
  counts: { collections: number; variables: number; styles: number; components: number };
}

export function summarizeInventory(inv: Inventory): InventorySummary {
  return {
    id: inv.id,
    name: inv.name,
    revision: inv.revision,
    versionLabel: inv.versionLabel,
    updatedAt: inv.updatedAt,
    origin: inv.origin,
    libraryName: inv.source.libraryName,
    sourceFileName: inv.source.fileName,
    signature: inv.source.signature,
    coverage: inv.coverage,
    collectionKeys: inv.collections.map((c) => c.key),
    counts: {
      collections: inv.collections.length,
      variables: inv.variables.length,
      styles: inv.styles.length,
      components: inv.components.length,
    },
  };
}
