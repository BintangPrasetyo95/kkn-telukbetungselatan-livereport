// Editor wiring: form -> Report -> renderStory, preview scaling, photo handling, PNG export.
import { defaultReport } from './model.js';
import { renderStory } from './render.js';

const STORY_W = 1080;
const STORY_H = 1920;
const STAT_ROWS = 4;

/**
 * Reads the form into a Report. Free text is passed through as typed; renderStory and
 * the model helpers trim it and drop empty fields.
 * @param {HTMLFormElement} form
 * @param {string|null} photoUrl
 * @returns {import('./model.js').Report}
 */
export function readForm(form, photoUrl) {
  const f = form.elements;
  const val = (name) => String(f[name]?.value ?? '');
  const day = Number.parseInt(val('dayNo'), 10);
  const stats = [];
  for (let n = 1; n <= STAT_ROWS; n++) {
    stats.push({ label: val(`statLabel${n}`), value: val(`statValue${n}`) });
  }
  return {
    layout: /** @type {any} */ (val('layout') || 'photo'),
    program: val('program'),
    title: val('title'),
    caption: val('caption'),
    location: val('location'),
    time: val('time'),
    dayNo: Number.isFinite(day) && day > 0 ? day : null,
    dateText: val('dateText'),
    photoUrl: photoUrl || null,
    stats,
  };
}

/**
 * Scales the 1080x1920 story to the stage width (never above 1:1) and sizes the stage
 * to the scaled height. The story itself keeps its fixed size; only a transform is applied.
 * @param {HTMLElement} stage
 * @param {HTMLElement} story
 */
export function fitPreview(stage, story) {
  const width = stage.clientWidth;
  if (!width) return;
  const scale = Math.min(1, width / STORY_W);
  story.style.transformOrigin = '0 0';
  story.style.transform = `scale(${scale})`;
  stage.style.height = `${Math.round(STORY_H * scale)}px`;
}

/** @param {string} dataUrl @returns {Blob} */
function dataUrlToBlob(dataUrl) {
  const [head, body] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] || 'image/png';
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Safari and every iOS browser (all WebKit): html-to-image drops images on the first render there. */
const isWebKit = () => /iP(hone|ad|od)/.test(navigator.userAgent)
  || (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Android/.test(navigator.userAgent));

/**
 * Photo scaled and cropped to the 1080x1920 canvas (same crop as object-fit: cover).
 * A 12MP phone photo would otherwise be decoded and embedded several times in the export.
 * @param {HTMLImageElement} img
 * @returns {Promise<string|null>} object URL of a JPEG, or null if it could not be drawn
 */
async function coverPhoto(img) {
  try {
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = STORY_W;
    canvas.height = STORY_H;
    const ctx = canvas.getContext('2d');
    const scale = Math.max(STORY_W / img.naturalWidth, STORY_H / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (STORY_W - w) / 2, (STORY_H - h) / 2, w, h);
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.95));
    return blob ? URL.createObjectURL(blob) : null;
  } catch {
    return null;
  }
}

/**
 * Builds an off-screen copy of the story for export. html-to-image draws the DOM inside an
 * SVG image, where Safari ignores backdrop-filter and the glass would come out flat. In the
 * copy, each glass element gets a frost layer behind it instead: the same backdrop, blurred
 * with a plain filter, which every engine renders. The on-screen preview is untouched.
 * @param {HTMLElement} story
 * @returns {Promise<{host: HTMLElement, node: HTMLElement, urls: string[]}>}
 */
