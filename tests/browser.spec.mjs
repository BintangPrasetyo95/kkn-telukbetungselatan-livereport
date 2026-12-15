import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';
import { routeThree } from './three-route.mjs';
import { defaultReport } from '../js/model.js';
import { docFrames, DOCS_AREA, DOCS_CAPTION } from '../js/docs.js';
import { FLOATS, floatAt } from '../js/float.js';
import { ENTER, ENTER_END } from '../js/enter.js';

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
  // reduced motion: the assets float on the live page, and these tests measure exact positions, so they see the layout at rest
  page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, reducedMotion: 'reduce' });
  await routeThree(page);   // three.js comes from a CDN link; tests answer it from node_modules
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
      if (el.closest('.intro')) continue;   // the entrance's lettering exists only while it plays
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
      if (!hasText) continue;
      const r = el.getBoundingClientRect();
      out.push({ cls: el.className, text: el.textContent.slice(0, 30), top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    }
    return out;
  });
}

/** Text stays inside the Instagram safe zone. The holographic frame deliberately follows the reference
 * artwork instead (title at the top, info bar at the bottom), so only the canvas edges limit it. */
function safeOk(layout, b) {
  if (layout === 'frame') return b.left >= 30 && b.right <= 1050 && b.top >= -40 && b.bottom <= 1920;   // margins scale with the frame's 0.75
  return b.left >= 60 && b.right <= 1020 && b.top >= 250 && b.bottom <= 1580;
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

test('no photo: bg shows the placeholder picture; with a photo the img is the photo', async () => {
  const base = { ...defaultReport(new Date(2026, 11, 13)), layout: 'photo' };
  await render({ ...base, photoUrl: null });
  assert.equal(await page.locator('#story .bg img.placeholder').count(), 1);
  assert.match(await page.locator('#story .bg img').getAttribute('src'), /assets\/placeholder\.png$/);
  await page.waitForFunction(() => document.querySelector('#story .bg img')?.naturalWidth > 0);
  assert.equal(await page.locator('#story .title').isVisible(), true);

  await render({ ...base, photoUrl: PIXEL });
  assert.equal(await page.locator('#story .bg img').count(), 1);
  assert.equal(await page.locator('#story .bg img.placeholder').count(), 0);
  assert.equal(await page.locator('#story .bg img').getAttribute('src'), PIXEL);
  assert.equal(await page.locator('#story .title').isVisible(), true);
  // layouts that never use a photo show no image at all
  await render({ ...base, layout: 'announcement', photoUrl: null });
  assert.equal(await page.locator('#story .bg img').count(), 0);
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
  await render({ ...defaultReport(new Date(2026, 11, 13)), layout: 'photo', title: evil });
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
  const report = frameReport({ instagram: '@kkn_tbs_2027' });
  await render(report);
  assert.equal(await page.getAttribute('#story', 'data-layout'), 'frame');
  for (const sel of ['.scrim', 'svg.decor', 'svg.hero-title', '.tag-lime', 'svg.brand', '.infos', '.bar', '.datetile', '.glass.logos']) {
    assert.equal(await page.locator('#story ' + sel).count(), 1, sel);
  }
  assert.equal(await page.getAttribute('#story .decor', 'aria-hidden'), 'true');
  assert.equal(await page.getAttribute('#story .brand', 'aria-hidden'), 'true');
  assert.equal(await page.locator('#story .tag-lime').textContent(), 'REPORT');
  assert.equal(await page.locator('#story .hero-title').evaluate((e) => e.textContent.includes('Live')), true, 'script word');
  assert.equal(await page.locator('#story .logos .logo').count(), 3);
  // the brand is a sticker pile, not a glass card
  assert.deepEqual(await page.locator('#story .brand text').allTextContents(), ['TELUK BETUNG SELATAN', 'PERIODE', '1', 'KKN', '2027']);
  assert.equal(await page.locator('#story .cardcap').count(), 0);
  // earlier chrome is gone
  for (const sel of ['.band', '.window', '.strip', '.plate', '.sticker', '.top', '.card', '.stage', '.cardcap']) assert.equal(await page.locator('#story ' + sel).count(), 0, sel);

  // the title is wrapped into upper-case lines that carry every word
  const lines = await page.locator('#story .hero-title .title-line').evaluateAll((gs) => gs.map((g) => g.querySelector('text:last-child').textContent));
  assert.ok(lines.length >= 1 && lines.length <= 4, `lines: ${lines}`);
  assert.equal(lines.join(' '), report.title.toUpperCase());

  // detail stickers: location, time, day; the program label is not shown in Frame
  assert.deepEqual(await page.locator('#story .infos .info-text').allTextContents(), ['Kota Karang', '09.30 WIB', 'Hari ke-12']);
  assert.equal(await page.evaluate(() => document.getElementById('story').textContent.includes('Program Kerja')), false);

  // bottom bar: Instagram
  assert.equal(await page.locator('#story .bar .ig-mark').count(), 1);
  assert.equal(await page.locator('#story .bar .bar-handle').textContent(), '@kkn_tbs_2027');
  // the real account name fits on one line without being cut
  await render(frameReport({ instagram: '@kkn.unilatelukbetung_2027' }));
  assert.equal(await page.locator('#story .bar .bar-handle').textContent(), '@kkn.unilatelukbetung_2027');
  assert.equal(await page.locator('#story .bar .bar-handle').evaluate((e) => e.scrollWidth <= e.clientWidth), true, 'handle is not ellipsized');
  assert.equal(await page.locator('#story .bar .bar-sub').count(), 0, 'no follow line');
  assert.equal(await page.locator('#story .bar').evaluate((e) => e.textContent.includes('Ikuti')), false);

  // date tile from the structured date (13 Dec 2026 is a Sunday)
  assert.deepEqual(await page.locator('#story .datetile > div').allTextContents(), ['DES 2026', '13', 'MINGGU']);

  const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1, `${msg}: ${a} vs ${b}`);
  const bar = await boxOf('.bar'); const tile = await boxOf('.datetile'); const pill = await boxOf('.logos');
  near(bar.left, 0, 'bar left'); near(bar.right, 1080, 'bar right'); near(bar.top, 1776, 'bar top'); near(bar.bottom, 1920, 'bar bottom');
  assert.ok(tile.top < bar.top && tile.bottom > bar.top && tile.bottom < bar.bottom, `date tile rises out of the bar ${JSON.stringify(tile)}`);
  assert.ok(Math.abs(pill.right - 1080) <= 1, 'logo pill is flush to the right edge');
  const brand = await boxOf('.brand');
  assert.ok(brand.right < tile.left + 40 && brand.bottom <= bar.top + 4, `brand stickers sit left of the date tile, above the bar ${JSON.stringify(brand)}`);
  const hero = await boxOf('.hero-title');
  assert.ok(hero.bottom <= 420, `hero ends by y 420 so the photo keeps the space: ${hero.bottom}`);
  const display = await page.evaluate(() => ['.bar-handle', '.dt-big', '.tag-lime', '.info'].map((q) => getComputedStyle(document.querySelector('#story ' + q)).fontFamily));
  for (const f of display) assert.match(f, /^"?(Bricolage|Unbounded|Inter)/, 'display faces');
});

test('frame: text stays on the canvas and nothing overlaps, with worst-case content', async () => {
  for (const photoUrl of [null, PIXEL]) {
    await render({ ...worst('frame'), photoUrl, date: '2026-12-13', instagram: 'a_very_long_account_name_here_x' });
    for (const b of await textBoxes(page)) {
      assert.ok(safeOk('frame', b), `text on the canvas: ${b.cls} "${b.text}" ${JSON.stringify(b)}`);
    }
    const items = {
      hero: await boxOf('.hero-title'), brand: await boxOf('.brand'), infos: await boxOf('.infos'), bar: await boxOf('.bar'),
      tile: await boxOf('.datetile'), logos: await boxOf('.logos'), barText: await boxOf('.ig-text'),
    };
    const pairs = [['hero', 'infos'], ['hero', 'brand'], ['hero', 'logos'], ['hero', 'tile'], ['infos', 'brand'], ['infos', 'tile'], ['infos', 'logos'], ['brand', 'logos'], ['logos', 'tile'], ['barText', 'tile']];
    for (const [a, b] of pairs) assert.ok(!overlaps(items[a], items[b]), `${a} overlaps ${b}: ${JSON.stringify([items[a], items[b]])}`);
    assert.ok(items.barText.top >= items.bar.top && items.barText.bottom <= items.bar.bottom, 'bar text inside the bar');
    assert.ok(items.infos.top >= items.hero.bottom, `detail stickers stay below the hero: ${items.infos.top} vs ${items.hero.bottom}`);
    assert.ok(items.hero.bottom <= 420, `hero bottom ${items.hero.bottom}`);
    // the photo's middle zone stays clear: top block ends by 520, bottom block starts after 1300 (two compact chip rows at most)
    assert.ok(items.infos.top >= 1240 && items.infos.bottom - items.infos.top < 140, `chips are at most two rows below y 1240: ${JSON.stringify(items.infos)}`);
    assert.ok(items.brand.top >= 1380 && items.brand.bottom <= items.bar.top - 40, `brand stickers sit above the bar with a gap: ${JSON.stringify(items.brand)}`);
  }
});

test('frame: three long orange cloth strips run behind the green assets and off the canvas', async () => {
  await render({ ...worst('frame'), photoUrl: PIXEL });
  const read = () => page.evaluate(() => {
    const story = document.querySelector('#story').getBoundingClientRect();
    const s = 1080 / story.width;
    const svg = document.querySelector('#story .decor');
    const kids = [...svg.children];
    const clothes = [...svg.querySelectorAll('g.cloth')].map((g) => {
      const r = g.getBoundingClientRect();
      const wrap = g.parentElement === svg ? g : g.parentElement; // the top strips sit in one wrapper
      return {
        from: g.dataset.from.split(',').map(Number), to: g.dataset.to.split(',').map(Number),
        top: (r.top - story.top) * s, bottom: (r.bottom - story.top) * s, polygons: g.querySelectorAll('polygon').length,
        order: kids.indexOf(wrap), orange: /rgb\((2[0-3]\d|1[6-9]\d),(1[0-6]\d|[5-9]\d),\d+\)/.test(g.innerHTML),
      };
    });
    const cluster = kids.findIndex((n) => n.dataset.float === 'giants');   // the green cluster starts with the giants
    const bar = kids.findIndex((n) => n.classList.contains('low-static')); // the glass bar bottom left and the pearl
    const hero = document.querySelector('#story .hero');
    const decorBeforeText = !!(svg.compareDocumentPosition(hero) & Node.DOCUMENT_POSITION_FOLLOWING);
    return { clothes, cluster, bar, decorBeforeText, html: svg.innerHTML };
  });
  const first = await read();
  assert.equal(first.clothes.length, 3, 'two strips on top and one below');
  const outside = ([x, y]) => x < 0 || x > 1080 || y < 0 || y > 1920;
  const edge = ([x, y]) => (x < 0 ? 'left' : x > 1080 ? 'right' : y < 0 ? 'top' : 'bottom');
  const routes = first.clothes.map((c) => {
    assert.ok(outside(c.from) && outside(c.to), `both ends leave the canvas: ${JSON.stringify([c.from, c.to])}`);
    assert.ok(c.polygons >= 200, `drawn from many shaded quads: ${c.polygons}`);
    assert.ok(c.orange, 'the cloth is orange');
    return `${edge(c.from)}>${edge(c.to)}`;
  });
  assert.equal(new Set(routes).size, 3, `three different routes: ${routes}`);
  const top = first.clothes.filter((c) => c.bottom < 700);
  const low = first.clothes.filter((c) => c.top > 1000);
  assert.equal(top.length, 2, 'two strips in the top block');
  assert.equal(low.length, 1, 'one strip in the lower part');
  for (const c of top) assert.ok(c.bottom <= 345, `a top strip stays in the top block: ${c.bottom}`);
  assert.ok(low[0].top >= 1380 && low[0].bottom <= 1760, `the lower strip stays between the chips and the bar: ${low[0].top}..${low[0].bottom}`);
  // paint order: the cloth is under the green top cluster, and the whole decor is under the text
  for (const c of top) assert.ok(c.order < first.cluster, 'top cloth is drawn before (behind) the green cluster');
  assert.ok(low[0].order < first.bar, 'the lower cloth is drawn before (behind) the bottom shapes');
  assert.ok(first.decorBeforeText, 'the decor is under the title text');
  await render({ ...worst('frame'), photoUrl: PIXEL });
  assert.equal((await read()).html, first.html, 'the same seed draws the same strips');
});

test('frame: empty fields leave out their parts, no undefined/null', async () => {
  await render(frameReport({ title: '', caption: '', location: '', time: '', dayNo: null, date: '', program: '', instagram: '' }));
  for (const sel of ['.infos', '.datetile', '.title-line', '.ig-mark']) assert.equal(await page.locator('#story ' + sel).count(), 0, sel);
  for (const sel of ['.hero-title', '.tag-lime', '.brand', '.bar']) assert.equal(await page.locator('#story ' + sel).count(), 1, sel);
  assert.equal(await page.locator('#story .bar .bar-handle').textContent(), 'KKN TBS 2027', 'no handle: the bar shows the fixed tag');
  assert.doesNotMatch(await page.evaluate(() => document.getElementById('story').innerText + document.querySelector('#story .hero-title').textContent), /undefined|null/);
  // whitespace-only counts as empty; an impossible date gives no tile; a pasted URL becomes a handle
  await render(frameReport({ title: '  ', caption: ' ', location: '   ', time: ' ', dayNo: null, date: '2026-02-31', program: ' ', instagram: ' https://www.instagram.com/kkn.tbs/ ' }));
  for (const sel of ['.infos', '.datetile', '.title-line']) assert.equal(await page.locator('#story ' + sel).count(), 0, sel);
  assert.equal(await page.locator('#story .bar .bar-handle').textContent(), '@kkn.tbs');
  // a lone location is enough for one sticker, with no empty ones next to it
  await render(frameReport({ title: 'A', location: 'Balai Desa', time: '', dayNo: null, program: '' }));
  assert.deepEqual(await page.locator('#story .infos .info-text').allTextContents(), ['Balai Desa']);
});

test('frame: the title is literal text, and long titles stay within four lines', async () => {
  const evil = '<img src=x onerror=window.__x=1>';
  await render(frameReport({ title: evil }));
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => window.__x), undefined);
  assert.equal(await page.locator('#story img[src="x"]').count(), 0);
  const shown = await page.locator('#story .hero-title .title-line text:last-child').allTextContents();
  assert.equal(shown.join('').replace(/\s/g, ''), evil.toUpperCase().replace(/\s/g, ''), 'markup shows as letters (long words are split across lines)');
  for (const title of ['A', 'KKN', 'Gotong Royong', 'x'.repeat(200), 'Wawancara Warga Mengenai Pembangunan Jembatan Gantung Wilayah '.repeat(4).slice(0, 200)]) {
    await render(frameReport({ title }));
    const n = await page.locator('#story .hero-title .title-line').count();
    assert.ok(n >= 1 && n <= 4, `${title.slice(0, 20)}: ${n} lines`);
    const h = (await boxOf('.hero-title')).bottom;
    assert.ok(h <= 420, `${title.slice(0, 20)}: hero bottom ${h}`);
  }
});

