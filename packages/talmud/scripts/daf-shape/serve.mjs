// Serves the built shape page and passes /api/daf to production (or the third argument).

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

const [root, port, upstream = 'https://talmud.dev'] = process.argv.slice(2);
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
};
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/daf/')) {
    const r = await fetch(upstream + url.pathname + url.search, {
      headers: { 'user-agent': 'talmud-daf-shape-tool' },
    });
    res.writeHead(r.status, {
      'content-type': r.headers.get('content-type') ?? 'application/json',
    });
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  if (url.pathname.startsWith('/api/')) {
    res.writeHead(404);
    return res.end();
  }
  const path = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(Number(port));
