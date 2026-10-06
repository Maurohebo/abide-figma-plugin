import { rgbaToHex, sameColor8bit } from '../../../core/color';
import {
  colorCandidates,
  isSuggestible,
  numberCandidates,
  resolveVariable,
  type CandidateRef,
} from '../../../core/inventory-index';
import { byNameAffinity, nameFamily } from '../../../core/naming';
import { scopeAllows, type PropertyKind } from '../../../core/scopes';
import type { Suggestion } from '../../../shared/findings';
import { RULES } from '../../../shared/rules';
import { nodeBindings } from './bindings-cache';
import { nameOrder, nodeModes, numberValue, variableOptions, variableTarget } from './helpers';
import type { Rule, RuleContext, RuleOutput } from './types';

/** A system variable with the same value whose scopes do allow the property. */
async function sameValueSuggestion(
  node: SceneNode,
  ctx: RuleContext,
  variableKey: string,
  field: string,
  kind: PropertyKind,
): Promise<Suggestion | undefined> {
  const index = ctx.index;
  const inv = index?.variablesByKey.get(variableKey);
  if (!index || !inv) return undefined;
  const modes = await nodeModes(node, ctx);
  const value = resolveVariable(index, inv, modes.lookup);
  let matches: CandidateRef[] = [];
  let shown: Suggestion['value'] | undefined;
  if (value?.kind === 'color') {
    matches = colorCandidates(index, kind, modes.lookup).filter((c) => sameColor8bit(c.rgba, value.rgba));
    shown = { kind: 'color', hex: rgbaToHex(value.rgba), opacity: Math.round(value.rgba[3] * 100) / 100 };
  } else if (value?.kind === 'number') {
    matches = numberCandidates(index, kind, modes.lookup).filter((c) => Math.abs(c.value - value.value) < 0.01);
    shown = numberValue(value.value);
  }
  matches = matches.filter((c) => c.variable.key !== variableKey);
  const semantic = matches.filter((c) => c.layer === 'semantic');
  const pool = semantic.length > 0 ? semantic : matches;
  const [best, ...rest] = nameOrder<CandidateRef>(field, kind)?.(pool) ?? pool;
  if (!best || !shown) return undefined;
  return {
    match: 'exact',
    target: variableTarget(best),
    options: variableOptions(best, rest),
    value: shown,
    distance: 0,
    alternatives: rest.length,
  };
}

/** System primitives used directly where a semantic token exists. */
export const primitiveDirectRule: Rule = {
  meta: RULES['tokens/primitive-direct'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    const index = ctx.index;
    if (!index?.hasLayers) return out;

    for (const binding of await nodeBindings(node, ctx)) {
      const variable = await ctx.resolver.variable(binding.aliasId);
      const inv = variable ? index.variablesByKey.get(variable.key) : undefined;
      if (!inv) continue;
      out.checked += 1;
      if (index.collectionsByKey.get(inv.collectionKey)?.layer !== 'primitive') continue;

      const eligible = (index.aliasedBy.get(inv.key) ?? []).filter((v) => {
        const layer = index.collectionsByKey.get(v.collectionKey)?.layer;
        return layer === 'semantic' && isSuggestible(v, index.inventory) && (!binding.kind || scopeAllows(v.scopes, binding.kind));
      });
      const semantic = byNameAffinity(eligible, (v) => v.name, nameFamily(binding.property.field, binding.kind));
      const [best, ...rest] = semantic;
      const collection = best ? index.collectionsByKey.get(best.collectionKey) : undefined;
      out.findings.push({
        property: binding.property,
        current: { kind: 'variable', key: inv.key, name: inv.name },
        suggestion: best && {
          match: 'exact',
          target: { kind: 'variable', key: best.key, name: best.name, collectionName: collection?.name },
          options:
            rest.length > 0
              ? semantic.slice(0, 6).map((v) => ({
                  kind: 'variable' as const,
                  key: v.key,
                  name: v.name,
                  collectionName: index.collectionsByKey.get(v.collectionKey)?.name,
                }))
              : undefined,
          value: { kind: 'variable', key: inv.key, name: inv.name },
          distance: 0,
          alternatives: rest.length,
        },
        message: { key: 'finding.tokens/primitive-direct', params: { name: inv.name } },
      });
    }
    return out;
  },
};

/**
 * Variables bound to a property their scopes don't include (e.g. a text colour on
 * a border). Variables without scopes are hidden from pickers on purpose and skipped.
 */
export const scopeMismatchRule: Rule = {
  meta: RULES['tokens/scope-mismatch'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    for (const binding of await nodeBindings(node, ctx)) {
      if (!binding.kind) continue;
      const variable = await ctx.resolver.variable(binding.aliasId);
      // No scopes means "hidden from pickers" (used through styles), not "meant for nothing": nothing to compare.
      if (!variable || variable.scopes.length === 0) continue;
      out.checked += 1;
      if (scopeAllows(variable.scopes, binding.kind)) continue;
      out.findings.push({
        property: binding.property,
        current: { kind: 'variable', key: variable.key, name: variable.name },
        suggestion: await sameValueSuggestion(node, ctx, variable.key, binding.property.field, binding.kind),
        message: {
          key: 'finding.tokens/scope-mismatch',
          params: { name: variable.name, property: `t:kind.${binding.kind}` },
        },
      });
    }
    return out;
  },
};
