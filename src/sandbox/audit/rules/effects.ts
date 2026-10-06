import { RULES } from '../../../shared/rules';
import { hasStyle, isChecked, tList } from './helpers';
import type { Rule, RuleOutput } from './types';

const SHADOW_FIELDS = ['color', 'radius', 'spread', 'offsetX', 'offsetY'];

function fullyBound(effect: Effect): boolean {
  const bound = ((effect as { boundVariables?: Record<string, unknown> }).boundVariables ?? {}) as Record<string, unknown>;
  const fields = effect.type === 'DROP_SHADOW' || effect.type === 'INNER_SHADOW' ? SHADOW_FIELDS : ['radius'];
  return fields.every((f) => bound[f]);
}

/** Shadows and blurs without an effect style (unless every value is a variable). */
export const effectsRule: Rule = {
  meta: RULES['effects/raw'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    if (!('effects' in node) || !isChecked(ctx, 'effects', 'effectStyleId')) return out;
    const effects = node.effects.filter((e) => e.visible);
    if (effects.length === 0) return out;
    out.checked += 1;
    if (hasStyle(node.effectStyleId) || effects.every(fullyBound)) return out;
    const types = [...new Set(effects.map((e) => e.type))];
    out.findings.push({
      property: { field: 'effects' },
      current: { kind: 'text', value: types.join(', ') },
      message: { key: 'finding.effects/raw', params: { effects: tList('effect', types) } },
    });
    return out;
  },
};