test('frame: photo fills .bg (cover, EXIF-aware); no photo shows the placeholder picture', async () => {
  await render(frameReport({ photoUrl: null }));
  assert.equal(await page.locator('#story .bg img.placeholder').count(), 1);
  assert.equal(await page.locator('#story .hero-title').isVisible(), true);
  assert.equal(await page.locator('#story .bar').isVisible(), true);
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

test('frame: only the logo pill blurs the backdrop', async () => {
  await render(frameReport({ photoUrl: PIXEL }));
  const blur = await page.evaluate(() => {
    const f = (q) => { const cs = getComputedStyle(document.querySelector('#story ' + q)); return cs.backdropFilter || cs.webkitBackdropFilter || 'none'; };
    return { tile: f('.datetile'), logos: f('.logos'), bar: f('.bar'), tag: f('.tag-lime'), decor: f('.decor'), brand: f('.brand'), info: f('.info') };
  });
  assert.match(blur.logos, /blur/, 'logos');
  for (const k of ['tile', 'bar', 'tag', 'decor', 'brand', 'info']) assert.ok(!/blur/.test(blur[k]), `${k} is plain paint so the PNG matches`);
});

test('frame: logos load into white round chips; a failed logo file hides its chip and keeps the photo', async () => {
  // normal: all three logo files load, contained inside a white round chip
  await withEditor({}, async (p) => {
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    const chip = await p.evaluate(() => {
      const el = document.querySelector('#story .logo');
      const cs = getComputedStyle(el);
      const img = getComputedStyle(el.querySelector('img'));
      return { bg: cs.backgroundColor, radius: cs.borderRadius, fit: img.objectFit, w: parseFloat(cs.width), h: parseFloat(cs.height) };
    });
    assert.match(chip.bg, /rgb\(255, 255, 255\)/);
    assert.equal(chip.fit, 'contain');
    assert.ok(Math.abs(chip.w - chip.h) < 1 && chip.w >= 70, `chip is a circle: ${JSON.stringify(chip)}`);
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

// ---------- docs layout ----------

const docsReport = (n, over = {}) => ({
  ...frameReport(), layout: 'docs', photoUrls: Array.from({ length: n }, () => PIXEL), ...over,
});
/** The frames as drawn: unrotated box, tilt and the four rotated corners, read from the DOM. */
const docFrameBoxes = () => page.evaluate(() => [...document.querySelectorAll('#story .doc-photos .doc-photo')].map((e) => {
  const x = parseFloat(e.style.left); const y = parseFloat(e.style.top); const w = parseFloat(e.style.width); const h = parseFloat(e.style.height);
  const rot = parseFloat(/rotate\((-?[\d.]+)deg\)/.exec(e.style.transform)?.[1] ?? 'NaN');
  const a = rot * Math.PI / 180; const cx = x + w / 2; const cy = y + h / 2;
  const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    .map(([px, py]) => [cx + px * Math.cos(a) - py * Math.sin(a), cy + px * Math.sin(a) + py * Math.cos(a)]);
  return { x, y, w, h, rot, corners, float: e.dataset.float, imgs: e.querySelectorAll('img').length };
}));
/** True when two convex polygons (arrays of [x, y]) overlap or touch. */
function polysOverlap(a, b) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i]; const [x2, y2] = poly[(i + 1) % poly.length];
      const nx = y1 - y2; const ny = x2 - x1;
      const proj = (pts) => pts.map(([x, y]) => x * nx + y * ny);
      const pa = proj(a); const pb = proj(b);
      if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
    }
  }
  return true;
}
const polyBox = (pts) => ({ left: Math.min(...pts.map((p) => p[0])), right: Math.max(...pts.map((p) => p[0])), top: Math.min(...pts.map((p) => p[1])), bottom: Math.max(...pts.map((p) => p[1])) });

test('docs layout: 1, 2 and 3 photos give that many frames, inside the area and clear of each other', async () => {
  for (const n of [1, 2, 3]) {
    await render(docsReport(n));
    assert.equal(await page.getAttribute('#story', 'data-layout'), 'frame');
    assert.equal(await page.getAttribute('#story', 'data-docs'), 'true');
    assert.equal(await page.locator('#story > .doc-photos').count(), 1);
    const frames = await docFrameBoxes();
    assert.equal(frames.length, n);
    frames.forEach((f, i) => {
      assert.equal(f.imgs, 1, `frame ${i} holds one img`);
      assert.equal(f.float, `doc${i + 1}`);
      const want = docFrames(n)[i];
      for (const k of ['x', 'y', 'w', 'h', 'rot']) assert.ok(Math.abs(f[k] - want[k]) < 0.01, `frame ${i} ${k}: ${f[k]} vs ${want[k]}`);
      const b = polyBox(f.corners);
      assert.ok(b.left >= DOCS_AREA.x - 0.5 && b.right <= DOCS_AREA.x + DOCS_AREA.w + 0.5 && b.top >= DOCS_AREA.y - 0.5 && b.bottom <= DOCS_AREA.y + DOCS_AREA.h + 0.5, `frame ${i} inside the area, tilt included: ${JSON.stringify(b)}`);
      assert.ok(b.left >= 0 && b.right <= 1080 && b.top >= 0 && b.bottom <= 1920, `frame ${i} inside the canvas`);
    });
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.ok(!polysOverlap(frames[i].corners, frames[j].corners), `frames ${i} and ${j} overlap (${n} photos)`);
    // the photos fill their frame and are cover-cropped; the tilt is inline, never the CSS rotate property that js/motion.js owns
    const looks = await page.evaluate(() => [...document.querySelectorAll('#story .doc-photo')].map((e) => {
      const img = e.querySelector('img'); const cs = getComputedStyle(img); const fr = getComputedStyle(e);
      const r = e.getBoundingClientRect(); const ir = img.getBoundingClientRect();
      return { fit: cs.objectFit, rotateProp: fr.rotate, backdrop: fr.backdropFilter, inline: e.style.rotate, imgInside: ir.width < r.width && ir.height < r.height, radius: cs.borderTopLeftRadius };
    }));
    for (const l of looks) {
      assert.equal(l.fit, 'cover'); assert.equal(l.rotateProp, 'none'); assert.equal(l.inline, ''); assert.ok(l.backdrop === 'none' || l.backdrop === '', 'no backdrop-filter'); assert.ok(l.imgInside); assert.equal(l.radius, '24px');
    }
  }
});

test('docs layout: the order keeps the header text above the photos and the stickers, chips, bar, tile and logos on top', async () => {
  await render(docsReport(3));
  const order = await page.evaluate(() => [...document.getElementById('story').children].map((c) => c.className.baseVal ?? c.className));
  const at = (cls) => order.findIndex((c) => c.split(' ').includes(cls));
  assert.ok(at('doc-photos') > at('decor'), 'after the decor');
  for (const cls of ['hero', 'infos', 'brand', 'bar', 'datetile', 'logos']) assert.ok(at('doc-photos') < at(cls), `photos are under .${cls}`);
});

test('docs layout: the header says Dokumentasi, not Live REPORT (no lime tag, no live dot); other layouts are unchanged', async () => {
  await render(docsReport(2));
  assert.equal(await page.locator('#story .tag-lime').count(), 0, 'no lime REPORT tag');
  const word = await page.locator('#story .hero-title').evaluate((e) => [...e.querySelector('g:not(.title-line)').querySelectorAll('text')].map((t) => t.textContent));
  assert.ok(word.length > 3 && word.every((t) => t === 'Dokumentasi'), `the script word (glow, extrusion, face) is Dokumentasi: ${word.length} layers`);
  assert.equal(await page.locator('#story .hero-title g:not(.title-line) text:last-child').getAttribute('fill'), 'url(#lr-word-lime)', 'a lime face, not the Frame\'s plain white Live');
  assert.equal(await page.locator('#story .hero-title').evaluate((e) => e.textContent.includes('Live')), false, 'no Live');
  const intro = await page.evaluate(() => ({ live: document.querySelector('#story .intro-live').textContent, tags: document.querySelectorAll('#story .intro-tag').length, all: document.querySelector('#story .intro').textContent }));
  assert.equal(intro.tags, 0, 'the entrance has no REPORT tag');
  assert.match(intro.live, /Dokumentasi/);
  assert.doesNotMatch(intro.all, /Live|REPORT/, 'the entrance lettering is not Live REPORT');
  const hero = await boxOf('.hero-title');
  assert.ok(hero.left >= 0 && hero.right <= 1080, `header inside the canvas: ${JSON.stringify(hero)}`);
  assert.equal(await page.locator('#story .bg img').count(), 0, 'no full-bleed photo');
  await render(frameReport());
  assert.equal(await page.locator('#story .tag-lime').textContent(), 'REPORT');
  assert.equal(await page.locator('#story .hero-title').evaluate((e) => e.textContent.includes('Live')), true, 'the Frame keeps its Live');
  assert.match(await page.locator('#story .intro').textContent(), /Live.*REPORT|REPORT/s, 'the Frame keeps its Live REPORT entrance');
  assert.equal(await page.locator('#story .doc-photos').count(), 0);
  assert.equal(await page.evaluate(() => document.getElementById('story').dataset.docs), undefined, 'frame does not carry data-docs');
  await render(docsReport(1));
  await render({ ...frameReport(), layout: 'photo' });
  assert.equal(await page.evaluate(() => document.getElementById('story').dataset.docs), undefined, 'switching away clears data-docs');
  assert.equal(await page.locator('#story .doc-photos').count(), 0);
});

test('docs layout: no photo shows three placeholder frames', async () => {
  for (const photoUrls of [[], undefined]) {
    await render(docsReport(0, { photoUrls }));
    assert.equal((await docFrameBoxes()).length, 3);
    const srcs = await page.locator('#story .doc-photo img').evaluateAll((is) => is.map((i) => i.getAttribute('src')));
    assert.equal(srcs.length, 3);
    for (const s of srcs) assert.match(s, /assets\/placeholder\.png$/);
  }
  await render(docsReport(5));
  assert.equal((await docFrameBoxes()).length, 3, 'more than 3 are cut to 3 here too');
});

test('docs layout: frames stay clear of the chips, the header and the caption strip with worst-case content', async () => {
  for (const n of [1, 2, 3]) {
    await render({ ...docsReport(n), title: LONG_TITLE, caption: LONG_CAPTION, location: worst('frame').location, time: worst('frame').time, dayNo: 12 });
    const frames = await docFrameBoxes();
    const infos = await boxOf('.infos');
    const cap = await boxOf('.doc-caption');
    const bar = await boxOf('.bar');
    const strip = (await page.evaluate(() => { const e = document.querySelector('#story .doc-caption'); return { left: parseFloat(e.style.left), top: parseFloat(e.style.top), width: parseFloat(e.style.width), height: parseFloat(e.style.height) }; }));
    assert.deepEqual(strip, { left: DOCS_CAPTION.x, top: DOCS_CAPTION.y, width: DOCS_CAPTION.w, height: DOCS_CAPTION.h });
    for (const f of frames) {
      const b = polyBox(f.corners);
      assert.ok(b.bottom < cap.top, `frame above the caption strip: ${b.bottom} vs ${cap.top}`);
      assert.ok(b.bottom < infos.top, `frame above the chips: ${b.bottom} vs ${infos.top}`);
    }
    assert.ok(!overlaps(cap, infos), `caption strip and chips: ${JSON.stringify([cap, infos])}`);
    assert.ok(cap.bottom <= bar.top && cap.left >= 0 && cap.right <= 1080);
    // the header sits above the photos
    const head = await boxOf('.hero-title');
    assert.ok(head.bottom <= Math.min(...frames.map((f) => polyBox(f.corners).top)) + 1, `header above the frames: ${head.bottom}`);
    assert.ok(!overlaps(head, infos));
  }
});

test('docs layout: the pieces under the photos are drawn at 70% (the Instagram bar is not), and Live Report is unchanged', async () => {
  const sel = { brand: '.brand', infos: '.infos', chip: '.info', tile: '.datetile', logos: '.logos', bar: '.bar' };
  const measure = async () => { const o = {}; for (const [k, q] of Object.entries(sel)) o[k] = await boxOf(q); return o; };
  await render(frameReport());
  const live = await measure();
  await render(docsReport(2));
  const docs = await measure();
  for (const k of ['brand', 'chip', 'tile', 'logos']) {
    const rw = (docs[k].right - docs[k].left) / (live[k].right - live[k].left);
    const rh = (docs[k].bottom - docs[k].top) / (live[k].bottom - live[k].top);
    assert.ok(Math.abs(rw - 0.7) < 0.02 && Math.abs(rh - 0.7) < 0.02, `${k} is 70%: ${rw.toFixed(3)} x ${rh.toFixed(3)}`);
  }
  assert.deepEqual(docs.bar, live.bar, 'the Instagram bar keeps its size and place');
  // everything under the photos stays above the bar, clear of the caption strip, and the photos got the room
  const cap = await boxOf('.doc-caption');
  const frames = await docFrameBoxes();
  for (const k of ['brand', 'infos', 'logos']) assert.ok(docs[k].bottom <= docs.bar.top + 1, `${k} above the bar: ${docs[k].bottom}`);
  assert.ok(docs.infos.top > cap.bottom, `chips under the caption strip: ${docs.infos.top} vs ${cap.bottom}`);
  assert.ok(docs.brand.top >= docs.infos.bottom - 4, 'the pile starts under the chips');
  assert.ok(docs.tile.bottom > docs.bar.top && docs.tile.top > docs.logos.bottom - 10, 'the date tile still rises out of the bar, under the logo pill');
  assert.ok(Math.max(...frames.map((f) => polyBox(f.corners).bottom)) > 1250, 'the photos reach well below where they used to end (y 1150)');
  await render(frameReport());
  assert.deepEqual(await measure(), live, 'switching back leaves Live Report as it was');
});

test('docs layout: the caption strip is absent when empty and clamps to 2 lines when long', async () => {
  await render(docsReport(2, { caption: '' }));
  assert.equal(await page.locator('#story .doc-caption').count(), 0);
  await render(docsReport(2, { caption: '   ' }));
  assert.equal(await page.locator('#story .doc-caption').count(), 0);
  await render(docsReport(2, { caption: LONG_CAPTION }));
  const m = await page.locator('#story .doc-caption').evaluate((e) => {
    const t = e.querySelector('.doc-caption-text'); const cs = getComputedStyle(t); const line = parseFloat(cs.lineHeight);
    return { clamp: cs.webkitLineClamp, wrap: cs.overflowWrap, backdrop: getComputedStyle(e).backdropFilter, stripH: e.getBoundingClientRect().height, textH: t.getBoundingClientRect().height, line, cut: t.scrollHeight > t.clientHeight + 1, text: t.textContent, ell: cs.textOverflow };
  });
  assert.equal(m.clamp, '2');
  assert.equal(m.wrap, 'anywhere');
  assert.ok(m.backdrop === 'none' || m.backdrop === '', 'no backdrop-filter');
  assert.equal(m.text, LONG_CAPTION.trim());
  assert.ok(m.stripH <= DOCS_CAPTION.h + 0.5, `strip height ${m.stripH}`);
  assert.ok(m.textH <= 2 * m.line + 1, `at most two lines: ${m.textH} vs line ${m.line}`);
  assert.ok(m.cut, 'the 400-character caption is cut, not squeezed');
  await render(docsReport(2, { caption: 'Satu baris saja.' }));
  const one = await page.locator('#story .doc-caption .doc-caption-text').evaluate((t) => { const e = t.parentElement.getBoundingClientRect(); const r = t.getBoundingClientRect(); return { above: r.top - e.top, below: e.bottom - r.bottom }; });
  assert.ok(Math.abs(one.above - one.below) <= 2, `a short caption sits centred in its strip: ${JSON.stringify(one)}`);
  await render(docsReport(1, { caption: 'b'.repeat(400) }));
  const cb = await boxOf('.doc-caption');
  assert.ok(cb.right <= 1080 && cb.bottom - cb.top <= DOCS_CAPTION.h + 0.5, 'unbroken caption stays in its strip');
});

test('docs layout: frames are floating pieces (doc1..3) with an entrance, and reduced motion leaves them at rest', async () => {
  for (const id of ['doc1', 'doc2', 'doc3']) {
    assert.ok(FLOATS[id], `FLOATS.${id}`);
    assert.ok(ENTER[id] && ENTER[id].kind === 'glide', `ENTER.${id}`);
    const f = floatAt(id, 1.7);
    assert.ok(f.dx !== 0 || f.dy !== 0, `${id} moves`);
  }
  assert.deepEqual(['doc1', 'doc2', 'doc3'].map((id) => ENTER[id].delay), [1.10, 1.22, 1.34]);
  assert.equal(new Set(['doc1', 'doc2', 'doc3'].map((id) => FLOATS[id].period)).size, 3, 'different periods');
  await render(docsReport(3));
  await page.waitForTimeout(250);
  const rest = await page.locator('#story .doc-photo').evaluateAll((es) => es.map((e) => ({ translate: e.style.translate, rotate: e.style.rotate, scale: e.style.scale, opacity: e.style.opacity, transform: e.style.transform })));
  for (const r of rest) {
    assert.equal(r.translate, ''); assert.equal(r.rotate, ''); assert.equal(r.scale, ''); assert.equal(r.opacity, '');
    assert.match(r.transform, /^rotate\(-?[\d.]+deg\)$/);
  }
});

test('docs layout: with motion on, the entrance starts with frames and caption absent, then the frames drift on top of their tilt', async () => {
  const CAP = ENTER.docCaption;
  assert.ok(CAP && CAP.kind === 'fade', 'ENTER.docCaption is a fade');
  assert.ok(CAP.delay >= ENTER.doc3.delay && CAP.delay + CAP.dur <= ENTER_END, 'the caption arrives with the frames, inside the entrance');
  await withEditor(MOTION, async (p) => {
    await p.selectOption('#layout', 'docs');
    await p.waitForFunction(() => document.querySelectorAll('#story .doc-photo').length === 3 && document.querySelector('#story .doc-caption'));
    assert.equal(await p.getAttribute('#story .doc-caption', 'data-enter'), 'docCaption');
    // the entrance's first frame, read through applyMotion: the frames and the caption are not there yet, the title block is
    const first = await p.evaluate(async () => {
      const { applyMotion } = await import('/js/motion.js');
      const s = document.getElementById('story');
      applyMotion(s, 3, 0);
      const op = (sel) => [...s.querySelectorAll(sel)].map((e) => Number(e.style.opacity === '' ? 1 : e.style.opacity));
      return { frames: op('.doc-photo'), caption: op('.doc-caption'), hero: op('.hero') };
    });
    assert.deepEqual(first.frames, [0, 0, 0], 'frames absent at t = 0');
    assert.deepEqual(first.caption, [0], 'the caption is absent at t = 0 too, not alone over the veil');
    // after the entrance: the frames float (translate changes) and keep their inline tilt; title and bar stay put
    await entranceOver(p);
    const tilts = await p.locator('#story .doc-photo').evaluateAll((es) => es.map((e) => e.style.transform));
    assert.equal(tilts.length, 3);
    const samples = [];
    for (let i = 0; i < 5; i++) {
      samples.push(await p.evaluate(() => {
        const s = document.getElementById('story');
        const box = (sel) => { const r = s.querySelector(sel).getBoundingClientRect(); return [r.left, r.top]; };
        return { translates: [...s.querySelectorAll('.doc-photo')].map((e) => e.style.translate), title: box('.hero-title'), bar: box('.bar') };
      }));
      await p.waitForTimeout(250);
    }
    for (let i = 0; i < 3; i++) {
      assert.ok(new Set(samples.map((x) => x.translates[i])).size > 1, `frame ${i + 1} drifts over 1 s: ${samples.map((x) => x.translates[i])}`);
      assert.ok(samples.every((x) => x.translates[i] !== ''), `frame ${i + 1} floats through the CSS translate property`);
    }
    assert.deepEqual(await p.locator('#story .doc-photo').evaluateAll((es) => es.map((e) => e.style.transform)), tilts, 'the inline tilt is untouched by floating');
    for (const t of tilts) assert.match(t, /^rotate\(-?[\d.]+deg\)$/);
    assert.equal(new Set(samples.map((x) => x.title.join())).size, 1, 'the title stays put');
    assert.equal(new Set(samples.map((x) => x.bar.join())).size, 1, 'the bar stays put');
    // the export copy is at rest: restMotion takes every pose off the frames and the caption, mid-entrance poses included
    const rest = await p.evaluate(async () => {
      const { applyMotion, restMotion } = await import('/js/motion.js');
      const s = document.getElementById('story');
      applyMotion(s, 3, 0);
      const copy = s.cloneNode(true);
      restMotion(copy);
      return [...copy.querySelectorAll('.doc-photo, .doc-caption')].map((e) => ({ cls: e.className, translate: e.style.translate, rotate: e.style.rotate, scale: e.style.scale, opacity: e.style.opacity }));
    });
    assert.equal(rest.length, 4);
    for (const r of rest) assert.deepEqual([r.translate, r.rotate, r.scale, r.opacity], ['', '', '', ''], `${r.cls} is at rest in the export`);
  });
});

test('editor: frame export keeps the logos, the stickers and the decor at 1080x1920', async () => {
  await withEditor({}, async (p) => {
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    assert.equal(await p.getAttribute('#story', 'data-layout'), 'frame');
    const { buf } = await exportViaButton(p);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    for (const n of await logoInk(p, buf)) assert.ok(n > 30, `logo artwork is in the PNG, not a plain white chip: ${n}`);
    const fill = await logoChipFill(p, buf);
    for (const px of fill) assert.ok(px.every((v) => v > 225), `logo chip is white in the PNG: ${JSON.stringify(fill)}`);
    // lime pixels from the KKN sticker and the lime tag prove the SVG stickers made it into the PNG
    const where = await p.evaluate(() => {
      const story = document.getElementById('story').getBoundingClientRect();
      const k = 1080 / story.width;
      const r = (q) => { const b = document.querySelector('#story ' + q).getBoundingClientRect(); return [(b.left - story.left) * k, (b.top - story.top) * k, b.width * k, b.height * k]; };
      return { brand: r('.brand'), tag: r('.tag-lime') };
    });
    const sb = where.brand[2] / 740;   // the sticker pile's scale
    const brandRect = [Math.round(where.brand[0] + 26 * sb), Math.round(where.brand[1] + 50 * sb), Math.round(32 * sb), Math.round(66 * sb)];   // the KKN sticker's lime face, left of its lettering
    const tagRect = [Math.round(where.tag[0] + 30), Math.round(where.tag[1] + 8), Math.round(where.tag[2] - 60), Math.round(where.tag[3] - 20)];
    const [brand, tag] = await pngRects(buf, [brandRect, tagRect]);
    const lime = (r) => { let n = 0; for (let i = 0; i < r.data.length; i += 4) if (r.data[i] > 150 && r.data[i + 1] > 220 && r.data[i + 2] < 140) n++; return n; };
    assert.ok(lime(brand) > 0.5 * brandRect[2] * brandRect[3], `KKN sticker is lime in the PNG: ${lime(brand)}`);
    assert.ok(lime(tag) > 0.08 * tagRect[2] * tagRect[3], `REPORT tag is lime in the PNG: ${lime(tag)}`);
  });
});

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

/** Pixel inside each .logo chip but outside its artwork (chip padding, left of the image; 10% of the chip's width in, so it works at any scale) in an exported PNG. */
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
      const px = g.getImageData(Math.round((b.left - story.left) * k + b.width * k * 0.1), Math.round(((b.top + b.bottom) / 2 - story.top) * k), 1, 1).data;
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
    await p.waitForSelector('#story .hero-title');
    const early = await p.evaluate(() => ({
      chips: [...document.querySelectorAll('#story .logo')].length,
      visible: [...document.querySelectorAll('#story .logo')].filter((c) => c.offsetParent !== null).length,
      pill: document.querySelector('#story .logos').offsetParent !== null,
      imgs: document.querySelectorAll('#story .logo img').length,
    }));
    assert.deepEqual(early, { chips: 3, visible: 0, pill: false, imgs: 0 }, 'no empty white discs before the logos load');
    // the export starts while the logos are still loading
    const { buf } = await exportViaButton(p, 30000);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    const ink = await logoInk(p, buf);
    assert.equal(ink.length, 3);
    for (const n of ink) assert.ok(n > 30, `logo is in the PNG, not an empty disc: ${JSON.stringify(ink)}`);
    // without the wait the copy has no chip at all: the dark frosted band would count as "ink", so also
    // require the white chip fill next to the artwork
    const fill = await logoChipFill(p, buf);
    assert.equal(fill.length, 3);
    for (const px of fill) assert.ok(px.every((v) => v > 225), `a white logo chip is in the PNG: ${JSON.stringify(fill)}`);
  });
});

