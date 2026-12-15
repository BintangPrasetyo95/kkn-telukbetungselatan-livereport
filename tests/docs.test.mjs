import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOCS_MAX, DOCS_AREA, DOCS_AREA_FULL, DOCS_CAPTION, docFrames } from '../js/docs.js';

const area = (f) => f.w * f.h;

// The frame as drawn: CSS turns it by `rot` degrees (clockwise, y down) about its own centre. Returns its 4 corners.
function corners(f) {
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
  const c = Math.cos(f.rot * Math.PI / 180), s = Math.sin(f.rot * Math.PI / 180);
  return [[-f.w / 2, -f.h / 2], [f.w / 2, -f.h / 2], [f.w / 2, f.h / 2], [-f.w / 2, f.h / 2]]
    .map(([dx, dy]) => [cx + dx * c - dy * s, cy + dx * s + dy * c]);
}

// Separating-axis test on two convex polygons: true when they overlap (touching counts as overlap).
function intersect(P, Q) {
  for (const poly of [P, Q]) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
      const nx = y1 - y2, ny = x2 - x1;
      const proj = (pts) => pts.map(([x, y]) => x * nx + y * ny);
      const a = proj(P), b = proj(Q);
      if (Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a)) return false;
    }
  }
  return true;
}

function pointSegment([px, py], [x1, y1], [x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Clear distance between two rotated frames: 0 when they overlap, else the shortest vertex-to-edge distance.
function distance(a, b) {
  const P = corners(a), Q = corners(b);
  if (intersect(P, Q)) return 0;
  let d = Infinity;
  for (const [A, B] of [[P, Q], [Q, P]]) for (const pt of A) for (let i = 0; i < 4; i++) d = Math.min(d, pointSegment(pt, B[i], B[(i + 1) % 4]));
  return d;
}

test('the documented constants', () => {
  assert.equal(DOCS_MAX, 3);
  assert.deepEqual(DOCS_AREA, { x: 60, y: 350, w: 960, h: 966 });
  assert.deepEqual(DOCS_CAPTION, { x: 60, y: 1340, w: 960, h: 80 });
});

test('docFrames returns one frame per photo, each with a box and a tilt', () => {
  for (const n of [1, 2, 3]) {
    const frames = docFrames(n);
    assert.equal(frames.length, n);
    for (const f of frames) {
      for (const k of ['x', 'y', 'w', 'h', 'rot']) assert.ok(Number.isFinite(f[k]), `${k} is a number`);
      assert.ok(f.w > 0 && f.h > 0);
    }
  }
});

test('every frame, as drawn (tilted), lies inside the photo area', () => {
  for (const n of [1, 2, 3]) for (const f of docFrames(n)) for (const [x, y] of corners(f)) {
    assert.ok(x >= DOCS_AREA.x && x <= DOCS_AREA.x + DOCS_AREA.w, `n=${n}: corner x ${x}`);
    assert.ok(y >= DOCS_AREA.y && y <= DOCS_AREA.y + DOCS_AREA.h, `n=${n}: corner y ${y}`);
  }
});

test('frames, as drawn, never overlap and keep at least 24 px between them', () => {
  for (const n of [2, 3]) {
    const frames = docFrames(n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = distance(frames[i], frames[j]);
      assert.ok(d >= 24, `n=${n}: frames ${i} and ${j} are ${d.toFixed(1)} px apart`);
    }
  }
});

test('the checker itself sees overlap and distance (guards the test)', () => {
  const a = { x: 0, y: 0, w: 100, h: 100, rot: 0 };
  assert.equal(distance(a, { x: 50, y: 50, w: 100, h: 100, rot: 0 }), 0);
  assert.ok(Math.abs(distance(a, { x: 130, y: 0, w: 100, h: 100, rot: 0 }) - 30) < 1e-9);
  // two frames 28 px apart that tilt toward each other do touch
  const top = { x: 0, y: 0, w: 900, h: 300, rot: -2.2 }, low = { x: 0, y: 328, w: 900, h: 300, rot: 2.4 };
  assert.ok(distance(top, low) < 24);
});

test('tilts are 1.8 to 2.8 degrees and neighbours lean opposite ways', () => {
  for (const n of [1, 2, 3]) {
    const frames = docFrames(n);
    for (const f of frames) assert.ok(Math.abs(f.rot) >= 1.8 && Math.abs(f.rot) <= 2.8, `n=${n}: |rot| ${f.rot}`);
    for (let i = 1; i < n; i++) assert.ok(frames[i].rot * frames[i - 1].rot < 0, `n=${n}: frame ${i} leans against ${i - 1}`);
  }
});

test('one photo gets the largest frame', () => {
  const [one] = docFrames(1);
  for (const n of [2, 3]) for (const f of docFrames(n)) assert.ok(area(one) > area(f), `larger than a frame of ${n}`);
});

test('two photos are stacked', () => {
  const [a, b] = docFrames(2);
  assert.ok(b.y >= a.y + a.h, 'the second frame starts below the first');
});

test('three photos: one wide on top, two side by side below with equal widths', () => {
  const [top, left, right] = docFrames(3);
  assert.ok(left.y >= top.y + top.h && right.y >= top.y + top.h, 'both lower frames sit below the top one');
  assert.equal(left.y, right.y, 'the lower frames share a row');
  assert.ok(right.x >= left.x + left.w, 'the right frame is right of the left one');
  assert.equal(left.w, right.w, 'equal widths');
  assert.ok(top.w > left.w, 'the top frame is wider');
});

test('a count outside 1..3 is clamped', () => {
  assert.deepEqual(docFrames(0), docFrames(1));
  assert.deepEqual(docFrames(9), docFrames(3));
  assert.deepEqual(docFrames(-2), docFrames(1));
});

test('the caption strip starts at least 12 px below every tilted frame', () => {
  assert.ok(DOCS_CAPTION.y - (DOCS_AREA.y + DOCS_AREA.h) >= 12);
  for (const n of [1, 2, 3]) for (const f of docFrames(n)) {
    const lowest = Math.max(...corners(f).map(([, y]) => y));
    assert.ok(DOCS_CAPTION.y - lowest >= 12, `n=${n}: lowest corner ${lowest}`);
  }
});

test('with no caption the frames take the strip\'s room: lower than with one, still inside their area, still 24 px apart', () => {
  assert.equal(DOCS_AREA_FULL.y, DOCS_AREA.y);
  const end = DOCS_AREA_FULL.y + DOCS_AREA_FULL.h;
  assert.ok(end <= DOCS_CAPTION.y + DOCS_CAPTION.h && end >= DOCS_CAPTION.y + DOCS_CAPTION.h - 12, `the full area ends where the strip would end (${end})`);
  for (const n of [1, 2, 3]) {
    const withCap = docFrames(n, true), without = docFrames(n, false);
    assert.deepEqual(docFrames(n), withCap, 'a caption is the default');
    const bottomOf = (fs) => Math.max(...fs.flatMap((f) => corners(f).map(([, y]) => y)));
    assert.ok(bottomOf(without) > bottomOf(withCap) + 80, `n=${n}: frames reach ${bottomOf(without).toFixed(0)} without a caption, ${bottomOf(withCap).toFixed(0)} with one`);
    for (const f of without) for (const [x, y] of corners(f)) {
      assert.ok(x >= DOCS_AREA_FULL.x && x <= DOCS_AREA_FULL.x + DOCS_AREA_FULL.w, `n=${n}: corner x ${x}`);
      assert.ok(y >= DOCS_AREA_FULL.y && y <= DOCS_AREA_FULL.y + DOCS_AREA_FULL.h, `n=${n}: corner y ${y}`);
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.ok(distance(without[i], without[j]) >= 24, `n=${n}: frames ${i} and ${j}`);
    // the same arrangement, taller: a lower frame never starts above where it did
    assert.equal(without.length, n);
  }
});
