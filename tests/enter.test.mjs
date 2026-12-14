import test from 'node:test';
import assert from 'node:assert/strict';
import { ENTER, ENTER_END, ENTER_IDS, enterAt, entering, floatGain, poseAt } from '../js/enter.js';
import { floatAt } from '../js/float.js';

const STEP = 1 / 60;
const times = (to) => { const t = []; for (let x = 0; x <= to + 1e-9; x += STEP) t.push(x); return t; };

test('every piece is exactly at rest, fully visible or gone, once the entrance is over', () => {
  for (const id of ENTER_IDS) {
    const e = enterAt(id, ENTER_END + 0.01, 300, 400);
    assert.equal(entering(id, ENTER_END + 0.01), false, `${id} is no longer entering`);
    // only the opening field, veil and lettering go away (invisible, wherever they ended); the template rests, visible
    if (/^intro/.test(id)) assert.equal(e.opacity, 0, `${id} is gone`);
    else {
      assert.ok(e.dx === 0 && e.dy === 0 && e.rot === 0 && e.scale === 1 && e.opacity === 1, `${id} rests: ${JSON.stringify(e)}`);
    }
  }
});

test('the motion is smooth: no overshoot and no jump between frames', () => {
  for (const id of ENTER_IDS) {
    let prev = enterAt(id, 0, 300, 400);
    for (const t of times(ENTER_END + 0.3)) {
      const e = enterAt(id, t, 300, 400);
      assert.ok(e.opacity >= -1e-9 && e.opacity <= 1 + 1e-9, `${id} opacity stays in 0..1 (t ${t.toFixed(2)}: ${e.opacity})`);
      assert.ok(Number.isFinite(e.dx + e.dy + e.rot + e.scale), `${id} is finite`);
      // one 60 fps frame never moves a piece by more than ~40 px, turns it more than 2 degrees or changes its size by 5 % (the fastest, the nearest field depth, peaks near 4 %; a pop is well above 10 %)
      assert.ok(Math.abs(e.dx - prev.dx) < 40 && Math.abs(e.dy - prev.dy) < 40, `${id} does not jump at ${t.toFixed(2)} s`);
      assert.ok(Math.abs(e.rot - prev.rot) < 2, `${id} does not snap round at ${t.toFixed(2)} s`);
      assert.ok(Math.abs(e.scale - prev.scale) / prev.scale < 0.05, `${id} does not pop in size at ${t.toFixed(2)} s: ${prev.scale} -> ${e.scale}`);
      prev = e;
    }
  }
});

test('the template glides in without bouncing: a glided piece never gets bigger than its rest size', () => {
  for (const [id, e] of Object.entries(ENTER)) {
    if (e.kind !== 'glide') continue;
    for (const t of times(ENTER_END)) assert.ok(enterAt(id, t, 300, 400).scale <= 1 + 1e-9, `${id} does not overshoot at ${t.toFixed(2)} s`);
  }
});

test('the first frame is covered: the field and the veil are fully there, the template is not', () => {
  for (const id of ['introFar', 'introMid', 'introNear', 'introVeil']) assert.equal(enterAt(id, 0).opacity, 1, id);
  for (const id of ['clothA', 'giants', 'tile', 'chips', 'bar', 'top', 'dish']) assert.equal(enterAt(id, 0, 300, 400).opacity, 0, `${id} has not arrived yet`);
});

test('the nearest depth of the field spreads further than the far one', () => {
  const t = 1.2;
  assert.ok(enterAt('introNear', t).scale > enterAt('introMid', t).scale && enterAt('introMid', t).scale > enterAt('introFar', t).scale);
});

test('idle floating fades in after a piece lands and never jumps', () => {
  for (const id of Object.keys(ENTER)) {
    const e = ENTER[id];
    assert.equal(floatGain(id, e.delay + e.dur), 0, `${id}: no floating at the moment it lands`);
    assert.equal(floatGain(id, e.delay + e.dur + 5), 1, `${id}: full floating later`);
  }
  // without an entrance the pose is just the floating
  assert.deepEqual(poseAt('tile', 3.3, null), { ...floatAt('tile', 3.3), scale: 1, opacity: 1 });
  // after the entrance it is the floating too
  const p = poseAt('tile', 9, 9, 800, 1700);
  assert.deepEqual([p.dx, p.dy, p.rot, p.scale, p.opacity], [floatAt('tile', 9).dx, floatAt('tile', 9).dy, floatAt('tile', 9).rot, 1, 1]);
});
