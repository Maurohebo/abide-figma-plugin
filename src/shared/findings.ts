import type { Category, RuleId, Severity } from './rules';

// Message params whose value starts with "t:" are translated by the UI:
// "t:group.radius,group.fill" → "Radio, Relleno".

/** i18n reference: the sandbox never produces user-facing text, only keys and params. */
export interface MessageRef {
  key: string;
  params?: Record<string, string | number>;
}

export interface NodeRef {
  id: string;
  name: string;
  type: string;
  pageId: string;
  pageName: string;
}

export interface PropertyRef {
  /** Figma field name: 'fills', 'strokes', 'paddingLeft', 'fontSize'... */
  field: string;
  /** Paint / effect index inside the array field. */
  index?: number;
  /** Gradient stop index. */
  stop?: number;
  /** Text range [start, end) for per-segment properties. */
  range?: [number, number];
  /** Groups of properties involved (e.g. override groups 'radius', 'fill'). */
  groups?: string[];
}

export type ValueRef =
  | { kind: 'color'; hex: string; opacity: number }
  | { kind: 'number'; value: number }
  | { kind: 'variable'; key: string; name: string }
  | { kind: 'style'; key: string; name: string }
  | { kind: 'component'; key: string; name: string }
  | { kind: 'text'; value: string };

export interface SuggestionTarget {
  kind: 'variable' | 'style' | 'component';
  key: string;
  name: string;
  collectionName?: string;
  modeName?: string;
}

export interface Suggestion {
  /** 'exact': same value. 'nearest': closest value within the configured threshold. */
  match: 'exact' | 'nearest';
  target: SuggestionTarget;
  /** The target plus equally good alternatives (up to a few), for the user to choose from. */
  options?: SuggestionTarget[];
  value: ValueRef;
  distance: number;
  /** Other candidates equally good; > 0 on an exact match means it is ambiguous. */
  alternatives: number;
}

export interface Finding {
  id: string;
  ruleId: RuleId;
  category: Category;
  severity: Severity;
  node: NodeRef;
  property: PropertyRef;
  current: ValueRef;
  suggestion?: Suggestion;
  message: MessageRef;
  /** Warning ignored for this layer and rule (stored in the file). Not counted in the summary. */
  ignored?: boolean;
  /** Detached layer kept on purpose while the missing instance is requested from the system team. */
  request?: InstanceRequest;
}

export interface InstanceRequest {
  note: string;
  at: string;
}

export type NoticeCode =
  | 'no-inventory'
  | 'inventory-partial'
  | 'library-not-enabled'
  | 'rules-skipped'
  | 'rules-disabled'
  | 'empty-selection'
  | 'findings-capped'
  | 'no-effect-styles'
  | 'libraries-unavailable';

export interface AuditNotice {
  code: NoticeCode;
  level: 'info' | 'warning';
  params?: Record<string, string | number>;
}

export type AuditScope = 'selection' | 'page' | 'document';

export interface CountBySeverity {
  errors: number;
  warnings: number;
}

export interface AuditSummary {
  scope: AuditScope;
  /** Number of properties inspected by the rules (denominator of the score). */
  checked: number;
  /** Properties inspected per rule, to show what each rule looked at. */
  checkedByRule: Partial<Record<RuleId, number>>;
  errors: number;
  warnings: number;
  /** 0..100, or null when nothing was checked. */
  score: number | null;
  byRule: Partial<Record<RuleId, CountBySeverity>>;
  byCategory: Partial<Record<Category, CountBySeverity>>;
  /** Warnings hidden because they were ignored. */
  ignored: number;
  nodesVisited: number;
  pagesVisited: number;
  durationMs: number;
  cancelled: boolean;
  rulesRun: RuleId[];
  /** Not run: the inventory lacks what they need. */
  rulesSkipped: RuleId[];
  /** Not run: turned off in the profile. */
  rulesDisabled: RuleId[];
}
