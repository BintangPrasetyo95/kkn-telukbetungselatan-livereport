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
  // These canvas-geometry tests measure the story in its own 1080x1920 coordinates.
  // The editor scales it down for the preview, so pin it unscaled at the origin here.
  await page.addStyleTag({ content: '#story { position: fixed !important; left: 0 !important; top: 0 !important; transform: none !important; } .ed-bar { display: none !important; }' });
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

/** Text is kept inside the Instagram safe zone. The frame's stickers and plates follow the reference artwork instead (top-left and bottom-right), so only x is limited there. */
function safeOk(layout, b) {
  if (layout === 'frame' && /sticker|plate/.test(b.cls)) return b.left >= 40 && b.right <= 1040 && b.top >= 0 && b.bottom <= 1920;
  // the frame's info sheet runs down to the window's bottom edge (y 1695); its text stays above 1670, Instagram's own 250 px bottom margin
  const bottom = layout === 'frame' ? 1670 : 1580;
  return b.left >= 60 && b.right <= 1020 && b.top >= 250 && b.bottom <= bottom;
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
  for (const layout of ['frame', 'photo', 'announcement', 'stats']) {
    await render({ ...worst(layout), title: 'A'.repeat(200), caption: 'b'.repeat(400), location: 'c'.repeat(100) });
    for (const b of await textBoxes(page)) {
      assert.ok(safeOk(layout, b), `${layout} ${b.cls} ${JSON.stringify(b)}`);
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
  await render({ ...base, layout: 'photo', program: '', dateText: '' });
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
  await render({ ...defaultReport(new Date(2026, 11, 13)), layout: 'photo', title: 'Hanya judul', caption: '', location: '', time: '', dayNo: null });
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
    frame: { ...sample, layout: 'frame', photoUrl },
    'frame-nophoto': { ...sample, layout: 'frame' },
    'frame-worst': { ...worst('frame'), photoUrl },
    'frame-empty': { ...sample, layout: 'frame', title: '', caption: '', location: '', time: '', dayNo: null, dateText: '', photoUrl },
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

// ---------- frame layout ----------

const frameReport = (over = {}) => ({
  ...defaultReport(new Date(2026, 11, 13)), layout: 'frame', location: 'Kota Karang', time: '09.30 WIB', dayNo: 12, ...over,
});
const boxOf = (sel) => page.evaluate((q) => {
  const r = document.querySelector('#story ' + q).getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}, sel);
const overlaps = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

test('frame: structure, constant texts and logos', async () => {
  const report = frameReport();
  await render(report);
  assert.equal(await page.evaluate(() => document.getElementById('story').dataset.layout), 'frame');
  assert.equal(await page.locator('#story .band').count(), 4);
  assert.equal(await page.locator('#story .glass.band').count(), 4);
  assert.equal(await page.locator('#story .window').count(), 1);
  assert.equal(await page.locator('#story svg.decor').count(), 1);
  assert.equal(await page.getAttribute('#story .decor', 'aria-hidden'), 'true');
  assert.equal(await page.locator('#story .sticker').count(), 2);
  assert.equal(await page.locator('#story .sticker-live').textContent(), 'LIVE');
  assert.equal(await page.locator('#story .sticker-report').textContent(), 'REPORT');
  assert.equal(await page.locator('#story .plate-1').textContent(), 'KKN TBS 2027');
  assert.equal(await page.locator('#story .plate-2').textContent(), report.location);
  assert.equal(await page.locator('#story .glass.plate').count(), 0, 'the wordmark and the place are plain text on the band');
  assert.equal(await page.locator('#story .glass.logos').count(), 1);
  assert.equal(await page.locator('#story .glass.strip').count(), 1);
  assert.equal(await page.locator('#story .logos .logo').count(), 2);
  // the old top row does not exist in the frame layout
  for (const sel of ['.top', '.pill', '.tag', '.stage', '.card']) assert.equal(await page.locator('#story ' + sel).count(), 0, sel);
  // strip holds eyebrow, title, caption and the time / day chips (location lives in plate 2)
  assert.equal(await page.locator('#story .strip .title').textContent(), report.title);
  assert.equal(await page.locator('#story .strip .caption').textContent(), report.caption);
  assert.deepEqual(await page.locator('#story .strip .chip-text').allTextContents(), ['09.30 WIB', 'Hari ke-12']);
  assert.equal(await page.locator('#story .strip .program').textContent(), report.program);
  assert.equal(await page.locator('#story .strip .date').textContent(), report.dateText);

  const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1, `${msg}: ${a} vs ${b}`);
  const bands = await page.evaluate(() => [...document.querySelectorAll('#story .band')].map((e) => {
    const r = e.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  }));
  const win = await boxOf('.window');
  near(win.left, 100, 'window left'); near(win.top, 90, 'window top'); near(win.right, 980, 'window right'); near(win.bottom, 1695, 'window bottom');
  const has = (f) => bands.some(f);
  assert.ok(has((b) => b.left <= 0.5 && b.top <= 0.5 && b.right >= 1079.5 && Math.abs(b.bottom - 90) <= 1), 'top band 0..90');
  assert.ok(has((b) => b.left <= 0.5 && b.right >= 1079.5 && Math.abs(b.top - 1695) <= 1 && b.bottom >= 1919.5), 'bottom band 1695..1920');
  assert.ok(has((b) => b.left <= 0.5 && Math.abs(b.right - 100) <= 1 && b.top <= 90.5 && b.bottom >= 1694.5), 'left band 0..100');
  assert.ok(has((b) => Math.abs(b.left - 980) <= 1 && b.right >= 1079.5 && b.top <= 90.5 && b.bottom >= 1694.5), 'right band 980..1080');
  // bands never cover the window
  for (const b of bands) assert.ok(!overlaps(b, win), `band ${JSON.stringify(b)} overlaps the window`);

  // placement limits from the spec
  // placement follows the reference artwork (top left, top right corner, bottom right)
  const live = await boxOf('.sticker-live'); const rep = await boxOf('.sticker-report'); const pill = await boxOf('.logos');
  assert.ok(live.left >= 40 && live.top >= 30 && live.bottom <= 190, `LIVE sticker ${JSON.stringify(live)}`);
  assert.ok(rep.left >= 40 && rep.top >= 150 && rep.bottom <= 320, `REPORT sticker ${JSON.stringify(rep)}`);
  assert.ok(pill.top >= 20 && pill.top <= 60 && Math.abs(pill.right - 1080) <= 1 && pill.left >= 780, `logo pill ${JSON.stringify(pill)}`);
  const p1 = await boxOf('.plate-1'); const p2 = await boxOf('.plate-2');
  const card = await boxOf('.strip');
  // grid: the info sheet is flush with the window's sides and bottom; the wordmark and the place share the sheet's right text edge
  near(card.left, 100, 'sheet left'); near(card.right, 980, 'sheet right'); near(card.bottom, 1695, 'sheet bottom');
  const textRight = await page.evaluate(() => document.querySelector('#story .strip .date').getBoundingClientRect().right);
  assert.ok(Math.abs(p1.right - 932) <= 1 && Math.abs(p2.right - 932) <= 1, `wordmark and place end at the sheet's text edge x=932: ${p1.right}, ${p2.right} (date ends at ${textRight})`);
  assert.ok(p1.top >= 1695 && p2.top >= p1.bottom && p2.bottom <= 1920, 'wordmark and place sit on the bottom band, clear of the window border');
  const flat = await page.evaluate(() => ['.plate-1', '.plate-2'].map((s) => { const cs = getComputedStyle(document.querySelector('#story ' + s)); return [cs.backgroundColor, cs.borderTopWidth, cs.boxShadow]; }));
  assert.deepEqual(flat, [['rgba(0, 0, 0, 0)', '0px', 'none'], ['rgba(0, 0, 0, 0)', '0px', 'none']], 'wordmark and place are type only, no boxes');
  const rot = await page.evaluate(() => ['.sticker-live', '.sticker-report'].map((s) => getComputedStyle(document.querySelector('#story ' + s)).transform));
  assert.ok(rot.every((t) => t && t !== 'none'), `stickers are tilted: ${rot}`);
  const sticker = await page.evaluate(() => { const cs = getComputedStyle(document.querySelector('#story .sticker-live')); return { weight: cs.fontWeight, family: cs.fontFamily }; });
  assert.equal(sticker.weight, '800');
  assert.match(sticker.family, /^"?Bricolage/, 'stickers use the display face');
});

test('frame: safe zone and no overlaps with worst-case content', async () => {
  for (const photoUrl of [null, PIXEL]) {
    await render({ ...worst('frame'), photoUrl, dateText: 'Senin, 13 Desember 2026 pukul sekian '.repeat(6).slice(0, 200) });
    const boxes = await textBoxes(page);
    assert.ok(boxes.length >= 8, `expected many text boxes, got ${boxes.length}`);
    for (const b of boxes) {
      const where = `${b.cls} "${b.text}" ${JSON.stringify(b)}`;
      assert.ok(safeOk('frame', b), `text inside safe zone: ${where}`);
    }
    for (const sel of ['.plate-1', '.plate-2']) {
      const b = await boxOf(sel);
      assert.ok(b.bottom <= 1900 && b.right <= 1020.5, `${sel} ${JSON.stringify(b)}`);
    }
    const strip = await boxOf('.strip');
    assert.ok(strip.left >= 100 && strip.right <= 980 && strip.top >= 90 && strip.bottom <= 1695, `strip inside the window ${JSON.stringify(strip)}`);
    const items = {
      strip, plate1: await boxOf('.plate-1'), plate2: await boxOf('.plate-2'),
      live: await boxOf('.sticker-live'), report: await boxOf('.sticker-report'), logos: await boxOf('.logos'),
    };
    const pairs = [['strip', 'plate1'], ['strip', 'plate2'], ['plate1', 'plate2'], ['strip', 'live'], ['strip', 'report'], ['plate1', 'live'], ['plate1', 'report'],
      ['plate2', 'live'], ['plate2', 'report'], ['logos', 'live'], ['logos', 'report'], ['logos', 'strip'], ['logos', 'plate1'], ['logos', 'plate2']];
    for (const [a, b] of pairs) assert.ok(!overlaps(items[a], items[b]), `${a} overlaps ${b}: ${JSON.stringify([items[a], items[b]])}`);
  }
});

test('frame: empty fields give no strip, no plate 2, no undefined/null', async () => {
  await render(frameReport({ title: '', caption: '', location: '', time: '', dayNo: null, dateText: '' }));
  assert.equal(await page.locator('#story .strip').count(), 0);
  assert.equal(await page.locator('#story .plate-2').count(), 0);
  assert.equal(await page.locator('#story .plate-1').count(), 1);
  assert.equal(await page.locator('#story .sticker').count(), 2);
  assert.equal(await page.locator('#story .band').count(), 4);
  assert.doesNotMatch(await page.evaluate(() => document.getElementById('story').innerText), /undefined|null/);
  // whitespace-only counts as empty
  await render(frameReport({ title: '  ', caption: ' ', location: '   ', time: ' ', dayNo: null, dateText: ' ', program: ' ' }));
  assert.equal(await page.locator('#story .strip').count(), 0);
  assert.equal(await page.locator('#story .plate-2').count(), 0);
  // a lone title is enough for a strip, without empty eyebrow, caption or chips
  await render(frameReport({ title: 'Hanya judul', caption: '', location: '', time: '', dayNo: null, dateText: '', program: '' }));
  assert.equal(await page.locator('#story .strip').count(), 1);
  assert.equal(await page.locator('#story .strip .title').textContent(), 'Hanya judul');
  for (const sel of ['.eyebrow', '.caption', '.chips']) assert.equal(await page.locator('#story .strip ' + sel).count(), 0, sel);
  assert.doesNotMatch(await page.evaluate(() => document.getElementById('story').innerText), /undefined|null/);
});

test('frame: photo fills .bg (cover, EXIF-aware); no photo shows the jade gradient and a legible strip', async () => {
  await render(frameReport({ photoUrl: null }));
  assert.equal(await page.locator('#story .bg img').count(), 0);
  assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('#story .bg')).backgroundImage), /gradient/);
  assert.equal(await page.locator('#story .strip .title').isVisible(), true);
  assert.equal(await page.locator('#story .plate-1').isVisible(), true);
  await render(frameReport({ photoUrl: PIXEL }));
  assert.equal(await page.locator('#story .bg img').count(), 1);
  assert.equal(await page.locator('#story .bg img').getAttribute('src'), PIXEL);
  const css = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector('#story .bg img'));
    return { fit: cs.objectFit, orient: cs.imageOrientation };
  });
  assert.equal(css.fit, 'cover');
  assert.equal(css.orient, 'from-image');
});

