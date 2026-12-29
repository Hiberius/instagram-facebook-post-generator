# How it is built

```text
website ──> server/site ──> brand kit + posts ──> engine ──> image
                                  │                  ▲
                                  └── web (editor) ──┘
```

Two objects travel through the whole program, and `engine/schema.js` defines both:

- the **kit**: colors with a role, two fonts, a few style choices, logo, photos;
- the **post**: a design, a theme, texts, a photo with its frame.

Posts do not store pixels or coordinates. Change a color in the kit and every post follows.

## engine/

Pure functions, used by the server and by the interface.

| File | Job |
|---|---|
| `color.js`, `themes.js` | OKLCH and contrast. From five colors to four themes whose text is always readable |
| `text.js` | Breaks lines so they have similar lengths, and finds the largest size that fits |
| `layouts/` | The designs. Each one returns a list of nodes (text, photo, box) with positions |
| `scene.js` | Shared measures: margins, safe areas, logo version, photo crop |
| `render.js` | Draws a scene and checks it. Posts on a photo are drawn twice: the first pass measures how light and how busy the photo is behind the text, the second picks dark or white text and only as much shade as needed |
| `feed.js` | The first nine posts from the material of a website, no neighbours with the same background, carousels |
| `more.js` | Every post after those: free sentences first, then the same ones in a design they have not had yet |

There is one renderer. The preview, the ZIP and the command line call the same function, so they cannot disagree.

## server/

| File | Job |
|---|---|
| `net.js` | Which addresses may be contacted. Every request goes through here, except the one to the AI service you configure |
| `site/browser.js`, `site/proxy.js` | The disposable browser, and the proxy that is its only way out |
| `site/collect.js` | Runs inside the page and returns plain facts: areas, computed styles, texts, images |
| `site/interpret-*.js` | Turn facts into decisions. No access to the page, so they are easy to test |
| `site/pictures.js`, `images.js` | Choose photos, find the point of interest, prepare the logo |
| `site/match-fonts.js` | Same font, known free relative, or closest shape. Shapes are compared by measuring letters |
| `store.js` | One folder per project, written atomically, one change at a time per project |
| `security.js`, `app.js` | The local web server and its rules |
| `ai.js` | Optional text drafts |

## web/

React without a state library. `studio/useProject.js` holds the open project, undo and saving. Previews are images from the server, asked again only when something they depend on changes.

## live/

The [live demo](https://hiberius.github.io/instagram-facebook-post-generator/), a static page. It is the interface of `web/` with two files replaced: `api.js` answers in the page instead of calling a server, and `strings.js` adapts a few words. The engine is the same and draws on the canvas of the browser. A page cannot open other websites, so the four invented brands were read in advance by `scripts/make-live-data.js`.

```bash
npm run build:live
```

## demo/

The websites of the four invented brands. The tests read them, and the pictures in the README come from them. `scripts/make-animations.js` records the app while it works on them.

## Decisions worth knowing

- **Reading and deciding are separate.** `collect.js` only measures. If a website is read badly, the raw facts show whether the measure or the decision was wrong.
- **Sample text is marked.** When a website has no sentence for a post, the post says so and the export can leave it out. Reviews are never written by the program or by AI.
- **No disguise.** The browser does not hide that it is automatic. If a website refuses, the person can use a screenshot.
