// Video export: the user's clip with the KKN template on top, recorded in the browser.
//
// How it works: the template is exported once as a stack of transparent layers (exportLayers in app.js): still
// artwork, and the assets that float. Then the clip plays in a hidden <video> and, for every video frame, a
// 1080x1920 canvas gets (1) the frame, cropped like object-fit: cover, (2) a blurred copy of the part under the logo
// pill, (3) the layers in paint order, each floating one moved by floatAt(id, t) with t read from the VIDEO's clock
// (so a dropped frame never desyncs the motion, and the same pose is reached at the same second every time). The
// canvas is recorded with MediaRecorder; the clip's sound is routed through WebAudio into the same recording.
//
// This runs in real time: a 30 s clip takes 30 s to export, and the tab has to stay in the foreground (browsers
// stop painting frames in a background tab). MP4 (H.264 + AAC) is used where the browser can record it; otherwise
// WebM, which Instagram may refuse.

import { floatAt } from './float.js';

export const VIDEO_W = 1080;
export const VIDEO_H = 1920;
/** Instagram Stories take up to 60 s per clip; longer clips are cut here. */
export const MAX_SECONDS = 60;

const FPS = 30;
const BITRATE = 12_000_000;   // Instagram re-encodes the upload, so a generous source keeps its second pass clean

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
 * Records `video` with `overlay` on top.
 * @param {object} o
 * @param {string} o.src object URL of the clip
 * @param {{float: string|null, x: number, y: number, cx: number, cy: number, bitmap: ImageBitmap}[]} o.layers the template, in paint order
 * (a layer with `float` is moved around its centre cx,cy)
 * @param {{x: number, y: number, w: number, h: number}|null} [o.blurRect] area to show blurred (the logo pill, at rest)
 * @param {{mime: string, ext: string}} o.format from pickFormat()
 * @param {(fraction: number) => void} [o.onProgress]
 * @param {AbortSignal} [o.signal]
 * @returns {Promise<{blob: Blob, seconds: number, cut: boolean}>}
 */
export async function recordVideo({ src, layers, blurRect = null, format, onProgress, signal }) {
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
  // a small scratch canvas: drawing the pill's region at 1/8 size and scaling it back up is a blur every browser has
  const small = document.createElement('canvas');
  if (blurRect) { small.width = Math.max(2, Math.round(blurRect.w / 8)); small.height = Math.max(2, Math.round(blurRect.h / 8)); }
  const sctx = small.getContext('2d');

  let audioCtx = null;
  let recorder = null;
  const cleanup = () => {
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch { /* already stopped */ }
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
    audioCtx?.close?.().catch(() => {});
  };

  try {
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = () => resolve(undefined);
      video.onerror = () => reject(new Error('The video could not be read. Try an MP4 (H.264) or WebM file.'));
    });
    if (!video.videoWidth) throw new Error('The video has no picture.');
    const limit = Number.isFinite(video.duration) ? Math.min(video.duration, MAX_SECONDS) : MAX_SECONDS;
    const cut = Number.isFinite(video.duration) && video.duration > MAX_SECONDS;

    const stream = canvas.captureStream(FPS);
    const AudioCtx = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    if (AudioCtx) {
      try {
        audioCtx = new AudioCtx();
        await audioCtx.resume();
        const dest = audioCtx.createMediaStreamDestination();
        audioCtx.createMediaElementSource(video).connect(dest);
        for (const t of dest.stream.getAudioTracks()) stream.addTrack(t);
      } catch {
        audioCtx = null;   // no sound is better than no video
      }
    }

    /** @param {number} t the clip's own time, in seconds: it drives the floating */
    const draw = (t) => {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';   // shrinking a 4K clip with the default filter looks jagged
      ctx.fillStyle = '#0B3D33';
      ctx.fillRect(0, 0, VIDEO_W, VIDEO_H);
      drawCover(ctx, video);
      if (blurRect && sctx) {
        // what is under the pill, blurred: the frame's own crop, sampled small and drawn big. The pill floats, so the
        // blurred patch follows it (up and down only: the pill is flush to the right edge)
        const by = blurRect.y + floatAt('logos', t).dy;
        ctx.save();
        const r = Math.min(blurRect.h / 2, 80);
        ctx.beginPath();
        ctx.roundRect?.(blurRect.x, by, blurRect.w + 4, blurRect.h, [r, 0, 0, r]);
        if (!ctx.roundRect) ctx.rect(blurRect.x, by, blurRect.w, blurRect.h);
        ctx.clip();
        sctx.clearRect(0, 0, small.width, small.height);
        sctx.drawImage(canvas, blurRect.x, by, blurRect.w, blurRect.h, 0, 0, small.width, small.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(small, blurRect.x, by, blurRect.w + 4, blurRect.h);
        ctx.restore();
      }
      for (const layer of layers) {
        if (!layer.float) { ctx.drawImage(layer.bitmap, layer.x, layer.y); continue; }
        const { dx, dy, rot } = floatAt(layer.float, t);
        ctx.save();
        ctx.translate(layer.cx + dx, layer.cy + dy);
        if (rot) ctx.rotate((rot * Math.PI) / 180);
        ctx.drawImage(layer.bitmap, layer.x - layer.cx, layer.y - layer.cy);
        ctx.restore();
      }
    };

    /** @type {Blob[]} */
    const chunks = [];
    recorder = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: BITRATE, audioBitsPerSecond: 128_000 });
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((resolve) => { recorder.onstop = () => resolve(undefined); });

    video.currentTime = 0;
    await video.play();
    draw(0);
    recorder.start(500);

    await new Promise((resolve, reject) => {
      let done = false;
      const finish = (err) => {
        if (done) return;
        done = true;
        signal?.removeEventListener('abort', onAbort);
        if (err) reject(err); else resolve(undefined);
      };
      const onAbort = () => finish(new DOMException('Export cancelled.', 'AbortError'));
      signal?.addEventListener('abort', onAbort);
      if (signal?.aborted) { onAbort(); return; }
      video.onended = () => finish();
      video.onerror = () => finish(new Error('The video stopped while exporting.'));
      /** @param {number} [now] @param {{mediaTime?: number}} [meta] set when called for a video frame */
      const tick = (now, meta) => {
        if (done) return;
        const t = meta && Number.isFinite(meta.mediaTime) ? meta.mediaTime : video.currentTime;
        draw(t);
        onProgress?.(Math.min(1, t / limit));
        if (video.currentTime >= limit) { finish(); return; }
        if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(tick);
        else requestAnimationFrame(tick);
      };
      tick();
    });

    draw(video.currentTime);
    await new Promise((r) => setTimeout(r, 120));   // let the last frame reach the recorder
    recorder.stop();
    await stopped;
    onProgress?.(1);
    return { blob: new Blob(chunks, { type: format.mime.split(';')[0] }), seconds: video.currentTime, cut };
  } finally {
    cleanup();
  }
}
