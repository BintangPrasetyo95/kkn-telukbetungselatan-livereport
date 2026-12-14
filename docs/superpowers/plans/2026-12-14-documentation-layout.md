# Documentation Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Dokumentasi" layout that puts 1 to 3 photos in glass frames inside the Frame's holographic design, exported as a PNG.

**Architecture:** The layout is a variant of Frame, not a new stylesheet: `renderStory` renders it through `renderFrame` with `root.dataset.layout = 'frame'` and `root.dataset.docs = 'true'`, so every `#story[data-layout="frame"]` rule (jade background, date tile, logo pill) and the export's Frame path keep working. The full-bleed photo is replaced by a `.doc-photos` group whose frame rectangles come from one pure function (`docFrames`), so geometry is unit-tested without a browser. Each frame is a `data-float` piece, so floating and the entrance animation come from the existing tables.

**Tech Stack:** plain ES modules, CSS, `node:test`, Playwright Chromium (`npm test`). No build, no new dependency.

**Spec:** `docs/superpowers/specs/2026-12-14-documentation-layout-design.md`

## Global Constraints

- Static page, no build step; plain ES modules.
- The lime sticker reads `DOKUMENTASI` in this layout; the entrance's big lettering stays `Live REPORT`.
- 1, 2 or 3 photos; photos are cover-cropped; the caption sits in a strip under the photos.
- Frame, Photo story, Announcement and Stats must look and export exactly as before (the existing 94 tests stay green).
- No video in this layout; the PNG is always taken at rest (no entrance, no float offsets), at the standard and High (2160x3840) sizes.
- Never commit `image.png` or `temp/`; commit by path; trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; do not push.
- Reply and UI copy: English labels in the editor (as now), Indonesian only where the story shows it.

## Review Focus

1. No photo chosen: the layout shows three placeholder frames (the grey placeholder picture), never an empty canvas. Test in Task 2.
2. More than 3 files chosen: only the first 3 are used and a notice says so. Test in Task 3.
3. One of several photos cannot be decoded (for example HEIC on desktop): that one is left out, the others stay, an error message shows. Test in Task 3.
4. Switching layouts back and forth keeps each input's own photos, and replacing photos revokes the old object URLs (no leak). Test in Task 3.
5. Extreme pictures (a 4000x6000 photo, a very wide panorama) are cover-cropped and the export stays fast (under 5 s for three 4000x6000 photos) and under the memory of the single-photo path. Test in Task 4.
Also: a very long title and a 2-row info-chip set must not collide with the sticker or the caption strip (Task 2).

---

### Task 1: Frame geometry (pure)

**Files:**
- Create: `js/docs.js`
- Test: `tests/docs.test.mjs`

**Interfaces:**
- Produces: `DOCS_MAX = 3`; `DOCS_AREA = {x: 60, y: 350, w: 960, h: 800}`; `DOCS_CAPTION = {x: 60, y: 1164, w: 960, h: 80}`; `docFrames(count: number): {x: number, y: number, w: number, h: number, rot: number}[]` (story px; `count` is clamped to 1..3; `rot` in degrees, alternating sign, magnitude 1.8 to 2.8).

