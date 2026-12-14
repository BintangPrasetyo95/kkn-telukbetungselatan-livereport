// Editor wiring: form -> Report -> renderStory, preview scaling, photo handling, PNG export.
import { defaultReport } from './model.js';
import { renderStory, logosSettled } from './render.js';
import { calendarReady } from './calendar3d.js';
import { restMotion, startMotion } from './motion.js';
import { createDiag } from './diag.js';
import { pickFormat, recordVideo, MAX_SECONDS } from './videoexport.js';
import { canConvert, convertVideo } from './videoconvert.js';
import { DOCS_MAX } from './docs.js';

const STORY_W = 1080;
const STORY_H = 1920;
const STAT_ROWS = 4;
/** Frame export: how far a frost layer's photo extends past the canvas (more than 3 sigma of the biggest blur). */
const FROST_PAD = 120;

/** Where export stages are reported (the export log panel); set in init(). */
let note = (/** @type {string} */ _message) => {};

/**
 * Reads the form into a Report. Free text is passed through as typed; renderStory and
 * the model helpers trim it and drop empty fields.
 * @param {HTMLFormElement} form
 * @param {string|null} photoUrl
 * @param {HTMLVideoElement|null} [video] the clip shown behind the Frame layout, if any
 * @param {string[]} [photoUrls] the photos of the Documentation layout (at most DOCS_MAX are kept)
 * @returns {import('./model.js').Report}
 */
export function readForm(form, photoUrl, video = null, photoUrls = []) {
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
    date: val('date'),
    instagram: val('instagram'),
    photoUrl: photoUrl || null,
    photoUrls: photoUrls.slice(0, DOCS_MAX),
    ...(video ? { video } : {}),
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
 * With `pad` > 0 a second image is made as well: the same canvas with `pad` px of its own edge
 * pixels repeated on every side, so a blurred copy has real pixels (not transparent ones) to sample
 * at the canvas edge.
 * @param {HTMLImageElement} img
 * @param {number} [pad] in story px
 * @param {number} [k] resolution factor: 2 draws the photo at 2160x3840 for a high-quality export
 * @param {[number, number]} [box] size of the picture in story px (default the whole story); a photo frame's inner box
 * @returns {Promise<{url: string, padUrl: string|null}|null>} object URLs of JPEGs, or null if it could not be drawn
 */
async function coverPhoto(img, pad = 0, k = 1, box = [STORY_W, STORY_H]) {
  try {
    await img.decode();
    const W = Math.round(box[0] * k);
    const H = Math.round(box[1] * k);
    const P = pad * k;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    const toUrl = async (c) => {
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.95));
      return blob ? URL.createObjectURL(blob) : null;
    };
    const url = await toUrl(canvas);
    if (!url) return null;
    let padUrl = null;
    if (P > 0) {
      const big = document.createElement('canvas');
      big.width = W + 2 * P;
      big.height = H + 2 * P;
      const g = big.getContext('2d');
      g.drawImage(canvas, P, P);
      g.drawImage(canvas, 0, 0, W, 1, P, 0, W, P);
      g.drawImage(canvas, 0, H - 1, W, 1, P, P + H, W, P);
      g.drawImage(canvas, 0, 0, 1, H, 0, P, P, H);
      g.drawImage(canvas, W - 1, 0, 1, H, P + W, P, P, H);
      for (const [sx, sy, dx, dy] of [[0, 0, 0, 0], [W - 1, 0, P + W, 0], [0, H - 1, 0, P + H], [W - 1, H - 1, P + W, P + H]]) {
        g.drawImage(canvas, sx, sy, 1, 1, dx, dy, P, P);
      }
      padUrl = await toUrl(big);
    }
    return { url, padUrl };
  } catch {
    return null;
  }
}

/**
 * html-to-image copies computed styles, and Chrome reports a line-clamped `display:-webkit-box`
 * as `flow-root`, so the clone loses its clamp and its ellipsis. Bake the clamp into the copy:
 * cut the text at the longest prefix that fits the allowed lines and add the ellipsis itself.
 * @param {HTMLElement} root the off-screen story copy, attached to the document
 */
function bakeLineClamps(root) {
  for (const el of root.querySelectorAll('.title, .caption, .tile .label, .doc-caption-text')) {
    const cs = getComputedStyle(el);
    const lines = Number.parseInt(cs.webkitLineClamp, 10);
    const lineHeight = Number.parseFloat(cs.lineHeight);
    if (!(lines > 0) || !(lineHeight > 0)) continue;
    const limit = lines * lineHeight + 1;
    const text = Array.from(el.textContent || '');
    el.style.setProperty('display', 'block');
    el.style.setProperty('-webkit-line-clamp', 'unset');
    el.style.setProperty('line-clamp', 'unset');
    el.style.setProperty('max-height', 'none');
    if (el.getBoundingClientRect().height <= limit) continue;
    const cut = (n) => `${text.slice(0, n).join('').trimEnd()}\u2026`;
    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      el.textContent = cut(mid);
      if (el.getBoundingClientRect().height <= limit) lo = mid;
      else hi = mid - 1;
    }
    el.textContent = cut(lo);
  }
}

