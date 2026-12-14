# KKN Live Report Story Template: Design

Date: 2026-12-13. Status: approved by the user ("proceed") on the design as stated in chat.

## Intent
A reusable Instagram Story (1080x1920, 9:16) template for "live report" posts from KKN in Kecamatan Teluk Betung Selatan, 2027. Followers should feel they are at the program as it happens. A report should take about a minute to make.

## Goals
- One static web page that works on phone and laptop: fill fields, add a photo, tap Download PNG (1080x1920).
- Apple-style glassmorphism in jade, with modern type.
- All text stays inside Instagram's safe zone (about 250px top, 340px bottom kept clear).
- Defaults prefilled (LIVE pill, "KKN TBS 2027", date) so only the report-specific fields need typing.

## Non-goals / anti-goals
- No backend, accounts, or posting to Instagram.
- Not a general design editor. Fixed layouts, a few fields.
- Must not look like a generic dark-mode "AI" glass UI. Glass has to sit on a real photo or a jade gradient, and stay legible.

## Layouts (user can switch)
1. **Photo story** (default): full-bleed photo with jade tint at the edges. "LIVE" pill and "KKN TBS 2027" at the top. A frosted glass card holds the program label, title, a two-line caption, and info chips (location, time, "Hari ke-N").
2. **Announcement**: jade gradient background with large text on glass.
3. **Stats**: three or four glass tiles with big numbers, e.g. participants or sessions.

## Visual language
- Jade ramp from deep `#0B3D33` to bright `#2FD6A4`, with a pale mint highlight.
- Glass: backdrop blur and saturation, 1px translucent white edge, soft inner highlight, large corner radius.
- Type: Inter, falling back to the system SF stack. Heavy title, light caption, tabular numerals for stats.
- Stories are 1080x1920, so type is sized for a phone held at arm's length.

## Approaches considered
| Approach | Trade-off |
|---|---|
| **Single-file HTML/CSS/JS + html-to-image export (chosen)** | Zero setup, works offline on a phone, easy to edit. Real CSS blur is rendered in the exported PNG. |
| Canva or Figma template | Familiar UI, but glassmorphism is limited and fields aren't reusable. |
| Remotion or video | Only needed for animated stories. Overkill for a static template, and could be added later. |

## Calls I made (not the user's)
- Plain HTML, CSS and JS, with the export library vendored locally so it works offline.
- Inter loaded from a local file, falling back to system fonts.
- English UI labels and Indonesian default sample copy.
- Photos stay in the browser. Nothing is uploaded.

## Left to the builder
- The exact export library and a Safari/iOS-safe way to save the image.
- Final copy for the sample content.
- Tuning the blur values so the glass looks the same in the PNG as on screen.

---

# Addendum 2026-12-13: "Frame" layout (new default)

Source: the user's reference `image.png` (a frame-style live-report overlay from another KKN: big photo window inside a solid border, LIVE/REPORT stickers with a mic top-left, logo pill top-right, sparkles / dot grids / swirl lines, sound-wave and wave at the bottom, two stacked plates bottom-right). The user asked for the same look "but with glassmorphism", in jade, for KKN TBS 2027. The reference's own logos and wording (another campus) are NOT reused.

## Intent
A fourth layout, `frame`, becomes the default. `photo`, `announcement` and `stats` stay as alternatives.

