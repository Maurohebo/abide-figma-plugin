import type { Finding } from '../../shared/findings';
import { RULE_IDS } from '../../shared/rules';
import type { Params } from '../i18n';
import { PdfDocument, textWidth, wrapText, type RGB } from './pdf';
import type { ReportInput } from './report';

type Translate = (key: string, params?: Params) => string;

/** Beyond this the PDF gets unwieldy; the JSON report has everything. */
const MAX_FINDINGS = 1500;

const MARGIN = 40;
const TEXT: RGB = [0.11, 0.11, 0.11];
const MUTED: RGB = [0.42, 0.42, 0.42];
const FAINT: RGB = [0.6, 0.6, 0.6];
const ERROR: RGB = [0.85, 0.19, 0.15];
const WARNING: RGB = [0.87, 0.56, 0.0];
const BRAND: RGB = [0.05, 0.47, 0.9];
const PANEL: RGB = [0.955, 0.955, 0.955];
const RULE_LINE: RGB = [0.88, 0.88, 0.88];

function hexToRgb(hex: string): RGB {
  const v = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
  return [v(1), v(3), v(5)];
}

/** Lays out the report top-down, starting new pages as needed. */
class Layout {
  y = MARGIN;
  readonly width: number;
  readonly bottom: number;

  constructor(readonly doc: PdfDocument) {
    this.width = doc.width - MARGIN * 2;
    this.bottom = doc.height - 56;
  }

  ensure(height: number): void {
    if (this.y + height <= this.bottom) return;
    this.doc.addPage();
    this.y = MARGIN;
  }

  paragraph(text: string, size: number, color: RGB, opts: { bold?: boolean; x?: number; gap?: number } = {}): void {
    const x = opts.x ?? MARGIN;
    const lines = wrapText(text, this.width - (x - MARGIN), size, opts.bold);
    const lead = size * 1.35;
    for (const line of lines) {
      this.ensure(lead);
      this.doc.text(x, this.y, line, { size, bold: opts.bold, color });
      this.y += lead;
    }
    this.y += opts.gap ?? 0;
  }

  heading(text: string): void {
    this.ensure(40);
    this.y += 10;
    this.paragraph(text, 12, TEXT, { bold: true, gap: 4 });
  }
}

function findingBlock(layout: Layout, f: Finding, t: Translate, muted = false): void {
  const { doc } = layout;
  const x = MARGIN + 18;
  const width = layout.width - 18;
  const lines: { text: string; size: number; color: RGB; bold?: boolean }[] = [];
  const add = (text: string, size: number, color: RGB, bold?: boolean) =>
    wrapText(text, width, size, bold).forEach((line) => lines.push({ text: line, size, color, bold }));

  add(t(f.message.key, f.message.params), 9.5, muted ? MUTED : TEXT);
  add(`${f.node.name} · ${f.node.pageName}`, 8.5, MUTED);
  const s = f.suggestion;
  if (s) {
    const match = t(`${f.ruleId === 'brand/logo' ? 'suggestion.logo' : 'suggestion'}.${s.match}`);
    add(t('report.suggestion', { name: s.target.name, match }), 8.5, BRAND);
    const others = (s.options ?? []).filter((o) => o.key !== s.target.key).map((o) => o.name);
    if (others.length > 0) add(t('report.options', { names: others.join(', ') }), 8, FAINT);
  }
  if (f.request) add(t('report.request', { note: f.request.note || t('detached.noNote') }), 8.5, MUTED);

  const height = lines.reduce((sum, l) => sum + l.size * 1.35, 0) + 9;
  layout.ensure(height);
  const top = layout.y;
  doc.dot(MARGIN + 5, top + 5.5, 3, muted ? FAINT : f.severity === 'error' ? ERROR : WARNING);
  if (f.current.kind === 'color') doc.rect(MARGIN + 1, top + 13, 8, 8, hexToRgb(f.current.hex), RULE_LINE);
  let y = top;
  for (const line of lines) {
    doc.text(x, y, line.text, { size: line.size, color: line.color, bold: line.bold });
    y += line.size * 1.35;
  }
  layout.y = top + height;
  doc.line(x, layout.y - 4.5, MARGIN + layout.width, layout.y - 4.5, RULE_LINE);
}

/** Grey band with the group title and, optionally, its count on the right. */
function groupHeader(layout: Layout, title: string, count?: number): void {
  const { doc } = layout;
  layout.ensure(60);
  layout.y += 8;
  doc.rect(MARGIN, layout.y, layout.width, 20, PANEL);
  doc.text(MARGIN + 8, layout.y + 5.5, title, { size: 10.5, bold: true, color: TEXT });
  if (count !== undefined) {
    const label = String(count);
    doc.text(MARGIN + layout.width - 8 - textWidth(label, 10), layout.y + 5.5, label, { size: 10, color: MUTED });
  }
  layout.y += 27;
}

