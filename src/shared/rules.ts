export type Severity = 'error' | 'warning';

export type Category =
  | 'color'
  | 'spacing'
  | 'shape'
  | 'typography'
  | 'effects'
  | 'origin'
  | 'components'
  | 'brand'
  | 'tokens';

export const CATEGORIES: Category[] = [
  'color',
  'spacing',
  'shape',
  'typography',
  'effects',
  'origin',
  'components',
  'brand',
  'tokens',
];

/** What a rule needs from the inventory; without it the rule is skipped and reported as such. */
export type RuleNeed = 'variables' | 'styles' | 'components' | 'layers';

export const RULE_IDS = [
  'color/raw',
  'spacing/raw',
  'radius/raw',
  'stroke/raw',
  'typography/raw',
  'effects/raw',
  'origin/foreign-variable',
  'origin/foreign-style',
  'component/foreign-instance',
  'component/detached',
  'component/override',
  'brand/logo',
  'tokens/primitive-direct',
  'tokens/scope-mismatch',
] as const;

export type RuleId = (typeof RULE_IDS)[number];

export interface RuleMeta {
  id: RuleId;
  category: Category;
  defaultSeverity: Severity;
  /** Hard requirements: the rule cannot run without them. */
  needs: RuleNeed[];
}

export const RULES: Record<RuleId, RuleMeta> = {
  'color/raw': { id: 'color/raw', category: 'color', defaultSeverity: 'error', needs: [] },
  'spacing/raw': { id: 'spacing/raw', category: 'spacing', defaultSeverity: 'error', needs: [] },
  'radius/raw': { id: 'radius/raw', category: 'shape', defaultSeverity: 'error', needs: [] },
  'stroke/raw': { id: 'stroke/raw', category: 'shape', defaultSeverity: 'error', needs: [] },
  'typography/raw': { id: 'typography/raw', category: 'typography', defaultSeverity: 'error', needs: [] },
  'effects/raw': { id: 'effects/raw', category: 'effects', defaultSeverity: 'error', needs: [] },
  'origin/foreign-variable': {
    id: 'origin/foreign-variable',
    category: 'origin',
    defaultSeverity: 'error',
    needs: ['variables'],
  },
  'origin/foreign-style': { id: 'origin/foreign-style', category: 'origin', defaultSeverity: 'error', needs: ['styles'] },
  'component/foreign-instance': {
    id: 'component/foreign-instance',
    category: 'components',
    defaultSeverity: 'error',
    needs: ['components'],
  },
  'component/detached': { id: 'component/detached', category: 'components', defaultSeverity: 'error', needs: [] },
  'component/override': { id: 'component/override', category: 'components', defaultSeverity: 'warning', needs: [] },
  'brand/logo': { id: 'brand/logo', category: 'brand', defaultSeverity: 'error', needs: ['components'] },
  'tokens/primitive-direct': {
    id: 'tokens/primitive-direct',
    category: 'tokens',
    defaultSeverity: 'warning',
    needs: ['variables', 'layers'],
  },
  'tokens/scope-mismatch': {
    id: 'tokens/scope-mismatch',
    category: 'tokens',
    defaultSeverity: 'warning',
    needs: [],
  },
};

/** Rules whose findings may carry a suggested variable or style. */
export const SUGGESTING_RULES: ReadonlySet<RuleId> = new Set<RuleId>([
  'color/raw',
  'spacing/raw',
  'radius/raw',
  'stroke/raw',
  'typography/raw',
  'brand/logo',
  'tokens/primitive-direct',
  'tokens/scope-mismatch',
]);

/**
 * Rules whose errors can be ignored too (normally only warnings can): a detached
 * instance is sometimes needed on purpose.
 */
export const IGNORABLE_ERRORS: ReadonlySet<RuleId> = new Set<RuleId>(['component/detached']);

/** Whether a finding of this rule and severity may be ignored. */
export function isIgnorable(ruleId: RuleId, severity: Severity): boolean {
  return severity === 'warning' || IGNORABLE_ERRORS.has(ruleId);
}
