// Static decoration for the frame layout, after the reference artwork: sparkles, dot grids, swirl
// outlines, a mic and the bottom sound wave. Everything sits on the bands or behind the stickers, never
// over the info sheet. Built with createElementNS from static values only; it takes no user input.
// It is drawn over the glass bands and carries no text, so it may sit in the Instagram UI zones.

const SVG_NS = 'http://www.w3.org/2000/svg';
const MINT = '#C8F7E6';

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

/** Four-point sparkle, unit size, centred on 0,0. */
const SPARKLE = 'M0 -1 C.1 -.32 .32 -.1 1 0 C.32 .1 .1 .32 0 1 C-.1 .32 -.32 .1 -1 0 C-.32 -.1 -.1 -.32 0 -1Z';

/** @param {number} x @param {number} y @param {number} size @param {number} [opacity] */
function sparkle(x, y, size, opacity = 0.95) {
  return node('path', { d: SPARKLE, transform: `translate(${x} ${y}) scale(${size})`, fill: '#fff', 'fill-opacity': opacity });
}

/**
 * Grid of dots whose opacity fades column by column.
 * @param {number} x @param {number} y @param {number} cols @param {number} rows
 * @param {number} gap @param {number} r @param {number[]} fade one opacity per column
 */
function dots(x, y, cols, rows, gap, r, fade) {
  const g = node('g', { fill: '#fff' });
  for (let c = 0; c < cols; c++) {
    for (let row = 0; row < rows; row++) {
      g.appendChild(node('circle', { cx: x + c * gap, cy: y + row * gap, r, 'fill-opacity': fade[c] ?? fade[fade.length - 1] }));
    }
  }
  return g;
}

/** Concentric thin outlines, like the reference's swirl in the top right corner. */
function swirls() {
  const base = 'M640 40 C690 -50 830 -40 862 40 C894 120 808 176 852 238 C896 300 990 262 1012 338 C1030 404 968 446 920 486';
  const g = node('g', { fill: 'none', stroke: '#fff', 'stroke-linecap': 'round' });
  for (let i = 0; i < 5; i++) {
    g.appendChild(node('path', {
      d: base,
      transform: `translate(${i * 19} ${i * 13})`,
      'stroke-width': 2.6 - i * 0.2,
      'stroke-opacity': (0.5 - i * 0.075).toFixed(3),
    }));
  }
  return g;
}

/** Vintage microphone, tilted, peeking out behind the LIVE sticker. */
function mic() {
  const stroke = { fill: 'none', stroke: '#fff', 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-opacity': 0.9 };
  const g = node('g', { transform: 'translate(62 104) rotate(-24) scale(1.12)' });
  g.appendChild(node('rect', { x: -34, y: -74, width: 68, height: 112, rx: 34, ...stroke, fill: '#fff', 'fill-opacity': 0.16 }));
  for (const y of [-44, -22, 0]) g.appendChild(node('path', { d: `M-34 ${y} H34`, ...stroke, 'stroke-width': 2.2, 'stroke-opacity': 0.55 }));
  g.appendChild(node('path', { d: 'M0 -74 V38', ...stroke, 'stroke-width': 2.2, 'stroke-opacity': 0.55 }));
  g.appendChild(node('path', { d: 'M-48 10 C-48 66 48 66 48 10', ...stroke }));
  g.appendChild(node('path', { d: 'M0 56 V104 M-22 104 H22', ...stroke }));
  return g;
}

/** Sound-wave bars, bottom left, mint. Half heights in px, centred on one baseline. */
const BARS = [14, 30, 52, 24, 64, 90, 46, 70, 104, 58, 38, 80, 110, 66, 42, 28, 72, 96, 54, 34, 60, 84, 40, 22, 36, 18];

function waveBars() {
  const g = node('g', { fill: MINT, 'fill-opacity': 0.96 });
  BARS.forEach((h, i) => {
    g.appendChild(node('rect', { x: 4 + i * 15, y: 1812 - h * 0.75, width: 8, height: h * 1.5, rx: 4 }));
  });
  return g;
}

/** Soft wave shape across the bottom, behind the plates. */
function waveShape() {
  const g = node('g');
  g.appendChild(node('path', {
    d: 'M0 1832 C120 1802 300 1792 440 1742 C560 1706 800 1704 1080 1714 V1920 H0 Z',
    fill: 'url(#lr-wave)',
  }));
  g.appendChild(node('path', {
    d: 'M0 1832 C120 1802 300 1792 440 1742 C560 1706 800 1704 1080 1714',
    fill: 'none', stroke: '#fff', 'stroke-opacity': 0.5, 'stroke-width': 2.5,
  }));
  g.appendChild(node('path', {
    d: 'M0 1872 C220 1840 480 1850 700 1810 S960 1770 1080 1782 V1920 H0 Z',
    fill: '#fff', 'fill-opacity': 0.08,
  }));
  return g;
}

function defs() {
  const grad = node('linearGradient', { id: 'lr-wave', x1: 0, y1: 0, x2: 0, y2: 1 }, [
    node('stop', { offset: 0, 'stop-color': MINT, 'stop-opacity': 0.24 }),
    node('stop', { offset: 1, 'stop-color': '#2FD6A4', 'stop-opacity': 0.06 }),
  ]);
  return node('defs', {}, [grad]);
}

/** @returns {SVGSVGElement} 1080x1920 decor layer: no pointer events, hidden from assistive tech */
export function buildDecor() {
  const svg = /** @type {SVGSVGElement} */ (node('svg', {
    viewBox: '0 0 1080 1920', width: 1080, height: 1920, class: 'decor', 'aria-hidden': 'true', focusable: 'false',
  }));
  svg.style.pointerEvents = 'none';
  svg.append(
    defs(),
    swirls(),
    waveShape(),
    waveBars(),
    dots(20, 330, 3, 6, 30, 4.5, [0.8, 0.55, 0.3]),
    dots(1006, 1000, 3, 6, 30, 4.5, [0.3, 0.55, 0.8]),
    mic(),
    sparkle(340, 38, 34),
    sparkle(376, 84, 18, 0.9),
    sparkle(362, 8, 10, 0.75),
    sparkle(44, 560, 16, 0.9),
    sparkle(1040, 1300, 22, 0.9),
    sparkle(1012, 1356, 11, 0.75),
    sparkle(50, 1400, 15, 0.85),
    sparkle(1030, 620, 14, 0.8),
  );
  return svg;
}
