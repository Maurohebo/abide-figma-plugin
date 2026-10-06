import type {
  ProgressTask,
  RequestPayload,
  RequestResult,
  RequestType,
  ResponseMessage,
  SandboxEvent,
  SandboxEventBody,
  UiToSandbox,
} from '../shared/messages';
import { AbideError, toErrorRef } from './errors';

type Handler<T extends RequestType> = (payload: RequestPayload<T>) => Promise<RequestResult<T>> | RequestResult<T>;

const handlers = new Map<RequestType, Handler<RequestType>>();

export function handle<T extends RequestType>(type: T, handler: Handler<T>): void {
  handlers.set(type, handler as unknown as Handler<RequestType>);
}

export function emit(event: SandboxEventBody): void {
  figma.ui.postMessage({ kind: 'event', ...event } as SandboxEvent);
}

/** Throttled progress events, so long tasks don't flood the UI. */
export function progressReporter(task: ProgressTask, minIntervalMs = 100) {
  let last = 0;
  return (done: number, total: number, detail?: string, force = false): void => {
    const now = Date.now();
    if (!force && now - last < minIntervalMs) return;
    last = now;
    emit({ type: 'progress', task, done, total, detail });
  };
}

function isRequest(msg: unknown): msg is UiToSandbox {
  return typeof msg === 'object' && msg !== null && (msg as { kind?: unknown }).kind === 'request';
}

async function dispatch(msg: UiToSandbox): Promise<void> {
  let response: ResponseMessage;
  try {
    const handler = handlers.get(msg.type);
    if (!handler) throw new AbideError('unknown-request', `No handler for ${msg.type}`);
    const result = await handler(msg.payload as never);
    response = { kind: 'response', id: msg.id, ok: true, result };
  } catch (error) {
    console.error(`[abide] ${msg.type} failed`, error);
    response = { kind: 'response', id: msg.id, ok: false, error: toErrorRef(error) };
  }
  figma.ui.postMessage(response);
}

export function listen(): void {
  figma.ui.onmessage = (msg: unknown) => {
    if (isRequest(msg)) void dispatch(msg);
  };
}