## Layout (1080x1920; text stays inside the existing safe zone y 250..1580, x 60..1020)
- `.bg`: full-bleed photo (cover), or the jade gradient when there is no photo. A decor layer (SVG) sits above it: sparkles, dot grids, thin swirl outlines in the top band, and a mint sound-wave strip plus a soft wave shape in the bottom band. Decoration may sit in the Instagram UI zones; text may not.
- Frame = four frosted jade glass bands (`.glass.band`: top, bottom, left, right) around a photo window x 100..980, y 90..1695 (880x1605, measured from the reference's white area; was 900x1150). Bands: top 0..90, bottom 1695..1920, left 0..100, right 980..1080. The window shows the photo crisp. The bands show it blurred and jade-tinted. Square window corners, as in the reference.
- Top-left (y >= 262): two tilted glass stickers "LIVE" over "REPORT" with a small mic icon, overlapping the window's top-left corner.
- Top-right (y >= 270): a glass pill with two round logo chips. Logos are baked in from `assets/logos/logo-1.png` and `logo-2.png` (the user's own files, supplied 2026-12-13). Replacing those two files replaces the logos. No upload UI.
- Inside the window bottom: one glass strip with the program eyebrow and date, the title (2 lines max), the caption (2 lines max) and small chips for time and "Hari ke-N". Omitted entirely when all of those are empty.
- Bottom-right plates, right edge x=1020, y <= 1580: plate 1 (strong glass) = constant `KKN TBS 2027`; plate 2 (light glass) = location, single line with ellipsis, omitted when empty.

## Constraints
- Every glass element is a `.glass`, `.pill` or `.tag` element so the existing export frost mechanism covers it. The exported PNG must keep the blur, and the band/window contrast, as in the preview.
- Decor is static inline SVG built with createElementNS from static strings. User text still goes in via textContent only.
- Logo images are same-origin, so export can inline them.
- No new form fields. The dropdown gets "Frame" as the first, default option.

## Known risk
The supplied logos are tiny (24x23 and 18x23 px). At roughly 100 px they will look soft. Replace `assets/logos/*.png` with files of 256 px or more for a crisp result. They have no alpha channel, so they sit inside white round chips.

## Decisions made by me (not the user's)
- Window is portrait 880x1605 so phone photos fit. Text stays in the safe zone (y 250..1580), so the stickers, logo pill, strip and both plates sit over the photo; the pill and the plates straddle the window's right edge.
- Plate 1 is the fixed group name (as in the reference); the report title lives in the photo strip.

## Implementation notes (Task 4 review, 2026-12-13)
- The LIVE/REPORT stickers are flat-tinted, not blurred, and are not `.glass`: the export frost box is axis-aligned and cannot follow their rotation. Preview and export match.
- `.strip` is omitted when title, caption, time, day and date are all empty, even if the program label is set (the program label alone shows nowhere in `frame`).

- Asset placement (frame) follows the reference, measured on 1080x1920: mic and LIVE sticker top-left (LIVE x66 y44, REPORT x60 y166), logo pill flush to the right edge at y32 (right end square, bleeds off canvas), plate 1 y1644..1776 right edge x960 (straddles the window bottom at y1695), plate 2 y1782..1868 right edge x1020 on the bottom band, left dot grid x62 y326, right dot grid y1376, sound-wave bars bottom left. This deliberately puts the stickers and plates outside the Instagram safe zone (y 250..1580), which still binds the info strip and the other three layouts; stickers/plates are limited to x 40..1040.

- Update (after the "too slop" review): the generic decoration (sparkles, dot grids, swirls, sound-wave bars, wave shape) was removed; only the mic stays. Plates are now a footer on the bottom band, both right-aligned to the info card edge (x=960), not straddling the window border. This supersedes the plate and decor positions in the placement note above.

- Update (typography and grid review): the info card is now a sheet flush with the window (x 100..980, bottom y 1695, top corners rounded), so every edge sits on the frame's grid; the strip text may run down to y 1670 (Instagram's own 250 px bottom margin). "KKN TBS 2027" and the location are type only (no boxes), left-aligned to the sheet's text edge (x 148) on the bottom band. Display type is Bricolage Grotesque (variable, `fonts/bricolage-latin.woff2`, from `@fontsource-variable/bricolage-grotesque`) for the stickers, program label, title and wordmark; Inter stays for body text and chips. The program label is sentence case with a live dot instead of tracked caps. This supersedes the plate positions above.

- Update (playfulness review): the reference's fun is back, in jade: sparkles, two dot grids and the swirl on the bands, a bigger mic peeking out from behind LIVE, and the sound-wave bars with a soft wave across the bottom band. The wordmark and the place move to the right (right edge x 932, the sheet's text edge) to make room for the bars. Decor never overlaps the info sheet. The grid, sheet and type decisions above stand.

