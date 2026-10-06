import type { AuditNotice, AuditScope, AuditSummary, Finding } from '../../shared/findings';
import { RULE_IDS } from '../../shared/rules';
import type { Params } from '../i18n';

// Audit report for sharing: JSON for tools (with each message already
// translated) and plain text for people (Slack, email, a ticket). Every finding
// of the run is included, whatever the list filters.

export interface ReportInput {
  generatedAt: Date;
  fileName: string;
  scope: AuditScope;
  /** Current page, for selection and page audits. */
  pageName: string;
  system: { name: string; revision: number; versionLabel?: string } | null;
  summary: AuditSummary;
  notices: AuditNotice[];
  findings: Finding[];
}

type Translate = (key: string, params?: Params) => string;

const pad = (n: number) => String(n).padStart(2, '0');

/** File name base: abide-report-<file>-<yyyy-mm-dd-hhmm>. */
export function reportName(input: Pick<ReportInput, 'fileName' | 'generatedAt'>, slug: (s: string) => string): string {
  const d = input.generatedAt;
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `abide-report-${slug(input.fileName)}-${stamp}`;
}

export function reportJson(input: ReportInput, t: Translate): string {
  return JSON.stringify(
    {
      format: 'abide-report',
      version: 1,
      generatedAt: input.generatedAt.toISOString(),
      file: input.fileName,
      scope: input.scope,
      page: input.scope === 'document' ? undefined : input.pageName,
      system: input.system,
      summary: input.summary,
      notices: input.notices.map((n) => ({ ...n, text: t(`notice.${n.code}`, n.params) })),
      findings: input.findings.map((f) => ({ ...f, text: t(f.message.key, f.message.params) })),
    },
    null,
    2,
  );
}

function scopeLabel(input: ReportInput, t: Translate): string {
  const name = t(`report.scope.${input.scope}`);
  return input.scope === 'document' ? name : `${name} «${input.pageName}»`;
}

function findingLines(f: Finding, t: Translate): string[] {
  const severity = t(`rules.severity.${f.severity}`);
  const lines = [`- [${severity}] ${f.node.name} · ${f.node.pageName}: ${t(f.message.key, f.message.params)}`];
  const s = f.suggestion;
  if (s) {
    const match = t(`${f.ruleId === 'brand/logo' ? 'suggestion.logo' : 'suggestion'}.${s.match}`);
    lines.push(`  ${t('report.suggestion', { name: s.target.name, match })}`);
    const others = (s.options ?? []).filter((o) => o.key !== s.target.key).map((o) => o.name);
    if (others.length > 0) lines.push(`  ${t('report.options', { names: others.join(', ') })}`);
  }
  if (f.request) lines.push(`  ${t('report.request', { note: f.request.note || t('detached.noNote') })}`);
  return lines;
}

export function reportText(input: ReportInput, t: Translate, locale: string): string {
  const { summary } = input;
  const out: string[] = [
    t('report.title'),
    t('report.file', { name: input.fileName }),
    t('report.scope', { scope: scopeLabel(input, t) }),
    input.system
      ? t('report.system', { name: input.system.name, revision: input.system.revision })
      : t('report.noSystem'),
    t('report.date', { date: input.generatedAt.toLocaleString(locale) }),
    '',
    t('report.totals', {
      score: summary.score === null ? '—' : `${summary.score}%`,
      errors: summary.errors,
      warnings: summary.warnings,
      ignored: summary.ignored,
    }),
    t('audit.summary.detail', {
      checked: summary.checked,
      nodes: summary.nodesVisited,
      seconds: (summary.durationMs / 1000).toFixed(1),
    }),
  ];
  if (summary.cancelled) out.push(t('audit.cancelled'));

  if (input.notices.length > 0) {
    out.push('', t('report.notices'));
    for (const n of input.notices) out.push(`- ${t(`notice.${n.code}`, n.params)}`);
  }

  const counted = input.findings.filter((f) => !f.ignored);
  if (counted.length === 0) out.push('', t('audit.empty'));
  for (const ruleId of RULE_IDS) {
    const list = counted.filter((f) => f.ruleId === ruleId);
    if (list.length === 0) continue;
    out.push('', `${t(`rule.${ruleId}`)} (${list.length})`);
    for (const f of list) out.push(...findingLines(f, t));
  }

  const requests = input.findings.filter((f) => f.request);
  if (requests.length > 0) {
    out.push('', t('report.requests', { count: requests.length }));
    for (const f of requests) {
      const component = f.current.kind === 'component' ? f.current.name : f.node.name;
      out.push(`- ${f.node.name} · ${f.node.pageName} (${component}): ${f.request!.note || t('detached.noNote')}`);
    }
  }

  const ignored = input.findings.filter((f) => f.ignored);
  if (ignored.length > 0) {
    out.push('', t('report.ignored', { count: ignored.length }));
    for (const f of ignored) out.push(...findingLines(f, t));
  }
  return `${out.join('\n')}\n`;
}
