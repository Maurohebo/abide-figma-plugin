import { useMemo } from 'react';
import type { AuditScope, Finding } from '../../shared/findings';
import { RULE_IDS, type Category, type RuleId, type Severity } from '../../shared/rules';
import { FindingsList } from '../components/FindingsList';
import { Badge, Button, cx, Notice, ProgressBar, Segmented } from '../components/ui';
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

function SystemBar() {
  const t = useT();
  const active = useStore((s) => s.active);
  return (
    <div className="flex items-center gap-2 px-4 pt-3">
      <div className="min-w-0 flex-1">
        {active ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium [overflow-wrap:anywhere]">{active.summary.name}</span>
            <Badge>{t('common.rev', { revision: active.summary.revision })}</Badge>
            <Badge tone={active.libraryStatus === 'not-enabled' ? 'warning' : 'neutral'}>
              {t(`library.status.${active.libraryStatus}`)}
            </Badge>
          </div>
        ) : (
          <span className="text-fg-secondary">{t('audit.system.none')}</span>
        )}
      </div>
      <Button variant="ghost" onClick={() => setTab('systems')}>
        {t('audit.system.choose')}
      </Button>
    </div>
  );
}

function Summary() {
  const t = useT();
  const summary = useStore((s) => s.audit.summary);
  const fixed = useStore((s) => s.audit.fixed);
  const showIgnored = useStore((s) => s.audit.showIgnored);
  const categoryFilter = useStore((s) => s.audit.categoryFilter);
  const stale = useStore((s) => s.audit.stale);
  if (!summary) return null;
  return (
    <div className="flex flex-col gap-2 px-4 pb-2">
      {summary.cancelled && <Notice tone="warning">{t('audit.cancelled')}</Notice>}
      {stale && <Notice tone="warning">{t('audit.stale')}</Notice>}
      {fixed > 0 && <Notice>{t('fix.rerun', { count: fixed })}</Notice>}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-md bg-surface-secondary p-2">
          <div className="text-fg-secondary">{t('audit.summary.score')}</div>
          <div className="text-xl font-semibold">{summary.score === null ? '—' : `${summary.score}%`}</div>
        </div>
        <div className="rounded-md bg-surface-secondary p-2">
          <div className="text-fg-secondary">{t('audit.summary.errors')}</div>
          <div className="text-xl font-semibold text-fg-danger">{summary.errors}</div>
        </div>
        <div className="rounded-md bg-surface-secondary p-2">
          <div className="text-fg-secondary">{t('audit.summary.warnings')}</div>
          <div className="text-xl font-semibold text-fg-warning">{summary.warnings}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {Object.entries(summary.byCategory).map(([category, counts]) => {
          const selected = categoryFilter === category;
          return (
            <button
              key={category}
              type="button"
              aria-pressed={selected}
              title={t('audit.filter.category', { category: t(`category.${category}`) })}
              onClick={() => toggleCategoryFilter(category as Category)}
              className={cx(
                'inline-flex h-5 items-center rounded px-1.5 text-[10px] font-medium whitespace-nowrap',
                selected ? 'bg-brand text-fg-onbrand' : 'bg-surface-tertiary text-fg-secondary hover:text-fg',
              )}
            >
              {t(`category.${category}`)} · {counts.errors + counts.warnings}
            </button>
          );
        })}
      </div>
      <div className="text-fg-secondary">
        {t('audit.summary.detail', {
          checked: summary.checked,
          nodes: summary.nodesVisited,
          seconds: (summary.durationMs / 1000).toFixed(1),
        })}
      </div>
      <details className="text-fg-secondary">
        <summary className="cursor-pointer select-none hover:text-fg">{t('audit.rules.title', { count: summary.rulesRun.length })}</summary>
        <ul className="mt-1 flex flex-col gap-0.5">
          {summary.rulesRun.map((id) => {
            const counts = summary.byRule[id];
            return (
              <li key={id} className="flex justify-between gap-3">
                <span className="[overflow-wrap:anywhere]">{t(`rule.${id}`)}</span>
                <span className="shrink-0 text-right">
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
      <div className="flex flex-wrap items-center gap-1 text-fg-secondary">
        <span className="mr-1">{t('report.label')}</span>
        <Button size="sm" variant="secondary" onClick={() => exportReport('pdf')}>
          {t('report.pdf')}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => exportReport('text')}>
          {t('report.text')}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => exportReport('json')}>
          {t('report.json')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void copyReport()}>
          {t('report.copy')}
        </Button>
      </div>
      {summary.ignored > 0 && (
        <div className="flex items-center gap-2 text-fg-secondary">
          <span>{t('audit.ignored', { count: summary.ignored })}</span>
          <Button size="sm" variant="ghost" onClick={toggleShowIgnored}>
            {showIgnored ? t('audit.ignored.hide') : t('audit.ignored.show')}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Severity filter with counts, plus fold/unfold all groups. */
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
    <div className="flex items-center gap-2 px-4 pb-2">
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
  const selection = useStore((s) => s.selection);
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
    { value: 'selection', label: t('audit.scope.selection', { count: selection.count }) },
    { value: 'page', label: t('audit.scope.page') },
    { value: 'document', label: t('audit.scope.document') },
  ];

  return (
    <div className="flex h-full flex-col">
      <SystemBar />
      <div className="flex flex-col gap-2 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <Segmented label={t('audit.scope.label')} options={scopes} value={audit.scope} onChange={setAuditScope} disabled={running} />
          </div>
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
            <span className="text-fg-secondary">
              {t('audit.running', { percent, nodes: audit.progress?.detail ?? 0 })}
            </span>
          </div>
        )}
        {audit.notices.map((n, i) => (
          <Notice key={`${n.code}-${i}`} tone={n.level === 'warning' ? 'warning' : 'info'}>
            {t(`notice.${n.code}`, n.params)}
          </Notice>
        ))}
      </div>
      <Summary />
      {audit.findings.length > 0 && <FilterBar findings={listed} groups={groups} />}
      {visible.length > 0 ? (
        <FindingsList findings={visible} />
      ) : filtered && audit.findings.length > 0 ? (
        <div className="flex flex-col items-center gap-2 px-4 py-6 text-fg-secondary">
          <p>{t('audit.filter.empty')}</p>
          <Button size="sm" variant="secondary" onClick={clearFilters}>
            {t('audit.filter.clear')}
          </Button>
        </div>
      ) : (
        <p className="px-4 py-6 text-center text-fg-secondary">
          {audit.status === 'done' ? t('audit.empty') : audit.status === 'idle' ? t('audit.idle') : null}
        </p>
      )}
    </div>
  );
}
