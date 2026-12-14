// Idle floating for the Frame layout's assets.
//
// One source of motion for both places it is seen: the on-screen preview (a requestAnimationFrame loop that reads the
// page clock) and the exported video (the compositor reads the VIDEO's clock, so a dropped frame never desyncs it).
// Motion is a plain function of time, floatAt(id, t), so the canvas can reproduce it exactly; CSS keyframes could not
// be matched on a canvas. The PNG export always shows the assets at rest.
//
// Assets that float carry data-float="<id>". An HTML element is moved with the individual CSS `translate` and
// `rotate` properties (they compose with the element's own `transform`); an SVG <g> wrapper is moved with its
// `transform` attribute, which nothing else uses. Applying a pose to the page is js/motion.js; the entrance on top of
// this idle motion is js/enter.js.
//
// Kept steady on purpose: the title and the REPORT tag (text people read), and the Instagram bar (it is flush to
// three edges, so moving it would open gaps). The logo pill is flush to the right edge, so it only moves vertically.

/**
 * @typedef {object} FloatSpec
 * @property {number} ax sideways amplitude, px
 * @property {number} ay vertical amplitude, px
 * @property {number} rot rotation amplitude, degrees (only for compact assets: a wide one would swing its far end)
 * @property {number} period seconds for one vertical cycle
 * @property {number} phase radians, so the assets are never in step
 */

/** @type {Record<string, FloatSpec>} */
export const FLOATS = {
  // top block: the cloth drifts the most and the big glass shapes the least
  clothA:    { ax: 6, ay: 5, rot: 0,   period: 8.5, phase: 2.1 },
  clothB:    { ax: 4, ay: 6, rot: 0,   period: 7.6, phase: 4.2 },
  giants:    { ax: 3, ay: 5, rot: 0,   period: 7.0, phase: 0.0 },
  confettiA: { ax: 4, ay: 8, rot: 0,   period: 5.2, phase: 1.3 },
  confettiB: { ax: 5, ay: 7, rot: 0,   period: 6.1, phase: 3.0 },
  confettiC: { ax: 4, ay: 6, rot: 0,   period: 5.7, phase: 2.2 },   // the bright confetti over the title's dish
  // lower part
  clothLow:  { ax: 6, ay: 4, rot: 0,   period: 9.0, phase: 0.7 },
  ring:      { ax: 0, ay: 7, rot: 1.5, period: 6.4, phase: 5.0 },
  // The detail chips end at y 1380, only 7 px above the KKN sticker, and the 2027 starburst's top tip reaches up past
  // them. These three share one vertical motion (same period, phase and amplitude), so no gap ever narrows; the
  // starburst adds its own slow turn.
  chips:     { ax: 0, ay: 4, rot: 0,   period: 5.6, phase: 0.5 },
  kkn:       { ax: 0, ay: 4, rot: 0,   period: 5.6, phase: 0.5 },
  burst:     { ax: 0, ay: 4, rot: 3,   period: 5.6, phase: 0.5 },
  ribbon:    { ax: 0, ay: 3, rot: 0,   period: 6.6, phase: 3.7 },
  sparkles:  { ax: 3, ay: 6, rot: 0,   period: 4.2, phase: 0.4 },
  tile:      { ax: 0, ay: 7, rot: 1.2, period: 5.0, phase: 1.0 },
  logos:     { ax: 0, ay: 5, rot: 0,   period: 6.9, phase: 2.8 },   // flush right: vertical only
  // Documentation layout photo frames: tilted by their own transform, so no rotation here; the frames sit 24 px apart
  // (see js/docs.js), and these amplitudes can close that by at most ay + ay of two neighbours (12 px at most)
  doc1:      { ax: 3, ay: 6, rot: 0,   period: 6.3, phase: 0.9 },
  doc2:      { ax: 0, ay: 5, rot: 0,   period: 5.4, phase: 2.4 },
  doc3:      { ax: 0, ay: 6, rot: 0,   period: 7.2, phase: 4.1 },
};

/** The most any asset moves up or down; layout checks use it as their tolerance. */
export const MAX_FLOAT = Math.max(...Object.values(FLOATS).map((f) => f.ay));

const TAU = Math.PI * 2;

/**
 * Where an asset is at time `t` (seconds), relative to its resting place.
 * @param {string} id
 * @param {number} t
 * @returns {{dx: number, dy: number, rot: number}} offsets in px and degrees
 */
export function floatAt(id, t) {
  const f = FLOATS[id];
  if (!f) return { dx: 0, dy: 0, rot: 0 };
  const w = TAU / f.period;
  return {
    dx: f.ax ? f.ax * Math.sin(w * 0.83 * t + f.phase + 1.7) : 0,   // an axis with no swing is exactly 0, never -0
    dy: f.ay ? f.ay * Math.sin(w * t + f.phase) : 0,
    rot: f.rot ? f.rot * Math.sin(w * 0.7 * t + f.phase + 0.9) : 0,
  };
}
