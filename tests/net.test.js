import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import { after, before, test } from 'node:test';
import { createGuard, isOwnNetwork, isPublicAddress, parsePublicUrl, safeFetch } from '../server/net.js';
import { startGuardProxy } from '../server/site/proxy.js';
import { localGuard } from './helpers.js';

const PRIVATE = ['127.0.0.1', '127.8.8.8', '0.0.0.0', '10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '192.0.0.1', '198.18.0.1', '224.0.0.1', '255.255.255.255', '168.63.129.16', '::', '::1', 'fe80::1', 'fc00::1', 'fd12::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::', 'ff02::1', 'fe80::1%en0', '::7f00:1', 'not an ip', ''];

test('only ordinary internet addresses are public', () => {
  for (const address of PRIVATE) assert.equal(isPublicAddress(address), false, address);
  for (const address of ['1.1.1.1', '8.8.8.8', '93.184.215.14', '2606:4700:4700::1111']) assert.equal(isPublicAddress(address), true, address);
});

test('public-looking addresses of this computer and its network are refused too', () => {
  const interfaces = { en0: [
    { address: '2a01:db9:1:2200::15', cidr: '2a01:db9:1:2200::15/64', family: 'IPv6', internal: false },
    { address: '203.0.114.20', cidr: '203.0.114.20/24', family: 'IPv4', internal: false },
  ], vpn: [{ address: '2a01:db9:ffff::1', cidr: '2a01:db9:ffff::1/0', family: 'IPv6', internal: false }] };
  for (const own of ['2a01:db9:1:2200::15', '2a01:db9:1:2200::99', '2a01:db9:1:22ff::1', '203.0.114.1', '2a01:db9:ffff::1']) assert.equal(isOwnNetwork(own, interfaces), true, own);
  for (const other of ['2606:4700:4700::1111', '2a01:db9:2:2200::15', '1.1.1.1']) assert.equal(isOwnNetwork(other, interfaces), false, other);
  for (const { address } of Object.values(os.networkInterfaces()).flat()) assert.equal(isPublicAddress(address), false, 'an address of this computer');
});

test('addresses are accepted as people paste them, and nothing else is', () => {
  assert.equal(parsePublicUrl('example.com').href, 'https://example.com/');
  assert.equal(parsePublicUrl(' http://Example.com/a#b ').href, 'http://example.com/a');
  for (const bad of ['', 'two words', 'file:///etc/passwd', 'javascript:alert(1)', 'ftp://example.com', 'https://user:pass@example.com', 'https://example.com:8080', 'example.com:22', 'localhost', 'https://intranet', 'data:text/html,hi', 'x'.repeat(400)]) {
    assert.throws(() => parsePublicUrl(bad), /invalid-url/, bad);
  }
});

test('numbers written in unusual ways do not slip through', async () => {
  for (const url of ['http://2130706433/', 'http://0x7f000001/', 'http://127.1/', 'http://0177.0.0.1/', 'http://[::1]/', 'http://[::ffff:7f00:1]/']) {
    await assert.rejects(safeFetch(url), (error) => error.code === 'EBLOCKED' || /invalid-url/.test(error.message), url);
  }
});

let server;
let origin;
let hits = 0;
before(async () => {
  server = http.createServer((request, response) => {
    hits += 1;
    if (request.url === '/loop') return response.writeHead(302, { location: '/loop' }).end();
    if (request.url === '/inside') return response.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' }).end();
    if (request.url === '/big') return response.end(Buffer.alloc(3_000_000));
    if (request.url === '/slow') return undefined;
    return response.end('hello');
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

const local = (path, options) => safeFetch(origin + path, { guard: localGuard, anyPort: true, ...options });

test('downloads have limits on size, time and redirects', async () => {
  assert.equal((await local('/')).body.toString(), 'hello');
  await assert.rejects(local('/big', { maxBytes: 1_000_000 }));
  await assert.rejects(local('/slow', { timeout: 200 }));
  await assert.rejects(local('/loop'));
});

test('a redirect to a private address is refused', async () => {
  await assert.rejects(local('/inside'), (error) => error.code === 'EBLOCKED');
});

test('a list of allowed hosts is respected', async () => {
  await assert.rejects(local('/', { hosts: ['cdn.example.com'] }), (error) => error.code === 'EBLOCKED');
});

test('a name that points to this computer is refused, even when it changes its answer', async () => {
  let call = 0;
  // First a public address, then a private one: the classic DNS rebinding trick.
  const lookup = (host, options, done) => done(null, [{ address: (call += 1) === 1 ? '93.184.215.14' : '127.0.0.1', family: 4 }]);
  const guard = createGuard({ lookup });
  const once = await new Promise((resolve) => { guard.lookup('rebind.test', { all: true }, (_, found) => resolve(found)); });
  assert.deepEqual(once.map((a) => a.address), ['93.184.215.14']);
  await assert.rejects(safeFetch('http://rebind.test/', { guard }), (error) => error.code === 'EBLOCKED');
  // One bad address among good ones is enough to refuse.
  const mixed = createGuard({ lookup: (h, o, done) => done(null, [{ address: '1.1.1.1', family: 4 }, { address: '10.0.0.1', family: 4 }]) });
  await assert.rejects(safeFetch('http://mixed.test/', { guard: mixed }), (error) => error.code === 'EBLOCKED');
});

const viaProxy = (proxy, target) => new Promise((resolve) => {
  const { hostname, port } = new URL(proxy.server);
  http.get({ host: hostname, port, path: target, headers: { host: new URL(target).host } }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', () => resolve('closed'));
});
const tunnel = (proxy, target) => new Promise((resolve) => {
  const { hostname, port } = new URL(proxy.server);
  const socket = net.connect(port, hostname, () => socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`));
  socket.once('data', (d) => { resolve(d.toString().split(' ')[1]); socket.destroy(); });
  socket.once('close', () => resolve('closed'));
  socket.once('error', () => resolve('closed'));
});

test('the browser proxy refuses private addresses, with and without encryption', async (t) => {
  const proxy = await startGuardProxy({});
  t.after(() => proxy.close());
  const count = hits;
  for (const target of [`${origin}/`, 'http://169.254.169.254/latest/', 'http://localhost/']) assert.notEqual(await viaProxy(proxy, target), 200, target);
  for (const target of [origin.slice(7), '127.0.0.1:443', '[::1]:443', '10.0.0.1:443', 'example.com:22']) assert.notEqual(await tunnel(proxy, target), '200', target);
  assert.equal(hits, count, 'nothing reached the local server');
});

test('a malformed answer closes one connection, not the app', async (t) => {
  const broken = net.createServer((socket) => { socket.on('error', () => {}); socket.once('data', () => socket.end('HTTP/1.1 099 x\r\nContent-Length: 2\r\n\r\nhi')); });
  await new Promise((resolve) => { broken.listen(0, '127.0.0.1', resolve); });
  const proxy = await startGuardProxy({ guard: localGuard, ports: 'any' });
  t.after(() => { broken.close(); return proxy.close(); });
  assert.equal(await viaProxy(proxy, `http://127.0.0.1:${broken.address().port}/`), 'closed');
  assert.equal(await viaProxy(proxy, `${origin}/`), 200, 'the proxy still works');
});
