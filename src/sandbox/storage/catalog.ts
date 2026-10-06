import { decodeInventory, encodeInventory } from '../../shared/inventory/codec';
import { summarizeInventory, type Inventory, type InventoryOrigin, type InventorySummary } from '../../shared/inventory/schema';
import { AbideError } from '../errors';

// Personal catalog in clientStorage (local to this machine, 5 MB per plugin).
// Inventories are stored zlib-compressed and base64-encoded; the index holds summaries only.

const INDEX_KEY = 'abide:catalog';
const inventoryKey = (id: string) => `abide:inventory:${id}`;

export async function listCatalog(): Promise<InventorySummary[]> {
  try {
    const index = (await figma.clientStorage.getAsync(INDEX_KEY)) as InventorySummary[] | undefined;
    return Array.isArray(index) ? index : [];
  } catch (error) {
    console.warn('[abide] clientStorage unavailable', error);
    return [];
  }
}

export async function getFromCatalog(id: string): Promise<Inventory> {
  const stored = (await figma.clientStorage.getAsync(inventoryKey(id))) as unknown;
  if (typeof stored !== 'string') throw new AbideError('catalog/not-found', `Inventory ${id} not found`);
  return decodeInventory(figma.base64Decode(stored));
}

export async function saveToCatalog(inventory: Inventory): Promise<InventorySummary> {
  try {
    await figma.clientStorage.setAsync(inventoryKey(inventory.id), figma.base64Encode(encodeInventory(inventory)));
  } catch (error) {
    throw new AbideError('catalog/storage-full', error instanceof Error ? error.message : String(error));
  }
  const summary = summarizeInventory(inventory);
  const index = (await listCatalog()).filter((s) => s.id !== inventory.id);
  await figma.clientStorage.setAsync(INDEX_KEY, [summary, ...index]);
  return summary;
}

export async function deleteFromCatalog(id: string): Promise<void> {
  await figma.clientStorage.deleteAsync(inventoryKey(id));
  const index = (await listCatalog()).filter((s) => s.id !== id);
  await figma.clientStorage.setAsync(INDEX_KEY, index);
}

/**
 * A previous inventory of the same system and origin (same asset signature, else
 * same source file name), so a new scan becomes its next revision. Origins never
 * mix: a variables-only import must not replace a full registry inventory.
 */
export async function findPrevious(
  origin: InventoryOrigin,
  signature: string,
  sourceName: string,
): Promise<InventorySummary | undefined> {
  const index = (await listCatalog()).filter((s) => s.origin === origin);
  return (signature ? index.find((s) => s.signature === signature) : undefined) ?? index.find((s) => s.sourceFileName === sourceName);
}
