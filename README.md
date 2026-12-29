<p><a href="https://hiberius.github.io/instagram-facebook-post-generator/"><picture><source media="(prefers-reduced-motion: reduce) and (max-width: 767px)" srcset=".github/cover-still-phone.webp"><source media="(prefers-reduced-motion: reduce)" srcset=".github/cover-still.webp"><source media="(max-width: 767px)" srcset=".github/cover-phone.webp"><img src=".github/cover.webp" width="100%" alt="Instagram posts, fresh from your website. A cream toaster pops up three finished Instagram posts instead of toast: a cactus, a cup of gelato and a glowing lamp."></picture></a></p>

# Instagram and Facebook post generator that starts from your website

Paste the address of your website. It learns your colors, fonts, logo, photos and sentences, and makes posts for Instagram and Facebook that look like you: nine at once, then nine more every time you ask. It is free and runs on your computer.

## Two ways to use it

| In your browser | On your computer |
|---|---|
| Nothing to install. You give it a screenshot of your website and some photos, and you write the sentences. | You paste the address of your website, and it finds everything by itself. You install it once. |
| **[Open it now](https://hiberius.github.io/instagram-facebook-post-generator/#own)** | **[Install it](#install)** |

## How it works

These pictures show the app on your computer. In the browser the first step is different: you give a screenshot and some photos instead of the address, because a web page cannot open another website.

### 1. Paste the address of your website

<p><picture><source media="(max-width: 767px)" srcset="docs/images/step-1-phone.webp"><img src="docs/images/step-1.webp" width="100%" alt="A field with the address ottomarzo.example, and the button Make the posts"></picture></p>

### 2. Get nine posts, then nine more

<p><picture><source media="(max-width: 767px)" srcset="docs/images/step-2-phone.webp"><img src="docs/images/step-2.webp" width="100%" alt="The website of a gelato shop, an arrow, and the nine Instagram posts made from it, with the button 9 more posts under them"></picture></p>

They have your colors, fonts, logo, photos and sentences. The button under them makes nine more in the same style, as often as you like.

<details>
<summary>What it reads, and what happens when the sentences run out</summary>

| It reads | How |
|---|---|
| Colors | The large blocks of the page give the backgrounds, buttons and links give the accent. Cookie banners do not count. |
| Fonts | The ones named in the page. A paid font is replaced by the most similar free one until you upload yours. |
| Logo | The one at the top of the page. If it cannot be read on a color, your name is written instead. |
| Photos | The photographs on up to three pages. Icons, screenshots and drawings are left out. |
| Sentences | Headlines, short paragraphs, offers and signed reviews. A review is never invented. |

New posts start from the sentences of your website that are still free. Then the same sentences come back in another design, next to another photo. When there is nothing left to say, the new posts have sample text, marked as such: write it yourself, or [let an AI draft it](#let-an-ai-write-the-words).

</details>

### 3. Change what you want

<p><picture><source media="(max-width: 767px)" srcset="docs/images/step-3-phone.webp"><img src="docs/images/step-3.webp" width="100%" alt="Two red posts. The red becomes green, and the same two posts are green"></picture></p>

Change a color, a font or the logo once, and every post follows. Click a single post to change its words, its photo or its design. Drag it to move it.

<details>
<summary>Turn a list into an Instagram carousel</summary>

<br>

One click on a post with a list gives a cover, a slide for each point and a closing slide.

<p><picture><source media="(max-width: 767px)" srcset="docs/images/carousel-slides-phone.webp"><img src="docs/images/carousel-slides.webp" width="100%" alt="An Instagram carousel in five slides: a cover, three steps of making a cup, and a closing slide"></picture></p>

</details>

### 4. Download them for Instagram and Facebook

<p><picture><source media="(max-width: 767px)" srcset="docs/images/step-4-phone.webp"><img src="docs/images/step-4.webp" width="100%" alt="The same post in three shapes: post, story and Facebook link"></picture></p>

You get a ZIP with the images, PNG or JPG, and a text file with draft captions. Posts can be 4:5, 3:4 or square, and stories and Facebook link images have their own layout. If a text does not fit, the app tells you before you publish.

## Four shops, same generator

We made up the shops. The posts are exactly what came out.

<p><picture><source media="(max-width: 767px)" srcset="docs/images/four-shops-phone.webp"><img src="docs/images/four-shops.webp" width="100%" alt="Instagram posts for four shops: gelato, plants, lamps and ceramics, three for each"></picture></p>

Open one and change it in your browser: [Ottomarzo](https://hiberius.github.io/instagram-facebook-post-generator/#/brand/ottomarzo), a [gelato shop](https://hiberius.github.io/instagram-facebook-post-generator/instagram-posts-for-a-gelato-shop/); [Prickle Street](https://hiberius.github.io/instagram-facebook-post-generator/#/brand/prickle-street), a [plant shop](https://hiberius.github.io/instagram-facebook-post-generator/instagram-posts-for-a-plant-shop/); [Half Past Dusk](https://hiberius.github.io/instagram-facebook-post-generator/#/brand/half-past-dusk), a [lighting store](https://hiberius.github.io/instagram-facebook-post-generator/instagram-posts-for-a-lighting-store/); or [Morrow Clay](https://hiberius.github.io/instagram-facebook-post-generator/#/brand/morrow-clay), a [ceramics studio](https://hiberius.github.io/instagram-facebook-post-generator/instagram-posts-for-a-ceramics-studio/).

## Install

Only for the version on your computer. The one [in your browser](https://hiberius.github.io/instagram-facebook-post-generator/#own) needs none of this.

1. Install [Node.js](https://nodejs.org), version 22.12 or newer. You also need Chrome or Edge.
2. Open Terminal on a Mac, or PowerShell on Windows. You find them by typing their name in the search of your computer.
3. Paste this line and press Enter:

   ```bash
   npx -y https://github.com/Hiberius/instagram-facebook-post-generator/releases/download/v1.1.0/post-generator.tgz
   ```

4. The app opens in your browser. Paste the address of your website.

Next time, paste the same line: your projects are still there.

Never used a terminal? [Write to us](mailto:christian@generationl.agency) and we set the app up with you.

<details>
<summary>Install from the source code</summary>

```bash
git clone https://github.com/Hiberius/instagram-facebook-post-generator.git
```

```bash
cd instagram-facebook-post-generator
```

```bash
npm install
```

```bash
npm start
```

To update, run `git pull`, `npm install` and `npm run build`. If you have neither Chrome nor Edge, run `npm run setup:browser` once: it downloads Chromium.

</details>

<details>
<summary>Make the posts from the command line</summary>

Add an address to the command, and the posts go into a folder. From the source code:

```bash
npm start -- yourbrand.com --posts 18 --formats portrait,story --type jpg
```

| Option | What it does |
|---|---|
| `--posts <number>` | how many posts, from 1 to 300 (default: 9) |
| `--formats <list>` | `portrait`, `grid`, `square`, `story`, `facebook` (default: `portrait`) |
| `--type <png\|jpg>` | type of image (default: `png`) |
| `--out <folder>` | where to save them (default: `posts/yourbrand.com`) |
| `--save` | also keeps the project, to edit it in the app |
| `--port <number>` | port of the app (default: 4321) |
| `--no-open` | starts the app without opening the browser |

</details>

## Let an AI write the words

This is optional. In the folder where you start the app, create a file called `.env.local` with an Anthropic key, or the address of any service compatible with OpenAI, including a model on your own computer. The lines to copy are in [.env.example](.env.example). A button then drafts titles, texts and captions from your website and your notes. It never touches customer reviews.

When you press that button, and only then, the service receives your notes, the name, address and description of the brand, sentences and button text from the website, and the titles of your posts.

## What it does not do

- It does not publish on Instagram or Facebook, and it does not make videos.
- It cannot open websites that refuse automatic visits. Start from a screenshot or a color instead.
- It does not check facts. The sentences come from the website, so read them before you publish.
- It is made for one person on one computer. Do not put it on a public server.
- Reading your own website is fine. Copying somebody else's brand is not, and the photos must be yours to use.

The app speaks English and Italian. Sample texts also come in Spanish, French and German.

## Privacy

Your projects stay on your computer, there is no account and nobody counts what you do. The app connects to:

- the website you paste, and the files that page needs;
- Fontsource, through the jsDelivr network, for the free fonts that are not included and when you search for a font;
- your AI service, if you set one up.

A page you paste could be hostile, so it opens in a separate browser that is kept away from your computer and your home network. [SECURITY.md](SECURITY.md) has the details and one known exception.

## Questions

### Is this Instagram post generator free?

Yes. The code is open under the MIT license, and there is no account, no watermark and nothing to pay.

### How many posts can I make?

As many as you need. Nine arrive at once, and every click adds nine more in the same style. A project holds 300 posts, and you can have as many projects as you want.

### Does it use AI?

Only if you connect one. Without it, colors, fonts, photos and layouts follow rules you can read in the code, and the sentences are the ones on your website. With Claude, any service compatible with OpenAI, or a model on your own computer, a button drafts new texts.

### Does it publish the posts for me?

No. It gives you finished images and a file with draft captions. You publish them wherever you like.

### Is it an open source alternative to Google Pomelli?

For posts, yes. Both start from your website and learn how your brand looks. Pomelli is an online experiment by Google Labs that uses AI to make campaign ideas, images and videos. This one runs on your computer, uses the photos and sentences you already have, and its code is open.

### How is it different from Canva?

Canva gives you templates to fill in. Here the posts arrive with your colors, fonts, logo and photos already in place, and you change what you want.

[More questions](https://hiberius.github.io/instagram-facebook-post-generator/#questions)

## Works well with

- [CommentHide](https://github.com/Hiberius/commenthide-facebook-comment-moderation) hides the spam under your Facebook ads by itself, every minute
- [Competitor ads](https://github.com/Hiberius/competitor-ad-intelligence) ranks the rival ads you saved: how long they run, in how many versions and countries
- [CreativeLift AI](https://github.com/Hiberius/creativelift-ai) is a full platform that tests the versions of your ads on your own site

## Who makes this

[Generation L](https://generationl.agency/?utm_source=github&utm_campaign=instagram-facebook-post-generator) is a lead generation agency in València, run by Christian Calabrò, in design and marketing since 2009. We draw the ads, build the pages and write the code. If you would rather not think about posts at all, we design them, publish them and buy the ads.

**[Get a proposal](https://generationl.agency/get-a-proposal?utm_source=github&utm_campaign=instagram-facebook-post-generator)** or write to [christian@generationl.agency](mailto:christian@generationl.agency). Christian answers.

## Contributing

Tell us about a website that is read badly: those reports help the most. To change the code, start from [CONTRIBUTING.md](CONTRIBUTING.md) and [how it is built](docs/ARCHITECTURE.md).

## License

[MIT](LICENSE). The included fonts keep their own open licenses, listed in [NOTICE.md](NOTICE.md).

Not affiliated with Meta or Google. Instagram and Facebook are trademarks of Meta. Pomelli is an experiment by Google Labs.
