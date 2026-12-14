// The entrance animation of the Frame layout.
//
// It opens with the whole canvas covered: a field of 3D glass shapes and orange ribbons (the same kind of shapes as the
// header and footer decor, js/decor.js buildShapeField) in three depths, and a big "Live REPORT" in the middle
// (js/intro.js). Then the field spreads outward and fades, layer by layer (the nearest flies furthest), the lettering
// breaks apart and leaves, and the template glides in underneath it and settles. Idle floating (js/float.js) then takes
// over, fading in so it never jumps.
//
// Every move is a smooth ease in and out: no bounce, no overshoot, nothing starts or stops abruptly.
//
// Like floatAt, this is a plain function of time (enterAt / poseAt), so the preview (page clock) and the exported video
// (the clip's clock, through the compositor) reproduce the same motion. The PNG export is always taken at rest.
// The field and the lettering are their own components, not the header: the header just fades in.

import { floatAt } from './float.js';

/** Seconds until everything has settled and the entrance is over. */
export const ENTER_END = 2.4;
/** Seconds the idle floating takes to fade in after an asset lands (so it never jumps). */
const FLOAT_RAMP = 0.9;

/** The middle of the 1080x1920 canvas: where the field spreads from. */
const GATHER = { x: 540, y: 960 };

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, p) => a + (b - a) * p;
/** Smooth start and smooth stop (a cubic S-curve). */
const ease = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - ((-2 * p + 2) ** 3) / 2);
/** Smooth stop only (for something that appears and settles). */
const easeOut = (p) => 1 - (1 - p) ** 3;
/** Smoothstep. */
const smooth = (p) => p * p * (3 - 2 * p);

/**
 * How the template glides in. `glide` pieces start a little nearer the middle (`pull` of the way), a little smaller
 * and turned by `rot` degrees, transparent, and ease to rest. Others fade, slide or rise.
 * @type {Record<string, {kind: 'glide'|'fade'|'rise'|'slide', delay: number, dur: number, pull?: number, scale?: number, rot?: number, dx?: number, dy?: number}>}
 */
export const ENTER = {
  scrim:     { kind: 'fade',  delay: 0.55, dur: 1.0 },
  clothA:    { kind: 'glide', delay: 0.70, dur: 1.1, pull: 0.05, scale: 0.95, rot: -3 },
  clothB:    { kind: 'glide', delay: 0.75, dur: 1.1, pull: 0.05, scale: 0.95, rot: 3 },
  clothLow:  { kind: 'glide', delay: 0.80, dur: 1.1, pull: 0.08, scale: 0.9,  rot: 3 },
  giants:    { kind: 'glide', delay: 0.80, dur: 1.1, pull: 0.05, scale: 0.95, rot: 0 },
  confettiA: { kind: 'glide', delay: 0.90, dur: 1.0, pull: 0.06, scale: 0.94, rot: 0 },
  confettiB: { kind: 'glide', delay: 0.92, dur: 1.0, pull: 0.06, scale: 0.94, rot: 0 },
  confettiC: { kind: 'glide', delay: 0.96, dur: 1.0, pull: 0.06, scale: 0.94, rot: 0 },
  dish:      { kind: 'fade',  delay: 1.30, dur: 0.9 },
  ring:      { kind: 'glide', delay: 0.95, dur: 1.0, pull: 0.14, scale: 0.8,  rot: -20 },
  burst:     { kind: 'glide', delay: 1.05, dur: 0.95, pull: 0.14, scale: 0.8, rot: 18 },
  kkn:       { kind: 'glide', delay: 1.10, dur: 0.95, pull: 0.14, scale: 0.8, rot: -10 },
  ribbon:    { kind: 'glide', delay: 1.15, dur: 0.95, pull: 0.12, scale: 0.88, rot: 0 },
  chips:     { kind: 'glide', delay: 1.20, dur: 0.9,  pull: 0.1,  scale: 0.9, rot: 0 },
  sparkles:  { kind: 'glide', delay: 1.20, dur: 0.9,  pull: 0.12, scale: 0.8, rot: 0 },
  tile:      { kind: 'glide', delay: 1.28, dur: 0.9,  pull: 0.14, scale: 0.8, rot: 10 },
  doc1:      { kind: 'glide', delay: 1.10, dur: 0.9,  pull: 0.1,  scale: 0.9, rot: 0 },   // the Documentation layout's frames, one after the other
  doc2:      { kind: 'glide', delay: 1.22, dur: 0.9,  pull: 0.1,  scale: 0.9, rot: 0 },
  doc3:      { kind: 'glide', delay: 1.34, dur: 0.9,  pull: 0.1,  scale: 0.9, rot: 0 },
  docCaption: { kind: 'fade', delay: 1.45, dur: 0.8 },   // the Documentation layout's caption strip, arriving with the frames
  logos:     { kind: 'slide', delay: 1.35, dur: 0.8,  dx: 160 },
  lowdeco:   { kind: 'fade',  delay: 1.10, dur: 0.9 },
  bar:       { kind: 'rise',  delay: 1.45, dur: 0.8,  dy: 120 },
  top:       { kind: 'fade',  delay: 1.35, dur: 0.9 },
};

/** The jade veil under the template: it covers the photo or clip at the start, holds, then clears. */
const VEIL = { hold: 0.55, dur: 1.1 };
/** The veil's colours, shared by the preview (CSS) and the video (canvas): a radial wash from the middle. */
export const VEIL_COLORS = Object.freeze({ inner: '#14806A', outer: '#0B3D33' });