test('frame: every blurred element is keyed to the export frost selectors; the wordmark and place are type only', async () => {
  await render(frameReport({ photoUrl: PIXEL }));
  const info = await page.evaluate(() => {
    const alpha = (el) => {
      // alpha of the flat jade tint layer is part of background-color
      const m = /rgba?\(([^)]+)\)/.exec(getComputedStyle(el).backgroundColor);
      return m ? Number(m[1].split(',')[3] ?? 1) : 0;
    };
    const blur = (sel) => { const cs = getComputedStyle(document.querySelector('#story ' + sel)); return cs.backdropFilter || cs.webkitBackdropFilter; };
    return { band: alpha(document.querySelector('#story .band')), strip: alpha(document.querySelector('#story .strip')), bandBlur: blur('.band'), stripBlur: blur('.strip'), logosBlur: blur('.logos'), plate1Blur: blur('.plate-1'), plate2Blur: blur('.plate-2') };
  });
  for (const k of ['bandBlur', 'stripBlur', 'logosBlur']) assert.match(info[k], /blur/, k);
  for (const k of ['plate1Blur', 'plate2Blur']) assert.ok(!/blur/.test(info[k] || ''), `${k} has no backdrop blur: it is text on the band`);
  assert.ok(info.band > 0.5, `bands are tinted: ${JSON.stringify(info)}`);
});

