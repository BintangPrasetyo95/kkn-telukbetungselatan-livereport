# Documentation layout (1 to 3 photos)

## Intent
A Story for posting documentation of an activity: one to three photos together, in the same "holographic poster" design as the Frame layout, so a KKN member can post the photos from an activity without a separate design.

## Goals
- A new layout, "Dokumentasi", in the Layout menu. It keeps the Frame's header (chrome title, glass shapes, cloth ribbons; the script word and the lime tag change, see the correction below), the KKN stickers, the Instagram bar, the date tile and the logo pill.
- 1, 2 or 3 photos, each in a glass frame (thin white edge, soft 3D shadow), slightly turned (about 2 to 3 degrees), in the area between the header and the bar (about 1360 px tall).
- Idle floating and the entrance animation apply, each photo gliding in after the other.
- PNG export (standard and High size) at rest, same as Frame.

## Non-goals / anti-goals
- No video in this layout (the clip stays Frame only), no per-photo cropping controls, no more than 3 photos.
- It must not change how Frame, Photo story, Announcement and Stats look or export.

## Constraints
- Static page, no build; plain ES modules; tests with node:test + Playwright; never commit `image.png` or `temp/`.
- The upload input accepts several files for this layout only; the other layouts keep one photo.

## Approaches
1. **New layout built on the Frame's pieces** (chosen): reuse the header/footer builders, replace the full-bleed photo with a jade background and a photo group. Least new code, same look, the export and motion machinery already handle layers.
2. Extend Frame with extra photo slots: couples the single-photo/video path to a gallery and risks regressions in the video export.
3. A separate page: duplicates the editor and the export code.

## Decided
- The lime sticker says "DOKUMENTASI" here (the Title field still drives the chrome title). **Superseded** after the first review by the user: documentation is not a live report, so the layout has no "Live", no lime tag and no red live dot; see "Correction" under As built.
- Arrangement: 1 photo = one large frame; 2 = two stacked; 3 = one large on top, two side by side below.
- Photos are cover-cropped. The caption sits in a glass strip under the photos.
- Photos stay on the device (object URLs), like the single photo.

## Left to the builder
Exact frame sizes, rotations, spacing, the glass strip's look, how the layers are cut for the export, and the test fixtures.

## As built
The calls made while building it (numbers are story px on the 1080x1920 canvas; `js/docs.js` is their one source).

- **How it is drawn.** `renderStory` renders `docs` through `renderFrame` with `root.dataset.layout = 'frame'` and `root.dataset.docs = 'true'`, so every `#story[data-layout="frame"]` rule (jade background, date tile, logo pill, entrance veil) and the Frame's export path keep working unchanged. The full-bleed photo is replaced by a `.doc-photos` group, drawn under the hero and every sticker. The header's script word is `Dokumentasi` (120 px, in place of "Live"); see Correction.
- **Frame sizes** (the unrotated box, including a 14 px padding and a 2 px white edge; the photo is cover-cropped inside it). The frames share `DOCS_AREA` (x 60, y 350, 960 x 800), inset by what the largest tilt sticks out (16 px sideways, 19 px up and down), so they sit in x 76 to 1004 and y 369 to 1131. One photo: 928 x 762. Two photos: two 928 x 350 stacked. Three photos: a 928 x 360 frame over two 443 x 349 frames side by side. Two stacked photos are about 2.65:1 each, so they crop wide; a side-by-side arrangement is the alternative. This is less than the Goal's "about 1360 px tall" between header and bar: the frames sit in y 350 to 1131 inside an 800 px `DOCS_AREA`, the caption strip in y 1164 to 1244, and the KKN sticker pile, the info chips, the logo pill and the date tile keep y 1260 to 1920, so the photos get the middle of the canvas, not all of the space between the header and the bar.
- **Tilts** (degrees, by frame index, alternating so neighbours lean opposite ways): -2.0, 2.2, -1.8. The tilt is an inline `transform: rotate(..deg)` on each frame; js/motion.js floats it with the CSS `translate`/`rotate`/`scale` properties, which stack on top.
- **Why the gaps are as wide as they are.** A tilted frame's edge swings up or down at its ends by `width / 2 * sin(tilt)`, which for a 928 px frame at 2 degrees is 16 to 18 px, so a plain 24 px gap would close at one end. Every gap is therefore 24 px (the least clear space) plus 4 px of slack plus the swing of both neighbours: 62 px between the two stacked frames, 53 px between the wide frame and the lower pair (three photos), and 41 px between the lower pair. The frames' idle floating can narrow a gap by at most 12 px more (`ay` of two neighbours), which still leaves them apart. `tests/docs.test.mjs` and the browser tests check the rotated corners, not only the boxes.
- **Caption strip.** A glass strip at x 60, y 1164, 960 x 80 (under `DOCS_AREA`, above the info chips, inside the safe zone). `.doc-caption-text` is clamped to 2 lines (`-webkit-line-clamp: 2`, 26 px on a 32 px line), so a long caption is cut with an ellipsis and never grows the strip; no caption, no strip. It has its own entrance (`ENTER.docCaption`, a fade from 1.45 s for 0.8 s) so it arrives with the frames (which glide in at 1.10, 1.22 and 1.34 s, `ENTER.doc1..3`) instead of showing alone over the veil, and `restMotion` puts it at rest for the PNG.
- **Placeholder rule.** With no photo the layout shows three placeholder frames (the grey `assets/placeholder.png`), never an empty canvas. Photos beyond three are dropped (the editor says so); a photo the browser cannot decode is left out and the rest stay.
- **Export.** `runExport` computes `overlay` as "a clip is in the Frame's input and the layout is `frame` and not `docs`", so a clip chosen in Frame cannot turn a Dokumentasi export into a transparent overlay. `buildExportCopy` crops each frame's photo once to its own box with the same cover maths as `object-fit: cover` (`coverPhoto` takes a box) and swaps in a JPEG, so the copy never carries up to three full-size photos; this runs before the frost layers clone earlier children. The PNG is taken at rest at the standard and High sizes.
- **Messages and inputs.** The photo input is `name="photos"`, `multiple`, images only, and is shown only for this layout (the single photo input is hidden there); each input keeps its own files and object URLs when the layout is switched, and replacing the photos revokes the old URLs. A video that gets into the photos input is not used and the message says: "Videos are not used in this layout. Choose photos (JPEG or PNG)." More than three files: "Only the first 3 photos are used." A photo that fails to decode is dropped from the frames (its URL revoked) with "A photo could not be read and was left out. Try a JPEG or PNG."; the file input still lists the file, because the browser cannot remove one file from a multiple selection.
- **Not verified.** Real phones, Safari/WebKit and HEIC photos were not tested; the checks ran in Chromium only.
- **Correction (after review).** "A documentation format is not a live report." The first build kept the Frame's "Live" script, a lime tag and the red live dot, and the entrance said "Live REPORT". Now the header's script word is `Dokumentasi` (`hero.js` takes `{word, size}`, 120 px; the Frame still says `Live` at 150), there is no `.tag-lime` (so no live dot), and the entrance (`buildIntro(docs)`) is the one script word `Dokumentasi`, centred at scale 1.1, with no `.intro-tag` piece. The lime sticker, its font-shrink rule and the `tagFontSize` guard were removed. The word is not the Frame's plain white script: `scriptWord(word, size, {mode:'docs'})` in `js/hero.js` draws a lime gradient face (`#F8FFC8` to `#DDFF6B` to `#9FDC3A`), a 7 px white die-cut edge and a nine-step jade extrusion (the title's depth), with a lime glow; the entrance uses the same function at 150 px.