- Update (holographic overhaul): the Frame layout is now a full-bleed photo in a Y2K holographic poster style (the user's second reference). Top: the script word "Live", a big lime "REPORT" sticker with a hard jade offset and a live dot (both fixed text), and the report title as a wide chrome 3D headline (SVG text: gradient fill, stacked offset copies, white stroke; wrapped to at most four lines by `js/hero.js`, the largest size that fits wins). Holographic glass rings and bars bleed off the edges (`js/decor.js`). Left, above the bottom bar: detail stickers (program, location, time, day) and the KKN / 2027 / TELUK BETUNG SELATAN sticker pile (`js/brand.js`, constant text, readable: lettering never overlaps). Bottom: a solid pale jade bar with the Instagram account (new `instagram` field, default `@kkn.unilatelukbetung_2027`; a pasted profile URL is reduced to the handle; no follow-line text). Right: the logo pill on the edge above a frosted date tile (new `date` field, `YYYY-MM-DD`; weekday over stacked DD / MM / YY). The caption has no slot in Frame (the other layouts keep it). Only the date tile and logo pill use backdrop blur; everything else is plain paint, so the PNG matches the preview. No `background-clip:text` or blend modes (unreliable in the export library).
- Safe zone exception: as in the reference, the title (top) and the bottom bar sit outside Instagram's top/bottom 250 px margins, so Instagram's own chrome can cover part of them. Other layouts still keep text in y 250..1580.
- New fonts: Unbounded (`fonts/unbounded-latin.woff2`, wide headline, stickers, numerals) and Kaushan Script (`fonts/kaushan-script-latin.woff2`, the "Live" word). Palette: jade, mint and cyan with lime accents, a touch of lilac and a red live dot. The previous banded-window Frame design is in git history (f9f8e96).

- Update (space budget): the photo keeps the middle of the canvas. Top block y 0..520: the title is capped at 170 px of lines (sizes 36..180, up to four lines) and the 3D shapes live in a fixed 540 px zone, faded out at its lower edge (SVG mask) instead of following the title height. Bottom block from about y 1320: the detail chips take at most two rows (program and location share the first, time and day the second, long text ends in an ellipsis), then the 296 px sticker pile (y 1390..1686, clear of the bar; it carries the fixed "PERIODE 1" pill under the ribbon) and the Instagram bar (y 1730..1920). The photo is clear from about y 520 to 1250 (about 38% of the height; more with fewer chips) whatever the title length or chip count.

- Update (smaller top): the top block is compact so the photo shows more. The title block ends by y 420 (title lines start at y 215, capped at 140 px of lines, sizes 28..140; `lineSize(n, count)` also caps the size by the height left for `count` lines), "Live" is 150 px, the REPORT sticker is 58 px, the 3D shapes fade out at y 420 (`TOP_ZONE`), and the top jade gradient fades out by about y 520. Supersedes the y 520 figures in the space-budget note.

- Update (calendar tile): the date is now a calendar page instead of stacked numerals: a deep jade header with the month and year (lime type, Indonesian month abbreviation), a big day number, and the weekday in a pill, on an iridescent mint/cyan/lime face (the 3D shapes' colors). It is a sticker (white edge, one hard jade offset, two solid binding rings), plain paint with no blur, 190x250 at x 802, y 1580..1830, so it rises out of the bar. `dateParts` also returns `weekdayLong`, `month` and `year`. Only the logo pill still uses backdrop blur.

- Update (3D calendar): the date tile is drawn by three.js as an organic-fluid object (melted-hourglass outline, a thick glass/resin frame with micro bubbles, a matte inset plate with wavy colour blocks, a twisted champagne-gold ring, two sprigs with berries, a gel droplet, a puffy cream day number and a deep-teal weekday pill), seen from a slight three-quarter angle. `js/calendar3d.js` renders it once per date into a 340x400 PNG data URL that sits centred on the 190x250 layout tile as an `<img>`; the date text is painted into the plate's texture and the HTML text stays above it, invisible. three.js 0.187.0 is loaded from the CDN through the import map in `index.html` with a dynamic `import()` inside try/catch, so an unreachable CDN or missing WebGL leaves the flat calendar (the previous design) and the editor unaffected. The export waits (max 5 s) for a render in flight. This needs internet the first time the page is opened. Tests answer the CDN from `node_modules/three` (`tests/three-route.mjs`), so they run offline.

- Update (75% scale): every part of the frame layout is drawn at 0.75 (`--k` in `css/story.css`, `K` in `js/decor.js`) so the photo shows more. Each part is anchored to its edge with `transform: scale(var(--k))`: the title block to the top-left, the stickers, chips and bar to the bottom-left, the date tile to the bottom-right corner of its box, the logo pill to the right edge. Now: title block y 0..315, the top shapes fade out at y 315 (they keep their spread across the full width, only their size shrinks), bar y 1777..1920, stickers y 1515..1737, chips end at y 1507, logo pill from y 1506, date tile y 1665..1852. The photo is clear from about y 315 to y 1450-1510 (before: 420 to 1250). Chip text is now about 20px and the day number about 66px on the 1080px canvas. To change the scale, change `--k` and `K` together (and the tests' `K`).

- Update (75% only on top): on request the bottom keeps its original size. Only the top block (title, REPORT tag, the shapes behind them) is drawn at 0.75 (`--k`/`K`), so it ends at y 315 and the top shapes fade out there. The sticker pile (y 1390..1686), the chips (end at y 1380), the bar (y 1730..1920), the date tile (y 1580..1830) and the logo pill (from y 1390) are back at full size. The photo is clear from about y 315 to y 1250-1390. The numbers in the "75% scale" note above apply to the top block only.

- Update (video): the Frame layout can sit on a video. The "Photo or video" field takes a clip, which plays (muted, looping) behind the template as one `<video>` element that is re-appended on every render, so typing does not restart it. With a clip loaded the PNG button becomes "Download overlay PNG" (the template alone on a transparent 1080x1920 canvas: no photo, no frost layers, no fill) and a "Download video" button appears. `js/videoexport.js` plays the clip in a hidden element and, for each video frame, draws on a 1080x1920 canvas: the frame (cropped like cover), a blurred copy of the area under the logo pill (sampled at 1/8 size and scaled back, which every browser can do), then the overlay PNG. The canvas is recorded with `MediaRecorder` at 30 fps and 8 Mbps; the clip's sound goes through WebAudio (`createMediaElementSource` into a `MediaStreamDestination`) so it is in the file. The format is MP4 (H.264 + AAC) when the browser can record it, otherwise WebM. Limits: real time (a 30 s clip takes 30 s to export), the tab must stay in front, clips are cut at 60 s (the Instagram Story limit), and WebM may not be accepted by Instagram. Cancel stops a recording. Other layouts ignore the clip. Update (fast path and export log): `js/videoconvert.js` makes the video with WebCodecs through Mediabunny (`vendor/mediabunny/mediabunny.min.mjs`, MPL-2.0 with its LICENSE, loaded by a dynamic import on the first video export). Mediabunny reads the clip's `File` (kept in `videoFile`), decodes each frame (rotation baked in, `fit: 'cover'` to 1080x1920 at 30 fps) and calls our `process` hook, which draws the frame through the same `createCompositor` the real-time path uses (exported from `videoexport.js`, so the two cannot drift) with the frame's own timestamp driving `floatAt`; the encoder gets H.264 (VP9/VP8 WebM when AVC cannot be encoded) at 12 Mbps into an MP4 with `fastStart: 'in-memory'`, via `canEncodeVideo` checks. Sound: AAC is copied; otherwise re-encoded to AAC when `canEncodeAudio('aac')` says the browser can, else the video is made without sound and says so. Longer than 60 s is trimmed. `runVideoExport` tries this first when WebCodecs exists and falls back to `recordVideo` (the real-time path, kept) if it throws (`Unsupported`, a stall of 20 s without a frame, or any error); a user cancel maps to `conversion.cancel()`. The real-time path was also hardened: every frame is drawn inside try/catch (a draw error now ends the export with its message instead of freezing the percentage), a watchdog nudges `play()` after 2.5 s without clip progress and gives up after 6 s with the clip time, `paused`, `readyState`, `networkState` and tab visibility, and `waiting/stalled/pause/playing/suspend/visibilitychange` events are logged. `js/diag.js` is the log: a collapsible "Export log" panel (`#diag`) with timestamped lines from both paths and from the PNG export (fonts, logos, 3D calendar wait, each layer's size and time, clip codec/size/rotation/audio, chosen path and reason, frames per second, failures); it opens itself on a failure and has a Copy log button. Measured in headless Chromium (software H.264): ~12-17 fps, about 0.5x real time for 1080x1920; hardware encoders on real devices are expected to be faster but this was not measured.

**Update: orange cloth and idle floating.** Three long strips of orange cloth (the look of the user's Ribbon Strip Generator: a 3D-lifted centre line, a turning width vector, depth-sorted shaded quads, `#e8891a` face and `#c4691a` back) run behind the green glass shapes: two through the top block and one along the lower part, each entering and leaving through a different canvas edge. The assets then float. `js/float.js` holds one table (selector id, amplitude, rotation, period, phase) and the pure function `floatAt(id, t)`; the preview applies it from one rAF loop (HTML elements through the CSS `translate`/`rotate` properties, SVG wrappers through their `transform` attribute) and the video compositor applies it with the video's own clock, so dropped frames never desync it. Steady on purpose: the title and REPORT tag, and the Instagram bar. The logo pill moves vertically only (flush to the right edge). The chips, the KKN sticker and the 2027 starburst share one vertical motion because only 7 px separate the chips from the sticker. `prefers-reduced-motion` stops the preview; the PNG and the overlay PNG are always taken at rest. For video, `exportLayers` cuts the template into about 17 transparent layers in paint order (still artwork, plus one layer per floating asset, cropped to its box with room for the swing); the fonts are computed once and passed to every `toPng`. Preparing the layers takes about 1.5 s in headless Chromium.
