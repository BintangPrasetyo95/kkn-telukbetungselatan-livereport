# Documentation layout (1 to 3 photos)

## Intent
A Story for posting documentation of an activity: one to three photos together, in the same "holographic poster" design as the Frame layout, so a KKN member can post the photos from an activity without a separate design.

## Goals
- A new layout, "Dokumentasi", in the Layout menu. It keeps the Frame's header (script "Live", lime sticker, chrome title, glass shapes, cloth ribbons), the KKN stickers, the Instagram bar, the date tile and the logo pill.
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
- The lime sticker says "DOKUMENTASI" here (the Title field still drives the chrome title).
- Arrangement: 1 photo = one large frame; 2 = two stacked; 3 = one large on top, two side by side below.
- Photos are cover-cropped. The caption sits in a glass strip under the photos.
- Photos stay on the device (object URLs), like the single photo.

## Left to the builder
Exact frame sizes, rotations, spacing, the glass strip's look, how the layers are cut for the export, and the test fixtures.
