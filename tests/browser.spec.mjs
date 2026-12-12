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
        const g = document.querySelector('#story .glass');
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
          const r = document.querySelector('#story .glass').getBoundingClientRect();
          return { left: r.left, right: r.right };
        });
        for (const b of await textBoxes(page)) {
          const where = `${layout} ${b.cls} ${JSON.stringify(b)}`;
          assert.ok(b.left >= 60 && b.right <= 1020 && b.top >= 250 && b.bottom <= 1580, where);
          assert.ok(b.left >= glass.left && b.right <= glass.right, `inside card: ${where}`);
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
    if (kind === 'stripes') {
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
    assert.equal(await p.getAttribute('#story', 'data-layout'), 'photo');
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
    const { buf } = await exportViaButton(p, 10000);
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 10000, `export took ${elapsed}ms`);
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
