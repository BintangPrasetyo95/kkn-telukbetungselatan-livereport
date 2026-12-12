import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAFE, formatDateID, defaultReport, infoChips, cleanStats } from '../js/model.js';

const now = new Date(2026, 11, 13);

test('SAFE constants', () => {
  assert.deepEqual(SAFE, { width: 1080, height: 1920, top: 250, bottom: 340, side: 60 });
});

test('formatDateID uses Indonesian month names', () => {
  assert.equal(formatDateID(new Date(2026, 11, 13)), '13 Desember 2026');
  assert.equal(formatDateID(new Date(2027, 0, 5)), '5 Januari 2027');
});

test('defaultReport', () => {
  const r = defaultReport(now);
  assert.equal(r.layout, 'frame');
  assert.equal(r.photoUrl, null);
  assert.equal(r.dateText, formatDateID(now));
  assert.equal(r.dayNo, null);
  assert.equal(r.program, 'Program Kerja');
  assert.ok(Array.isArray(r.stats));
});

test('infoChips returns non-empty fields in order pin, clock, day', () => {
  const r = { ...defaultReport(now), location: 'Kel. Kangkung', time: '09.30', dayNo: 12 };
  assert.deepEqual(infoChips(r), [
    { icon: 'pin', text: 'Kel. Kangkung' },
    { icon: 'clock', text: '09.30' },
    { icon: 'day', text: 'Hari ke-12' },
  ]);
});

test('infoChips omits blank fields and never leaks undefined/null', () => {
  const r = { ...defaultReport(now), location: '  ', time: '', dayNo: null };
  const chips = infoChips(r);
  assert.deepEqual(chips, []);
  for (const c of chips) assert.doesNotMatch(c.text, /undefined|null/);
});

test('cleanStats drops blank values, trims, caps at 4', () => {
  const rows = [
    { label: ' A ', value: ' 1 ' },
    { label: 'B', value: '   ' },
    { label: 'C', value: '3' },
    { label: 'D', value: '4' },
    { label: 'E', value: '5' },
    { label: 'F', value: '6' },
    { label: 'G', value: '7' },
  ];
  const out = cleanStats(rows);
  assert.equal(out.length, 4);
  assert.deepEqual(out[0], { label: 'A', value: '1' });
  assert.deepEqual(out.map((s) => s.value), ['1', '3', '4', '5']);
});

test('cleanStats caps 6 valid rows at 4 and handles empty', () => {
  const six = Array.from({ length: 6 }, (_, i) => ({ label: 'L' + i, value: String(i + 1) }));
  assert.equal(cleanStats(six).length, 4);
  assert.deepEqual(cleanStats([]), []);
});
