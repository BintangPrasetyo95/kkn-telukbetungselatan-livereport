import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';
import { defaultReport } from '../js/model.js';

const LONG_TITLE = 'Judul sangat panjang untuk menguji batas aman '.repeat(5).slice(0, 200);
const LONG_CAPTION = 'Keterangan yang sangat panjang sekali untuk menguji pemotongan teks. '.repeat(8).slice(0, 400);
const FOUR_STATS = [
  { label: 'Peserta kegiatan hari ini yang hadir', value: '1.250.000' },
  { label: 'Warga hadir', value: '80' },
  { label: 'Titik kegiatan', value: '3' },
  { label: 'Sesi', value: '12' },
];

function worst(layout) {
  return {
    ...defaultReport(new Date(2026, 11, 13)),
    layout,
    title: LONG_TITLE,
    caption: LONG_CAPTION,
    location: 'Kelurahan Kota Karang, Kecamatan Teluk Betung Selatan, Bandar Lampung',
    time: '08.00 sampai 17.00 WIB',
    dayNo: 12,
    stats: FOUR_STATS,
  };
}

let server;
let browser;
let page;

before(async () => {
  server = await startServer();
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  await page.goto(server.url + '/');
  await page.waitForFunction(() => typeof window.__render === 'function');
});

after(async () => {
  await browser?.close();
  await server?.close();
});

const render = (report) => page.evaluate((r) => window.__render(r), report);

/** Bounding boxes of every element inside #story with a non-empty direct text node. */
function textBoxes(p) {
  return p.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('#story *')) {
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
      if (!hasText) continue;
      const r = el.getBoundingClientRect();
      out.push({ cls: el.className, text: el.textContent.slice(0, 30), top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    }
    return out;
  });
}

for (const layout of ['photo', 'announcement', 'stats']) {
  test(`safe zone: ${layout} with worst-case content`, async () => {
    await render(worst(layout));
    const boxes = await textBoxes(page);
    assert.ok(boxes.length >= 4, 'expected several text boxes');
    for (const b of boxes) {
      const where = `${b.cls} "${b.text}" ${JSON.stringify(b)}`;
      assert.ok(b.top >= 250, `top >= 250: ${where}`);
      assert.ok(b.bottom <= 1580, `bottom <= 1580: ${where}`);
      assert.ok(b.left >= 60, `left >= 60: ${where}`);
      assert.ok(b.right <= 1020, `right <= 1020: ${where}`);
    }
    const glass = await page.evaluate(() => [...document.querySelectorAll('#story .glass')].map((e) => {
      const r = e.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    }));
    assert.ok(glass.length >= 1);
    for (const g of glass) {
      assert.ok(g.top >= 250 && g.bottom <= 1580 && g.left >= 60 && g.right <= 1020, `glass inside safe zone ${JSON.stringify(g)}`);
    }
  });
}

test('safe zone: unbroken long words do not overflow', async () => {
  for (const layout of ['photo', 'announcement', 'stats']) {
    await render({ ...worst(layout), title: 'A'.repeat(200), caption: 'b'.repeat(400), location: 'c'.repeat(100) });
    for (const b of await textBoxes(page)) {
      assert.ok(b.left >= 60 && b.right <= 1020 && b.top >= 250 && b.bottom <= 1580, `${layout} ${b.cls} ${JSON.stringify(b)}`);
    }
  }
});

test('photo card is bottom-anchored at y=1580', async () => {
  await render(worst('photo'));
  const bottom = await page.evaluate(() => document.querySelector('#story .glass.card').getBoundingClientRect().bottom);
  assert.equal(Math.round(bottom), 1580);
});

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('no photo: bg is a gradient with no img; with a photo the img exists', async () => {
  const base = { ...defaultReport(new Date(2026, 11, 13)), layout: 'photo' };
  await render({ ...base, photoUrl: null });
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector('#story .bg')).backgroundImage);
  assert.match(bg, /gradient/);
  assert.equal(await page.locator('#story .bg img').count(), 0);
  assert.equal(await page.locator('#story .title').isVisible(), true);

  await render({ ...base, photoUrl: PIXEL });
  assert.equal(await page.locator('#story .bg img').count(), 1);
  assert.equal(await page.locator('#story .bg img').getAttribute('src'), PIXEL);
  assert.equal(await page.locator('#story .title').isVisible(), true);
});

test('tag is constant; program label lives in the card and does not change the tag', async () => {
  const base = defaultReport(new Date(2026, 11, 13));
  assert.equal(base.program, 'Program Kerja');
  for (const layout of ['photo', 'announcement', 'stats']) {
    await render({ ...base, layout, program: 'Program Kerja · Posyandu' });
    assert.equal(await page.locator('#story .tag').textContent(), 'KKN TBS 2027');
    assert.equal(await page.locator('#story .program').textContent(), 'Program Kerja · Posyandu');
    assert.equal(await page.locator('#story .date').textContent(), base.dateText);
    await render({ ...base, layout, program: 'Lain' });
    assert.equal(await page.locator('#story .tag').textContent(), 'KKN TBS 2027');
  }
  await render({ ...base, program: '', dateText: '' });
  assert.equal(await page.locator('#story .program').count(), 0);
  assert.equal(await page.locator('#story .date').count(), 0);
  assert.equal(await page.locator('#story .eyebrow').count(), 0);
  assert.equal(await page.locator('#story .tag').textContent(), 'KKN TBS 2027');
});

