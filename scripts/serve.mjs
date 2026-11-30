import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, resolve, sep } from 'node:path';
import { fetchWorldState } from './world.mjs';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const port = Number(process.argv[2] ?? 4173);
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path === '/api/world') {
      const data = await fetchWorldState();
      res.writeHead(200, { 'Content-Type': types['.json'], 'Cache-Control': 'no-cache' });
      res.end(JSON.stringify(data));
      return;
    }
    const segments = path.split('/').filter(Boolean);
    if (segments.some(part => part === '..' || part.includes('\\'))) throw new Error('Invalid path');
    const file = resolve(root, ...(segments.length ? segments : ['index.html']));
    if (!file.startsWith(resolve(root) + sep)) throw new Error('Outside server root');
    const entry = await stat(file);
    if (!entry.isFile()) throw new Error('Missing file');
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Content-Length': entry.size, 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('File not found');
  }
});
server.listen(port, '127.0.0.1', () => console.log(`Local http://127.0.0.1:${port}/`));
