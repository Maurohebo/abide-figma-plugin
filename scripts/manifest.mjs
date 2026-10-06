import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DIST, manifest } from './config.mjs';

export async function writeManifest() {
  await mkdir(DIST, { recursive: true });
  await writeFile(resolve(DIST, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}
