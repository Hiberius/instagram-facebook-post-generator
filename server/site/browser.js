// Opens a private, disposable browser whose only way out is the guarded proxy.
import { chromium } from 'playwright-core';
import { startGuardProxy } from './proxy.js';

export class SiteError extends Error {
  constructor(code, detail = '') {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}

/** The browser installed by Playwright first, then Chrome or Edge if the computer already has them. */
const CHOICES = [{}, { channel: 'chrome' }, { channel: 'msedge' }];

const ARGS = [
  // WebRTC would go around the proxy. Chrome reads one of these names, Playwright's Chromium the other.
  '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--disable-quic',
  '--disable-extensions',
  '--disable-background-networking',
  '--disable-sync',
  '--no-first-run',
];

export async function openBrowser({ guard, ports, env = process.env, launch = (options) => chromium.launch(options) } = {}) {
  const proxy = await startGuardProxy({ guard, ports });
  // The Chromium sandbox stays on. Containers without user namespaces can opt out explicitly.
  const chromiumSandbox = env.IFPG_NO_SANDBOX !== '1';
  let failure;
  for (const choice of CHOICES) {
    try {
      const browser = await launch({ ...choice, headless: true, chromiumSandbox, args: ARGS, proxy: { server: proxy.server, bypass: '<-loopback>' }, timeout: 20_000 });
      const context = await browser.newContext({ viewport: VIEWPORT, acceptDownloads: false, serviceWorkers: 'block', reducedMotion: 'reduce' });
      context.setDefaultTimeout(10_000);
      // Video is heavy and never used.
      await context.route('**/*', (route) => (route.request().resourceType() === 'media' ? route.abort() : route.continue()));
      return {
        context,
        blocked: proxy.blocked,
        close: async () => {
          await browser.close().catch(() => {});
          await proxy.close();
        },
      };
    } catch (error) {
      // Chrome installed but unable to start is a different problem from no browser at all.
      if (!/doesn't exist|is not found/i.test(error.message)) failure ??= error;
    }
  }
  await proxy.close();
  throw failure ? new SiteError('browser-failed', failure.message.split('\n').slice(0, 6).join('\n')) : new SiteError('browser-missing');
}

export const VIEWPORT = Object.freeze({ width: 1280, height: 900 });

const REFUSED = new Set([401, 403, 406, 429, 451, 503]);
const CHALLENGE = /just a moment|attention required|access denied|are you (a )?(human|robot)|verify you are|captcha|bot verification|pardon our interruption|request blocked/i;

function navigationError(error, blocked, hostname) {
  const message = String(error?.message ?? error);
  if (blocked.has(hostname)) return new SiteError('private-address');
  if (/ERR_CERT|ERR_SSL/.test(message)) return new SiteError('certificate');
  if (/ERR_NAME_NOT_RESOLVED|ERR_TUNNEL_CONNECTION_FAILED|ERR_EMPTY_RESPONSE|ERR_CONNECTION/.test(message)) return new SiteError('site-unreachable');
  if (/Timeout|ERR_TIMED_OUT/i.test(message)) return new SiteError('site-timeout');
  return new SiteError('site-unreachable');
}

/** Loads a page, waits until it looks finished, and scrolls once so lazy images appear. */
export async function visit({ context, blocked }, url, { timeout = 20_000, scroll = 9 } = {}) {
  const page = await context.newPage();
  page.on('popup', (popup) => popup.close().catch(() => {}));
  let response;
  try {
    response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
  } catch (error) {
    await page.close().catch(() => {});
    throw navigationError(error, blocked, new URL(url).hostname);
  }
  try {
    await page.waitForLoadState('load', { timeout: 7000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => {});
    await page.evaluate(async (screens) => {
      for (let i = 1; i <= screens && scrollY + innerHeight < document.body.scrollHeight - 5; i += 1) {
        scrollTo(0, i * innerHeight);
        await new Promise((r) => { setTimeout(r, 110); });
      }
      scrollTo(0, 0);
      await Promise.race([document.fonts.ready, new Promise((r) => { setTimeout(r, 1500); })]);
    }, scroll);
    await page.waitForTimeout(350);
    const title = await page.evaluate(() => document.title.slice(0, 300));
    const status = response?.status() ?? 200;
    const text = await page.evaluate(() => document.body.innerText.trim().slice(0, 1500));
    if (REFUSED.has(status) || (CHALLENGE.test(title) && text.length < 1500) || (CHALLENGE.test(text) && text.length < 500)) throw new SiteError('site-blocked');
    if (status >= 400) throw new SiteError('site-not-found');
    return page;
  } catch (error) {
    await page.close().catch(() => {});
    throw error instanceof SiteError ? error : new SiteError('site-unreadable', error.message);
  }
}
