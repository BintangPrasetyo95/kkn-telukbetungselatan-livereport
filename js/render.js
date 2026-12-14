// Turns a Report into DOM inside the fixed 1080x1920 #story element.
// All user text goes in via textContent; never innerHTML.
import { infoChips, cleanStats, dateParts, igHandle } from './model.js';
import { buildDecor } from './decor.js';
import { buildHeroTitle } from './hero.js';
import { buildBrand } from './brand.js';
import { buildIntro } from './intro.js';
import { calendarUrl, loadCalendar3d } from './calendar3d.js';
import { docFrames, DOCS_CAPTION, DOCS_MAX } from './docs.js';

/** Fixed brand tag (top row, or plate 1 in the frame layout); the editable program label lives in the card. */
const TAG_TEXT = 'KKN TBS 2027';
const PLACEHOLDER_URL = new URL('../assets/placeholder.png', import.meta.url).href;

const SVG_NS = 'http://www.w3.org/2000/svg';

const LAYOUTS = ['frame', 'photo', 'announcement', 'stats', 'docs'];

/** The two logo files baked into the frame layout. Replace the files to replace the logos. */
const LOGO_FILES = ['assets/logos/logo-3.png', 'assets/logos/logo-2.png', 'assets/logos/logo-1.png']; // left to right: logo 3 is the leftmost
/** Loads of logo images still in flight, so an export can wait for them (see logosSettled). */
const pendingLogos = new Set();

/** Stroke icons, 24x24 viewBox. Paths are static strings, never user input. */
const ICONS = {
  pin: ['M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z', 'M12 12.2a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4z'],
  clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7.5V12l3 2'],
  instagram: ['M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M17.2 6.8h.01'],
  spark: ['M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z'],
  day: ['M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v12A1.5 1.5 0 0 1 19 20.5H5A1.5 1.5 0 0 1 3.5 19V7A1.5 1.5 0 0 1 5 5.5z', 'M3.5 10h17', 'M8 3.5v4M16 3.5v4'],
};

/**
 * @param {string} tag
 * @param {string} [cls]
 * @param {string} [text]
 */
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** @param {'pin'|'clock'|'day'|'instagram'|'spark'} name */
function icon(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name] || []) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

/** @param {string|null|undefined} s @returns {string} */
const clean = (s) => (typeof s === 'string' ? s.trim() : '');

function buildBg(report) {
  const bg = el('div', 'bg');
  if (report.layout === 'frame' && report.video) {
    // a clip: the same element is re-appended on every render (see app.js), so typing does not restart it
    bg.appendChild(report.video);
  } else if (report.layout === 'photo' || report.layout === 'frame') {
    const img = el('img', report.photoUrl ? '' : 'placeholder');
    img.alt = '';
    img.src = report.photoUrl || PLACEHOLDER_URL; // no photo yet: show the grey placeholder picture
    bg.appendChild(img);
  }
  return bg;
}

function buildTop(report) {
  const top = el('div', 'top');
  const pill = el('div', 'pill');
  pill.appendChild(el('span', 'dot'));
  pill.appendChild(document.createTextNode('LIVE'));
  top.appendChild(pill);
  top.appendChild(el('div', 'tag', TAG_TEXT));
  return top;
}

/** @param {import('./model.js').Report} report @param {string[]} [skip] chip icons to leave out */
function buildChips(report, skip = []) {
  const chips = infoChips(report).filter((c) => !skip.includes(c.icon));
  if (!chips.length) return null;
  const wrap = el('div', 'chips');
  for (const c of chips) {
    const chip = el('div', `chip chip-${c.icon}`);
    chip.appendChild(icon(c.icon));
    chip.appendChild(el('span', 'chip-text', c.text));
    wrap.appendChild(chip);
  }
  return wrap;
}

function buildTiles(rows) {
  if (!rows.length) return null;
  const tiles = el('div', 'tiles');
  tiles.dataset.count = String(rows.length);
  for (const row of rows) {
    const tile = el('div', 'tile');
    const value = el('div', 'value', row.value);
    value.style.setProperty('--len', String(Math.max(2, [...row.value].length)));
    tile.appendChild(value);
    if (row.label) tile.appendChild(el('div', 'label', row.label));
    tiles.appendChild(tile);
  }
  return tiles;
}

/**
 * Puts a logo into its chip. The chip starts hidden and is only shown once the image has loaded,
 * so there is never an empty white disc. The <img> is built detached and only attached on load:
 * a failed logo then stays hidden and never fires an error event inside #story. A failure is not
 * remembered: the next render tries the file again.
 * @param {HTMLElement} chip
 * @param {string} src
 * @param {() => void} onChange called whenever the chip is shown
 */