test('frame: logos load into white round chips; a failed logo file hides its chip and keeps the photo', async () => {
  // normal: both logo files load, contained inside a white round chip
  await withEditor({}, async (p) => {
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 2
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    const chip = await p.evaluate(() => {
      const el = document.querySelector('#story .logo');
      const cs = getComputedStyle(el);
      const img = getComputedStyle(el.querySelector('img'));
      return { bg: cs.backgroundColor, radius: cs.borderRadius, fit: img.objectFit, w: parseFloat(cs.width), h: parseFloat(cs.height) };
    });
    assert.match(chip.bg, /rgb\(255, 255, 255\)/);
    assert.equal(chip.fit, 'contain');
    assert.ok(Math.abs(chip.w - chip.h) < 1 && chip.w >= 80, `chip is a circle: ${JSON.stringify(chip)}`);
    assert.ok(parseFloat(chip.radius) >= chip.w / 2 - 1 || chip.radius.includes('%'), `round: ${chip.radius}`);
  });

  // both logo files fail, and a photo is loaded: no chip, no broken icon, layout unchanged, photo kept
  const jpeg = await makeJpeg(600, 800);
  let reference;
  await withEditor({}, async (p) => {
    await p.waitForSelector('#story .logo img');
    reference = await p.evaluate(() => ['.band', '.plate', '.sticker', '.strip', '.window'].map((s) => [...document.querySelectorAll('#story ' + s)].map((e) => {
      const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
    })));
  });
  await withEditor({
    setup: async (context) => { await context.route('**/assets/logos/*', (route) => route.abort()); },
  }, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: jpeg });
    await p.waitForFunction(() => document.querySelector('#story .bg img')?.complete);
    await p.waitForFunction(() => [...document.querySelectorAll('#story .logo')].every((c) => c.offsetParent === null) );
    await p.waitForTimeout(300);
    const state = await p.evaluate(() => ({
      visibleChips: [...document.querySelectorAll('#story .logo')].filter((c) => c.offsetParent !== null).length,
      brokenVisible: [...document.querySelectorAll('#story img')].filter((i) => i.offsetParent !== null && i.complete && i.naturalWidth === 0).length,
      photo: document.querySelectorAll('#story .bg img').length,
      photoOk: document.querySelector('#story .bg img')?.naturalWidth > 0,
      layout: ['.band', '.plate', '.sticker', '.strip', '.window'].map((s) => [...document.querySelectorAll('#story ' + s)].map((e) => {
        const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
      })),
    }));
    assert.equal(state.visibleChips, 0, 'failed logo chips are hidden');
    assert.equal(state.brokenVisible, 0, 'no broken image icon');
    assert.equal(state.photo, 1, 'a logo failure must not clear the user photo');
    assert.equal(state.photoOk, true);
    assert.equal(await p.locator('#error').isVisible(), false, 'no photo error shown');
    assert.deepEqual(state.layout, reference, 'rest of the layout is unchanged');
    // editing re-renders: the chips stay hidden
    await p.fill('[name=title]', 'Judul lain');
    await p.waitForTimeout(200);
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('#story .logo')].filter((c) => c.offsetParent !== null).length), 0);
    assert.equal(await p.locator('#story .bg img').count(), 1);
    // export still works without the logos
    const { buf } = await exportViaButton(p);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
  });
});

test('editor: frame export keeps blurred bands, a crisp window, decor and logos at 1080x1920', async () => {
  const stripes = await makeJpeg(1200, 1600, 'stripes');
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 's.jpg', mimeType: 'image/jpeg', buffer: stripes });
    await p.waitForFunction(() => document.querySelector('#story .bg img')?.complete);
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 2
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    assert.equal(await p.getAttribute('#story', 'data-layout'), 'frame');
    const { buf } = await exportViaButton(p);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    const r = await p.evaluate(async ({ b64 }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const c = document.createElement('canvas');
      c.width = bmp.width; c.height = bmp.height;
      const g = c.getContext('2d');
      g.drawImage(bmp, 0, 0);
      const step = (x0, y0, x1, y1) => {
        const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
        const w = x1 - x0; let sum = 0; let n = 0;
        for (let y = 0; y < y1 - y0; y++) for (let x = 1; x < w; x++) { const i = (y * w + x) * 4; sum += Math.abs(d[i + 1] - d[i - 3]); n++; }
        return sum / n;
      };
      const story = document.getElementById('story').getBoundingClientRect();
      const k = 1080 / story.width;
      const chips = [...document.querySelectorAll('#story .logo')].map((e) => {
        const b = e.getBoundingClientRect();
        const x = Math.round((b.left - story.left) * k + 6); const y = Math.round((b.top - story.top + b.height / 2) * k);
        const px = g.getImageData(x, y, 1, 1).data;
        return [px[0], px[1], px[2]];
      });
      const bright = (x0, y0, x1, y1) => {
        const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data; let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 170 && d[i + 1] > 215 && d[i + 2] > 195) n++;
        return n;
      };
      return {
        window: step(250, 560, 800, 620),
        top: step(450, 5, 640, 85),
        left: step(4, 600, 96, 700),
        right: step(984, 600, 1076, 700),
        bottom: step(600, 1850, 1000, 1900),
        chips,
        mic: bright(4, 20, 120, 190),
      };
    }, { b64: buf.toString('base64') });
    assert.ok(r.window > 6, `window is crisp: ${JSON.stringify(r)}`);
    for (const k of ['top', 'left', 'right', 'bottom']) assert.ok(r[k] < r.window / 4, `${k} band is blurred in the PNG: ${JSON.stringify(r)}`);
    assert.equal(r.chips.length, 2);
    for (const px of r.chips) assert.ok(px.every((v) => v > 225), `logo chip is white in the PNG: ${JSON.stringify(r.chips)}`);
    for (const n of await logoInk(p, buf)) assert.ok(n > 30, `logo artwork is in the PNG, not a plain white chip: ${n}`);
    assert.ok(r.mic > 60, `mic decor is in the PNG: ${r.mic}`);
  });
});

test('frame: the mic body keeps its soft fill (not overridden by the outline style)', async () => {
  await render(frameReport());
  const body = await page.evaluate(() => {
    const rect = document.querySelector('#story .decor g[transform^="translate(62 104)"] > rect');
    const cs = getComputedStyle(rect);
    return { fill: rect.getAttribute('fill'), opacity: rect.getAttribute('fill-opacity'), stroke: rect.getAttribute('stroke'), computedFill: cs.fill };
  });
  assert.equal(body.fill, '#fff');
  assert.equal(body.opacity, '0.16');
  assert.equal(body.stroke, '#fff', 'outline stays');
  assert.notEqual(body.computedFill, 'none');
});

/** Counts non-white pixels inside the central disc of every .logo chip in an exported PNG. */
async function logoInk(p, buf) {
  return p.evaluate(async ({ b64 }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const story = document.getElementById('story').getBoundingClientRect();
    const k = 1080 / story.width;
    return [...document.querySelectorAll('#story .logo')].map((e) => {
      const b = e.getBoundingClientRect();
      const size = Math.round(b.width * k * 0.5);
      const x = Math.round(((b.left + b.right) / 2 - story.left) * k - size / 2);
      const y = Math.round(((b.top + b.bottom) / 2 - story.top) * k - size / 2);
      const d = g.getImageData(x, y, size, size).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] < 215 || d[i + 1] < 215 || d[i + 2] < 215) n++;
      return n;
    });
  }, { b64: buf.toString('base64') });
}

/** Pixel inside each .logo chip but outside its artwork (chip padding, left of the image) in an exported PNG. */
async function logoChipFill(p, buf) {
  return p.evaluate(async ({ b64 }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const story = document.getElementById('story').getBoundingClientRect();
    const k = 1080 / story.width;
    return [...document.querySelectorAll('#story .logo')].map((e) => {
      const b = e.getBoundingClientRect();
      const px = g.getImageData(Math.round((b.left - story.left) * k + 8), Math.round(((b.top + b.bottom) / 2 - story.top) * k), 1, 1).data;
      return [px[0], px[1], px[2]];
    });
  }, { b64: buf.toString('base64') });
}

test('frame: logo chips stay hidden until their image loads, and an early export waits for the logos', async () => {
  await withEditor({
    waitUntil: 'commit', // the load event would otherwise wait for the delayed logos
    setup: async (context) => {
      await context.route('**/assets/logos/*', async (route) => { await new Promise((ok) => setTimeout(ok, 1200)); await route.continue(); });
    },
  }, async (p) => {
    await p.waitForSelector('#story .title');
    const early = await p.evaluate(() => ({
      chips: [...document.querySelectorAll('#story .logo')].length,
      visible: [...document.querySelectorAll('#story .logo')].filter((c) => c.offsetParent !== null).length,
      pill: document.querySelector('#story .logos').offsetParent !== null,
      imgs: document.querySelectorAll('#story .logo img').length,
    }));
    assert.deepEqual(early, { chips: 2, visible: 0, pill: false, imgs: 0 }, 'no empty white discs before the logos load');
    // the export starts while the logos are still loading
    const { buf } = await exportViaButton(p, 30000);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    const ink = await logoInk(p, buf);
    assert.equal(ink.length, 2);
    for (const n of ink) assert.ok(n > 30, `logo is in the PNG, not an empty disc: ${JSON.stringify(ink)}`);
    // without the wait the copy has no chip at all: the dark frosted band would count as "ink", so also
    // require the white chip fill next to the artwork
    const fill = await logoChipFill(p, buf);
    assert.equal(fill.length, 2);
    for (const px of fill) assert.ok(px.every((v) => v > 225), `a white logo chip is in the PNG: ${JSON.stringify(fill)}`);
  });
});

