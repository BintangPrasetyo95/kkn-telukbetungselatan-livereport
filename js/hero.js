// The frame layout's hero: a script word and the report title set as extruded chrome type.
// Built as SVG text (gradient fill, stacked offset copies for the extrusion, a blurred glow copy)
// because CSS background-clip:text and blend modes are unreliable in the PNG export.
// User text goes in with textContent only.

const SVG_NS = 'http://www.w3.org/2000/svg';

export const HERO = Object.freeze({
  x: 70,          // left edge of the title lines
  maxWidth: 940,  // widest a line may be
  top: 215,       // y of the first title line
  maxLines: 4,
  maxHeight: 140, // total height of the title lines: the hero must end by y 420 so the photo keeps the space
  maxSize: 140,
  minSize: 28,
  charWidth: 0.9, // rough advance of Unbounded 900 capitals in em; textLength corrects the difference
});

/** Greedy wrap into lines of at most `limit` characters; a word longer than a line is broken by characters. */
function greedy(words, limit) {
  const out = [];
  let cur = '';
  const push = () => { if (cur) out.push(cur); cur = ''; };
  for (let word of words) {
    while (word.length > limit) {
      push();
      out.push(word.slice(0, limit));
      word = word.slice(limit);
    }
    if (cur && (cur + ' ' + word).length > limit) push();
    cur = cur ? `${cur} ${word}` : word;
  }
  push();
  return out;
}

/** Height one line takes, and the gap after it. */
const lineHeight = (size) => size * 0.86 + 10;

/**
 * Splits a title into at most HERO.maxLines upper-case lines. Among all wraps that keep the hero at or
 * under HERO.maxHeight it picks the one whose smallest line is largest, so short titles come out huge
 * and long ones still fit. Text that cannot fit even at the smallest size is cut with an ellipsis.
 * @param {string} text
 * @returns {string[]}
 */
export function wrapTitle(text) {
  const t = String(text ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!t) return [];
  const words = t.split(' ');
  let best = null;
  for (let limit = 4; limit <= Math.min(30, t.length); limit++) {
    const lines = greedy(words, limit);
    if (lines.length > HERO.maxLines) continue;
    const sizes = lines.map((l) => lineSize(l.length, lines.length));
    const height = sizes.reduce((a, z) => a + lineHeight(z), 0);
    if (height > HERO.maxHeight) continue;
    const score = Math.min(...sizes);
    if (!best || score > best.score || (score === best.score && lines.length < best.lines.length)) best = { lines, score };
  }
  if (best) return best.lines;
  // too long: keep the first maxLines lines of a wrap at the smallest size, ending in an ellipsis
  const limit = Math.max(5, Math.floor(HERO.maxWidth / (HERO.minSize * HERO.charWidth)));
  const lines = greedy(words, limit);
  if (lines.length <= HERO.maxLines) return lines;
  const kept = lines.slice(0, HERO.maxLines);
  kept[HERO.maxLines - 1] = `${kept[HERO.maxLines - 1].slice(0, Math.max(1, limit - 1))}…`;
  return kept;
}

/**
 * Font size so a line of `n` characters spans the hero width, and `count` such lines still fit the height.
 * @param {number} n characters in the line @param {number} [count] lines in the title
 */
export function lineSize(n, count = 1) {
  const fit = Math.floor(HERO.maxWidth / (Math.max(1, n) * HERO.charWidth));
  const byHeight = Math.floor(((HERO.maxHeight / Math.max(1, count)) - 10) / 0.86);
  return Math.max(HERO.minSize, Math.min(HERO.maxSize, fit, byHeight));
}

function svg(tag, attrs = {}, text) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

function defs() {
  const d = svg('defs');
  const chrome = svg('linearGradient', { id: 'lr-chrome', x1: 0, y1: 0, x2: 0, y2: 1 });
  for (const [o, c] of [[0, '#FFFFFF'], [0.47, '#EFFFF9'], [0.5, '#B6F2DE'], [0.8, '#6FDCC0'], [1, '#43C7A6']]) {
    chrome.appendChild(svg('stop', { offset: o, 'stop-color': c }));
  }
  const glow = svg('filter', { id: 'lr-glow', x: '-20%', y: '-30%', width: '140%', height: '160%' });
  glow.appendChild(svg('feGaussianBlur', { stdDeviation: 16 }));
  d.append(chrome, glow, limeGradient('lr-word-lime'));
  return d;
}

