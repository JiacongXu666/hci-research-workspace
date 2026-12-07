/**
 * Standalone server: serves the built web app (dist/) and the API on one
 * port. Use `npm run build && npm start`. During development `npm run dev`
 * mounts the same API inside Vite instead.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from './api.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../dist');
const port = Number(process.env.PORT ?? 8788);
const api = createApi({ dataDir: process.env.RW_DATA_DIR ?? path.join(here, 'data') });

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

http
  .createServer((req, res) => {
    if (req.url.startsWith('/api/') || req.url === '/api') {
      req.url = req.url.slice(4) || '/';
      return api(req, res);
    }
    const rel = decodeURIComponent(new URL(req.url, 'http://local').pathname);
    let file = path.join(dist, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(dist) || !fs.existsSync(file)) file = path.join(dist, 'index.html');
    if (!fs.existsSync(file)) {
      res.writeHead(500).end('Run `npm run build` first.');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, '127.0.0.1', () => console.log(`Research Workspace (Version D) on http://localhost:${port}`));
