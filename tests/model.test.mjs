import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAFE, defaultReport, toISODate, dateParts, igHandle } from '../js/model.js';

const now = new Date(2026, 11, 13);

test('SAFE constants', () => {
  assert.deepEqual(SAFE, { width: 1080, height: 1920, top: 250, bottom: 340, side: 60 });
});

test('defaultReport has the Live Report layout, today as an ISO date, and only the fields the layouts use', () => {
  const r = defaultReport(now);
  assert.equal(r.layout, 'frame');
  assert.equal(r.photoUrl, null);
  assert.equal(r.dayNo, null);
  assert.equal(r.date, toISODate(now));
  assert.equal(r.date, '2026-12-13');
  for (const gone of ['program', 'dateText', 'stats']) assert.equal(gone in r, false, `${gone} belongs to a layout that was removed`);
});

test('dateParts reads a real date and refuses an impossible one', () => {
  assert.equal(dateParts('2026-12-13').weekdayLong, 'MINGGU');
  assert.equal(dateParts('2026-02-31'), null);
  assert.equal(dateParts(''), null);
});

test('igHandle keeps one @ and drops a pasted profile URL', () => {
  assert.equal(igHandle(' https://www.instagram.com/kkn.tbs/ '), '@kkn.tbs');
  assert.equal(igHandle('@@a b'), '@ab');
  assert.equal(igHandle('   '), '');
});
