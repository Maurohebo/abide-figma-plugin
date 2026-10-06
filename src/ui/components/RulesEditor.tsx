import { useState } from 'react';
import {
  DEFAULT_THRESHOLDS,
  resolveProfile,
  type Profile,
  type RuleConfig,
  type Thresholds,
} from '../../shared/config';
import { CATEGORIES, RULE_IDS, RULES, type RuleId, type Severity } from '../../shared/rules';
import { useT } from '../i18n/use-t';
import { Badge, Button } from './ui';

const THRESHOLD_KEYS: (keyof Thresholds)[] = ['spacing', 'radius', 'stroke', 'color', 'typography'];

interface RulesEditorProps {
  /** Layer below the edited one (the system's profile when editing a file); null for none. */
  base: Profile | null;
  /** The edited layer. */
  value: Profile | null;
  onChange: (next: Profile | null) => void;
  readOnly?: boolean;
}

/** Number of settings a profile changes. */
export function profileChanges(profile: Profile | null | undefined): number {
  if (!profile) return 0;
  return Object.keys(profile.rules).length + Object.keys(profile.thresholds ?? {}).length;
}

function ThresholdField({
  label,
  inherited,
  value,
  onCommit,
  disabled,
}: {
  label: string;
  inherited: number;
  value: number | undefined;
  onCommit: (value: number | undefined) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  const commit = () => {
    const trimmed = text.trim().replace(',', '.');
    const parsed = trimmed === '' ? undefined : Number(trimmed);
    if (parsed !== undefined && (!Number.isFinite(parsed) || parsed < 0)) {
      setText(value === undefined ? '' : String(value));
      return;
    }
    if (parsed !== value) onCommit(parsed);
  };
  return (
    <label className="flex items-center gap-2">
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
      <input
        inputMode="decimal"
        disabled={disabled}
        value={text}
        placeholder={String(inherited)}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        className="h-6 w-16 rounded border border-line bg-surface px-1.5 text-right outline-none focus:border-line-selected disabled:opacity-50"
      />
    </label>
  );
}

/**
 * Turns rules on and off, sets their severity and the "nearest" tolerances for
 * one profile layer. Values equal to the layer below are dropped, so the layer
 * keeps inheriting them.
 */
export function RulesEditor({ base, value, onChange, readOnly }: RulesEditorProps) {
  const t = useT();
  const inherited = resolveProfile(base, null);
  const effective = resolveProfile(base, value);

  const setRule = (id: RuleId, patch: Partial<RuleConfig>) => {
    const below = inherited.rules[id];
    const next: Partial<RuleConfig> = { ...value?.rules[id], ...patch };
    if (next.enabled === below.enabled) delete next.enabled;
    if (next.severity === below.severity) delete next.severity;
    onChange({ ...value, rules: { ...value?.rules, [id]: next } });
  };
  const resetRule = (id: RuleId) => {
    const rules = { ...value?.rules };
    delete rules[id];
    onChange({ ...value, rules });
  };
  const setThreshold = (key: keyof Thresholds, n: number | undefined) => {
    const thresholds = { ...value?.thresholds };
    if (n === undefined || n === inherited.thresholds[key]) delete thresholds[key];
    else thresholds[key] = n;
    onChange({ rules: value?.rules ?? {}, thresholds });
  };

  return (
    <div className="flex flex-col gap-3">
      {CATEGORIES.map((category) => {
        const ids = RULE_IDS.filter((id) => RULES[id].category === category);
        if (ids.length === 0) return null;
        return (
          <div key={category} className="flex flex-col gap-1.5">
            <h3 className="text-fg-secondary">{t(`category.${category}`)}</h3>
            {ids.map((id) => {
              const rule = effective.rules[id];
              const changed = value?.rules[id] !== undefined;
              const fromSystem = !changed && base?.rules[id] !== undefined;
              return (
                <div key={id} className="flex items-start gap-2">
                  <label className="flex min-w-0 flex-1 items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={rule.enabled}
                      disabled={readOnly}
                      onChange={(e) => setRule(id, { enabled: e.target.checked })}
                    />
                    <span className={rule.enabled ? '[overflow-wrap:anywhere]' : 'text-fg-tertiary [overflow-wrap:anywhere]'}>
                      {t(`rule.${id}`)}
                    </span>
                  </label>
                  {changed && <Badge tone="brand">{t('rules.source.changed')}</Badge>}
                  {fromSystem && <Badge>{t('rules.source.system')}</Badge>}
                  <select
                    aria-label={t('rules.severity')}
                    disabled={readOnly || !rule.enabled}
                    value={rule.severity}
                    onChange={(e) => setRule(id, { severity: e.target.value as Severity })}
                    className="h-6 rounded border border-line bg-surface px-1 disabled:opacity-50"
                  >
                    <option value="error">{t('rules.severity.error')}</option>
                    <option value="warning">{t('rules.severity.warning')}</option>
                  </select>
                  {changed && !readOnly && (
                    <Button size="sm" variant="ghost" title={t('rules.resetRule')} aria-label={t('rules.resetRule')} onClick={() => resetRule(id)}>
                      ↺
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}

      <details className="flex flex-col gap-1.5">
        <summary className="cursor-pointer select-none text-fg-secondary hover:text-fg">{t('rules.thresholds.title')}</summary>
        <p className="mt-1 mb-1.5 text-fg-secondary">{t('rules.thresholds.hint')}</p>
        <div className="flex flex-col gap-1.5">
          {THRESHOLD_KEYS.map((key) => (
            <ThresholdField
              key={`${key}:${value?.thresholds?.[key] ?? ''}`}
              label={t(`rules.thresholds.${key}`)}
              inherited={inherited.thresholds[key] ?? DEFAULT_THRESHOLDS[key]}
              value={value?.thresholds?.[key]}
              disabled={readOnly}
              onCommit={(n) => setThreshold(key, n)}
            />
          ))}
        </div>
      </details>
    </div>
  );
}
