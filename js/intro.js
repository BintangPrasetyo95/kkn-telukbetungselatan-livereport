// What opens the entrance animation (js/enter.js): a field of 3D shapes and ribbons covering the canvas in three depths,
// and a big "Live REPORT" (the header's script word and lime tag, in the same design at a bigger size) in the middle. It is its own component, not the header: the header keeps
// its place and just fades in; this one exists only while the entrance plays and breaks apart as it leaves (the script
// word and the tag are two pieces so they can fly off in different directions).
// Built from constants only; it takes no user input. The PNG export never contains it (the export copy drops .intro).

import { buildShapeField } from './decor.js';
import { scriptWord, limeGradient } from './hero.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs = {}, text) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

/** Where the lockup sits: its centre, and how much bigger than the header's it is. */
export const INTRO = Object.freeze({ cx: 540, cy: 930, scale: 1.55 });

/** The Documentation layout's lockup: one script word, centred (it has no lime tag), at a scale that keeps it inside the canvas. */
const DOCS_WORD = Object.freeze({ text: 'Dokumentasi', width: 840, scale: 1.1 });

/** The script word: the header's three layers (glow, shadow, white) in a box just around it. */
function liveWord(docs = false) {
  const box = document.createElement('div');
  box.className = 'intro-live';
  box.dataset.enter = 'introLive';
  const word = docs ? DOCS_WORD.text : 'Live';
  const w = docs ? DOCS_WORD.width : 340;
  if (docs) box.style.cssText = `left:${INTRO.cx - w / 2}px;width:${w}px;transform:scale(${DOCS_WORD.scale})`;
  // the header's word is 150 px at (64,185); this view shows x 30..(30+w), y 40..240 of that drawing
  const root = svg('svg', { width: w, height: 200, viewBox: `30 40 ${w} 200`, 'aria-hidden': 'true', focusable: 'false' });
  root.style.overflow = 'visible';
  const glow = svg('filter', { id: 'lr-glow-intro', x: '-20%', y: '-30%', width: '140%', height: '160%' });
  glow.appendChild(svg('feGaussianBlur', { stdDeviation: 16 }));
  const defs = svg('defs');
  defs.appendChild(glow);
  root.appendChild(defs);
  defs.appendChild(limeGradient('lr-word-lime-intro'));
  const script = scriptWord(word, 150, { mode: docs ? 'docs' : 'live', glow: 'lr-glow-intro', lime: 'lr-word-lime-intro' });
  root.appendChild(script);
  box.appendChild(root);
  return box;
}

/**
 * @param {boolean} [docs] the Documentation layout: "Dokumentasi" alone, no lime tag
 * @returns {HTMLElement} the .intro layer: the shape field and the lettering (two pieces, one in the Documentation layout), hidden by CSS unless the entrance is playing
 */
export function buildIntro(docs = false) {
  const wrap = document.createElement('div');
  wrap.className = 'intro';
  wrap.setAttribute('aria-hidden', 'true');
  const field = buildShapeField();
  for (const [depth, id, svgEl] of [['far', 'introFar', field.far], ['mid', 'introMid', field.mid], ['near', 'introNear', field.near]]) {
    const box = document.createElement('div');
    box.className = `intro-field intro-${depth}`;
    box.dataset.enter = id;
    box.appendChild(svgEl);
    wrap.append(box);
  }
  wrap.append(liveWord(docs));
  if (docs) return wrap;
  const tag = document.createElement('div');
  tag.className = 'intro-tag';
  tag.dataset.enter = 'introReport';
  tag.textContent = 'REPORT';
  wrap.append(tag);
  return wrap;
}
