// Idle floating for the Frame layout's assets.
//
// One source of motion for both places it is seen: the on-screen preview (a requestAnimationFrame loop that reads the
// page clock) and the exported video (the compositor reads the VIDEO's clock, so a dropped frame never desyncs it).
// Motion is a plain function of time, floatAt(id, t), so the canvas can reproduce it exactly; CSS keyframes could not
// be matched on a canvas. The PNG export always shows the assets at rest.
//
// Assets that float carry data-float="<id>". An HTML element is moved with the individual CSS `translate` and
// `rotate` properties (they compose with the element's own `transform`); an SVG <g> wrapper is moved with its
// `transform` attribute, which nothing else uses.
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

const isSvgPart = (el) => typeof SVGGraphicsElement !== 'undefined' && el instanceof SVGGraphicsElement && !(el instanceof SVGSVGElement);
const pivots = new WeakMap();

/** The centre of an SVG wrapper in its parent's coordinates (cached: the wrapper's content never changes). */
function pivotOf(el) {
  let p = pivots.get(el);
  if (!p) {
    let b = { x: 0, y: 0, width: 0, height: 0 };
    try { b = el.getBBox(); } catch { /* not rendered */ }
    p = [b.x + b.width / 2, b.y + b.height / 2];
    if (b.width || b.height) pivots.set(el, p);
  }
  return p;
}

/**
 * Puts one asset at its place for time `t`.
 * @param {Element} el an element with data-float
 * @param {number} t seconds
 */
export function applyFloat(el, t) {
  const { dx, dy, rot } = floatAt(/** @type {HTMLElement} */ (el).dataset.float, t);
  if (isSvgPart(el)) {
    let turn = '';
    if (rot) { const [cx, cy] = pivotOf(el); turn = ` rotate(${rot.toFixed(3)} ${cx.toFixed(1)} ${cy.toFixed(1)})`; }
    el.setAttribute('transform', `translate(${dx.toFixed(2)} ${dy.toFixed(2)})${turn}`);
  } else {
    const style = /** @type {HTMLElement} */ (el).style;
    style.translate = `${dx.toFixed(2)}px ${dy.toFixed(2)}px`;
    style.rotate = rot ? `${rot.toFixed(3)}deg` : '';
  }
}

/** Puts every floating asset under `root` at its place for time `t`. */
export function applyFloats(root, t) {
  for (const el of root.querySelectorAll('[data-float]')) applyFloat(el, t);
}

/** Takes the motion off every floating asset under `root` (used on the copy that gets exported). */
export function restFloats(root) {
  for (const el of root.querySelectorAll('[data-float]')) {
    if (isSvgPart(el)) el.removeAttribute('transform');
    else { /** @type {HTMLElement} */ (el).style.removeProperty('translate'); /** @type {HTMLElement} */ (el).style.removeProperty('rotate'); }
  }
}

/**
 * Starts the preview loop. Nothing moves when the person asked their system for reduced motion.
 * @param {Element} root the live story
 * @returns {{now: () => void, stop: () => void}} now() re-applies the current pose (call it after a re-render, so
 *   fresh nodes do not sit at rest for a frame)
 */
export function startFloating(root) {
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm) return { now() {}, stop() {} };
  let raf = 0;
  const clock = () => performance.now() / 1000;
  const loop = () => { applyFloats(root, clock()); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  return { now: () => applyFloats(root, clock()), stop: () => cancelAnimationFrame(raf) };
}
