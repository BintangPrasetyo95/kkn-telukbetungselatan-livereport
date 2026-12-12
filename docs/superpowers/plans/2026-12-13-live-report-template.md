# KKN Live Report Story Template Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static web page where the KKN team fills a few fields, adds a photo, and downloads a 1080x1920 glassmorphism Instagram Story PNG.

**Architecture:** Plain HTML, CSS and ES modules, no build step. `model.js` holds pure data logic (node-testable). `render.js` turns a `Report` into DOM inside a fixed 1080x1920 `#story` element, using `textContent` only. `app.js` binds the form, scales the preview, and exports with html-to-image. Browser behavior is checked with Playwright against a tiny local static server.

**Tech Stack:** HTML/CSS/JS (ES modules), Inter variable font (vendored), html-to-image UMD (vendored), Node `node:test`, Playwright (dev only).

**Spec:** `docs/superpowers/specs/2026-12-13-live-report-template-design.md`

## Global Constraints

- Canvas is exactly 1080x1920 px. Exported PNG is exactly 1080x1920 (pixelRatio 1).
- Safe zone: all text stays between y=250 and y=1580 (top 250px, bottom 340px kept clear) and between x=60 and x=1020.
- Jade ramp from `#0B3D33` (deep) to `#2FD6A4` (bright), with a pale mint highlight.
- Glass: backdrop blur and saturation, 1px translucent white edge, soft inner highlight, large corner radius.
- Type: Inter (vendored, local), fallback to the system SF stack. Heavy title, light caption, tabular numerals for stats.
- UI labels in English. Default sample copy in Indonesian. Default pill text `LIVE`, default tag `KKN TBS 2027`.
- Photos stay in the browser (object URL). No network calls at runtime, no backend.
- All user text is inserted with `textContent`, never `innerHTML`.
- Layouts: `photo` (default), `announcement`, `stats`.

## Review Focus

1. Very long title or caption: text clamps with an ellipsis. It never pushes the card out of the safe zone or off the canvas.
2. No photo uploaded: `photo` layout falls back to the jade gradient, and glass text stays legible.
3. Empty optional fields (location, time, day, caption): the chip or line is omitted. No "undefined", no empty glass pills.
4. Large phone photo (12MP, portrait or landscape, EXIF-rotated): covers the canvas without distortion and exports in reasonable time.
5. Export before the font has loaded would use the fallback font: export must wait for `document.fonts.ready`. Stats with 0, 1, or 6+ rows must still lay out (cap at 4, drop rows with an empty value).

---

## File Structure

```
index.html              editor page: form + scaled preview + download button
css/app.css             editor chrome only
css/story.css           the 1080x1920 canvas, glass, three layouts
js/model.js             pure logic: Report type, defaults, chips, stats cleaning, SAFE
js/render.js            renderStory(root, report): DOM for the three layouts
js/app.js               form binding, preview scaling, photo load, export
vendor/html-to-image.js vendored UMD build (sets window.htmlToImage)
fonts/inter-var.woff2   vendored Inter variable font
tests/model.test.mjs    node:test unit tests
tests/serve.mjs         tiny static server for browser tests
tests/browser.spec.mjs  Playwright: safe zone, empty states, export size
package.json            "type":"module", scripts, dev deps
```

---

### Task 1: Project scaffold and pure model

**Files:**
- Create: `package.json`, `js/model.js`, `tests/model.test.mjs`, `vendor/html-to-image.js`, `fonts/inter-var.woff2`, `.gitignore` (ignore `node_modules/`)
- Test: `tests/model.test.mjs`

**Interfaces:**
- Produces (`js/model.js`):
  - `type Layout = 'photo' | 'announcement' | 'stats'`
  - `type Stat = { label: string; value: string }`
  - `type Report = { layout: Layout; program: string; title: string; caption: string; location: string; time: string; dayNo: number | null; dateText: string; photoUrl: string | null; stats: Stat[] }`
  - `type Chip = { icon: 'pin' | 'clock' | 'day'; text: string }`
  - `const SAFE: { width: 1080; height: 1920; top: 250; bottom: 340; side: 60 }`
  - `formatDateID(d: Date): string`  → e.g. `"13 Desember 2026"`
  - `defaultReport(now: Date): Report`
  - `infoChips(r: Report): Chip[]`  → only non-empty fields, order: pin, clock, day (`"Hari ke-12"`)
  - `cleanStats(rows: Stat[]): Stat[]`  → drops rows whose `value` is blank after trim, keeps first 4

