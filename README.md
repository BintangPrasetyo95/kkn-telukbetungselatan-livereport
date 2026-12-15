# KKN Live Report

A static page for making KKN Instagram Story "live report" images (1080x1920 PNG) in a jade glassmorphism style. Fill in a few fields, add a photo, tap **Download PNG**. The default **Live Report** layout is a full-bleed photo with a holographic poster look: a chrome title, a big REPORT sticker, KKN Teluk Betung Selatan 2027 stickers, the Instagram account on a bottom bar, a frosted date tile and two logo chips (fill in the Date and Instagram fields); **Dokumentasi** puts one to three photos in tilted glass frames inside the same design; the Photo, Announcement and Stats layouts are still in the layout menu. Nothing is uploaded: the photo stays in the browser.

## Run it

It uses ES modules, so it must be served over `http://` or `https://`. Opening `index.html` as `file://` will not work.

### On a laptop

```sh
npx serve .
```

**Quality.** The **PNG size** menu next to the download button offers Standard (1080 x 1920, what Instagram shows) and High (2160 x 3840: sharper edges and text, a file about three times bigger and a slower export; if a device cannot make it, a standard PNG is saved instead). A video is always made at 1080 x 1920, 30 fps and 12 Mbps, which is the most Instagram uses; it re-encodes uploads, so a clean source is what helps.

**Entrance animation.** The Live Report layout opens with the whole canvas covered by a field of 3D glass shapes and orange ribbons in three depths, with a big "Live REPORT" in the middle (its own component, not the header). Over about two seconds the lettering breaks apart and leaves, the field spreads outward and fades (the nearest depth flies furthest), and the template glides in and settles; the idle floating then fades in. Every move is a smooth ease in and out, with no bounce. It plays when the page opens and again with **Replay entrance**; it is skipped under reduced motion. The PNG never contains it. For a video, the checkbox **Entrance animation in the video** (on by default) plays the same animation over the first 2.4 seconds of the clip.

**Video export.** With a clip loaded, **Download video** burns the template into it. Two ways, chosen by the browser: the preferred one (WebCodecs, frame by frame: it does not play the clip, so it does not depend on the tab or a hidden video being allowed to run, and it gives an MP4 with the clip's sound as AAC; its speed depends on the device's video encoder, about half of real time on a software encoder) and, where that is missing, a real-time recording (as long as the clip, tab in front). If it fails, or the clip's picture cannot be decoded here, it falls back to the other and says why. The **Export log** above the buttons lists every stage with timestamps (fonts, each template layer, the clip's codec and size, the way chosen and why, frames per second, any event such as a paused video or a background tab, and the failure if there is one); **Copy log** puts it on the clipboard, and it holds no file names or content. A recording that stops getting frames gives up after 6 seconds and says where it stopped and what the video was doing.

**Dokumentasi layout (1 to 3 photos).** Choose **Dokumentasi (1 to 3 photos)** in the layout menu. The single photo input is replaced by **Photos (1 to 3)**: pick one, two or three images at once (in the file picker, select several files; each input keeps its own files when you switch layouts). One photo is one large frame, two are stacked, three are one wide frame over two side by side. Each frame is slightly tilted and shows its photo cover-cropped, and the caption sits in a glass strip under them. With no photo chosen it shows three placeholder frames; with more than three files only the first three are used and a notice says so; a photo the browser cannot read is left out and an error says so. It is not a live report, so the header says **Dokumentasi** in the script word's place, in its own style (a lime face with a white die-cut edge and a jade 3D extrusion; no "Live", no lime REPORT sticker or red live dot), and the big lettering of the entrance says "Dokumentasi" in the same style. It exports as a **PNG only** (standard and High size), always at rest; there is no video here, so a video chosen for the Live Report layout is not used and the video buttons stay hidden. The entrance animation and the idle floating apply: the frames glide in one after the other and the caption arrives with them, **Replay entrance** is shown, and the PNG never contains any of it.

Any static host works (`python -m http.server` too). Open the printed `http://localhost:3000` URL. Download PNG saves a file as usual.

### On a phone: use an HTTPS host

Phones need HTTPS to get the share sheet that saves straight to Photos. `navigator.share` and `navigator.canShare` only exist in a secure context (HTTPS or `localhost`).

