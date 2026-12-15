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

/**
 * The rectangle the photo frames share (below the title block, above the caption strip). @type {Box}
 * With no caption there is no strip, so the frames take its room too: DOCS_AREA_FULL.
 */
export const DOCS_AREA = { x: 60, y: 350, w: 960, h: 966 };
/** The frames' rectangle when there is no caption: it runs down to where the caption strip ends. @type {Box} */
export const DOCS_AREA_FULL = { x: 60, y: 350, w: 960, h: 1060 };

/** The strip under the photos that holds the caption. @type {Box} */
export const DOCS_CAPTION = { x: 60, y: 1340, w: 960, h: 80 };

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
const maxRot = Math.max(...ROT.map(Math.abs));

/**
 * The frames for `count` photos inside `area`: 1 = one large; 2 = stacked; 3 = one wide on top, two side by side below.
 * Room is kept inside the area so no tilted frame leaves it (worst case: the largest tilt on the biggest frame), and
 * gaps are sized from the tilts so neighbours stay MIN_GAP apart after they turn, not only before.
 * @param {number} n 1..DOCS_MAX
 * @param {Box} area
 * @param {number} topH height of the wide top frame in the 3-photo layout
 * @returns {DocFrame[]}
 */
function arrange(n, area, topH) {
  const insetX = Math.ceil(stickOut(area.w, area.h, maxRot).x);
  const insetY = Math.ceil(stickOut(area.w, area.h, maxRot).y);
  const left = area.x + insetX;
  const top = area.y + insetY;
  const width = area.w - 2 * insetX;
  const height = area.h - 2 * insetY;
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
  const hGap = MIN_GAP + SLACK + swing(height - topH - MIN_GAP, ROT[1]) + swing(height - topH - MIN_GAP, ROT[2]);
  const lowW = (width - hGap) / 2;
  const vGap = MIN_GAP + SLACK + swing(width, ROT[0]) + swing(lowW, ROT[1]);
  const lowY = top + topH + vGap;
  const lowH = top + height - lowY;
  return [
    { x: left, y: top, w: width, h: topH, rot: ROT[0] },
    { x: left, y: lowY, w: lowW, h: lowH, rot: ROT[1] },
    { x: left + lowW + hGap, y: lowY, w: lowW, h: lowH, rot: ROT[2] },
  ];
}

/**
 * The frames for `count` photos. With a caption they fill DOCS_AREA; without one there is no strip under them and they
 * fill DOCS_AREA_FULL, so the design never leaves the caption's room empty.
 * @param {number} count clamped to 1..DOCS_MAX
 * @param {boolean} [withCaption] default true
 * @returns {DocFrame[]}
 */
export function docFrames(count, withCaption = true) {
  const n = Math.min(DOCS_MAX, Math.max(1, Math.round(count) || 1));
  return withCaption ? arrange(n, DOCS_AREA, 430) : arrange(n, DOCS_AREA_FULL, 470);
}
