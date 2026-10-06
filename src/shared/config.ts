import { RULE_IDS, RULES, type RuleId, type Severity } from './rules';

export interface RuleConfig {
  enabled: boolean;
  severity: Severity;
}

/**
 * Rule settings. The system's profile travels with its inventory (set when
 * registering); an audited file can adjust it with its own profile. Only the
 * fields a profile sets override the layer below: file > system > defaults.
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

/** Where a rule's effective setting comes from. */
export type ProfileSource = 'default' | 'system' | 'document';

export interface EffectiveRule extends RuleConfig {
  source: ProfileSource;
}

export interface EffectiveProfile {
  rules: Record<RuleId, EffectiveRule>;
  thresholds: Thresholds;
}

/** Combines defaults, the system's profile and the file's profile. */
export function resolveProfile(system?: Profile | null, document?: Profile | null): EffectiveProfile {
  const rules = {} as Record<RuleId, EffectiveRule>;
  for (const id of RULE_IDS) {
    const sys = system?.rules[id] ?? {};
    const doc = document?.rules[id] ?? {};
    const sets = (c: Partial<RuleConfig>) => c.enabled !== undefined || c.severity !== undefined;
    rules[id] = {
      enabled: doc.enabled ?? sys.enabled ?? true,
      severity: doc.severity ?? sys.severity ?? RULES[id].defaultSeverity,
      source: sets(doc) ? 'document' : sets(sys) ? 'system' : 'default',
    };
  }
  return { rules, thresholds: { ...DEFAULT_THRESHOLDS, ...system?.thresholds, ...document?.thresholds } };
}

/**
 * Severity of a finding under the profile. A rule lowered to "warning" reports
 * only warnings; otherwise a finding keeps the severity its rule chose for it
 * (e.g. a requested instance stays a warning when the rule is raised to "error").
 */
export function findingSeverity(id: RuleId, rule: RuleConfig, chosen: Severity | undefined): Severity {
  if (rule.severity === 'warning' && RULES[id].defaultSeverity === 'error') return 'warning';
  return chosen ?? rule.severity;
}

/** Drops empty entries so a profile only lists what it changes; null when it changes nothing. */
export function compactProfile(profile: Profile | null | undefined): Profile | null {
  if (!profile) return null;
  const rules: Profile['rules'] = {};
  for (const [id, config] of Object.entries(profile.rules) as [RuleId, Partial<RuleConfig>][]) {
    const entry: Partial<RuleConfig> = {};
    if (config.enabled !== undefined) entry.enabled = config.enabled;
    if (config.severity !== undefined) entry.severity = config.severity;
    if (Object.keys(entry).length > 0) rules[id] = entry;
  }
  const thresholds = Object.fromEntries(
    Object.entries(profile.thresholds ?? {}).filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && v >= 0),
  ) as Partial<Thresholds>;
  const hasThresholds = Object.keys(thresholds).length > 0;
  if (Object.keys(rules).length === 0 && !hasThresholds) return null;
  return hasThresholds ? { rules, thresholds } : { rules };
}
