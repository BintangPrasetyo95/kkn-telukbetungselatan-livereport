// Holographic glass shapes for the frame layout: a jade glass dish behind the title, 3D bars and
// rings that bleed off the edges. Plain SVG gradients and strokes only (no backdrop blur, no blend
// modes) so the PNG export matches the preview. Built from static values; it takes no user input.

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

/** Hue ramps: jade, mint and cyan, shifting to lime and a touch of lilac like the reference's iridescence. */
const RAMPS = {
  'lr-holo-a': [[0, '#7FE7F0'], [0.28, '#2FD6A4'], [0.5, '#C8F560'], [0.72, '#5ED3C0'], [0.9, '#B9A7FF'], [1, '#7FE7F0']],
  'lr-holo-b': [[0, '#C8F7E6'], [0.32, '#2FD6A4'], [0.6, '#14806A'], [0.85, '#7FE7F0'], [1, '#C8F7E6']],
  'lr-holo-c': [[0, '#0B3D33'], [0.4, '#14806A'], [0.7, '#2FD6A4'], [1, '#B9F5E4']],
};

function defs() {
  const ramps = Object.entries(RAMPS).map(([id, stops]) => node('linearGradient', { id, x1: 0, y1: 0, x2: 1, y2: 1 },
    stops.map(([o, c]) => node('stop', { offset: o, 'stop-color': c }))));
  const dish = node('linearGradient', { id: 'lr-dish', x1: 0, y1: 0, x2: 1, y2: 1 }, [
    node('stop', { offset: 0, 'stop-color': '#0B3D33', 'stop-opacity': 0.62 }),
    node('stop', { offset: 0.65, 'stop-color': '#14806A', 'stop-opacity': 0.4 }),
    node('stop', { offset: 1, 'stop-color': '#2FD6A4', 'stop-opacity': 0.22 }),
  ]);
  const pearl = node('radialGradient', { id: 'lr-pearl', cx: 0.35, cy: 0.3, r: 0.8 }, [
    node('stop', { offset: 0, 'stop-color': '#FFFFFF' }),
    node('stop', { offset: 0.35, 'stop-color': '#C8F7E6' }),
    node('stop', { offset: 0.7, 'stop-color': '#2FD6A4' }),
    node('stop', { offset: 1, 'stop-color': '#B9A7FF' }),
  ]);
  return node('defs', {}, [...ramps, dish, pearl]);
}

/** A thick tilted ring: a darker copy offset downwards is its wall, the face has the iridescent ramp. */
function ring(cx, cy, rx, ry, rot, thick, face = 'lr-holo-a', wall = 'lr-holo-c') {
  const shape = (dx, dy, fill) => node('path', {
    d: `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0 Z `
      + `M${cx - rx + thick} ${cy} a${rx - thick} ${ry - thick * 1.1} 0 1 0 ${2 * (rx - thick)} 0 a${rx - thick} ${ry - thick * 1.1} 0 1 0 ${-2 * (rx - thick)} 0 Z`,
    'fill-rule': 'evenodd', fill: `url(#${fill})`, transform: `translate(${dx} ${dy})`,
  });
  const g = node('g', { transform: `rotate(${rot} ${cx} ${cy})` });
  g.append(
    shape(thick * 0.45, thick * 0.6, wall),
    shape(0, 0, face),
    node('ellipse', { cx, cy, rx, ry, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.75, 'stroke-width': 3, 'stroke-dasharray': `${rx * 1.6} ${rx * 6}`, 'stroke-linecap': 'round' }),
  );
  return g;
}

/** A glass bar: side face, front face and a highlight edge. */
function bar(front, side, edge) {
  return node('g', {}, [
    node('polygon', { points: side, fill: 'url(#lr-holo-c)', 'fill-opacity': 0.95 }),
    node('polygon', { points: front, fill: 'url(#lr-holo-a)' }),
    node('polyline', { points: edge, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.8, 'stroke-width': 3, 'stroke-linejoin': 'round' }),
  ]);
}

/**
 * @param {number} [heroBottom] y where the title ends; the glass dish behind it grows to cover it
 * @returns {SVGSVGElement} 1080x1920 decor layer: no pointer events, hidden from assistive tech
 */
export function buildDecor(heroBottom = 560) {
  const svg = /** @type {SVGSVGElement} */ (node('svg', {
    viewBox: '0 0 1080 1920', width: 1080, height: 1920, class: 'decor', 'aria-hidden': 'true', focusable: 'false',
  }));
  svg.style.pointerEvents = 'none';

  // the dish is centred on the title block and reaches a little past it
  const dishR = Math.max(300, Math.round((heroBottom + 60) / 2));
  const dishY = Math.round(heroBottom + 60 - dishR);
  const dish = node('g', {}, [
    node('ellipse', { cx: 330, cy: dishY, rx: 660, ry: dishR, fill: 'url(#lr-dish)', stroke: '#fff', 'stroke-opacity': 0.55, 'stroke-width': 2.5 }),
    node('ellipse', { cx: 330, cy: dishY, rx: 610, ry: dishR - 48, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.22, 'stroke-width': 2 }),
    node('path', { d: `M-250 ${dishY + 140} C-120 ${dishY + 330} 260 ${dishY + 370} 520 ${dishY + 280}`, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.5, 'stroke-width': 3, 'stroke-linecap': 'round' }),
  ]);

  svg.append(
    defs(),
    dish,
    // top: a ring cut by the top edge, a pearl, and a small ring tucked under the title's right end
    ring(560, 14, 150, 76, 7, 36, 'lr-holo-b', 'lr-holo-c'),
    node('ellipse', { cx: 792, cy: 62, rx: 40, ry: 44, fill: 'url(#lr-pearl)', stroke: '#fff', 'stroke-opacity': 0.7, 'stroke-width': 2 }),
    node('ellipse', { cx: 446, cy: 74, rx: 22, ry: 24, fill: 'url(#lr-pearl)', stroke: '#fff', 'stroke-opacity': 0.7, 'stroke-width': 2 }),
    // top right: a 3D bar coming in from the edge
    bar('860,110 1080,70 1080,210 910,262', '860,110 910,262 910,346 860,196', '860,110 1080,70'),
    // right edge, just below the title: a ring cut by the edge
    ring(1056, Math.min(heroBottom + 120, 900), 104, 150, 14, 42, 'lr-holo-a', 'lr-holo-c'),
    // left middle: a ring cut by the edge
    ring(30, 840, 118, 168, -16, 46),
    // bottom left: a diagonal bar
    bar('0,1430 70,1458 262,1730 150,1730 0,1560', '70,1458 262,1730 262,1764 70,1492', '0,1430 70,1458 262,1730'),
    // bottom right, partly behind the date tile: a ring and a pearl
    node('ellipse', { cx: 1000, cy: 1850, rx: 66, ry: 74, fill: 'url(#lr-pearl)', stroke: '#fff', 'stroke-opacity': 0.7, 'stroke-width': 2 }),
    ring(1046, 1590, 96, 72, -12, 34, 'lr-holo-b', 'lr-holo-c'),
  );
  return svg;
}
