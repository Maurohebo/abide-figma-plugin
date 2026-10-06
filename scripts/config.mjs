import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..');
export const DIST = resolve(ROOT, 'dist');

const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
export const VERSION = pkg.version;

/** Placeholder until Figma assigns the real ID (Publish → "Generate ID"). */
export const PLACEHOLDER_ID = 'abide-design-system-linter';

/**
 * Figma manifest. `id` must be the one Figma assigns when the plugin is first
 * published: put it in package.json → figma.pluginId (FIGMA_PLUGIN_ID overrides).
 * https://developers.figma.com/docs/plugins/manifest/
 */
export const manifest = {
  name: 'Abide – Design System Linter',
  id: process.env.FIGMA_PLUGIN_ID || pkg.figma?.pluginId || PLACEHOLDER_ID,
  api: '1.0.0',
  main: 'code.js',
  ui: 'ui.html',
  editorType: ['figma', 'dev'],
  capabilities: ['inspect'],
  documentAccess: 'dynamic-page',
  permissions: ['teamlibrary'],
  networkAccess: {
    allowedDomains: ['none'],
  },
};

/** esbuild options for the sandbox bundle (dist/code.js). */
export function sandboxOptions({ dev }) {
  return {
    entryPoints: [resolve(ROOT, 'src/sandbox/main.ts')],
    outfile: resolve(DIST, 'code.js'),
    bundle: true,
    format: 'iife',
    // The Figma sandbox is not a browser: keep syntax conservative.
    target: 'es2017',
    platform: 'browser',
    minify: !dev,
    legalComments: 'none',
    define: { __PLUGIN_VERSION__: JSON.stringify(VERSION) },
    logLevel: 'warning',
  };
}
