# Frame Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `frame` layout (new default) that reproduces the reference's structure in jade glassmorphism.

**Architecture:** `render.js` gains a `frame` branch that builds `.bg`, a decor layer from a new `js/decor.js`, four `.glass.band` elements around a photo window, stickers, a logo pill, a photo strip and two plates. `story.css` gets a `#story[data-layout="frame"]` block. The existing export frost mechanism in `app.js` is reused and verified for the new elements.

**Tech Stack:** unchanged (plain HTML/CSS/ES modules, Playwright + node:test).

**Spec:** `docs/superpowers/specs/2026-12-13-live-report-template-design.md` (see "Addendum 2026-12-13: Frame layout"). The reference image is `image.png` in the repo root (not committed; look at it for the visual structure).

## Global Constraints

- Everything from the original plan's Global Constraints still applies (1080x1920, safe zone y 250..1580 and x 60..1020 for TEXT, jade ramp `#0B3D33` to `#2FD6A4`, glass recipe, Inter, textContent only, no runtime network calls, existing tests stay green).
- Window x 90..990, y 250..1400. Bands: top 0..250, bottom 1400..1920, left 0..90, right 990..1080 (all `.glass.band`).
- Plates: right edge x=1020, bottom <= 1580. Stickers top >= 262. Logo pill top >= 270.
- Layout names: `frame` (default), `photo`, `announcement`, `stats`.
- Logos: `assets/logos/logo-1.png`, `assets/logos/logo-2.png`, shown in white round chips, `object-fit: contain`.

## Review Focus

1. No photo: window shows the jade gradient, bands and strip stay legible.
2. Long title, caption and location: clamp or ellipsis, never leaving the safe zone or the strip/plate.
3. Empty fields: no empty strip, no empty plate 2, no "undefined"/"null".
4. A missing or failed logo file must not break the layout or the export (hide the chip, no broken-image icon).
5. Export keeps the blur in the bands and the crisp window, with all decor and logos present, at exactly 1080x1920.

---

## File Structure

```
js/decor.js          buildDecor(): SVG decor layer (sparkles, dots, swirls, wave, mic); no user input
js/render.js         modify: frame branch, buildBg shows photo for frame too
js/model.js          modify: defaultReport().layout = 'frame'
css/story.css        modify: frame block
index.html           modify: Frame option first/default, hint text
assets/logos/        logo-1.png, logo-2.png (already present)
tests/model.test.mjs, tests/browser.spec.mjs  modify/add tests
```

### Task 4: Frame layout render, decor and styling

**Files:** Create `js/decor.js`. Modify `js/render.js`, `js/model.js`, `css/story.css`, `index.html`, `tests/model.test.mjs`, `tests/browser.spec.mjs`.

**Interfaces:**
- Consumes: `Report`, `infoChips`, `cleanStats` (model.js); `renderStory(root, report)`; the `.glass` / `.pill` / `.tag` frost convention (see `buildExportCopy` in `js/app.js`).
- Produces:
  - `buildDecor(): SVGSVGElement` in `js/decor.js`, 1080x1920 viewBox, `pointer-events:none`, `aria-hidden`.
  - `renderStory` with `report.layout === 'frame'`. Class names (the tests rely on them): `.bg`, `.decor`, `.band` (x4, each also `.glass`), `.window`, `.sticker` (x2: `.sticker-live`, `.sticker-report`), `.logos` (the pill, also `.glass`) containing `.logo` chips, `.strip` (also `.glass`), `.plate` (`.plate-1`, `.plate-2`, each also `.glass`).
  - `defaultReport(now).layout === 'frame'`. In `frame` the photo `<img>` is rendered into `.bg` (as for `photo`).
  - `index.html`: option `frame` first and selected by default.

- [ ] **Step 1: Write failing tests.**
  - model: `defaultReport(now).layout === 'frame'` (update the existing assertion that expects 'photo').
  - browser, layout `frame`: `.band` count is 4; `.sticker-live` text is `LIVE` and `.sticker-report` text is `REPORT`; `.plate-1` text is exactly `KKN TBS 2027`; `.plate-2` text equals the report's location; `.logos .logo` count is 2.
  - safe zone with worst-case content (title 200 chars, caption 400, location 75, time 40, long dateText): every text box in `#story` is within y 250..1580 and x 60..1020; `.plate` bottoms <= 1580 and right edges <= 1020; `.strip` stays inside the window box (x 90..990, y 250..1400). Plates and strip must not overlap each other or the stickers.
  - empty fields (title/caption/location/time/day/date all empty): no `.strip`, no `.plate-2`, `.plate-1` and stickers still present, text has no `undefined`/`null`.
  - no photo: `.bg img` count 0, `.bg` has a gradient; with a photo: `.bg img` count 1.
  - failed logo: with the logo URLs blocked through route interception, `.logo` chips are hidden (or removed) and no broken-image icon is visible (an `error` listener hides the chip), layout unchanged.
  - the 4-way clamp test from the earlier plan (clamped text never cut mid-line) is extended to `.strip .title` and `.strip .caption` in `frame`.
- [ ] **Step 2:** Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement `js/decor.js` (`buildDecor`), the `frame` branch in `js/render.js`, the `#story[data-layout="frame"]` CSS block, `defaultReport` and the `index.html` option. Glass look: same recipe as the existing cards. Bands slightly more opaque jade-tinted than the strip so the window reads as crisp. Sticker text uses the heavy Inter weight, slight rotation (-3deg for LIVE, +2deg for REPORT). Plate 1 stronger jade glass, plate 2 light mint glass.
- [ ] **Step 4:** Run `npm test`. Expected: all PASS. Screenshot `frame` with a colorful test photo (as in the earlier screenshot tests) and look at it: it should read as the reference with jade glass. Compare against `image.png` and adjust proportions.
- [ ] **Step 5: Commit** only your files: `git add assets js css index.html tests && git commit -m "add frame layout"`.

### Task 5: Frame export fidelity, logos and docs

**Files:** Modify `js/app.js` (only if the frost mechanism misses the new elements), `tests/browser.spec.mjs`, `README.md`.

**Interfaces:**
- Consumes: Task 4 class names; `exportPng(story: HTMLElement): Promise<Blob>`.
- Produces: nothing new for other tasks.

- [ ] **Step 1: Write failing tests.**
  - Export a PNG in `frame` with a generated colorful photo. Assert exactly 1080x1920.
  - Blur contrast: the mean local sharpness (e.g. mean absolute neighbor difference) inside the window rectangle is at least 3x the sharpness inside the left band rectangle (x 0..90 stripe is too thin: use the bottom band y 1600..1900 away from plates and decor, or the top band y 20..240).
  - Logos survive export: the exported pixels inside each `.logo` chip box differ from the pure-white chip fill (the logo is present).
  - Export with a blocked logo file still succeeds (no throw, 1080x1920).
- [ ] **Step 2:** Run the new tests. Expected: fail only where the export misses something (record which).
- [ ] **Step 3:** Fix `js/app.js` so the frost covers `.band`, `.strip`, `.plate`, `.logos` and the stickers, and logos are inlined. Change only what the failing tests show.
- [ ] **Step 4:** Look at an exported PNG of `frame` with and without a photo (Read tool). Confirm bands look frosted, the window crisp, decor and logos present, and text inside the safe zone.
- [ ] **Step 5:** README: add a "Logos" section (replace `assets/logos/logo-1.png` and `logo-2.png`, 256 px or larger recommended, round chip crop) and mention the Frame layout.
- [ ] **Step 6:** Run `npm test` (all green). **Commit** your files by path: `git commit -m "frame layout export fidelity, logos docs"`.
