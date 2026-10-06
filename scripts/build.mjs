import { rm, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build as esbuild } from 'esbuild';
import { build as viteBuild } from 'vite';
import { DIST, manifest, PLACEHOLDER_ID, ROOT, sandboxOptions } from './config.mjs';
import { writeManifest } from './manifest.mjs';
import { verifyUi } from './verify-ui.mjs';

const kb = async (file) => `${((await stat(resolve(DIST, file))).size / 1024).toFixed(1)} kB`;

await rm(DIST, { recursive: true, force: true });
await esbuild(sandboxOptions({ dev: false }));
await viteBuild({ configFile: resolve(ROOT, 'vite.config.ts'), logLevel: 'warn' });
await writeManifest();

const problems = await verifyUi();
if (problems.length > 0) {
  console.error(`✗ dist/ui.html is not self-contained:\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
console.log(`✓ dist/manifest.json\n✓ dist/code.js  ${await kb('code.js')}\n✓ dist/ui.html  ${await kb('ui.html')} (self-contained)`);
if (manifest.id === PLACEHOLDER_ID) {
  console.warn('! Plugin ID is a placeholder: fine for development; before publishing put the ID Figma generates in package.json → figma.pluginId.');
}