test('frame: the logos run logo 3, logo 2, logo 1 from left to right', async () => {
  await render(frameReport());
  await page.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3);
  const files = await page.locator('#story .logo img').evaluateAll((imgs) => imgs.map((i) => i.getAttribute('src').split('/').pop()));
  assert.deepEqual(files, ['logo-3.png', 'logo-2.png', 'logo-1.png']);
  const xs = await page.locator('#story .logo').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2], `chips are laid out left to right: ${xs}`);
});

test('frame: a re-render shows already loaded logos at once (no blink while typing)', async () => {
  await render(frameReport());
  await page.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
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
  assert.deepEqual(sync.chips, [{ hidden: false, img: 1 }, { hidden: false, img: 1 }, { hidden: false, img: 1 }]);
});

test('frame: a transient logo failure is not remembered across re-renders', async () => {
  let calls = 0;
  await withEditor({
    setup: async (context) => {
      await context.route('**/assets/logos/*', (route) => (++calls <= 3 ? route.abort() : route.continue()));
    },
  }, async (p) => {
    await p.waitForTimeout(500);
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('#story .logo')].filter((c) => c.offsetParent !== null).length), 0);
    await p.fill('[name=title]', 'Judul baru');
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3);
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('#story .logo')].filter((c) => c.offsetParent !== null).length), 3);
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
      document.querySelector('#story .bar').appendChild(img);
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

/** Exports the editor's frame layout over a photo kind ('bright', 'photo', 'stripes' or null) and reports where things sit. */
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
    await p.fill('[name=dayNo]', '12');
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    const boxes = await p.evaluate(() => {
      const story = document.getElementById('story').getBoundingClientRect();
      const k = 1080 / story.width;
      const box = (sel) => {
        const e = document.querySelector('#story ' + sel);
        const r = e.getBoundingClientRect();
        return { left: (r.left - story.left) * k, top: (r.top - story.top) * k, width: r.width * k, height: r.height * k, color: getComputedStyle(e).color };
      };
      return { head: box('.dt-head'), week: box('.dt-week'), tile: box('.datetile'), logos: box('.logos'), bar: box('.bar'), handle: box('.bar-handle'), hero: box('.hero-title'), brand: box('.brand'), place: box('.info-place .info-text') };
    });
    const { buf } = await exportViaButton(p, 40000);
    out = { buf, boxes };
  });
  return out;
}

const K = 0.75;          // the top block (title, REPORT tag, shapes) is drawn at this scale (--k in css/story.css)
const HERO_X = 70 * K;
const OUT_DIR = new URL('./out/', import.meta.url);
async function saveOut(name, buf) {
  const fs = await import('node:fs/promises');
  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(new URL(name, OUT_DIR), buf);
}

for (const [kind, file] of [['photo', 'export-frame.png'], ['bright', 'export-frame-bright.png']]) {
  test(`frame export (${kind === 'photo' ? 'colorful' : kind} photo): 1080x1920 with chrome title, stickers, solid bar, readable text`, async () => {
    const { buf, boxes } = await exportFrame(kind);
    await saveOut(file, buf);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    const hero = boxes.hero;
    const rect = (b) => [Math.round(b.left), Math.round(b.top), Math.max(1, Math.round(b.width)), Math.max(1, Math.round(b.height))];
    const [titleArea, leftOfTitle, barBg, handle, place, brand] = await pngRects(buf, [
      [Math.round(HERO_X), Math.round(hero.top + 215 * K), Math.round(940 * K), Math.max(40, Math.round(hero.height - 255 * K))], // the title lines
      [2, 110, 45, 80],                                                                     // dish/scrim just left of the title
      [20, 1800, 60, 100],                                                                  // plain bar
      rect(boxes.handle),
      rect(boxes.place),
      [Math.round(boxes.brand.left + 26 * (boxes.brand.width / 740)), Math.round(boxes.brand.top + 50 * (boxes.brand.width / 740)), Math.round(32 * (boxes.brand.width / 740)), Math.round(66 * (boxes.brand.width / 740))],   // the KKN sticker's lime face, left of its lettering
    ]);
    const problems = [];
    const check = (ok, msg) => { if (!ok) problems.push(msg); };
    // chrome title: plenty of near-white pixels, set against a dark backdrop even on a bright photo
    let white = 0;
    for (let i = 0; i < titleArea.data.length; i += 4) if (titleArea.data[i] > 235 && titleArea.data[i + 1] > 240 && titleArea.data[i + 2] > 235) white++;
    check(white > 1500, `chrome title has white faces in the PNG: ${white}`);
    const backdrop = medianRgb(leftOfTitle);
    check(contrast([255, 255, 255], backdrop) >= 3, `title backdrop is dark enough for white type: ${JSON.stringify(backdrop)}`);
    // bar: solid pale tint with deep jade type
    check(medianRgb(barBg).every((v) => v > 200), `bar is pale: ${JSON.stringify(medianRgb(barBg))}`);
    check(contrast([11, 61, 51], medianRgb(handle)) >= 7, `handle is readable: ${JSON.stringify(medianRgb(handle))}`);
    // sticker chip behind the location: deep jade type on a white chip
    check(contrast([11, 61, 51], medianRgb(place)) >= 7, `location sticker is readable: ${JSON.stringify(medianRgb(place))}`);
    // KKN sticker is lime
    check(medianRgb(brand)[1] > 200, `KKN sticker is lime in the PNG: ${JSON.stringify(medianRgb(brand))}`);
    assert.deepEqual(problems, []);
  });
}

