import { useEffect, useMemo, useRef, useState } from 'react';
import type { AuditScope, AuditSummary, Finding } from '../../shared/findings';
import { RULE_IDS, type Category, type RuleId, type Severity } from '../../shared/rules';
import { FindingsList } from '../components/FindingsList';
import { Button, cx, FIELD, Notice, ProgressBar, Segmented } from '../components/ui';
import { useT } from '../i18n/use-t';
import {
  cancelAudit,
  clearFilters,
  copyReport,
  exportReport,
  setAuditScope,
  setCollapsed,
  setSeverityFilter,
  setTab,
  startAudit,
  toggleCategoryFilter,
  toggleShowIgnored,
} from '../state/actions';
import { useStore } from '../state/store';

/** Half-circle gauge; ARC is the length of its path. */
const ARC = Math.PI * 63;

function Gauge({ score }: { score: number | null }) {
  const t = useT();
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative h-[84px] w-[150px]">
        <svg width="150" height="84" viewBox="0 0 150 84" aria-hidden="true">
          <path d="M12 78 A63 63 0 0 1 138 78" fill="none" className="stroke-surface-tertiary" strokeWidth="10" strokeLinecap="round" />
          {score !== null && score > 0 && (
            <path
              d="M12 78 A63 63 0 0 1 138 78"
              fill="none"
              className="stroke-accent"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${(ARC * score) / 100} ${ARC}`}
            />
          )}
        </svg>
        <span className="absolute inset-x-0 bottom-0.5 text-center font-mono text-[26px] leading-8 font-medium">
          {score === null ? '—' : score}
        </span>
      </div>
      <span className="text-fg-secondary">{t('audit.summary.scoreOf')}</span>
    </div>
  );
}

function Legend({ summary }: { summary: AuditSummary }) {
  const t = useT();
  const showIgnored = useStore((s) => s.audit.showIgnored);
  return (
    <div className="flex flex-col justify-center gap-1.5">
      <div className="flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-danger" />
        <span className="flex-1 text-fg-secondary">{t('audit.summary.errors')}</span>
        <span className="font-mono text-base font-medium text-fg-danger">{summary.errors}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="size-2 rounded-full shadow-[inset_0_0_0_2px_var(--ab-warning)]" />
        <span className="flex-1 text-fg-secondary">{t('audit.summary.warnings')}</span>
        <span className="font-mono text-base font-medium text-fg-warning">{summary.warnings}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-line-strong" />
        <span className="flex-1 text-fg-secondary">
          {t('report.cards.ignored')}
          {summary.ignored > 0 && (
            <button type="button" onClick={toggleShowIgnored} className="ml-1.5 text-fg-brand underline-offset-2 hover:underline">
              {showIgnored ? t('audit.ignored.hide') : t('audit.ignored.show')}
            </button>
          )}
        </span>
        <span className="font-mono text-base font-medium">{summary.ignored}</span>
      </div>
      <span className="text-[11px] text-fg-tertiary">
        {t('audit.summary.detail', {
          checked: summary.checked,
          nodes: summary.nodesVisited,
          seconds: (summary.durationMs / 1000).toFixed(1),
        })}
      </span>
    </div>
  );
}

/** Download button with the report formats. */
function ReportMenu() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const pick = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  const items: [string, () => void][] = [
    [t('report.pdf'), () => exportReport('pdf')],
    [t('report.text'), () => exportReport('text')],
    [t('report.json'), () => exportReport('json')],
    [t('report.copy'), () => void copyReport()],
  ];
  return (
    <div ref={ref} className="relative">
      <Button size="sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 4v11" />
          <path d="M7 10l5 5 5-5" />
          <path d="M5 20h14" />
        </svg>
        {t('report.menu')}
      </Button>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-30 mt-1 flex min-w-32 flex-col rounded border border-line-strong bg-surface-secondary py-1 shadow-lg">
          {items.map(([label, action]) => (
            <button key={label} type="button" role="menuitem" onClick={pick(action)} className="h-[26px] px-3 text-left hover:bg-surface-tertiary">
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Categories({ summary }: { summary: AuditSummary }) {
  const t = useT();
  const categoryFilter = useStore((s) => s.audit.categoryFilter);
  const rows = Object.entries(summary.byCategory)
    .map(([category, counts]) => ({ category: category as Category, count: counts.errors + counts.warnings }))
    .sort((a, b) => b.count - a.count);
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <section className="flex flex-col gap-1.5 border-b border-line px-3.5 py-3">
      <div className="flex items-center gap-2">
        <span className="flex-1 font-semibold">{t('audit.byCategory')}</span>
        <ReportMenu />
      </div>
      {rows.map(({ category, count }) => {
        const selected = categoryFilter === category;
        return (
          <button
            key={category}
            type="button"
            aria-pressed={selected}
            title={t('audit.filter.category', { category: t(`category.${category}`) })}
            onClick={() => toggleCategoryFilter(category)}
            className="grid grid-cols-[112px_minmax(0,1fr)_32px] items-center gap-2 rounded text-left hover:bg-surface-hover"
          >
            <span className={cx('[overflow-wrap:anywhere]', selected ? 'font-semibold text-fg' : 'text-fg-secondary')}>{t(`category.${category}`)}</span>
            <span className="h-1.5 rounded-full bg-surface-tertiary">
              <span className={cx('block h-1.5 rounded-full', selected ? 'bg-fg' : 'bg-bar')} style={{ width: `${(count / max) * 100}%` }} />
            </span>
            <span className="text-right font-mono">{count}</span>
          </button>
        );
      })}
    </section>
  );
}

function RulesRun({ summary }: { summary: AuditSummary }) {
  const t = useT();
  return (
    <details className="border-b border-line px-3.5 py-2 text-fg-secondary">
      <summary className="cursor-pointer select-none hover:text-fg">{t('audit.rules.title', { count: summary.rulesRun.length })}</summary>
      <ul className="mt-1.5 flex flex-col gap-0.5">
        {summary.rulesRun.map((id) => {
          const counts = summary.byRule[id];
          return (
            <li key={id} className="flex justify-between gap-3">
              <span className="[overflow-wrap:anywhere]">{t(`rule.${id}`)}</span>
              <span className="shrink-0 text-right font-mono text-[11px]">
                {t('audit.rules.stats', { checked: summary.checkedByRule[id] ?? 0, count: (counts?.errors ?? 0) + (counts?.warnings ?? 0) })}
              </span>
            </li>
          );
        })}
        {summary.rulesSkipped.map((id) => (
          <li key={id} className="flex justify-between gap-3 text-fg-tertiary">
            <span className="[overflow-wrap:anywhere]">{t(`rule.${id}`)}</span>
            <span className="shrink-0">{t('audit.rules.skipped')}</span>
          </li>
        ))}
        {(summary.rulesDisabled ?? []).map((id) => (
          <li key={id} className="flex justify-between gap-3 text-fg-tertiary">
            <span className="[overflow-wrap:anywhere]">{t(`rule.${id}`)}</span>
            <span className="shrink-0">{t('audit.rules.disabled')}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Summary() {
  const t = useT();
  const summary = useStore((s) => s.audit.summary);
  const fixed = useStore((s) => s.audit.fixed);
  const stale = useStore((s) => s.audit.stale);
  if (!summary) return null;
  return (
    <>
      {(summary.cancelled || stale || fixed > 0) && (
        <div className="flex flex-col gap-2 px-3.5 pb-3">
          {summary.cancelled && <Notice tone="warning">{t('audit.cancelled')}</Notice>}
          {stale && <Notice tone="warning">{t('audit.stale')}</Notice>}
          {fixed > 0 && <Notice>{t('fix.rerun', { count: fixed })}</Notice>}
        </div>
      )}
      <section className="grid grid-cols-2 gap-3 border-y border-line px-3.5 py-3.5">
        <Gauge score={summary.score} />
        <Legend summary={summary} />
      </section>
      {Object.keys(summary.byCategory).length > 0 ? (
        <Categories summary={summary} />
      ) : (
        <div className="flex justify-end border-b border-line px-3.5 py-2">
          <ReportMenu />
        </div>
      )}
      <RulesRun summary={summary} />
    </>
  );
}

/** Severity filter with counts, plus fold/unfold all groups. Stays on top while the list scrolls. */
function FilterBar({ findings, groups }: { findings: Finding[]; groups: RuleId[] }) {
  const t = useT();
  const severity = useStore((s) => s.audit.severityFilter);
  const collapsed = useStore((s) => s.audit.collapsed);
  const errors = findings.filter((f) => f.severity === 'error').length;
  const options: { value: Severity | 'all'; label: string }[] = [
    { value: 'all', label: t('audit.filter.all', { count: findings.length }) },
    { value: 'error', label: t('audit.filter.errors', { count: errors }) },
    { value: 'warning', label: t('audit.filter.warnings', { count: findings.length - errors }) },
  ];
  const allFolded = groups.length > 0 && groups.every((g) => collapsed.includes(g));
  return (
    <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-surface px-3.5 py-2">
      <div className="min-w-0 flex-1">
        <Segmented label={t('audit.filter.label')} options={options} value={severity} onChange={setSeverityFilter} />
      </div>
      <Button size="sm" variant="ghost" disabled={groups.length === 0} onClick={() => setCollapsed(allFolded ? [] : groups)}>
        {allFolded ? t('audit.groups.expandAll') : t('audit.groups.collapseAll')}
      </Button>
    </div>
  );
}

export function AuditScreen() {
  const t = useT();
  const audit = useStore((s) => s.audit);
  const active = useStore((s) => s.active);
  const selection = useStore((s) => s.selection);
  const readOnly = useStore((s) => Boolean(s.env?.readOnly));
  const scrollRef = useRef<HTMLDivElement>(null);
  const running = audit.status === 'running';
  // Ignored and category filters first: the severity options count what they leave.
  const listed = useMemo(
    () =>
      audit.findings.filter(
        (f) => (audit.showIgnored || !f.ignored) && (!audit.categoryFilter || f.category === audit.categoryFilter),
      ),
    [audit.findings, audit.showIgnored, audit.categoryFilter],
  );
  const visible = useMemo(
    () => (audit.severityFilter === 'all' ? listed : listed.filter((f) => f.severity === audit.severityFilter)),
    [listed, audit.severityFilter],
  );
  const groups = useMemo(() => RULE_IDS.filter((id) => visible.some((f) => f.ruleId === id)), [visible]);
  const filtered = audit.severityFilter !== 'all' || audit.categoryFilter !== null;
  const percent = audit.progress ? Math.round((audit.progress.done / Math.max(audit.progress.total, 1)) * 100) : 0;

  const scopes: { value: AuditScope; label: string }[] = [
    { value: 'page', label: t('audit.scope.pageNamed', { name: selection.pageName }) },
    { value: 'selection', label: t('audit.scope.selection', { count: selection.count }) },
    { value: 'document', label: t('audit.scope.document') },
  ];

  return (
    <div ref={scrollRef} className="relative h-full overflow-auto">
      <div className="flex flex-col gap-2 px-3.5 py-3">
        <div className="flex items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 text-fg-secondary">
            {t('audit.scope.label')}
            <select
              className={cx('h-[26px] min-w-0 flex-1 px-1.5', FIELD)}
              value={audit.scope}
              disabled={running}
              onChange={(e) => setAuditScope(e.target.value as AuditScope)}
            >
              {scopes.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {running ? (
            <Button onClick={() => void cancelAudit()}>{t('common.cancel')}</Button>
          ) : (
            <Button variant="primary" onClick={() => void startAudit(audit.scope)}>
              {t('audit.run')}
            </Button>
          )}
        </div>
        {running && (
          <div className="flex flex-col gap-1">
            <ProgressBar value={audit.progress ? audit.progress.done / audit.progress.total : null} />
            <span className="text-fg-secondary">{t('audit.running', { percent, nodes: audit.progress?.detail ?? 0 })}</span>
          </div>
        )}
        {readOnly && <Notice tone="warning">{t('audit.devMode')}</Notice>}
        {!active && (
          <Notice>
            <span>{t('audit.system.none')} </span>
            <button type="button" className="text-fg-brand underline underline-offset-2" onClick={() => setTab('systems')}>
              {t('audit.system.choose')}
            </button>
          </Notice>
        )}
        {active?.libraryStatus === 'not-enabled' && audit.status === 'idle' && <Notice tone="warning">{t('library.status.not-enabled')}</Notice>}
        {audit.notices.map((n, i) => (
          <Notice key={`${n.code}-${i}`} tone={n.level === 'warning' ? 'warning' : 'info'}>
            {t(`notice.${n.code}`, n.params)}
          </Notice>
        ))}
      </div>
      <Summary />
      {audit.findings.length > 0 && <FilterBar findings={listed} groups={groups} />}
      {visible.length > 0 ? (
        <FindingsList findings={visible} scrollRef={scrollRef} />
      ) : filtered && audit.findings.length > 0 ? (
        <div className="flex flex-col items-center gap-2 px-3.5 py-6 text-fg-secondary">
          <p>{t('audit.filter.empty')}</p>
          <Button size="sm" variant="secondary" onClick={clearFilters}>
            {t('audit.filter.clear')}
          </Button>
        </div>
      ) : (
        <p className="px-3.5 py-6 text-center text-fg-secondary">
          {audit.status === 'done' ? t('audit.empty') : audit.status === 'idle' ? t('audit.idle') : null}
        </p>
      )}
    </div>
  );
}
