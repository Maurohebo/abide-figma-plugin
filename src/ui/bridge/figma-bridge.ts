import type { RequestType, SandboxToUi, UiToSandbox } from '../../shared/messages';
import { BridgeError, EventHub, type Bridge, type RequestArgs } from './types';

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/** postMessage transport to the plugin sandbox (code.js). */
export function createFigmaBridge(): Bridge {
  let nextId = 1;
  const pending = new Map<number, Pending>();
  const hub = new EventHub();

  window.addEventListener('message', (event: MessageEvent) => {
    const msg = (event.data as { pluginMessage?: SandboxToUi } | null)?.pluginMessage;
    if (!msg || typeof msg !== 'object') return;
    if (msg.kind === 'event') {
      hub.dispatch(msg);
      return;
    }
    const entry = pending.get(msg.id);
    if (!entry) return;
    pending.delete(msg.id);
    if (msg.ok) entry.resolve(msg.result);
    else entry.reject(new BridgeError(msg.error.code, msg.error.message));
  });

  return {
    kind: 'figma',
    request<T extends RequestType>(type: T, ...args: RequestArgs<T>) {
      const id = nextId++;
      const message = { kind: 'request', id, type, payload: args[0] } as UiToSandbox;
      return new Promise<unknown>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        parent.postMessage({ pluginMessage: message }, '*');
      });
    },
    on: (type, listener) => hub.on(type, listener),
  } as Bridge;
}
