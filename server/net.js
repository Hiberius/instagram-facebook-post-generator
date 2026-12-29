// Network guard. Every address the app contacts on behalf of a user passes through here, so a pasted
// link (or a redirect, or a script inside a page) can never reach this computer or its local network.
import { lookup as systemLookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import zlib from 'node:zlib';
import ipaddr from 'ipaddr.js';

const PORTS = { 'http:': 80, 'https:': 443 };
const MAX_REDIRECTS = 5;

export class BlockedAddressError extends Error {
  code = 'EBLOCKED';
  constructor(host) {
    super(`Refused: ${host} is not a public address`);
  }
}

/** Prefixes shorter than this are routes of a VPN, not a network where devices live. */
const SHORTEST_PREFIX = { ipv4: 8, ipv6: 32 };
/** Providers give a home up to 256 networks of IPv6 addresses, all under the same first 56 bits. */
const HOME_PREFIX = 56;

/** Devices at home have public-looking IPv6 addresses too: this computer and its neighbours are recognised by their network. */
export function isOwnNetwork(address, interfaces = networkInterfaces()) {
  const parsed = ipaddr.parse(address);
  return Object.values(interfaces).flat().some((own) => {
    const mine = ipaddr.parse(own.address.split('%')[0]);
    if (mine.kind() !== parsed.kind()) return false;
    if (mine.toString() === parsed.toString()) return true;
    const bits = Number(own.cidr?.split('/')[1]);
    if (!(bits >= SHORTEST_PREFIX[mine.kind()])) return false;
    return parsed.match(mine, mine.kind() === 'ipv6' ? Math.min(bits, HOME_PREFIX) : bits);
  });
}

/** True only for ordinary public internet addresses: no loopback, LAN, link-local, cloud metadata, multicast or tunnels. */
export function isPublicAddress(address) {
  if (!isIP(address)) return false;
  const parsed = ipaddr.parse(address.split('%')[0]);
  if (parsed.kind() === 'ipv6' && parsed.isIPv4MappedAddress()) return isPublicAddress(parsed.toIPv4Address().toString());
  // Ordinary IPv6 addresses all start with the bits 001. The rest is reserved or an old way to write IPv4.
  if (parsed.kind() === 'ipv6' && parsed.parts[0] >> 13 !== 1) return false;
  // Azure answers instance metadata from a public-looking address.
  return parsed.range() === 'unicast' && address !== '168.63.129.16' && !isOwnNetwork(parsed.toString());
}

/**
 * DNS lookup for http/https/net: resolves once, checks every answer and hands back exactly those addresses.
 * The connection uses the checked address, so a second, different DNS answer has no effect.
 */
export function createGuard({ lookup = systemLookup, isAllowed = isPublicAddress } = {}) {
  const guardedLookup = (host, options, done) => {
    lookup(host, { all: true, verbatim: true }, (error, addresses) => {
      if (error) return done(error);
      if (!addresses.length || !addresses.every((a) => isAllowed(a.address))) return done(new BlockedAddressError(host));
      return options?.all ? done(null, addresses) : done(null, addresses[0].address, addresses[0].family);
    });
  };
  // Literal IP addresses skip DNS, so they are checked on their own.
  const check = (hostname) => {
    const host = hostname.replace(/^\[|\]$/g, '');
    if (isIP(host) && !isAllowed(host)) throw new BlockedAddressError(host);
    return host;
  };
  return { lookup: guardedLookup, check };
}

export const defaultGuard = createGuard();

/** Accepts what people paste ("example.com") and returns a clean http(s) URL, or throws. */
export function parsePublicUrl(input, { anyPort = false } = {}) {
  const text = String(input ?? '').trim();
  if (!text || text.length > 300 || /\s/.test(text)) throw new TypeError('invalid-url');
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/]+:\d+(\/|$)/.test(text) ? text : `https://${text}`);
  } catch {
    throw new TypeError('invalid-url');
  }
  const port = Number(url.port || PORTS[url.protocol]);
  if (!(url.protocol in PORTS) || url.username || url.password) throw new TypeError('invalid-url');
  if (!anyPort && port !== PORTS[url.protocol]) throw new TypeError('invalid-url');
  if (!anyPort && !isIP(url.hostname.replace(/^\[|\]$/g, '')) && !url.hostname.includes('.')) throw new TypeError('invalid-url');
  url.hash = '';
  return url;
}

/** Small GET client: guarded, with redirects checked one by one, a time limit and a size limit. */
export async function safeFetch(input, { guard = defaultGuard, maxBytes = 12 * 1024 * 1024, timeout = 12_000, hosts, anyPort = false, headers = {} } = {}) {
  let url = parsePublicUrl(input, { anyPort });
  const signal = AbortSignal.timeout(timeout);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (hosts && !hosts.includes(url.hostname)) throw new BlockedAddressError(url.hostname);
    const response = await get(url, { guard, maxBytes, signal, headers });
    if (response.status < 300 || response.status > 399 || !response.headers.location) return { ...response, url: url.href };
    url = parsePublicUrl(new URL(response.headers.location, url).href, { anyPort });
  }
  throw new Error('too-many-redirects');
}

function get(url, { guard, maxBytes, signal, headers }) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const host = guard.check(url.hostname);
    const request = client.get(
      { host, port: url.port || PORTS[url.protocol], path: url.pathname + url.search, servername: isIP(host) ? undefined : host, lookup: guard.lookup, signal, headers: { host: url.host, 'accept-encoding': 'gzip, br', 'user-agent': 'instagram-facebook-post-generator', ...headers } },
      (response) => {
        const { statusCode: status } = response;
        if (status >= 300 && status <= 399) {
          response.resume();
          return resolve({ status, headers: response.headers, body: Buffer.alloc(0) });
        }
        const encoding = response.headers['content-encoding'];
        const stream = encoding === 'gzip' ? response.pipe(zlib.createGunzip()) : encoding === 'br' ? response.pipe(zlib.createBrotliDecompress()) : response;
        const chunks = [];
        let size = 0;
        // Counted after decompression, so a tiny compressed file cannot expand without limit.
        stream.on('data', (chunk) => {
          size += chunk.length;
          if (size > maxBytes) {
            request.destroy();
            reject(new Error('response-too-large'));
          } else chunks.push(chunk);
        });
        stream.on('end', () => resolve({ status, headers: response.headers, body: Buffer.concat(chunks) }));
        stream.on('error', reject);
        response.on('error', reject);
        return undefined;
      },
    );
    request.on('error', reject);
  });
}
