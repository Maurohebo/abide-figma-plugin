import { detectLayers } from '../core/layers';
import { fnv1a, randomId } from '../core/text';
import { INVENTORY_FORMAT, INVENTORY_SCHEMA_VERSION, type Inventory } from '../shared/inventory/schema';
import type { LibraryInfo } from '../shared/messages';
import { progressReporter } from './bridge';
import { isReadOnly } from './env';
import { AbideError } from './errors';
import { mapLimit } from './scheduler';
import { findPrevious, getFromCatalog } from './storage/catalog';
import { serializeCollection, serializeVariables, ValueResolver } from './variables';
import { PLUGIN_VERSION } from './version';

// The Plugin API only lists libraries that publish variables, and only their
// variable collections. Styles and components of a library cannot be listed from
// another file: those need an inventory registered in the library file itself.

export async function listLibraries(): Promise<LibraryInfo[]> {
  const collections = await figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync();
  const byLibrary = new Map<string, LibraryInfo>();
  for (const c of collections) {
    const entry = byLibrary.get(c.libraryName) ?? { libraryName: c.libraryName, collections: [] };
    entry.collections.push({ key: c.key, name: c.name });
    byLibrary.set(c.libraryName, entry);
  }
  return [...byLibrary.values()].sort((a, b) => a.libraryName.localeCompare(b.libraryName));
}

/** Keys of every variable collection available through enabled libraries. */
export async function enabledCollectionKeys(): Promise<Set<string>> {
  const collections = await figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync();
  return new Set(collections.map((c) => c.key));
}

/**
 * Builds a variables-only inventory from an enabled library by importing each
 * variable (values and scopes are not exposed otherwise). Imports touch the
 * document, so this is not available in Dev Mode.
 */
export async function importLibrary(libraryName: string, collectionKeys: string[]): Promise<Inventory> {
  if (isReadOnly()) throw new AbideError('library/read-only');
  const progress = progressReporter('library-import');

  const available = await figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync();
  const selected = available.filter((c) => c.libraryName === libraryName && collectionKeys.includes(c.key));
  if (selected.length === 0) throw new AbideError('library/not-found');

  const libraryVariables: LibraryVariable[] = [];
  for (const c of selected) libraryVariables.push(...(await figma.teamLibrary.getVariablesInLibraryCollectionAsync(c.key)));

  let done = 0;
  let failed = 0;
  const imported = (
    await mapLimit(libraryVariables, 8, async (lv) => {
      try {
        return await figma.variables.importVariableByKeyAsync(lv.key);
      } catch {
        failed += 1;
        return null;
      } finally {
        done += 1;
        progress(done, libraryVariables.length, 'import');
      }
    })
  ).filter((v): v is Variable => v !== null);
  if (imported.length === 0) throw new AbideError('library/import-failed');

  const resolver = new ValueResolver({ variables: imported });
  const collectionsById = new Map<string, VariableCollection>();
  for (const id of new Set(imported.map((v) => v.variableCollectionId))) {
    const collection = await resolver.collection(id);
    if (collection) collectionsById.set(id, collection);
  }

  const { variables } = await serializeVariables(imported, {
    resolver,
    collectionsById,
    published: () => true,
    onProgress: (d, t) => progress(d, t, 'values'),
  });
  const collections = [...collectionsById.values()].map(serializeCollection);
  const layers = detectLayers(collections, variables);
  for (const c of collections) c.layer = layers[c.key] ?? 'unknown';

  const signature = fnv1a(collections.map((c) => c.key).sort().join('|'));
  const previousSummary = await findPrevious('library-import', signature, libraryName);
  const previous = previousSummary ? await getFromCatalog(previousSummary.id).catch(() => undefined) : undefined;
  const now = new Date().toISOString();

  if (failed > 0) console.warn(`[abide] ${failed} library variables could not be imported`);

  return {
    format: INVENTORY_FORMAT,
    schemaVersion: INVENTORY_SCHEMA_VERSION,
    id: previous?.id ?? randomId(),
    name: previous?.name ?? libraryName,
    revision: (previous?.revision ?? 0) + 1,
    versionLabel: previous?.versionLabel,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    origin: 'library-import',
    source: { fileName: libraryName, libraryName, signature, pluginVersion: PLUGIN_VERSION },
    coverage: { variables: true, styles: false, components: false },
    includesUnpublished: false,
    collections,
    variables,
    styles: [],
    components: [],
    profile: previous?.profile,
  };
}