If a phone opens the page from your laptop over the LAN (`npx serve .` then `http://192.168.x.x:3000`), that is plain `http://`, which is not secure. The page still works, but there is no share sheet: the PNG is downloaded instead. On iPhone that lands in Files (Downloads), not Photos, and you then save it to Photos by hand.

So for the team, put the folder on an HTTPS static host once and share the link. It is a static site with no build step:

- **GitHub Pages**: push the repo to GitHub, then Settings > Pages > deploy from the `main` branch, root folder. The site is served at `https://<user>.github.io/<repo>/`.
- **Netlify**: drag the project folder onto https://app.netlify.com/drop, or connect the repo with an empty build command and publish directory `.`.
- **Vercel**: run `npx vercel` in the folder (or import the repo in the dashboard) with the framework preset "Other" and no build command.

On the HTTPS page, Download PNG opens the share sheet (Save Image goes to Photos). If the browser blocks the sheet because the export took too long after the tap, the button changes to **Share / Save image**: tap it once more to share the image that was already made.

The export library (`vendor/html-to-image.js`), the video library (`vendor/mediabunny/`, MPL-2.0, its licence beside it, loaded only when a video is exported) and the fonts (`fonts/`: Inter, Bricolage Grotesque, Unbounded, Kaushan Script) are vendored, so they need no network. The one exception is three.js, loaded from the jsDelivr CDN to draw the 3D calendar tile; if it cannot be reached, the flat CSS calendar is used and everything else works.

## Logos

The Frame layout shows three logos in white round chips (right edge). Replace `assets/logos/logo-1.png`, `logo-2.png` and `logo-3.png` with your own files (keep the names). 256 px wide or more is recommended: the logo is shown about 50 px wide in the story, and the story is exported at full size, so small files look soft (the sample files are only about 24 px wide). Each logo is cropped into its white round chip, so keep the artwork away from the corners; a square image works best. If a file is missing or cannot be loaded, its chip is simply left out.

## Test

Needs Node 22 or newer (the test script uses a quoted glob).

```sh
npm install
npx playwright install chromium
npm test
```

`npm test` runs the pure-logic unit tests (`tests/model.test.mjs`, `tests/docs.test.mjs`, `tests/enter.test.mjs`, `tests/float.test.mjs`) and the Playwright browser tests (`tests/browser.spec.mjs`: safe zone, empty states, live editing, PNG export size and fidelity).

## Layout of the code

| File | Role |
|---|---|
| `index.html`, `css/app.css`, `js/app.js` | Editor page: form, scaled preview, export |
| `css/story.css` | The 1080x1920 canvas, glass, layouts |
| `js/render.js` | `renderStory(root, report)`: builds the story DOM with `textContent` only |
| `js/decor.js` | `buildDecor()`: static SVG decoration for the Live Report layout |
| `js/hero.js` | `buildHeroTitle()` and `wrapTitle()`: the Frame layout's chrome title |
| `js/brand.js` | `buildBrand()`: the KKN / 2027 / place sticker pile |
| `js/docs.js` | `docFrames(count)`: where the Dokumentasi layout's 1 to 3 photo frames sit and how they tilt (pure numbers) |
| `js/model.js` | Pure data logic: `defaultReport`, `infoChips`, `cleanStats`, `SAFE` |

All text stays inside Instagram's safe zone: y between 250 and 1580, x between 60 and 1020.

## Add a new layout

1. **`js/model.js`**: add the name to the `Layout` typedef.
2. **`js/render.js`**: add it to the `LAYOUTS` allow-list at the top of the file (it currently holds `frame`, `photo`, `announcement`, `stats` and `docs`; unknown names fall back to `frame`; `docs` is rendered through `renderFrame` with `data-layout="frame"` and `data-docs="true"`, which is the way to add a variant of Frame). If the layout needs different content, add a branch next to the `if (layout === 'stats')` block. `renderStory` sets `data-layout` on `#story`.
3. **`css/story.css`**: add a block scoped by `#story[data-layout="your-name"]`, for example overriding `.glass`, `.title` and `.stage` alignment. Keep everything inside the safe zone (the `.stage` box already is).
4. **`index.html`**: add an `<option value="your-name">` to the `#layout` select.
5. **`tests/browser.spec.mjs`**: add the name to the layout lists in the safe-zone tests.
