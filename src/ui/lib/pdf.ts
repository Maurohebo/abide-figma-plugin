// Minimal PDF writer for reports: A4 pages, Helvetica and Helvetica-Bold (the
// standard fonts every PDF reader has, so nothing is embedded), text, rectangles,
// lines and dots. No dependencies: the UI must stay a single offline file.
// Text uses WinAnsiEncoding (Latin alphabets: Spanish, English, Portuguese...);
// other characters become "?" and emoji are dropped.

export type RGB = [number, number, number];

export interface TextStyle {
  size?: number;
  bold?: boolean;
  color?: RGB;
}

const A4: [number, number] = [595.28, 841.89];

// WinAnsi bytes 0x80–0x9F that differ from Latin-1.
const WIN_ANSI_EXTRA: Record<string, number> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a,
  '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97,
  '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};

// Readable stand-ins for common symbols outside WinAnsi.
const REPLACEMENTS: Record<string, string> = { '→': '->', '←': '<-', '↺': '', '✓': '', '⌘': 'Cmd', 'Δ': 'Delta ', '≈': '~' };

/** WinAnsi byte codes of a string (each < 256). */
export function winAnsi(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const replaced = REPLACEMENTS[ch];
    if (replaced !== undefined) {
      out.push(...winAnsi(replaced));
      continue;
    }
    const code = ch.codePointAt(0)!;
    if (code === 0x09 || code === 0x0a) out.push(0x20);
    else if (code >= 0x20 && code <= 0x7e) out.push(code);
    else if (code >= 0xa0 && code <= 0xff) out.push(code);
    else if (WIN_ANSI_EXTRA[ch] !== undefined) out.push(WIN_ANSI_EXTRA[ch]!);
    else if (code > 0xffff || (code >= 0xfe00 && code <= 0xfe0f) || code === 0x200d || (code >= 0x2600 && code <= 0x27bf)) continue;
    else out.push(0x3f);
  }
  return out;
}

// Helvetica advance widths (1/1000 em) for ASCII 32–126, regular and bold (Adobe AFM).
const REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556,
  556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611,
  611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];
const SPECIAL: Record<number, number> = { 0x85: 1000, 0x95: 350, 0x96: 556, 0x97: 1000, 0x91: 222, 0x92: 222, 0x93: 333, 0x94: 333, 0xab: 556, 0xbb: 556, 0xb7: 278, 0xa0: 278, 0xbf: 611, 0xa1: 333, 0xb0: 400, 0xd7: 584, 0x80: 556 };

function charWidth(byte: number, bold: boolean): number {
  const table = bold ? BOLD : REGULAR;
  if (byte >= 32 && byte <= 126) return table[byte - 32]!;
  if (SPECIAL[byte] !== undefined) return SPECIAL[byte]!;
  // Accented letters are as wide as their base letter.
  const base = String.fromCharCode(byte).normalize('NFD').charCodeAt(0);
  if (base >= 32 && base <= 126) return table[base - 32]!;
  return 556;
}

export function textWidth(text: string, size: number, bold = false): number {
  return (winAnsi(text).reduce((sum, b) => sum + charWidth(b, bold), 0) * size) / 1000;
}

/** Splits text into lines no wider than `max` points, breaking long words if needed. */
export function wrapText(text: string, max: number, size: number, bold = false): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, size, bold) <= max) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      let rest = word;
      while (textWidth(rest, size, bold) > max) {
        let cut = rest.length - 1;
        while (cut > 1 && textWidth(rest.slice(0, cut), size, bold) > max) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

function pdfString(text: string): string {
  return `(${winAnsi(text)
    .map((b) => (b === 0x28 || b === 0x29 || b === 0x5c ? `\\${String.fromCharCode(b)}` : b > 126 ? `\\${b.toString(8).padStart(3, '0')}` : String.fromCharCode(b)))
    .join('')})`;
}

const n = (v: number) => (Math.round(v * 100) / 100).toString();
const rgb = (c: RGB) => c.map(n).join(' ');

/** A document drawn top-down in points, with the origin at the top-left corner. */
export class PdfDocument {
  readonly width = A4[0];
  readonly height = A4[1];
  private pages: string[][] = [];

  constructor(private readonly title: string) {
    this.addPage();
  }

  get pageCount(): number {
    return this.pages.length;
  }

  addPage(): void {
    this.pages.push([]);
  }

  private get ops(): string[] {
    return this.pages[this.pages.length - 1]!;
  }

  /** Draws on a given page (0-based), e.g. footers once the page count is known. */
  onPage(index: number, draw: () => void): void {
    const saved = this.pages;
    this.pages = [saved[index]!];
    try {
      draw();
    } finally {
      this.pages = saved;
    }
  }

  /** `y` is the top of the text line. */
  text(x: number, y: number, text: string, style: TextStyle = {}): void {
    const size = style.size ?? 10;
    const baseline = this.height - y - size * 0.8;
    this.ops.push(`BT ${rgb(style.color ?? [0, 0, 0])} rg /${style.bold ? 'F2' : 'F1'} ${n(size)} Tf ${n(x)} ${n(baseline)} Td ${pdfString(text)} Tj ET`);
  }

  rect(x: number, y: number, w: number, h: number, fill: RGB, stroke?: RGB): void {
    const box = `${n(x)} ${n(this.height - y - h)} ${n(w)} ${n(h)} re`;
    this.ops.push(stroke ? `${rgb(fill)} rg ${rgb(stroke)} RG 0.5 w ${box} B` : `${rgb(fill)} rg ${box} f`);
  }

  line(x1: number, y1: number, x2: number, y2: number, color: RGB, width = 0.5): void {
    this.ops.push(`${rgb(color)} RG ${n(width)} w ${n(x1)} ${n(this.height - y1)} m ${n(x2)} ${n(this.height - y2)} l S`);
  }

  dot(cx: number, cy: number, r: number, color: RGB): void {
    const k = r * 0.5523;
    const y = this.height - cy;
    this.ops.push(
      `${rgb(color)} rg ${n(cx + r)} ${n(y)} m ` +
        `${n(cx + r)} ${n(y + k)} ${n(cx + k)} ${n(y + r)} ${n(cx)} ${n(y + r)} c ` +
        `${n(cx - k)} ${n(y + r)} ${n(cx - r)} ${n(y + k)} ${n(cx - r)} ${n(y)} c ` +
        `${n(cx - r)} ${n(y - k)} ${n(cx - k)} ${n(y - r)} ${n(cx)} ${n(y - r)} c ` +
        `${n(cx + k)} ${n(y - r)} ${n(cx + r)} ${n(y - k)} ${n(cx + r)} ${n(y)} c f`,
    );
  }

  /** Serializes to PDF 1.4 bytes. */
  toBytes(): Uint8Array {
    const objects: string[] = [];
    /** Returns the new object's number (1-based). */
    const add = (body: string) => objects.push(body);
    const pageIds: number[] = [];
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add(''); // pages tree, filled below
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const info = add(`<< /Title ${pdfString(this.title)} /Producer (Abide) >>`);
    for (const ops of this.pages) {
      const stream = ops.join('\n');
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      pageIds.push(
        add(
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(this.width)} ${n(this.height)}] ` +
            `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${content} 0 R >>`,
        ),
      );
    }
    objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

    // Everything above is ASCII (text is escaped), so string length = byte length.
    let out = '%PDF-1.4\n%âãÏÓ\n';
    const offsets: number[] = [];
    objects.forEach((body, i) => {
      offsets.push(out.length);
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
}
