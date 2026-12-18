import { cpSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';

const root = fileURLToPath(new URL('./demo', import.meta.url));
export default defineConfig({
  root,
  plugins: [
    solid(),
    {
      name: 'demo-fonts',
      closeBundle() {
        mkdirSync(`${root}/dist/fonts`, { recursive: true });
        for (const name of ['Mekorot-Vilna.ttf', 'Mekorot-Vilna-Bold.ttf', 'Mekorot-Rashi.ttf']) {
          cpSync(
            fileURLToPath(new URL(`./static/fonts/${name}`, import.meta.url)),
            `${root}/dist/fonts/${name}`,
          );
        }
      },
    },
  ],
  build: { outDir: 'dist', emptyOutDir: true },
});
