import type {
  RequestPayload,
  RequestResult,
  RequestType,
  SandboxEvent,
  SandboxEventOf,
  SandboxEventType,
} from '../../shared/messages';

export type RequestArgs<T extends RequestType> = RequestPayload<T> extends void ? [] : [payload: RequestPayload<T>];

/** Same contract for the real sandbox and the browser mock used by `pnpm dev:ui`. */
export interface Bridge {
  readonly kind: 'figma' | 'mock';
  request<T extends RequestType>(type: T, ...args: RequestArgs<T>): Promise<RequestResult<T>>;
  on<T extends SandboxEventType>(type: T, listener: (event: SandboxEventOf<T>) => void): () => void;
}

export class BridgeError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'BridgeError';
  }
}

export class EventHub {
  private readonly listeners = new Map<string, Set<(event: SandboxEvent) => void>>();

  on<T extends SandboxEventType>(type: T, listener: (event: SandboxEventOf<T>) => void): () => void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener as (event: SandboxEvent) => void);
    this.listeners.set(type, set);
    return () => set.delete(listener as (event: SandboxEvent) => void);
  }

  dispatch(event: SandboxEvent): void {
    this.listeners.get(event.type)?.forEach((listener) => listener(event));
  }
}
