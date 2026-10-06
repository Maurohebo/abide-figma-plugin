import type {
  InvCollection,
  InvValue,
  InvVariable,
  InvVariableType,
  ResolvedValue,
} from '../shared/inventory/schema';
import type { VariableScopeName } from '../shared/scopes';
import { Slicer } from './scheduler';

const SUPPORTED_TYPES = new Set<string>(['COLOR', 'FLOAT', 'STRING', 'BOOLEAN']);
const MAX_ALIAS_DEPTH = 16;

function isAlias(value: unknown): value is VariableAlias {
  return typeof value === 'object' && value !== null && (value as VariableAlias).type === 'VARIABLE_ALIAS';
}

function isColor(value: unknown): value is RGB | RGBA {
  return typeof value === 'object' && value !== null && 'r' in value && 'g' in value && 'b' in value;
}

function isComposedColor(value: unknown): value is VariableComposedColor {
  return typeof value === 'object' && value !== null && 'color' in value && 'opacity' in value;
}

/** Resolves variable values (following aliases across collections and libraries) with caching. */
export class ValueResolver {
  private readonly variables = new Map<string, Promise<Variable | null>>();
  private readonly collections = new Map<string, Promise<VariableCollection | null>>();

  constructor(known: { variables?: Variable[]; collections?: VariableCollection[] } = {}) {
    for (const v of known.variables ?? []) this.variables.set(v.id, Promise.resolve(v));
    for (const c of known.collections ?? []) this.collections.set(c.id, Promise.resolve(c));
  }

  variable(id: string): Promise<Variable | null> {
    let cached = this.variables.get(id);
    if (!cached) {
      cached = figma.variables.getVariableByIdAsync(id).catch(() => null);
      this.variables.set(id, cached);
    }
    return cached;
  }

  collection(id: string): Promise<VariableCollection | null> {
    let cached = this.collections.get(id);
    if (!cached) {
      cached = figma.variables.getVariableCollectionByIdAsync(id).catch(() => null);
      this.collections.set(id, cached);
    }
    return cached;
  }

  /**
   * Value of `raw` for `modeId`. For an alias into another collection the mode
   * mapping is not known without a consumer node, so the target's default mode is
   * used (exact for single-mode primitive collections, the common case).
   */
  async resolve(raw: VariableValue, modeId: string, collectionId: string, depth = 0): Promise<ResolvedValue | null> {
    if (isAlias(raw)) {
      if (depth >= MAX_ALIAS_DEPTH) return null;
      const target = await this.variable(raw.id);
      if (!target) return null;
      let targetMode = modeId;
      if (target.variableCollectionId !== collectionId) {
        const targetCollection = await this.collection(target.variableCollectionId);
        targetMode = targetCollection?.defaultModeId ?? Object.keys(target.valuesByMode)[0] ?? modeId;
      }
      const next = target.valuesByMode[targetMode] ?? Object.values(target.valuesByMode)[0];
      return next === undefined ? null : this.resolve(next, targetMode, target.variableCollectionId, depth + 1);
    }
    if (isComposedColor(raw)) {
      const color = await this.resolve(raw.color as VariableValue, modeId, collectionId, depth + 1);
      const opacity = await this.resolve(raw.opacity as VariableValue, modeId, collectionId, depth + 1);
      if (color?.kind !== 'color') return null;
      const factor = opacity?.kind === 'number' ? (opacity.value > 1 ? opacity.value / 100 : opacity.value) : 1;
      const [r, g, b, a] = color.rgba;
      return { kind: 'color', rgba: [r, g, b, a * factor] };
    }
    if (isColor(raw)) return { kind: 'color', rgba: [raw.r, raw.g, raw.b, 'a' in raw ? raw.a : 1] };
    if (typeof raw === 'number') return { kind: 'number', value: raw };
    if (typeof raw === 'string') return { kind: 'string', value: raw };
    if (typeof raw === 'boolean') return { kind: 'boolean', value: raw };
    return null;
  }

  async serializeValue(raw: VariableValue, modeId: string, collectionId: string): Promise<InvValue | null> {
    if (isAlias(raw)) {
      const target = await this.variable(raw.id);
      return {
        kind: 'alias',
        targetKey: target?.key ?? '',
        targetName: target?.name,
        resolved: await this.resolve(raw, modeId, collectionId),
      };
    }
    return this.resolve(raw, modeId, collectionId);
  }
}

export function serializeCollection(collection: VariableCollection): InvCollection {
  return {
    key: collection.key,
    name: collection.name,
    modes: collection.modes.map((m) => ({ id: m.modeId, name: m.name })),
    defaultModeId: collection.defaultModeId,
    hidden: collection.remote ? false : collection.hiddenFromPublishing,
    layer: 'unknown',
    layerSource: 'detected',
  };
}

export interface SerializeOptions {
  resolver: ValueResolver;
  collectionsById: Map<string, VariableCollection>;
  published: (variable: Variable, collection: VariableCollection) => boolean;
  onProgress?: (done: number, total: number) => void;
}

/** Converts Figma variables to inventory entries. Unsupported types (easing, timing) are counted and skipped. */
export async function serializeVariables(
  variables: Variable[],
  opts: SerializeOptions,
): Promise<{ variables: InvVariable[]; skipped: number }> {
  const slicer = new Slicer();
  const out: InvVariable[] = [];
  let skipped = 0;

  for (let i = 0; i < variables.length; i++) {
    const variable = variables[i]!;
    const collection = opts.collectionsById.get(variable.variableCollectionId);
    if (!collection || !SUPPORTED_TYPES.has(variable.resolvedType)) {
      skipped += 1;
      continue;
    }
    const values: InvVariable['values'] = {};
    for (const mode of collection.modes) {
      const raw = variable.valuesByMode[mode.modeId];
      if (raw === undefined) continue;
      const value = await opts.resolver.serializeValue(raw, mode.modeId, collection.id);
      if (value) values[mode.modeId] = value;
    }
    const hidden = variable.remote ? false : variable.hiddenFromPublishing || collection.hiddenFromPublishing;
    out.push({
      key: variable.key,
      name: variable.name,
      collectionKey: collection.key,
      type: variable.resolvedType as InvVariableType,
      scopes: variable.scopes as VariableScopeName[],
      hidden,
      published: !hidden && opts.published(variable, collection),
      values,
    });
    if (await slicer.maybeYield()) opts.onProgress?.(i + 1, variables.length);
  }
  opts.onProgress?.(variables.length, variables.length);
  return { variables: out, skipped };
}
