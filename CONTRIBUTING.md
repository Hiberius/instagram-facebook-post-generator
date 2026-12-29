# Contributing

Small, focused changes are welcome. For anything large, open an issue first.

## Setup

```bash
npm install
```

```bash
npm run dev
```

The interface reloads by itself at `http://localhost:4321`. Restart the command after a change in `server/` or `engine/`.

## Tests

```bash
npm test
```

```bash
npm run build && npm run test:e2e
```

The tests use a real browser and the demo websites in `demo/`. They never leave your computer: a test that needs the internet will not be accepted.

If you change how posts look, run `node scripts/make-live-data.js` and then `node scripts/make-samples.js`, and compare the pictures in `live/public/feeds` before and after.

## Common changes

- **A language for the interface.** Copy one block in `web/src/strings.js`. For the sample texts, add one to `copyFor` in `engine/feed.js`.
- **A design.** Add a function in `engine/layouts/index.js`, its name in `engine/schema.js`, its fields in `web/src/studio/posts.js` and its label in `strings.js`. The test that draws every design in every size will pick it up.
- **A size.** Add it to `engine/formats.js`.
- **A website that is read badly.** Say which one and what is wrong in an issue. A good fix describes a rule that is true for many websites, with a small page in the tests. Rules for a single website are not accepted.

## Style

Plain JavaScript modules, no TypeScript, no mutation of objects you did not create. Comments explain why, not what. Texts in the interface are short and say what to do next.
