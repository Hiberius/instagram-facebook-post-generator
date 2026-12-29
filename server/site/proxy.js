// The browser that opens the pasted website has no direct network access: everything goes through this
// proxy, which applies the guard to each connection (pages, images, scripts, redirects, WebSockets).
import http from 'node:http';
import net from 'node:net';
import { BlockedAddressError, defaultGuard } from '../net.js';

const HOP_HEADERS = new Set(['connection', 'keep-alive', 'proxy-connection', 'proxy-authorization', 'te', 'trailer', 'upgrade']);
const MAX_BYTES = 120 * 1024 * 1024;
const MAX_SOCKETS = 200;

export async function startGuardProxy({ guard = defaultGuard, ports = [80, 443], maxBytes = MAX_BYTES } = {}) {
  const sockets = new Set();
  const blocked = new Set();
  let bytes = 0;

  const count = (chunk) => {
    bytes += chunk.length;
    if (bytes > maxBytes) for (const socket of sockets) socket.destroy();
  };
  const refuse = (host, error) => {
    if (error instanceof BlockedAddressError && blocked.size < 50) blocked.add(host);
  };
  const allowed = (port) => ports === 'any' || ports.includes(port);

  const server = http.createServer((request, response) => {
    let url;
    try {
      url = new URL(request.url);
      if (url.protocol !== 'http:' || !allowed(Number(url.port || 80))) throw new BlockedAddressError(url.host);
      const headers = Object.fromEntries(Object.entries(request.headers).filter(([name]) => !HOP_HEADERS.has(name)));
      const upstream = http.request(
        { host: guard.check(url.hostname), port: url.port || 80, path: url.pathname + url.search, method: request.method, headers, lookup: guard.lookup, timeout: 20_000 },
        (answer) => {
          const kept = Object.fromEntries(Object.entries(answer.headers).filter(([name]) => !HOP_HEADERS.has(name)));
          try {
            response.writeHead(answer.statusCode, kept);
          } catch {
            // An impossible status or header. Outside a try it would stop the whole app.
            upstream.destroy();
            response.destroy();
            return;
          }
          answer.on('data', count);
          answer.on('error', () => response.destroy());
          answer.pipe(response);
        },
      );
      upstream.on('timeout', () => upstream.destroy());
      upstream.on('error', (error) => {
        refuse(url.hostname, error);
        response.destroy();
      });
      response.on('close', () => upstream.destroy());
      request.pipe(upstream);
    } catch (error) {
      refuse(url?.hostname ?? '', error);
      response.destroy();
    }
  });

  // https and wss arrive as a tunnel request: host and port are all we see, and all we need.
  server.on('connect', (request, client, head) => {
    let host = '';
    client.on('error', () => client.destroy());
    try {
      const target = new URL(`http://${request.url}`);
      const port = Number(target.port || 80);
      host = target.hostname;
      if (!allowed(port)) throw new BlockedAddressError(request.url);
      const upstream = net.connect({ host: guard.check(host), port, lookup: guard.lookup, timeout: 20_000 }, () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
      sockets.add(upstream);
      upstream.on('data', count);
      upstream.on('timeout', () => upstream.destroy());
      upstream.on('close', () => {
        sockets.delete(upstream);
        client.destroy();
      });
      upstream.on('error', (error) => {
        refuse(host, error);
        client.destroy();
      });
      client.on('close', () => upstream.destroy());
    } catch (error) {
      refuse(host, error);
      client.destroy();
    }
  });

  server.on('connection', (socket) => {
    if (sockets.size > MAX_SOCKETS * 2) return socket.destroy();
    sockets.add(socket);
    return socket.on('close', () => sockets.delete(socket));
  });

  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return {
    server: `http://127.0.0.1:${server.address().port}`,
    blocked,
    get bytes() {
      return bytes;
    },
    close: () => new Promise((resolve) => {
      for (const socket of sockets) socket.destroy();
      server.close(resolve);
    }),
  };
}
