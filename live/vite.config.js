// Builds the live demo: the same studio and the same engine, with the server replaced by code that runs in the page.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, normalizePath } from 'vite';
import { ADDRESS, EXAMPLES, writeExamples } from './examples.js';
import { QUESTIONS } from './questions.js';

const root = fileURLToPath(new URL('.', import.meta.url));
/** Vite writes every path with forward slashes, on Windows too. */
const web = normalizePath(path.join(root, '../web/src/'));

/** The studio asks for its server and its words by these names. Here they come from this folder. */
const REPLACED = { 'api.js': normalizePath(path.join(root, 'api.js')), 'strings.js': normalizePath(path.join(root, 'strings.js')) };
const inThePage = {
  name: 'in-the-page',
  enforce: 'pre',
  resolveId: (source, importer) => (importer?.startsWith(web) ? REPLACED[path.basename(source)] : null),
};

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const facts = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication', '@id': `${ADDRESS}#app`, name: 'Instagram and Facebook Post Generator', url: ADDRESS, image: `${ADDRESS}social.jpg`,
      description: 'Open source Instagram and Facebook post generator that starts from your website: colors, fonts, logo and photos become posts, carousels and stories.',
      applicationCategory: 'DesignApplication', operatingSystem: 'Web browser, macOS, Windows, Linux', softwareRequirements: 'Node.js 22.12 or newer, Chrome or Edge',
      isAccessibleForFree: true, license: 'https://opensource.org/license/mit', offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
      sameAs: 'https://github.com/Hiberius/instagram-facebook-post-generator', publisher: { '@type': 'Organization', name: 'Generation L', url: 'https://generationl.agency' },
    },
    { '@type': 'FAQPage', '@id': `${ADDRESS}#questions`, mainEntity: QUESTIONS.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })) },
  ],
};
/** The page loads nothing from other websites and sends nothing: the browser enforces it. */
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'";
const { version } = JSON.parse(readFileSync(path.join(root, '../package.json'), 'utf8'));
/** One line, no git: npm downloads the version published on GitHub and starts it. */
const COMMAND = `npx -y https://github.com/Hiberius/instagram-facebook-post-generator/releases/download/v${version}/post-generator.tgz`;
const brandsHtml = EXAMPLES.map(({ brand, name, trade, slug }) => `      <div class="brand"><a href="#/brand/${brand}"><img src="./feeds/${brand}.webp" width="1464" height="1824" loading="lazy" decoding="async" alt="Nine Instagram posts for a ${trade}"><strong>${name}</strong></a><p>A ${trade}. <a href="./sites/${brand}/">Its website</a>, <a href="./${slug}/">its posts</a></p></div>`).join('\n');
const words = {
  name: 'words',
  transformIndexHtml: {
    order: 'pre',
    handler: (html, { server }) => html
      .replace('<!--questions-->', `<div class="answers">${QUESTIONS.map(([question, answer]) => `<section><h3>${escape(question)}</h3><p>${escape(answer)}</p></section>`).join('')}</div>`)
      .replace('<!--brands-->', brandsHtml)
      .replace('<!--command-->', COMMAND)
      .replace('<!--structured-data-->', `<script type="application/ld+json">${JSON.stringify(facts).replace(/</g, '\\u003c')}</script>`)
      .replace('<meta charset="utf-8">', server ? '$&' : `$&\n<meta http-equiv="Content-Security-Policy" content="${POLICY}">`),
  },
};

let out;
const examples = { name: 'examples', apply: 'build', configResolved: ({ build }) => { out = path.resolve(root, build.outDir); }, closeBundle: () => writeExamples(out) };

export default defineConfig({
  root,
  base: './',
  plugins: [inThePage, words, react(), examples],
  build: { outDir: '../dist-live', emptyOutDir: true, assetsInlineLimit: 0 },
  server: { host: '127.0.0.1', port: 4330, fs: { allow: ['..'] } },
});