/**
 * Builds an off-screen copy of the story for export. html-to-image draws the DOM inside an
 * SVG image, where Safari ignores backdrop-filter and the glass would come out flat. In the
 * copy, each glass element gets a frost layer behind it instead: the same backdrop, blurred
 * with a plain filter, which every engine renders. The on-screen preview is untouched.
 *
 * Everything read from the live story is snapshotted synchronously right after the clone, so
 * edits made while the export is awaiting cannot desync the copy. The host and blob URLs are
 * registered on `track` as soon as they exist so the caller can always clean them up.
 * @param {HTMLElement} story
 * With `overlay`, the copy has no background at all (no photo, no clip, no fill) and no frost layers: the
 * template alone on a transparent canvas, to be laid over a video.
 * @param {{host: HTMLElement|null, urls: string[]}} track
 * @param {boolean} [overlay]
 * @param {number} [k] resolution factor of the embedded photo (1 or 2)
 * @returns {Promise<HTMLElement>} the story copy to render
 */
async function buildExportCopy(story, track, overlay = false, k = 1, intro = false) {
  const sel = '.pill, .tag, .glass';
  const node = /** @type {HTMLElement} */ (story.cloneNode(true));
  const liveImg = /** @type {HTMLImageElement|null} */ (story.querySelector('.bg img'));
  const glassStyles = [...story.querySelectorAll(sel)].map((el) => {
    const cs = getComputedStyle(el);
    const blur = cs.backdropFilter && cs.backdropFilter !== 'none' ? cs.backdropFilter : cs.webkitBackdropFilter;
    return { blur, radius: cs.borderRadius };
  });

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${STORY_W}px;height:${STORY_H}px;pointer-events:none;`;
  // The clone keeps id="story" (story.css keys on it). It sits after the live story in the
  // document, so getElementById still finds the live one; the copy is removed after export.
  node.classList.add('story-export');
  node.style.transform = 'none';
  restMotion(node);   // the copy shows every asset at rest, whatever pose the preview is in
  // the entrance's big lettering is not part of the template: only the video layers cut it out, to animate it themselves
  if (intro) node.dataset.intro = 'export';
  else { node.querySelectorAll('.intro, .intro-veil').forEach((e) => e.remove()); node.dataset.intro = 'done'; }
  if (overlay) {
    node.style.background = 'transparent';
    node.querySelector('.bg')?.remove();
  }
  host.appendChild(node);
  document.body.appendChild(host);
  track.host = host;

  bakeLineClamps(node);

  // html-to-image only embeds the web fonts it finds on HTML elements and skips SVG text, so a font used
  // only inside an inline SVG (the hero's script word) would be left out of the PNG and drawn in a
  // fallback face. Name every font on a zero-size HTML probe so it is always embedded.
  for (const family of ['Kaushan Script', 'Unbounded', 'Bricolage', 'Inter']) {
    const probe = document.createElement('span');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = `position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;font-family:"${family}"`;
    node.appendChild(probe);
  }

  const bg = overlay ? null : node.querySelector('.bg');
  const frame = node.dataset.layout === 'frame';
  let padUrl = null;
  if (liveImg && bg) {
    const photo = await coverPhoto(liveImg, frame ? FROST_PAD : 0, k);
    note(photo ? `photo ${liveImg.naturalWidth}x${liveImg.naturalHeight} scaled for the export` : 'photo could not be prepared: exporting without it');
    if (photo) {
      track.urls.push(photo.url);
      if (photo.padUrl) track.urls.push(photo.padUrl);
      padUrl = photo.padUrl;
      /** @type {HTMLImageElement} */ (bg.querySelector('img')).src = photo.url;
    }
  }

  // Documentation layout: each frame's photo is cropped to its own box once, so the copy never carries a full-size
  // photo (up to three of them). This runs before the frost layers below clone the earlier children, so they get the scaled ones.
  if (node.dataset.docs === 'true') {
    for (const img of /** @type {NodeListOf<HTMLImageElement>} */ (node.querySelectorAll('.doc-photo img'))) {
      const cs = getComputedStyle(img);
      const box = /** @type {[number, number]} */ ([parseFloat(cs.width), parseFloat(cs.height)]);
      const photo = await coverPhoto(img, 0, k, box);
      note(photo ? `frame photo ${img.naturalWidth}x${img.naturalHeight} scaled to ${Math.round(box[0] * k)}x${Math.round(box[1] * k)}` : 'a frame photo could not be prepared: exporting it as it is');
      if (photo) {
        track.urls.push(photo.url);
        img.src = photo.url;
      }
    }
  }

  const nodeBox = node.getBoundingClientRect();
  const glasses = [...node.querySelectorAll(sel)];
  // Frame: the glass elements sit on top of each other (bands, pill, plates), and the preview's
  // backdrop-filter sees everything painted before them. Snapshot the boxes and clones' sources now,
  // before any frost layer is inserted.
  const earlier = frame ? [...node.children].filter((c) => c !== bg) : [];
  const earlierBoxes = new Map(earlier.map((c) => [c, c.getBoundingClientRect()]));
  const frosts = [];
  glasses.forEach((glass, i) => {
    const { blur, radius } = glassStyles[i] || {};
    if (!bg || !blur || blur === 'none') return;
    const box = glass.getBoundingClientRect();
    const frost = document.createElement('div');
    frost.className = 'frost';
    frost.style.cssText = `left:${box.left - nodeBox.left}px;top:${box.top - nodeBox.top}px;`
      + `width:${box.width}px;height:${box.height}px;border-radius:${radius};`;
    const place = `position:absolute;inset:auto;left:${nodeBox.left - box.left}px;top:${nodeBox.top - box.top}px;`
      + `width:${STORY_W}px;height:${STORY_H}px;filter:${blur};`;
    if (!frame) {
      const layer = /** @type {HTMLElement} */ (bg.cloneNode(true));
      layer.style.cssText = place;
      frost.appendChild(layer);
      frosts.push({ frost, before: null });
      return;
    }
    const layer = document.createElement('div');
    layer.style.cssText = `${place}overflow:visible;`;
    if (padUrl) {
      // the photo plus repeated edge pixels, so the blur has no transparent edge to fade into
      const big = document.createElement('img');
      big.alt = '';
      big.src = padUrl;
      big.style.cssText = `position:absolute;left:${-FROST_PAD}px;top:${-FROST_PAD}px;`
        + `width:${STORY_W + 2 * FROST_PAD}px;height:${STORY_H + 2 * FROST_PAD}px;max-width:none;object-fit:fill;`;
      layer.appendChild(big);
    } else {
      layer.appendChild(bg.cloneNode(true));
    }
    // everything painted before this element that its blur can reach
    const at = earlier.indexOf(glass);
    for (const c of earlier.slice(0, at < 0 ? 0 : at)) {
      const r = earlierBoxes.get(c);
      if (r.right < box.left - FROST_PAD || r.left > box.right + FROST_PAD
        || r.bottom < box.top - FROST_PAD || r.top > box.bottom + FROST_PAD) continue;
      layer.appendChild(c.cloneNode(true));
    }
    frost.appendChild(layer);
    frosts.push({ frost, before: glass });
  });
  for (const { frost, before } of frosts) {
    if (before) before.before(frost); // directly under its glass element
    else bg.after(frost); // behind .top and .stage, above .bg
  }

  await Promise.all([...host.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
  return node;
}

/** Everything an export needs before it snapshots the page: web fonts, logos and the 3D calendar. */
async function readyForExport() {
  const t0 = performance.now();
  const since = () => `${Math.round(performance.now() - t0)} ms`;
  try {
    // Kick the load explicitly: fonts.ready alone resolves at once if layout has not requested the font yet.
    await Promise.all([
      document.fonts.load('800 40px Inter'),
      document.fonts.load('800 60px Bricolage'),
      document.fonts.load('600 30px Bricolage'),
      document.fonts.load('900 60px Unbounded'),
      document.fonts.load('800 40px Unbounded'),
      document.fonts.load('200px "Kaushan Script"'),
      document.fonts.load('600 30px Inter'),
      document.fonts.load('350 40px Inter'),
    ]);
    note(`fonts loaded (${since()})`);
  } catch {
    // font file unreachable: the system stack in story.css takes over
    note(`fonts: some could not be loaded, the system fonts will be used (${since()})`);
  }
  await document.fonts.ready;
  const toPng = window.htmlToImage?.toPng;
  if (!toPng) throw new Error('Export library did not load.');

  // Logo chips stay hidden until their image loads; do not snapshot them half way (bounded wait).
  await logosSettled();
  note(`logos settled (${since()})`);
  let calendarDone = false;
  await Promise.race([calendarReady().then(() => { calendarDone = true; }), new Promise((r) => setTimeout(r, 5000))]); // the 3D calendar, if it is on its way
  note(calendarDone ? `3D calendar ready (${since()})` : `3D calendar not ready after 5 s: exporting the flat calendar (it loads three.js from a CDN, so a slow network shows here)`);
}

/**
 * Renders the story to a 1080x1920 PNG, assets at rest. Waits for the fonts first, otherwise the export
 * would be drawn in the fallback font.
 * @param {HTMLElement} story
 * @param {{overlay?: boolean, scale?: number}} [opts] overlay: the template alone, transparent, without the photo or
 *   clip. scale: 1 gives 1080x1920 (what Instagram shows), 2 gives 2160x3840 for a sharper file.
 * @returns {Promise<Blob>}
 */
export async function exportPng(story, opts = {}) {
  const k = opts.scale === 2 ? 2 : 1;
  const t0 = performance.now();
  note(`PNG ${STORY_W * k}x${STORY_H * k}${opts.overlay ? ' (transparent template)' : ''}: getting ready`);
  await readyForExport();
  const toPng = window.htmlToImage.toPng;
  const track = { host: null, urls: [] };
  try {
    const node = await buildExportCopy(story, track, Boolean(opts.overlay), k);
    const options = { width: STORY_W, height: STORY_H, pixelRatio: k, style: { transform: 'none' } };
    note('page copy built, drawing the picture');
    if (isWebKit()) await toPng(node, options); // first WebKit render comes out without images
    const blob = dataUrlToBlob(await toPng(node, options));
    note(`PNG drawn: ${Math.round(blob.size / 1024)} KB in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    return blob;
  } finally {
    track.host?.remove();
    track.urls.forEach((u) => URL.revokeObjectURL(u));
  }
}

