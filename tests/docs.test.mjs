import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOCS_MAX, DOCS_AREA, DOCS_CAPTION, docFrames } from '../js/docs.js';

const TILT = 14;   // room a frame's tilt may use beyond its unrotated box
const area = (f) => f.w * f.h;
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
// the empty space between two boxes: the larger of the horizontal and vertical separations (negative when they overlap)
const gap = (a, b) => Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));

test('the documented constants', () => {
  assert.equal(DOCS_MAX, 3);
  assert.deepEqual(DOCS_AREA, { x: 60, y: 350, w: 960, h: 800 });
  assert.deepEqual(DOCS_CAPTION, { x: 60, y: 1164, w: 960, h: 80 });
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

test('every frame, with room for its tilt, lies inside the photo area', () => {
  for (const n of [1, 2, 3]) for (const f of docFrames(n)) {
    assert.ok(f.x - TILT >= DOCS_AREA.x, `n=${n}: left edge`);
    assert.ok(f.y - TILT >= DOCS_AREA.y, `n=${n}: top edge`);
    assert.ok(f.x + f.w + TILT <= DOCS_AREA.x + DOCS_AREA.w, `n=${n}: right edge`);
    assert.ok(f.y + f.h + TILT <= DOCS_AREA.y + DOCS_AREA.h, `n=${n}: bottom edge`);
  }
});

test('frames never overlap and keep at least 24 px between neighbours', () => {
  for (const n of [2, 3]) {
    const frames = docFrames(n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      assert.ok(!overlaps(frames[i], frames[j]), `n=${n}: ${i} and ${j} do not overlap`);
      assert.ok(gap(frames[i], frames[j]) >= 24, `n=${n}: ${i} and ${j} are 24 px apart`);
    }
  }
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

test('the caption strip starts at least 12 px below the photo area', () => {
  assert.ok(DOCS_CAPTION.y - (DOCS_AREA.y + DOCS_AREA.h) >= 12);
});
