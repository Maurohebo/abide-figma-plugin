import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM script without type declarations
import { verifyUi } from '../scripts/verify-ui.mjs';

function dist(html: string, extra: string[] = []): string {
  const dir = mkdtempSync(join(tmpdir(), 'abide-verify-'));
  writeFileSync(join(dir, 'ui.html'), html);
  for (const f of ['code.js', 'manifest.json', ...extra]) writeFileSync(join(dir, f), '');
  return dir;
}

describe('verifyUi', () => {
  it('accepts a self-contained page, ignoring markup inside the bundle', async () => {
    const html = `<!doctype html><html><head><style>.a{background:url(data:image/png;base64,AA)}</style></head><body><script type="module">const s='<link href="/x.css"><img src="a.png">';</script></body></html>`;
    expect(await verifyUi(dist(html))).toEqual([]);
  });

  it('flags external scripts, stylesheets, CSS urls and stray files', async () => {
    const html = `<html><head><link rel="stylesheet" href="/assets/a.css"><style>.b{background:url(/img.png)}</style></head><body><script src="./main.js"></script></body></html>`;
    const problems: string[] = await verifyUi(dist(html, ['main.js']));
    expect(problems.some((p) => p.startsWith('external script'))).toBe(true);
    expect(problems.some((p) => p.startsWith('external resource'))).toBe(true);
    expect(problems.some((p) => p.startsWith('CSS url()'))).toBe(true);
    expect(problems.some((p) => p.startsWith('unexpected files'))).toBe(true);
  });
});
