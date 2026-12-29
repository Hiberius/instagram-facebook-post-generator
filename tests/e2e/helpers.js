import { chromium } from 'playwright-core';
import { serveDemo } from '../../demo/serve.js';
import { createApp, listen } from '../../server/app.js';
import { readSite } from '../../server/site/reader.js';
import { localGuard, offlineFonts, temporaryFolder } from '../helpers.js';

export async function launch() {
  for (const channel of [undefined, 'chrome', 'msedge']) {
    const browser = await chromium.launch({ channel }).catch(() => null);
    if (browser) return browser;
  }
  throw new Error('No browser found. Run: npm run setup:browser');
}

/** The real app with the real reader, pointed at the demo website, in a real browser. Nothing leaves this computer. */
export async function openApp(t, { ai = null, aiFetcher, page: pageOptions } = {}) {
  const demo = await serveDemo();
  const dataDir = await temporaryFolder(t);
  const problems = [];
  const reader = (url, options) => readSite(url.startsWith('morrowclay.example') ? demo.url : url, { ...options, fonts: offlineFonts(), ...(url.startsWith('morrowclay.example') && { guard: localGuard, anyPort: true }) });
  const { app, store } = createApp({ dataDir, ai, reader, aiFetcher, fetcher: async () => { throw new Error('offline'); }, log: (e) => problems.push(String(e)) });
  const server = await listen(app, 0);
  const browser = await launch();
  const base = `http://localhost:${server.address().port}`;
  t.after(async () => {
    await browser.close();
    server.closeAllConnections();
    server.close();
    demo.close();
  });
  const newPage = async (options) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ...options });
    page.setDefaultTimeout(8000);
    page.on('console', (m) => m.type() === 'error' && !/status of 4\d\d/.test(m.text()) && problems.push(m.text()));
    page.on('pageerror', (e) => problems.push(e.message));
    return page;
  };
  /** A finished brand, without going through the start page. */
  const seed = async () => {
    const { kit, posts, assets } = await readSite(demo.url, { fonts: offlineFonts(), guard: localGuard, anyPort: true });
    return (await store.create({ kit, posts, assets })).kit.id;
  };
  return { base, store, problems, newPage, seed, page: await newPage(pageOptions) };
}

/** The same, already inside the studio with the demo brand. */
export async function openStudio(t, options) {
  const app = await openApp(t, options);
  const id = await app.seed();
  await app.page.goto(`${app.base}/#/brand/${id}`);
  await app.page.locator('.tile img').nth(8).waitFor();
  const tile = (n) => app.page.locator('.grid .tile button').nth(n);
  const saved = async () => {
    await app.page.locator('.save-state.is-saved').waitFor();
    return app.store.read(id);
  };
  const editor = app.page.getByRole('complementary', { name: 'Post' });
  return { ...app, id, tile, saved, editor };
}