- [ ] **Step 1: Write the failing tests** in `tests/docs.test.mjs`: for `count` 1, 2, 3 `docFrames` returns that many frames; each lies inside `DOCS_AREA` (use the unrotated box expanded by 14 px for the tilt); no two boxes overlap and the gap between neighbours is at least 24 px; `|rot|` is within 1.8..2.8 and neighbouring frames tilt opposite ways; with 1 frame it is the largest (area greater than any frame of 2 or 3); 2 frames are stacked (second `y` below the first's bottom); 3 frames are one wide on top and two side by side below it with equal widths; `docFrames(0)` and `docFrames(9)` behave as 1 and 3; the caption box starts below `DOCS_AREA` bottom with a gap of at least 12 px.
- [ ] **Step 2: Run** `node --test tests/docs.test.mjs`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `js/docs.js` with the signatures above. Pick the sizes yourself within the rules in Step 1 (spec: 1 = one large; 2 = stacked; 3 = one large above, two below). Keep rotations as fixed constants, no randomness.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add js/docs.js tests/docs.test.mjs` then `git commit -m "docs layout: frame geometry"` (with the trailer).

### Task 2: Render the layout

**Files:**
- Modify: `js/render.js` (`LAYOUTS`, `buildBg`, `renderFrame`, `renderStory`, new `buildDocPhotos`), `js/model.js` (the `Report` typedef gains `photoUrls?: string[]` and `'docs'` joins the `Layout` typedef), `js/float.js` (`FLOATS`), `js/enter.js` (`ENTER`), `css/story.css`
- Test: `tests/browser.spec.mjs` (a new `describe`-style group of tests next to the Frame tests; use `withEditor` and `readForm`/the layout select)

**Interfaces:**
- Consumes: `docFrames`, `DOCS_AREA`, `DOCS_CAPTION`, `DOCS_MAX` from `js/docs.js`.
- Produces: `renderStory` accepts `report.layout === 'docs'` and `report.photoUrls`; the story gets `data-layout="frame"` and `data-docs="true"`; `.doc-photos` is a direct child of `#story`, placed after the decor and before `.hero`'s siblings that must stay on top (info chips, brand stickers, bar, date tile, logos), containing one `.doc-photo[data-float="doc1"|"doc2"|"doc3"]` per photo (each with one `<img>` filling it, `object-fit: cover`, and an inline `transform: rotate(<rot>deg)` for the static tilt, never the CSS `rotate` property, which `js/motion.js` owns) and, when `report.caption` is not empty, one `.doc-caption` strip placed at `DOCS_CAPTION`. `buildDocPhotos(urls: string[], caption: string): HTMLElement` is the builder (not exported unless a test needs it).

- [ ] **Step 1: Write failing browser tests**: (a) selecting layout `docs` with photos set through `window`-free means (use the form's `photos` input from Task 3 only in Task 3's tests; here call `renderStory` directly through `page.evaluate(async () => (await import('/js/render.js')).renderStory(...))` into `#story` with `photoUrls` of 1, 2 and 3 small data URLs) gives that many `.doc-photo` elements, each inside the canvas and not overlapping another by more than the tilt allows; the lime tag text is `DOKUMENTASI` and fits inside x 0..1080 (measure with `getBoundingClientRect` against the story rect); (b) with `photoUrls: []` there are three frames showing the placeholder picture (Review Focus 1); (c) the frames do not overlap the info chips when `location`, `time` and `dayNo` are all set, nor the caption strip; the caption strip is absent for an empty caption and ellipsizes (2 lines max) for a 400-character caption; (d) the other four layouts render exactly as before: the existing suite is the check, plus assert `.doc-photos` is absent for `frame`; (e) `data-float` ids `doc1..3` exist so `floatAt` moves them (assert `FLOATS` has the keys) and reduced motion leaves them at rest.
- [ ] **Step 2: Run** `node --test --test-name-pattern="docs layout" tests/browser.spec.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement**: add `'docs'` to `LAYOUTS`; in `renderStory` route `docs` to `renderFrame(root, report, true)` (set `dataset.layout = 'frame'` and `dataset.docs = 'true'`; remove `dataset.docs` for every other layout); `buildBg` renders no `<img>` for docs (an empty `.bg`); `renderFrame` takes `docs = false`, writes `DOKUMENTASI` into `.tag-lime` when `docs` and shrinks its font only if it would pass x 1040 at the header scale, and appends `buildDocPhotos(...)` after `buildDecor(...)`. Placeholder rule: no URLs means three placeholder frames. Add `doc1`, `doc2`, `doc3` to `FLOATS` (amplitudes in the same range as `tile`, different periods and phases) and to `ENTER` as `glide` entries with staggered delays 1.10, 1.22, 1.34 (the pull and scale of `chips`). CSS: `.doc-photo` is a pale glass frame (about 14 px padding, thin white edge, a soft 3D shadow, 36 px radius, no `backdrop-filter`) with the image radius 24 px; `.doc-caption` is a pale glass strip (no `backdrop-filter`: use a translucent fill) with `line-clamp: 2`, `overflow-wrap: anywhere`.
- [ ] **Step 4: Run** the same command, then `node --test tests/browser.spec.mjs` for the whole file. Expected: PASS, no regression.
- [ ] **Step 5: Look at it**: screenshot the story for 1, 2 and 3 photos (use the existing `tests/out/zoom.mjs` approach) and check the sticker, frames, chips and caption for collisions before committing.
- [ ] **Step 6: Commit** the touched files by path.

### Task 3: Editor wiring (upload, state, messages)

**Files:**
- Modify: `index.html` (a second file input), `js/app.js` (`readForm`, wiring), `css/app.css` if the hint needs it
- Test: `tests/browser.spec.mjs`

**Interfaces:**
- Consumes: `report.photoUrls` from Task 2.
- Produces: `readForm(form, photoUrl, video = null, photoUrls = [])` returns `photoUrls` (a copy, at most 3) on the report; the existing three-argument calls keep working. `index.html` gains `<label class="ed-field" id="photos-field" hidden><span>Photos (1 to 3)</span><input type="file" name="photos" accept="image/*" multiple></label>`; the layout select gains `<option value="docs">Documentation (1 to 3 photos)</option>` after Frame; the existing photo label gets `id="photo-field"`.

- [ ] **Step 1: Write failing tests**: choosing `docs` hides `#photo-field` and shows `#photos-field` (and the reverse for other layouts); setting three image files on `photos` renders three `.doc-photo` whose `img` sources are `blob:` URLs; four files render three and show the notice `Only the first 3 photos are used.` (Review Focus 2); choosing new files revokes the previous object URLs (spy on `URL.revokeObjectURL`, Review Focus 4) and switching to Frame and back keeps the chosen photos while `photo`'s own state is untouched; a video file among `photos` is ignored with an error message; one undecodable file (a text file named `x.jpg`) among two good ones leaves two frames and shows `A photo could not be read and was left out. Try a JPEG or PNG.` (Review Focus 3); the Download button label stays `Download PNG` (never `overlay`) and the video button, the entrance checkbox stay hidden; `#replay-intro` is visible for `docs` as for `frame`.
- [ ] **Step 2: Run** `node --test --test-name-pattern="docs editor" tests/browser.spec.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** in `js/app.js`: a `photoUrls` array beside `photoUrl`; the `change` handler for `photos` revokes the old URLs, keeps the first 3 image files and sets the notice for the rest; the capture-phase `error` handler also handles an image inside `.doc-photo` by removing that URL from `photoUrls` (revoke it) and showing the message; `update()` toggles `#photo-field` and `#photos-field` by layout and shows the replay button for `frame` and `docs`; `readForm` passes `photoUrls`. Update the `ed-hint` text under the photo field to mention the Documentation layout.
- [ ] **Step 4: Run** the same command, then the whole spec file. Expected: PASS.
- [ ] **Step 5: Commit** by path.

### Task 4: PNG export

**Files:**
- Modify: `js/app.js` (`coverPhoto`, `buildExportCopy`)
- Test: `tests/browser.spec.mjs`

**Interfaces:**
- Produces: `coverPhoto(img, pad = 0, k = 1, box = [STORY_W, STORY_H])` where `box` is the output size in story px (the existing two- and three-argument calls keep their output). In `buildExportCopy`, for a story with `data-docs`, every `.doc-photo img` in the copy is replaced by a cover-cropped JPEG object URL sized to its frame's content box times `k` (pushed to `track.urls` so it is revoked), done before the frost layers clone the earlier children.

- [ ] **Step 1: Write failing tests**: a docs export at the standard size is 1080x1920 and at High 2160x3840 (reuse the existing PNG-size helper); with three solid-colour photos (red, green, blue, 400x600 PNGs) the exported pixels at the centre of each frame are those colours (sample a 9x9 average, tolerance 40) and the pixel under the lime tag's text area is not photo colour; the PNG holds no `.intro` and is taken at rest while the preview is mid-entrance; the sticker, bar and date tile are present (alpha 255 at the bar, same samples the Frame export test uses); Review Focus 5: three 4000x6000 JPEGs export in under 5 s and the exported image objects the page created are revoked afterwards (assert the existing leak check helper's expectations, or count `blob:` URLs created minus revoked).
- [ ] **Step 2: Run** `node --test --test-name-pattern="docs export" tests/browser.spec.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** the `box` parameter and the per-frame replacement. Use each frame's inner image box (`img.offsetWidth`, `img.offsetHeight`) as `box`.
- [ ] **Step 4: Run** the same command, then `npm test`. Expected: all tests pass (94 existing plus the new ones).
- [ ] **Step 5: Commit** by path.

### Task 5: Motion, docs, final check

**Files:**
- Modify: `README.md`, `docs/superpowers/specs/2026-12-14-documentation-layout-design.md` (a short "As built" note listing the calls the builder made: sizes, caption position, placeholder rule), `tests/enter.test.mjs` / `tests/float.test.mjs` only if a new id broke a table-wide assertion
- Test: `tests/browser.spec.mjs`

- [ ] **Step 1: Write the failing test**: with `MOTION` (reduced motion off) and layout `docs`, after the entrance the three `.doc-photo` frames drift (their `translate` changes over 1 s) while the title and bar stay still, and the entrance starts with the frames absent (opacity 0 at `t = 0`, read through `applyMotion(story, 3, 0)`).
- [ ] **Step 2: Run** it. Expected: FAIL only if Task 2 missed a `data-float`/`ENTER` id; otherwise it passes at once, and then keep it as a regression test.
- [ ] **Step 3: Update** README (new layout, how to choose 1 to 3 photos, stays PNG-only) and the spec's As-built note.
- [ ] **Step 4: Run** `npm test` once more with no edits in flight. Expected: every test passes.
- [ ] **Step 5: Commit** by path, then report to the user: what the layout looks like (with a screenshot path), that the tilt/spacing are my picks, that 2 stacked photos crop wide (about 2.5:1 each) and a side-by-side alternative exists, and the unverified items (real phones, Safari, HEIC).