test('frame export: the date tile is a 3D object drawn by three.js and carried into the PNG', async () => {
  let state; let png;
  const jpeg = await makeJpeg(1080, 1920, 'stripes');   // black and white only: any teal or cream in the tile came from the 3D image
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'f.jpg', mimeType: 'image/jpeg', buffer: jpeg });
    await p.waitForFunction(() => document.querySelector('#story .bg img')?.complete);
    await p.waitForSelector('#story .datetile.has3d img.dt-3d', { timeout: 15000 });
    state = await p.evaluate(async () => {
      const img = document.querySelector('#story .datetile img.dt-3d');
      await img.decode();
      const story = document.getElementById('story').getBoundingClientRect();
      const k = 1080 / story.width;
      const rect = (e) => { const r = e.getBoundingClientRect(); return { left: (r.left - story.left) * k, top: (r.top - story.top) * k, width: r.width * k, height: r.height * k }; };
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const alpha = (x, y) => g.getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data[3];
      return {
        src: img.src.slice(0, 22), natural: [img.naturalWidth, img.naturalHeight], tile: rect(document.querySelector('#story .datetile')), img: rect(img),
        centre: alpha(0.5, 0.5), corners: [alpha(0.02, 0.02), alpha(0.98, 0.02), alpha(0.02, 0.98), alpha(0.98, 0.98)],
        text: [...document.querySelectorAll('#story .datetile > div')].map((d) => [d.textContent, getComputedStyle(d).color]),
      };
    });
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    ({ buf: png } = await exportViaButton(p, 40000));
  });
  assert.equal(state.src, 'data:image/png;base64,', 'the object is a PNG data URL, which the export can embed');
  assert.ok(state.natural[0] >= 900 && state.natural[1] >= 1100, `rendered at a sharp size: ${state.natural}`);
  assert.ok(Math.abs(state.img.width - 340) < 1 && Math.abs(state.img.height - 400) < 1, 'the image is 340x400 canvas px');
  assert.ok(Math.abs((state.img.left + state.img.width / 2) - (state.tile.left + state.tile.width / 2)) < 1
    && Math.abs((state.img.top + state.img.height / 2) - (state.tile.top + state.tile.height / 2)) < 1, 'centred on the layout tile');
  assert.equal(state.centre, 255, 'the object is solid in the middle');
  assert.deepEqual(state.corners, [0, 0, 0, 0], 'and transparent around it, so the photo shows');
  assert.equal(state.text.length, 3, 'month/year, day and weekday stay in the DOM');
  assert.ok(state.text.every((x) => x[0].length > 0 && /rgba\(0, 0, 0, 0\)|transparent/.test(x[1])), 'the HTML text is invisible; the image carries the text');
  // the PNG: cream lettering (the day, month and year) is inside the tile area although the photo is black and white
  const im = state.img;
  const [area] = await pngRects(png, [[Math.round(im.left), Math.round(im.top), Math.round(im.width), Math.round(im.height)]]);
  let cream = 0;
  for (let k = 0; k < area.data.length; k += 4) {
    const r = area.data[k]; const g = area.data[k + 1]; const b = area.data[k + 2];
    if (r > 225 && g > 210 && r - b > 12 && r - b < 110) cream++;   // pale warm: the lettering, a tone the black and white photo cannot make
  }
  assert.ok(cream > 150, `cream lettering made it into the exported PNG: ${cream} px`);
});

test('frame: when three.js cannot load, the flat calendar stays and the editor keeps working', async () => {
  const errors = [];
  await withEditor({
    setup: async (context, p) => {
      p.on('pageerror', (e) => errors.push(String(e)));
      await context.route('https://cdn.jsdelivr.net/**', (route) => route.abort());   // registered last, so it wins
    },
  }, async (p) => {
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3);
    await p.waitForTimeout(1500);
    assert.equal(await p.locator('#story .datetile.has3d').count(), 0, 'no 3D object');
    assert.equal(await p.locator('#story .datetile .dt-3d').count(), 0, 'no image');
    assert.notEqual(await p.locator('#story .dt-big').evaluate((e) => getComputedStyle(e).color), 'rgba(0, 0, 0, 0)', 'the flat calendar text is visible');
    await p.fill('[name=title]', 'Tetap jalan tanpa three');
    await p.waitForFunction(() => /three/i.test(document.querySelector('#story .hero-title')?.textContent || ''));
    const { buf } = await exportViaButton(p, 40000);
    assert.ok(buf.length > 10000, 'export still works');
  });
  assert.deepEqual(errors, []);
});

test('editor: an unreadable photo is dropped with a message and the file input is cleared', async () => {
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not a jpeg at all') });
    await p.waitForFunction(() => document.getElementById('error')?.hidden === false);
    assert.equal(await p.locator('#error').textContent(), 'That photo could not be read. Try a JPEG or PNG.');
    assert.equal(await p.locator('#story .bg img.placeholder').count(), 1, 'back to the placeholder');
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
  for (const layout of ['photo', 'announcement', 'stats']) {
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
  for (const layout of ['photo', 'announcement', 'stats']) {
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
  const context = await browser.newContext({ viewport, acceptDownloads: true, reducedMotion: 'reduce', ...contextOptions });
  await routeThree(context);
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
    await p.waitForSelector('#story .hero-title');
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
    await p.selectOption('#layout', 'photo');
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
    assert.deepEqual(await p.locator('#layout option').evaluateAll((os) => os.map((o) => o.value)), ['frame', 'docs', 'photo', 'announcement', 'stats']);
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
    await p.waitForFunction(() => !!document.querySelector('#story .bg img.placeholder'));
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
    await p.waitForSelector('#story .hero-title');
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

test('export: every web font, including the SVG-only script font, is embedded in the PNG', async () => {
  await withEditor({}, async (p) => {
    // html-to-image skips SVG text when it looks for used fonts; the copy must still ask for all of them
    const css = await p.evaluate(async () => {
      const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      let embedded = null;
      window.htmlToImage.toPng = async (node) => { embedded = await window.htmlToImage.getFontEmbedCSS(node, {}); return PIXEL; };
      document.querySelector('#download').click();
      for (let i = 0; i < 200 && embedded === null; i++) await new Promise((ok) => setTimeout(ok, 50));
      return embedded;
    });
    assert.ok(css, 'font CSS was produced');
    for (const family of ['Kaushan Script', 'Unbounded', 'Bricolage', 'Inter']) {
      assert.match(css, new RegExp(`font-family:\\s*["']?${family}`), `${family} is embedded`);
    }
    assert.match(css, /data:(application\/font-woff|font\/woff2)/, 'font files are inlined as data URLs');
  });
});

test('export: clamped text is ellipsized in the copy handed to html-to-image', async () => {
  const W = 'Wawancara Warga Mengenai Pembangunan Jembatan Gantung Wilayah ';
  const longTitle = W.repeat(4).slice(0, 200);
  await withEditor({}, async (p) => {
    await p.selectOption('#layout', 'photo');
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

// ---------- video: a clip behind the Frame layout, exported with the template on top ----------

/** A short WebM made inside a throwaway page (the bundled Chromium has no H.264): orange, with a white box moving across. */
async function makeClip(seconds = 2, { sound = false } = {}) {
  const b64 = await page.evaluate(async ({ secs, sound }) => {
    const c = document.createElement('canvas');
    c.width = 360; c.height = 640;
    const g = c.getContext('2d');
    const stream = c.captureStream(30);
    let actx = null;
    if (sound) {   // a steady tone, so the clip has an Opus track
      actx = new AudioContext();
      await actx.resume();
      const osc = actx.createOscillator();
      const dest = actx.createMediaStreamDestination();
      osc.connect(dest); osc.start();
      for (const tr of dest.stream.getAudioTracks()) stream.addTrack(tr);
    }
    const rec = new MediaRecorder(stream, { mimeType: sound ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8' });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start();
    const t0 = performance.now();
    await new Promise((resolve) => {
      const id = setInterval(() => {
        const t = (performance.now() - t0) / 1000;
        g.fillStyle = '#E8A010'; g.fillRect(0, 0, 360, 640);
        g.fillStyle = '#ffffff'; g.fillRect(40 + 200 * (t / secs), 300, 60, 60);
        if (t >= secs) { clearInterval(id); resolve(); }
      }, 33);
    });
    rec.stop();
    await done;
    const buf = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    actx?.close();
    return btoa(s);
  }, { secs: seconds, sound });
  return Buffer.from(b64, 'base64');
}

/** Pixels of a PNG or a still, read back in the page. */
const alphaAt = (p, blobFn, points) => p.evaluate(async ({ blobFn, points }) => {
  const blob = await window[blobFn]();
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
  return { size: [bmp.width, bmp.height], px: points.map(([x, y]) => Array.from(g.getImageData(x, y, 1, 1).data)) };
}, { blobFn, points });

test('video: a clip plays behind the Frame layout and keeps playing while you type', async () => {
  const clip = await makeClip(2);
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'klip.webm', mimeType: 'video/webm', buffer: clip });
    await p.waitForFunction(() => { const v = document.querySelector('#story .bg video'); return v && v.readyState >= 2 && !v.paused; }, null, { timeout: 15000 });
    assert.equal(await p.locator('#story .bg video').count(), 1, 'one clip');
    assert.equal(await p.locator('#story .bg img').count(), 0, 'and no photo or placeholder');
    assert.equal(await p.locator('#download-video').isVisible(), true, 'the video button appears');
    assert.equal(await p.locator('#download').textContent(), 'Download overlay PNG', 'the PNG becomes the overlay');
    const t1 = await p.evaluate(() => document.querySelector('#story .bg video').currentTime);
    for (const ch of 'abc') await p.type('[name=title]', ch, { delay: 120 });
    await p.waitForTimeout(400);
    const after = await p.evaluate(() => { const v = document.querySelector('#story .bg video'); return { t: v.currentTime, paused: v.paused }; });
    assert.equal(after.paused, false, 'typing does not leave the clip paused');
    assert.ok(after.t !== t1, `the clip kept moving while typing (${t1} -> ${after.t})`);
    // another layout shows no clip; coming back brings it back, not a new one
    await p.selectOption('#layout', 'announcement');
    assert.equal(await p.locator('#download-video').isVisible(), false, 'no video button outside Frame');
    assert.equal(await p.locator('#download').textContent(), 'Download PNG');
    await p.selectOption('#layout', 'frame');
    await p.waitForSelector('#story .bg video');
    // a new photo replaces the clip
    await p.setInputFiles('[name=photo]', { name: 'f.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(400, 600, 'photo') });
    await p.waitForFunction(() => document.querySelector('#story .bg img')?.complete);
    assert.equal(await p.locator('#story .bg video').count(), 0);
    assert.equal(await p.locator('#download-video').isVisible(), false);
  });
});

test('video: a clip the browser cannot play is dropped with a message', async () => {
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'rusak.mp4', mimeType: 'video/mp4', buffer: Buffer.from('this is not a video at all') });
    await p.waitForFunction(() => document.getElementById('error')?.hidden === false, null, { timeout: 15000 });
    assert.match(await p.locator('#error').textContent(), /video/i);
    assert.equal(await p.locator('#story .bg video').count(), 0);
    assert.equal(await p.locator('#story .bg img.placeholder').count(), 1, 'back to the placeholder');
  });
});

test('video: the overlay PNG is the template on a transparent canvas', async () => {
  const clip = await makeClip(1);
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'klip.webm', mimeType: 'video/webm', buffer: clip });
    await p.waitForFunction(() => document.querySelector('#story .bg video')?.readyState >= 2, null, { timeout: 15000 });
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    const { size, px } = await alphaAt(p, '__exportOverlay', [[540, 900], [120, 1000], [900, 1000], [300, 1850], [540, 30]]);
    assert.deepEqual(size, [1080, 1920]);
    assert.equal(px[0][3], 0, 'the middle is transparent, the clip shows through');
    assert.equal(px[1][3], 0);
    assert.equal(px[2][3], 0);
    assert.equal(px[3][3], 255, 'the bar is solid');
    assert.ok(px[4][3] > 100, `the top wash is there: ${px[4][3]}`);
  });
});

/** Decodes a finished video in the page and measures it: size, length, the clip's colour, the bar, and what moved between two frames. */
const analyseVideo = (p, bytes, mime) => p.evaluate(async ({ b64, mime }) => {
    const blob = new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: mime });
    const v = document.createElement('video');
    v.muted = true; v.src = URL.createObjectURL(blob);
    await new Promise((r) => { v.onloadedmetadata = r; });
    if (!Number.isFinite(v.duration)) {   // MediaRecorder files carry no duration until the end is found
      v.currentTime = 1e7;
      await new Promise((r) => { v.ontimeupdate = () => { v.ontimeupdate = null; r(); }; });
    }
    const duration = v.duration;
    v.currentTime = 0.8;
    await new Promise((r) => { v.onseeked = r; });
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    const g = c.getContext('2d'); g.drawImage(v, 0, 0);
    const at = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data).slice(0, 3);
    // a second frame, a good while later: what floats has moved, what is meant to be still has not
    v.currentTime = Math.min(1.6, duration - 0.3);
    await new Promise((r) => { v.onseeked = r; });
    const c2 = document.createElement('canvas'); c2.width = v.videoWidth; c2.height = v.videoHeight;
    const g2 = c2.getContext('2d'); g2.drawImage(v, 0, 0);
    const diff = (x, y, w, h) => {
      const a = g.getImageData(x, y, w, h).data; const b = g2.getImageData(x, y, w, h).data; let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++;
      return n;
    };
    return {
      duration, size: [v.videoWidth, v.videoHeight], clip: at(120, 1000), bar: at(950, 1900), clip2: at(980, 1000),
      moved: { kkn: diff(60, 1400, 340, 150), tile: diff(810, 1600, 170, 200), logos: diff(830, 1400, 200, 90) },
      still: { bar: diff(0, 1775, 760, 120), title: diff(60, 160, 600, 90) },
    };
}, { b64: bytes.toString('base64'), mime });