/** The field of shapes: three depths that spread from the middle, the nearest the furthest. */
const FIELD = {
  introFar:  { scale: 1.55, rot: 4 },
  introMid:  { scale: 2.3,  rot: -6 },
  introNear: { scale: 3.4,  rot: 8 },
};
const FIELD_OUT = { start: 0.55, dur: 1.25 };

/** The lettering that breaks apart: where each half flies. */
const SPLASH = {
  introLive:   { dx: -560, dy: -760, rot: -14 },
  introReport: { dx: 520,  dy: 700,  rot: 10 },
};
const SPLASH_IN = { start: 0.0, dur: 0.5 };     // eases in
const SPLASH_OUT = { start: 0.7, dur: 1.1 };    // breaks apart and leaves

/** Every id that has an entrance. */
export const ENTER_IDS = [...Object.keys(ENTER), ...Object.keys(SPLASH), ...Object.keys(FIELD), 'introVeil'];

/**
 * The entrance pose of a piece at time `t`, relative to its resting place.
 * @param {string} id
 * @param {number} t seconds since the entrance began
 * @param {number} cx centre of the piece at rest, canvas px
 * @param {number} cy
 * @returns {{dx: number, dy: number, rot: number, scale: number, opacity: number}}
 */
export function enterAt(id, t, cx = GATHER.x, cy = GATHER.y) {
  const rest = { dx: 0, dy: 0, rot: 0, scale: 1, opacity: 1 };
  if (id === 'introVeil') return { ...rest, opacity: 1 - smooth(clamp01((t - VEIL.hold) / VEIL.dur)) };

  const f = FIELD[id];
  if (f) {
    const p = ease(clamp01((t - FIELD_OUT.start) / FIELD_OUT.dur));   // stays at its end pose, invisible, once it is over
    const drift = 1 + 0.05 * Math.min(t, FIELD_OUT.start);   // a slow swell while it holds, so it is never frozen
    return {
      dx: 0, dy: 0, rot: f.rot * p,
      scale: drift * lerp(1, f.scale, p),
      opacity: 1 - smooth(clamp01((p - 0.3) / 0.7)),
    };
  }

  const sp = SPLASH[id];
  if (sp) {
    const pin = easeOut(clamp01((t - SPLASH_IN.start) / SPLASH_IN.dur));
    const out = ease(clamp01((t - SPLASH_OUT.start) / SPLASH_OUT.dur));
    return {
      dx: sp.dx * out, dy: sp.dy * out, rot: sp.rot * out,
      scale: lerp(0.86, 1, pin) * lerp(1, 1.35, out),
      opacity: pin * (1 - smooth(clamp01((out - 0.4) / 0.6))),
    };
  }

  const e = ENTER[id];
  if (!e || t >= e.delay + e.dur) return rest;
  const p = clamp01((t - e.delay) / e.dur);
  switch (e.kind) {
    case 'glide': {
      const k = ease(p);
      return {
        dx: lerp((GATHER.x - cx) * e.pull, 0, k), dy: lerp((GATHER.y - cy) * e.pull, 0, k),
        rot: lerp(e.rot || 0, 0, k), scale: lerp(e.scale || 1, 1, k),
        opacity: smooth(clamp01(p / 0.6)),
      };
    }
    case 'slide': return { ...rest, dx: lerp(e.dx, 0, ease(p)), opacity: smooth(clamp01(p / 0.6)) };
    case 'rise': return { ...rest, dy: lerp(e.dy, 0, ease(p)), opacity: smooth(clamp01(p / 0.6)) };
    default: return { ...rest, opacity: smooth(p) };   // fade
  }
}

/** True while piece `id` has an entrance that is not over at time `t`. */
export function entering(id, t) {
  if (id === 'introVeil') return t < VEIL.hold + VEIL.dur;
  if (id in FIELD) return t < FIELD_OUT.start + FIELD_OUT.dur;
  if (id in SPLASH) return t < SPLASH_OUT.start + SPLASH_OUT.dur;
  const e = ENTER[id];
  return Boolean(e) && t < e.delay + e.dur;
}

/** How much of the idle floating an asset has at time `t`: none until it lands, then it fades in. */
export function floatGain(id, t) {
  const e = ENTER[id];
  if (!e) return 1;
  return smooth(clamp01((t - (e.delay + e.dur)) / FLOAT_RAMP));
}

/**
 * Where a piece is at one moment: its entrance plus its idle floating.
 * @param {string} id
 * @param {number} tFloat the clock that drives the floating
 * @param {number|null} tEnter seconds since the entrance began, or null when there is no entrance (shown at rest)
 * @param {number} [cx] @param {number} [cy] rest centre of the piece
 * @returns {{dx: number, dy: number, rot: number, scale: number, opacity: number}}
 */
export function poseAt(id, tFloat, tEnter, cx, cy) {
  const f = floatAt(id, tFloat);
  if (tEnter === null || tEnter === undefined) return { dx: f.dx, dy: f.dy, rot: f.rot, scale: 1, opacity: 1 };
  const e = enterAt(id, tEnter, cx, cy);
  const g = floatGain(id, tEnter);
  return {
    dx: e.dx + (f.dx ? f.dx * g : 0),
    dy: e.dy + (f.dy ? f.dy * g : 0),
    rot: e.rot + (f.rot ? f.rot * g : 0),
    scale: e.scale,
    opacity: e.opacity,
  };
}