test('nothing to show: no empty glass card', async () => {
  const empty = { ...defaultReport(new Date(2026, 11, 13)), program: '', title: '', caption: '', location: '', time: '', dayNo: null, dateText: '', stats: [] };
  for (const layout of ['photo', 'announcement', 'stats']) {
    await render({ ...empty, layout });
    assert.equal(await page.locator('#story .glass').count(), 0, layout);
    assert.equal(await page.locator('#story .pill').count(), 1, layout);
  }
});

test('empty fields: no chips, no caption, no undefined/null', async () => {
  await render({ ...defaultReport(new Date(2026, 11, 13)), title: 'Hanya judul', caption: '', location: '', time: '', dayNo: null });
  assert.equal(await page.locator('#story .chips').count(), 0);
  assert.equal(await page.locator('#story .caption').count(), 0);
  const text = await page.evaluate(() => document.getElementById('story').innerText);
  assert.doesNotMatch(text, /undefined|null/);
});

test('injection: title renders as literal text', async () => {
  const evil = '<img src=x onerror=window.__x=1>';
  await render({ ...defaultReport(new Date(2026, 11, 13)), title: evil });
  await page.waitForTimeout(100);
  assert.equal(await page.locator('#story .title').textContent(), evil);
  assert.equal(await page.evaluate(() => window.__x), undefined);
  assert.equal(await page.locator('#story img[src="x"]').count(), 0);
});

test('stats edges: 0 rows -> no tiles, 6 rows -> 4 tiles', async () => {
  const base = { ...defaultReport(new Date(2026, 11, 13)), layout: 'stats' };
  await render({ ...base, stats: [] });
  assert.equal(await page.locator('#story .tiles').count(), 0);
  await render({ ...base, stats: Array.from({ length: 6 }, (_, i) => ({ label: `L${i}`, value: String(i + 1) })) });
  assert.equal(await page.locator('#story .tile').count(), 4);
});

test('layout is recorded on the root and render clears previous content', async () => {
  await render(worst('stats'));
  assert.equal(await page.evaluate(() => document.getElementById('story').dataset.layout), 'stats');
  await render(worst('photo'));
  assert.equal(await page.evaluate(() => document.getElementById('story').dataset.layout), 'photo');
  assert.equal(await page.locator('#story .tiles').count(), 0);
  assert.equal(await page.locator('#story .pill').count(), 1);
});

test('top row sits at y>=250 in every layout', async () => {
  for (const layout of ['photo', 'announcement', 'stats']) {
    await render(worst(layout));
    const tops = await page.evaluate(() => ['.pill', '.tag'].map((s) => document.querySelector('#story ' + s).getBoundingClientRect().top));
    for (const t of tops) assert.ok(t >= 250, `${layout} top row at ${t}`);
  }
});

test('screenshots of each layout (visual check, written to tests/out)', async () => {
  // colorful synthetic photo so the backdrop blur has something to show
  const photoUrl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1200; c.height = 1600;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 1200, 1600);
    grad.addColorStop(0, '#ffd166'); grad.addColorStop(0.5, '#ef476f'); grad.addColorStop(1, '#118ab2');
    g.fillStyle = grad; g.fillRect(0, 0, 1200, 1600);
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 140; i++) {
      g.fillStyle = `hsl(${rnd() * 360} 85% ${35 + rnd() * 40}%)`;
      g.beginPath(); g.arc(rnd() * 1200, rnd() * 1600, 20 + rnd() * 120, 0, 7); g.fill();
    }
    g.fillStyle = '#fff'; g.fillRect(0, 1000, 1200, 40);
    return c.toDataURL('image/png');
  });
  const fs = await import('node:fs/promises');
  await fs.mkdir(new URL('./out/', import.meta.url), { recursive: true });
  const sample = { ...defaultReport(new Date(2026, 11, 13)), location: 'Kota Karang', time: '09.30 WIB', dayNo: 12 };
  const shots = {
    photo: { ...sample, layout: 'photo', photoUrl },
    'photo-nophoto': { ...sample, layout: 'photo' },
    'photo-worst': { ...worst('photo'), photoUrl },
    announcement: { ...sample, layout: 'announcement' },
    stats: { ...sample, layout: 'stats' },
  };
  for (const [name, r] of Object.entries(shots)) {
    await render(r);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    await page.locator('#story').screenshot({ path: new URL(`./out/${name}.png`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });
  }
});