test('frame: a re-render shows already loaded logos at once (no blink while typing)', async () => {
  await render(frameReport());
  await page.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 2
    && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
  // second render in the same task: the images are cached, so nothing may wait for a queued load event
  const sync = await page.evaluate((r) => {
    window.__render(r);
    return {
      pillHidden: document.querySelector('#story .logos').hidden,
      chips: [...document.querySelectorAll('#story .logo')].map((c) => ({ hidden: c.hidden, img: c.querySelectorAll('img').length })),
    };
  }, frameReport());
  assert.equal(sync.pillHidden, false, 'logo pill visible right after the render');
  assert.deepEqual(sync.chips, [{ hidden: false, img: 1 }, { hidden: false, img: 1 }]);
});

test('frame: a transient logo failure is not remembered across re-renders', async () => {
  let calls = 0;
  await withEditor({
    setup: async (context) => {
      await context.route('**/assets/logos/*', (route) => (++calls <= 2 ? route.abort() : route.continue()));
    },
  }, async (p) => {
    await p.waitForTimeout(500);
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('#story .logo')].filter((c) => c.offsetParent !== null).length), 0);
    await p.fill('[name=title]', 'Judul baru');
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 2);
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('#story .logo')].filter((c) => c.offsetParent !== null).length), 2);
  });
});

test('editor: an image error outside the photo never clears the user photo', async () => {
  const jpeg = await makeJpeg(600, 800);
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: jpeg });
    await p.waitForFunction(() => document.querySelector('#story .bg img')?.complete);
    await p.evaluate(() => {
      window.__errored = false;
      const img = new Image();
      img.addEventListener('error', () => { window.__errored = true; });
      img.src = 'assets/logos/does-not-exist.png';
      document.querySelector('#story .strip').appendChild(img);
    });
    await p.waitForFunction(() => window.__errored === true);
    await p.waitForTimeout(200);
    assert.equal(await p.locator('#story .bg img').count(), 1, 'photo kept');
    assert.equal(await p.locator('#error').isVisible(), false, 'no photo error shown');
    assert.notEqual(await p.inputValue('[name=photo]'), '', 'file input kept');
  });
});

// ---------- frame export vs preview (seams, edges, contrast) ----------

/** Raw RGBA of several rectangles of a PNG: [{w, h, data: number[]}] in the order given. */
async function pngRects(buf, rects) {
  return page.evaluate(async ({ b64, rects }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    return rects.map(([x, y, w, h]) => ({ w, h, data: Array.from(g.getImageData(Math.round(x), Math.round(y), w, h).data) }));
  }, { b64: buf.toString('base64'), rects });
}

const luma = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
const meanLuma = ({ data }) => { let s = 0; for (let i = 0; i < data.length; i += 4) s += luma(data, i); return s / (data.length / 4); };
const medianRgb = ({ data }) => [0, 1, 2].map((c) => {
  const v = []; for (let i = c; i < data.length; i += 4) v.push(data[i]);
  return v.sort((a, b) => a - b)[v.length >> 1];
});
/** Mean and max absolute luma difference between neighbouring pixels (both directions). */
function sharpness({ w, h, data }) {
  let sum = 0; let n = 0; let max = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      for (const j of [x + 1 < w ? i + 4 : -1, y + 1 < h ? i + w * 4 : -1]) {
        if (j < 0) continue;
        const d = Math.abs(luma(data, i) - luma(data, j)); sum += d; n++; if (d > max) max = d;
      }
    }
  }
  return { mean: sum / n, max };
}
const channel = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const relLum = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a, b) => { const [hi, lo] = [relLum(a), relLum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
/** "rgb(r, g, b)" or "rgba(r, g, b, a)" over a backdrop -> [r, g, b] */
function cssOver(color, back) {
  const m = color.match(/[\d.]+/g).map(Number);
  const a = m.length > 3 ? m[3] : 1;
  return [0, 1, 2].map((i) => m[i] * a + back[i] * (1 - a));
}

/** Exports the editor's frame layout over a photo kind ('bright', 'photo' or null) and reports where things sit. */
async function exportFrame(kind) {
  const jpeg = kind ? await makeJpeg(1080, 1920, kind) : null;
  let out;
  await withEditor({}, async (p) => {
    if (jpeg) {
      await p.setInputFiles('[name=photo]', { name: 'f.jpg', mimeType: 'image/jpeg', buffer: jpeg });
      await p.waitForFunction(() => document.querySelector('#story .bg img')?.complete);
    }
    await p.fill('[name=location]', 'Balai Desa Kota Karang');
    await p.fill('[name=time]', '09.30 WIB');
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 2
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    const boxes = await p.evaluate(() => {
      const story = document.getElementById('story').getBoundingClientRect();
      const k = 1080 / story.width;
      const box = (sel) => {
        const e = document.querySelector('#story ' + sel);
        const r = e.getBoundingClientRect();
        return { left: (r.left - story.left) * k, top: (r.top - story.top) * k, width: r.width * k, height: r.height * k, color: getComputedStyle(e).color };
      };
      return { plate1: box('.plate-1'), logos: box('.logos'), strip: box('.strip'), title: box('.strip .title'), caption: box('.strip .caption'), program: box('.strip .program') };
    });
    const { buf } = await exportViaButton(p, 40000);
    out = { buf, boxes };
  });
  return out;
}

const OUT_DIR = new URL('./out/', import.meta.url);
async function saveOut(name, buf) {
  const fs = await import('node:fs/promises');
  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(new URL(name, OUT_DIR), buf);
}

for (const [kind, file] of [['photo', 'export-frame.png'], ['bright', 'export-frame-bright.png']]) {
  test(`frame export (${kind === 'photo' ? 'colorful' : kind} photo): no seam on the logo pill, no crisp photo at the edges`, async () => {
    const { buf, boxes } = await exportFrame(kind);
    await saveOut(file, buf);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    const pill = boxes.logos;
    const [pillSeam, top, topRef, edge, edgeRef] = await pngRects(buf, [
      [940, pill.top + pill.height - 9, 80, 5], // pill bottom padding across the window's right edge (x=980); no chip here
      [450, 4, 170, 24],                    // top band, outermost rows
      [450, 60, 170, 24],                   // top band, well inside
      [2, 920, 24, 380],                    // left band, outermost columns
      [70, 920, 24, 380],                   // left band, inner columns
    ]);
    const problems = [];
    const check = (ok, msg) => { if (!ok) problems.push(msg); };
    // photo and band differ, so the pill shows a gradient there; a missing frost layer would show a 1 px step
    const pillStep = sharpness(pillSeam).max;
    check(pillStep < 14, `logo pill seam at x=980: max pixel step ${pillStep.toFixed(1)}`);
    for (const [a, b, name] of [[top, topRef, 'top band'], [edge, edgeRef, 'left band']]) {
      const sa = sharpness(a).mean; const sb = sharpness(b).mean;
      check(sa <= sb * 1.5 + 0.4, `${name}: crisp photo near the canvas edge (edge ${sa.toFixed(2)}, inner ${sb.toFixed(2)})`);
    }
    assert.deepEqual(problems, []);
  });
}

test('frame export: a high-contrast photo does not show through crisp at the canvas edges', async () => {
  const { buf } = await exportFrame('stripes');
  const [top, topRef, bottom, bottomRef, left, leftRef, right, rightRef] = await pngRects(buf, [
    [450, 4, 170, 24], [450, 60, 170, 24],       // top band: outermost rows vs inside
    [400, 1865, 100, 50], [400, 1745, 100, 50],        // bottom band, clear of the sound-wave bars
    [2, 920, 24, 380], [70, 920, 24, 380],          // left band: outermost columns vs inner
    [1054, 700, 24, 280], [986, 700, 24, 280],      // right band (above the dot grid)
  ]);
  const problems = [];
  for (const [a, b, name] of [[top, topRef, 'top'], [bottom, bottomRef, 'bottom'], [left, leftRef, 'left'], [right, rightRef, 'right']]) {
    const sa = sharpness(a).mean; const sb = sharpness(b).mean;
    if (!(sa <= sb * 1.5 + 0.4)) problems.push(`${name} band: crisp photo near the edge (edge ${sa.toFixed(2)}, inner ${sb.toFixed(2)})`);
  }
  assert.deepEqual(problems, []);
});

test('frame export: strip text is readable (>= 4.5:1) over a near-white photo; no-photo export saved', async () => {
  const { buf, boxes } = await exportFrame('bright');
  const rects = ['title', 'caption', 'program'].map((k) => [boxes[k].left, boxes[k].top, Math.round(boxes[k].width), Math.round(boxes[k].height)]);
  const regions = await pngRects(buf, rects);
  const report = {};
  ['title', 'caption', 'program'].forEach((k, i) => {
    const bg = medianRgb(regions[i]); // text covers a minority of the box, so the median is the strip background
    report[k] = { bg, ratio: contrast(cssOver(boxes[k].color, bg), bg) };
    assert.ok(report[k].ratio >= 4.5, `${k} contrast ${report[k].ratio.toFixed(2)}:1 on ${JSON.stringify(bg)}`);
  });
  const none = await exportFrame(null);
  await saveOut('export-frame-nophoto.png', none.buf);
  assert.deepEqual(pngSize(none.buf), { width: 1080, height: 1920 });
});

test('editor: an unreadable photo is dropped with a message and the file input is cleared', async () => {
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not a jpeg at all') });
    await p.waitForFunction(() => document.getElementById('error')?.hidden === false);
    assert.equal(await p.locator('#error').textContent(), 'That photo could not be read. Try a JPEG or PNG.');
    assert.equal(await p.locator('#story .bg img').count(), 0);
    assert.equal(await p.inputValue('[name=photo]'), '');
  });
});

