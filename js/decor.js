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

/** Small seeded random generator (mulberry32): the same seed always draws the same ribbons. */
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Orange paper-ribbon colours (from the Ribbon Strip Generator): the lit face and the back of the strip.
const CLOTH_BASE = [0xE8, 0x89, 0x1A];
const CLOTH_BACK = [0xC4, 0x69, 0x1A];

const mixRgb = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const smooth01 = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
/** Shade ramp: shadow -> colour -> highlight, k in 0..1. */
function clothRamp(k, base) {
  const shadow = mixRgb(base, [42, 12, 0], 0.72);
  const high = mixRgb(base, [255, 227, 176], 0.42);
  return k < 0.55 ? mixRgb(shadow, base, k / 0.55) : mixRgb(base, high, (k - 0.55) / 0.45);
}
/** Binomial smoothing; the end points stay where they are. */
function blurSeries(arr, passes) {
  let a = arr;
  for (let p = 0; p < passes; p++) {
    const b = a.slice();
    for (let i = 1; i < a.length - 1; i++) b[i] = Array.isArray(a[i]) ? a[i].map((v, c) => (a[i - 1][c] + 2 * v + a[i + 1][c]) / 4) : (a[i - 1] + 2 * a[i] + a[i + 1]) / 4;
    a = b;
  }
  return a;
}
/** n+1 points spaced evenly along the polyline's length. */
function resample(pts, n) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1]; const out = []; let j = 0;
  for (let k = 0; k <= n; k++) {
    const d = (total * k) / n;
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const seg = cum[j + 1] - cum[j] || 1e-9; const u = Math.max(0, Math.min(1, (d - cum[j]) / seg));
    out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * u, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * u]);
  }
  return out;
}
/** A smooth curve through the control points (Catmull-Rom). */
function throughPoints(ctrl, per = 16) {
  const p = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]]; const out = [];
  for (let i = 1; i < p.length - 2; i++) {
    for (let s = 0; s < per; s++) {
      const t = s / per; const t2 = t * t; const t3 = t2 * t;
      out.push([0, 1].map((c) => 0.5 * ((2 * p[i][c]) + (-p[i - 1][c] + p[i + 1][c]) * t + (2 * p[i - 1][c] - 5 * p[i][c] + 4 * p[i + 1][c] - p[i + 2][c]) * t2 + (-p[i - 1][c] + 3 * p[i][c] - 3 * p[i + 1][c] + p[i + 2][c]) * t3)));
    }
  }
  out.push(ctrl[ctrl.length - 1]);
  return out;
}

/**
 * A long strip of orange cloth that follows the given path, drawn the way the Ribbon Strip Generator draws a
 * hand-drawn line: the path is lifted into 3D (depth follows the sideways speed, like a helix), the strip's width
 * vector turns as it goes, and the strip is cut into quads that are sorted by depth and shaded by a light. The back
 * face is the darker orange. The path may start and end off the canvas, so the cloth runs in from one edge and out
 * through another.
 * @param {number[][]} ctrl control points in canvas px (y down)
 * @param {() => number} rnd
 * @param {number} width strip width in px
 * @returns {SVGElement}
 */