/** The shared assertions of an exported video. */
function assertExportedVideo(out) {
  assert.deepEqual(out.size, [1080, 1920]);
  assert.ok(Math.abs(out.duration - 2) < 0.8, `about as long as the clip: ${out.duration}`);
  const near = (a, b, tol, msg) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= tol), `${msg}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
  near(out.clip, [232, 160, 16], 40, 'the clip shows in the middle');
  near(out.clip2, [232, 160, 16], 40, 'and across it');
  assert.ok(out.bar.every((v) => v > 190), `the template bar is on top: ${JSON.stringify(out.bar)}`);
  // the assets float in the video too (the clip itself is a flat colour here, so any change is the template moving)
  assert.ok(out.moved.tile > 300, `the date tile moved between two frames: ${JSON.stringify(out.moved)}`);
  assert.ok(out.moved.kkn > 30, `the KKN sticker moved: ${JSON.stringify(out.moved)}`);
  assert.ok(out.moved.logos > 30, `the logo pill moved: ${JSON.stringify(out.moved)}`);
  assert.ok(out.still.bar < 200, `the Instagram bar stays put: ${JSON.stringify(out.still)}`);
  assert.ok(out.still.title < 200, `the title stays steady: ${JSON.stringify(out.still)}`);
}

/** Puts a clip in the editor and waits until the export can start. */
async function loadClip(p, clip, { intro = false } = {}) {
  await p.setInputFiles('[name=photo]', { name: 'klip.webm', mimeType: 'video/webm', buffer: clip });
  await p.waitForFunction(() => document.querySelector('#story .bg video')?.readyState >= 2, null, { timeout: 15000 });
  await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
    && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
  // the entrance animation (on by default) would cover the clip for the first seconds, which most of these tests measure
  await p.setChecked('#intro-video', intro);
}

test('video: export records the clip with the template on top (real-time path)', async () => {
  const clip = await makeClip(2);
  await withEditor({
    setup: async (context) => {
      // no WebCodecs: the real-time recording is the only way, and the log must say so. The bundled Chromium cannot
      // record MP4 either way: make that the same everywhere so the result can be decoded here
      await context.addInitScript(() => {
        delete window.VideoEncoder;
        const orig = MediaRecorder.isTypeSupported.bind(MediaRecorder);
        MediaRecorder.isTypeSupported = (m) => !m.startsWith('video/mp4') && orig(m);
      });
    },
  }, async (p) => {
    await loadClip(p, clip);
    const [download] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#download-video')]);
    assert.match(download.suggestedFilename(), /^live-report-\d{8}-\d{4}\.webm$/);
    const fs = await import('node:fs/promises');
    const bytes = await fs.readFile(await download.path());
    assert.ok(bytes.length > 20000, `a real file: ${bytes.length} bytes`);
    assert.match(await p.locator('#notice').textContent(), /saved/i);
    assert.equal(await p.locator('#download-video').isDisabled(), false, 'the buttons come back');
    assert.equal(await p.locator('#cancel-video').isVisible(), false);
    const log = await p.evaluate(() => document.getElementById('diag-log').textContent);
    assert.match(log, /fast way \(WebCodecs\): not available, this browser has no WebCodecs/, 'the log says why the fast way was skipped');
    assert.match(log, /recording finished/, 'and that the real-time recording ran');
    assertExportedVideo(await analyseVideo(p, bytes, 'video/webm'));
  });
});

test('video: the fast way (WebCodecs) makes an MP4 with the template on top, and logs every stage', async () => {
  const clip = await makeClip(2);
  await withEditor({}, async (p) => {
    await loadClip(p, clip);
    const [download] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), p.click('#download-video')]);
    assert.match(download.suggestedFilename(), /^live-report-\d{8}-\d{4}\.mp4$/, 'an MP4, which Instagram takes');
    const fs = await import('node:fs/promises');
    const bytes = await fs.readFile(await download.path());
    assert.ok(bytes.length > 20000, `a real file: ${bytes.length} bytes`);
    assert.equal(bytes.subarray(4, 8).toString('latin1'), 'ftyp', 'it is an MP4 file');
    assert.ok(bytes.indexOf('moov') > 0 && bytes.indexOf('moov') < bytes.indexOf('mdat'), 'the index comes first (fast start)');
    assert.match(await p.locator('#notice').textContent(), /saved/i);
    const log = await p.evaluate(() => document.getElementById('diag-log').textContent);
    for (const stage of [/fast way \(WebCodecs\): available/, /layer 1\//, /all \d+ layers ready/, /can encode avc/, /output: MP4/, /first frame arrived/, /converting finished: \d+ frames/, /saved live-report/]) {
      assert.match(log, stage, `the log has: ${stage}`);
    }
    assert.doesNotMatch(log, /real-time recording started|recording started/, 'the real-time path was not needed');
    assertExportedVideo(await analyseVideo(p, bytes, 'video/mp4'));
  });
});

test('video: real-time recording that stops getting frames gives up with the reason instead of freezing', async () => {
  const clip = await makeClip(4);
  await withEditor({
    setup: async (context) => {
      await context.addInitScript(() => {
        delete window.VideoEncoder;   // the real-time path
        // the browser "throttles" the hidden recording video: it plays a moment, then is paused and refuses to resume
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          if (this.parentElement !== document.body) return play.call(this);   // the preview in the story plays as usual
          if (this.__stuck) return Promise.resolve();
          setTimeout(() => { this.__stuck = true; this.pause(); }, 700);
          return play.call(this);
        };
      });
    },
  }, async (p) => {
    await loadClip(p, clip);
    await p.click('#download-video');
    await p.waitForFunction(() => document.getElementById('error')?.hidden === false, null, { timeout: 40000 });
    const text = await p.locator('#error').textContent();
    assert.match(text, /Video export failed: The clip stopped advancing at [\d.]+ s of [\d.]+ s/, 'the message says where it stopped');
    assert.match(text, /paused: true/, 'and what the video was doing');
    const log = await p.evaluate(() => document.getElementById('diag-log').textContent);
    assert.match(log, /event: pause/, 'the pause event is in the log');
    assert.match(log, /no progress for a moment: asking the browser to resume playback/, 'a resume was tried first');
    assert.match(log, /FAILED: The clip stopped advancing/);
    assert.equal(await p.locator('#download-video').isDisabled(), false, 'the buttons come back');
  });
});

test('video: a clip with sound keeps it, as AAC, in the MP4', async () => {
  const clip = await makeClip(2, { sound: true });
  assert.ok(clip.includes(Buffer.from('OpusHead')) || clip.includes(Buffer.from('A_OPUS')), 'the test clip really has an Opus track');
  await withEditor({}, async (p) => {
    await loadClip(p, clip);
    const [download] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), p.click('#download-video')]);
    const fs = await import('node:fs/promises');
    const bytes = await fs.readFile(await download.path());
    assert.match(download.suggestedFilename(), /\.mp4$/);
    assert.ok(bytes.includes(Buffer.from('mp4a')), 'the MP4 has an AAC sound track');
    const log = await p.evaluate(() => document.getElementById('diag-log').textContent);
    assert.match(log, /can encode AAC for the MP4: yes/);
    assert.doesNotMatch(await p.locator('#notice').textContent(), /no audio/i, 'and says nothing about losing the sound');
  });
});

test('video: when only the sound of a clip can be decoded, no picture-less file is saved: the real-time path takes over', async () => {
  const clip = await makeClip(2, { sound: true });
  await withEditor({
    setup: async (context) => {
      await context.addInitScript(() => {
        // like HEVC footage on a browser without an HEVC decoder: the picture cannot be decoded, the sound can
        VideoDecoder.isConfigSupported = async (config) => ({ supported: false, config });
        const orig = MediaRecorder.isTypeSupported.bind(MediaRecorder);
        MediaRecorder.isTypeSupported = (m) => !m.startsWith('video/mp4') && orig(m);
      });
    },
  }, async (p) => {
    await loadClip(p, clip);
    const [download] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), p.click('#download-video')]);
    assert.match(download.suggestedFilename(), /\.webm$/, 'the file came from the real-time recording, which has a picture');
    const log = await p.evaluate(() => document.getElementById('diag-log').textContent);
    assert.match(log, /the fast way failed: the picture of this clip cannot be decoded here/, 'the log says why');
    assert.match(log, /falling back to real-time recording/);
    assert.match(log, /recording finished/);
  });
});

test('video: a second tap on Download video while it is starting does not start a second export', async () => {
  const clip = await makeClip(1);
  await withEditor({}, async (p) => {
    await loadClip(p, clip);
    const downloads = [];
    p.on('download', (d) => downloads.push(d));
    // two taps in the same task: the second must find the button already locked
    await p.evaluate(() => { const b = document.getElementById('download-video'); b.click(); b.click(); });
    await p.waitForFunction(() => document.getElementById('cancel-video').hidden && !document.getElementById('download-video').disabled
      && /saved/i.test(document.getElementById('notice').textContent), null, { timeout: 60000 });
    await p.waitForTimeout(500);
    assert.equal(downloads.length, 1, 'one file, not two');
    const starts = await p.evaluate(() => document.getElementById('diag-log').textContent.match(/^\[.*\] Video export$/gm)?.length || 0);
    assert.equal(starts, 1, 'the log has one export');
  });
});

test('video: the entrance animation covers the first seconds with the field, then the clip shows', async () => {
  const clip = await makeClip(8);   // the headless recorder keeps only ~6 s of it; it must outlast the entrance (2.4 s) either way
  await withEditor({}, async (p) => {
    await loadClip(p, clip, { intro: true });
    const sourceSeconds = await p.evaluate(() => document.querySelector('#story .bg video').duration);
    const [download] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('#download-video')]);
    const fs = await import('node:fs/promises');
    const bytes = await fs.readFile(await download.path());
    const log = await p.evaluate(() => document.getElementById('diag-log').textContent);
    assert.match(log, /entrance animation in the video: yes/);
    assert.match(log, /layer \d+\/\d+ introNear/, 'the entrance layers were cut out');
    const out = await p.evaluate(async (b64) => {
      const v = document.createElement('video');
      v.muted = true; v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'video/mp4' }));
      await new Promise((r) => { v.onloadedmetadata = r; });
      const frame = async (t) => {
        v.currentTime = t; await new Promise((r) => { v.onseeked = r; });
        const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
        const g = c.getContext('2d'); g.drawImage(v, 0, 0);
        // how much of the middle band (where the clip would show) still looks like the plain clip colour
        const d = g.getImageData(0, 700, 1080, 600).data; let clipLike = 0; let n = 0;
        for (let i = 0; i < d.length; i += 4 * 9) { n++; if (Math.abs(d[i] - 232) + Math.abs(d[i + 1] - 160) + Math.abs(d[i + 2] - 16) < 60) clipLike++; }
        return { clipLike: clipLike / n, bar: Array.from(g.getImageData(950, 1900, 1, 1).data).slice(0, 3) };
      };
      const dur = v.duration;
      return { dur, early: await frame(0.3), mid: await frame(2.0), late: await frame(Math.min(3.4, dur - 0.15)) };
    }, bytes.toString('base64'));
    assert.ok(Math.abs(out.dur - sourceSeconds) < 0.3, `the video is as long as the clip (${sourceSeconds} s in, ${out.dur} s out): the entrance sits on top of it, it does not replace its start`);
    assert.ok(out.dur > 3, `the test clip outlasts the entrance: ${out.dur} s`);
    assert.ok(out.early.clipLike < 0.05, `at 0.3 s the field covers the clip: ${out.early.clipLike}`);
    assert.ok(out.mid.clipLike > 0.3, `the clip is back across the middle by 2.0 s: ${out.mid.clipLike}`);
    assert.ok(out.late.clipLike > 0.5, `by the end the clip shows across the middle: ${out.late.clipLike}`);
    assert.ok(out.late.bar.every((c) => c > 190), `and the template bar is in place: ${JSON.stringify(out.late.bar)}`);
  });
});

test('entrance: the preview opens covered, plays, then hands over to the idle floating; the PNG never contains it', async () => {
  await withEditor(MOTION, async (p) => {
    await p.waitForFunction(() => document.getElementById('story').dataset.intro === 'playing', null, { timeout: 5000 });
    const during = await p.evaluate(() => {
      const intro = document.querySelector('#story .intro');
      return { shown: getComputedStyle(intro).display !== 'none', pieces: intro.children.length, veil: getComputedStyle(document.querySelector('#story .intro-veil')).display };
    });
    assert.equal(during.shown, true, 'the entrance layer is on screen while it plays');
    assert.equal(during.pieces, 5, 'three depths of shapes, the script word and the REPORT tag');
    assert.equal(during.veil, 'block');
    // an export taken in the middle of the entrance is still the plain template
    const { size, px } = await alphaAt(p, '__exportOverlay', [[540, 930], [540, 1000], [300, 1850]]);
    assert.deepEqual(size, [1080, 1920]);
    assert.equal(px[0][3], 0, 'the middle is transparent: no lettering or shapes in the PNG');
    assert.equal(px[1][3], 0);
    assert.equal(px[2][3], 255, 'the bar is solid');
    await entranceOver(p);
    const after = await p.evaluate(() => ({ display: getComputedStyle(document.querySelector('#story .intro')).display, veil: getComputedStyle(document.querySelector('#story .intro-veil')).display }));
    assert.deepEqual(after, { display: 'none', veil: 'none' }, 'it is gone once it has played');
    // the replay button plays it again
    await p.click('#replay-intro');
    assert.equal(await p.evaluate(() => document.getElementById('story').dataset.intro), 'playing');
  });
});

test('entrance: reduced motion skips it entirely', async () => {
  await withEditor({}, async (p) => {
    await p.waitForFunction(() => document.querySelectorAll('#story [data-float]').length >= 8);
    await p.waitForTimeout(400);
    assert.equal(await p.evaluate(() => document.getElementById('story').dataset.intro), 'done');
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#story .intro')).display), 'none');
  });
});

test('video: Cancel stops the fast way too, and the editor is usable again', async () => {
  const clip = await makeClip(4);
  await withEditor({
    setup: async (context) => {
      // make each encoded frame take a moment, so there is time to press Cancel before it finishes
      await context.addInitScript(() => {
        const encode = VideoEncoder.prototype.encode;
        VideoEncoder.prototype.encode = function (...args) {
          const until = performance.now() + 40;
          while (performance.now() < until) { /* slow encoder */ }
          return encode.apply(this, args);
        };
      });
    },
  }, async (p) => {
    await loadClip(p, clip);
    await p.click('#download-video');
    await p.waitForFunction(() => /converting started/.test(document.getElementById('diag-log').textContent), null, { timeout: 30000 });
    await p.click('#cancel-video');
    await p.waitForFunction(() => document.getElementById('cancel-video').hidden && !document.getElementById('download-video').disabled, null, { timeout: 20000 });
    assert.match(await p.locator('#notice').textContent(), /cancel/i);
    assert.equal(await p.locator('#error').isHidden(), true, 'a cancel is not an error');
    assert.match(await p.evaluate(() => document.getElementById('diag-log').textContent), /cancelled/);
    assert.equal(await p.locator('#download').isDisabled(), false);
  });
});

test('video: when the fast way cannot draw, the log shows it and the real-time path takes over; when both fail, the error shows', async () => {
  const clip = await makeClip(1);
  await withEditor({
    setup: async (context) => {
      await context.addInitScript(() => {
        // every composed frame (not the template layers) goes through roundRect: make it fail
        CanvasRenderingContext2D.prototype.roundRect = function () { throw new Error('boom from the test'); };
      });
    },
  }, async (p) => {
    await loadClip(p, clip);
    await p.click('#download-video');
    await p.waitForFunction(() => document.getElementById('error')?.hidden === false, null, { timeout: 60000 });
    assert.match(await p.locator('#error').textContent(), /Video export failed.*boom from the test/s, 'the button area says what happened');
    const log = await p.evaluate(() => ({ text: document.getElementById('diag-log').textContent, open: document.getElementById('diag').open }));
    assert.equal(log.open, true, 'the log opens by itself on a failure');
    assert.match(log.text, /the fast way failed: .*boom from the test/s, 'the fast way failure is in the log');
    assert.match(log.text, /falling back to real-time recording/);
    assert.match(log.text, /FAILED: .*boom from the test/s, 'and the final failure');
    assert.equal(await p.locator('#download-video').isDisabled(), false, 'the buttons come back');
  });
});

test('video: Cancel stops a recording and leaves the editor usable', async () => {
  const clip = await makeClip(4);
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'klip.webm', mimeType: 'video/webm', buffer: clip });
    await p.waitForFunction(() => document.querySelector('#story .bg video')?.readyState >= 2, null, { timeout: 15000 });
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    await p.click('#download-video');
    await p.waitForSelector('#cancel-video:not([hidden])', { timeout: 15000 });
    await p.click('#cancel-video');
    await p.waitForFunction(() => document.getElementById('cancel-video').hidden && !document.getElementById('download-video').disabled, null, { timeout: 15000 });
    assert.match(await p.locator('#notice').textContent(), /cancel/i);
    assert.equal(await p.locator('#error').isHidden(), true);
    assert.equal(await p.locator('#download').isDisabled(), false);
  });
});

// ---------- idle floating ----------

const MOTION = { contextOptions: { reducedMotion: 'no-preference' } };

/** Boxes of some parts of the live story, in canvas px. */
const readBoxes = (p, selectors) => p.evaluate((sels) => {
  const st = document.querySelector('#story').getBoundingClientRect();
  const s = 1080 / st.width;
  const out = {};
  for (const [name, sel] of Object.entries(sels)) {
    const r = document.querySelector('#story ' + sel).getBoundingClientRect();
    out[name] = { left: (r.left - st.left) * s, top: (r.top - st.top) * s, right: (r.right - st.left) * s, bottom: (r.bottom - st.top) * s };
  }
  return out;
}, selectors);

/** Waits until the entrance animation has played and the idle floating has taken over. */
const entranceOver = (p) => p.waitForFunction(() => document.getElementById('story').dataset.intro === 'done', null, { timeout: 25000 });

const PARTS = { tile: '.datetile', logos: '.logos', kkn: '[data-float="kkn"]', title: '.hero-title', bar: '.bar' };
const span = (list, name, edge) => { const v = list.map((b) => b[name][edge]); return Math.max(...v) - Math.min(...v); };

test('float: the assets drift while the title and the Instagram bar stay still', async () => {
  await withEditor(MOTION, async (p) => {
    await p.waitForFunction(() => document.querySelectorAll('#story [data-float]').length >= 8);
    await entranceOver(p);   // the entrance moves the assets much more than the idle drift
    const samples = [];
    for (let i = 0; i < 12; i++) { samples.push(await readBoxes(p, PARTS)); await p.waitForTimeout(250); }
    assert.ok(span(samples, 'tile', 'top') > 1.5 && span(samples, 'tile', 'top') < 24, `the date tile floats a few px: ${span(samples, 'tile', 'top')}`);
    assert.ok(span(samples, 'logos', 'top') > 0.8 && span(samples, 'logos', 'top') < 14, `the logo pill floats: ${span(samples, 'logos', 'top')}`);
    assert.ok(span(samples, 'kkn', 'top') > 0.8, `the KKN sticker floats: ${span(samples, 'kkn', 'top')}`);
    assert.ok(span(samples, 'logos', 'right') < 0.01, 'the pill is flush to the right edge and never moves sideways');
    for (const part of ['title', 'bar']) {
      assert.ok(span(samples, part, 'top') < 0.01 && span(samples, part, 'left') < 0.01, `${part} stays put`);
    }
  });
});

test('float: reduced motion keeps every asset at rest', async () => {
  await withEditor({}, async (p) => {
    await p.waitForFunction(() => document.querySelectorAll('#story [data-float]').length >= 8);
    const first = await readBoxes(p, PARTS);
    await p.waitForTimeout(900);
    assert.deepEqual(await readBoxes(p, PARTS), first, 'nothing moved');
    const moving = await p.evaluate(() => [...document.querySelectorAll('#story [data-float]')]
      .filter((e) => (e instanceof HTMLElement ? (e.style.translate || e.style.rotate) : e.hasAttribute('transform'))).length);
    assert.equal(moving, 0, 'no asset carries a motion');
  });
});

test('float: the PNG export is taken at rest, whatever pose the preview is in', async () => {
  await withEditor(MOTION, async (p) => {
    await p.waitForSelector('#story .datetile.has3d', { timeout: 10000 });
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    // both exports are compared inside the page: shipping millions of numbers out would take half a minute
    await p.evaluate(async () => {
      const bmp = await createImageBitmap(await window.__exportOverlay());
      const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
      c.getContext('2d').drawImage(bmp, 0, 0);
      window.__first = c.getContext('2d').getImageData(0, 0, 1080, 1920).data;
    });
    await p.waitForTimeout(1700);   // long enough for the assets to be somewhere else
    const n = await p.evaluate(async () => {
      const bmp = await createImageBitmap(await window.__exportOverlay());
      const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
      c.getContext('2d').drawImage(bmp, 0, 0);
      const b = c.getContext('2d').getImageData(0, 0, 1080, 1920).data; const a = window.__first; let k = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]) > 24) k++;
      return k;
    });
    assert.ok(n < 300, `two exports 1.7 s apart match (${n} px differ)`);
  });
});

test('float: the video layers put together look like the single overlay at rest, in paint order', async () => {
  await withEditor({}, async (p) => {
    await p.waitForSelector('#story .datetile.has3d', { timeout: 10000 });
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    const r = await p.evaluate(async () => {
      const t0 = performance.now();
      const { layers, blurRect } = await window.__exportLayers();
      const ms = performance.now() - t0;
      const ov = await createImageBitmap(await window.__exportOverlay());
      const mk = () => { const c = document.createElement('canvas'); c.width = 1080; c.height = 1920; return c.getContext('2d'); };
      const a = mk(); const b = mk();
      a.drawImage(ov, 0, 0);
      for (const l of layers) b.drawImage(l.bitmap, l.x, l.y);
      const da = a.getImageData(0, 0, 1080, 1920).data; const db = b.getImageData(0, 0, 1080, 1920).data;
      let big = 0; let sum = 0;
      for (let i = 0; i < da.length; i += 4) {
        const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]), Math.abs(da[i + 3] - db[i + 3]));
        sum += d; if (d > 40) big++;
      }
      return { ms, names: layers.map((l) => l.name), intro: layers.map((l) => l.intro), floats: layers.map((l) => !!l.float), big, mean: sum / (da.length / 4), blurRect };
    });
    assert.ok(r.names.length >= 18 && r.names.length <= 22, `about twenty layers: ${r.names}`);
    assert.ok(!r.intro.some(Boolean), 'the entrance lettering and field are not cut unless the video asks for them');
    const at = (n) => r.names.indexOf(n);
    assert.equal(at('scrim'), 0, 'the scrim is the bottom layer');
    assert.ok(at('clothA') < at('giants') && at('giants') < at('confettiA') && at('confettiB') < at('dish') && at('dish') < at('confettiC') && at('confettiC') < at('top'), 'top cloth, then the cluster, then the dish, the bright confetti and the title');
    assert.ok(at('clothLow') < at('lowdeco') && at('lowdeco') < at('ring') && at('sparkles') < at('bar') && at('bar') < at('tile') && at('tile') < at('logos'), 'lower part paints in page order');
    assert.equal(r.floats[at('bar')], false, 'the Instagram bar does not float');
    assert.equal(r.floats[at('top')], false, 'the title does not float');
    assert.ok(r.blurRect && r.blurRect.w > 200, 'the logo pill area is reported, for the blurred patch');
    assert.ok(r.mean < 1.5, `the layers add up to the same picture (mean difference ${r.mean.toFixed(2)} of 255)`);
    assert.ok(r.big < 6000, `only anti-aliased edges differ (${r.big} px)`);
    assert.ok(r.ms < 20000, `preparing the layers takes a few seconds: ${Math.round(r.ms)} ms`);
  });
});

test('float: at the worst poses nothing collides (chips, stickers, pill, tile, bar)', async () => {
  await render({ ...worst('frame'), photoUrl: PIXEL, date: '2026-12-13' });
  await page.waitForSelector('#story .datetile.has3d', { timeout: 10000 });
  const run = () => page.evaluate(async () => {
    const { FLOATS } = await import('./js/float.js');
    const st = document.querySelector('#story').getBoundingClientRect();
    const s = 1080 / st.width;
    const box = (sel) => { const r = document.querySelector('#story ' + sel).getBoundingClientRect(); return { l: (r.left - st.left) * s, t: (r.top - st.top) * s, r: (r.right - st.left) * s, b: (r.bottom - st.top) * s }; };
    const ids = Object.keys(FLOATS);
    const pose = (sx, sy) => {   // sx, sy: a sign for every asset
      ids.forEach((id, i) => {
        const el = document.querySelector(`#story [data-float="${id}"]`);
        if (!el) return;
        const dx = sx[i] * FLOATS[id].ax; const dy = sy[i] * FLOATS[id].ay;
        if (el instanceof HTMLElement) el.style.translate = `${dx}px ${dy}px`;
        else el.setAttribute('transform', `translate(${dx} ${dy})`);
      });
    };
    const read = () => ({
      title: box('.hero-title'), chips: box('[data-float="chips"]'), kkn: box('[data-float="kkn"]'), burst: box('[data-float="burst"]'),
      ribbon: box('[data-float="ribbon"]'), sparkles: box('[data-float="sparkles"]'), tile: box('[data-float="tile"]'),
      logos: box('[data-float="logos"]'), bar: box('.bar'),
    });
    const rest = (pose(ids.map(() => 0), ids.map(() => 0)), read());
    const hit = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
    const problems = [];
    const n = ids.length;
    for (let m = 0; m < 128; m++) {   // 128 sign patterns for the assets that can meet each other; the rest follow a rotating pattern
      const sy = ids.map((_, i) => ((m >> (i % 7)) & 1 ? 1 : -1) * (i > 6 && (m >> 3) & 1 ? -1 : 1));
      // the chips, the KKN sticker and the starburst move as one by design (same numbers in js/float.js)
      for (const follower of ['kkn', 'burst']) sy[ids.indexOf(follower)] = sy[ids.indexOf('chips')];
      for (const sxFlip of [1, -1]) {
        pose(sy.map((v) => v * sxFlip), sy);
        const q = read();
        const check = (name, cond) => { if (!cond) problems.push(`${name} @${m}/${sxFlip}`); };
        check('chips overlap the title', !hit(q.chips, q.title));
        check('chips overlap the tile', !hit(q.chips, q.tile));
        check('chips overlap the logo pill', !hit(q.chips, q.logos));
        check('chips overlap the sparkles', !hit(q.chips, q.sparkles));
        check('tile overlaps the sticker pile', !hit(q.tile, q.ribbon));
        check('pill overlaps the tile', !hit(q.logos, q.tile));
        check('ribbon sits on the bar', q.ribbon.b <= q.bar.t - 20);
        check('the chips/KKN gap closed', q.kkn.t - q.chips.b >= rest.kkn.t - rest.chips.b - 0.2);
        check('the starburst bites into the chips more than at rest', (q.chips.b - q.burst.t) <= (rest.chips.b - rest.burst.t) + 6);
      }
    }
    pose(ids.map(() => 0), ids.map(() => 0));
    return { problems: [...new Set(problems)].slice(0, 6), n };
  });
  const r = await run();
  assert.deepEqual(r.problems, [], 'no collisions at any combination of the extreme poses');
});

