import { RULES } from '../../../shared/rules';
import { boundVariables, isChecked, numberValue, suggestNumber } from './helpers';
import type { Rule, RuleOutput } from './types';

const SIDES = ['strokeTopWeight', 'strokeRightWeight', 'strokeBottomWeight', 'strokeLeftWeight'] as const;

/** Stroke weight without a variable, only where a stroke is visible. */
export const strokeRule: Rule = {
  meta: RULES['stroke/raw'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    if (!('strokes' in node) || !node.strokes.some((p) => p.visible !== false)) return out;
    if (!isChecked(ctx, 'strokeWeight', ...SIDES)) return out;
    const bound = boundVariables(node);
    const weight = node.strokeWeight;

    const report = async (field: string, value: number) =>
      out.findings.push({
        property: { field },
        current: numberValue(value),
        suggestion: await suggestNumber(node, ctx, field, 'stroke-width', value, ctx.settings.thresholds.stroke),
        message: { key: 'finding.stroke/raw', params: { value } },
      });

    if (weight !== figma.mixed) {
      out.checked += 1;
      const isBound = bound.strokeWeight || SIDES.every((s) => bound[s]);
      if (!isBound && weight > 0) await report('strokeWeight', weight);
      return out;
    }
    if (!('strokeTopWeight' in node)) return out;
    for (const side of SIDES) {
      const value = node[side];
      if (value <= 0) continue;
      out.checked += 1;
      if (!bound[side]) await report(side, value);
    }
    return out;
  },
};