function clothAlong(ctrl, rnd, width, id) {
  const TAU = Math.PI * 2; const D = Math.PI / 180;
  const N = 240;
  const u = (a, b) => a + (b - a) * rnd();
  const pitch = u(0.35, 0.8);
  const twist = u(-0.25, 0.25);
  const reach = u(70, 110); // how far the cloth swings in depth per bend
  const flat = blurSeries(resample(throughPoints(ctrl), N), 6);
  const xy = flat.map(([x, y]) => [x, -y]); // y up, as in the generator
  const len = xy.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - xy[i - 1][0], p[1] - xy[i - 1][1]) : 0), 0);
  const ds = len / N;
  let z = xy.map((p, i) => { const i0 = Math.max(0, i - 1); const i1 = Math.min(N, i + 1); return (-reach * (xy[i1][0] - xy[i0][0])) / ((i1 - i0) * ds); });
  z = blurSeries(z, 14);
  const pos = xy.map((p, i) => [p[0], p[1], z[i]]);
  const T = []; const H = []; let prevH = [1, 0, 0];
  for (let i = 0; i <= N; i++) {
    const i0 = Math.max(0, i - 1); const i1 = Math.min(N, i + 1);
    let t = [pos[i1][0] - pos[i0][0], pos[i1][1] - pos[i0][1], pos[i1][2] - pos[i0][2]];
    const tl = Math.hypot(t[0], t[1], t[2]) || 1e-9; t = [t[0] / tl, t[1] / tl, t[2] / tl]; T.push(t);
    let h = [t[2], 0, -t[0]]; const hl = Math.hypot(h[0], h[2]);
    h = hl < 0.15 ? prevH : [h[0] / hl, 0, h[2] / hl]; prevH = h; H.push(h);
  }
  const half = width / 2;
  const side = (i, sign) => {
    const phi = pitch + twist * TAU * (i / N); const cp = Math.cos(phi); const sp = Math.sin(phi);
    let w = [sp * H[i][0], cp, sp * H[i][2]];
    const d = w[0] * T[i][0] + w[1] * T[i][1] + w[2] * T[i][2]; w = [w[0] - d * T[i][0], w[1] - d * T[i][1], w[2] - d * T[i][2]];
    const wl = Math.hypot(w[0], w[1], w[2]) || 1e-9;
    return [pos[i][0] + (sign * half * w[0]) / wl, pos[i][1] + (sign * half * w[1]) / wl, pos[i][2] + (sign * half * w[2]) / wl];
  };
  const L = []; const R = [];
  for (let i = 0; i <= N; i++) { L.push(side(i, -1)); R.push(side(i, 1)); }
  const az = -35 * D; const el = 40 * D;
  const light = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
  const quads = []; const facing = []; const lit = [];
  for (let i = 0; i < N; i++) {
    const A = L[i]; const B = L[i + 1]; const C = R[i + 1]; const E = R[i];
    const a = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]; const b = [E[0] - A[0], E[1] - A[1], E[2] - A[2]];
    let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1e-9; n = [n[0] / nl, n[1] / nl, n[2] / nl];
    facing.push(n[2]);
    if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
    const lam = Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
    lit.push(Math.max(0, Math.min(1, 0.5 + (0.26 + 0.74 * lam - 0.5) * 1.1)));
    quads.push({ d: (A[2] + B[2] + C[2] + E[2]) / 4, pts: [A, B, C, E] });
  }
  const face = blurSeries(facing, 3); const shade = blurSeries(lit, 2);
  quads.forEach((q, i) => { q.c = mixRgb(clothRamp(shade[i], CLOTH_BACK), clothRamp(shade[i], CLOTH_BASE), smooth01(-0.12, 0.12, face[i])); });
  quads.sort((p, q) => p.d - q.d);
  const g = node('g', { class: 'cloth', 'data-float': id, 'data-from': ctrl[0].join(','), 'data-to': ctrl[ctrl.length - 1].join(',') });
  for (const q of quads) {
    const color = `rgb(${q.c.map((v) => Math.round(v)).join(',')})`;
    g.appendChild(node('polygon', {
      points: q.pts.map((p) => `${p[0].toFixed(1)},${(-p[1]).toFixed(1)}`).join(' '),
      fill: color, stroke: color, 'stroke-width': 0.9, 'stroke-linejoin': 'round',
    }));
  }
  return g;
}

/**
 * The three orange cloth strips, all long and all running off the canvas at both ends, each in a different
 * direction. Two travel through the top block and one along the lower part. They are drawn BEHIND the green glass
 * shapes (and the HTML text and stickers sit on top of the whole decor), so the orange only shows in the gaps.
 *  - top A: in from the left edge, along under the title, then up on its right and out through the top edge
 *  - top B: in from the top edge, down the right side, round and back up and out through the right edge
 *  - bottom: in from the left edge just above the bar, along to the right, then up and out through the right edge
 * The seed only changes the twist, the swing and a little jitter on the control points.
 * @param {number} seed
 * @returns {{top: SVGElement[], bottom: SVGElement}}
 */
