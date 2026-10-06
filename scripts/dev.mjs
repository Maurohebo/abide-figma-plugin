import { resolve } from 'node:path';
import { context } from 'esbuild';
import { build as viteBuild } from 'vite';
import { ROOT, sandboxOptions } from './config.mjs';
import { writeManifest } from './manifest.mjs';
import { verifyUi } from './verify-ui.mjs';

// Rebuilds dist/code.js (esbuild watch) and dist/ui.html (vite build --watch)
// on save. Figma picks up the new files the next time the plugin runs.

const time = () => new Date().toLocaleTimeString();

await writeManifest();

const sandbox = await context({
  ...sandboxOptions({ dev: true }),
  plugins: [
    {
      name: 'log',
      setup(build) {
        build.onEnd((result) => {
          if (result.errors.length === 0) console.log(`[${time()}] code.js rebuilt`);
        });
      },
    },
  ],
});
await sandbox.watch();

const watcher = await viteBuild({
  configFile: resolve(ROOT, 'vite.config.ts'),
  mode: 'development',
  logLevel: 'warn',
  build: { watch: {}, minify: false },
});

watcher.on('event', async (event) => {
  if (event.code === 'END') {
    const problems = await verifyUi().catch((error) => [String(error)]);
    console.log(
      problems.length === 0 ? `[${time()}] ui.html rebuilt` : `[${time()}] ui.html rebuilt with problems:\n  - ${problems.join('\n  - ')}`,
    );
  } else if (event.code === 'ERROR') {
    console.error(`[${time()}] ui.html build failed:`, event.error?.message ?? event.error);
  }
});

console.log('Watching src/ — rebuilding dist/code.js and dist/ui.html on save. Ctrl+C to stop.');

const stop = async () => {
  await sandbox.dispose();
  await watcher.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
