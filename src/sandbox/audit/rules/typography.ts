import { matchTextStyle, type TextProps } from '../../../core/typography';
import type { Suggestion } from '../../../shared/findings';
import { RULES } from '../../../shared/rules';
import { hasStyle, isChecked, tList } from './helpers';
import type { Rule, RuleContext, RuleOutput } from './types';

/** Typography values that must be tokenized when no text style is applied. */
const REQUIRED: { key: string; fields: string[] }[] = [
  { key: 'fontFamily', fields: ['fontFamily'] },
  { key: 'fontSize', fields: ['fontSize'] },
  { key: 'fontWeight', fields: ['fontWeight', 'fontStyle'] },
  { key: 'lineHeight', fields: ['lineHeight'] },
];

function describe(p: TextProps): string {
  const lh = p.lineHeight.unit === 'AUTO' ? 'auto' : p.lineHeight.unit === 'PIXELS' ? `${p.lineHeight.value}` : `${p.lineHeight.value}%`;
  return `${p.fontFamily} ${p.fontStyle} · ${Math.round(p.fontSize * 100) / 100}/${lh}`;
}

function suggestStyle(ctx: RuleContext, props: TextProps): Suggestion | undefined {
  const index = ctx.index;
  if (!index?.inventory.coverage.styles) return undefined;
  const memoKey = `text|${JSON.stringify(props)}`;
  if (ctx.memo.has(memoKey)) return ctx.memo.get(memoKey) as Suggestion | undefined;
  const styles = index.inventory.styles.filter(
    (s) => s.type === 'TEXT' && (s.published || index.inventory.includesUnpublished),
  );
  const result = matchTextStyle(props, styles, ctx.settings.thresholds.typography);
  const suggestion: Suggestion | undefined = result ? {
    match: result.match,
    target: { kind: 'style', key: result.candidate.key, name: result.candidate.name },
    options:
      result.alternatives.length > 0
        ? [result.candidate, ...result.alternatives].slice(0, 6).map((s) => ({ kind: 'style' as const, key: s.key, name: s.name }))
        : undefined,
    value: { kind: 'text', value: result.candidate.summary?.kind === 'text' ? describe(result.candidate.summary) : result.candidate.name },
    distance: result.distance,
    alternatives: result.alternatives.length,
  } : undefined;
  ctx.memo.set(memoKey, suggestion);
  return suggestion;
}

/** Text without a text style and without typography variables (partially tokenized text is a warning). */
export const typographyRule: Rule = {
  meta: RULES['typography/raw'],

  async check(node, ctx) {
    const out: RuleOutput = { findings: [], checked: 0 };
    if (node.type !== 'TEXT') return out;
    if (!isChecked(ctx, 'textStyleId', 'fontName', 'fontSize', 'lineHeight', 'letterSpacing')) return out;

    const segments = node.getStyledTextSegments(['textStyleId', 'fontName', 'fontSize', 'lineHeight', 'letterSpacing', 'boundVariables']);
    for (const segment of segments) {
      out.checked += 1;
      if (hasStyle(segment.textStyleId)) continue;
      const bound = (segment.boundVariables ?? {}) as Record<string, unknown>;
      const missing = REQUIRED.filter((r) => !r.fields.some((f) => bound[f])).map((r) => r.key);
      if (missing.length === 0) continue;

      const props: TextProps = {
        fontFamily: segment.fontName.family,
        fontStyle: segment.fontName.style,
        fontSize: segment.fontSize,
        lineHeight: segment.lineHeight.unit === 'AUTO' ? { unit: 'AUTO' } : { unit: segment.lineHeight.unit, value: segment.lineHeight.value },
        letterSpacing: { unit: segment.letterSpacing.unit, value: segment.letterSpacing.value },
      };
      const partial = missing.length < REQUIRED.length;
      const whole = segments.length === 1;
      out.findings.push({
        severity: partial ? 'warning' : undefined,
        property: { field: 'textStyleId', range: whole ? undefined : [segment.start, segment.end] },
        current: { kind: 'text', value: describe(props) },
        suggestion: suggestStyle(ctx, props),
        message: partial
          ? { key: 'finding.typography/raw.partial', params: { fields: tList('field', missing) } }
          : { key: 'finding.typography/raw.none', params: { font: describe(props) } },
      });
    }
    return out;
  },
};
