// Turns a Report into DOM inside the fixed 1080x1920 #story element.
// All user text goes in via textContent; never innerHTML.
import { infoChips, cleanStats } from './model.js';
import { buildDecor } from './decor.js';

/** Fixed brand tag (top row, or plate 1 in the frame layout); the editable program label lives in the card. */
const TAG_TEXT = 'KKN TBS 2027';

const SVG_NS = 'http://www.w3.org/2000/svg';

const LAYOUTS = ['frame', 'photo', 'announcement', 'stats'];

/** The two logo files baked into the frame layout. Replace the files to replace the logos. */
const LOGO_FILES = ['assets/logos/logo-1.png', 'assets/logos/logo-2.png'];
/** Loads of logo images still in flight, so an export can wait for them (see logosSettled). */
const pendingLogos = new Set();

/** Stroke icons, 24x24 viewBox. Paths are static strings, never user input. */
const ICONS = {
  pin: ['M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z', 'M12 12.2a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4z'],
  clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7.5V12l3 2'],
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

/** @param {'pin'|'clock'|'day'} name */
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
  if ((report.layout === 'photo' || report.layout === 'frame') && report.photoUrl) {
    const img = el('img');
    img.alt = '';
    img.src = report.photoUrl;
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

function buildStrip(report) {
  const date = clean(report.dateText);
  const program = clean(report.program);
  const title = clean(report.title);
  const caption = clean(report.caption);
  const chips = buildChips(report, ['pin']); // the location sits in plate 2
  // A lone program label is not worth a strip; it needs real content next to it.
  if (!title && !caption && !date && !chips) return null;
  const strip = el('div', 'glass strip');
  if (program || date) {
    const eyebrow = el('div', 'eyebrow');
    if (program) eyebrow.appendChild(el('div', 'program', program));
    if (date) eyebrow.appendChild(el('div', 'date', date));
    strip.appendChild(eyebrow);
  }
  if (title) strip.appendChild(el('div', 'title', title));
  if (caption) strip.appendChild(el('div', 'caption', caption));
  if (chips) strip.appendChild(chips);
  return strip;
}

/** Photo window inside four frosted bands, stickers, logos, an info sheet and a type-only wordmark. */
function renderFrame(root, report) {
  for (const side of ['top', 'bottom', 'left', 'right']) root.appendChild(el('div', `glass band band-${side}`));
  root.appendChild(el('div', 'window'));
  root.appendChild(buildDecor());

  const strip = buildStrip(report);
  if (strip) root.appendChild(strip);

  root.appendChild(el('div', 'sticker sticker-live', 'LIVE'));
  root.appendChild(el('div', 'sticker sticker-report', 'REPORT'));
  root.appendChild(buildLogos());

  root.appendChild(el('div', 'plate plate-1', TAG_TEXT));
  const location = clean(report.location);
  if (location) root.appendChild(el('div', 'plate plate-2', location));
}

/**
 * Clears `root` and renders the report into it.
 * @param {HTMLElement} root
 * @param {import('./model.js').Report} report
 */
export function renderStory(root, report) {
  const layout = LAYOUTS.includes(report.layout) ? report.layout : 'frame';
  root.replaceChildren();
  root.dataset.layout = layout;

  root.appendChild(buildBg({ ...report, layout }));
  if (layout === 'frame') {
    renderFrame(root, report);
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
