import { InventoryFormatError } from '../shared/inventory/migrate';
import type { ErrorRef } from '../shared/messages';

/** Error with a stable code the UI can translate. */
export class AbideError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'AbideError';
  }
}

export function toErrorRef(error: unknown): ErrorRef {
  if (error instanceof AbideError) return { code: error.code, message: error.message };
  if (error instanceof InventoryFormatError) return { code: `inventory/${error.code}`, message: error.message };
  if (error instanceof Error) return { code: 'unexpected', message: error.message };
  return { code: 'unexpected', message: String(error) };
}