/**
 * The order the template is painted in, cut into layers for the video. A `float` layer is one asset that moves (see
 * js/float.js); a `sel` layer is still artwork. Statics that nothing floats over are drawn together; the order is
 * the page's own paint order, so the result is the same picture as the single overlay PNG, just in pieces.
 */
const LAYER_PLAN = [
  { name: 'scrim', sel: ['.scrim'] },
  { float: 'clothA' }, { float: 'clothB' }, { float: 'giants' }, { float: 'confettiA' }, { float: 'confettiB' },
  { name: 'dish', sel: ['.dish'] },                 // the glass dish tints the title's backdrop
  { float: 'confettiC' },                           // bright confetti over the dish
  { name: 'top', sel: ['.hero-title', '.tag-lime'] },   // the title stays steady (not .hero itself: it has no height of its own, so it would drop out)
  { float: 'clothLow' },
  { name: 'lowdeco', sel: ['.low-static'] },
  { float: 'ring' }, { float: 'chips' }, { float: 'kkn' }, { float: 'burst' }, { float: 'ribbon' }, { float: 'sparkles' },
  { name: 'bar', sel: ['.bar'] },                  // flush to three edges: it never moves
  { float: 'tile' }, { float: 'logos' },
];
/** The entrance's lettering, drawn on top of everything while the entrance plays (only when the video has one). */
const INTRO_PLAN = [
  { name: 'introFar', sel: ['.intro-far'], intro: true }, { name: 'introMid', sel: ['.intro-mid'], intro: true }, { name: 'introNear', sel: ['.intro-near'], intro: true },
  { name: 'introLive', sel: ['.intro-live'], intro: true }, { name: 'introReport', sel: ['.intro-tag'], intro: true }];
