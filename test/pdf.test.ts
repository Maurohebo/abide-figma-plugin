import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { AuditSummary, Finding } from '../src/shared/findings';
import { demoFindings } from '../src/ui/bridge/fixtures';
import { translate, type Params } from '../src/ui/i18n';
import { PdfDocument, textWidth, winAnsi, wrapText } from '../src/ui/lib/pdf';
import { reportPdf } from '../src/ui/lib/report-pdf';

const latin1 = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

/** Checks the cross-reference table: every offset must point at its "n 0 obj". */
function checkStructure(pdf: string): number {
  expect(pdf.startsWith('%PDF-1.4')).toBe(true);
  const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(pdf)![1]);
  expect(pdf.slice(startxref, startxref + 4)).toBe('xref');
  const [, count] = /xref\n0 (\d+)\n/.exec(pdf.slice(startxref))!;
  const entries = pdf.slice(startxref).split('\n').slice(3, 2 + Number(count));
  entries.forEach((entry, i) => expect(pdf.slice(Number(entry.slice(0, 10)), Number(entry.slice(0, 10)) + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  for (const [, length, body] of pdf.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) expect(body!.length).toBe(Number(length));
  return Number(/\/Count (\d+)/.exec(pdf)![1]);
}

describe('pdf', () => {
  it('encodes Spanish text in WinAnsi and drops what it cannot show', () => {
    expect(winAnsi('Año «sí» – ñ')).toEqual([65, 241, 111, 32, 171, 115, 237, 187, 32, 0x96, 32, 241]);
    expect(winAnsi('A→B')).toEqual([65, 45, 62, 66]);
    expect(winAnsi('🟢 Checkout')).toEqual(winAnsi(' Checkout'));
    expect(winAnsi('漢')).toEqual([63]);
  });

  it('measures and wraps with Helvetica widths', () => {
    expect(textWidth('Hola', 10)).toBeCloseTo(((722 + 556 + 222 + 556) * 10) / 1000);
    expect(textWidth('á', 10)).toBe(textWidth('a', 10));
    const lines = wrapText('Instancia desvinculada de «Button · Type=Secondary» en la página principal', 120, 10);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(textWidth(line, 10)).toBeLessThanOrEqual(120);
    expect(wrapText('Superlargonombredecapasinespacios', 50, 10).every((l) => textWidth(l, 10) <= 50)).toBe(true);
  });

  it('writes a valid document with escaped text', () => {
    const doc = new PdfDocument('Título (prueba)');
    doc.text(40, 40, 'Hola (mundo) \\ ñ', { bold: true });
    doc.addPage();
    doc.rect(40, 40, 100, 20, [1, 0, 0]);
    const pdf = latin1(doc.toBytes());
    expect(checkStructure(pdf)).toBe(2);
    expect(pdf).toContain('(Hola \\(mundo\\) \\\\ \\361) Tj');
    expect(pdf).toContain('/Title (T\\355tulo \\(prueba\\))');
  });

  it('lays out a full audit report over several pages', () => {
    const t = (key: string, params?: Params) => translate('es', key, params);
    const findings: Finding[] = demoFindings(160);
    findings.find((f) => f.ruleId === 'component/detached')!.request = { note: 'Falta la variante con ícono', at: '2026-10-05T10:00:00Z' };
    findings.find((f) => f.ruleId === 'component/override')!.ignored = true;
    const summary = {
      scope: 'page', checked: 480, checkedByRule: {}, errors: 140, warnings: 19, ignored: 1, score: 68, byRule: {},
      byCategory: { color: { errors: 80, warnings: 0 }, brand: { errors: 10, warnings: 10 } },
      nodesVisited: 640, pagesVisited: 1, durationMs: 1234, cancelled: false, rulesRun: [], rulesSkipped: [], rulesDisabled: [],
    } as AuditSummary;
    const bytes = reportPdf(
      {
        generatedAt: new Date(2026, 9, 5, 22, 7),
        fileName: 'Checkout – Seguros Bolívar',
        scope: 'page',
        pageName: 'Checkout',
        system: { name: 'DS - Campo', revision: 2 },
        summary,
        notices: [{ code: 'rules-disabled', level: 'info', params: { rules: 't:rule.effects/raw' } }],
        findings,
      },
      t,
      'es',
    );
    const pdf = latin1(bytes);
    expect(checkStructure(pdf)).toBeGreaterThan(3);
    expect(pdf).toContain('(P\\341gina 1 de ');
    if (process.env.ABIDE_PDF_OUT) writeFileSync(process.env.ABIDE_PDF_OUT, bytes);
  });
});