// ---------- clamped text is never cut mid-line ----------

test('clamped text never shrinks below its line clamp (worst-case content, every layout)', async () => {
  const W = 'Wawancara Warga Mengenai Pembangunan Jembatan Gantung Wilayah ';
  const stats = [
    { label: 'Peserta kegiatan hari ini yang hadir', value: '25' },
    { label: 'Warga hadir dalam pertemuan dusun', value: '80' },
    { label: 'Titik kegiatan yang sudah dikunjungi', value: '3' },
    { label: 'Sesi yang berlangsung sepanjang hari', value: '12' },
  ];
  for (const layout of ['frame', 'photo', 'announcement', 'stats']) {
    for (const statsOn of [stats, stats.slice(0, 2)]) {
      await render({
        ...defaultReport(new Date(2026, 11, 13)),
        layout,
        title: W.repeat(4).slice(0, 200),
        caption: 'Keterangan panjang '.repeat(30).slice(0, 400),
        location: 'Kelurahan Kota Karang, Kecamatan Teluk Betung Selatan, Bandar Lampung',
        time: 'Pukul 08.00 WIB sampai dengan 17.00 WIB!',
        dayNo: 123,
        stats: statsOn,
      });
      const rows = await page.evaluate(() => [...document.querySelectorAll('#story .title, #story .caption, #story .tile .label')].map((el) => {
        const cs = getComputedStyle(el);
        return {
          cls: el.className, sh: el.scrollHeight, ch: el.clientHeight, h: el.getBoundingClientRect().height,
          lines: Number.parseInt(cs.webkitLineClamp, 10), lh: Number.parseFloat(cs.lineHeight),
          text: el.textContent.slice(0, 20),
        };
      }));
      assert.ok(rows.length >= 2, `${layout}: clamped elements found`);
      const glass = await page.evaluate(() => {
        const g = document.querySelector('#story .card, #story .strip');
        return { sh: g.scrollHeight, ch: g.clientHeight };
      });
      assert.ok(glass.sh <= glass.ch + 1, `${layout}: card content is clipped by the card: ${JSON.stringify(glass)}`);
      for (const r of rows) {
        const where = `${layout} ${r.cls} "${r.text}" ${JSON.stringify(r)}`;
        assert.ok(Number.isFinite(r.lines) && r.lines > 0, `has a line clamp: ${where}`);
        if (r.sh > r.ch) {
          assert.ok(r.ch >= r.lines * r.lh - 1, `last visible line is cut: ${where}`);
        }
        // the box itself must also keep every line it is allowed to show
        assert.ok(r.h >= Math.min(r.lines, Math.floor(r.sh / r.lh + 0.01)) * r.lh - 1, `box shrunk below its visible lines: ${where}`);
      }
    }
  }
});

// ---------- date text in the card eyebrow ----------

test('safe zone: very long dateText and program stay inside the card and safe zone', async () => {
  const dates = ['x'.repeat(200), 'Senin, 13 Desember 2026 pukul sekian '.repeat(6).slice(0, 200)];
  for (const layout of ['frame', 'photo', 'announcement', 'stats']) {
    for (const dateText of dates) {
      for (const program of ['Program Kerja', 'P'.repeat(120)]) {
        await render({ ...worst(layout), program, dateText });
        const glass = await page.evaluate(() => {
          const r = document.querySelector('#story .card, #story .strip').getBoundingClientRect();
          return { left: r.left, right: r.right };
        });
        for (const b of await textBoxes(page)) {
          const where = `${layout} ${b.cls} ${JSON.stringify(b)}`;
          assert.ok(safeOk(layout, b), where);
        }
        const inCard = await page.evaluate(() => [...document.querySelectorAll('#story .card *, #story .strip *')]
          .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== ''))
          .map((el) => { const r = el.getBoundingClientRect(); return { cls: el.className, left: r.left, right: r.right }; }));
        assert.ok(inCard.length >= 3, `${layout}: card text found`);
        for (const b of inCard) {
          assert.ok(b.left >= glass.left && b.right <= glass.right, `inside card: ${layout} ${JSON.stringify(b)}`);
        }
        const eyebrow = await page.evaluate(() => {
          const e = document.querySelector('#story .eyebrow').getBoundingClientRect();
          const ids = ['.program', '.date'].map((s) => {
            const r = document.querySelector('#story ' + s).getBoundingClientRect();
            return { left: r.left, right: r.right, w: r.width };
          });
          return { left: e.left, right: e.right, program: ids[0], date: ids[1] };
        });
        assert.ok(eyebrow.program.right <= eyebrow.date.left + 0.5, `program and date do not overlap: ${JSON.stringify(eyebrow)}`);
        assert.ok(eyebrow.date.right <= eyebrow.right + 0.5, 'date inside eyebrow row');
        assert.ok(eyebrow.date.w > 40 && eyebrow.program.w > 40, 'both keep some width');
      }
    }
  }
});

// ---------- editor page ----------

const DESKTOP = { width: 1280, height: 900 };

