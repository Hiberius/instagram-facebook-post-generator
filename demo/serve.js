// Serves the demo websites. Used by the tests and to make the example images.
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const BRANDS = fileURLToPath(new URL('.', import.meta.url));
const FONTS = fileURLToPath(new URL('../fonts', import.meta.url));

/** Four invented brands, each with its own website. */
export const DEMO_BRANDS = ['morrow-clay', 'ottomarzo', 'prickle-street', 'half-past-dusk'];

export function serveDemo({ brand = DEMO_BRANDS[0], port = 0 } = {}) {
  const root = path.join(BRANDS, brand);
  const server = createServer((request, response) => {
    const name = path.posix.normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
    const file = name.startsWith('/fonts/') ? path.join(FONTS, name.slice(6)) : path.join(root, name === '/' ? 'index.html' : name);
    const type = TYPES[path.extname(file)];
    if (name.includes('..') || !type || !existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': type });
    return createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => { server.listen(port, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })); });
}