- [ ] **Step 1:** `git init`. Create `package.json` (`"type":"module"`, script `"test": "node --test tests/"`, dev deps `playwright`, `html-to-image`, `@fontsource-variable/inter`). Run `npm install`.
- [ ] **Step 2:** Vendor assets: copy the UMD build from `node_modules/html-to-image/dist/` to `vendor/html-to-image.js`, and `node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2` to `fonts/inter-var.woff2`. Verify both files exist and are non-empty. If the paths differ in the installed version, find the equivalents.
- [ ] **Step 3: Write failing tests** in `tests/model.test.mjs`:
  - `formatDateID(new Date(2026,11,13))` equals `"13 Desember 2026"`, and `formatDateID(new Date(2027,0,5))` equals `"5 Januari 2027"`.
  - `defaultReport(now)` has `layout === 'photo'`, `photoUrl === null`, `dateText === formatDateID(now)`, `dayNo === null`.
  - `infoChips({...defaultReport(now), location:'Kel. Kangkung', time:'09.30', dayNo:12})` deep-equals `[{icon:'pin',text:'Kel. Kangkung'},{icon:'clock',text:'09.30'},{icon:'day',text:'Hari ke-12'}]`.
  - `infoChips` with `location:'  '`, `time:''`, `dayNo:null` returns `[]`. No chip text contains `"undefined"` or `"null"`.
  - `cleanStats` drops blank-value rows, trims, and caps at 4 when given 6 valid rows. `cleanStats([])` returns `[]`.
- [ ] **Step 4:** Run `npm test`. Expected: FAIL (`js/model.js` missing).
- [ ] **Step 5:** Implement `js/model.js` to the signatures above. Month names are Indonesian, hardcoded (do not rely on `Intl` locale data).
- [ ] **Step 6:** Run `npm test`. Expected: all PASS.
- [ ] **Step 7: Commit:** `git add -A && git commit -m "scaffold project and pure model"`

---

### Task 2: Story canvas: render and glass styling for three layouts

**Files:**
- Create: `css/story.css`, `js/render.js`, `tests/serve.mjs`, `tests/browser.spec.mjs`, a minimal `index.html` containing `<div id="story"></div>`, the font-face, and the CSS link.
- Test: `tests/browser.spec.mjs`

**Interfaces:**
- Consumes: `Report`, `Chip`, `SAFE`, `infoChips`, `cleanStats`, `defaultReport` from `js/model.js`.
- Produces:
  - `renderStory(root: HTMLElement, report: Report): void`. Clears `root`, sets `root.dataset.layout`, and builds the DOM with `textContent` only. `root` is styled `1080x1920` by `story.css` (`#story`).
  - `tests/serve.mjs`: `startServer(): Promise<{ url: string; close(): Promise<void> }>` serving the repo root on a random port.
  - Test hook: the page exposes `window.__render(report: Report)`, which calls `renderStory(document.getElementById('story'), report)`. Task 3 keeps it.

Markup per layout (class names are part of the interface for the safe-zone test):
- All layouts: `.bg` (photo `<img>` or gradient, full-bleed, `object-fit: cover`, `image-orientation: from-image`, jade tint overlay on the edges), `.pill` (`LIVE` with a pulsing dot) and `.tag` (`KKN TBS 2027`) in one top row.
- `photo`: one `.glass.card` holding `.program`, `.title` (clamped to 3 lines), `.caption` (clamped to 2 lines), `.chips`. The card is bottom-anchored with its bottom edge at y=1580.
- `announcement`: gradient `.bg`, a vertically centered `.glass` with large `.title` (clamp 5 lines) and `.caption`.
- `stats`: `.glass.card` with `.title`, then a `.tiles` grid of `.tile > .value + .label` (value uses tabular numerals).

- [ ] **Step 1: Write failing Playwright tests** in `tests/browser.spec.mjs` (use `@playwright/test` or plain `playwright` with `node:test`; viewport 1080x1920). Start the server in `before`, close in `after`. Helper `textBoxes(page)` returns the bounding boxes of every element inside `#story` that has a non-empty direct text node.
  - **Safe zone, per layout** (`photo`, `announcement`, `stats`) with worst-case content (title 200 chars, caption 400 chars, four stats, all chips): every box satisfies `top >= 250`, `bottom <= 1580`, `left >= 60`, `right <= 1020`.
  - **No photo:** with `layout:'photo'`, `photoUrl:null`, `.bg` has a computed `background-image` containing `gradient`, and `.title` is visible.
  - **Empty fields:** `defaultReport` plus a title only. `.chips` is absent, `.caption` is absent, and the story's `innerText` contains neither `undefined` nor `null`.
  - **Injection:** a title of `<img src=x onerror=window.__x=1>` renders as literal text, and `window.__x` is undefined.
  - **Stats edges:** 0 rows renders no `.tiles`. 6 rows renders exactly 4 `.tile`.
- [ ] **Step 2:** Run `npx playwright install chromium`, then `node --test tests/browser.spec.mjs`. Expected: FAIL (no `renderStory`).
- [ ] **Step 3:** Implement `js/render.js` and `css/story.css`. Jade palette, glass recipe, and type come from Global Constraints. Tune blur, saturation, and alpha so text on a bright photo stays readable (white text with a subtle text-shadow, glass alpha about 0.18 to 0.28, blur 28 to 40px). Use inline SVG for the pin, clock, and day icons. Do not use emoji. Load Inter via `@font-face` from `fonts/inter-var.woff2` with `font-weight: 100 900`.
- [ ] **Step 4:** Run `node --test tests/browser.spec.mjs`. Expected: all PASS. Take a screenshot of each layout into `tests/out/` and look at it. Confirm the glass has a visible frosted edge, no text is clipped, and the pill and tag sit at y≥250.
- [ ] **Step 5: Commit:** `git add -A && git commit -m "story canvas with three glass layouts"`

