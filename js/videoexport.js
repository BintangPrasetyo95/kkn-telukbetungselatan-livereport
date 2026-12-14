// Video export, the real-time path: the user's clip with the KKN template on top, recorded in the browser.
//
// There are two ways to make the video. The preferred one is js/videoconvert.js (WebCodecs: frame by frame, not tied
// to playback). This file is the fallback for browsers without it, and it also holds the picture-making both share
// (createCompositor), so the two cannot drift apart.
//
// How the recording works: the template is exported once as a stack of transparent layers (exportLayers in app.js):
// still artwork, and the assets that float. Then the clip plays in a hidden <video> and, for every video frame, a
// 1080x1920 canvas gets (1) the frame, cropped like object-fit: cover, (2) a blurred copy of the part under the logo
// pill, (3) the layers in paint order, each floating one moved by floatAt(id, t) with t read from the VIDEO's clock
// (so a dropped frame never desyncs the motion, and the same pose is reached at the same second every time). The
// canvas is recorded with MediaRecorder; the clip's sound is routed through WebAudio into the same recording.
//
// This runs in real time: a 30 s clip takes 30 s to export, and the tab has to stay in the foreground (browsers
// stop playing and painting video in a background tab). A stall is detected and reported instead of freezing.

import { poseAt, enterAt, entering, ENTER_END, VEIL_COLORS } from './enter.js';

export const VIDEO_W = 1080;
export const VIDEO_H = 1920;
/** Instagram Stories take up to 60 s per clip; longer clips are cut here. */
export const MAX_SECONDS = 60;
export const FPS = 30;
export const BITRATE = 12_000_000;   // Instagram re-encodes the upload, so a generous source keeps its second pass clean

/** If the clip's time does not move for this long, the recording is given up with an explanation. */
const STALL_MS = 6000;
/** The first sign of a stall: try to resume playback once. */
const NUDGE_MS = 2500;

const CANDIDATES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

/**
 * The best container this browser can record, or null when it cannot record video at all.
 * @returns {{mime: string, ext: 'mp4'|'webm'}|null}
 */
export function pickFormat() {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
  const mime = CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) return null;
  return { mime, ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
}

/**
 * Draw `source` over the whole canvas, cropped and centred like object-fit: cover.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{videoWidth: number, videoHeight: number}} source
 */
function drawCover(ctx, source) {
  const vw = source.videoWidth; const vh = source.videoHeight;
  if (!vw || !vh) return;
  const s = Math.max(VIDEO_W / vw, VIDEO_H / vh);
  const w = vw * s; const h = vh * s;
  ctx.drawImage(/** @type {any} */ (source), (VIDEO_W - w) / 2, (VIDEO_H - h) / 2, w, h);
}

/**
 * @typedef {{name?: string, intro?: boolean, float: string|null, x: number, y: number, cx: number, cy: number, bitmap: ImageBitmap}} Layer
 * @typedef {{x: number, y: number, w: number, h: number}} Rect
 */

/**
 * The picture of one output frame, shared by both export paths: the frame (drawn by the caller), the blurred patch
 * under the logo pill, then the template layers with the floating ones moved for time `t`.
 * @param {{layers: Layer[], blurRect?: Rect|null, intro?: boolean}} o intro: play the entrance over the first ENTER_END seconds
 * @returns {(ctx: CanvasRenderingContext2D, t: number, drawFrame: (ctx: CanvasRenderingContext2D) => void) => void}
 */
