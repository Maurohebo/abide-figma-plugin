import type {
  InvCollection,
  InvComponent,
  Inventory,
  InvStyle,
  InvVariable,
  Layer,
  ResolvedValue,
  RGBA,
} from '../shared/inventory/schema';
import { buildBrandIndex, type BrandIndex } from './brand';
import { rgbaToHex, rgbToOklab, type Oklab } from './color';
import { hasTokenLayers } from './layers';
import { scopeAllows, type PropertyKind } from './scopes';

/** Lookup tables built once per audit from an inventory. */
export interface InventoryIndex {
  inventory: Inventory;
  variablesByKey: Map<string, InvVariable>;
  collectionsByKey: Map<string, InvCollection>;
  stylesByKey: Map<string, InvStyle>;
  componentsByKey: Map<string, InvComponent>;
  /** Variables that alias each variable key, to suggest the semantic token for a primitive. */
  aliasedBy: Map<string, InvVariable[]>;
  /** Variables a consumer file can bind (see isSuggestible). */
  suggestible: InvVariable[];
  hasLayers: boolean;
  brand: BrandIndex;
}

/** Inventory mode id a node uses for a collection, or undefined to use the fallback. */
export type ModeLookup = (collectionKey: string) => string | undefined;

/** Variables a consumer file can actually bind: published (unless the inventory says otherwise), visible, with scopes. */
export function isSuggestible(variable: InvVariable, inventory: Pick<Inventory, 'includesUnpublished'>): boolean {
  if (variable.hidden || variable.scopes.length === 0) return false;
  return variable.published || inventory.includesUnpublished;
}

export function buildInventoryIndex(inventory: Inventory): InventoryIndex {
  const aliasedBy = new Map<string, InvVariable[]>();
  for (const variable of inventory.variables) {
    const targets = new Set<string>();
    for (const value of Object.values(variable.values)) if (value.kind === 'alias') targets.add(value.targetKey);
    for (const target of targets) aliasedBy.set(target, [...(aliasedBy.get(target) ?? []), variable]);
  }
  return {
    inventory,
    variablesByKey: new Map(inventory.variables.map((v) => [v.key, v])),
    collectionsByKey: new Map(inventory.collections.map((c) => [c.key, c])),
    stylesByKey: new Map(inventory.styles.map((s) => [s.key, s])),
    componentsByKey: new Map(inventory.components.map((c) => [c.key, c])),
    aliasedBy,
    suggestible: inventory.variables.filter((v) => isSuggestible(v, inventory)),
    hasLayers: hasTokenLayers(inventory.collections),
    brand: buildBrandIndex(inventory),
  };
}

export function modeIdFor(collection: InvCollection, lookup: ModeLookup): string {
  const requested = lookup(collection.key);
  return requested && collection.modes.some((m) => m.id === requested) ? requested : collection.defaultModeId;
}

/**
 * Value of a variable for the modes a node is using, following aliases through
 * every collection. This matters for multi-brand systems where the semantic
 * layer has one mode and the brand is chosen by the mode of the primitive
 * collection it aliases into. Falls back to the value resolved at registration.
 */
export function resolveVariable(index: InventoryIndex, variable: InvVariable, lookup: ModeLookup, depth = 0): ResolvedValue | null {
  const collection = index.collectionsByKey.get(variable.collectionKey);
  const modeId = collection ? modeIdFor(collection, lookup) : Object.keys(variable.values)[0];
  const value =
    (modeId !== undefined ? variable.values[modeId] : undefined) ??
    (collection ? variable.values[collection.defaultModeId] : undefined);
  if (!value) return null;
  if (value.kind !== 'alias') return value;
  const target = index.variablesByKey.get(value.targetKey);
  if (target && depth < 16) return resolveVariable(index, target, lookup, depth + 1) ?? value.resolved;
  return value.resolved;
}

export interface CandidateRef {
  layer: Layer;
  variable: InvVariable;
  collection: InvCollection;
  modeId: string;
}

export interface ColorCandidateRef extends CandidateRef {
  rgba: RGBA;
  lab: Oklab;
}

export interface NumberCandidateRef extends CandidateRef {
  value: number;
}

const labCache = new Map<string, Oklab>();
function labOf(rgba: RGBA): Oklab {
  const key = rgbaToHex(rgba, true);
  let lab = labCache.get(key);
  if (!lab) {
    lab = rgbToOklab(rgba);
    labCache.set(key, lab);
  }
  return lab;
}

function candidates<T>(
  index: InventoryIndex,
  type: InvVariable['type'],
  kind: PropertyKind,
  lookup: ModeLookup,
  pick: (value: ResolvedValue) => T | null,
): (CandidateRef & { picked: T })[] {
  const out: (CandidateRef & { picked: T })[] = [];
  for (const variable of index.suggestible) {
    if (variable.type !== type || !scopeAllows(variable.scopes, kind)) continue;
    const collection = index.collectionsByKey.get(variable.collectionKey);
    if (!collection) continue;
    const resolved = resolveVariable(index, variable, lookup);
    const picked = resolved ? pick(resolved) : null;
    if (picked === null) continue;
    out.push({ layer: collection.layer, variable, collection, modeId: modeIdFor(collection, lookup), picked });
  }
  return out;
}

/** Scope-compatible colour variables with their value in the node's modes. */
export function colorCandidates(index: InventoryIndex, kind: PropertyKind, lookup: ModeLookup): ColorCandidateRef[] {
  return candidates(index, 'COLOR', kind, lookup, (v) => (v.kind === 'color' ? v.rgba : null)).map(({ picked, ...c }) => ({
    ...c,
    rgba: picked,
    lab: labOf(picked),
  }));
}

/** Scope-compatible number variables with their value in the node's modes. */
export function numberCandidates(index: InventoryIndex, kind: PropertyKind, lookup: ModeLookup): NumberCandidateRef[] {
  return candidates(index, 'FLOAT', kind, lookup, (v) => (v.kind === 'number' ? v.value : null)).map(({ picked, ...c }) => ({
    ...c,
    value: picked,
  }));
}

/** Display name of an inventory component: "Set · Variant" for variants. */
export function componentDisplayName(index: InventoryIndex, key: string, fallback: string): string {
  const component = index.componentsByKey.get(key);
  if (!component) return fallback;
  const set = component.setKey ? index.componentsByKey.get(component.setKey) : undefined;
  return set ? `${set.name} · ${component.name}` : component.name;
}
