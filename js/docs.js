// Frame geometry for the "Dokumentasi" layout: where 1 to 3 photo frames sit on the 1080x1920 story.
//
// The layout is the Frame's holographic design with the full-bleed photo replaced by a group of tilted glass frames.
// This file is only the numbers, a pure function of the photo count, so it is unit-tested without a browser; drawing
// the frames (and floating them) is the renderer's job. All values are story px.
//
// Frames are laid out inside DOCS_AREA with room to spare on every side (INSET) for their tilt, so a rotated frame
// never leaves the area. The tilts are fixed constants that alternate in sign, so neighbours lean opposite ways.

/** The most photos the layout shows. */
export const DOCS_MAX = 3;

/** @typedef {{x: number, y: number, w: number, h: number}} Box */

/** The rectangle the photo frames share (below the title block, above the caption strip). @type {Box} */
export const DOCS_AREA = { x: 60, y: 350, w: 960, h: 800 };

/** The strip under the photos that holds the caption. @type {Box} */
export const DOCS_CAPTION = { x: 60, y: 1164, w: 960, h: 80 };

/**
 * @typedef {object} DocFrame
 * @property {number} x left edge of the unrotated box
 * @property {number} y top edge of the unrotated box
 * @property {number} w width
 * @property {number} h height
 * @property {number} rot tilt in degrees, 1.8 to 2.8 in magnitude, alternating in sign
 */

const INSET = 14;   // room kept inside DOCS_AREA for a frame's tilt
const GAP = 28;     // space between neighbouring frames

const left = DOCS_AREA.x + INSET;
const top = DOCS_AREA.y + INSET;
const width = DOCS_AREA.w - 2 * INSET;    // 932
const height = DOCS_AREA.h - 2 * INSET;   // 772

// tilt per frame index, for the 1, 2 and 3 photo layouts
const ROT = [-2.2, 2.4, -2.0];

/**
 * The frames for `count` photos: 1 = one large; 2 = stacked; 3 = one wide on top, two side by side below.
 * @param {number} count clamped to 1..DOCS_MAX
 * @returns {DocFrame[]}
 */
export function docFrames(count) {
  const n = Math.min(DOCS_MAX, Math.max(1, Math.round(count) || 1));
  if (n === 1) return [{ x: left, y: top, w: width, h: height, rot: ROT[0] }];
  if (n === 2) {
    const h = (height - GAP) / 2;
    return [
      { x: left, y: top, w: width, h, rot: ROT[0] },
      { x: left, y: top + h + GAP, w: width, h, rot: ROT[1] },
    ];
  }
  const topH = 400;
  const lowY = top + topH + GAP;
  const lowH = top + height - lowY;
  const lowW = (width - GAP) / 2;
  return [
    { x: left, y: top, w: width, h: topH, rot: ROT[0] },
    { x: left, y: lowY, w: lowW, h: lowH, rot: ROT[1] },
    { x: left + lowW + GAP, y: lowY, w: lowW, h: lowH, rot: ROT[2] },
  ];
}