function clothStrips(seed) {
  const rnd = seededRandom(seed);
  const j = (v, a = 14) => Math.round(v + (rnd() - 0.5) * 2 * a);
  const top = [
    clothAlong([[-80, j(262)], [j(140), j(292)], [j(400), j(286)], [j(650), j(262)], [j(770), j(176)], [j(748), j(60)], [j(800), -80]], rnd, 40, 'clothA'),
    clothAlong([[j(850), -80], [j(884), j(80)], [j(912), j(210)], [j(976), j(274)], [j(1050), j(196)], [j(1010), j(96)], [1160, j(34)]], rnd, 38, 'clothB'),
  ];
  const bottom = clothAlong([[-80, j(1664)], [j(40), j(1562)], [j(260), j(1528)], [j(520), j(1556)], [j(760), j(1650)], [j(850), j(1690)], [j(970), j(1640)], [j(1040), j(1540)], [1160, j(1420)]], rnd, 50, 'clothLow');
  return { top, bottom };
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
  // three groups in paint order, so each can float on its own (js/float.js): the long swooshes and giant shapes,
  // then two sets of small confetti, which stay above the giants exactly as before
  const at = (py) => Math.round(py / K);   // a canvas y in the cluster's space (the group is scaled down by K)
  const giants = [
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
    // beyond the left, right and top edges, mostly outside the canvas: they fill the borders when the header drifts or
    // glides inward (the entrance), so no bare edge or cut line shows
    cube(1120, at(70), 210, 16), star(-50, at(-60), 200, -10, 'lr-holo-b'),
    blob(-50, at(300), 150, 18), ring(1130, at(250), 150, 110, -10, 50, 'lr-holo-b', 'lr-holo-c'),
  ];
  // NOT huge: small confetti scattered everywhere
  const confettiA = [
    cube(380, y(0.46), 34, 14), cube(760, y(0.5), 28, -12), cube(250, y(0.1), 30, 20), cube(660, y(0.97), 30, 6), cube(120, y(0.62), 36, -8), cube(900, y(0.62), 32, 16),
    star(450, y(0.93), 30, 14, 'lr-holo-b'), star(215, y(0.3), 24, 0), star(640, y(0.4), 22, 20), star(800, y(0.2), 28, -14),
    star(480, y(0.3), 18, 0), star(990, y(0.97), 22, 10), star(330, y(0.62), 26, 8), star(70, y(0.5), 30, -10), star(780, y(0.76), 22, 0),
  ];
  const confettiB = [
    blob(440, y(0.78), 30, 10), blob(920, y(0.42), 28, -16), blob(190, y(0.5), 26, 24),
    pearl(446, y(0.14), 18), pearl(690, y(0.44), 14), pearl(330, y(0.4), 16), pearl(980, y(0.6), 20), pearl(120, y(0.24), 14),
    pearl(570, y(0.28), 10), pearl(860, y(0.64), 12), pearl(40, y(0.7), 16), pearl(780, y(0.98), 14), pearl(400, y(0.75), 10), pearl(620, y(0.7), 18),
  ];
  // Drawn OVER the dish (which tints everything under it deep jade), so these stay bright: they fill the margins and the
  // band under the title where the header looked bare. Positions are in canvas px (y is divided by K here because the
  // group is scaled down by K), and they keep clear of the lettering: "Live" x 60-280 y 60-190, the REPORT tag
  // x 320-670 y 70-190, the title lines x 60-810 y 195-320.
  // Few and fairly big, so the header is full without being busy: a couple along the top, one or two down each side
  // (half in, half out, so a drift or glide never shows a bare border), and three along the band under the title.
  const confettiC = [
    star(120, at(24), 38, 10, 'lr-holo-b'), cube(520, at(34), 46, -14), star(900, at(-4), 48, -10, 'lr-holo-b'),
    cube(-6, at(236), 76, 16), star(34, at(262), 44, -8, 'lr-holo-b'),
    cube(1086, at(60), 74, -16), blob(1096, at(250), 58, 8),
    cube(110, at(302), 50, 12), star(560, at(308), 40, 8, 'lr-holo-b'), blob(330, at(310), 38, -10),
    pearl(830, at(235), 20), pearl(900, at(306), 24),
  ];
  return { giants, confettiA, confettiB, confettiC };
}

