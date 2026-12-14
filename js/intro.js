// What opens the entrance animation (js/enter.js): a field of 3D shapes and ribbons covering the canvas in three depths,
// and a big "Live REPORT" (the header's script word and lime tag, in the same design at a bigger size) in the middle. It is its own component, not the header: the header keeps
// its place and just fades in; this one exists only while the entrance plays and breaks apart as it leaves (the script
// word and the tag are two pieces so they can fly off in different directions).
// Built from constants only; it takes no user input. The PNG export never contains it (the export copy drops .intro).

import { buildShapeField } from './decor.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs = {}, text) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

/** Where the lockup sits: its centre, and how much bigger than the header's it is. */
export const INTRO = Object.freeze({ cx: 540, cy: 930, scale: 1.55 });

/** The script word: the header's three layers (glow, shadow, white) in a box just around it. */
function liveWord() {
  const box = document.createElement('div');
  box.className = 'intro-live';
  box.dataset.enter = 'introLive';
  // the header's word is 150 px at (64,185); this view shows x 30..370, y 40..240 of that drawing
  const root = svg('svg', { width: 340, height: 200, viewBox: '30 40 340 200', 'aria-hidden': 'true', focusable: 'false' });
  root.style.overflow = 'visible';
  const glow = svg('filter', { id: 'lr-glow-intro', x: '-20%', y: '-30%', width: '140%', height: '160%' });
  glow.appendChild(svg('feGaussianBlur', { stdDeviation: 16 }));
  const defs = svg('defs');
  defs.appendChild(glow);
  root.appendChild(defs);
  const script = svg('g', { transform: 'rotate(-7 70 185)', 'font-family': 'Kaushan Script, cursive', 'font-size': 150 });
  script.appendChild(svg('text', { x: 64, y: 185, fill: '#5FF0C4', filter: 'url(#lr-glow-intro)', opacity: 0.85 }, 'Live'));
  script.appendChild(svg('text', { x: 69, y: 191, fill: '#0B3D33', 'fill-opacity': 0.45 }, 'Live'));
  script.appendChild(svg('text', { x: 64, y: 185, fill: '#FFFFFF', stroke: '#FFFFFF', 'stroke-width': 1.2 }, 'Live'));
  root.appendChild(script);
  box.appendChild(root);
  return box;
}

/** @returns {HTMLElement} the .intro layer: two pieces, hidden by CSS unless the entrance is playing */
export function buildIntro() {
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
  wrap.append(liveWord());
  const tag = document.createElement('div');
  tag.className = 'intro-tag';
  tag.dataset.enter = 'introReport';
  tag.textContent = 'REPORT';
  wrap.append(tag);
  return wrap;
}
