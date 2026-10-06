import type { Finding } from '../../shared/findings';
import { SUGGESTING_RULES } from '../../shared/rules';

/** Findings whose suggestion the plugin can bind (effects are not supported yet). */
export function canApply(f: Finding): boolean {
  const s = f.suggestion;
  if (!s || !SUGGESTING_RULES.has(f.ruleId)) return false;
  // Logos are replaced by an instance, not bound (see replaceLogo).
  if (s.target.kind === 'component') return false;
  if (s.target.kind === 'style') return f.ruleId === 'typography/raw' && f.property.field === 'textStyleId';
  return f.property.field !== 'effects';
}

/** Safe for "apply all": exact and unambiguous. Nearest or ambiguous ones are applied one by one. */
export function canApplyInBulk(f: Finding): boolean {
  return canApply(f) && f.suggestion!.match === 'exact' && f.suggestion!.alternatives === 0;
}
