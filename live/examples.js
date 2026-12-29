// One page for each invented brand: people look for posts for their own trade.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const ADDRESS = 'https://hiberius.github.io/instagram-facebook-post-generator/';

export const EXAMPLES = [
  {
    brand: 'ottomarzo', name: 'Ottomarzo', trade: 'gelato shop', slug: 'instagram-posts-for-a-gelato-shop',
    ideas: [
      ['Say when it was made', '“Gelato made this morning” does more than any adjective about quality.'],
      ['Give the slow day its own offer', '“Second scoop free on Mondays” fills the one day that needs it.'],
      ['Answer what people ask at the counter', '“Yes, dogs get a cone too” gets sent to every dog owner in town.'],
    ],
  },
  {
    brand: 'half-past-dusk', name: 'Half Past Dusk', trade: 'lighting store', slug: 'instagram-posts-for-a-lighting-store',
    ideas: [
      ['Photograph the lamp switched on', 'On a white background a lamp is a piece of metal. In a dark room it is a reason to go home.'],
      ['Turn repairs into a post', '“Old lamp in, 15% off” brings back people who bought from you years ago.'],
      ['Use your opening hours', '“Open late on Thursdays” is news for anyone who works until six.'],
    ],
  },
  {
    brand: 'prickle-street', name: 'Prickle Street', trade: 'plant shop', slug: 'instagram-posts-for-a-plant-shop',
    ideas: [
      ['Start from the fear of killing it', '“Hard to kill” sells a cactus faster than its Latin name.'],
      ['Make a list people will save', 'Light, water, conversation: three lines somebody will look for in August.'],
      ['Show how it travels', 'Whoever has never bought a plant online is wondering in what state it arrives.'],
    ],
  },
  {
    brand: 'morrow-clay', name: 'Morrow Clay', trade: 'ceramics studio', slug: 'instagram-posts-for-a-ceramics-studio',
    ideas: [
      ['Sell the flaws', '“Small flaws, 30% off” moves the pieces that would stay on the shelf.'],
      ['Explain the wait', 'Three weeks from clay to table, in three steps, and the price makes sense.'],
      ['Promise the repair', '“Made to be repaired” says more than “high quality” ever did.'],
    ],
  },
];

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const plain = (text) => text.replace(/\*/g, '').trim();
const wordsOf = ({ text }) => [text.title, text.body, ...text.items.flatMap((item) => [item.title, item.detail])].map(plain).filter(Boolean).join('. ').replace(/([.?!])\./g, '$1');

const STYLE = `@font-face{font-family:Archivo;src:url(../sites/fonts/archivo/latin-800.woff2);font-weight:700}@font-face{font-family:Archivo;src:url(../sites/fonts/archivo/latin-400.woff2);font-weight:400}
*{box-sizing:border-box;margin:0}body{background:#fbf1e8;color:#1d1a1e;font:400 1.125rem/1.55 Archivo,system-ui,sans-serif;padding:1.25rem clamp(1rem,4vw,3.5rem) 3rem}a{color:inherit;text-underline-offset:.2em}
header{display:flex;flex-wrap:wrap;gap:.5rem 2rem;justify-content:space-between;font-weight:700}h1{font-size:clamp(2.4rem,6vw,5.25rem);line-height:.98;letter-spacing:-.035em;max-width:14ch;margin:0 0 1.5rem;text-wrap:balance}
h2{font-size:clamp(1.75rem,3.4vw,2.9rem);line-height:1.04;letter-spacing:-.025em;margin:clamp(3.5rem,10vh,6rem) 0 1.75rem}h3{font-size:1.25rem;line-height:1.25;margin-bottom:.375rem}.intro{max-width:56ch}
.top{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:2.5rem clamp(2rem,5vw,5rem);align-items:start;margin-top:clamp(2rem,6vh,4rem)}.posts{list-style:none;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(.25rem,.6vw,.625rem)}.posts img{display:block;width:100%;height:auto}
.ideas{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2rem clamp(1.5rem,4vw,4rem)}.go{display:flex;flex-wrap:wrap;gap:1rem 1.75rem;align-items:center;margin-top:2.5rem}.main{background:#c5265f;color:#fff;padding:1rem 1.5rem;font-weight:700;text-decoration:none}.main:hover{background:#1d1a1e}
nav.more{display:flex;flex-wrap:wrap;gap:.5rem 1.75rem}footer{margin-top:clamp(3.5rem,10vh,6rem);border-top:2px solid;padding-top:1.25rem;font-size:.9375rem;max-width:80ch}@media(max-width:44rem){.ideas,.top{grid-template-columns:minmax(0,1fr)}}`;