async function openEditor({ viewport = DESKTOP, setup, waitUntil = 'load', fixedTime, contextOptions = {} } = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true, ...contextOptions });
  const p = await context.newPage();
  if (fixedTime) await p.clock.setFixedTime(fixedTime);
  if (setup) await setup(context, p);
  await p.goto(server.url + '/', { waitUntil });
  return { context, p };
}

async function withEditor(opts, fn) {
  const { context, p } = await openEditor(opts);
  try {
    await fn(p, context);
  } finally {
    await context.close();
  }
}

/** Generate a JPEG of the given size inside a throwaway page; nothing binary is committed. */
async function makeJpeg(w, h, kind = 'photo') {
  const b64 = await page.evaluate(({ w, h, kind }) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (kind === 'bright') {
      // a near-white photo with a tan block behind the caption area: the hardest case for white text
      const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#f4f7ff'); grad.addColorStop(1, '#e9ece4');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      g.fillStyle = '#c8b38a'; g.fillRect(w * 0.16, h * 0.44, w * 0.67, h * 0.14);
    } else if (kind === 'stripes') {
      for (let x = 0; x < w; x += 8) { g.fillStyle = (x / 8) % 2 ? '#ffffff' : '#000000'; g.fillRect(x, 0, 8, h); }
    } else {
      const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#ffd166'); grad.addColorStop(0.5, '#ef476f'); grad.addColorStop(1, '#118ab2');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 120; i++) {
        g.fillStyle = `hsl(${rnd() * 360} 80% ${35 + rnd() * 40}%)`;
        g.beginPath(); g.arc(rnd() * w, rnd() * h, w * (0.01 + rnd() * 0.06), 0, 7); g.fill();
      }
    }
    return c.toDataURL('image/jpeg', 0.8).split(',')[1];
  }, { w, h, kind });
  return Buffer.from(b64, 'base64');
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function pngSize(buf) {
  assert.ok(buf.subarray(0, 8).equals(PNG_MAGIC), 'PNG magic bytes');
  assert.equal(buf.subarray(12, 16).toString('latin1'), 'IHDR');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

async function exportViaButton(p, timeout = 20000) {
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout }), p.click('#download')]);
  const file = await dl.path();
  const { readFile } = await import('node:fs/promises');
  return { dl, buf: await readFile(file) };
}

test('editor: prefilled sample copy renders, and edits update live without reload', async () => {
  // pinned clock: the sample date must not depend on when (or around midnight) the test runs
  const fixedTime = new Date(2026, 11, 13, 12, 0, 0);
  await withEditor({ fixedTime }, async (p) => {
    const def = defaultReport(fixedTime);
    await p.waitForSelector('#story .title');
    await p.selectOption('#layout', 'photo'); // .tag and the location chip belong to the photo layout
    await p.waitForSelector('#story[data-layout="photo"] .tag');
    assert.equal(await p.locator('#story .title').textContent(), def.title);
    assert.equal(await p.locator('[name=title]').inputValue(), def.title);
    assert.equal(await p.locator('[name=dateText]').inputValue(), def.dateText);
    assert.equal(await p.locator('[name=program]').inputValue(), def.program);
    assert.equal(await p.locator('#story .tag').textContent(), 'KKN TBS 2027');

    await p.evaluate(() => { window.__marker = 1; });
    await p.fill('[name=title]', 'Posyandu Balita Ceria');
    await p.waitForFunction(() => document.querySelector('#story .title')?.textContent === 'Posyandu Balita Ceria');
    await p.fill('[name=program]', 'Kesehatan');
    await p.fill('[name=dateText]', '14 Desember 2026');
    await p.fill('[name=caption]', '');
    await p.fill('[name=location]', 'Balai Warga');
    await p.fill('[name=time]', '09.00 WIB');
    await p.fill('[name=dayNo]', '4');
    await p.waitForFunction(() => document.querySelector('#story .program')?.textContent === 'Kesehatan');
    assert.equal(await p.locator('#story .date').textContent(), '14 Desember 2026');
    assert.equal(await p.locator('#story .caption').count(), 0);
    const chips = await p.locator('#story .chip-text').allTextContents();
    assert.deepEqual(chips, ['Balai Warga', '09.00 WIB', 'Hari ke-4']);
    await p.fill('[name=location]', '');
    await p.waitForFunction(() => document.querySelectorAll('#story .chip').length === 2);
    assert.equal(await p.evaluate(() => window.__marker), 1, 'no reload happened');
    assert.equal(await p.evaluate(() => typeof window.__render), 'function', '__render hook is kept');
  });
});

test('editor: html in a field renders as literal text', async () => {
  await withEditor({}, async (p) => {
    const evil = '<img src=x onerror=window.__x=1>';
    await p.fill('[name=title]', evil);
    await p.waitForFunction((t) => document.querySelector('#story .title')?.textContent === t, evil);
    await p.waitForTimeout(100);
    assert.equal(await p.evaluate(() => window.__x), undefined);
    assert.equal(await p.locator('#story img[src="x"]').count(), 0);
  });
});

test('editor: layout select switches story layout and shows stats inputs only for stats', async () => {
  await withEditor({}, async (p) => {
    assert.equal(await p.getAttribute('#story', 'data-layout'), 'frame');
    assert.equal(await p.locator('#layout').inputValue(), 'frame');
    assert.deepEqual(await p.locator('#layout option').evaluateAll((os) => os.map((o) => o.value)), ['frame', 'photo', 'announcement', 'stats']);
    for (const n of [1, 2, 3, 4]) {
      assert.equal(await p.locator(`[name=statLabel${n}]`).isVisible(), false, `statLabel${n} hidden`);
      assert.equal(await p.locator(`[name=statValue${n}]`).isVisible(), false, `statValue${n} hidden`);
    }
    await p.selectOption('#layout', 'stats');
    await p.waitForSelector('#story[data-layout="stats"]');
    for (const n of [1, 2, 3, 4]) {
      assert.equal(await p.locator(`[name=statLabel${n}]`).isVisible(), true, `statLabel${n} shown`);
      assert.equal(await p.locator(`[name=statValue${n}]`).isVisible(), true, `statValue${n} shown`);
    }
    assert.equal(await p.locator('#story .tile').count(), 3, 'three prefilled sample rows');
    await p.fill('[name=statLabel4]', 'Sesi');
    await p.fill('[name=statValue4]', '12');
    await p.waitForFunction(() => document.querySelectorAll('#story .tile').length === 4);
    await p.fill('[name=statValue1]', '');
    await p.waitForFunction(() => document.querySelectorAll('#story .tile').length === 3);
    await p.selectOption('#layout', 'announcement');
    await p.waitForSelector('#story[data-layout="announcement"]');
    assert.equal(await p.locator('[name=statValue1]').isVisible(), false);
  });
});

test('editor: export downloads a 1080x1920 PNG with a timestamped name', async () => {
  await withEditor({}, async (p) => {
    const { dl, buf } = await exportViaButton(p);
    assert.match(dl.suggestedFilename(), /^live-report-\d{8}-\d{4}\.png$/);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    assert.equal(await p.locator('#download').isDisabled(), false, 'button re-enabled after export');
    assert.equal(await p.locator('#error').isVisible(), false, 'no error shown');
  });
});

test('editor: download button is disabled while exporting', async () => {
  await withEditor({}, async (p) => {
    const dl = p.waitForEvent('download', { timeout: 20000 });
    await p.click('#download');
    assert.equal(await p.locator('#download').isDisabled(), true);
    await dl;
    await p.waitForFunction(() => !document.querySelector('#download').disabled);
  });
});

