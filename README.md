# KKN Live Report

A static page for making KKN Instagram Story "live report" images (1080x1920 PNG) in a jade glassmorphism style. Fill in a few fields, add a photo, tap **Download PNG**. Nothing is uploaded: the photo stays in the browser.

## Run it

It uses ES modules, so it must be served over `http://`. Opening `index.html` as `file://` will not work.

```sh
npx serve .
```

Any static host works (GitHub Pages, Netlify, Vercel, `python -m http.server`). Open the printed URL on a laptop or phone.

The export library (`vendor/html-to-image.js`) and the Inter font (`fonts/inter-var.woff2`) are vendored, so the page makes no network calls at runtime.

## Test

```sh
npm install
npx playwright install chromium
npm test
```

`npm test` runs the pure-logic unit tests (`tests/model.test.mjs`) and the Playwright browser tests (`tests/browser.spec.mjs`: safe zone, empty states, live editing, PNG export size and fidelity).

## Layout of the code

| File | Role |
|---|---|
| `index.html`, `css/app.css`, `js/app.js` | Editor page: form, scaled preview, export |
| `css/story.css` | The 1080x1920 canvas, glass, layouts |
| `js/render.js` | `renderStory(root, report)`: builds the story DOM with `textContent` only |
| `js/model.js` | Pure data logic: `defaultReport`, `infoChips`, `cleanStats`, `SAFE` |

All text stays inside Instagram's safe zone: y between 250 and 1580, x between 60 and 1020.

## Add a new layout

1. **`js/model.js`**: add the name to the `Layout` typedef.
2. **`js/render.js`**: add it to the allow-list at the top of `renderStory` (`['photo', 'announcement', 'stats']`). If the layout needs different content, add a branch next to the `if (layout === 'stats')` block. `renderStory` sets `data-layout` on `#story`.
3. **`css/story.css`**: add a block scoped by `#story[data-layout="your-name"]`, for example overriding `.glass`, `.title` and `.stage` alignment. Keep everything inside the safe zone (the `.stage` box already is).
4. **`index.html`**: add an `<option value="your-name">` to the `#layout` select.
5. **`tests/browser.spec.mjs`**: add the name to the layout lists in the safe-zone tests.
