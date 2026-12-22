import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './edge/src/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'follow-along-edge',
    entrypoint,
    compatibilityDate: '2026-12-22',
    env: {
      AI: bindings.ai({ dev: { remote: true } }),
    },
  },
});
