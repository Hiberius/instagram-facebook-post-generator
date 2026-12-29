#!/usr/bin/env node
// Command line: starts the app, or turns a website into a folder of posts in one go.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { FORMAT_IDS } from '../engine/formats.js';
import { MAX_POSTS } from '../engine/schema.js';

const HELP = `Instagram & Facebook Post Generator

  instagram-facebook-post-generator                     start the app in your browser
  instagram-facebook-post-generator <website>           create posts from a website

Options
  --posts <number>     how many posts to make, up to 300 (default: 9)
  --out <folder>       where to save the posts (default: posts/<brand>)
  --formats <list>     ${FORMAT_IDS.join(', ')} (default: portrait)
  --type <png|jpg>     image type (default: png)
  --save               also keep the project, to edit it in the app
  --port <number>      port of the app (default: 4321)
  --no-open            do not open the browser at the start
  --help               this text
`;

/** The same messages as the interface, for people working in a terminal. */
const REASONS = {
  'invalid-url': 'That does not look like a website address.',
  'private-address': 'That address belongs to this computer or to a private network, so it cannot be opened.',
  'site-blocked': 'The website refuses automatic visits. Start the app and use a screenshot instead.',
  'site-unreachable': 'The website does not answer. Check the address.',
  'site-not-found': 'The page does not exist. Check the address.',
  'site-timeout': 'The website took too long to answer. Try again.',
  'site-empty': 'The page is empty, so there is nothing to read.',
  'site-closed': 'The website is closed for maintenance or not open yet. Try again when it is back.',
  'site-unreadable': 'The page could not be read.',
  certificate: 'The website has an invalid security certificate.',
  'browser-failed': 'The browser is installed but did not start. In a container without the Chromium sandbox, set IFPG_NO_SANDBOX=1.',
};

function loadEnv() {
  for (const name of ['.env.local', '.env']) if (existsSync(name)) process.loadEnvFile(name);
}

/** Opens the app in the browser of the person who started it. The address is on screen anyway, so a failure is not a problem. */
function openInBrowser(url) {
  const [command, args] = { darwin: ['open', [url]], win32: ['cmd', ['/c', 'start', '', url]] }[process.platform] ?? ['xdg-open', [url]];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

async function startApp(port, { open }) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  if (!existsSync(path.join(root, 'dist', 'index.html'))) {
    console.log('Preparing the interface (first start only)...');
    const { build } = await import('vite').catch(() => {
      throw new Error('The interface is missing. Run: npm install && npm run build');
    });
    await build({ configFile: path.join(root, 'vite.config.js'), logLevel: 'error' });
  }
  const { createApp, defaultDataDir, listen } = await import('../server/app.js');
  const dataDir = defaultDataDir();
  const { app, store } = createApp({ dataDir });
  await store.tidy();
  for (let candidate = port; candidate < port + 10; candidate += 1) {
    try {
      const server = await listen(app, candidate);
      const url = `http://localhost:${candidate}`;
      console.log(`Ready: ${url}\nYour projects are saved in ${dataDir}\nPress Ctrl+C to stop.`);
      if (open) openInBrowser(url);
      return server;
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
    }
  }
  throw new Error(`Ports ${port} to ${port + 9} are all in use. Choose another one with --port.`);
}

async function generate(website, { out, formats, type, save, count }) {
  const [{ morePosts }, { createFontStore }, { createRenderer }, { readSite }, { defaultDataDir }, { createStore }, { captionsText, fileName, positions }] = await Promise.all([
    import('../engine/more.js'), import('../server/fonts.js'), import('../server/render.js'), import('../server/site/reader.js'), import('../server/app.js'), import('../server/store.js'), import('../server/export.js'),
  ]);
  const dataDir = defaultDataDir();
  const fonts = createFontStore({ dataDir });
  const steps = { opening: 'Opening the website', reading: 'Reading colors, fonts and texts', styling: 'Building the style', photos: 'Choosing photos', composing: 'Composing the posts' };
  const found = await readSite(website, { fonts, onStep: (step) => console.log(`${steps[step]}...`) });
  const project = { ...found, posts: [...found.posts, ...morePosts({ kit: found.kit, posts: found.posts, count: count - found.posts.length })].slice(0, count) };
  const render = createRenderer({ fonts, readAsset: async (_, asset) => asset.data });
  const folder = path.resolve(out ?? path.join('posts', new URL(project.kit.website).hostname));
  await mkdir(folder, { recursive: true });
  const order = positions(project.posts);
  const problems = [];
  for (const format of formats) {
    await mkdir(path.join(folder, formats.length > 1 ? format : ''), { recursive: true });
    for (const [i, post] of project.posts.entries()) {
      const { data, issues } = await render({ kit: project.kit, assets: project.assets, post, format, type });
      await writeFile(path.join(folder, fileName(post, order[i], format, type, formats.length > 1)), data);
      if (issues.some((x) => x.level === 'error')) problems.push(fileName(post, order[i], format, type, formats.length > 1));
    }
  }
  await writeFile(path.join(folder, 'brand-kit.json'), `${JSON.stringify(project.kit, null, 2)}\n`);
  const captions = captionsText(project.posts);
  if (captions) await writeFile(path.join(folder, 'captions.txt'), captions);
  const waiting = project.posts.map((post, i) => post.placeholder && String(order[i]).padStart(2, '0')).filter(Boolean);
  console.log(`\n${project.kit.name}: ${project.posts.length * formats.length} images in ${folder}`);
  if (waiting.length) console.log(`Sample text to replace, because the website had no sentence for these posts: ${waiting.join(', ')}`);
  if (problems.length) console.log(`To check, because a text does not fit: ${problems.join(', ')}`);
  if (save) {
    await createStore(dataDir).create(project);
    console.log('Project saved: start the app to edit it.');
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { posts: { type: 'string', default: '9' }, out: { type: 'string' }, formats: { type: 'string', default: 'portrait' }, type: { type: 'string', default: 'png' }, save: { type: 'boolean', default: false }, port: { type: 'string', default: '4321' }, 'no-open': { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return console.log(HELP);
  loadEnv();
  if (!positionals.length) {
    const port = Number(values.port);
    if (!Number.isInteger(port) || port < 1024 || port > 65_000) throw new Error('--port must be a number between 1024 and 65000.');
    return startApp(port, { open: process.stdout.isTTY && !values['no-open'] });
  }
  const formats = [...new Set(values.formats.split(',').map((f) => f.trim()).filter(Boolean))];
  const unknown = formats.find((f) => !FORMAT_IDS.includes(f));
  if (unknown || !formats.length) throw new Error(`Unknown format "${unknown ?? ''}". Use: ${FORMAT_IDS.join(', ')}.`);
  if (!['png', 'jpg'].includes(values.type)) throw new Error('--type must be png or jpg.');
  const count = Number(values.posts);
  if (!Number.isInteger(count) || count < 1 || count > MAX_POSTS) throw new Error(`--posts must be a number between 1 and ${MAX_POSTS}.`);
  await generate(positionals[0], { count, out: values.out, formats, type: values.type, save: values.save });
  return process.exit(0);
}

/** The version of Chromium must match the installed library, so its own installer is named. */
const browserMissing = () => `No browser found. Install Chrome or Edge, or run:\nnode "${path.join(path.dirname(createRequire(import.meta.url).resolve('playwright-core/package.json')), 'cli.js')}" install chromium`;

main().catch((error) => {
  console.error(`\n${error.code === 'browser-missing' ? browserMissing() : REASONS[error.code] ?? error.message}`);
  if (error.code === 'browser-failed') console.error(error.message);
  process.exit(1);
});
