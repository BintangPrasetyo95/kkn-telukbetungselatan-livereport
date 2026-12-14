// Video export, the fast path: WebCodecs through Mediabunny (vendor/mediabunny, loaded only when a video is exported).
//
// Nothing here plays the clip. Mediabunny reads the file, decodes it frame by frame, hands each frame to us, and
// encodes what we return into an MP4 (H.264, fast-start) with the clip's sound copied across. So it does not depend on
// a hidden <video> being allowed to play (the thing that stalls on phones and in background tabs), it can run faster
// than the clip's own length, and the output is always 1080x1920 at 30 fps. Each frame is made by the same compositor
// as the real-time path (createCompositor in videoexport.js), with the frame's own timestamp driving the floating.
//
// If this cannot run (no WebCodecs, the library did not load, no encodable codec, nothing decodes) it throws
// `Unsupported`, and the caller falls back to the real-time recording.

import { createCompositor, VIDEO_W, VIDEO_H, MAX_SECONDS, FPS, BITRATE } from './videoexport.js';

/** The fast path cannot be used here; the message says why. */
export class Unsupported extends Error {}

/** No new frame for this long means the decoder or encoder is stuck (a phone being slow is far below this). */
const STALL_MS = 20000;

let loading = null;
/** Loads the library once. @returns {Promise<any>} */
function loadMediabunny() {
  loading ||= import('../vendor/mediabunny/mediabunny.min.mjs').catch((err) => { loading = null; throw err; });   // a network blip must not disable the fast way until reload
  return loading;
}

/** What the browser can do, without starting anything. @returns {Promise<{ok: boolean, reason: string}>} */
export async function canConvert() {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return { ok: false, reason: 'this browser has no WebCodecs (VideoEncoder/VideoDecoder)' };
  try { await loadMediabunny(); } catch (err) { return { ok: false, reason: `the video library did not load (${err?.message || err})` }; }
  return { ok: true, reason: '' };
}

/**
 * @param {object} o
 * @param {File|Blob} o.file the clip
 * @param {import('./videoexport.js').Layer[]} o.layers the template, in paint order
 * @param {import('./videoexport.js').Rect|null} [o.blurRect]
 * @param {boolean} [o.intro] play the entrance animation over the first seconds
 * @param {(fraction: number) => void} [o.onProgress]
 * @param {(message: string) => void} [o.onLog]
 * @param {AbortSignal} [o.signal]
 * @returns {Promise<{blob: Blob, ext: 'mp4'|'webm', cut: boolean, seconds: number, noSound: boolean}>}
 */