/** The lime gradient the Documentation layout's script word is filled with (the same lime as the REPORT sticker). */
export function limeGradient(id) {
  const g = svg('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
  for (const [o, c] of [[0, '#F8FFC8'], [0.45, '#DDFF6B'], [1, '#9FDC3A']]) g.appendChild(svg('stop', { offset: o, 'stop-color': c }));
  return g;
}

/**
 * The script word as a group in the header's drawing space (rotated -7 degrees about (70,185)).
 * "live" is the Frame's plain white word. "docs" is the Documentation layout's own: lime face, a white die-cut edge
 * and a stacked jade extrusion (the title's depth), so it reads as a sticker headline, not as the Live script.
 * @param {string} word a constant, never user text
 * @param {number} size font size in px
 * @param {{mode?: 'live'|'docs', glow: string, lime?: string}} ids defs ids: the blur filter, and for "docs" the lime gradient
 */
export function scriptWord(word, size, { mode = 'live', glow, lime }) {
  const g = svg('g', { transform: 'rotate(-7 70 185)', 'font-family': 'Kaushan Script, cursive', 'font-size': size });
  if (mode === 'live') {
    g.appendChild(svg('text', { x: 64, y: 185, fill: '#5FF0C4', filter: `url(#${glow})`, opacity: 0.85 }, word));
    g.appendChild(svg('text', { x: 69, y: 191, fill: '#0B3D33', 'fill-opacity': 0.45 }, word));
    g.appendChild(svg('text', { x: 64, y: 185, fill: '#FFFFFF', stroke: '#FFFFFF', 'stroke-width': 1.2 }, word));
    return g;
  }
  g.appendChild(svg('text', { x: 64, y: 185, fill: '#CFFF5A', filter: `url(#${glow})`, opacity: 0.7 }, word));
  const depth = size * 0.075;
  for (let t = 9; t >= 1; t--) {
    const o = (depth * t) / 9;
    g.appendChild(svg('text', { x: 64 + o * 0.9, y: 185 + o, fill: t > 4 ? '#0B4F41' : '#13705C', stroke: t > 4 ? '#0B4F41' : '#13705C', 'stroke-width': 7, 'stroke-linejoin': 'round' }, word));
  }
  g.appendChild(svg('text', { x: 64, y: 185, fill: `url(#${lime})`, stroke: '#FFFFFF', 'stroke-width': 7, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }, word));
  return g;
}

/**
 * @param {string} title user text
 * @param {{word?: string, size?: number}} [script] the script word above the title (a constant, never user text) and its font size
 * @returns {SVGSVGElement} 1080 wide, as tall as its lines; class "hero-title"
 */
export function buildHeroTitle(title, { word = 'Live', size: wordSize = 150 } = {}) {
  const lines = wrapTitle(title);
  const root = /** @type {SVGSVGElement} */ (svg('svg', { class: 'hero-title', width: 1080, 'aria-hidden': 'true', focusable: 'false' }));
  root.appendChild(defs());

  // script word, constant
  root.appendChild(scriptWord(word, wordSize, { mode: word === 'Live' ? 'live' : 'docs', glow: 'lr-glow', lime: 'lr-word-lime' }));

  let y = HERO.top;
  lines.forEach((line, i) => {
    const size = lineSize(line.length, lines.length);
    const width = Math.min(HERO.maxWidth, Math.round(line.length * size * HERO.charWidth));
    const baseline = Math.round(y + size * 0.74);
    const common = { x: HERO.x, y: baseline, 'font-family': 'Unbounded, Inter, sans-serif', 'font-weight': 900, 'font-size': size, textLength: width, lengthAdjust: 'spacingAndGlyphs' };
    const g = svg('g', { class: 'title-line', 'data-line': i });
    g.appendChild(svg('text', { ...common, fill: '#5FF0C4', filter: 'url(#lr-glow)', opacity: 0.8 }, line));
    const depth = size * 0.07;
    for (let t = 9; t >= 1; t--) {
      const o = (depth * t) / 9;
      g.appendChild(svg('text', { ...common, x: HERO.x + o * 0.9, y: baseline + o, fill: t > 4 ? '#0B4F41' : '#13705C' }, line));
    }
    g.appendChild(svg('text', { ...common, fill: 'url(#lr-chrome)', stroke: '#FFFFFF', 'stroke-width': Math.max(1.2, size * 0.01), 'paint-order': 'stroke' }, line));
    root.appendChild(g);
    y += lineHeight(size);
  });
  const height = Math.max(HERO.top, Math.round(y + 40));
  root.setAttribute('height', height);
  root.setAttribute('viewBox', `0 0 1080 ${height}`);
  return root;
}
