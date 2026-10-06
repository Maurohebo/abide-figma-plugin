import { isBrandName } from '../../../core/brand';
import { componentDisplayName, numberCandidates, type ModeLookup } from '../../../core/inventory-index';
import { matchNumber } from '../../../core/match';
import { byNameAffinity, nameFamily } from '../../../core/naming';
import { overrideFieldsOf } from '../../../core/overrides';
import type { PropertyKind } from '../../../core/scopes';
import type { CandidateRef } from '../../../core/inventory-index';
import type { Suggestion, SuggestionTarget, ValueRef } from '../../../shared/findings';
import type { RuleContext } from './types';

export function isChecked(ctx: RuleContext, ...fields: string[]): boolean {
  if (ctx.overridden === null) return true;
  return fields.some((f) => overrideFieldsOf(f).some((o) => ctx.overridden!.has(o)));
}

export async function cached<T>(ctx: RuleContext, key: string, compute: () => Promise<T> | T): Promise<T> {
  if (!ctx.nodeCache.has(key)) ctx.nodeCache.set(key, await compute());
  return ctx.nodeCache.get(key) as T;
}

export interface NodeModes {
  lookup: ModeLookup;
  /** Stable key of the node's modes, for suggestion caches. */
  key: string;
}

/** Modes in effect on the node per inventory collection, falling back to the team's reference modes. */
export function nodeModes(node: SceneNode, ctx: RuleContext): Promise<NodeModes> {
  return cached(ctx, 'modes', async () => {
    const modes = ctx.index ? await ctx.resolver.modesFor(node, ctx.index) : new Map<string, string>();
    const reference = ctx.settings.referenceModes;
    return {
      lookup: (key: string) => modes.get(key) ?? reference[key],
      key: [...modes].map((m) => m.join('=')).sort().join(','),
    };
  });
}

export function hasStyle(styleId: unknown): boolean {
  return typeof styleId === 'string' && styleId !== '';
}

export function numberValue(value: number): ValueRef {
  return { kind: 'number', value: Math.round(value * 100) / 100 };
}

export function boundVariables(node: SceneNode): Record<string, unknown> {
  return ((node as { boundVariables?: Record<string, unknown> }).boundVariables ?? {}) as Record<string, unknown>;
}

/** Max options offered when several variables are equally good. */
const MAX_OPTIONS = 6;

export function variableTarget(c: CandidateRef): SuggestionTarget {
  return {
    kind: 'variable',
    key: c.variable.key,
    name: c.variable.name,
    collectionName: c.collection.name,
    modeName: c.collection.modes.find((m) => m.id === c.modeId)?.name,
  };
}

export function variableOptions(best: CandidateRef, alternatives: CandidateRef[]): SuggestionTarget[] | undefined {
  return alternatives.length > 0 ? [best, ...alternatives].slice(0, MAX_OPTIONS).map(variableTarget) : undefined;
}

/** Orders equally good variables by how well their names fit the property ("Padding/xs" for a padding). */
export function nameOrder<T extends { variable: { name: string } }>(field: string, kind: PropertyKind | null): ((list: T[]) => T[]) | undefined {
  const family = nameFamily(field, kind);
  return family ? (list) => byNameAffinity(list, (c) => c.variable.name, family) : undefined;
}

/** Nearest or exact number variable for a raw value, cached per audit. */
export async function suggestNumber(
  node: SceneNode,
  ctx: RuleContext,
  field: string,
  kind: PropertyKind,
  value: number,
  maxDistance: number,
): Promise<Suggestion | undefined> {
  const index = ctx.index;
  if (!index) return undefined;
  const modes = await nodeModes(node, ctx);
  const memoKey = `number|${kind}|${nameFamily(field, kind)}|${value}|${maxDistance}|${modes.key}`;
  if (ctx.memo.has(memoKey)) return ctx.memo.get(memoKey) as Suggestion | undefined;

  const result = matchNumber(value, numberCandidates(index, kind, modes.lookup), {
    maxDistance,
    preferLayer: index.hasLayers ? 'semantic' : null,
    order: nameOrder(field, kind),
  });
  const suggestion: Suggestion | undefined = result ? {
    match: result.match,
    target: variableTarget(result.candidate),
    options: variableOptions(result.candidate, result.alternatives),
    value: numberValue(result.candidate.value),
    distance: result.distance,
    alternatives: result.alternatives.length,
  } : undefined;
  ctx.memo.set(memoKey, suggestion);
  return suggestion;
}

/** Whether a main component belongs to the system (by key, or its set's key). Without component data: any library component. */
export function isSystemComponent(ctx: RuleContext, main: ComponentNode): boolean {
  const index = ctx.index;
  if (!index?.inventory.coverage.components) return main.remote;
  if (index.componentsByKey.has(main.key)) return true;
  const parent = main.parent;
  return parent?.type === 'COMPONENT_SET' && index.componentsByKey.has(parent.key);
}

/** Component named as a brand asset (variants: by their set's name), e.g. "Logo Seguros Bolívar". */
export function isLogoComponent(main: ComponentNode): boolean {
  const parent = main.parent;
  return isBrandName(parent?.type === 'COMPONENT_SET' ? parent.name : main.name);
}

export function componentName(ctx: RuleContext, main: ComponentNode): string {
  const parent = main.parent;
  const fallback = parent?.type === 'COMPONENT_SET' ? `${parent.name} · ${main.name}` : main.name;
  return ctx.index ? componentDisplayName(ctx.index, main.key, fallback) : fallback;
}

/** Translated list param (see MessageRef). */
export function tList(prefix: string, keys: readonly string[]): string {
  return `t:${keys.map((k) => `${prefix}.${k}`).join(',')}`;
}
