import { describe, expect, it } from 'vitest';
import type { AuditSummary, Finding } from '../src/shared/findings';
import { demoFindings } from '../src/ui/bridge/fixtures';
import { translate, type Params } from '../src/ui/i18n';
import { reportJson, reportName, reportText, type ReportInput } from '../src/ui/lib/report';

const t = (key: string, params?: Params) => translate('es', key, params);
const findings: Finding[] = demoFindings(14);
// One requested detached layer and one ignored warning.
const detached = findings.find((f) => f.ruleId === 'component/detached')!;
detached.request = { note: 'Falta la variante con ícono', at: '2026-10-05T10:00:00Z' };
detached.severity = 'warning';
const override = findings.find((f) => f.ruleId === 'component/override')!;
override.ignored = true;

const summary = {
  scope: 'page', checked: 42, checkedByRule: {}, errors: 9, warnings: 4, ignored: 1, score: 70, byRule: {}, byCategory: {},
  nodesVisited: 80, pagesVisited: 1, durationMs: 1234, cancelled: false, rulesRun: [], rulesSkipped: [], rulesDisabled: [],
} as AuditSummary;
const input: ReportInput = {
  generatedAt: new Date(2026, 9, 5, 22, 7),
  fileName: 'Checkout flow',
  scope: 'page',
  pageName: 'Checkout',
  system: { name: 'DS - Campo', revision: 2 },
  summary,
  notices: [{ code: 'rules-disabled', level: 'info', params: { rules: 't:rule.color/raw' } }],
  findings,
};

describe('report', () => {
  it('is named after the file and the time', () => {
    expect(reportName(input, (s) => s.toLowerCase().replace(/\s+/g, '-'))).toBe('abide-report-checkout-flow-2026-10-05-2207');
  });

  it('reads as text: header, totals, findings by rule with suggestions, requests and ignored apart', () => {
    const text = reportText(input, t, 'es');
    expect(text).toContain('Abide – Reporte de auditoría');
    expect(text).toContain('Alcance: Página «Checkout»');
    expect(text).toContain('Sistema: DS - Campo · rev 2');
    expect(text).toContain('Cumplimiento: 70% · Errores: 9 · Avisos: 4 · Ignorados: 1');
    expect(text).toContain('- Desactivadas en la configuración de reglas: Colores sin variable ni estilo.');
    expect(text).toMatch(/Colores sin variable ni estilo \(\d+\)\n- \[Error\] /);
    expect(text).toContain('Sugerencia: bg/brand (Coincide)');
    expect(text).toContain('Instancias solicitadas al equipo del sistema (1)');
    expect(text).toContain('Falta la variante con ícono');
    // Ignored findings are listed only in their own section.
    const [beforeIgnored, ignoredPart] = text.split('Ignorados en este archivo (1)');
    expect(beforeIgnored).not.toContain('Componentes modificados localmente (');
    expect(ignoredPart).toContain('modificado');
  });

  it('exports every finding as JSON with its translated message', () => {
    const json = JSON.parse(reportJson(input, t));
    expect(json).toMatchObject({ format: 'abide-report', version: 1, file: 'Checkout flow', page: 'Checkout', system: { name: 'DS - Campo' } });
    expect(json.findings).toHaveLength(findings.length);
    expect(json.findings[0].text).toBe(t(findings[0]!.message.key, findings[0]!.message.params));
    expect(json.notices[0].text).toContain('Colores sin variable ni estilo');
  });
});