/** A group seen through the mask `maskId` (a userSpaceOnUse mask: it is in the coordinates of the group's own parent). */
const masked = (maskId, children) => node('g', { mask: `url(#${maskId})` }, children);
/** Moves a wrapper's content into a masked group inside it, so the mask moves with the wrapper. */
const inside = (wrapper, maskId) => { wrapper.replaceChildren(masked(maskId, [...wrapper.childNodes])); return wrapper; };

/** A wrapper that js/motion.js moves: its transform attribute is used by nothing else. */
const floating = (id, children) => node('g', { 'data-float': id }, children);

/** The default ribbon seed: the same ribbons every time unless the user shuffles them. */
export const DEFAULT_SEED = 7;

/** The top block (title, REPORT tag and the shapes behind them) is drawn at this scale (the same value as --k in css/story.css). */
const K = 0.75;

/** Height of the title block; nothing decorative reaches below it except the faded edge. */
const TOP_ZONE = Math.round(420 * K);

/**
 * @param {number} [heroBottom] unused: the top zone has a fixed height (kept so callers need no change)
 * @returns {SVGSVGElement} 1080x1920 decor layer: no pointer events, hidden from assistive tech
 */
export function buildDecor(heroBottom = 520, { seed = DEFAULT_SEED } = {}) {
  const cloth = clothStrips(seed);
  const svg = /** @type {SVGSVGElement} */ (node('svg', {
    viewBox: '0 0 1080 1920', width: 1080, height: 1920, class: 'decor', 'aria-hidden': 'true', focusable: 'false',
  }));
  svg.style.pointerEvents = 'none';

  // The top block is a fixed zone (y 0..TOP_ZONE) so the photo always keeps the middle of the canvas:
  // the shapes are faded out at its lower edge instead of reaching into the photo.
  const H = TOP_ZONE;
  const fadeIn = Math.round(90 * K); const fadeOut = Math.round(80 * K);
  // The masks travel with their asset (see buildDecor), so they are far wider than the canvas: a mask that stopped at the
  // canvas edge would show as a cut line when an asset drifts or glides inward. The fade is in user space, so it stays
  // put at y 0..H+fadeOut and the area above and beside it is fully visible.
  const fade = node('mask', { id: 'lr-top-fade', maskUnits: 'userSpaceOnUse', x: -900, y: -700, width: 2880, height: H + fadeOut + 700 }, [
    node('rect', { x: -900, y: -700, width: 2880, height: H + fadeOut + 700, fill: 'url(#lr-fade)' }),
  ]);
  const fadeGrad = node('linearGradient', { id: 'lr-fade', gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 0, y2: H + fadeOut }, [
    node('stop', { offset: 0, 'stop-color': '#fff' }),
    node('stop', { offset: (H - fadeIn) / (H + fadeOut), 'stop-color': '#fff' }),
    node('stop', { offset: 1, 'stop-color': '#000' }),
  ]);
  // the cloth under the top block has its own, lower fade: it stays vivid until y 300 and melts into the photo by 345
  const clothFade = node('linearGradient', { id: 'lr-cloth-fade', x1: 0, y1: 0, x2: 0, y2: 1 }, [
    node('stop', { offset: 0, 'stop-color': '#fff' }),
    node('stop', { offset: 300 / 345, 'stop-color': '#fff' }),
    node('stop', { offset: 1, 'stop-color': '#000' }),
  ]);
  const clothMask = node('mask', { id: 'lr-cloth-mask', maskUnits: 'userSpaceOnUse', x: -900, y: -100, width: 2880, height: 445 }, [
    node('rect', { x: -900, y: -100, width: 2880, height: 100 + 345, fill: 'url(#lr-cloth-fade)', transform: 'translate(0 0)' }),
  ]);
  // the dish tint only has to protect the title, so it thins out to the right of it and lets the cloth show
  const dishSide = node('linearGradient', { id: 'lr-dish-side', x1: 0, y1: 0, x2: 1, y2: 0 }, [
    node('stop', { offset: 0, 'stop-color': '#fff' }),
    node('stop', { offset: 700 / 1080, 'stop-color': '#fff' }),
    node('stop', { offset: 880 / 1080, 'stop-color': '#555' }),
    node('stop', { offset: 1, 'stop-color': '#555' }),
  ]);
  const dishMask = node('mask', { id: 'lr-dish-mask', maskUnits: 'userSpaceOnUse', x: -400, y: -100, width: 1500, height: 500 }, [
    node('rect', { x: 0, y: -100, width: 1080, height: 500, fill: 'url(#lr-dish-side)' }),
  ]);
  // the dish sits OVER the cluster and tints it deep jade, so the white title keeps its contrast
  const dishR = Math.round(H / 2);
  const dishY = H - dishR;
  const dish = node('g', { class: 'dish', 'data-enter': 'dish' }, [
    node('ellipse', { cx: 330, cy: dishY, rx: 660, ry: dishR, fill: 'url(#lr-dish)', mask: 'url(#lr-dish-mask)' }),
    node('ellipse', { cx: 330, cy: dishY, rx: 660, ry: dishR, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.55, 'stroke-width': 2.5 }),
    node('ellipse', { cx: 330, cy: dishY, rx: 610, ry: dishR - 48, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.22, 'stroke-width': 2 }),
  ]);

  const cluster = topCluster(H / K);
  // each cluster group carries its own scale(K) inside a floating wrapper, so the wrapper moves in canvas px
  const scaled = (items) => node('g', { transform: `scale(${K})` }, items);
  svg.append(
    defs(),
    fadeGrad,
    fade,
    clothFade,
    clothMask,
    dishSide,
    dishMask,
    // the fade masks sit INSIDE each moving wrapper, so a mask travels with its asset (the entrance flies these
    // assets far below the fade line, and a mask on a fixed parent would cut them off there)
    ...cloth.top.map((c) => inside(c, 'lr-cloth-mask')),
    floating('giants', [masked('lr-top-fade', [scaled(cluster.giants)])]),
    floating('confettiA', [masked('lr-top-fade', [scaled(cluster.confettiA)])]),
    floating('confettiB', [masked('lr-top-fade', [scaled(cluster.confettiB)])]),
    masked('lr-top-fade', [dish]),
    floating('confettiC', [masked('lr-top-fade', [scaled(cluster.confettiC)])]),
    // the orange cloth along the lower part runs behind the bottom shapes
    cloth.bottom,
    // bottom left: a diagonal bar (full size: only the top block is scaled), and a pearl hidden under the Instagram
    // bar's lower edge. Both stay put; the video export draws them together with the bar.
    node('g', { class: 'low-static', 'data-enter': 'lowdeco' }, [
      bar('0,1430 70,1458 304,1790 203,1790 0,1560', '70,1458 304,1790 304,1824 70,1492', '0,1430 70,1458 304,1790'),   // runs under the Instagram bar (top 1776)
      pearl(1000, 1850, 66),
    ]),
    // bottom right, partly behind the date tile: a ring
    floating('ring', [ring(1046, 1590, 96, 72, -12, 34, 'lr-holo-b', 'lr-holo-c')]),
  );
  return svg;
}

