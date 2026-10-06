import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The UI is built into a single dist/ui.html (JS and CSS inlined) because Figma
// loads plugin UIs from one HTML string (`__html__`).
export default defineConfig({
  root: resolve(import.meta.dirname, 'src/ui'),
  plugins: [react(), tailwindcss(), viteSingleFile({ removeViteModuleLoader: true })],
  server: { open: '/ui.html' },
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: false,
    target: 'es2022',
    rollupOptions: { input: resolve(import.meta.dirname, 'src/ui/ui.html') },
  },
});
