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
    node('stop', { offset: 0, 'stop-color': '#0B3D33', 'stop-opacity': 0.76 }),
    node('stop', { offset: 0.65, 'stop-color': '#14806A', 'stop-opacity': 0.54 }),
    node('stop', { offset: 1, 'stop-color': '#2FD6A4', 'stop-opacity': 0.3 }),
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

/** A glossy pearl. */
function pearl(cx, cy, r) {
  return node('ellipse', { cx, cy, rx: r, ry: r * 1.08, fill: 'url(#lr-pearl)', stroke: '#fff', 'stroke-opacity': 0.7, 'stroke-width': 2 });
}

/** A glass tube along a path: a darker copy offset below is its wall, a thin white line its highlight. */
function tube(d, w, ramp = 'lr-holo-a') {
  const stroke = (stroke, width, extra = {}) => node('path', { d, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra });
  return node('g', {}, [
    stroke('url(#lr-holo-c)', w, { transform: `translate(${w * 0.16} ${w * 0.22})` }),
    stroke(`url(#${ramp})`, w),
    stroke('#fff', w * 0.12, { 'stroke-opacity': 0.6, transform: `translate(${-w * 0.14} ${-w * 0.18})` }),
  ]);
}

/** An isometric glass cube: lit top, two shaded sides. */
function cube(cx, cy, s, rot = 0) {
  const k = 0.87;
  const face = (pts, fill) => node('polygon', { points: pts.map(([x, y]) => `${Math.round(cx + x * s)},${Math.round(cy + y * s)}`).join(' '), fill: `url(#${fill})`, stroke: '#fff', 'stroke-opacity': 0.75, 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
  return node('g', { transform: `rotate(${rot} ${cx} ${cy})` }, [
    face([[-k, -0.5], [0, 0], [0, 1], [-k, 0.5]], 'lr-holo-a'),
    face([[0, 0], [k, -0.5], [k, 0.5], [0, 1]], 'lr-holo-c'),
    face([[0, -1], [k, -0.5], [0, 0], [-k, -0.5]], 'lr-holo-b'),
  ]);
}

/** A puffy four-point chrome star. */
function star(cx, cy, r, rot = 0, ramp = 'lr-holo-a') {
  const d = 'M0 -1 C.16 -.3 .3 -.16 1 0 C.3 .16 .16 .3 0 1 C-.16 .3 -.3 .16 -1 0 C-.3 -.16 -.16 -.3 0 -1Z';
  const at = `translate(${cx} ${cy}) rotate(${rot}) scale(${r})`;
  return node('g', {}, [
    node('path', { d, transform: `translate(${cx + r * 0.08} ${cy + r * 0.12}) rotate(${rot}) scale(${r})`, fill: 'url(#lr-holo-c)' }),
    node('path', { d, transform: at, fill: `url(#${ramp})`, stroke: '#fff', 'stroke-opacity': 0.8, 'stroke-width': 2.5 / r, 'stroke-linejoin': 'round' }),
  ]);
}

/** A lumpy glass blob with a glossy highlight. */
function blob(cx, cy, r, rot = 0) {
  const d = `M${-r} 0 C${-r} ${-r * 0.8} ${-r * 0.2} ${-r * 1.1} ${r * 0.4} ${-r * 0.8} C${r * 1.1} ${-r * 0.5} ${r} ${r * 0.4} ${r * 0.5} ${r * 0.8} C${r * 0.1} ${r * 1.1} ${-r * 0.9} ${r * 0.9} ${-r} 0Z`;
  return node('g', { transform: `translate(${cx} ${cy}) rotate(${rot})` }, [
    node('path', { d, transform: `translate(${r * 0.1} ${r * 0.16})`, fill: 'url(#lr-holo-c)' }),
    node('path', { d, fill: 'url(#lr-holo-b)', stroke: '#fff', 'stroke-opacity': 0.75, 'stroke-width': 2.5 }),
    node('ellipse', { cx: -r * 0.3, cy: -r * 0.38, rx: r * 0.3, ry: r * 0.14, fill: '#fff', 'fill-opacity': 0.6, transform: `rotate(-28 ${-r * 0.3} ${-r * 0.38})` }),
  ]);
}

/** A glass coin: a short cylinder with a lit top. */
function coin(cx, cy, rx, ry, thick, rot = 0) {
  return node('g', { transform: `rotate(${rot} ${cx} ${cy})` }, [
    node('ellipse', { cx, cy: cy + thick, rx, ry, fill: 'url(#lr-holo-c)' }),
    node('rect', { x: cx - rx, y: cy, width: 2 * rx, height: thick, fill: 'url(#lr-holo-c)' }),
    node('ellipse', { cx, cy, rx, ry, fill: 'url(#lr-holo-a)', stroke: '#fff', 'stroke-opacity': 0.8, 'stroke-width': 2.5 }),
    node('ellipse', { cx, cy, rx: rx * 0.6, ry: ry * 0.6, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.5, 'stroke-width': 2 }),
  ]);
}

/** A spiral spring drawn as one thick glass tube. */
function spiral(cx, cy, r, turns, w) {
  const pts = [];
  for (let a = 0; a <= turns * 2 * Math.PI; a += 0.25) {
    const k = 0.25 + (0.75 * a) / (turns * 2 * Math.PI);
    pts.push(`${pts.length ? 'L' : 'M'}${(cx + r * k * Math.cos(a)).toFixed(1)} ${(cy + r * k * Math.sin(a)).toFixed(1)}`);
  }
  return tube(pts.join(' '), w, 'lr-holo-b');
}

/** The shape makers for the scaled cluster: each is shifted sideways so its centre keeps its place after the scale. */
const shifted = Object.fromEntries(Object.entries({ cube, star, coin, blob, ring, pearl, spiral }).map(([name, make]) => [
  name,
  (cx, ...rest) => node('g', { transform: `translate(${(cx * (1 / K - 1)).toFixed(1)} 0)` }, [make(cx, ...rest)]),
]));

/**
 * The top cluster: different glass shapes (tubes, cubes, stars, blobs, coins, a spiral, a few rings and
 * pearls) piled behind the whole title block, covering about three quarters of that area.
 * @param {number} H height of that region
 */
function topCluster(H) {
  // The cluster is drawn in a space 1/K times larger and scaled down as a group, so the shapes shrink while the
  // cluster still spans the whole width: swoosh x values are widened by 1/K, each shape's centre is shifted out.
  const { cube, star, coin, blob, ring, pearl, spiral } = shifted;
  const X = (x) => Math.round(x / K);
  const y = (f) => Math.round((1 - f) * H); // positions are mirrored top-to-bottom; the shapes themselves keep their lighting
  return [
    // long swooshes cross the block
    tube(`M${X(-60)} ${y(0.26)} C${X(180)} ${y(-0.1)} ${X(340)} ${y(0.62)} ${X(580)} ${y(0.24)} S${X(920)} ${y(0.34)} ${X(1140)} ${y(0.02)}`, 56),
    tube(`M${X(-40)} ${y(0.98)} C${X(240)} ${y(0.64)} ${X(600)} ${y(1.16)} ${X(1120)} ${y(0.7)}`, 46, 'lr-holo-b'),
    // HUGE: four giant shapes, cut by the edges, that fill most of the block
    cube(40, y(0.3), 300, 8),
    star(960, y(0.34), 300, -8, 'lr-holo-b'),
    coin(330, y(1.0), 360, 130, 70, -4),
    blob(-50, y(0.9), 240, 20),
    ring(1080, y(0.9), 240, 180, -14, 76, 'lr-holo-b', 'lr-holo-c'),
    // spiral spring
    spiral(930, y(0.8), 80, 3, 16),
    // NOT huge: small confetti scattered everywhere
    cube(380, y(0.46), 34, 14), cube(760, y(0.5), 28, -12), cube(250, y(0.1), 30, 20), cube(660, y(0.97), 30, 6), cube(120, y(0.62), 36, -8), cube(900, y(0.62), 32, 16),
    star(450, y(0.93), 30, 14, 'lr-holo-b'), star(215, y(0.3), 24, 0), star(640, y(0.4), 22, 20), star(800, y(0.2), 28, -14),
    star(480, y(0.3), 18, 0), star(990, y(0.97), 22, 10), star(330, y(0.62), 26, 8), star(70, y(0.5), 30, -10), star(780, y(0.76), 22, 0),
    blob(440, y(0.78), 30, 10), blob(920, y(0.42), 28, -16), blob(190, y(0.5), 26, 24),
    pearl(446, y(0.14), 18), pearl(690, y(0.44), 14), pearl(330, y(0.4), 16), pearl(980, y(0.6), 20), pearl(120, y(0.24), 14),
    pearl(570, y(0.28), 10), pearl(860, y(0.64), 12), pearl(40, y(0.7), 16), pearl(780, y(0.98), 14), pearl(400, y(0.75), 10), pearl(620, y(0.7), 18),
  ];
}

/** Everything in the frame layout is drawn at this scale (the same value as --k in css/story.css). */
const K = 0.75;

/** Height of the title block; nothing decorative reaches below it except the faded edge. */
const TOP_ZONE = Math.round(420 * K);

/**
 * @param {number} [heroBottom] unused: the top zone has a fixed height (kept so callers need no change)
 * @returns {SVGSVGElement} 1080x1920 decor layer: no pointer events, hidden from assistive tech
 */
export function buildDecor(heroBottom = 520) {
  const svg = /** @type {SVGSVGElement} */ (node('svg', {
    viewBox: '0 0 1080 1920', width: 1080, height: 1920, class: 'decor', 'aria-hidden': 'true', focusable: 'false',
  }));
  svg.style.pointerEvents = 'none';

  // The top block is a fixed zone (y 0..TOP_ZONE) so the photo always keeps the middle of the canvas:
  // the shapes are faded out at its lower edge instead of reaching into the photo.
  const H = TOP_ZONE;
  const fadeIn = Math.round(90 * K); const fadeOut = Math.round(80 * K);
  const fade = node('mask', { id: 'lr-top-fade', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 1080, height: H + fadeOut }, [
    node('rect', { x: 0, y: 0, width: 1080, height: H + fadeOut, fill: 'url(#lr-fade)' }),
  ]);
  const fadeGrad = node('linearGradient', { id: 'lr-fade', x1: 0, y1: 0, x2: 0, y2: 1 }, [
    node('stop', { offset: 0, 'stop-color': '#fff' }),
    node('stop', { offset: (H - fadeIn) / (H + fadeOut), 'stop-color': '#fff' }),
    node('stop', { offset: 1, 'stop-color': '#000' }),
  ]);
  // the dish sits OVER the cluster and tints it deep jade, so the white title keeps its contrast
  const dishR = Math.round(H / 2);
  const dishY = H - dishR;
  const dish = node('g', {}, [
    node('ellipse', { cx: 330, cy: dishY, rx: 660, ry: dishR, fill: 'url(#lr-dish)', stroke: '#fff', 'stroke-opacity': 0.55, 'stroke-width': 2.5 }),
    node('ellipse', { cx: 330, cy: dishY, rx: 610, ry: dishR - 48, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.22, 'stroke-width': 2 }),
  ]);

  svg.append(
    defs(),
    fadeGrad,
    fade,
    node('g', { mask: 'url(#lr-top-fade)' }, [node('g', { transform: `scale(${K})` }, topCluster(H / K)), dish]),
    // bottom left: a diagonal bar (scaled about the bottom-left corner, like the sticker pile and the bar)
    node('g', { transform: `translate(0 1920) scale(${K}) translate(0 -1920)` }, [
      bar('0,1430 70,1458 262,1730 150,1730 0,1560', '70,1458 262,1730 262,1764 70,1492', '0,1430 70,1458 262,1730'),
    ]),
    // bottom right, partly behind the date tile: a ring and a pearl (scaled about the bottom-right corner)
    node('g', { transform: `translate(1080 1920) scale(${K}) translate(-1080 -1920)` }, [
      pearl(1000, 1850, 66),
      ring(1046, 1590, 96, 72, -12, 34, 'lr-holo-b', 'lr-holo-c'),
    ]),
  );
  return svg;
}
