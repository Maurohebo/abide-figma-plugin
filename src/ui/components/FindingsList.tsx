import { useVirtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type RefObject } from 'react';
import type { Finding, Suggestion } from '../../shared/findings';
import { isIgnorable, RULE_IDS, SUGGESTING_RULES, type RuleId } from '../../shared/rules';
import { useT } from '../i18n/use-t';
import { canApply, canApplyInBulk } from '../lib/fixes';
import { applyFixes, focusNode, replaceLogo, resetOverride, setIgnored, toggleGroup } from '../state/actions';
import { useStore } from '../state/store';
import { DetachedActions } from './DetachedActions';
import { Button, cx, FIELD, Swatch } from './ui';

// Estimates only: rows are measured after render (heights vary with the suggestion line).
const ROW_ESTIMATE = 76;
const HEADER_HEIGHT = 30;

type Item = { type: 'header'; ruleId: RuleId; findings: Finding[] } | { type: 'finding'; finding: Finding };

const stop = (e: MouseEvent | KeyboardEvent) => e.stopPropagation();

// Long names (tokens, components) wrap anywhere instead of being cut.
const WRAP = '[overflow-wrap:anywhere]';

const COMPONENT_RULES = new Set<RuleId>(['component/override', 'component/detached', 'component/foreign-instance']);

function ComponentIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" className="stroke-violet" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l4 4-4 4-4-4z" />
      <path d="M12 13l4 4-4 4-4-4z" />
      <path d="M7 8l4 4-4 4-4-4z" />
      <path d="M17 8l4 4-4 4-4-4z" />
    </svg>
  );
}

function ImageIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" className="stroke-teal" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M7 15l3-4 3 3 2-2 3 3" />
    </svg>
  );
}

function Chip({ children }: { children: string | number }) {
  return (
    <span className="inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-[3px] bg-surface-tertiary px-0.5 font-mono text-[9px] text-fg-secondary">
      {children}
    </span>
  );
}

/** Leading visual: the colour itself, the raw number, or the kind of thing involved. */
function Leading({ finding }: { finding: Finding }) {
  const value = finding.current;
  if (value.kind === 'color') return <Swatch hex={value.hex} opacity={value.opacity} size={11} />;
  if (value.kind === 'number') return <Chip>{value.value}</Chip>;
  if (finding.ruleId === 'brand/logo') return <ImageIcon />;
  if (COMPONENT_RULES.has(finding.ruleId) || value.kind === 'component') return <ComponentIcon />;
  if (value.kind === 'variable') return <Chip>V</Chip>;
  if (value.kind === 'style') return <Chip>S</Chip>;
  return <Chip>T</Chip>;
}

/** Filled dot for errors, ring for warnings, grey when ignored: told apart by shape, not only colour. */
function SeverityMark({ finding }: { finding: Finding }) {
  const t = useT();
  return (
    <span
      role="img"
      aria-label={t(`rules.severity.${finding.severity}`)}
      className={cx(
        'mr-1.5 inline-block size-1.5 rounded-full align-[1px]',
        finding.ignored
          ? 'bg-line-strong'
          : finding.severity === 'error'
            ? 'bg-danger'
            : 'shadow-[inset_0_0_0_1.5px_var(--ab-warning)]',
      )}
    />
  );
}

