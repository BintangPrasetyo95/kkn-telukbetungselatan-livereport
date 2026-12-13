// Static decoration for the frame layout: just the microphone behind the LIVE sticker. The sparkles,
// dot grids, swirls and sound wave were removed on purpose: they read as generic filler. Built with
// createElementNS from static values only; it takes no user input and carries no text.

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * @param {string} tag
 * @param {Record<string, string|number>} [attrs]
 * @param {Element[]} [children]
 * @returns {SVGElement}
 */
function node(tag, attrs = {}, children = []) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  for (const c of children) n.appendChild(c);
  return n;
}

/** Vintage microphone, tilted, peeking out behind the LIVE sticker. */
function mic() {
  const stroke = { fill: 'none', stroke: '#fff', 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-opacity': 0.9 };
  const g = node('g', { transform: 'translate(60 86) rotate(-24)' });
  g.appendChild(node('rect', { x: -34, y: -74, width: 68, height: 112, rx: 34, ...stroke, fill: '#fff', 'fill-opacity': 0.16 }));
  for (const y of [-44, -22, 0]) g.appendChild(node('path', { d: `M-34 ${y} H34`, ...stroke, 'stroke-width': 2.2, 'stroke-opacity': 0.55 }));
  g.appendChild(node('path', { d: 'M0 -74 V38', ...stroke, 'stroke-width': 2.2, 'stroke-opacity': 0.55 }));
  g.appendChild(node('path', { d: 'M-48 10 C-48 66 48 66 48 10', ...stroke }));
  g.appendChild(node('path', { d: 'M0 56 V104 M-22 104 H22', ...stroke }));
  return g;
}

/** @returns {SVGSVGElement} 1080x1920 decor layer: no pointer events, hidden from assistive tech */
export function buildDecor() {
  const svg = /** @type {SVGSVGElement} */ (node('svg', {
    viewBox: '0 0 1080 1920', width: 1080, height: 1920, class: 'decor', 'aria-hidden': 'true', focusable: 'false',
  }));
  svg.style.pointerEvents = 'none';
  svg.append(mic());
  return svg;
}
