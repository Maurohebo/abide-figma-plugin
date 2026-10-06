import { chunkString } from '../../core/text';
import { decodeInventory, encodeInventory } from '../../shared/inventory/codec';
import { summarizeInventory, type Inventory, type InventorySummary } from '../../shared/inventory/schema';

// Copy of the active inventory inside the audited file (root pluginData), so every
// teammate who opens the file with the plugin gets the same system. pluginData
// entries are limited to 100 kB, so the compressed inventory is split in chunks.

const META_KEY = 'active:meta';
const COUNT_KEY = 'active:chunks';
const chunkKey = (i: number) => `active:${i}`;
const CHUNK_SIZE = 90_000;

export function writeDocumentCopy(inventory: Inventory): void {
  const root = figma.root;
  const chunks = chunkString(figma.base64Encode(encodeInventory(inventory)), CHUNK_SIZE);
  const previous = Number(root.getPluginData(COUNT_KEY) || 0);
  chunks.forEach((chunk, i) => root.setPluginData(chunkKey(i), chunk));
  for (let i = chunks.length; i < previous; i++) root.setPluginData(chunkKey(i), '');
  root.setPluginData(COUNT_KEY, String(chunks.length));
  root.setPluginData(META_KEY, JSON.stringify(summarizeInventory(inventory)));
}

export function readDocumentMeta(): InventorySummary | null {
  const raw = figma.root.getPluginData(META_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as InventorySummary;
  } catch {
    return null;
  }
}

export function readDocumentCopy(): Inventory | null {
  const root = figma.root;
  const count = Number(root.getPluginData(COUNT_KEY) || 0);
  if (!count) return null;
  let encoded = '';
  for (let i = 0; i < count; i++) encoded += root.getPluginData(chunkKey(i));
  try {
    return decodeInventory(figma.base64Decode(encoded));
  } catch (error) {
    console.warn('[abide] stored inventory copy is unreadable', error);
    return null;
  }
}

export function clearDocumentCopy(): void {
  const root = figma.root;
  const count = Number(root.getPluginData(COUNT_KEY) || 0);
  for (let i = 0; i < count; i++) root.setPluginData(chunkKey(i), '');
  root.setPluginData(COUNT_KEY, '');
  root.setPluginData(META_KEY, '');
}