const INTRO_PAD = 120;
/** Room around a moving layer for its swing, its rotation and a sticker's drop shadow. */
const LAYER_PAD = 48;

/**
 * The template cut into layers (each a transparent bitmap with the place it is drawn at), for the video export, so
 * the compositor can move the floating assets a little on every frame.
 * @param {HTMLElement} story
 * @param {(done: number, total: number) => void} [onStep]
 * @param {{intro?: boolean}} [opts] intro: also cut out the entrance's big lettering
 * @returns {Promise<{layers: {name: string, intro: boolean, float: string|null, x: number, y: number, w: number, h: number, cx: number, cy: number, bitmap: ImageBitmap}[], blurRect: {x: number, y: number, w: number, h: number}|null}>}
 */
export async function exportLayers(story, onStep, opts = {}) {
  const tStart = performance.now();
  await readyForExport();
  const { toPng, getFontEmbedCSS } = window.htmlToImage;
  const track = { host: null, urls: [] };
  try {
    const node = await buildExportCopy(story, track, true, 1, Boolean(opts.intro));
    const nodeBox = node.getBoundingClientRect();
    // the fonts are worked out once and reused by every layer (each toPng would otherwise redo them)
    const fontEmbedCSS = await getFontEmbedCSS(node);
    const masks = [...node.querySelectorAll('mask')];   // a hidden root would hide the mask's own content, and with it the layer
    const plan = (opts.intro ? [...LAYER_PLAN, ...INTRO_PLAN] : LAYER_PLAN).map((step) => {
      const els = step.float
        ? [...node.querySelectorAll(`[data-float="${step.float}"]`)]
        : step.sel.flatMap((s) => [...node.querySelectorAll(s)]);
      const rects = els.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
      return { step, els, rects };
    }).filter((p) => p.rects.length);

    const layers = [];
    let done = 0;
    for (const { step, els, rects } of plan) {
      const left = Math.min(...rects.map((r) => r.left)) - nodeBox.left;
      const top = Math.min(...rects.map((r) => r.top)) - nodeBox.top;
      const right = Math.max(...rects.map((r) => r.right)) - nodeBox.left;
      const bottom = Math.max(...rects.map((r) => r.bottom)) - nodeBox.top;
      const pad = step.intro ? INTRO_PAD : step.float ? LAYER_PAD : 0;
      const x = Math.max(0, Math.floor(left - pad));
      const y = Math.max(0, Math.floor(top - pad));
      const w = Math.min(STORY_W, Math.ceil(right + pad)) - x;
      const h = Math.min(STORY_H, Math.ceil(bottom + pad)) - y;
      done++;
      if (w <= 0 || h <= 0) continue;
      // only this layer is visible: hide the root, then show the layer (its children inherit it)
      node.style.visibility = 'hidden';
      for (const m of masks) m.style.visibility = 'visible';
      for (const e of els) /** @type {HTMLElement} */ (e).style.visibility = 'visible';
      const options = { width: w, height: h, pixelRatio: 1, fontEmbedCSS, style: { transform: `translate(${-x}px, ${-y}px)`, overflow: 'visible' } };   // the root is resized to the crop: let its content show
      if (isWebKit() && !layers.length) await toPng(node, options); // first WebKit render comes out without images
      const tLayer = performance.now();
      const url = await toPng(node, options);
      note(`layer ${done}/${plan.length} ${step.name || step.float}: ${w}x${h} (${Math.round(performance.now() - tLayer)} ms)`);
      for (const e of els) /** @type {HTMLElement} */ (e).style.visibility = '';
      for (const m of masks) m.style.visibility = '';
      node.style.visibility = '';
      layers.push({
        name: step.name || step.float, intro: Boolean(step.intro), float: step.float || null, x, y, w, h,
        cx: (left + right) / 2, cy: (top + bottom) / 2,
        bitmap: await createImageBitmap(dataUrlToBlob(url)),
      });
      onStep?.(done, plan.length);
    }
    const pill = node.querySelector('.logos')?.getBoundingClientRect();
    const blurRect = pill && pill.width > 0
      ? { x: pill.left - nodeBox.left, y: pill.top - nodeBox.top, w: pill.width, h: pill.height }
      : null;
    note(`all ${layers.length} layers ready in ${((performance.now() - tStart) / 1000).toFixed(1)} s`);
    return { layers, blurRect };
  } finally {
    track.host?.remove();
    track.urls.forEach((u) => URL.revokeObjectURL(u));
  }
}