async function buildExportCopy(story) {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${STORY_W}px;height:${STORY_H}px;pointer-events:none;`;
  const node = /** @type {HTMLElement} */ (story.cloneNode(true));
  // The clone keeps id="story" (story.css keys on it). It sits after the live story in the
  // document, so getElementById still finds the live one; the copy is removed after export.
  node.classList.add('story-export');
  node.style.transform = 'none';
  host.appendChild(node);
  document.body.appendChild(host);

  const urls = [];
  const liveImg = story.querySelector('.bg img');
  const bg = node.querySelector('.bg');
  if (liveImg && bg) {
    const url = await coverPhoto(/** @type {HTMLImageElement} */ (liveImg));
    if (url) {
      urls.push(url);
      /** @type {HTMLImageElement} */ (bg.querySelector('img')).src = url;
    }
  }

  const nodeBox = node.getBoundingClientRect();
  const sel = '.pill, .tag, .glass';
  const liveGlass = [...story.querySelectorAll(sel)];
  const frosts = [];
  [...node.querySelectorAll(sel)].forEach((glass, i) => {
    // blur values come from the live element: the copy has backdrop-filter switched off
    const cs = getComputedStyle(liveGlass[i]);
    const blur = cs.backdropFilter && cs.backdropFilter !== 'none' ? cs.backdropFilter : cs.webkitBackdropFilter;
    if (!blur || blur === 'none') return;
    const box = glass.getBoundingClientRect();
    const frost = document.createElement('div');
    frost.className = 'frost';
    frost.style.cssText = `left:${box.left - nodeBox.left}px;top:${box.top - nodeBox.top}px;`
      + `width:${box.width}px;height:${box.height}px;border-radius:${cs.borderRadius};`;
    const layer = /** @type {HTMLElement} */ (bg.cloneNode(true));
    layer.style.cssText = `position:absolute;inset:auto;left:${nodeBox.left - box.left}px;top:${nodeBox.top - box.top}px;`
      + `width:${STORY_W}px;height:${STORY_H}px;filter:${blur};`;
    frost.appendChild(layer);
    frosts.push(frost);
  });
  // behind .top and .stage, above .bg
  for (const frost of frosts) bg.after(frost);

  await Promise.all([...host.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
  return { host, node, urls };
}

/**
 * Renders the story to a 1080x1920 PNG. Waits for Inter first, otherwise the export
 * would be drawn in the fallback font.
 * @param {HTMLElement} story
 * @returns {Promise<Blob>}
 */
export async function exportPng(story) {
  try {
    // Kick the load explicitly: fonts.ready alone resolves at once if layout has not requested the font yet.
    await Promise.all([
      document.fonts.load('800 40px Inter'),
      document.fonts.load('600 30px Inter'),
      document.fonts.load('350 40px Inter'),
    ]);
  } catch {
    // font file unreachable: the system stack in story.css takes over
  }
  await document.fonts.ready;
  const toPng = window.htmlToImage?.toPng;
  if (!toPng) throw new Error('Export library did not load.');

  const { host, node, urls } = await buildExportCopy(story);
  try {
    const options = { width: STORY_W, height: STORY_H, pixelRatio: 1, style: { transform: 'none' } };
    if (isWebKit()) await toPng(node, options); // first WebKit render comes out without images
    return dataUrlToBlob(await toPng(node, options));
  } finally {
    host.remove();
    urls.forEach((u) => URL.revokeObjectURL(u));
  }
}

/** @param {Date} d @returns {string} live-report-YYYYMMDD-HHmm.png */
export function fileName(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `live-report-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.png`;
}

/**
 * Hands the PNG to the user: share sheet on phones, a normal download elsewhere, and
 * as a last resort a new tab to long-press and save.
 * @param {Blob} blob
 * @param {string} name
 */
export async function saveBlob(blob, name) {
  const file = new File([blob], name, { type: 'image/png' });
  // Desktop Chromium also reports file sharing as available; a plain download suits desktop better.
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return; // user closed the share sheet
      // NotAllowedError (gesture expired during export) and others: fall through to download
    }
  }
  const url = URL.createObjectURL(blob);
  const revokeLater = () => setTimeout(() => URL.revokeObjectURL(url), 60000);
  if ('download' in HTMLAnchorElement.prototype) {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    revokeLater();
    return;
  }
  const win = window.open(url, '_blank');
  revokeLater();
  if (!win) throw new Error('Your browser blocked the image tab. Allow pop-ups for this page and try again.');
}

function init() {
  const form = /** @type {HTMLFormElement} */ (document.getElementById('report-form'));
  const stage = document.getElementById('stage');
  const story = document.getElementById('story');
  const button = /** @type {HTMLButtonElement} */ (document.getElementById('download'));
  const errorBox = document.getElementById('error');
  const statsBox = document.getElementById('stats-fields');
  if (!form || !stage || !story || !button || !errorBox || !statsBox) return;

  let photoUrl = null;

  const showError = (message) => {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  };

  const update = () => {
    const report = readForm(form, photoUrl);
    statsBox.hidden = report.layout !== 'stats';
    renderStory(story, report);
  };

  // Prefill from the model so the sample copy lives in one place.
  const def = defaultReport(new Date());
  const set = (name, value) => { form.elements[name].value = value ?? ''; };
  set('layout', def.layout);
  set('program', def.program);
  set('title', def.title);
  set('caption', def.caption);
  set('dateText', def.dateText);
  def.stats.slice(0, STAT_ROWS).forEach((s, i) => {
    set(`statLabel${i + 1}`, s.label);
    set(`statValue${i + 1}`, s.value);
  });

  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', update);
  form.addEventListener('change', (e) => {
    if (e.target?.name === 'photo') {
      const file = e.target.files?.[0];
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      photoUrl = file ? URL.createObjectURL(file) : null;
      showError('');
    }
    update();
  });

  // A photo the browser cannot decode (for example HEIC on desktop): say so and fall back.
  story.addEventListener('error', (e) => {
    if (!(e.target instanceof HTMLImageElement) || !photoUrl) return;
    URL.revokeObjectURL(photoUrl);
    photoUrl = null;
    form.elements.photo.value = '';
    showError('That photo could not be read. Try a JPEG or PNG.');
    update();
  }, true);

  const fit = () => fitPreview(stage, story);
  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(stage);
  window.addEventListener('resize', fit);

  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    const label = button.textContent;
    button.textContent = 'Preparing PNG...';
    showError('');
    try {
      const blob = await exportPng(story);
      await saveBlob(blob, fileName(new Date()));
    } catch (err) {
      showError(`Export failed: ${err?.message || err}`);
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });

  // Test and debugging hook: render an arbitrary Report into the story.
  window.__render = (report) => renderStory(story, report);

  update();
  fit();
}

if (typeof document !== 'undefined') init();
