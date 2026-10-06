import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import { parseInventory } from './migrate';
import type { Inventory } from './schema';

// Inventories can reach a few MB as JSON; clientStorage (5 MB per plugin) and
// pluginData (100 kB per entry) both benefit from compression. fflate is pure JS
// so the same code runs in the Figma sandbox, the UI and Node tests.

export function encodeInventory(inventory: Inventory): Uint8Array {
  return zlibSync(strToU8(JSON.stringify(inventory)), { level: 6 });
}

export function decodeInventory(bytes: Uint8Array): Inventory {
  return parseInventory(JSON.parse(strFromU8(unzlibSync(bytes))));
}