/** @param {Date} d @param {string} [ext] @returns {string} live-report-YYYYMMDD-HHmm.png (or .mp4 / .webm) */
export function fileName(d, ext = 'png') {
  const p = (n) => String(n).padStart(2, '0');
  return `live-report-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
}

const SHARE_TITLE = 'KKN Live Report';

/** Share sheet is only for touch devices: desktop Chromium also reports file sharing but a download suits it better. */
function canShareFile(file) {
  return Boolean(window.matchMedia?.('(pointer: coarse)').matches && navigator.share && navigator.canShare?.({ files: [file] }));
}

/**
 * Plain download via <a download>, or a new tab to long-press and save where that is missing.
 * @param {Blob} blob
 * @param {string} name
 */
export function downloadBlob(blob, name) {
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

/**
 * Hands the PNG to the user: share sheet on phones, a normal download elsewhere.
 * A failed share (typically NotAllowedError because the tap's user activation expired during
 * the export) does NOT fall back to a download: the caller keeps the blob and shares it from
 * the next tap, which carries a fresh gesture.
 * @param {Blob} blob
 * @param {string} name
 * @returns {Promise<'shared'|'cancelled'|'share-failed'|'downloaded'>}
 */
export async function saveBlob(blob, name) {
  const file = new File([blob], name, { type: 'image/png' });
  if (canShareFile(file)) {
    try {
      await navigator.share({ files: [file], title: SHARE_TITLE });
      return 'shared';
    } catch (err) {
      return err?.name === 'AbortError' ? 'cancelled' : 'share-failed';
    }
  }
  downloadBlob(blob, name);
  return 'downloaded';
}

function init() {
  const form = /** @type {HTMLFormElement} */ (document.getElementById('report-form'));
  const stage = document.getElementById('stage');
  const story = document.getElementById('story');
  const button = /** @type {HTMLButtonElement} */ (document.getElementById('download'));
  const errorBox = document.getElementById('error');
  const statsBox = document.getElementById('stats-fields');
  const noticeBox = document.getElementById('notice');
  const videoButton = /** @type {HTMLButtonElement|null} */ (document.getElementById('download-video'));
  const introLabel = document.getElementById('intro-video-label');
  const replay = document.getElementById('replay-intro');
  const photoField = document.getElementById('photo-field');
  const photosField = document.getElementById('photos-field');
  const introBox = /** @type {HTMLInputElement|null} */ (document.getElementById('intro-video'));
  const cancelButton = /** @type {HTMLButtonElement|null} */ (document.getElementById('cancel-video'));
  const qualitySelect = /** @type {HTMLSelectElement|null} */ (document.getElementById('quality'));
  const diag = createDiag({
    details: /** @type {HTMLDetailsElement|null} */ (document.getElementById('diag')),
    pre: document.getElementById('diag-log'),
    summary: document.getElementById('diag-summary'),
    copy: document.getElementById('diag-copy'),
  });
  note = (message) => diag.add(message);
  if (!form || !stage || !story || !button || !errorBox || !statsBox || !noticeBox || !videoButton || !cancelButton) return;

  let LABEL = 'Download PNG';
  const SHARE_LABEL = 'Share / Save image';
  let photoUrl = null;
  /** The photos of the Documentation layout: their own state, apart from photoUrl. */
  let photoUrls = [];
  /** The clip behind the Frame layout: one element for as long as the file is the same, so typing never restarts it. */
  let videoEl = null;
  let videoUrl = null;
  /** The chosen clip itself (the fast export reads the file, not the playing element). */
  let videoFile = null;
  let exportingVideo = null;   // AbortController while a video is being recorded
  /** Exported image waiting for a fresh tap to be shared. Cleared by any edit. */
  let pending = null;
  let revision = 0;
  /** What the Documentation layout last put in the message boxes, so leaving the layout takes exactly those away. */
  let docsMessages = null;

  const showError = (message) => {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  };

  const showNotice = (message) => {
    noticeBox.textContent = message;
    noticeBox.hidden = !message;
  };

  const clearPending = () => {
    pending = null;
    if (!button.disabled) button.textContent = LABEL;
    showNotice('');
  };

  const update = () => {
    revision++;
    if (pending) clearPending();
    const report = readForm(form, photoUrl, videoEl, photoUrls);
    if (docsMessages && report.layout !== 'docs') {
      // the photos-input messages do not apply to the other layouts; leave any other message alone
      if (errorBox.textContent === docsMessages.error) showError('');
      if (noticeBox.textContent === docsMessages.notice) showNotice('');
      docsMessages = null;
    }
    statsBox.hidden = report.layout !== 'stats';
    if (photoField) photoField.hidden = report.layout === 'docs';
    if (photosField) photosField.hidden = report.layout !== 'docs';
    renderStory(story, report);
    // With a clip the PNG is the template alone on a transparent canvas, to lay over a video.
    const withClip = Boolean(videoEl) && report.layout === 'frame';
    LABEL = withClip ? 'Download overlay PNG' : 'Download PNG';
    if (!button.disabled && !pending) button.textContent = LABEL;
    videoButton.hidden = !withClip;
    if (introLabel) introLabel.hidden = !withClip;
    if (replay) replay.hidden = report.layout !== 'frame' && report.layout !== 'docs';
    if (videoEl && videoEl.paused && !exportingVideo) videoEl.play().catch(() => {});   // re-appending a playing clip pauses it
  };

  const clearVideo = () => {
    if (videoEl) { videoEl.pause(); videoEl.removeAttribute('src'); videoEl.load(); }
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoEl = null;
    videoUrl = null;
    videoFile = null;
  };

  const isVideoFile = (file) => Boolean(file) && (file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm)$/i.test(file.name));

  const makeVideo = (url) => {
    const v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.autoplay = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.preload = 'auto';
    v.src = url;
    return v;
  };

  // Prefill from the model so the sample copy lives in one place.
  const def = defaultReport(new Date());
  const set = (name, value) => { form.elements[name].value = value ?? ''; };
  set('layout', def.layout);
  set('program', def.program);
  set('title', def.title);
  set('caption', def.caption);
  set('dateText', def.dateText);
  set('date', def.date);
  set('instagram', def.instagram);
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
      photoUrl = null;
      clearVideo();
      if (isVideoFile(file)) {
        videoUrl = URL.createObjectURL(file);
        videoFile = file;
        videoEl = makeVideo(videoUrl);
      } else if (file) {
        photoUrl = URL.createObjectURL(file);
      }
      showError('');
    }
    if (e.target?.name === 'photos') {
      photoUrls.forEach((u) => URL.revokeObjectURL(u));
      const chosen = Array.from(e.target.files || []);
      const images = chosen.filter((f) => !isVideoFile(f));
      photoUrls = images.slice(0, DOCS_MAX).map((f) => URL.createObjectURL(f));
      const error = images.length < chosen.length ? 'Videos are not used in this layout. Choose photos (JPEG or PNG).' : '';
      const notice = images.length > DOCS_MAX ? `Only the first ${DOCS_MAX} photos are used.` : '';
      showError(error);
      showNotice(notice);
      docsMessages = { error, notice };
    }
    update();
  });

  // A photo the browser cannot decode (for example HEIC on desktop): say so and fall back.
  story.addEventListener('error', (e) => {
    if (e.target instanceof HTMLVideoElement && e.target === videoEl) {
      clearVideo();
      form.elements.photo.value = '';
      showError('That video could not be played here. Try an MP4 (H.264) or WebM file.');
      update();
      return;
    }
    if (e.target instanceof HTMLImageElement && e.target.closest('.doc-photo')) {
      // one photo of several could not be decoded: leave that one out, keep the rest
      const at = photoUrls.indexOf(e.target.src);
      if (at < 0) return;
      URL.revokeObjectURL(photoUrls[at]);
      photoUrls = photoUrls.filter((_, i) => i !== at);
      showError('A photo could not be read and was left out. Try a JPEG or PNG.');
      docsMessages = { error: errorBox.textContent, notice: docsMessages?.notice ?? '' };
      update();
      return;
    }
    if (!(e.target instanceof HTMLImageElement) || !e.target.closest('.bg') || !photoUrl) return;
    URL.revokeObjectURL(photoUrl);
    photoUrl = null;
    form.elements.photo.value = '';
    showError('That photo could not be read. Try a JPEG or PNG.');
    update();
  }, true);

  const fit = () => fitPreview(stage, story);
  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(stage);
  window.addEventListener('resize', fit);

  /** Second try for a blocked share. navigator.share is called synchronously in the tap. */
  const retryShare = () => {
    const { file } = pending;
    if (!canShareFile(file)) {
      fallbackDownload(file, 'Sharing is not available here.');
      return;
    }
    let attempt;
    try {
      attempt = navigator.share({ files: [file], title: SHARE_TITLE });
    } catch (err) {
      attempt = Promise.reject(err);
    }
    button.disabled = true;
    attempt.then(() => {
      pending = null;
      showNotice('');
    }, (err) => {
      if (err?.name === 'AbortError') return; // sheet closed: keep the image, button stays as is
      fallbackDownload(file, 'Sharing did not work.');
    }).finally(() => {
      button.disabled = false;
      button.textContent = pending ? SHARE_LABEL : LABEL;
    });
  };

  const fallbackDownload = (file, why) => {
    try {
      downloadBlob(file, file.name);
      pending = null;
      showNotice(`${why} The image was saved to your downloads instead.`);
    } catch (err) {
      showError(`Export failed: ${err?.message || err}`);
    }
  };

  const runExport = async () => {
    button.disabled = true;
    button.textContent = 'Preparing PNG...';
    showError('');
    showNotice('');
    diag.reset(`PNG export, ${qualitySelect && Number(qualitySelect.value) === 2 ? 'high' : 'standard'} size`);
    const started = revision;
    try {
      const overlay = Boolean(videoEl) && story.dataset.layout === 'frame' && story.dataset.docs !== 'true';
      const wanted = qualitySelect && Number(qualitySelect.value) === 2 ? 2 : 1;
      let blob;
      let fellBack = false;
      try {
        blob = await exportPng(story, { overlay, scale: wanted });
        // a browser that cannot hold a canvas this big may hand back a smaller or empty picture instead of an error
        if (wanted === 2) { const bmp = await createImageBitmap(blob); const ok = bmp.width === STORY_W * 2 && bmp.height === STORY_H * 2; bmp.close?.(); if (!ok) throw new Error('size'); }
      } catch (err) {
        if (wanted === 1) throw err;
        blob = await exportPng(story, { overlay, scale: 1 });
        fellBack = true;
      }
      const name = fileName(new Date());
      const result = await saveBlob(blob, name);
      if (fellBack && !pending) showNotice('The high-quality size did not work on this device, so a standard 1080x1920 PNG was saved instead.');
      if (result === 'share-failed' && started === revision) {
        pending = { file: new File([blob], name, { type: 'image/png' }) };
        showNotice('Your browser blocked the share sheet. Tap "Share / Save image" to send it to Photos or Files.');
      }
    } catch (err) {
      showError(`Export failed: ${err?.message || err}`);
    } finally {
      button.disabled = false;
      button.textContent = pending ? SHARE_LABEL : LABEL;
    }
  };

  button.addEventListener('click', () => {
    if (button.disabled) return;
    if (pending) retryShare();
    else runExport();
  });

  /**
   * Makes the finished video and downloads it. The fast way (WebCodecs, frame by frame) is tried first; if this
   * browser cannot do it, or it fails, the clip is recorded in real time instead. Every stage goes to the export log.
   */
  const runVideoExport = async () => {
    // lock the buttons first: loading the video library can take a few seconds on a slow network, and a second tap
    // must not start a second export
    button.disabled = true;
    videoButton.disabled = true;
    showError('');
    showNotice('Preparing the video export...');
    diag.reset('Video export');
    diag.add(`browser: ${navigator.userAgent}`);
    diag.add(`device: ${navigator.hardwareConcurrency || '?'} cores, ${navigator.deviceMemory ? `${navigator.deviceMemory} GB memory` : 'memory not reported'}, `
      + `${navigator.onLine ? 'online' : 'offline'}, tab ${document.visibilityState}`);
    diag.add(`clip file: ${videoFile ? `${(videoFile.size / 1048576).toFixed(1)} MB, type ${videoFile.type || 'unknown'}` : 'missing'}`);
    const fast = await canConvert();
    const format = pickFormat();
    diag.add(`fast way (WebCodecs): ${fast.ok ? 'available' : `not available, ${fast.reason}`}`);
    diag.add(`real-time recording: ${format ? `available (${format.mime})` : 'not available'}`);
    if (!videoFile || (!fast.ok && !format)) {
      showNotice('');
      showError('This browser cannot make the video. Use Chrome or Edge on a computer, or Safari 16.4 or newer.');
      diag.open();
      button.disabled = false;
      videoButton.disabled = false;
      return;
    }
    const controller = new AbortController();
    exportingVideo = controller;
    cancelButton.hidden = false;
    videoEl?.pause();
    showNotice('Preparing the template...');
    try {
      diag.add('step 1: cutting the template into layers');
      const intro = Boolean(introBox?.checked);
      diag.add(`entrance animation in the video: ${intro ? 'yes' : 'no'}`);
      const { layers, blurRect } = await exportLayers(story, (i, n) => showNotice(`Preparing the template... ${i}/${n}`), { intro });
      let result = null;
      if (fast.ok) {
        try {
          diag.add('step 2: making the video frame by frame (fast way)');
          showNotice('Making the video...');
          result = await convertVideo({
            file: videoFile, layers, blurRect, intro, signal: controller.signal, onLog: diag.add,
            onProgress: (f) => showNotice(`Making the video... ${Math.round(f * 100)}%`),
          });
        } catch (err) {
          if (err?.name === 'AbortError') throw err;
          diag.add(`the fast way failed: ${err?.message || err}`);
          if (!format) throw err;
          diag.add('step 2 again: falling back to real-time recording');
          showNotice('The fast way did not work here. Recording the video in real time instead...');
        }
      }
      if (!result) {
        const rec = await recordVideo({
          src: videoUrl, layers, blurRect, intro, format, signal: controller.signal, onLog: diag.add,
          onProgress: (f) => showNotice(`Recording the video... ${Math.round(f * 100)}%. This takes as long as the clip; keep this tab open and in front.`),
        });
        result = { blob: rec.blob, ext: format.ext, cut: rec.cut, noSound: false };
      }
      const name = fileName(new Date(), result.ext);
      downloadBlob(result.blob, name);
      diag.add(`saved ${name}: ${(result.blob.size / 1048576).toFixed(1)} MB`);
      const notes = [`Video saved (${result.ext.toUpperCase()}).`];
      if (result.ext === 'webm') notes.push('This file is WebM, which Instagram may not accept. Chrome or Edge on a computer give an MP4.');
      if (result.noSound) notes.push('The clip\'s sound could not be kept, so the video has no audio.');
      if (result.cut) notes.push(`Only the first ${MAX_SECONDS} seconds were used (the Instagram Story limit).`);
      showNotice(notes.join(' '));
    } catch (err) {
      if (err?.name === 'AbortError') { diag.add('cancelled'); showNotice('Video export cancelled.'); }
      else { diag.add(`FAILED: ${err?.message || err}`); diag.open(); showError(`Video export failed: ${err?.message || err} (details in the export log)`); }
    } finally {
      exportingVideo = null;
      button.disabled = false;
      videoButton.disabled = false;
      cancelButton.hidden = true;
      videoEl?.play().catch(() => {});
    }
  };
  videoButton.addEventListener('click', () => { if (!videoButton.disabled && videoEl) runVideoExport(); });
  cancelButton.addEventListener('click', () => exportingVideo?.abort());

  // Test and debugging hook: render an arbitrary Report into the story.
  window.__render = (report) => renderStory(story, report);
  window.__exportOverlay = () => exportPng(story, { overlay: true });   // tests: the transparent template
  window.__exportLayers = () => exportLayers(story);                    // tests: the template cut into layers

  const floating = startMotion(story);
  form.addEventListener('input', floating.now);   // fresh nodes after a re-render go straight to their pose
  form.addEventListener('change', floating.now);
  replay?.addEventListener('click', () => floating.replay());

  update();
  floating.now();
  fit();
  // the entrance plays once the lettering fonts are in (a hold of at most 1.5 s)
  floating.play(Promise.all([document.fonts.load('150px "Kaushan Script"', 'Live'), document.fonts.load('900 58px Unbounded', 'REPORT')]));
}

if (typeof document !== 'undefined') init();
