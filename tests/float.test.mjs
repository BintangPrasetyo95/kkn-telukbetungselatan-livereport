import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLOATS, MAX_FLOAT, floatAt } from '../js/float.js';

const times = Array.from({ length: 400 }, (_, i) => i * 0.137);

test('floatAt is a pure function of time and stays inside its amplitudes', () => {
  for (const [id, f] of Object.entries(FLOATS)) {
    for (const t of times) {
      const a = floatAt(id, t);
      assert.deepEqual(a, floatAt(id, t), `${id}: same time, same pose`);
      assert.ok(Math.abs(a.dx) <= f.ax + 1e-9 && Math.abs(a.dy) <= f.ay + 1e-9 && Math.abs(a.rot) <= f.rot + 1e-9, `${id} stays inside its amplitudes at t=${t}`);
    }
  }
});

test('the motion is small: a few px and at most a few degrees', () => {
  assert.ok(MAX_FLOAT >= 3 && MAX_FLOAT <= 10, `vertical swing ${MAX_FLOAT}px`);
  for (const [id, f] of Object.entries(FLOATS)) {
    assert.ok(f.ax <= 10 && f.rot <= 3, `${id}: ax ${f.ax}, rot ${f.rot}`);
  }
});

test('every asset really moves, and not in lockstep with the others', () => {
  const range = (id) => { const ys = times.map((t) => floatAt(id, t).dy); return Math.max(...ys) - Math.min(...ys); };
  for (const id of Object.keys(FLOATS)) assert.ok(range(id) > FLOATS[id].ay, `${id} travels at least its own amplitude`);
  // the same pose is never shared by two assets that are free to move on their own
  const independent = Object.keys(FLOATS).filter((id) => !['chips', 'kkn', 'burst'].includes(id));
  for (let i = 0; i < independent.length; i++) {
    for (let j = i + 1; j < independent.length; j++) {
      const same = times.every((t) => Math.abs(floatAt(independent[i], t).dy / FLOATS[independent[i]].ay - floatAt(independent[j], t).dy / FLOATS[independent[j]].ay) < 0.02);
      assert.ok(!same, `${independent[i]} and ${independent[j]} are out of step`);
    }
  }
});

test('the detail chips, the KKN sticker and the starburst share one vertical motion, so their gaps never close', () => {
  for (const t of times) {
    const c = floatAt('chips', t).dy;
    assert.ok(Math.abs(c - floatAt('kkn', t).dy) < 1e-9, 'chips and the KKN sticker keep a constant gap');
    assert.ok(Math.abs(c - floatAt('burst', t).dy) < 1e-9, 'and so does the starburst');
  }
});

test('the logo pill is flush to the right edge: it never moves sideways; the bar is not in the table', () => {
  for (const t of times) assert.equal(floatAt('logos', t).dx, 0);
  assert.equal(FLOATS.bar, undefined, 'the Instagram bar stays put');
  assert.equal(FLOATS.title, undefined, 'the title stays steady');
  assert.deepEqual(floatAt('nobody', 3), { dx: 0, dy: 0, rot: 0 });
});
