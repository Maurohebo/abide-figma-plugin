import { createFigmaBridge } from './figma-bridge';
import { createMockBridge } from './mock-bridge';
import { applyMockTheme } from './mock-theme';
import type { Bridge } from './types';

/**
 * Inside Figma the UI lives in an iframe. Opened directly in a browser
 * (pnpm dev:ui) it talks to an in-memory mock instead. The mock branch is
 * removed from production builds (import.meta.env.DEV is false there).
 */
function create(): Bridge {
  if (import.meta.env.DEV) {
    const standalone = window.parent === window || new URLSearchParams(location.search).has('mock');
    if (standalone) {
      applyMockTheme();
      return createMockBridge();
    }
  }
  return createFigmaBridge();
}

export const bridge: Bridge = create();
export { BridgeError } from './types';
