import type { InventoryIndex } from '../../../core/inventory-index';
import type { AuditSettings } from '../../../shared/config';
import type { Finding } from '../../../shared/findings';
import type { RuleMeta } from '../../../shared/rules';
import type { AuditResolver } from '../resolver';

export interface RuleContext {
  index: InventoryIndex | null;
  resolver: AuditResolver;
  /**
   * Inside an instance, only overridden fields belong to the audited file (the rest
   * comes from the main component). null outside instances: check everything.
   */
  overridden: ReadonlySet<string> | null;
  /** Nearest instance containing the node (the node itself when it is an instance). */
  instance: InstanceNode | null;
  /** True when the node lives inside another instance, i.e. it is part of that component. */
  nested: boolean;
  settings: AuditSettings;
  /** Shared across the whole audit (suggestion caches). */
  memo: Map<string, unknown>;
  /** Shared by all rules for the current node only. */
  nodeCache: Map<string, unknown>;
  /** Enabled library collections: collection key → library name. */
  libraries: Map<string, string>;
}

/** What a rule reports for one node; the engine adds id, node and rule. */
export type FindingDraft = Pick<Finding, 'property' | 'current' | 'suggestion' | 'message' | 'request'> & {
  /** Overrides the rule's default severity for this finding. */
  severity?: Finding['severity'];
};

export interface RuleOutput {
  findings: FindingDraft[];
  /** Properties inspected, compliant or not (denominator of the score). */
  checked: number;
}

/** Every rule is an independent module with this shape. */
export interface Rule {
  meta: RuleMeta;
  check(node: SceneNode, ctx: RuleContext): Promise<RuleOutput>;
}