---

### Task 3: Editor page and PNG export

**Files:**
- Modify: `index.html`, `tests/browser.spec.mjs`
- Create: `css/app.css`, `js/app.js`
- Test: `tests/browser.spec.mjs`

**Interfaces:**
- Consumes: `defaultReport`, `Report`, `renderStory` (Task 2), `window.htmlToImage.toPng` (vendored UMD, loaded by a classic `<script>` before `app.js`).
- Produces (`js/app.js`):
  - `readForm(form: HTMLFormElement, photoUrl: string | null): Report`
  - `fitPreview(stage: HTMLElement, story: HTMLElement): void`, which scales `#story` with `transform: scale()` to fit the stage width (phone and laptop).
  - `exportPng(story: HTMLElement): Promise<Blob>`. It awaits `document.fonts.ready`, calls `htmlToImage.toPng(story, { width: 1080, height: 1920, pixelRatio: 1, style: { transform: 'none' } })`, and returns the PNG as a Blob.
  - `saveBlob(blob: Blob, name: string): Promise<void>`. Order: if `navigator.canShare?.({files})`, share the file. Otherwise click an `<a download>`. If neither is available (older iOS Safari), open the image in a new tab so it can be long-pressed and saved.
- Element ids the tests rely on: `#report-form`, `#story`, `#download`, `#layout` (select), and inputs named `program`, `title`, `caption`, `location`, `time`, `dayNo`, `photo` (file), plus stats inputs `statLabel1..4` and `statValue1..4`.

Behavior:
- Editing any field re-renders live, with no submit.
- Choosing a photo sets an object URL and revokes the previous one.
- Default values come from `defaultReport(new Date())`, with sample Indonesian copy in the placeholder or prefilled fields. Stats inputs show only when `#layout` is `stats`.
- The Download button is disabled while exporting. A failure shows a visible error message, not a silent log.
- Filename: `live-report-YYYYMMDD-HHmm.png`.

- [ ] **Step 1: Add failing Playwright tests:**
  - Loading `/` shows a `#story` that has `.title` text from the prefilled sample copy. Changing `[name=title]` updates `.title` text without a reload.
  - Switching `#layout` to `stats` sets `#story[data-layout="stats"]` and shows the stats inputs.
  - **Export:** clicking `#download` triggers a download. Read the file and assert PNG magic bytes and IHDR width 1080, height 1920.
  - **Large photo:** set `[name=photo]` to a generated 4000x6000 JPEG. The story shows the `<img>` with `naturalWidth` 4000, and the export finishes within 10 s with 1080x1920 output.
  - **Font before export:** with the font file request delayed by 1.5 s (route interception), clicking `#download` right after load still produces a PNG whose text was rendered in Inter. Assert via `await page.evaluate(() => document.fonts.check('700 40px Inter'))` being true at the moment export resolves.
  - Preview scale: at a 390x844 viewport, the scaled `#story` width is at most the viewport width and the Download button is reachable without horizontal scroll.
- [ ] **Step 2:** Run the tests. Expected: FAIL (no editor).
- [ ] **Step 3:** Implement `index.html`, `css/app.css`, `js/app.js` to the interfaces above. `app.css` styles the editor only (neutral, mobile-first, large tap targets). It never leaks into the `#story` styles.
- [ ] **Step 4:** Run `node --test tests/`. Expected: all PASS, including Task 1 and Task 2 tests.
- [ ] **Step 5: Fidelity check.** Export a PNG of each layout with a real photo behind it. Open each and compare against the on-screen preview. If the blur is missing or weaker in the PNG, adjust the glass (for example, add a `filter`-free fallback fill) until they match, then re-run the tests.
- [ ] **Step 6:** Add `README.md` with how to run (`npx serve .` or any static host), noting that it needs `http://`, not `file://`, because it uses ES modules. Also add how to add a new layout (a branch in `renderStory` plus a CSS block).
- [ ] **Step 7: Commit:** `git add -A && git commit -m "editor page with live preview and PNG export"`

---

## Self-Review

- **Spec coverage:** one-page fill, photo and export (Task 3). Safe zone (Task 2 test). Three layouts (Task 2). Jade, glass, and type (Global Constraints, Task 2 step 3). Prefilled defaults (Task 1 `defaultReport`, Task 3). Offline and no uploads (vendored assets, object URL). Export tuning left to the builder (Task 3 step 5).
- **Type consistency:** `Report`, `Chip`, `Stat`, `SAFE`, `renderStory`, `infoChips`, `cleanStats`, and `defaultReport` are defined in Task 1 or 2 and used with the same names later.
- **Proportion:** the plan holds signatures, assertions and constraints. Bodies are left to the implementer.
