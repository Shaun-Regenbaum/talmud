import solid from '@solidjs/vite-plugin';
import { defineConfig } from 'vitest/config';

// Dedicated vitest config: vite.config.ts pulls in the Cloudflare plugin,
// which cannot run under vitest's node environment (it rejects the
// resolve.external vitest sets). Keep node tests separate from client rendering.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'node',
          include: ['tests/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        plugins: [solid()],
        resolve: { conditions: ['development', 'browser'] },
        test: {
          name: 'client',
          include: ['tests/**/*.test.tsx'],
          environment: 'jsdom',
        },
      },
    ],
  },
});