test('editor: a failing export shows a visible error and re-enables the button', async () => {
  await withEditor({}, async (p) => {
    await p.evaluate(() => { window.htmlToImage.toPng = async () => { throw new Error('boom'); }; });
    await p.click('#download');
    await p.waitForSelector('#error:not([hidden])');
    assert.match(await p.locator('#error').textContent(), /boom|failed|could not/i);
    assert.equal(await p.locator('#download').isDisabled(), false);
  });
});

test('editor: large 4000x6000 photo covers the story and exports fast', async () => {
  const jpeg = await makeJpeg(4000, 6000);
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'big.jpg', mimeType: 'image/jpeg', buffer: jpeg });
    await p.waitForFunction(() => {
      const img = document.querySelector('#story .bg img');
      return img && img.complete && img.naturalWidth === 4000;
    });
    assert.equal(await p.evaluate(() => document.querySelector('#story .bg img').naturalHeight), 6000);
    assert.match(await p.evaluate(() => document.querySelector('#story .bg img').src), /^blob:/);
    const fit = await p.evaluate(() => getComputedStyle(document.querySelector('#story .bg img')).objectFit);
    assert.equal(fit, 'cover');

    const t0 = Date.now();
    const { buf } = await exportViaButton(p, 20000);
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 20000, `export took ${elapsed}ms`);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
  });
});

test('editor: choosing another photo revokes the previous object URL; clearing returns to gradient', async () => {
  const a = await makeJpeg(600, 800);
  const b = await makeJpeg(800, 600);
  await withEditor({
    setup: async (_c, p) => {
      await p.addInitScript(() => {
        window.__revoked = [];
        const orig = URL.revokeObjectURL.bind(URL);
        URL.revokeObjectURL = (u) => { window.__revoked.push(u); orig(u); };
      });
    },
  }, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: a });
    await p.waitForSelector('#story .bg img');
    const first = await p.evaluate(() => document.querySelector('#story .bg img').src);
    await p.setInputFiles('[name=photo]', { name: 'b.jpg', mimeType: 'image/jpeg', buffer: b });
    await p.waitForFunction((u) => document.querySelector('#story .bg img')?.src !== u, first);
    assert.ok((await p.evaluate(() => window.__revoked)).includes(first), 'previous URL revoked');
    await p.setInputFiles('[name=photo]', []);
    await p.waitForFunction(() => !document.querySelector('#story .bg img'));
  });
});

test('editor: export waits for the font (font file delayed 1.5s)', async () => {
  await withEditor({
    waitUntil: 'domcontentloaded',
    setup: async (context) => {
      await context.route('**/fonts/inter-var.woff2', async (route) => {
        await new Promise((r) => setTimeout(r, 1500));
        await route.continue();
      });
    },
  }, async (p) => {
    const { buf } = await exportViaButton(p, 30000);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    assert.equal(await p.evaluate(() => document.fonts.check('700 40px Inter')), true);
  });
});

test('editor: phone viewport scales the preview to fit and keeps Download reachable', async () => {
  await withEditor({ viewport: { width: 390, height: 844 } }, async (p) => {
    await p.waitForSelector('#story .title');
    const box = await p.evaluate(() => {
      const r = document.getElementById('story').getBoundingClientRect();
      return { left: r.left, width: r.width, height: r.height, scrollWidth: document.documentElement.scrollWidth };
    });
    assert.ok(box.width <= 390, `story width ${box.width}`);
    assert.ok(box.width > 200, `story is not collapsed: ${box.width}`);
    assert.ok(Math.abs(box.height / box.width - 1920 / 1080) < 0.01, 'aspect ratio kept');
    assert.ok(box.left >= 0);
    assert.ok(box.scrollWidth <= 390, `no horizontal scroll: ${box.scrollWidth}`);
    const btn = await p.locator('#download').boundingBox();
    assert.ok(btn.x >= 0 && btn.x + btn.width <= 390, `download inside viewport: ${JSON.stringify(btn)}`);
    assert.ok(btn.height >= 44, 'large tap target');
    await p.click('#download', { trial: true });
  });
});

test('editor: stage resizes the preview when the viewport changes', async () => {
  await withEditor({ viewport: { width: 390, height: 844 } }, async (p) => {
    const w1 = await p.evaluate(() => document.getElementById('story').getBoundingClientRect().width);
    await p.setViewportSize({ width: 700, height: 900 });
    await p.waitForFunction((w) => document.getElementById('story').getBoundingClientRect().width > w + 50, w1);
    assert.ok((await p.evaluate(() => document.documentElement.scrollWidth)) <= 700);
  });
});

test('editor: exported glass keeps its blur (matches the on-screen look)', async () => {
  const stripes = await makeJpeg(1200, 1600, 'stripes');
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 's.jpg', mimeType: 'image/jpeg', buffer: stripes });
    await p.waitForFunction(() => document.querySelector('#story .bg img')?.complete);
    await p.selectOption('#layout', 'photo');
    await p.waitForSelector('#story[data-layout="photo"] .glass.card');
    await p.fill('[name=caption]', '');
    await p.fill('[name=title]', 'Blur');
    const { buf } = await exportViaButton(p);
    const b64 = buf.toString('base64');
    // Mean horizontal pixel step in a strip behind the card padding vs a strip of plain photo.
    const result = await p.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const c = document.createElement('canvas');
      c.width = bmp.width; c.height = bmp.height;
      const g = c.getContext('2d');
      g.drawImage(bmp, 0, 0);
      const step = (y0, y1, x0, x1) => {
        const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
        const w = x1 - x0; let sum = 0; let n = 0;
        for (let y = 0; y < y1 - y0; y++) for (let x = 1; x < w; x++) {
          const i = (y * w + x) * 4;
          sum += Math.abs(d[i + 1] - d[i - 3]); n++;
        }
        return sum / n;
      };
      const card = document.querySelector('#story .glass').getBoundingClientRect();
      const story = document.getElementById('story').getBoundingClientRect();
      const k = 1080 / story.width;
      const bottom = (card.bottom - story.top) * k;
      return { sharp: step(1700, 1740, 100, 980), glass: step(Math.round(bottom - 40), Math.round(bottom - 12), 100, 980) };
    }, b64);
    assert.ok(result.sharp > 6, `photo strip is sharp: ${JSON.stringify(result)}`);
    assert.ok(result.glass < result.sharp / 4, `glass strip is blurred in the PNG: ${JSON.stringify(result)}`);
  });
});

// ---------- share flow on phones ----------

const PHONE = { viewport: { width: 390, height: 844 }, contextOptions: { hasTouch: true, isMobile: true } };

/** Stubs navigator.canShare/share; `modes` lists how each call ends: 'ok' or a DOMException name. */
function stubShare(modes) {
  return async (context) => {
    await context.addInitScript((modes) => {
      window.__shares = [];
      navigator.canShare = () => true;
      navigator.share = (data) => {
        const mode = modes[Math.min(window.__shares.length, modes.length - 1)];
        // window.event only exists while a listener runs synchronously: proves no await came first
        window.__shares.push({
          names: data.files.map((f) => f.name),
          types: data.files.map((f) => f.type),
          sizes: data.files.map((f) => f.size),
          sync: !!window.event && window.event.type === 'click',
        });
        return mode === 'ok' ? Promise.resolve() : Promise.reject(new DOMException('stub', mode));
      };
    }, modes);
  };
}

async function withPhone(modes, fn) {
  await withEditor({ ...PHONE, setup: stubShare(modes) }, async (p, context) => {
    const downloads = [];
    p.on('download', (d) => downloads.push(d.suggestedFilename()));
    assert.equal(await p.evaluate(() => matchMedia('(pointer: coarse)').matches), true, 'touch emulation active');
    await fn(p, downloads);
  });
}

const shares = (p) => p.evaluate(() => window.__shares);
const label = (p) => p.locator('#download').textContent();

