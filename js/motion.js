// Puts the Frame layout's moving pieces where the clock says: the idle floating (js/float.js) and, for the first couple
// of seconds, the entrance (js/enter.js). A piece is any element with data-float="<id>" (it floats) or data-enter="<id>"
// (it only arrives). The pose is a translate, a turn, a scale and an opacity:
//   - an HTML element gets the individual CSS properties translate / rotate / scale / opacity (they compose with its own
//     `transform`; a scaled piece must have a centred transform-origin, which every piece that scales has);
//   - an SVG <g> gets its `transform` attribute (the turn and the scale pivot on the group's centre) and a style opacity.
// The PNG export copy is always taken at rest (restMotion).

import { poseAt, ENTER_END } from './enter.js';

const isSvgPart = (el) => typeof SVGGraphicsElement !== 'undefined' && el instanceof SVGGraphicsElement && !(el instanceof SVGSVGElement);
const pivots = new WeakMap();
const centres = new WeakMap();

/** The id a piece moves by. */
const idOf = (el) => /** @type {HTMLElement} */ (el).dataset.float || /** @type {HTMLElement} */ (el).dataset.enter || '';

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
 * Where a piece sits at rest, in story px (the entrance gathers pieces from the middle of the canvas toward this).
 * Measured the first time the piece is posed, when it has not been moved yet; a re-render makes new nodes.
 * @param {Element} el @param {Element} root the story
 * @returns {[number, number]}
 */
function centreOf(el, root) {
  let c = centres.get(el);
  if (!c) {
    const r = el.getBoundingClientRect();
    const s = root.getBoundingClientRect();
    const k = s.width ? 1080 / s.width : 1;
    c = [(r.left + r.width / 2 - s.left) * k, (r.top + r.height / 2 - s.top) * k];
    if (r.width || r.height) centres.set(el, c);
  }
  return c;
}

/**
 * Puts one piece at a pose.
 * @param {Element} el
 * @param {{dx: number, dy: number, rot: number, scale: number, opacity: number}} pose
 */
export function applyPose(el, pose) {
  const { dx, dy, rot, scale, opacity } = pose;
  const style = /** @type {HTMLElement} */ (el).style;
  if (isSvgPart(el)) {
    let t = `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`;
    if (rot || scale !== 1) {
      const [cx, cy] = pivotOf(el);
      t += scale === 1
        ? ` rotate(${rot.toFixed(3)} ${cx.toFixed(1)} ${cy.toFixed(1)})`
        : ` translate(${cx.toFixed(1)} ${cy.toFixed(1)}) rotate(${rot.toFixed(3)}) scale(${scale.toFixed(4)}) translate(${(-cx).toFixed(1)} ${(-cy).toFixed(1)})`;
    }
    if (dx || dy || rot || scale !== 1) el.setAttribute('transform', t); else el.removeAttribute('transform');
  } else {
    style.translate = dx || dy ? `${dx.toFixed(2)}px ${dy.toFixed(2)}px` : '';
    style.rotate = rot ? `${rot.toFixed(3)}deg` : '';
    style.scale = scale !== 1 ? scale.toFixed(4) : '';
  }
  style.opacity = opacity < 1 ? opacity.toFixed(3) : '';
}

/**
 * Puts every piece under `root` where it belongs.
 * @param {Element} root the story
 * @param {number} tFloat the clock that drives the floating
 * @param {number|null} tEnter seconds since the entrance began, or null for no entrance
 */
export function applyMotion(root, tFloat, tEnter) {
  for (const el of root.querySelectorAll('[data-float], [data-enter]')) {
    const id = idOf(el);
    if (tEnter === null) { applyPose(el, poseAt(id, tFloat, null)); continue; }
    const [cx, cy] = centreOf(el, root);
    applyPose(el, poseAt(id, tFloat, tEnter, cx, cy));
  }
}

/** Takes the motion off every piece under `root` (used on the copy that gets exported). */
export function restMotion(root) {
  for (const el of root.querySelectorAll('[data-float], [data-enter]')) {
    if (isSvgPart(el)) el.removeAttribute('transform');
    const style = /** @type {HTMLElement} */ (el).style;
    for (const p of ['translate', 'rotate', 'scale', 'opacity']) style.removeProperty(p);
  }
}

/**
 * Starts the preview loop. Nothing moves, and there is no entrance, when the person asked their system for reduced motion.
 * @param {HTMLElement} root the live story
 * @returns {{now: () => void, replay: () => void, stop: () => void, play: (ready?: Promise<unknown>) => void}}
 *   now() re-applies the current pose (call it after a re-render, so fresh nodes do not sit at rest for a frame);
 *   play(ready) starts the entrance once `ready` settles (the pieces wait in their gathered pose, the lettering hidden);
 *   replay() runs it again
 */
export function startMotion(root) {
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.dataset.intro = 'done';
  if (calm) return { now() {}, replay() {}, stop() {}, play() {} };

  let raf = 0;
  /** @type {number|null} page clock (s) when the entrance began; null when none is running */
  let began = null;
  let holding = false;     // waiting for the fonts: show the gathered pose
  let token = 0;
  const clock = () => performance.now() / 1000;
  const state = () => {
    const now = clock();
    if (holding) return { now, tEnter: 0 };
    if (began === null) return { now, tEnter: null };
    const tEnter = now - began;
    if (tEnter > ENTER_END + 1) { began = null; root.dataset.intro = 'done'; return { now, tEnter: null }; }
    return { now, tEnter };
  };
  const frame = () => { const { now, tEnter } = state(); applyMotion(root, now, tEnter); };
  const loop = () => { frame(); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);

  const start = () => { holding = false; began = clock(); root.dataset.intro = 'playing'; frame(); };
  return {
    now: frame,
    stop: () => cancelAnimationFrame(raf),
    replay: () => { token++; start(); },
    play: (ready) => {
      const mine = ++token;
      holding = true;
      root.dataset.intro = 'playing';
      frame();
      // a hold never lasts longer than 1.5 s, so a font that fails to load cannot keep the page covered
      Promise.race([Promise.resolve(ready).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]).then(() => { if (mine === token) start(); });
    },
  };
}
