// Frame geometry for the "Dokumentasi" layout: where 1 to 3 photo frames sit on the 1080x1920 story.
//
// The layout is the Frame's holographic design with the full-bleed photo replaced by a group of tilted glass frames.
// This file is only the numbers, a pure function of the photo count, so it is unit-tested without a browser; drawing
// the frames (and floating them) is the renderer's job. All values are story px.
//
// Frames are laid out inside DOCS_AREA with room to spare on every side for their tilt, so a rotated frame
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

// tilt per frame index, for the 1, 2 and 3 photo layouts
const ROT = [-2.0, 2.2, -1.8];

const rad = (deg) => Math.abs(deg) * Math.PI / 180;
// How far a w x h frame, turned by `rot` about its centre, sticks out past its unrotated box on each side.
const stickOut = (w, h, rot) => ({
  x: (h * Math.sin(rad(rot)) + w * (Math.cos(rad(rot)) - 1)) / 2,
  y: (w * Math.sin(rad(rot)) + h * (Math.cos(rad(rot)) - 1)) / 2,
});
// How far the end of a w wide frame's top or bottom edge moves up or down when it turns (a corner swings by this much).
const swing = (w, rot) => (w / 2) * Math.sin(rad(rot));

const MIN_GAP = 24;      // the least clear space between two frames as drawn, tilt included
const SLACK = 4;         // a little more than that, so rounding never closes the gap
const TOP_H = 360;       // height of the wide top frame in the 3-photo layout

// Room kept inside DOCS_AREA so no tilted frame leaves it (worst case: the largest tilt on the biggest frame).
const maxRot = Math.max(...ROT.map(Math.abs));
const insetX = Math.ceil(stickOut(DOCS_AREA.w, DOCS_AREA.h, maxRot).x);
const insetY = Math.ceil(stickOut(DOCS_AREA.w, DOCS_AREA.h, maxRot).y);
const left = DOCS_AREA.x + insetX;
const top = DOCS_AREA.y + insetY;
const width = DOCS_AREA.w - 2 * insetX;
const height = DOCS_AREA.h - 2 * insetY;

/**
 * The frames for `count` photos: 1 = one large; 2 = stacked; 3 = one wide on top, two side by side below.
 * Gaps are sized from the tilts so neighbours stay MIN_GAP apart after they turn, not only before.
 * @param {number} count clamped to 1..DOCS_MAX
 * @returns {DocFrame[]}
 */
export function docFrames(count) {
  const n = Math.min(DOCS_MAX, Math.max(1, Math.round(count) || 1));
  if (n === 1) return [{ x: left, y: top, w: width, h: height, rot: ROT[0] }];
  if (n === 2) {
    // at one end the upper frame's bottom edge swings down while the lower one's top edge swings up
    const gap = MIN_GAP + SLACK + swing(width, ROT[0]) + swing(width, ROT[1]);
    const h = (height - gap) / 2;
    return [
      { x: left, y: top, w: width, h, rot: ROT[0] },
      { x: left, y: top + h + gap, w: width, h, rot: ROT[1] },
    ];
  }
  // side by side: the lower frames' vertical edges swing sideways; bound their height before it is known
  const hGap = MIN_GAP + SLACK + swing(height - TOP_H - MIN_GAP, ROT[1]) + swing(height - TOP_H - MIN_GAP, ROT[2]);
  const lowW = (width - hGap) / 2;
  const vGap = MIN_GAP + SLACK + swing(width, ROT[0]) + swing(lowW, ROT[1]);
  const lowY = top + TOP_H + vGap;
  const lowH = top + height - lowY;
  return [
    { x: left, y: top, w: width, h: TOP_H, rot: ROT[0] },
    { x: left, y: lowY, w: lowW, h: lowH, rot: ROT[1] },
    { x: left + lowW + hGap, y: lowY, w: lowW, h: lowH, rot: ROT[2] },
  ];
}
