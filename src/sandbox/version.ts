declare const __PLUGIN_VERSION__: string;

/** Injected by esbuild from package.json. */
export const PLUGIN_VERSION: string = typeof __PLUGIN_VERSION__ === 'string' ? __PLUGIN_VERSION__ : '0.0.0-dev';
