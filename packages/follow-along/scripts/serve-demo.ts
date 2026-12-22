/**
 * Local dev server for the Follow-Along Demo Studio with full MP3 audio playback
 * (no sandbox CSP blocking external audio streams).
 *
 * Usage:
 *   bun scripts/serve-demo.ts
 */

import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';

function resolveDemoHtml(): string {
  const base = process.env.FOLLOW_ALONG_DATA_DIR
    ? process.env.FOLLOW_ALONG_DATA_DIR
    : existsSync('/Users/shaunie/data')
      ? '/Users/shaunie/data/follow-along'
      : path.join(os.homedir(), 'data', 'follow-along');
  return path.join(base, 'demo', 'index.html');
}

const port = Number(process.env.PORT ?? '4179');
const htmlPath = resolveDemoHtml();

const server = createServer((_req, res) => {
  if (!existsSync(htmlPath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Demo HTML not built yet. Run bun scripts/build-showcase.ts first.');
    return;
  }
  const html = readFileSync(htmlPath);
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(html);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Follow-Along Demo running at http://localhost:${port}/`);
});
