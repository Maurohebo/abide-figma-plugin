import { INVENTORY_FORMAT, INVENTORY_SCHEMA_VERSION, type Inventory } from './schema';

export type InventoryErrorCode = 'not-inventory' | 'newer-schema' | 'invalid';

export class InventoryFormatError extends Error {
  constructor(
    readonly code: InventoryErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'InventoryFormatError';
  }
}

type Raw = Record<string, unknown>;

/**
 * Upgrades from schema N to N+1, keyed by N. Add an entry here whenever
 * INVENTORY_SCHEMA_VERSION is bumped so older exports keep loading.
 */
const MIGRATIONS: Record<number, (raw: Raw) => Raw> = {};

function isObject(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(raw: Raw, field: string): void {
  if (typeof raw[field] !== 'string') throw new InventoryFormatError('invalid', `"${field}" must be a string`);
}

function requireArray(raw: Raw, field: string): unknown[] {
  const value = raw[field];
  if (!Array.isArray(value)) throw new InventoryFormatError('invalid', `"${field}" must be an array`);
  return value;
}

function requireEntries(list: unknown[], field: string, keys: string[]): void {
  list.forEach((entry, i) => {
    if (!isObject(entry)) throw new InventoryFormatError('invalid', `${field}[${i}] must be an object`);
    for (const key of keys) {
      if (entry[key] === undefined) throw new InventoryFormatError('invalid', `${field}[${i}].${key} is missing`);
    }
  });
}

/** Validates an unknown value (e.g. parsed JSON) and migrates it to the current schema. */
export function parseInventory(input: unknown): Inventory {
  if (!isObject(input) || input.format !== INVENTORY_FORMAT) {
    throw new InventoryFormatError('not-inventory', 'Not an Abide inventory');
  }
  let version = input.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new InventoryFormatError('invalid', '"schemaVersion" must be a positive integer');
  }
  if (version > INVENTORY_SCHEMA_VERSION) {
    throw new InventoryFormatError(
      'newer-schema',
      `Inventory schema ${version} is newer than supported (${INVENTORY_SCHEMA_VERSION})`,
    );
  }

  let raw: Raw = input;
  while (version < INVENTORY_SCHEMA_VERSION) {
    const migrate = MIGRATIONS[version];
    if (!migrate) throw new InventoryFormatError('invalid', `No migration from schema ${version}`);
    raw = migrate(raw);
    version += 1;
  }

  for (const field of ['id', 'name', 'createdAt', 'updatedAt', 'origin']) requireString(raw, field);
  if (typeof raw.revision !== 'number') throw new InventoryFormatError('invalid', '"revision" must be a number');
  if (!isObject(raw.source) || !isObject(raw.coverage)) {
    throw new InventoryFormatError('invalid', '"source" and "coverage" are required');
  }
  requireEntries(requireArray(raw, 'collections'), 'collections', ['key', 'name', 'modes', 'defaultModeId']);
  requireEntries(requireArray(raw, 'variables'), 'variables', ['key', 'name', 'collectionKey', 'type', 'values']);
  requireEntries(requireArray(raw, 'styles'), 'styles', ['key', 'name', 'type']);
  requireEntries(requireArray(raw, 'components'), 'components', ['key', 'name', 'kind']);

  return raw as unknown as Inventory;
}
