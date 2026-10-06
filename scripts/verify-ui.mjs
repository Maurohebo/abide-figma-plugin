import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DIST } from './config.mjs';

const EXPECTED_FILES = ['code.js', 'manifest.json', 'ui.html'];

/**
 * Figma loads the UI from a single HTML string: any reference to another file
 * or absolute path would break inside the plugin. Returns the problems found.
 */
export async function verifyUi(dir = DIST) {
  const problems = [];
  const html = await readFile(resolve(dir, 'ui.html'), 'utf8');

  // Strip inline script and style bodies so strings inside the bundle don't count as markup.
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '<script></script>').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '<style></style>');

  for (const [, attrs] of scripts) {
    if (/\bsrc\s*=/.test(attrs)) problems.push(`external script: <script${attrs}>`);
  }
  for (const tag of markup.match(/<link\b[^>]*>/gi) ?? []) problems.push(`external resource: ${tag}`);
  for (const [, , value] of markup.matchAll(/\b(src|href|srcset|poster)\s*=\s*["']([^"']*)["']/gi)) {
    if (!/^(data:|blob:|#|javascript:)/i.test(value)) problems.push(`file reference: ${value}`);
  }
  for (const [, css] of styles) {
    for (const [, url] of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
      if (!/^(data:|#)/i.test(url)) problems.push(`CSS url(): ${url}`);
    }
    for (const [, url] of css.matchAll(/@import\s+(?:url\()?["']?([^"');]+)/gi)) problems.push(`CSS @import: ${url}`);
  }
  if (/["'(]\/(assets|_astro|src)\//.test(html)) problems.push('absolute asset path found in ui.html');
  if (scripts.length === 0) problems.push('no inline script: the UI bundle was not inlined');

  const files = (await readdir(dir)).filter((f) => !f.startsWith('.')).sort();
  const extra = files.filter((f) => !EXPECTED_FILES.includes(f));
  if (extra.length > 0) problems.push(`unexpected files in dist/: ${extra.join(', ')}`);
  for (const f of EXPECTED_FILES) if (!files.includes(f)) problems.push(`missing dist/${f}`);

  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = await verifyUi();
  if (problems.length > 0) {
    console.error(`✗ dist/ui.html is not self-contained:\n  - ${problems.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ dist/ui.html is self-contained (no external files, no absolute paths)');
}