async function pageOf(example) {
  const { brand, name, trade, slug, ideas } = example;
  const { posts } = JSON.parse(await readFile(path.join(ROOT, 'live/public/brands', `${brand}.json`), 'utf8'));
  const title = `Instagram Posts for a ${trade.replace(/\b\w/g, (c) => c.toUpperCase())}: Nine Examples`;
  const description = `Nine Instagram posts for a ${trade}, made from its website by a free, open source post generator. Open them in your browser and change them.`;
  const others = EXAMPLES.filter((other) => other !== example);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${escape(description)}">
<link rel="canonical" href="${ADDRESS}${slug}/">
<meta property="og:title" content="Nine Instagram posts for a ${trade}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${ADDRESS}feeds/${brand}.webp">
<meta property="og:url" content="${ADDRESS}${slug}/">
<link rel="icon" href="../icon.svg" type="image/svg+xml">
<style>${STYLE}</style>
</head>
<body>
<header><a href="../">Instagram &amp; Facebook Post Generator</a><a href="https://github.com/Hiberius/instagram-facebook-post-generator">Code on GitHub</a></header>
<main>
<div class="top"><div>
<h1>Nine Instagram posts for a ${trade}</h1>
<p class="intro">${name} does not exist. We invented the ${trade}, wrote <a href="../sites/${brand}/">its website</a> and gave the address to our free post generator. These nine posts came out, and nobody has touched them since. One click makes nine more.</p>
<div class="go"><a class="main" href="../#/brand/${brand}">Change these posts</a><a href="../#own">Make your own</a></div>
</div>
<ul class="posts">${posts.map((post, i) => `<li><img src="../posts/${brand}/${i + 1}.webp" width="540" height="675"${i > 2 ? ' loading="lazy"' : ''} decoding="async" alt="${escape(wordsOf(post))}"></li>`).join('')}</ul></div>
<h2>Three ideas to steal</h2>
<div class="ideas">${ideas.map(([idea, why]) => `<section><h3>${escape(idea)}</h3><p>${escape(why)}</p></section>`).join('')}</div>
<h2>Other trades</h2>
<nav class="more" aria-label="Other examples">${others.map((other) => `<a href="../${other.slug}/">Posts for a ${other.trade}</a>`).join('')}</nav>
</main>
<footer><p>Made by <a href="https://generationl.agency">Generation L</a>, a lead generation agency in València. The brand, its review and its photos are invented: the photos are computer graphics we made. Not affiliated with Meta.</p></footer>
</body>
</html>
`;
}

/** The website of one invented brand, as it goes online: links and fonts work from its own folder. */
async function writeSite({ brand, slug }, out) {
  const site = path.join(out, 'sites', brand);
  await cp(path.join(ROOT, 'demo', brand), site, { recursive: true });
  const html = await readFile(path.join(site, 'index.html'), 'utf8');
  const note = `<p style="margin:0;padding:18px 20px;background:#1d1a1e;color:#fbf1e8;font:400 16px/1.5 system-ui,sans-serif;text-align:center">This shop is invented. <a style="color:inherit" href="../../${slug}/">See the posts made from this page</a></p>`;
  // An invented shop has no business in search results.
  await writeFile(path.join(site, 'index.html'), html
    .replaceAll('/fonts/', '../fonts/').replaceAll('href="/"', 'href="./"').replace('</body>', `${note}\n</body>`)
    .replace(/(<head>|<meta charset="utf-8">)/i, '$1\n<meta name="robots" content="noindex">'));
  return [...html.matchAll(/\/fonts\/([\w-]+\/[\w-]+\.woff2)/g)].map((match) => match[1]);
}

/** Adds to the finished site: the pages above, the four websites they come from, and a sitemap. */
export async function writeExamples(out) {
  const fonts = await Promise.all(EXAMPLES.map(async (example) => {
    await mkdir(path.join(out, example.slug), { recursive: true });
    await writeFile(path.join(out, example.slug, 'index.html'), await pageOf(example));
    return writeSite(example, out);
  }));
  const files = new Set(['archivo/latin-400.woff2', 'archivo/latin-800.woff2', ...fonts.flat()]);
  await Promise.all([...files].map((font) => cp(path.join(ROOT, 'fonts', font), path.join(out, 'sites/fonts', font))));
  const pages = ['', ...EXAMPLES.map(({ slug }) => `${slug}/`)];
  await writeFile(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((page) => `<url><loc>${ADDRESS}${page}</loc></url>`).join('\n')}\n</urlset>\n`);
}