// ---------- export quality ----------

test('quality: the standard size is the default, and High gives a 2160x3840 PNG with the photo drawn sharp', async () => {
  const jpeg = await makeJpeg(1080, 1920, 'photo');
  await withEditor({}, async (p) => {
    assert.equal(await p.locator('#quality').inputValue(), '1', 'standard is the default');
    await p.setInputFiles('[name=photo]', { name: 'f.jpg', mimeType: 'image/jpeg', buffer: jpeg });
    await p.waitForSelector('#story .datetile.has3d', { timeout: 10000 });
    await p.selectOption('#quality', '2');
    const { buf } = await exportViaButton(p);
    assert.deepEqual(pngSize(buf), { width: 2160, height: 3840 });
    assert.ok(buf.length > 400_000, `a real picture, not an empty canvas: ${buf.length} bytes`);
    assert.equal(await p.locator('#notice').isVisible(), false, 'no fallback notice: the high size worked');
    // the file really is drawn at 2x: decode it and look at the bar (pale, opaque) and the title area (not empty)
    const probe = await p.evaluate(async (b64) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
      return { size: [bmp.width, bmp.height], bar: Array.from(g.getImageData(1900, 3800, 1, 1).data), mid: Array.from(g.getImageData(1080, 1900, 1, 1).data) };
    }, buf.toString('base64'));
    assert.deepEqual(probe.size, [2160, 3840]);
    assert.ok(probe.bar.slice(0, 3).every((v) => v > 190) && probe.bar[3] === 255, `the bar is at 2x coordinates: ${probe.bar}`);
    assert.equal(probe.mid[3], 255, 'the photo fills the middle');
  });
});

// ---------- docs layout: editor wiring ----------

const spyRevoke = async (_c, p) => {
  await p.addInitScript(() => {
    window.__revoked = [];
    const orig = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (u) => { window.__revoked.push(u); orig(u); };
  });
};
const jpegFile = (name, buffer) => ({ name, mimeType: 'image/jpeg', buffer });
const docSrcs = (p) => p.locator('#story .doc-photo img').evaluateAll((is) => is.map((i) => i.src));

test('docs editor: the Documentation option sits after Frame, and choosing it swaps the photo inputs', async () => {
  await withEditor({}, async (p) => {
    assert.equal(await p.locator('#layout option[value=docs]').textContent(), 'Dokumentasi (1 to 3 photos)');
    assert.equal(await p.locator('#photo-field').isVisible(), true);
    assert.equal(await p.locator('#photos-field').isVisible(), false);
    assert.equal(await p.locator('#photos-field span').textContent(), 'Photos (1 to 3)');
    assert.equal(await p.getAttribute('[name=photos]', 'multiple'), '');
    await p.selectOption('#layout', 'docs');
    assert.equal(await p.getAttribute('#story', 'data-docs'), 'true');
    assert.equal(await p.locator('#photo-field').isVisible(), false);
    assert.equal(await p.locator('#photos-field').isVisible(), true);
    assert.equal(await p.locator('#replay-intro').isVisible(), true, 'the entrance can be replayed, as in Frame');
    assert.equal(await p.locator('#download').textContent(), 'Download PNG');
    assert.equal(await p.locator('#download-video').isVisible(), false);
    assert.equal(await p.locator('#intro-video-label').isVisible(), false);
    await p.selectOption('#layout', 'photo');
    assert.equal(await p.locator('#photo-field').isVisible(), true);
    assert.equal(await p.locator('#photos-field').isVisible(), false);
    assert.equal(await p.locator('#replay-intro').isVisible(), false);
  });
});