function mountLogo(chip, src, onChange) {
  const img = new Image();
  img.alt = '';
  let shown = false;
  const done = new Promise((settle) => {
    const show = () => {
      if (shown) return;
      shown = true;
      if (!img.parentNode) chip.appendChild(img);
      chip.hidden = false;
      onChange();
      settle();
    };
    img.addEventListener('load', show, { once: true });
    img.addEventListener('error', settle, { once: true });
    img.src = src;
    // already decoded (memory cache): show at once, a queued load event could let a frame paint without it
    if (img.complete && img.naturalWidth > 0) show();
  });
  pendingLogos.add(done);
  done.then(() => pendingLogos.delete(done));
}

/**
 * Resolves once no logo image is loading (they either attached or failed), or after `maxMs`.
 * An export awaits this so the PNG never contains logo chips that were still empty.
 * @param {number} [maxMs]
 * @returns {Promise<void>}
 */
export async function logosSettled(maxMs = 2000) {
  const deadline = Date.now() + maxMs;
  while (pendingLogos.size && Date.now() < deadline) {
    await Promise.race([
      Promise.all([...pendingLogos]),
      new Promise((ok) => setTimeout(ok, Math.max(0, deadline - Date.now()))),
    ]);
  }
}

function buildLogos() {
  const wrap = el('div', 'glass logos');
  wrap.hidden = true;
  const onChange = () => { wrap.hidden = false; };
  for (const src of LOGO_FILES) {
    const chip = el('div', 'logo');
    chip.hidden = true;
    wrap.appendChild(chip);
    mountLogo(chip, src, onChange);
  }
  return wrap;
}

/**
 * Bottom bar: Instagram information. Icon and the handle; without a handle it shows the fixed tag
 * instead, so the bar is never empty.
 */
function buildBar(report) {
  const bar = el('div', 'bar');
  const handle = igHandle(report.instagram);
  if (handle) {
    const mark = el('div', 'ig-mark');
    mark.appendChild(icon('instagram'));
    bar.appendChild(mark);
  }
  const text = el('div', 'ig-text');
  text.appendChild(el('div', 'bar-handle', handle || TAG_TEXT));
  bar.appendChild(text);
  return bar;
}

/**
 * Sticker chips with the report's details: location, time and day (the program label is not shown in Frame). Each is optional; the
 * container is omitted when none is set.
 */
function buildInfoStickers(report) {
  const wrap = el('div', 'infos');
  const add = (cls, text, iconName) => {
    const chip = el('div', `info ${cls}`);
    if (iconName) chip.appendChild(icon(iconName));
    chip.appendChild(el('span', 'info-text', text));
    wrap.appendChild(chip);
  };
  const location = clean(report.location);
  if (location) add('info-place', location, 'pin');
  const time = clean(report.time);
  if (time) add('info-time', time, 'clock');
  if (Number.isFinite(report.dayNo) && report.dayNo > 0) add('info-day', `Hari ke-${Math.trunc(report.dayNo)}`, 'day');
  return wrap.hasChildNodes() ? wrap : null;
}

/** Calendar page: month and year on a jade header, the day number big, the weekday under it. Null without a valid date. */
function buildDateTile(date) {
  const parts = dateParts(date);
  if (!parts) return null;
  const tile = el('div', 'datetile');
  tile.appendChild(el('div', 'dt-head', `${parts.month} ${parts.year}`));
  tile.appendChild(el('div', 'dt-big', parts.dd));
  tile.appendChild(el('div', 'dt-week', parts.weekdayLong));
  // The 3D slab (js/calendar3d.js) replaces the flat paint when it is ready; the text stays as invisible HTML on top.
  const url = calendarUrl(parts);
  if (url) upgradeCalendar(tile, url);
  else loadCalendar3d(parts).then((u) => { if (u && tile.isConnected) upgradeCalendar(tile, u); });
  return tile;
}

function upgradeCalendar(tile, url) {
  if (tile.classList.contains('has3d')) return;
  const img = el('img', 'dt-3d');
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.src = url;
  tile.prepend(img);
  tile.classList.add('has3d');
}

/**
 * The Documentation layout's photo group: one glass frame per photo (see docFrames for where they sit and how they
 * lean) and, when there is a caption, a strip under them. No photo at all shows three placeholder frames, never an
 * empty canvas. The tilt is an inline transform: js/motion.js owns the CSS translate/rotate/scale properties.
 * @param {string[]} urls at most DOCS_MAX are used
 * @param {string} caption
 * @returns {HTMLElement}
 */
function buildDocPhotos(urls, caption) {
  const shown = urls.filter(Boolean).slice(0, DOCS_MAX);
  const group = el('div', 'doc-photos');
  const sources = shown.length ? shown : Array(DOCS_MAX).fill(PLACEHOLDER_URL);
  docFrames(sources.length).forEach((f, i) => {
    const frame = el('div', 'doc-photo');
    frame.dataset.float = `doc${i + 1}`;
    frame.style.cssText = `left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${f.h}px;transform:rotate(${f.rot}deg)`;
    const img = el('img', shown.length ? '' : 'placeholder');
    img.alt = '';
    img.src = sources[i];
    frame.appendChild(img);
    group.appendChild(frame);
  });
  if (caption) {
    const strip = el('div', 'doc-caption');
    strip.dataset.enter = 'docCaption';
    strip.style.cssText = `left:${DOCS_CAPTION.x}px;top:${DOCS_CAPTION.y}px;width:${DOCS_CAPTION.w}px;height:${DOCS_CAPTION.h}px`;
    strip.appendChild(el('div', 'doc-caption-text', caption));
    group.appendChild(strip);
  }
  return group;
}

