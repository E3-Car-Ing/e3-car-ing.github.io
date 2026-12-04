import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json',
};

export function serve(root = fileURLToPath(new URL('.', import.meta.url))) {
  const base = resolve(root);
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      const relative = decodeURIComponent(url.pathname).replace(/^\/(?:Car-ing\/)?/, '');
      const path = resolve(base, relative || 'index.html');
      if (!path.startsWith(base + sep)) throw new Error('Outside app');
      const data = await readFile(path);
      response.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream' });
      response.end(data);
    } catch {
      response.writeHead(404);
      response.end('Not found');
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = serve();
  server.listen(Number(process.env.CARING_PORT || 8000), '127.0.0.1', () => {
    console.log('Car-ing · http://127.0.0.1:' + server.address().port + '/');
  });
}