test('docs editor: three chosen photos render three frames with blob: sources', async () => {
  const files = [jpegFile('a.jpg', await makeJpeg(600, 800)), jpegFile('b.jpg', await makeJpeg(800, 600)), jpegFile('c.jpg', await makeJpeg(500, 500))];
  await withEditor({}, async (p) => {
    await p.selectOption('#layout', 'docs');
    assert.equal(await p.locator('#story .doc-photo img').count(), 3, 'placeholders first');
    await p.setInputFiles('[name=photos]', files);
    await p.waitForFunction(() => { const is = [...document.querySelectorAll('#story .doc-photo img')]; return is.length === 3 && is.every((i) => i.src.startsWith('blob:') && i.complete); });
    assert.equal(await p.locator('#story .doc-photo').count(), 3);
    assert.equal(await p.locator('#error').isVisible(), false);
    assert.equal(await p.locator('#notice').isVisible(), false);
    assert.equal(await p.locator('#download').textContent(), 'Download PNG');
  });
});

test('docs editor: more than 3 files use the first 3 and say so', async () => {
  const files = [];
  for (const n of [1, 2, 3, 4]) files.push(jpegFile(`p${n}.jpg`, await makeJpeg(300 + n * 20, 400)));
  await withEditor({}, async (p) => {
    await p.selectOption('#layout', 'docs');
    await p.setInputFiles('[name=photos]', files);
    await p.waitForFunction(() => document.querySelector('#notice')?.hidden === false);
    assert.equal(await p.locator('#notice').textContent(), 'Only the first 3 photos are used.');
    assert.equal(await p.locator('#story .doc-photo').count(), 3);
    assert.ok((await docSrcs(p)).every((s) => s.startsWith('blob:')));
    // choosing three again clears the notice
    await p.setInputFiles('[name=photos]', files.slice(0, 3));
    await p.waitForFunction(() => document.querySelector('#notice')?.hidden === true);
  });
});

test('docs editor: a video among the photos is ignored with a message', async () => {
  const clip = await makeClip(1);
  const good = jpegFile('a.jpg', await makeJpeg(400, 600));
  await withEditor({}, async (p) => {
    await p.selectOption('#layout', 'docs');
    await p.setInputFiles('[name=photos]', [good, { name: 'klip.webm', mimeType: 'video/webm', buffer: clip }]);
    await p.waitForFunction(() => document.querySelector('#error')?.hidden === false);
    assert.match(await p.locator('#error').textContent(), /video/i);
    await p.waitForFunction(() => { const is = [...document.querySelectorAll('#story .doc-photo img')]; return is.length === 1 && is[0].src.startsWith('blob:'); });
    assert.equal(await p.locator('#story video').count(), 0, 'no video in this layout');
  });
});

test('docs editor: one undecodable photo among several is left out and the rest stay', async () => {
  const a = jpegFile('a.jpg', await makeJpeg(400, 600));
  const c = jpegFile('c.jpg', await makeJpeg(600, 400));
  await withEditor({ setup: spyRevoke }, async (p) => {
    await p.selectOption('#layout', 'docs');
    await p.setInputFiles('[name=photos]', [a, jpegFile('x.jpg', Buffer.from('this is not a jpeg at all')), c]);
    await p.waitForFunction(() => document.querySelector('#error')?.hidden === false);
    assert.equal(await p.locator('#error').textContent(), 'A photo could not be read and was left out. Try a JPEG or PNG.');
    await p.waitForFunction(() => { const is = [...document.querySelectorAll('#story .doc-photo img')]; return is.length === 2 && is.every((i) => i.src.startsWith('blob:') && i.complete && i.naturalWidth > 0); });
    assert.equal(await p.locator('#story .doc-photo').count(), 2);
    assert.equal((await p.evaluate(() => window.__revoked)).length, 1, 'only the broken one was released');
  });
});

test('docs editor: all photos undecodable falls back to the placeholders', async () => {
  await withEditor({}, async (p) => {
    await p.selectOption('#layout', 'docs');
    await p.setInputFiles('[name=photos]', [jpegFile('x.jpg', Buffer.from('nope')), jpegFile('y.jpg', Buffer.from('nope too'))]);
    await p.waitForFunction(() => document.querySelector('#error')?.hidden === false);
    await p.waitForFunction(() => { const is = [...document.querySelectorAll('#story .doc-photo img')]; return is.length === 3 && is.every((i) => !i.src.startsWith('blob:')); });
  });
});

test('docs editor: new photos revoke the old object URLs, and switching layouts keeps each input\'s photos', async () => {
  const a = jpegFile('a.jpg', await makeJpeg(600, 800));
  const b = jpegFile('b.jpg', await makeJpeg(800, 600));
  const c = jpegFile('c.jpg', await makeJpeg(500, 500));
  const single = jpegFile('s.jpg', await makeJpeg(700, 900));
  await withEditor({ setup: spyRevoke }, async (p) => {
    await p.setInputFiles('[name=photo]', single);
    await p.waitForFunction(() => document.querySelector('#story .bg img')?.src.startsWith('blob:'));
    const frameSrc = await p.evaluate(() => document.querySelector('#story .bg img').src);
    await p.selectOption('#layout', 'docs');
    await p.setInputFiles('[name=photos]', [a, b, c]);
    await p.waitForFunction(() => document.querySelectorAll('#story .doc-photo img[src^="blob:"]').length === 3);
    const first = await docSrcs(p);
    assert.equal(new Set(first).size, 3);
    // away and back: the same three photos, the single photo untouched
    await p.selectOption('#layout', 'frame');
    assert.equal(await p.evaluate(() => document.querySelector('#story .bg img').src), frameSrc, 'the Frame photo is still its own');
    await p.selectOption('#layout', 'docs');
    assert.deepEqual(await docSrcs(p), first, 'the three photos survived the round trip');
    assert.equal((await p.evaluate(() => window.__revoked)).length, 0, 'nothing was released by switching');
    // replacing them releases every old URL
    await p.setInputFiles('[name=photos]', [a]);
    await p.waitForFunction(() => document.querySelectorAll('#story .doc-photo').length === 1);
    const revoked = await p.evaluate(() => window.__revoked);
    for (const u of first) assert.ok(revoked.includes(u), `released ${u}`);
    assert.ok(!revoked.includes(frameSrc), 'the single photo was not released');
    // clearing the input returns to the placeholders
    await p.setInputFiles('[name=photos]', []);
    await p.waitForFunction(() => { const is = [...document.querySelectorAll('#story .doc-photo img')]; return is.length === 3 && is.every((i) => !i.src.startsWith('blob:')); });
  });
});

test('docs editor: a clip chosen for the Frame does not turn the Documentation PNG into an overlay', async () => {
  const clip = await makeClip(1);
  await withEditor({}, async (p) => {
    await p.setInputFiles('[name=photo]', { name: 'klip.webm', mimeType: 'video/webm', buffer: clip });
    await p.waitForSelector('#story .bg video');
    assert.equal(await p.locator('#download').textContent(), 'Download overlay PNG');
    await p.selectOption('#layout', 'docs');
    assert.equal(await p.locator('#download').textContent(), 'Download PNG');
    assert.equal(await p.locator('#download-video').isVisible(), false);
    assert.equal(await p.locator('#intro-video-label').isVisible(), false);
    assert.equal(await p.locator('#story video').count(), 0);
    await p.selectOption('#layout', 'frame');
    await p.waitForSelector('#story .bg video');
    assert.equal(await p.locator('#download').textContent(), 'Download overlay PNG', 'the clip is still there for the Frame');
  });
});

// ---------- docs layout: PNG export ----------

/** A solid-colour PNG, made inside the throwaway page. */
async function solidPng(w, h, color) {
  const b64 = await page.evaluate(({ w, h, color }) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    return c.toDataURL('image/png').split(',')[1];
  }, { w, h, color });
  return Buffer.from(b64, 'base64');
}
const SOLIDS = [['red', [255, 0, 0]], ['green', [0, 200, 0]], ['blue', [0, 0, 255]]];
const pngFile = (name, buffer) => ({ name, mimeType: 'image/png', buffer });
const solidFiles = async (n) => Promise.all(SOLIDS.slice(0, n).map(async ([name, c]) => pngFile(`${name}.png`, await solidPng(400, 600, `rgb(${c.join(',')})`))));

/** Chooses the Documentation layout and the photos, and waits until the preview and its logos are ready. */
async function openDocs(p, files) {
  await p.selectOption('#layout', 'docs');
  await p.setInputFiles('[name=photos]', files);
  await p.waitForFunction((n) => { const is = [...document.querySelectorAll('#story .doc-photo img')]; return is.length === n && is.every((i) => i.src.startsWith('blob:') && i.complete && i.naturalWidth > 0); }, files.length);
  await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
    && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
}

/** Mean RGB of a 9x9 patch around each point (PNG pixels). */
async function patchMeans(buf, points) {
  const rects = await pngRects(buf, points.map(([x, y]) => [x - 4, y - 4, 9, 9]));
  return rects.map(({ data }) => {
    const n = data.length / 4; const m = [0, 0, 0, 0];
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 4; c++) m[c] += data[i + c] / n;
    return m;
  });
}
const near = (px, want, tol = 40) => want.every((v, i) => Math.abs(px[i] - v) <= tol);
const frameCentres = (n, s = 1) => docFrames(n).map((f) => [Math.round((f.x + f.w / 2) * s), Math.round((f.y + f.h / 2) * s)]);

test('docs export: standard and High sizes, each photo drawn in its own frame', async () => {
  for (const n of [1, 2, 3]) {
    const files = await solidFiles(n);
    await withEditor({}, async (p) => {
      await openDocs(p, files);
      const { buf } = await exportViaButton(p, 40000);
      assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
      const means = await patchMeans(buf, frameCentres(n));
      means.forEach((px, i) => assert.ok(near(px, SOLIDS[i][1]) && px[3] > 254, `${n} photos: frame ${i} is ${SOLIDS[i][0]} in the PNG: ${px.map(Math.round)}`));
      assert.equal(await p.locator('#notice').isVisible(), false);
    });
  }
  const files = await solidFiles(3);
  await withEditor({}, async (p) => {
    await openDocs(p, files);
    await p.selectOption('#quality', '2');
    const { buf } = await exportViaButton(p, 40000);
    assert.deepEqual(pngSize(buf), { width: 2160, height: 3840 });
    const means = await patchMeans(buf, frameCentres(3, 2));
    means.forEach((px, i) => assert.ok(near(px, SOLIDS[i][1]) && px[3] > 254, `High: frame ${i} is ${SOLIDS[i][0]}: ${px.map(Math.round)}`));
    assert.equal(await p.locator('#notice').isVisible(), false, 'no fallback notice: the high size worked');
  });
});

test('docs export: the Dokumentasi lettering, sticker pile, bar, date tile and logo pill are in the PNG next to the photos', async () => {
  const files = await solidFiles(3);
  await withEditor({}, async (p) => {
    await openDocs(p, files);
    await p.waitForSelector('#story .datetile.has3d img.dt-3d', { timeout: 15000 });
    const where = await p.evaluate(() => {
      const story = document.getElementById('story').getBoundingClientRect();
      const k = 1080 / story.width;
      const r = (q) => { const b = document.querySelector('#story ' + q).getBoundingClientRect(); return [(b.left - story.left) * k, (b.top - story.top) * k, b.width * k, b.height * k]; };
      return { brand: r('.brand'), head: r('.hero-title'), tile: r('.datetile img.dt-3d'), logos: r('.logos') };
    });
    const { buf } = await exportViaButton(p, 40000);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    const sb = where.brand[2] / 740;
    const wordRect = [Math.round(where.head[0] + 40), Math.round(where.head[1] + 10), 440, 110];   // the script word, rotated, over jade
    const [bar, brand, word, tile] = await pngRects(buf, [
      [20, 1800, 60, 100],
      [Math.round(where.brand[0] + 26 * sb), Math.round(where.brand[1] + 50 * sb), Math.round(32 * sb), Math.round(66 * sb)],
      wordRect,
      [Math.round(where.tile[0]), Math.round(where.tile[1]), Math.round(where.tile[2]), Math.round(where.tile[3])],
    ]);
    assert.ok(bar.data.filter((_, i) => i % 4 === 3).every((a) => a === 255), 'the bar is opaque');
    assert.ok(medianRgb(bar).every((v) => v > 200), `the bar is pale: ${medianRgb(bar)}`);
    const lime = (r) => { let n = 0; for (let i = 0; i < r.data.length; i += 4) if (r.data[i] > 150 && r.data[i + 1] > 220 && r.data[i + 2] < 140) n++; return n; };
    assert.ok(lime(brand) > 0.5 * brand.w * brand.h, `the KKN sticker is lime: ${lime(brand)}`);
    assert.ok(lime(word) > 0.03 * word.w * word.h, `the lime Dokumentasi lettering is in the PNG (gradient fills survive the export): ${lime(word)} px`);
    for (const [, c] of SOLIDS) {
      const m = medianRgb(word);
      assert.ok(!near(m, c), `no photo colour under the lettering: ${m}`);
    }
    let cream = 0;
    for (let k = 0; k < tile.data.length; k += 4) {
      const r = tile.data[k]; const g = tile.data[k + 1]; const b = tile.data[k + 2];
      if (r > 225 && g > 210 && r - b > 12 && r - b < 110) cream++;
    }
    assert.ok(cream > 150, `the 3D date tile is in the PNG: ${cream} px`);
    for (const px of await logoChipFill(p, buf)) assert.ok(px.every((v) => v > 225), `a logo chip is white in the PNG: ${px}`);
    for (const n of await logoInk(p, buf)) assert.ok(n > 30, `logo artwork is in the PNG: ${n}`);
  });
});

test('docs export: the PNG is taken at rest and without the entrance lettering while the preview is mid-entrance', async () => {
  const files = await solidFiles(3);
  await withEditor(MOTION, async (p) => {
    await openDocs(p, files);
    await entranceOver(p);
    await p.click('#replay-intro');
    await p.waitForFunction(() => document.getElementById('story').dataset.intro === 'playing', null, { timeout: 5000 });
    assert.equal(await p.locator('#story .intro').count() > 0, true, 'the preview has the lettering in it');
    const { buf } = await exportViaButton(p, 40000);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    const means = await patchMeans(buf, frameCentres(3));
    means.forEach((px, i) => assert.ok(near(px, SOLIDS[i][1]) && px[3] > 254, `frame ${i} shows its photo, not the entrance: ${px.map(Math.round)}`));
    // the frames sit where the geometry says, tilt and all: a corner just inside the tilted top frame is photo, just outside is not
    const top = docFrames(3)[0];
    const edge = await patchMeans(buf, [[Math.round(top.x + 40), Math.round(top.y - 60)]]);
    assert.ok(!near(edge[0], SOLIDS[0][1]), `just above the top frame is not photo: ${edge[0].map(Math.round)}`);
  });
});

