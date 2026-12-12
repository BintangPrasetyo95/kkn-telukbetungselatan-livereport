// Turns a Report into DOM inside the fixed 1080x1920 #story element.
// All user text goes in via textContent; never innerHTML.
import { infoChips, cleanStats } from './model.js';

/** Fixed brand tag in the top row; the editable program label lives in the card. */
const TAG_TEXT = 'KKN TBS 2027';

const SVG_NS = 'http://www.w3.org/2000/svg';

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
  if (report.layout === 'photo' && report.photoUrl) {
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

function buildChips(report) {
  const chips = infoChips(report);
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
 * Clears `root` and renders the report into it.
 * @param {HTMLElement} root
 * @param {import('./model.js').Report} report
 */
export function renderStory(root, report) {
  const layout = ['photo', 'announcement', 'stats'].includes(report.layout) ? report.layout : 'photo';
  root.replaceChildren();
  root.dataset.layout = layout;

  root.appendChild(buildBg({ ...report, layout }));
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