export function createCompositor({ layers, blurRect = null, intro = false }) {
  // a small scratch canvas: drawing the pill's region at 1/8 size and scaling it back up is a blur every browser has
  const small = document.createElement('canvas');
  if (blurRect) { small.width = Math.max(2, Math.round(blurRect.w / 8)); small.height = Math.max(2, Math.round(blurRect.h / 8)); }
  const sctx = blurRect ? small.getContext('2d') : null;
  const logoLayer = layers.find((l) => l.float === 'logos') || null;

  return (ctx, t, drawFrame) => {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';   // shrinking a 4K clip with the default filter looks jagged
    ctx.fillStyle = '#0B3D33';
    ctx.fillRect(0, 0, VIDEO_W, VIDEO_H);
    drawFrame(ctx);
    if (blurRect && sctx) {
      // what is under the pill, blurred: the frame's own crop, sampled small and drawn big. The pill floats, so the
      // blurred patch follows it (up and down only: the pill is flush to the right edge)
      // (and it slides in with the logos during the entrance)
      const pill = logoLayer ? poseAt('logos', t, intro ? t : null, logoLayer.cx, logoLayer.cy) : { dx: 0, dy: 0 };
      const bx = blurRect.x + pill.dx;
      const by = blurRect.y + pill.dy;
      if (bx < VIDEO_W) {
        ctx.save();
        const r = Math.min(blurRect.h / 2, 80);
        ctx.beginPath();
        ctx.roundRect?.(bx, by, blurRect.w + 4, blurRect.h, [r, 0, 0, r]);
        if (!ctx.roundRect) ctx.rect(bx, by, blurRect.w, blurRect.h);
        ctx.clip();
        sctx.clearRect(0, 0, small.width, small.height);
        sctx.drawImage(ctx.canvas, bx, by, blurRect.w, blurRect.h, 0, 0, small.width, small.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(small, bx, by, blurRect.w + 4, blurRect.h);
        ctx.restore();
      }
    }
    const playing = intro && t < ENTER_END;
    if (playing) {   // the jade veil over the clip while the pile gathers
      const a = enterAt('introVeil', t).opacity;
      if (a > 0.004) {
        const g = ctx.createRadialGradient(540, 960, 0, 540, 960, 1200);
        g.addColorStop(0, VEIL_COLORS.inner); g.addColorStop(1, VEIL_COLORS.outer);
        ctx.globalAlpha = a; ctx.fillStyle = g; ctx.fillRect(0, 0, VIDEO_W, VIDEO_H); ctx.globalAlpha = 1;
      }
    }
    for (const layer of layers) {
      const id = layer.float || layer.name || '';
      if (layer.intro) { if (!playing) continue; }   // the entrance's lettering exists only while it plays
      else if (!layer.float && !(playing && entering(id, t))) { ctx.drawImage(layer.bitmap, layer.x, layer.y); continue; }
      const { dx, dy, rot, scale, opacity } = poseAt(id, t, intro ? t : null, layer.cx, layer.cy);
      if (opacity <= 0.004) continue;
      ctx.save();
      if (opacity < 1) ctx.globalAlpha = opacity;
      ctx.translate(layer.cx + dx, layer.cy + dy);
      if (rot) ctx.rotate((rot * Math.PI) / 180);
      if (scale !== 1) ctx.scale(scale, scale);
      ctx.drawImage(layer.bitmap, layer.x - layer.cx, layer.y - layer.cy);
      ctx.restore();
    }
  };
}

/**
 * Records `video` with the template on top.
 * @param {object} o
 * @param {string} o.src object URL of the clip
 * @param {Layer[]} o.layers the template, in paint order (a layer with `float` is moved around its centre cx,cy)
 * @param {Rect|null} [o.blurRect] area to show blurred (the logo pill, at rest)
 * @param {boolean} [o.intro] play the entrance animation over the first seconds
 * @param {{mime: string, ext: string}} o.format from pickFormat()
 * @param {(fraction: number) => void} [o.onProgress]
 * @param {(message: string) => void} [o.onLog] technical notes for the export log
 * @param {AbortSignal} [o.signal]
 * @returns {Promise<{blob: Blob, seconds: number, cut: boolean}>}
 */
export async function recordVideo({ src, layers, blurRect = null, intro = false, format, onProgress, onLog = () => {}, signal }) {
  const video = document.createElement('video');
  video.muted = false;               // WebAudio needs the sound; it is never connected to the speakers
  video.playsInline = true;
  video.preload = 'auto';
  video.src = src;
  video.style.cssText = 'position:fixed;left:-20000px;top:0;width:2px;height:2px;pointer-events:none;';
  document.body.appendChild(video);

  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_W; canvas.height = VIDEO_H;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { alpha: false }));
  const compose = createCompositor({ layers, blurRect, intro });

  let audioCtx = null;
  let recorder = null;
  let watchdog = 0;
  /** @type {Array<[string, () => void]>} */
  const listeners = [];
  const cleanup = () => {
    clearInterval(watchdog);
    for (const [name, fn] of listeners) { video.removeEventListener(name, fn); document.removeEventListener(name, fn); }
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch { /* already stopped */ }
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
    audioCtx?.close?.().catch(() => {});
  };

  try {
    onLog(`real-time recording: container ${format.mime}`);
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = () => resolve(undefined);
      video.onerror = () => reject(new Error('The video could not be read. Try an MP4 (H.264) or WebM file.'));
    });
    if (!video.videoWidth) throw new Error('The video has no picture.');
    const limit = Number.isFinite(video.duration) ? Math.min(video.duration, MAX_SECONDS) : MAX_SECONDS;
    const cut = Number.isFinite(video.duration) && video.duration > MAX_SECONDS;
    onLog(`clip: ${video.videoWidth}x${video.videoHeight}, ${Number.isFinite(video.duration) ? `${video.duration.toFixed(1)} s` : 'duration unknown'}`
      + `${cut ? ` (cut to ${MAX_SECONDS} s)` : ''}`);

    const stream = canvas.captureStream(FPS);
    const AudioCtx = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    if (AudioCtx) {
      try {
        audioCtx = new AudioCtx();
        await audioCtx.resume();
        const dest = audioCtx.createMediaStreamDestination();
        audioCtx.createMediaElementSource(video).connect(dest);
        for (const t of dest.stream.getAudioTracks()) stream.addTrack(t);
        onLog(`sound routed into the recording (audio context ${audioCtx.state})`);
      } catch (err) {
        audioCtx = null;   // no sound is better than no video
        onLog(`no sound: ${err?.message || err}`);
      }
    } else {
      onLog('no sound: this browser has no WebAudio');
    }

    const drawVideo = (t) => compose(ctx, t, (c) => drawCover(c, video));

    /** @type {Blob[]} */
    const chunks = [];
    let recorded = 0;
    recorder = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: BITRATE, audioBitsPerSecond: 128_000 });
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) { chunks.push(e.data); recorded += e.data.size; } };
    recorder.onerror = (e) => onLog(`recorder error: ${/** @type {any} */ (e).error?.message || 'unknown'}`);
    const stopped = new Promise((resolve) => { recorder.onstop = () => resolve(undefined); });

    video.currentTime = 0;
    await video.play();
    drawVideo(0);
    recorder.start(500);
    onLog('recording started');

    await new Promise((resolve, reject) => {
      let done = false;
      let frames = 0;
      let framesAtLog = 0;
      let lastLog = performance.now();
      let lastT = 0;
      let lastAdvance = performance.now();
      let nudged = false;
      const finish = (err) => {
        if (done) return;
        done = true;
        signal?.removeEventListener('abort', onAbort);
        if (err) reject(err); else resolve(undefined);
      };
      const onAbort = () => finish(new DOMException('Export cancelled.', 'AbortError'));
      signal?.addEventListener('abort', onAbort);
      if (signal?.aborted) { onAbort(); return; }
      video.onended = () => { onLog('the clip reached its end'); finish(); };
      video.onerror = () => finish(new Error(`The video stopped while exporting (media error ${video.error?.code ?? '?'}: ${video.error?.message || 'no detail'}).`));

      // events that explain a stall when it happens
      const note = (name) => () => onLog(`event: ${name} (clip ${video.currentTime.toFixed(1)} s, readyState ${video.readyState}, tab ${document.visibilityState})`);
      for (const name of ['waiting', 'stalled', 'pause', 'playing', 'suspend']) { const fn = note(name); video.addEventListener(name, fn); listeners.push([name, fn]); }
      const vis = note('visibilitychange');
      document.addEventListener('visibilitychange', vis); listeners.push(['visibilitychange', vis]);

      const stallReason = () => `The clip stopped advancing at ${video.currentTime.toFixed(1)} s of ${limit.toFixed(1)} s `
        + `(tab ${document.visibilityState}, paused: ${video.paused}, readyState ${video.readyState}, networkState ${video.networkState}). `
        + (document.hidden
          ? 'The tab was in the background: browsers stop playing video there. Keep this tab in front while exporting.'
          : 'The browser stopped giving frames to the recording. This often happens on phones with long or large clips: try a shorter or smaller clip.');
      watchdog = setInterval(() => {
        if (done) return;
        if (video.currentTime > lastT + 0.01) { lastT = video.currentTime; lastAdvance = performance.now(); nudged = false; return; }
        const stuck = performance.now() - lastAdvance;
        if (stuck > NUDGE_MS && !nudged) { nudged = true; onLog('no progress for a moment: asking the browser to resume playback'); video.play().catch(() => {}); }
        if (stuck > STALL_MS) finish(new Error(stallReason()));
      }, 1000);

      /** @param {number} [now] @param {{mediaTime?: number}} [meta] set when called for a video frame */
      const tick = (now, meta) => {
        if (done) return;
        try {
          const t = meta && Number.isFinite(meta.mediaTime) ? meta.mediaTime : video.currentTime;
          drawVideo(t);
          frames++;
          onProgress?.(Math.min(1, t / limit));
          const nowMs = performance.now();
          if (nowMs - lastLog > 2000) {
            onLog(`recording: clip ${t.toFixed(1)} s, ${frames} frames drawn (${((frames - framesAtLog) / ((nowMs - lastLog) / 1000)).toFixed(0)} fps), `
              + `${Math.round(recorded / 1024)} KB recorded, recorder ${recorder.state}`);
            lastLog = nowMs; framesAtLog = frames;
          }
          if (video.currentTime >= limit) { finish(); return; }
        } catch (err) {
          finish(new Error(`Drawing a frame failed at ${video.currentTime.toFixed(1)} s: ${err?.message || err}`));
          return;
        }
        if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(tick);
        else requestAnimationFrame(tick);
      };
      tick();
    });

    drawVideo(video.currentTime);
    await new Promise((r) => setTimeout(r, 120));   // let the last frame reach the recorder
    recorder.stop();
    await stopped;
    onProgress?.(1);
    onLog(`recording finished: ${Math.round(recorded / 1024)} KB`);
    return { blob: new Blob(chunks, { type: format.mime.split(';')[0] }), seconds: video.currentTime, cut };
  } finally {
    cleanup();
  }
}
