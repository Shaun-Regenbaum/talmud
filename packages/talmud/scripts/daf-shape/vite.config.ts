// Builds the shape-measuring page on its own. It is never deployed.
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: resolve(__dirname),
  publicDir: resolve(__dirname, '../../static'),
  resolve: { alias: { '/src': resolve(__dirname, '../../src') } },
  build: {
    outDir: process.env.DAF_SHAPE_OUT ?? resolve(__dirname, '../../dist-daf-shape'),
    emptyOutDir: true,
  },
});
