// Rules for the local web server. It is made for one person on one computer, and other websites open in
// the same browser must not be able to use it.
import { rateLimit } from 'express-rate-limit';

const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Stops other sites from reaching the server through a domain that points to 127.0.0.1. */
export function onlyLocalHost(request, response, next) {
  const host = String(request.headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
  if (LOCAL.has(host)) return next();
  return response.status(403).json({ error: 'forbidden' });
}

/**
 * Answers only to the app's own page. A program without a browser sends no Origin and no Sec-Fetch-Site.
 * Reading is refused too: other websites could not see the answer, but they could use up the allowed requests.
 */
export function onlyOwnPages(request, response, next) {
  const { origin, host } = request.headers;
  const site = request.headers['sec-fetch-site'];
  const own = (!origin || origin === `http://${host}`) && (!site || site === 'same-origin' || site === 'none');
  if (own && (request.method === 'GET' || request.method === 'HEAD')) return next();
  // A custom header cannot be sent by a form or by another site without permission.
  if (own && request.headers['x-requested-with'] === 'ifpg') return next();
  return response.status(403).json({ error: 'forbidden' });
}

const POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "font-src 'self'",
  "connect-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

export function headers(request, response, next) {
  response.set({
    'Content-Security-Policy': POLICY,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  next();
}

const limit = (max, seconds) => rateLimit({ windowMs: seconds * 1000, limit: max, standardHeaders: 'draft-8', legacyHeaders: false, handler: (_, response) => response.status(429).json({ error: 'too-many-requests' }) });

export const limits = () => ({ general: limit(1500, 60), reading: limit(12, 60), writing: limit(15, 60), exporting: limit(20, 60) });
