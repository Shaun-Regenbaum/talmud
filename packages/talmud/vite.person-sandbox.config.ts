import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

export default defineConfig({
  root: fileURLToPath(new URL('./sandbox/person-card', import.meta.url)),
  publicDir: false,
  plugins: [solid()],
  optimizeDeps: { exclude: ['@corpus/ui'] },
  resolve: { dedupe: ['solid-js'] },
  server: { host: '127.0.0.1', port: 50958, strictPort: true },
  build: { outDir: '../../dist/person-card-sandbox', emptyOutDir: true },
});
