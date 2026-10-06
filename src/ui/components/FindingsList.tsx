import { useVirtualizer } from '@tanstack/react-virtual';
import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { Finding, ValueRef } from '../../shared/findings';
import { isIgnorable, RULE_IDS, SUGGESTING_RULES, type RuleId } from '../../shared/rules';
import { useT } from '../i18n/use-t';
import { canApply, canApplyInBulk } from '../lib/fixes';
import { applyFixes, focusNode, replaceLogo, resetOverride, setIgnored, toggleGroup } from '../state/actions';
import { useStore } from '../state/store';
import { DetachedActions } from './DetachedActions';
import { Badge, Button, Swatch, cx } from './ui';

// Estimates only: rows are measured after render (heights vary with the suggestion line).
const ROW_ESTIMATE = 76;
const HEADER_HEIGHT = 28;

type Item = { type: 'header'; ruleId: RuleId; findings: Finding[] } | { type: 'finding'; finding: Finding };

const GLYPH: Partial<Record<ValueRef['kind'], string>> = { variable: 'V', style: 'S', component: 'C', text: 'T' };

const stop = (e: MouseEvent | KeyboardEvent) => e.stopPropagation();

/** Leading visual of a value: colour swatch, number chip or a letter for the value kind. */
function ValueBadge({ value }: { value: ValueRef }) {
  if (value.kind === 'color') return <Swatch hex={value.hex} opacity={value.opacity} />;
  if (value.kind === 'number') {
    return (
      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded bg-surface-tertiary px-1 font-mono text-[10px]">
        {value.value}
      </span>
    );
  }
  return (
    <span className="inline-flex size-4 shrink-0 items-center justify-center rounded bg-surface-tertiary text-[9px] font-semibold text-fg-secondary">
      {GLYPH[value.kind]}
    </span>
  );
}

interface RowProps {
  finding: Finding;
  editable: boolean;
  busy: boolean;
  choice: string | undefined;
  onChoose: (key: string) => void;
}

// Long names (tokens, components) wrap anywhere instead of being cut.
const WRAP = '[overflow-wrap:anywhere]';

function Row({ finding, editable, busy, choice, onChoose }: RowProps) {
  const t = useT();
  const s = finding.suggestion;
  const showSuggestion = SUGGESTING_RULES.has(finding.ruleId);
  const applicable = editable && !finding.ignored && canApply(finding);
  const detached = finding.ruleId === 'component/detached';
  const logo = finding.ruleId === 'brand/logo';
  const ignorable = editable && isIgnorable(finding.ruleId, finding.severity);
  // Detached layers show Ignore next to their own actions until ignored.
  const ignoreInRow = ignorable && !(detached && !finding.ignored);
  const resettable = editable && !finding.ignored && finding.ruleId === 'component/override' && (finding.property.groups?.length ?? 0) > 0;
  const replaceable = editable && !finding.ignored && logo && Boolean(s);
  const kindKey = logo ? 'suggestion.logo' : 'suggestion';
  const message = t(finding.message.key, finding.message.params);
  const focus = () => void focusNode(finding.node.id);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={focus}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          focus();
        }
      }}
      className={cx(
        'flex w-full cursor-pointer items-start gap-2 border-b border-line px-4 py-2.5 text-left outline-none hover:bg-surface-hover focus-visible:bg-surface-hover',
        finding.ignored && 'opacity-60',
      )}
    >
      <span className="pt-0.5">
        <ValueBadge value={finding.current} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-start gap-1.5">
          <span
            className={cx('mt-[5px] size-1.5 shrink-0 rounded-full', finding.severity === 'error' ? 'bg-danger' : 'bg-warning')}
            aria-label={finding.severity}
          />
          <span className={WRAP}>{message}</span>
        </span>
        <span className={cx('text-fg-secondary', WRAP)}>
          {finding.node.name} · {finding.node.pageName}
        </span>
        {detached && editable && !finding.ignored && (
          <DetachedActions finding={finding} busy={busy} onIgnore={ignorable ? () => void setIgnored([finding], true) : undefined} />
        )}
        {detached && !editable && finding.request && (
          <span className="rounded-md bg-surface-secondary px-2 py-1 text-fg-secondary [overflow-wrap:anywhere]">
            {finding.request.note}
          </span>
        )}
        {(showSuggestion || ignoreInRow || resettable || finding.ignored) && (
          <span className="flex flex-wrap items-center gap-1.5 text-fg-secondary">
            {finding.ignored && <Badge>{t('ignore.badge')}</Badge>}
            {showSuggestion &&
              (s ? (
                <>
                  <Badge tone={s.match === 'exact' ? 'success' : 'brand'}>{t(`${kindKey}.${s.match}`)}</Badge>
                  {s.value.kind === 'color' && <ValueBadge value={s.value} />}
                  {s.options && s.options.length > 1 ? (
                    <select
                      aria-label={t(logo ? 'suggestion.chooseLogo' : 'suggestion.choose')}
                      className="h-5 max-w-full min-w-0 flex-1 basis-32 rounded border border-line bg-surface px-0.5 font-mono text-[10px] text-fg"
                      value={choice ?? s.target.key}
                      onClick={stop}
                      onKeyDown={stop}
                      onChange={(e) => onChoose(e.target.value)}
                    >
                      {s.options.map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span
                      className={cx('font-mono text-[10px] text-fg', WRAP)}
                      title={[s.target.collectionName, s.target.modeName].filter(Boolean).join(' · ')}
                    >
                      {s.target.name}
                    </span>
                  )}
                  {s.value.kind === 'number' && <span>{t('value.px', { value: s.value.value })}</span>}
                </>
              ) : (
                <span className="text-fg-tertiary">{t(logo ? 'suggestion.logo.none' : 'suggestion.none')}</span>
              ))}
            {(ignoreInRow || applicable || resettable || replaceable) && (
              <span className="ml-auto flex shrink-0 gap-1">
                {ignoreInRow && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={(e) => {
                      stop(e);
                      void setIgnored([finding], !finding.ignored);
                    }}
                  >
                    {finding.ignored ? t('ignore.restore') : t('ignore.action')}
                  </Button>
                )}
                {resettable && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={(e) => {
                      stop(e);
                      void resetOverride(finding);
                    }}
                  >
                    {t('override.reset')}
                  </Button>
                )}
                {replaceable && s && (
                  <Button
                    size="sm"
                    variant={s.match === 'exact' ? 'primary' : 'secondary'}
                    disabled={busy}
                    onClick={(e) => {
                      stop(e);
                      void replaceLogo(finding, choice ?? s.target.key);
                    }}
                  >
                    {t('brand.replace')}
                  </Button>
                )}
                {applicable && s && (
                  <Button
                    size="sm"
                    variant={s.match === 'exact' ? 'primary' : 'secondary'}
                    disabled={busy}
                    onClick={(e) => {
                      stop(e);
                      void applyFixes([finding], choice ? { [finding.id]: choice } : {});
                    }}
                  >
                    {t('fix.apply')}
                  </Button>
                )}
              </span>
            )}
          </span>
        )}
      </span>
    </div>
  );
}