test('share: NotAllowedError keeps the image, relabels the button, and the next tap shares synchronously', async () => {
  await withPhone(['NotAllowedError', 'ok'], async (p, downloads) => {
    await p.tap('#download');
    await p.waitForFunction(() => document.querySelector('#download').textContent === 'Share / Save image');
    assert.equal(await p.locator('#notice').isVisible(), true, 'visible hint');
    assert.equal(await p.locator('#error').isVisible(), false);
    assert.equal(await p.locator('#download').isDisabled(), false);
    let s = await shares(p);
    assert.equal(s.length, 1);
    assert.equal(s[0].sync, false, 'the first share happens after the async export');
    await p.waitForTimeout(300);
    assert.deepEqual(downloads, [], 'no silent download');

    await p.tap('#download');
    await p.waitForFunction(() => window.__shares.length === 2);
    s = await shares(p);
    assert.equal(s[1].sync, true, 'second share is called synchronously inside the tap');
    assert.match(s[1].names[0], /^live-report-\d{8}-\d{4}\.png$/);
    assert.equal(s[1].types[0], 'image/png');
    assert.ok(s[1].sizes[0] > 1000, 'cached blob is passed');
    await p.waitForFunction(() => document.querySelector('#download').textContent === 'Download PNG');
    assert.equal(await p.locator('#notice').isVisible(), false);
    assert.equal(await p.locator('#error').isVisible(), false);
    await p.waitForTimeout(300);
    assert.deepEqual(downloads, []);
  });
});

test('share: when the second share fails too, it downloads and says so', async () => {
  await withPhone(['NotAllowedError', 'NotAllowedError'], async (p, downloads) => {
    await p.tap('#download');
    await p.waitForFunction(() => document.querySelector('#download').textContent === 'Share / Save image');
    await p.tap('#download');
    await p.waitForFunction(() => window.__shares.length === 2);
    await p.waitForFunction(() => document.querySelector('#notice:not([hidden])')?.textContent.includes('downloads'));
    await p.waitForTimeout(300);
    assert.equal(downloads.length, 1);
    assert.match(downloads[0], /^live-report-\d{8}-\d{4}\.png$/);
    assert.equal(await label(p), 'Download PNG');
  });
});

test('share: AbortError is not an error and does not download', async () => {
  await withPhone(['AbortError'], async (p, downloads) => {
    await p.tap('#download');
    await p.waitForFunction(() => window.__shares.length === 1);
    await p.waitForFunction(() => !document.querySelector('#download').disabled);
    await p.waitForTimeout(300);
    assert.equal(await p.locator('#error').isVisible(), false);
    assert.equal(await p.locator('#notice').isVisible(), false);
    assert.equal(await label(p), 'Download PNG');
    assert.deepEqual(downloads, []);
  });
});

test('share: a successful share does not download', async () => {
  await withPhone(['ok'], async (p, downloads) => {
    await p.tap('#download');
    await p.waitForFunction(() => window.__shares.length === 1);
    await p.waitForFunction(() => !document.querySelector('#download').disabled);
    await p.waitForTimeout(300);
    assert.equal(await p.locator('#error').isVisible(), false);
    assert.equal(await p.locator('#notice').isVisible(), false);
    assert.equal(await label(p), 'Download PNG');
    assert.deepEqual(downloads, []);
  });
});

test('share: editing a field drops the cached image and resets the label', async () => {
  await withPhone(['NotAllowedError', 'ok'], async (p, downloads) => {
    await p.tap('#download');
    await p.waitForFunction(() => document.querySelector('#download').textContent === 'Share / Save image');
    await p.fill('[name=title]', 'Judul baru');
    await p.waitForFunction(() => document.querySelector('#download').textContent === 'Download PNG');
    assert.equal(await p.locator('#notice').isVisible(), false);
    await p.tap('#download'); // exports again instead of sharing the stale image
    await p.waitForFunction(() => window.__shares.length === 2);
    const s = await shares(p);
    assert.equal(s[1].sync, false, 'a fresh export, not the cached blob');
    assert.deepEqual(downloads, []);
  });
});

// ---------- export cleanup ----------

test('export: emptying every field while a photo export is in flight still cleans up', async () => {
  const jpeg = await makeJpeg(1200, 1600);
  await withEditor({
    setup: async (context) => {
      // widen the window between cloning the story and finishing the copy
      await context.addInitScript(() => {
        const orig = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = function (cb, ...rest) {
          setTimeout(() => orig.call(this, cb, ...rest), 600);
        };
      });
    },
  }, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: jpeg });
    await p.waitForFunction(() => document.querySelector('#story .bg img')?.complete);
    const outcome = Promise.race([
      p.waitForEvent('download', { timeout: 20000 }).then(() => 'download'),
      p.waitForSelector('#error:not([hidden])', { timeout: 20000 }).then(() => 'error'),
    ]);
    await p.click('#download');
    await p.waitForSelector('body > div[aria-hidden="true"]', { state: 'attached' });
    for (const name of ['program', 'title', 'caption', 'location', 'time', 'dayNo', 'dateText']) await p.fill(`[name=${name}]`, '');
    await p.setInputFiles('[name=photo]', []);
    assert.ok(['download', 'error'].includes(await outcome));
    await p.waitForFunction(() => !document.querySelector('#download').disabled);
    assert.equal(await p.evaluate(() => document.querySelectorAll('#story').length), 1, 'no leftover story copy');
    assert.equal(await p.evaluate(() => document.querySelectorAll('body > div[aria-hidden="true"]').length), 0, 'no off-screen host');
  });
});

test('export: clamped text is ellipsized in the copy handed to html-to-image', async () => {
  const W = 'Wawancara Warga Mengenai Pembangunan Jembatan Gantung Wilayah ';
  const longTitle = W.repeat(4).slice(0, 200);
  await withEditor({}, async (p) => {
    await p.evaluate(() => {
      window.__captured = null;
      // 1x1 transparent PNG: only the DOM given to the library matters here
      const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      window.htmlToImage.toPng = async (node) => {
        const out = {};
        for (const sel of ['.title', '.caption']) {
          const el = node.querySelector(sel);
          if (!el) continue;
          const cs = getComputedStyle(el);
          out[sel] = { text: el.textContent, h: el.getBoundingClientRect().height, lh: Number.parseFloat(cs.lineHeight), lines: Number.parseInt(getComputedStyle(document.querySelector('#story ' + sel)).webkitLineClamp, 10), display: cs.display };
        }
        window.__captured = out;
        return PIXEL;
      };
    });
    // short copy: untouched
    await p.click('#download');
    await p.waitForFunction(() => window.__captured && !document.querySelector('#download').disabled);
    let cap = await p.evaluate(() => window.__captured);
    assert.equal(cap['.title'].text, await p.locator('#story .title').textContent());
    assert.doesNotMatch(cap['.title'].text, /\u2026/);

    await p.selectOption('#layout', 'announcement');
    await p.fill('[name=title]', longTitle);
    await p.fill('[name=caption]', 'Keterangan panjang '.repeat(30).slice(0, 400));
    await p.evaluate(() => { window.__captured = null; });
    await p.click('#download');
    await p.waitForFunction(() => window.__captured && !document.querySelector('#download').disabled);
    cap = await p.evaluate(() => window.__captured);
    for (const sel of ['.title', '.caption']) {
      const c = cap[sel];
      assert.match(c.text, /\u2026$/, `${sel} ends with an ellipsis`);
      assert.ok(c.h <= c.lines * c.lh + 1, `${sel} fits its ${c.lines} lines: ${JSON.stringify(c)}`);
      assert.ok(c.h >= c.lines * c.lh - 1, `${sel} uses all ${c.lines} lines: ${JSON.stringify(c)}`);
      assert.equal(c.display, 'block', 'clamp no longer depends on display:-webkit-box');
    }
  });
});
