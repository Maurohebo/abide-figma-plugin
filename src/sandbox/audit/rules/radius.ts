import { numberCandidates } from '../../../core/inventory-index';
import { EXEMPT_VALUES } from '../../../shared/config';
import type { Suggestion } from '../../../shared/findings';
import { RULES } from '../../../shared/rules';
import { boundVariables, isChecked, nodeModes, numberValue, suggestNumber } from './helpers';
import type { Rule, RuleContext, RuleOutput } from './types';

const CORNERS = ['topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius'] as const;

/**
 * A radius of at least half the shorter side draws a pill/circle, whatever the
 * exact number: suggest the system's largest radius token if it also does.
 */
async function pillSuggestion(node: SceneNode, ctx: RuleContext, value: number): Promise<Suggestion | undefined> {
  if (!ctx.index || !('width' in node)) return undefined;
  const half = Math.min(node.width, node.height) / 2;
  if (half <= 0 || value < half) return undefined;
  const modes = await nodeModes(node, ctx);
  const pills = numberCandidates(ctx.index, 'corner-radius', modes.lookup).filter((c) => c.value >= half);
  if (pills.length === 0) return undefined;
  const best = pills.reduce((a, b) => (b.value > a.value ? b : a));
  return {
    match: 'nearest',
    target: { kind: 'variable', key: best.variable.key, name: best.variable.name, collectionName: best.collection.name },
    value: numberValue(best.value),
    distance: 0,
    alternatives: 0,
  };
}

async function report(node: SceneNode, ctx: RuleContext, out: RuleOutput, field: string, value: number) {
  out.findings.push({
    property: { field },
    current: numberValue(value),
    suggestion:
      (await suggestNumber(node, ctx, field, 'corner-radius', value, ctx.settings.thresholds.radius)) ??
      (await pillSuggestion(node, ctx, value)),
    message: { key: 'finding.radius/raw', params: { field: `t:field.${field}`, value } },
  });
}

/** Corner radius without a variable. */
export const radiusRule: Rule = {
  meta: RULES['radius/raw'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    if (!('cornerRadius' in node) || !isChecked(ctx, 'cornerRadius', ...CORNERS)) return out;
    const bound = boundVariables(node);
    const radius = node.cornerRadius;

    if (typeof radius === 'number') {
      out.checked += 1;
      const isBound = bound.cornerRadius || CORNERS.every((c) => bound[c]);
      if (!isBound && !EXEMPT_VALUES.radius.includes(radius)) await report(node, ctx, out, 'cornerRadius', radius);
      return out;
    }
    if (radius !== figma.mixed || !('topLeftRadius' in node)) return out;
    for (const corner of CORNERS) {
      const value = node[corner] ?? 0;
      out.checked += 1;
      if (bound[corner] || EXEMPT_VALUES.radius.includes(value)) continue;
      await report(node, ctx, out, corner, value);
    }
    return out;
  },
};
