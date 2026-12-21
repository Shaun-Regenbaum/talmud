import { cloudflare } from '@cloudflare/vite-plugin';
import solid from '@solidjs/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [solid(), cloudflare()],
  publicDir: 'static',
  // @corpus/ui ships Solid .tsx as source (a workspace package). Excluding it
  // from esbuild dep pre-bundling lets vite-plugin-solid run its JSX transform
  // on those components (esbuild's generic JSX would otherwise mishandle them).
  optimizeDeps: { exclude: ['@corpus/ui'] },
});