test('docs export: three 4000x6000 photos export quickly, scaled per frame, and every object URL made for it is revoked', async () => {
  const big = await makeJpeg(4000, 6000);
  const files = [jpegFile('a.jpg', big), jpegFile('b.jpg', big), jpegFile('c.jpg', big)];
  await withEditor({
    setup: async (_c, p) => {
      await p.addInitScript(() => {
        window.__made = new Map();
        window.__gone = new Set();
        const make = URL.createObjectURL.bind(URL);
        URL.createObjectURL = (b) => { const u = make(b); window.__made.set(u, b); return u; };
        const drop = URL.revokeObjectURL.bind(URL);
        URL.revokeObjectURL = (u) => { window.__gone.add(u); drop(u); };
      });
    },
  }, async (p) => {
    await p.selectOption('#layout', 'docs');
    await p.setInputFiles('[name=photos]', files);
    await p.waitForFunction(() => { const is = [...document.querySelectorAll('#story .doc-photo img')]; return is.length === 3 && is.every((i) => i.src.startsWith('blob:') && i.complete && i.naturalWidth === 4000); }, null, { timeout: 30000 });
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    const before = await p.evaluate(() => [...window.__made.keys()]);
    const t0 = Date.now();
    const { buf } = await exportViaButton(p, 40000);
    const ms = Date.now() - t0;
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    // This times the whole export (fonts, logos, the calendar wait, the download), so it is a loose bound, the same 20 s the other
    // timing check allows. It guards against decoding and embedding three 4000x6000 photos raw, which is minutes, not seconds.
    assert.ok(ms < 20000, `three 4000x6000 photos exported in ${ms} ms`);
    const made = await p.evaluate(async (before) => {
      const out = [];
      for (const [u, b] of window.__made) {
        if (before.includes(u)) continue;
        const dims = b.type.startsWith('image/') && b.type !== 'image/svg+xml' ? await createImageBitmap(b).then((m) => [m.width, m.height]).catch(() => null) : null;
        out.push({ type: b.type, size: b.size, dims, revoked: window.__gone.has(u) });
      }
      return out;
    }, before);
    // the PNG handed to the download keeps its own URL for 60 s by design; everything else is the export's
    const leaked = made.filter((m) => m.type !== 'image/png' && !m.revoked);
    const jpegs = made.filter((m) => m.type === 'image/jpeg');
    assert.ok(jpegs.length >= 3, `the export made scaled JPEGs, one per photo: ${JSON.stringify(made)}`);
    for (const j of jpegs) assert.ok(j.dims && j.dims[0] <= 1080 && j.dims[1] <= 1920, `a scaled picture, not the 4000x6000 original: ${JSON.stringify(j)}`);
    assert.deepEqual(leaked, [], 'everything the export created was revoked');
  });
});

test('docs export: a clip loaded for the Frame, then the Documentation layout, still exports the full picture with the photos', async () => {
  const clip = await makeClip(1);
  const files = await solidFiles(3);
  await withEditor({}, async (p) => {
    await loadClip(p, clip);
    await openDocs(p, files);
    assert.equal(await p.locator('#story video').count(), 0);
    const { buf } = await exportViaButton(p, 40000);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    const means = await patchMeans(buf, [...frameCentres(3), [540, 1500]]);
    means.slice(0, 3).forEach((px, i) => assert.ok(near(px, SOLIDS[i][1]) && px[3] > 254, `frame ${i} is drawn, not a transparent overlay: ${px.map(Math.round)}`));
    assert.equal(Math.round(means[3][3]), 255, 'the canvas is opaque between the photos and the bar: the background is in the PNG');
    // and back on the Frame the clip is still an overlay
    await p.selectOption('#layout', 'frame');
    await p.waitForSelector('#story .bg video');
    const { px } = await alphaAt(p, '__exportOverlay', [[540, 900]]);
    assert.equal(px[0][3], 0, 'the Frame overlay is still transparent');
  });
});

/** An asymmetric picture: `a` up to `frac` of the way along `axis` ('x' left to right, 'y' top to bottom), `b` after it, and a white line across the middle. */
async function splitPng(w, h, axis, frac, a, b) {
  const b64 = await page.evaluate(({ w, h, axis, frac, a, b }) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = b; g.fillRect(0, 0, w, h);
    g.fillStyle = a;
    if (axis === 'x') g.fillRect(0, 0, w * frac, h); else g.fillRect(0, 0, w, h * frac);
    g.fillStyle = '#fff';
    if (axis === 'x') g.fillRect(w / 2 - w * 0.01, 0, w * 0.02, h); else g.fillRect(0, h / 2 - h * 0.01, w, h * 0.02);
    return c.toDataURL('image/png').split(',')[1];
  }, { w, h, axis, frac, a, b });
  return Buffer.from(b64, 'base64');
}

/** Names the nearest of red, blue, green, white for each sample along a line through a frame, in a PNG (`s` = PNG px per story px). */
function lineClasses(p, b64, { cx, cy, dx, dy, half, s }) {
  return p.evaluate(async ({ b64, cx, cy, dx, dy, half, s }) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const palette = { red: [255, 0, 0], blue: [0, 0, 255], green: [0, 200, 0], white: [255, 255, 255] };
    const out = [];
    for (let t = -half + 3; t <= half - 3; t++) {
      const d = g.getImageData(Math.round((cx + t * dx) * s) - 1, Math.round((cy + t * dy) * s) - 1, 3, 3).data;
      let r = 0; let gr = 0; let bl = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i] / 9; gr += d[i + 1] / 9; bl += d[i + 2] / 9; }
      let best = ''; let bd = 1e9;
      for (const [name, v] of Object.entries(palette)) { const e = (r - v[0]) ** 2 + (gr - v[1]) ** 2 + (bl - v[2]) ** 2; if (e < bd) { bd = e; best = name; } }
      out.push({ t, name: bd < 90 * 90 ? best : '?' });
    }
    return out;
  }, { b64, cx, cy, dx, dy, half, s });
}
/** Where along the line (in frame content px from its start) the colour first changes from `a` to `b`, and where the white line is centred. */
function splitAt(cls, a, b) {
  const start = cls[0].t;
  const ai = cls.findLastIndex((c, i) => c.name === a && cls.slice(0, i).every((q) => q.name === a || q.name === 'white'));
  const first = cls.findIndex((c) => c.name === b);
  const white = cls.filter((c) => c.name === 'white').map((c) => c.t);
  return { split: first < 0 ? null : cls[first].t - start, aEnd: ai < 0 ? null : cls[ai].t - start, startName: cls[0].name, endName: cls[cls.length - 1].name, white: white.length ? white.reduce((x, y) => x + y) / white.length : null, whiteCount: white.length };
}

// the frame most unlike the picture: 3 photos, the lower-left frame (411x317 content) holds a 3:1 picture, so only its middle is shown
// (horizontal crop); 2 photos, the upper frame (896x318 content) holds a square one (vertical crop)
const COVER_CASES = [
  { name: 'wide picture in a squarer frame (sides cut)', n: 3, idx: 1, pw: 1200, ph: 400, axis: 'x', frac: 0.35, a: 'red', b: 'blue', ca: '#ff0000', cb: '#0000ff' },
  { name: 'square picture in a wide frame (top and bottom cut)', n: 2, idx: 0, pw: 600, ph: 600, axis: 'y', frac: 0.4, a: 'green', b: 'red', ca: '#00c800', cb: '#ff0000' },
];

for (const c of COVER_CASES) {
  test(`docs export: a photo is cover-cropped about its centre, not stretched, and matches the preview (${c.name})`, async () => {
    const asym = pngFile('asym.png', await splitPng(c.pw, c.ph, c.axis, c.frac, c.ca, c.cb));
    const filler = await solidFiles(3);
    const files = Array.from({ length: c.n }, (_, i) => (i === c.idx ? asym : filler[i % 3]));
    await withEditor({}, async (p) => {
      await openDocs(p, files);
      const f = docFrames(c.n)[c.idx];
      const a = f.rot * Math.PI / 180;
      const dir = c.axis === 'x' ? { dx: Math.cos(a), dy: Math.sin(a) } : { dx: -Math.sin(a), dy: Math.cos(a) };
      const box = await p.evaluate((i) => { const cs = getComputedStyle(document.querySelectorAll('#story .doc-photo img')[i]); return { w: parseFloat(cs.width), h: parseFloat(cs.height) }; }, c.idx);
      const along = c.axis === 'x' ? box.w : box.h;
      // what a cover crop shows: the picture scaled until it fills the frame, cut equally on the long side
      const scale = Math.max(box.w / c.pw, box.h / c.ph);
      const vis = along / scale;
      const picAlong = c.axis === 'x' ? c.pw : c.ph;
      const off = (picAlong - vis) / 2;
      const expectSplit = ((picAlong * c.frac - off) / vis) * along;       // where colour a ends, in frame px from the frame's edge
      const stretchSplit = c.frac * along;                                   // where a stretched picture would put it
      assert.ok(Math.abs(expectSplit - stretchSplit) > 25, `the case tells cover from stretch: ${expectSplit} vs ${stretchSplit}`);
      const where = { cx: f.x + f.w / 2, cy: f.y + f.h / 2, ...dir, half: along / 2 };
      const shot = (await p.locator('#story').screenshot()).toString('base64');
      const story = await p.locator('#story').boundingBox();
      const prev = splitAt(await lineClasses(p, shot, { ...where, s: story.width / 1080 }), c.a, c.b);

      const standard = (await exportViaButton(p, 40000)).buf;
      await p.selectOption('#quality', '2');
      const high = (await exportViaButton(p, 60000)).buf;
      for (const [label, buf, k] of [['standard', standard, 1], ['High', high, 2]]) {
        assert.deepEqual(pngSize(buf), { width: 1080 * k, height: 1920 * k });
        const got = splitAt(await lineClasses(p, buf.toString('base64'), { ...where, s: k }), c.a, c.b);
        assert.equal(got.startName, c.a, `${label}: the frame starts on ${c.a}`);
        assert.equal(got.endName, c.b, `${label}: the frame ends on ${c.b}`);
        assert.ok(Math.abs(got.split - expectSplit) <= 6, `${label}: ${c.a} ends ${got.split} px in, a cover crop puts it at ${expectSplit.toFixed(1)} (a stretch would be ${stretchSplit.toFixed(1)})`);
        assert.ok(got.whiteCount >= 3 && Math.abs(got.white) <= 4, `${label}: the picture's centre line sits at the frame's centre: ${got.white}`);
        // the exported frame is the preview's frame, as the browser draws it with object-fit: cover
        assert.ok(Math.abs(got.split - prev.split) <= 8, `${label}: the split is where the preview has it: export ${got.split}, preview ${prev.split}`);
        assert.ok(Math.abs(got.white - prev.white) <= 6, `${label}: the centre line is where the preview has it: export ${got.white}, preview ${prev.white}`);
      }
    });
  });
}

test('docs export: with no photo chosen the three placeholder frames are exported, opaque', async () => {
  await withEditor({}, async (p) => {
    await p.selectOption('#layout', 'docs');
    await p.waitForFunction(() => document.querySelectorAll('#story .doc-photo img').length === 3 && [...document.querySelectorAll('#story .doc-photo img')].every((i) => i.complete && i.naturalWidth > 0));
    await p.waitForFunction(() => document.querySelectorAll('#story .logo img').length === 3
      && [...document.querySelectorAll('#story .logo img')].every((i) => i.complete && i.naturalWidth > 0));
    const { buf } = await exportViaButton(p, 40000);
    assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 });
    assert.equal(await p.locator('#error').isVisible(), false);
    // each placeholder photo is the preview's: same colours at the frame centre, not the backdrop showing through an empty frame
    const shot = await p.locator('#story').screenshot();
    const s = (await p.locator('#story').boundingBox()).width / 1080;
    const big = (buf2, k) => pngRects(buf2, frameCentres(3, k).map(([x, y]) => [x - 12 * k, y - 12 * k, 25 * k, 25 * k])).then((rs) => rs.map((r) => medianRgb(r)));
    const exported = await big(buf, 1);
    const previewed = await pngRects(shot, frameCentres(3, s).map(([x, y]) => [x - 5, y - 5, 11, 11])).then((rs) => rs.map((r) => medianRgb(r)));
    const means = await patchMeans(buf, frameCentres(3));
    means.forEach((px, i) => assert.ok(px[3] > 254, `placeholder frame ${i} is opaque in the PNG: ${px.map(Math.round)}`));
    exported.forEach((px, i) => assert.ok(near(px, previewed[i], 45), `placeholder frame ${i} matches the preview: export ${px}, preview ${previewed[i]}`));
  });
});

test('docs export: a long caption is cut with an ellipsis in the PNG copy, as in the preview', async () => {
  const files = await solidFiles(2);
  await withEditor({}, async (p) => {
    await openDocs(p, files);
    await p.fill('[name=caption]', LONG_CAPTION);
    await p.waitForFunction(() => document.querySelector('#story .doc-caption-text')?.textContent.length > 300);
    // the copy html-to-image is handed: what the caption strip reads there is what the PNG shows
    await p.evaluate(() => {
      const real = window.htmlToImage.toPng;
      window.__copyCaption = null;
      window.htmlToImage.toPng = (node, ...rest) => { window.__copyCaption = node.querySelector('.doc-caption-text')?.textContent ?? null; return real(node, ...rest); };
    });
    await exportViaButton(p, 40000);
    const copy = await p.evaluate(() => window.__copyCaption);
    assert.ok(copy && copy.endsWith('\u2026'), `the exported caption ends with an ellipsis: ...${copy?.slice(-30)}`);
    assert.ok(copy.length < LONG_CAPTION.length && LONG_CAPTION.startsWith(copy.slice(0, -1)), 'and is a cut of the caption, not another text');
  });
});

test('docs editor: the photos-input messages go away when the layout leaves Documentation, other messages stay', async () => {
  const files = [];
  for (const n of [1, 2, 3, 4]) files.push(jpegFile(`p${n}.jpg`, await makeJpeg(300 + n * 20, 400)));
  await withEditor({}, async (p) => {
    await p.selectOption('#layout', 'docs');
    await p.setInputFiles('[name=photos]', [...files, { name: 'klip.webm', mimeType: 'video/webm', buffer: Buffer.from('x') }]);
    await p.waitForFunction(() => document.querySelector('#notice')?.hidden === false && document.querySelector('#error')?.hidden === false);
    for (const layout of ['frame', 'photo', 'announcement', 'stats']) {
      await p.selectOption('#layout', 'docs');
      await p.selectOption('#layout', layout);
      assert.equal(await p.locator('#notice').isVisible(), false, `notice gone on ${layout}`);
      assert.equal(await p.locator('#error').isVisible(), false, `error gone on ${layout}`);
      // choosing the photos again brings them back for the next round
      await p.selectOption('#layout', 'docs');
      await p.setInputFiles('[name=photos]', [...files, { name: 'klip.webm', mimeType: 'video/webm', buffer: Buffer.from('x') }]);
      await p.waitForFunction(() => document.querySelector('#notice')?.hidden === false && document.querySelector('#error')?.hidden === false);
    }
    // a message of the single photo input is not touched by leaving the layout
    await p.selectOption('#layout', 'frame');
    await p.setInputFiles('[name=photo]', { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not a jpeg at all') });
    await p.waitForFunction(() => document.getElementById('error')?.hidden === false);
    await p.selectOption('#layout', 'photo');
    assert.equal(await p.locator('#error').textContent(), 'That photo could not be read. Try a JPEG or PNG.');
    assert.equal(await p.locator('#error').isVisible(), true);
  });
});