function scoreCards(layout: Layout, input: ReportInput, t: Translate): void {
  const { doc } = layout;
  const { summary } = input;
  const cards: [string, string, RGB][] = [
    [t('audit.summary.score'), summary.score === null ? '—' : `${summary.score}%`, TEXT],
    [t('audit.summary.errors'), String(summary.errors), ERROR],
    [t('audit.summary.warnings'), String(summary.warnings), WARNING],
    [t('report.cards.ignored'), String(summary.ignored), MUTED],
  ];
  const gap = 8;
  const w = (layout.width - gap * 3) / 4;
  cards.forEach(([label, value, color], i) => {
    const x = MARGIN + i * (w + gap);
    doc.rect(x, layout.y, w, 46, PANEL);
    doc.text(x + 9, layout.y + 8, label, { size: 8, color: MUTED });
    doc.text(x + 9, layout.y + 21, value, { size: 18, bold: true, color });
  });
  layout.y += 56;
}

/** The audit report as a PDF (A4), in the interface language. */
export function reportPdf(input: ReportInput, t: Translate, locale: string): Uint8Array {
  const doc = new PdfDocument(t('report.title'));
  const layout = new Layout(doc);
  const { summary } = input;

  layout.paragraph(t('report.title'), 18, TEXT, { bold: true, gap: 4 });
  const scope = t(`report.scope.${input.scope}`);
  for (const line of [
    t('report.file', { name: input.fileName }),
    t('report.scope', { scope: input.scope === 'document' ? scope : `${scope} «${input.pageName}»` }),
    input.system ? t('report.system', { name: input.system.name, revision: input.system.revision }) : t('report.noSystem'),
    t('report.date', { date: input.generatedAt.toLocaleString(locale) }),
  ]) {
    layout.paragraph(line, 9, MUTED);
  }
  layout.y += 10;
  scoreCards(layout, input, t);
  layout.paragraph(
    t('audit.summary.detail', { checked: summary.checked, nodes: summary.nodesVisited, seconds: (summary.durationMs / 1000).toFixed(1) }),
    8.5,
    MUTED,
  );
  const categories = Object.entries(summary.byCategory).map(([c, counts]) => `${t(`category.${c}`)} · ${counts.errors + counts.warnings}`);
  if (categories.length > 0) layout.paragraph(categories.join('    '), 8.5, MUTED);
  if (summary.cancelled) layout.paragraph(t('audit.cancelled'), 9, WARNING, { bold: true });

  if (input.notices.length > 0) {
    layout.heading(t('report.notices'));
    for (const n of input.notices) layout.paragraph(`•  ${t(`notice.${n.code}`, n.params)}`, 9, TEXT, { gap: 2 });
  }

  const counted = input.findings.filter((f) => !f.ignored);
  const shown = counted.slice(0, MAX_FINDINGS);
  if (counted.length === 0) {
    layout.heading(t('audit.empty'));
  } else if (counted.length > shown.length) {
    layout.y += 6;
    layout.paragraph(t('report.truncated', { count: MAX_FINDINGS }), 9, WARNING, { bold: true });
  }
  for (const ruleId of RULE_IDS) {
    const list = shown.filter((f) => f.ruleId === ruleId);
    if (list.length === 0) continue;
    groupHeader(layout, t(`rule.${ruleId}`), counted.filter((f) => f.ruleId === ruleId).length);
    for (const f of list) findingBlock(layout, f, t);
  }

  const requests = input.findings.filter((f) => f.request);
  if (requests.length > 0) {
    groupHeader(layout, t('report.requests', { count: requests.length }));
    for (const f of requests) findingBlock(layout, f, t);
  }
  const ignored = input.findings.filter((f) => f.ignored).slice(0, MAX_FINDINGS);
  if (ignored.length > 0) {
    groupHeader(layout, t('report.ignored', { count: ignored.length }));
    for (const f of ignored) findingBlock(layout, f, t, true);
  }

  const total = doc.pageCount;
  for (let i = 0; i < total; i++) {
    doc.onPage(i, () => {
      const y = doc.height - 34;
      doc.line(MARGIN, y - 6, doc.width - MARGIN, y - 6, RULE_LINE);
      doc.text(MARGIN, y, `Abide · ${input.fileName}`, { size: 8, color: FAINT });
      const page = t('report.page', { page: i + 1, total });
      doc.text(doc.width - MARGIN - textWidth(page, 8), y, page, { size: 8, color: FAINT });
    });
  }
  return doc.toBytes();
}