/** The lime sticker's text in the Documentation layout, and what it takes to keep it on the canvas. */
const DOCS_TAG = 'DOKUMENTASI';
const TAG_FONT = 58;          // px, matches css .tag-lime
const TAG_X_MAX = 1040;       // story px: the sticker's right edge stays inside this
const TAG_CHROME = 70;        // left 350 is the sticker's offset in the header; padding and border add to its width

/** Font size for a lime sticker saying `text`: the CSS size, shrunk only if it would pass TAG_X_MAX at the header's scale. */
function tagFontSize(text) {
  const k = 0.75;   // the header scale (css --k)
  const advance = 0.9;   // rough advance of Unbounded 900 capitals in em (as in js/hero.js)
  const right = (350 + TAG_CHROME + [...text].length * advance * TAG_FONT) * k;
  return right <= TAG_X_MAX ? TAG_FONT : Math.floor(TAG_FONT * (TAG_X_MAX / right));
}

/** Hero (script word, chrome title, lime tag), glass shapes, info stickers, KKN brand stickers, Instagram bar, date tile, logos. */
function renderFrame(root, report, docs = false) {
  const scrim = el('div', 'scrim');
  scrim.dataset.enter = 'scrim';
  root.appendChild(scrim);
  const veil = el('div', 'intro-veil');   // covers the photo or clip while the entrance's pile gathers
  veil.dataset.enter = 'introVeil';
  root.appendChild(veil);
  const title = buildHeroTitle(clean(report.title));
  root.appendChild(buildDecor(Number(title.getAttribute('height'))));
  if (docs) root.appendChild(buildDocPhotos(report.photoUrls || [], clean(report.caption)));   // under the hero and every sticker

  const hero = el('div', 'hero');
  hero.dataset.enter = 'top';
  hero.appendChild(title);
  const tag = el('div', 'tag-lime', docs ? DOCS_TAG : 'REPORT');
  if (docs && tagFontSize(DOCS_TAG) < TAG_FONT) tag.style.fontSize = `${tagFontSize(DOCS_TAG)}px`;
  hero.appendChild(tag);
  root.appendChild(hero);

  const infos = buildInfoStickers(report);
  if (infos) { infos.dataset.float = 'chips'; root.appendChild(infos); }
  root.appendChild(buildBrand());
  const bar = buildBar(report);
  bar.dataset.enter = 'bar';
  root.appendChild(bar);
  const tile = buildDateTile(report.date);
  if (tile) { tile.dataset.float = 'tile'; root.appendChild(tile); }
  const logos = buildLogos();
  logos.dataset.float = 'logos';
  root.appendChild(logos);
  root.appendChild(buildIntro());   // the entrance's big lettering, on top of everything; hidden once it has played
}

/**
 * Clears `root` and renders the report into it.
 * @param {HTMLElement} root
 * @param {import('./model.js').Report} report
 */
export function renderStory(root, report) {
  const layout = LAYOUTS.includes(report.layout) ? report.layout : 'frame';
  const docs = layout === 'docs';
  root.replaceChildren();
  root.dataset.layout = docs ? 'frame' : layout;   // the Documentation layout is the Frame's design with a photo group
  if (docs) root.dataset.docs = 'true'; else delete root.dataset.docs;

  root.appendChild(buildBg({ ...report, layout }));
  if (layout === 'frame' || docs) {
    renderFrame(root, report, docs);
    return;
  }
  root.appendChild(buildTop(report));

  const card = el('div', 'glass card');

  const program = clean(report.program);
  const date = clean(report.dateText);
  if (program || date) {
    const eyebrow = el('div', 'eyebrow');
    if (program) eyebrow.appendChild(el('div', 'program', program));
    if (date) eyebrow.appendChild(el('div', 'date', date));
    card.appendChild(eyebrow);
  }

  const title = clean(report.title);
  if (title) card.appendChild(el('div', 'title', title));

  if (layout === 'stats') {
    const tiles = buildTiles(cleanStats(report.stats));
    if (tiles) card.appendChild(tiles);
  } else {
    const caption = clean(report.caption);
    if (caption) card.appendChild(el('div', 'caption', caption));
  }

  const chips = buildChips(report);
  if (chips) card.appendChild(chips);

  // No empty glass card when there is nothing to put in it.
  if (!card.hasChildNodes()) return;
  const stage = el('div', 'stage');
  stage.appendChild(card);
  root.appendChild(stage);
}
