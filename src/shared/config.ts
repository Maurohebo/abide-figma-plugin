import type { RuleId, Severity } from './rules';

export interface RuleConfig {
  enabled: boolean;
  severity: Severity;
}

/**
 * Team rules shipped with an inventory ("profile") and stored in audited files.
 * Fully editable in phase 4; until then only the thresholds are read.
 */
export interface Profile {
  rules: Partial<Record<RuleId, Partial<RuleConfig>>>;
  thresholds?: Partial<Thresholds>;
}

/** How far a raw value may be from a token to still get a "nearest" suggestion. */
export interface Thresholds {
  /** OKLab distance. */
  color: number;
  /** px */
  spacing: number;
  radius: number;
  stroke: number;
  /** Combined text distance (font size px, line height px / 4, style change 2). */
  typography: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  color: 0.08,
  spacing: 4,
  radius: 4,
  stroke: 1,
  typography: 4,
};

/** Raw values that are never reported (0 padding or radius is not a token decision). */
export const EXEMPT_VALUES = {
  spacing: [0],
  radius: [0],
};

/** Settings of one audit run. */
export interface AuditSettings {
  thresholds: Thresholds;
  /**
   * Mode to compare against, per collection key, when the node does not set one
   * (e.g. the brand mode of a multi-brand primitive collection).
   */
  referenceModes: Record<string, string>;
}
