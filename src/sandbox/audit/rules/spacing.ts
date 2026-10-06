import { EXEMPT_VALUES } from '../../../shared/config';
import { RULES } from '../../../shared/rules';
import { boundVariables, isChecked, numberValue, suggestNumber } from './helpers';
import type { Rule, RuleOutput } from './types';

const PADDINGS = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const;

/** Auto layout padding and gaps without a variable. */
export const spacingRule: Rule = {
  meta: RULES['spacing/raw'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    if (!('layoutMode' in node) || node.layoutMode === 'NONE') return out;

    const fields: string[] = [...PADDINGS];
    if (node.layoutMode === 'GRID') fields.push('gridRowGap', 'gridColumnGap');
    else {
      if (node.primaryAxisAlignItems !== 'SPACE_BETWEEN') fields.push('itemSpacing');
      if (node.layoutWrap === 'WRAP' && node.counterAxisSpacing !== null) fields.push('counterAxisSpacing');
    }

    const bound = boundVariables(node);
    for (const field of fields) {
      if (!isChecked(ctx, field)) continue;
      const value = (node as unknown as Record<string, unknown>)[field];
      if (typeof value !== 'number') continue;
      out.checked += 1;
      if (bound[field] || EXEMPT_VALUES.spacing.includes(value)) continue;
      out.findings.push({
        property: { field },
        current: numberValue(value),
        suggestion: await suggestNumber(node, ctx, field, 'gap', value, ctx.settings.thresholds.spacing),
        message: { key: 'finding.spacing/raw', params: { field: `t:field.${field}`, value } },
      });
    }
    return out;
  },
};
