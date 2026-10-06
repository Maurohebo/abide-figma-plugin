import type { Inventory } from '../shared/inventory/schema';
import { summarizeInventory } from '../shared/inventory/schema';
import type { ActiveSystem, LibraryStatus } from '../shared/messages';
import { isReadOnly } from './env';
import { enabledCollectionKeys } from './library';
import { getFromCatalog, listCatalog, saveToCatalog } from './storage/catalog';
import { clearDocumentCopy, readDocumentCopy, writeDocumentCopy } from './storage/document';

// The design system the current file is audited against. Persisted as a copy in
// the file (when writable) and kept in memory for the session.

interface Active {
  inventory: Inventory;
  storedIn: ActiveSystem['storedIn'];
}

let active: Active | null | undefined;

// Reference modes (e.g. the brand of a multi-brand system) live in the audited file,
// next to the inventory copy; in read-only sessions they are kept in memory.
const MODES_KEY = 'config:referenceModes';
let sessionModes: Record<string, string> | null = null;

export function getReferenceModes(): Record<string, string> {
  if (sessionModes) return sessionModes;
  try {
    return JSON.parse(figma.root.getPluginData(MODES_KEY) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function saveReferenceModes(modes: Record<string, string>): void {
  if (!isReadOnly()) {
    try {
      figma.root.setPluginData(MODES_KEY, JSON.stringify(modes));
      sessionModes = null;
      return;
    } catch (error) {
      console.warn('[abide] could not store reference modes in this file', error);
    }
  }
  sessionModes = modes;
}

async function load(): Promise<Active | null> {
  if (active !== undefined) return active;
  const copy = readDocumentCopy();
  active = copy ? { inventory: copy, storedIn: 'document' } : null;
  if (copy) await adoptIntoCatalog(copy);
  return active;
}

/** A teammate's system found in this file is added to the personal catalog, unless a newer revision is already there. */
async function adoptIntoCatalog(inventory: Inventory): Promise<void> {
  try {
    const existing = (await listCatalog()).find((s) => s.id === inventory.id);
    if (!existing || existing.revision < inventory.revision) await saveToCatalog(inventory);
  } catch (error) {
    console.warn('[abide] could not add inventory to the catalog', error);
  }
}

export async function getActiveInventory(): Promise<Inventory | null> {
  return (await load())?.inventory ?? null;
}

async function libraryStatus(inventory: Inventory): Promise<LibraryStatus> {
  if (inventory.collections.length === 0) return 'unknown';
  const keys = new Set(inventory.collections.map((c) => c.key));
  const local = await figma.variables.getLocalVariableCollectionsAsync();
  if (local.some((c) => keys.has(c.key))) return 'this-file';
  try {
    const enabled = await enabledCollectionKeys();
    return [...keys].some((k) => enabled.has(k)) ? 'enabled' : 'not-enabled';
  } catch {
    return 'unknown';
  }
}

async function describe(current: Active | null): Promise<ActiveSystem | null> {
  if (!current) return null;
  const catalogEntry = (await listCatalog()).find((s) => s.id === current.inventory.id);
  const collectionKeys = new Set(current.inventory.collections.map((c) => c.key));
  const referenceModes = Object.fromEntries(Object.entries(getReferenceModes()).filter(([k]) => collectionKeys.has(k)));
  return {
    summary: summarizeInventory(current.inventory),
    multiModeCollections: current.inventory.collections
      .filter((c) => c.modes.length > 1)
      .map((c) => ({ key: c.key, name: c.name, modes: c.modes, defaultModeId: c.defaultModeId })),
    referenceModes,
    storedIn: current.storedIn,
    libraryStatus: await libraryStatus(current.inventory),
    newerRevisionInCatalog:
      catalogEntry && catalogEntry.revision > current.inventory.revision ? catalogEntry.revision : undefined,
  };
}

export async function getActiveSystem(): Promise<ActiveSystem | null> {
  return describe(await load());
}

export async function setActiveSystem(id: string | null): Promise<ActiveSystem | null> {
  if (id === null) {
    if (!isReadOnly()) clearDocumentCopy();
    active = null;
    return null;
  }
  const inventory = await getFromCatalog(id);
  let storedIn: Active['storedIn'] = 'session';
  if (!isReadOnly()) {
    try {
      writeDocumentCopy(inventory);
      storedIn = 'document';
    } catch (error) {
      console.warn('[abide] could not store the inventory in this file', error);
    }
  }
  active = { inventory, storedIn };
  return describe(active);
}

export async function setReferenceMode(collectionKey: string, modeId: string | null): Promise<ActiveSystem | null> {
  const modes = { ...getReferenceModes() };
  if (modeId) modes[collectionKey] = modeId;
  else delete modes[collectionKey];
  saveReferenceModes(modes);
  return describe(await load());
}
