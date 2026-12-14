// The frame layout's brand cluster: "KKN Teluk Betung Selatan 2027" as a pile of die-cut stickers
// (lime KKN tag, jade ribbon, 2027 starburst, a PERIODE 1 tag, sparkles). Static SVG built from constant
// text and numbers; it takes no user input. Plain paint only, so the PNG export matches the preview.

const SVG_NS = 'http://www.w3.org/2000/svg';

/** @param {string} tag @param {Record<string, string|number>} [attrs] @param {string} [text] */
function svg(tag, attrs = {}, text) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

const JADE_DEEP = '#0B3D33';
const SPARKLE = 'M0 -1 C.12 -.3 .3 -.12 1 0 C.3 .12 .12 .3 0 1 C-.12 .3 -.3 .12 -1 0 C-.3 -.12 -.12 -.3 0 -1Z';

/** Wraps a sticker so it can float: the wrapper's transform is used by js/float.js and by nothing else. */
function floating(id, child) {
  const g = svg('g', { 'data-float': id });
  g.appendChild(child);
  return g;
}

function sparkle(x, y, size, fill = '#FFFFFF') {
  return svg('path', { d: SPARKLE, transform: `translate(${x} ${y}) scale(${size})`, fill });
}

/** Points of a star with `n` tips. */
function starburst(cx, cy, outer, inner, n) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / n - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

/**
 * Sticker pile: a big KKN tag and a 2027 starburst on top, the place name on a wide ribbon below. They tilt
 * and overlap their edges, never their lettering, so every word stays readable.
 * @returns {SVGSVGElement} 740x296, class "brand"
 */
export function buildBrand() {
  const root = /** @type {SVGSVGElement} */ (svg('svg', { class: 'brand', width: 740, height: 296, viewBox: '0 0 740 296', 'aria-hidden': 'true', focusable: 'false' }));

  const lime = svg('linearGradient', { id: 'lr-lime', x1: 0, y1: 0, x2: 0, y2: 1 });
  lime.append(svg('stop', { offset: 0, 'stop-color': '#E8FF9A' }), svg('stop', { offset: 1, 'stop-color': '#A8EC4A' }));
  const mint = svg('linearGradient', { id: 'lr-mintstar', x1: 0, y1: 0, x2: 1, y2: 1 });
  mint.append(svg('stop', { offset: 0, 'stop-color': '#FFFFFF' }), svg('stop', { offset: 1, 'stop-color': '#B9F5E4' }));
  const shadow = svg('filter', { id: 'lr-sticker-shadow', x: '-20%', y: '-20%', width: '150%', height: '160%' });
  shadow.append(svg('feDropShadow', { dx: 0, dy: 8, stdDeviation: 7, 'flood-color': '#031813', 'flood-opacity': 0.4 }));
  const defs = svg('defs');
  defs.append(lime, mint, shadow);
  root.appendChild(defs);

  // ribbon: TELUK BETUNG SELATAN, one line, large
  const ribbon = svg('g', { transform: 'rotate(1.5 360 222)', filter: 'url(#lr-sticker-shadow)' });
  ribbon.append(
    svg('path', { d: 'M14 180 H706 L678 222 L706 264 H14 L42 222 Z', fill: JADE_DEEP, stroke: '#FFFFFF', 'stroke-width': 9, 'stroke-linejoin': 'round' }),
    svg('text', { x: 360, y: 236, 'text-anchor': 'middle', 'font-family': 'Unbounded, Inter, sans-serif', 'font-weight': 800, 'font-size': 38, fill: '#FFFFFF', textLength: 580, lengthAdjust: 'spacingAndGlyphs' }, 'TELUK BETUNG SELATAN'),
  );
  // each sticker sits in a data-float wrapper (js/float.js moves it); the PERIODE tag rides with the ribbon it is tucked under
  const ribbonGroup = svg('g', { 'data-float': 'ribbon' });
  ribbonGroup.appendChild(ribbon);
  root.appendChild(ribbonGroup);

  // KKN tag
  const tag = svg('g', { transform: 'rotate(-5 190 80)', filter: 'url(#lr-sticker-shadow)' });
  tag.append(
    svg('rect', { x: 16, y: 14, width: 372, height: 138, rx: 32, fill: 'url(#lr-lime)', stroke: '#FFFFFF', 'stroke-width': 10 }),
    svg('text', { x: 202, y: 120, 'text-anchor': 'middle', 'font-family': 'Unbounded, Inter, sans-serif', 'font-weight': 900, 'font-size': 106, fill: JADE_DEEP, textLength: 300, lengthAdjust: 'spacingAndGlyphs' }, 'KKN'),
  );
  root.appendChild(floating('kkn', tag));

  // 2027 starburst
  const burst = svg('g', { transform: 'rotate(9 580 84)', filter: 'url(#lr-sticker-shadow)' });
  burst.append(
    svg('polygon', { points: starburst(580, 84, 98, 80, 14), fill: 'url(#lr-mintstar)', stroke: JADE_DEEP, 'stroke-width': 6, 'stroke-linejoin': 'round' }),
    svg('text', { x: 580, y: 102, 'text-anchor': 'middle', 'font-family': 'Unbounded, Inter, sans-serif', 'font-weight': 900, 'font-size': 50, fill: JADE_DEEP, textLength: 124, lengthAdjust: 'spacingAndGlyphs' }, '2027'),
  );
  root.appendChild(floating('burst', burst));

  // PERIODE 1: a luggage-tag card (punched hole, mint face, deep jade edge) with a big plain number,
  // tucked under the ribbon's right end, over its edge but clear of its lettering
  const period = svg('g', { transform: 'rotate(-3 576 272)', filter: 'url(#lr-sticker-shadow)' });
  period.append(
    svg('path', { d: 'M474 246 H688 a16 16 0 0 1 16 16 V282 a16 16 0 0 1 -16 16 H474 L444 272 Z', fill: 'url(#lr-mintstar)', stroke: JADE_DEEP, 'stroke-width': 5, 'stroke-linejoin': 'round' }),
    svg('circle', { cx: 474, cy: 272, r: 6.5, fill: JADE_DEEP }),
    svg('text', { x: 557, y: 282, 'text-anchor': 'middle', 'font-family': 'Unbounded, Inter, sans-serif', 'font-weight': 800, 'font-size': 26, fill: JADE_DEEP, textLength: 122, lengthAdjust: 'spacingAndGlyphs' }, 'PERIODE'),
    svg('text', { x: 654, y: 286, 'text-anchor': 'middle', 'font-family': 'Unbounded, Inter, sans-serif', 'font-weight': 900, 'font-size': 38, fill: JADE_DEEP }, '1'),
  );
  ribbonGroup.appendChild(period);

  const sparkles = svg('g', { 'data-float': 'sparkles' });
  sparkles.append(sparkle(430, 30, 20), sparkle(468, 150, 11, '#D9FF70'), sparkle(24, 282, 16), sparkle(724, 168, 18));
  root.appendChild(sparkles);
  return root;
}