function GroupHeader({
  ruleId,
  findings,
  editable,
  busy,
  collapsed,
}: {
  ruleId: RuleId;
  findings: Finding[];
  editable: boolean;
  busy: boolean;
  collapsed: boolean;
}) {
  const t = useT();
  const bulk = editable ? findings.filter((f) => !f.ignored && canApplyInBulk(f)) : [];
  return (
    <div className="flex min-h-full items-center gap-2 border-b border-line bg-surface-secondary px-4 py-1.5 font-medium">
      <button
        type="button"
        aria-expanded={!collapsed}
        title={t('audit.groups.toggle')}
        onClick={() => toggleGroup(ruleId)}
        className="flex min-w-0 flex-1 items-start gap-1.5 text-left outline-none focus-visible:underline"
      >
        <span aria-hidden className={cx('mt-px inline-block text-[9px] text-fg-secondary transition-transform', !collapsed && 'rotate-90')}>
          ▶
        </span>
        <span className="[overflow-wrap:anywhere]">{t(`rule.${ruleId}`)}</span>
      </button>
      {bulk.length > 0 && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void applyFixes(bulk)}>
          {t('fix.applyExact', { count: bulk.length })}
        </Button>
      )}
      <span className="text-fg-secondary">{findings.length}</span>
    </div>
  );
}

/** Findings grouped by rule. Always virtualized: whole-document audits can produce thousands of rows. */
export function FindingsList({ findings }: { findings: Finding[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const editable = useStore((s) => !s.env?.readOnly);
  const busy = useStore((s) => s.audit.applying);
  const collapsed = useStore((s) => s.audit.collapsed);
  // Option picked by the user for findings with several equally good suggestions.
  const [choices, setChoices] = useState<Record<string, string>>({});

  const items = useMemo<Item[]>(() => {
    const byRule = new Map<RuleId, Finding[]>();
    for (const f of findings) byRule.set(f.ruleId, [...(byRule.get(f.ruleId) ?? []), f]);
    return RULE_IDS.flatMap((ruleId) => {
      const list = byRule.get(ruleId);
      if (!list) return [];
      const header = { type: 'header', ruleId, findings: list } as Item;
      if (collapsed.includes(ruleId)) return [header];
      return [header, ...list.map((finding) => ({ type: 'finding', finding }) as Item)];
    });
  }, [findings, collapsed]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (items[i]?.type === 'header' ? HEADER_HEIGHT : ROW_ESTIMATE),
    getItemKey: (i) => {
      const item = items[i]!;
      return item.type === 'header' ? `h:${item.ruleId}` : item.finding.id;
    },
    overscan: 8,
  });

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto border-t border-line">
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((v) => {
          const item = items[v.index]!;
          return (
            <div
              key={v.key}
              data-index={v.index}
              ref={virtualizer.measureElement}
              className="absolute inset-x-0 top-0"
              style={{ transform: `translateY(${v.start}px)` }}
            >
              {item.type === 'header' ? (
                <GroupHeader
                  ruleId={item.ruleId}
                  findings={item.findings}
                  editable={editable}
                  busy={busy}
                  collapsed={collapsed.includes(item.ruleId)}
                />
              ) : (
                <Row
                  finding={item.finding}
                  editable={editable}
                  busy={busy}
                  choice={choices[item.finding.id]}
                  onChoose={(key) => setChoices((c) => ({ ...c, [item.finding.id]: key }))}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