/** Suggested token: green ✓ for the same value, blue ≈ for the nearest one. */
function SuggestionText({ finding, s, choice, onChoose }: { finding: Finding; s: Suggestion; choice?: string; onChoose: (key: string) => void }) {
  const t = useT();
  const logo = finding.ruleId === 'brand/logo';
  const exact = s.match === 'exact';
  const label = t(`${logo ? 'suggestion.logo' : 'suggestion'}.${s.match}`);
  const tone = exact ? 'text-fg-success' : 'text-fg-info';
  if (s.options && s.options.length > 1) {
    return (
      <span className="flex min-w-0 flex-1 basis-40 items-center gap-1.5">
        <span className={cx('shrink-0 font-mono', tone)} title={label} aria-hidden="true">
          {exact ? '✓' : '≈'}
        </span>
        <span className="sr-only">{label}</span>
        <select
          aria-label={t(logo ? 'suggestion.chooseLogo' : 'suggestion.choose')}
          className={cx('h-[22px] min-w-0 flex-1 px-1 font-mono text-[11px]', FIELD, tone)}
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
      </span>
    );
  }
  return (
    <span
      className={cx('min-w-0 font-mono text-[11px]', tone, WRAP)}
      title={[label, s.target.collectionName, s.target.modeName].filter(Boolean).join(' · ')}
    >
      <span className="sr-only">{label}: </span>
      {s.target.name} {exact ? '✓' : `≈${s.value.kind === 'number' ? s.value.value : ''}`}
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
        'flex w-full cursor-pointer items-start gap-2.5 border-b border-line-soft px-3.5 py-2.5 text-left outline-none hover:bg-surface-hover focus-visible:bg-surface-hover',
        finding.ignored && 'opacity-60',
      )}
    >
      <span className="flex w-3.5 shrink-0 justify-center pt-0.5">
        <Leading finding={finding} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className={WRAP}>
          <SeverityMark finding={finding} />
          {message}
        </span>
        <span className={cx('text-fg-tertiary', WRAP)}>
          {finding.node.name} · {finding.node.pageName}
        </span>
        {detached && editable && !finding.ignored && (
          <DetachedActions finding={finding} busy={busy} onIgnore={ignorable ? () => void setIgnored([finding], true) : undefined} />
        )}
        {detached && !editable && finding.request && (
          <span className="rounded bg-surface-secondary px-2 py-1 text-fg-secondary [overflow-wrap:anywhere]">{finding.request.note}</span>
        )}
        {(showSuggestion || ignoreInRow || resettable || finding.ignored) && (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {finding.ignored && <span className="text-fg-tertiary">{t('ignore.badge')}</span>}
            {showSuggestion &&
              (s ? (
                <SuggestionText finding={finding} s={s} choice={choice} onChoose={onChoose} />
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
    <div className="flex min-h-full items-center gap-2 border-b border-line bg-surface-secondary px-3.5 py-1.5">
      <button
        type="button"
        aria-expanded={!collapsed}
        title={t('audit.groups.toggle')}
        onClick={() => toggleGroup(ruleId)}
        className="flex min-w-0 flex-1 items-start gap-2 text-left font-semibold outline-none focus-visible:underline"
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={cx('mt-[3px] shrink-0 text-fg-secondary transition-transform', collapsed && '-rotate-90')}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
        <span className="[overflow-wrap:anywhere]">{t(`rule.${ruleId}`)}</span>
      </button>
      {bulk.length > 0 && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void applyFixes(bulk)}>
          {t('fix.applyExact', { count: bulk.length })}
        </Button>
      )}
      <span className="font-mono text-fg-secondary">{findings.length}</span>
    </div>
  );
}

/**
 * Findings grouped by rule. Always virtualized (whole-document audits can produce
 * thousands of rows), inside the screen's scroll so the summary scrolls away.
 */
export function FindingsList({ findings, scrollRef }: { findings: Finding[]; scrollRef: RefObject<HTMLDivElement | null> }) {
  const listRef = useRef<HTMLDivElement>(null);
  const editable = useStore((s) => !s.env?.readOnly);
  const busy = useStore((s) => s.audit.applying);
  const collapsed = useStore((s) => s.audit.collapsed);
  // Option picked by the user for findings with several equally good suggestions.
  const [choices, setChoices] = useState<Record<string, string>>({});
  // Distance from the top of the scroll area to the list (the summary above it).
  const [offset, setOffset] = useState(0);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const update = () => setOffset(list.offsetTop);
    update();
    const observer = new ResizeObserver(update);
    for (let el = list.previousElementSibling; el; el = el.previousElementSibling) observer.observe(el);
    return () => observer.disconnect();
  }, [findings]);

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
    scrollMargin: offset,
  });

  return (
    <div ref={listRef} className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((v) => {
        const item = items[v.index]!;
        return (
          <div
            key={v.key}
            data-index={v.index}
            ref={virtualizer.measureElement}
            className="absolute inset-x-0 top-0"
            style={{ transform: `translateY(${v.start - offset}px)` }}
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
  );
}
