import { complianceScore } from '../../core/score';
import type { AuditSummary, Finding } from '../../shared/findings';

/**
 * Summary after findings leave (sign -1: fixed or ignored) or come back (sign +1:
 * restored) the counted set, with the score recomputed. `checked` is unchanged:
 * a fixed or ignored property still counts as inspected.
 */
export function shiftSummary(summary: AuditSummary, findings: Finding[], sign: 1 | -1, ignoredDelta = 0): AuditSummary {
  const next: AuditSummary = {
    ...summary,
    byRule: { ...summary.byRule },
    byCategory: { ...summary.byCategory },
    ignored: Math.max(0, summary.ignored + ignoredDelta),
  };
  for (const f of findings) {
    const key = f.severity === 'error' ? 'errors' : 'warnings';
    next[key] = Math.max(0, next[key] + sign);
    const rule = { ...(next.byRule[f.ruleId] ?? { errors: 0, warnings: 0 }) };
    rule[key] = Math.max(0, rule[key] + sign);
    next.byRule[f.ruleId] = rule;
    const category = { ...(next.byCategory[f.category] ?? { errors: 0, warnings: 0 }) };
    category[key] = Math.max(0, category[key] + sign);
    if (category.errors + category.warnings > 0) next.byCategory[f.category] = category;
    else delete next.byCategory[f.category];
  }
  next.score = complianceScore(next.checked, next.errors, next.warnings);
  return next;
}