export async function convertVideo({ file, layers, blurRect = null, intro = false, onProgress, onLog = () => {}, signal }) {
  const can = await canConvert();
  if (!can.ok) throw new Unsupported(can.reason);
  const mb = await loadMediabunny();

  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) throw new Unsupported('the file has no video track this library can read');
    const audioTrack = await input.getPrimaryAudioTrack();
    const duration = await input.computeDuration();
    const format = await input.getFormat();
    onLog(`clip: ${format?.name || 'unknown container'}, video ${videoTrack.codec || 'unknown codec'} ${videoTrack.displayWidth}x${videoTrack.displayHeight}`
      + `${videoTrack.rotation ? ` (rotated ${videoTrack.rotation}°)` : ''}, `
      + `${audioTrack ? `audio ${audioTrack.codec || 'unknown codec'} ${audioTrack.sampleRate} Hz` : 'no audio'}, ${duration.toFixed(1)} s`);
    const cut = duration > MAX_SECONDS;
    if (cut) onLog(`longer than ${MAX_SECONDS} s: only the first ${MAX_SECONDS} s are used`);

    // The best container and codec this browser can encode: MP4 with H.264 first (what Instagram wants), then WebM.
    const choices = [
      { codec: 'avc', ext: 'mp4', mime: 'video/mp4' },
      { codec: 'vp9', ext: 'webm', mime: 'video/webm' },
      { codec: 'vp8', ext: 'webm', mime: 'video/webm' },
    ];
    let choice = null;
    for (const c of choices) {
      let ok = false;
      try { ok = await mb.canEncodeVideo(c.codec, { width: VIDEO_W, height: VIDEO_H, bitrate: BITRATE }); } catch { ok = false; }
      onLog(`can encode ${c.codec} at ${VIDEO_W}x${VIDEO_H}: ${ok ? 'yes' : 'no'}`);
      if (ok) { choice = c; break; }
    }
    if (!choice) throw new Unsupported('this browser cannot encode H.264, VP9 or VP8 video at 1080x1920');
    onLog(`output: ${choice.ext.toUpperCase()} (${choice.codec}), ${VIDEO_W}x${VIDEO_H}, ${FPS} fps, ${BITRATE / 1_000_000} Mbps`);

    // Sound. An MP4 for Instagram carries AAC: the clip's AAC is copied as it is, anything else is re-encoded to AAC
    // when this browser can (checked, not assumed). When it cannot, the video is made without sound and says so.
    // WebM carries Opus (the library picks it).
    let audioOptions = {};
    if (audioTrack && choice.ext === 'mp4' && audioTrack.codec !== 'aac') {
      let aac = false;
      try { aac = await mb.canEncodeAudio('aac', { numberOfChannels: Math.min(2, audioTrack.numberOfChannels || 2), sampleRate: audioTrack.sampleRate || 48000, bitrate: 128_000 }); } catch { aac = false; }
      onLog(`sound is ${audioTrack.codec || 'unknown'}; can encode AAC for the MP4: ${aac ? 'yes' : 'no'}`);
      audioOptions = aac ? { codec: 'aac', bitrate: 128_000 } : { discard: true };
    } else if (audioTrack) {
      onLog(`sound: ${audioTrack.codec === 'aac' ? 'AAC, copied as it is' : `${audioTrack.codec || 'unknown'}, kept in the ${choice.ext.toUpperCase()}`}`);
    }

    const target = new mb.BufferTarget();
    const output = new mb.Output({
      format: choice.ext === 'mp4' ? new mb.Mp4OutputFormat({ fastStart: 'in-memory' }) : new mb.WebMOutputFormat(),
      target,
    });

    const canvas = document.createElement('canvas');
    canvas.width = VIDEO_W; canvas.height = VIDEO_H;
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { alpha: false }));
    const compose = createCompositor({ layers, blurRect, intro });

    let frames = 0;
    let framesAtLog = 0;
    let lastLog = performance.now();
    let lastFrameAt = performance.now();
    let sawFirst = false;

    const conversion = await mb.Conversion.init({
      input,
      output,
      video: {
        width: VIDEO_W,
        height: VIDEO_H,
        fit: 'cover',
        frameRate: FPS,
        codec: choice.codec,
        bitrate: BITRATE,
        // bake the phone's rotation into the frames, so what we draw is upright and the file needs no rotation flag
        allowTransformationMetadata: false,
        processedWidth: VIDEO_W,
        processedHeight: VIDEO_H,
        process: (sample) => {
          if (!sawFirst) { sawFirst = true; onLog(`first frame arrived: ${sample.displayWidth}x${sample.displayHeight} at ${sample.timestamp.toFixed(2)} s`); }
          compose(ctx, sample.timestamp, (c) => sample.draw(c, 0, 0, VIDEO_W, VIDEO_H));
          frames++;
          lastFrameAt = performance.now();
          // a copy of the canvas as a new frame, so reusing the canvas for the next one is safe
          return new mb.VideoSample(canvas, { timestamp: sample.timestamp, duration: sample.duration });
        },
      },
      audio: audioOptions,
      ...(cut ? { trim: { start: 0, end: MAX_SECONDS } } : {}),
    });

    for (const d of conversion.discardedTracks) onLog(`a ${d.track.type} track was left out: ${d.reason}`);
    const noSound = Boolean(audioTrack) && !conversion.utilizedTracks.some((t) => t.type === 'audio');
    // a conversion stays "valid" when only the sound survives (e.g. HEVC footage this browser cannot decode): that would
    // save a file with no picture, so a missing video track is a failure here
    if (!conversion.utilizedTracks.some((t) => t.type === 'video')) {
      throw new Unsupported(`the picture of this clip cannot be decoded here (${conversion.discardedTracks.filter((d) => d.track.type === 'video').map((d) => d.reason).join('; ') || 'no video track used'}); the file's video codec is ${videoTrack.codec || 'unknown'}`);
    }
    if (!conversion.isValid) throw new Unsupported(`the clip cannot be converted here (${conversion.discardedTracks.map((d) => `${d.track.type}: ${d.reason}`).join('; ') || 'no usable track'})`);
    if (noSound) onLog('the sound could not be kept: the video will have no audio');

    conversion.onProgress = (p, t) => {
      onProgress?.(p);
      const now = performance.now();
      if (now - lastLog > 2000) {
        onLog(`converting: clip ${t.toFixed(1)} s of ${Math.min(duration, MAX_SECONDS).toFixed(1)} s, ${frames} frames (${((frames - framesAtLog) / ((now - lastLog) / 1000)).toFixed(0)} fps)`);
        lastLog = now; framesAtLog = frames;
      }
    };

    let stalled = false;
    const watchdog = setInterval(() => {
      if (performance.now() - lastFrameAt > STALL_MS) {
        stalled = true;
        onLog(`no new frame for ${STALL_MS / 1000} s (frame ${frames}): giving up on this path`);
        conversion.cancel();
      }
    }, 2000);
    const onAbort = () => conversion.cancel();
    signal?.addEventListener('abort', onAbort);
    if (signal?.aborted) onAbort();
    const started = performance.now();
    try {
      onLog('converting started');
      await conversion.execute();
    } catch (err) {
      if (err instanceof mb.ConversionCanceledError || err?.name === 'ConversionCanceledError') {
        if (stalled) throw new Unsupported(`the converter stopped producing frames at frame ${frames}`);
        throw new DOMException('Export cancelled.', 'AbortError');
      }
      throw err;
    } finally {
      clearInterval(watchdog);
      signal?.removeEventListener('abort', onAbort);
    }
    if (frames === 0) throw new Error('The converter finished without drawing a single frame.');
    onProgress?.(1);
    const buffer = target.buffer;
    if (!buffer || !buffer.byteLength) throw new Error('The converter finished but wrote an empty file.');
    const took = (performance.now() - started) / 1000;
    onLog(`converting finished: ${frames} frames in ${took.toFixed(1)} s (${(Math.min(duration, MAX_SECONDS) / took).toFixed(1)}x real time), ${Math.round(buffer.byteLength / 1024)} KB`);
    return { blob: new Blob([buffer], { type: choice.mime }), ext: /** @type {'mp4'|'webm'} */ (choice.ext), cut, seconds: Math.min(duration, MAX_SECONDS), noSound };
  } finally {
    input.dispose?.();
  }
}