/**
 * The entrance's opening field (js/enter.js): glass shapes like the header and footer decor, and a few orange ribbons,
 * scattered over the WHOLE canvas in three depths so the canvas starts out completely covered. Each depth is its own
 * 1080x1920 svg, so the entrance can spread them outward at different speeds. Shapes are placed on a jittered grid (so
 * no part of the canvas is left bare) from a fixed seed (the same field every time). The shapes' gradients come from the
 * defs of the decor svg, which sits in the same page.
 * @returns {{far: SVGSVGElement, mid: SVGSVGElement, near: SVGSVGElement}}
 */
export function buildShapeField(seed = 11) {
  const rnd = seededRandom(seed);
  const u = (a, b) => a + (b - a) * rnd();
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const layer = (items) => {
    const s = /** @type {SVGSVGElement} */ (node('svg', { viewBox: '0 0 1080 1920', width: 1080, height: 1920, 'aria-hidden': 'true', focusable: 'false' }, items));
    s.style.overflow = 'hidden';
    return s;
  };
  /** One shape per cell of a cols x rows grid (some cells left out), jittered inside the cell. */
  const scatter = (cols, rows, skip, make) => {
    const out = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rnd() < skip) continue;
        const cx = ((c + 0.5 + u(-0.35, 0.35)) * 1080) / cols;
        const cy = ((r + 0.5 + u(-0.35, 0.35)) * 1920) / rows;
        out.push(make(Math.round(cx), Math.round(cy)));
      }
    }
    return out;
  };
  const ramp = () => pick(['lr-holo-a', 'lr-holo-b']);
  const rot = () => Math.round(u(-28, 28));

  const far = scatter(6, 11, 0.2, (x, y) => pick([
    () => pearl(x, y, u(9, 22)),
    () => cube(x, y, u(22, 40), rot()),
    () => star(x, y, u(16, 30), rot(), ramp()),
    () => blob(x, y, u(16, 30), rot()),
  ])());
  const mid = scatter(4, 7, 0.1, (x, y) => pick([
    () => cube(x, y, u(70, 120), rot()),
    () => star(x, y, u(70, 120), rot(), ramp()),
    () => blob(x, y, u(60, 100), rot()),
    () => coin(x, y, u(80, 120), u(32, 48), u(22, 34), rot()),
    () => pearl(x, y, u(40, 70)),
    () => ring(x, y, u(80, 110), u(58, 80), rot(), 26, 'lr-holo-b', 'lr-holo-c'),
  ])());
  const near = scatter(3, 4, 0, (x, y) => pick([
    () => cube(x, y, u(230, 300), rot()),
    () => star(x, y, u(230, 300), rot(), ramp()),
    () => coin(x, y, u(280, 340), u(100, 130), 60, rot()),
    () => blob(x, y, u(200, 250), rot()),
    () => ring(x, y, 240, 170, rot(), 70, 'lr-holo-b', 'lr-holo-c'),
    () => spiral(x, y, 90, 3, 18),
  ])());

  // a few orange ribbons running across the screen in different directions, between the depths
  const ribbon = (ctrl, width) => {
    const g = clothAlong(ctrl, rnd, width, 'intro');
    for (const a of ['data-float', 'data-from', 'data-to']) g.removeAttribute(a);   // not a floating asset: it only takes part in the entrance
    g.setAttribute('class', 'intro-cloth');
    return g;
  };
  mid.push(
    ribbon([[-80, 420], [250, 330], [560, 540], [860, 380], [1160, 300]], 46),
    ribbon([[-80, 1280], [300, 1120], [560, 1400], [850, 1240], [1160, 1520]], 46),
  );
  near.push(
    ribbon([[320, -80], [210, 520], [640, 840], [430, 1320], [720, 1720], [640, 2000]], 58),
    ribbon([[1160, 700], [820, 840], [560, 620], [240, 900], [-80, 780]], 52),
  );
  return { far: layer(far), mid: layer(mid), near: layer(near) };
}
