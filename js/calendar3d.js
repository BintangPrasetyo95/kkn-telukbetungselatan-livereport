// The frame layout's calendar tile as a real 3D object ("organic fluid"): a melted-hourglass silhouette with a thick
// glass/resin frame, a soft matte plate set into it, a twisted champagne-gold ring, two botanical sprigs and a gel
// droplet. Drawn once by three.js and shown as a plain <img> (a PNG data URL).
//
// Why an image and not a live canvas: the PNG export (html-to-image) cannot snapshot a WebGL canvas reliably, but
// it embeds a data-URL <img> without trouble. The date text is painted into the plate's texture, so the date and the
// 3D object always agree.
//
// three.js comes from the import map in index.html (a CDN link) and is loaded with a dynamic import() on purpose:
// if the CDN is unreachable or WebGL is missing, this module resolves to null and the flat CSS calendar stays.
// Nothing else in the app imports three, so a failed load can never stop the editor.

/**
 * The flat tile is the layout box (190x250 canvas px). The 3D image is bigger and centred on it, because the
 * organic shape, the ring and the sprigs reach beyond the box.
 */
export const TILE = { w: 190, h: 250, imgW: 340, imgH: 400 };

const SCALE = 3;          // device pixels per canvas px in the image
const TEX = 4;            // texture pixels per canvas px on the plate
const cache = new Map();  // key -> data URL
const pending = new Set(); // promises of renders in flight (the export waits for them)
let chain = Promise.resolve();
let stage = null;         // { THREE, renderer, scene, camera, plateMaterial } built once, reused
let broken = false;       // three.js or WebGL failed once: do not try again

const keyOf = (p) => `${p.month} ${p.year}|${p.dd}|${p.weekdayLong}`;

/** The finished image for these date parts, or null when it is not ready (yet, or ever). */
export function calendarUrl(parts) {
  return cache.get(keyOf(parts)) || null;
}

/** Resolves when every 3D render that is currently in flight is done. */
export function calendarReady() {
  return Promise.allSettled([...pending]);
}

/**
 * Render the calendar for these date parts. Resolves to a PNG data URL, or null when three.js / WebGL is missing.
 * @param {{month: string, year: string, dd: string, weekdayLong: string}} parts
 * @returns {Promise<string|null>}
 */
export function loadCalendar3d(parts) {
  const key = keyOf(parts);
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (broken) return Promise.resolve(null);
  const job = chain.then(() => renderOne(parts, key)).catch(() => null);
  chain = job;
  pending.add(job);
  job.finally(() => pending.delete(job));
  return job;
}

async function renderOne(parts, key) {
  if (cache.has(key)) return cache.get(key);
  if (!stage) stage = await buildStage();
  if (!stage) { broken = true; return null; }
  await loadFonts();
  const { THREE, renderer, scene, camera, plateMaterial } = stage;
  const old = plateMaterial.map;
  plateMaterial.map = plateMaterial.emissiveMap = plateTexture(THREE, parts);
  plateMaterial.needsUpdate = true;
  old?.dispose();
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  cache.set(key, url);
  return url;
}

function loadFonts() {
  if (!document.fonts?.load) return Promise.resolve();
  return Promise.all([
    document.fonts.load('800 25px "Unbounded"'),
    document.fonts.load('900 100px "Unbounded"'),
  ]).catch(() => {});
}

// ------------------------------------------------------------------------------------------------ the outline

const LEAN = 9;           // the S-curve that keeps the blob from being symmetric
const blobShift = (u) => LEAN * Math.sin(Math.PI * u);
const blobHalf = (W, waist, u) => (W / 2) * (waist + (1 - waist) * u * u) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 5)), 0.34);

/**
 * Points of the melted-hourglass outline, centred on the origin (y up): wide soft top and bottom, a pinched waist,
 * no corner anywhere. u runs from the top (1) to the bottom (-1); points are denser near the ends.
 */
function blobPoints(W, H, waist, n = 180) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const u = Math.cos(Math.PI * i / n); pts.push([blobHalf(W, waist, u) + blobShift(u), u * H / 2]); }
  for (let i = n - 1; i >= 1; i--) { const u = Math.cos(Math.PI * i / n); pts.push([-blobHalf(W, waist, u) + blobShift(u), u * H / 2]); }
  return pts;
}

/** The plate's outline size; its texture covers it plus the S-curve's sideways shift. */
const PLATE = { w: 248, h: 254 };
const TEXW = PLATE.w + 2 * LEAN;

function toVectors(THREE, pts) {
  return pts.map(([x, y]) => new THREE.Vector2(x, y));
}

function seeded(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

// ---------------------------------------------------------------------------------------------------- the scene

async function buildStage() {
  let THREE; let RoomEnvironment = null;
  try {
    THREE = await import('three');
  } catch {
    return null;
  }
  try {
    ({ RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js'));
  } catch { /* the lights below still work without the environment map */ }

  const W = TILE.imgW; const H = TILE.imgH;
  let renderer;
  try {
    const canvas = document.createElement('canvas');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(W * SCALE, H * SCALE, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  if (RoomEnvironment) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
  }
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const key = new THREE.DirectionalLight(0xfff6e6, 1.8);          // soft key from the upper left
  key.position.set(-300, 420, 520);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ff3ff, 0.9);
  rim.position.set(380, -140, 200);
  scene.add(rim);

  // one pixel of the camera = one canvas px at the object's centre
  const fov = 22;
  const camera = new THREE.PerspectiveCamera(fov, W / H, 10, 4000);
  camera.position.set(0, 0, (H / 2) / Math.tan((fov / 2) * Math.PI / 180));

  // a slight three-quarter view, so the thickness of the frame and the ring show
  const group = new THREE.Group();
  group.rotation.set(0.1, -0.3, 0.03);
  scene.add(group);

  // ---- glass / resin frame: the outline with a hole, extruded and bevelled hard so it reads as thick and round
  const b = 8;   // bevelSize grows the outline outward and shrinks the hole, so draw both b smaller / larger
  const outer = new THREE.Shape(toVectors(THREE, blobPoints(284 - 2 * b, 290 - 2 * b, 0.68)));
  outer.holes.push(new THREE.Path(toVectors(THREE, blobPoints(240 + 2 * b, 246 + 2 * b, 0.66))));
  const frameGeo = new THREE.ExtrudeGeometry(outer, {
    depth: 34, bevelEnabled: true, bevelThickness: 10, bevelSize: b, bevelSegments: 8, curveSegments: 12,
  });
  frameGeo.translate(0, 0, -17);
  group.add(new THREE.Mesh(frameGeo, new THREE.MeshPhysicalMaterial({
    color: 0xa6efdf, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05,
    transmission: 0.62, thickness: 18, ior: 1.45, attenuationColor: 0x66d9c0, attenuationDistance: 90,
    transparent: true,
  })));

  // micro air bubbles trapped in the lower half of the frame
  const bubbleMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.85 });
  const rnd = seeded(7);
  for (let i = 0; i < 26; i++) {
    const u = -0.25 - rnd() * 0.72;
    const side = rnd() < 0.5 ? -1 : 1;
    const half = blobHalf(284 - 22, 0.68, u);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.9 + rnd() * 1.9, 10, 8), bubbleMat);
    m.position.set(side * half * (0.97 + rnd() * 0.05) + blobShift(u), u * 145, (rnd() - 0.5) * 22);
    group.add(m);
  }

  // ---- matte plate, set into the frame (its edge hides behind the frame, so it reads as inset)
  const plateGeo = new THREE.ExtrudeGeometry(new THREE.Shape(toVectors(THREE, blobPoints(PLATE.w, PLATE.h, 0.66))), {
    depth: 12, bevelEnabled: true, bevelThickness: 2, bevelSize: 2, bevelSegments: 3, curveSegments: 12,
  });
  plateGeo.translate(0, 0, -10);
  const plateMaterial = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0.42 });
  const plateSide = new THREE.MeshStandardMaterial({ color: 0x1b8f78, roughness: 0.9 });
  group.add(new THREE.Mesh(plateGeo, [plateMaterial, plateSide]));

  // ---- gel droplet stuck on the plate, lower right
  const drop = new THREE.Mesh(
    new THREE.SphereGeometry(12, 32, 24),
    new THREE.MeshPhysicalMaterial({ color: 0xc8fff1, roughness: 0, transmission: 1, thickness: 10, ior: 1.4, clearcoat: 1, transparent: true }),
  );
  drop.scale.set(1.05, 0.85, 0.55);
  drop.position.set(72, -92, 10);
  group.add(drop);

  // ---- twisted champagne-gold ring, upper right: two strands wound around each other
  const gold = new THREE.MeshStandardMaterial({ color: 0xe9cf93, metalness: 1, roughness: 0.28 });
  const ring = new THREE.Group();
  for (const phase of [0, Math.PI]) {
    ring.add(new THREE.Mesh(new THREE.TubeGeometry(ropeCurve(THREE, 17, 2.7, 16, phase), 360, 2.1, 10, true), gold));
  }
  ring.position.set(112, 128, 4);
  group.add(ring);

  // ---- two botanical sprigs (leaves and a few berries) sticking out of the waist
  const clay = new THREE.MeshStandardMaterial({ color: 0x4fbf8f, roughness: 0.85 });
  const berry = new THREE.MeshStandardMaterial({ color: 0xf5c9a6, roughness: 0.7 });
  group.add(sprig(THREE, 1, clay, berry), sprig(THREE, -1, clay, berry));

  // ---- a soft contact shadow behind everything
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(W, H),
    new THREE.MeshBasicMaterial({ map: shadowTexture(THREE), transparent: true, depthWrite: false }),
  );
  shadow.position.set(12, -16, -90);
  scene.add(shadow);

  return { THREE, renderer, scene, camera, plateMaterial };
}

/** A closed curve winding like one strand of a rope around a ring (two strands, half a turn apart, make the rope). */
function ropeCurve(THREE, radius, amp, twists, phase) {
  const curve = new THREE.Curve();
  curve.getPoint = (t, target = new THREE.Vector3()) => {
    const a = Math.PI * 2 * t;
    const k = twists * a + phase;
    const r = radius + amp * Math.cos(k);
    return target.set(r * Math.cos(a), r * Math.sin(a), amp * Math.sin(k));
  };
  return curve;
}

/** One sprig: a thin stem leaving the waist upward and outward, leaves along it and berries at its base. */
function sprig(THREE, side, clay, berry) {
  const g = new THREE.Group();
  const angle = 0.55;                                  // radians above horizontal
  const dir = new THREE.Vector3(side * Math.cos(angle), Math.sin(angle), 0);
  const len = 44;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, len, 8), clay);
  stem.position.copy(dir).multiplyScalar(len / 2);
  stem.rotation.z = Math.atan2(dir.y, dir.x) - Math.PI / 2;
  g.add(stem);
  for (const [t, s] of [[0.5, 1], [0.78, 1.1], [1.0, 0.9]]) {
    for (const flip of [1, -1]) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), clay);
      leaf.scale.set(9.5 * s, 3.4 * s, 1.3);
      const at = dir.clone().multiplyScalar(len * t);
      const lean = Math.atan2(dir.y, dir.x) + flip * 0.75 * side;
      leaf.position.set(at.x + Math.cos(lean) * 8 * s, at.y + Math.sin(lean) * 8 * s, 0);
      leaf.rotation.z = lean;
      g.add(leaf);
    }
  }
  for (const [dx, dy] of [[0, 0], [side * 5, -3], [side * 2, -7]]) {
    const bry = new THREE.Mesh(new THREE.SphereGeometry(3.1, 14, 12), berry);
    bry.position.set(dx, dy, 1);
    g.add(bry);
  }
  g.position.set(side * 110, -4, -8);
  return g;
}

function shadowTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.round(512 * TILE.imgH / TILE.imgW);
  const g = c.getContext('2d');
  const k = c.width / TILE.imgW;
  g.filter = `blur(${15 * k}px)`;
  g.fillStyle = 'rgba(6, 40, 33, .55)';
  g.beginPath();
  blobPoints(264, 270, 0.68, 90).forEach(([x, y], i) => {
    const px = (TILE.imgW / 2 + x) * k; const py = (TILE.imgH / 2 - y) * k;
    if (i) g.lineTo(px, py); else g.moveTo(px, py);
  });
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------------------------- the plate texture

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const FONT = '"Unbounded", "Bricolage", "Inter", sans-serif';
const CREAM = '#FFF1CF';

/**
 * The plate's face. Texture x/y are the plate's own coordinates (origin top left of a TEXW x PLATE.h box), so each
 * text is placed with the same S-curve shift the outline has at that height.
 */
function plateTexture(THREE, parts) {
  const c = document.createElement('canvas');
  c.width = TEXW * TEX; c.height = PLATE.h * TEX;
  const g = c.getContext('2d');
  g.scale(TEX, TEX);
  const cx = TEXW / 2; const h = PLATE.h;
  const atX = (yc) => cx + blobShift((h / 2 - yc) / (h / 2));   // centre of the plate at that row

  // aqua-mint top fading down
  const top = g.createLinearGradient(0, 0, 0, h * 0.62);
  top.addColorStop(0, '#46C6AA'); top.addColorStop(0.55, '#8EE6CF'); top.addColorStop(1, '#B6F0DE');
  g.fillStyle = top;
  g.fillRect(0, 0, TEXW, h);

  // wavy colour blocking along the bottom: medium teal, pale mint at the left, deep teal at the right
  const wave = (y0, amp, len, phase) => {
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= TEXW; x += 4) g.lineTo(x, y0 + amp * Math.sin(x / len + phase));
    g.lineTo(TEXW, h);
    g.closePath();
  };
  // a region on one side of a wavy, roughly vertical line (used to cut the colour blocks)
  const wavyEdge = (x0, phase, leftSide) => {
    g.beginPath();
    g.moveTo(leftSide ? 0 : TEXW, 0);
    for (let y = 0; y <= h; y += 4) g.lineTo(x0 + 9 * Math.sin(y / 13 + phase), y);
    g.lineTo(leftSide ? 0 : TEXW, h);
    g.closePath();
  };
  g.fillStyle = '#35BB9C'; wave(158, 7, 19, 0.4); g.fill();
  g.fillStyle = '#C4F4E2'; wave(196, 6, 14, 2.1);
  g.save(); g.clip(); wavyEdge(TEXW * 0.46, 0.6, true); g.fill(); g.restore();
  g.fillStyle = '#0F6B5B'; wave(206, 6, 16, 4.0);
  g.save(); g.clip(); wavyEdge(TEXW * 0.58, 2.4, false); g.fill(); g.restore();

  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // month and year: cream, with a thin dark shadow so it holds on the light aqua
  g.font = `800 24px ${FONT}`;
  g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = '#0B5A4B';
  g.strokeText(`${parts.month} ${parts.year}`, atX(44), 44, 190);
  g.fillStyle = CREAM;
  g.fillText(`${parts.month} ${parts.year}`, atX(44), 44, 190);

  // the day: inflated look = soft shadow, a stack of dark-teal steps for the thickness, then a cream face with a rim light
  g.font = `900 88px ${FONT}`;
  const nx = atX(118); const ny = 112;
  g.save();
  g.shadowColor = 'rgba(4, 46, 38, .5)'; g.shadowBlur = 16; g.shadowOffsetX = 6; g.shadowOffsetY = 10;
  g.fillStyle = '#0C5A4C';
  g.fillText(parts.dd, nx + 8, ny + 9, 120);
  g.restore();
  for (let k = 9; k >= 1; k--) { g.fillStyle = k > 5 ? '#0C5A4C' : '#157A66'; g.fillText(parts.dd, nx + k * 0.9, ny + k * 0.95, 120); }
  const face = g.createLinearGradient(0, ny - 36, 0, ny + 36);
  face.addColorStop(0, '#FFFBEA'); face.addColorStop(1, '#FFE3A8');
  g.fillStyle = face;
  g.fillText(parts.dd, nx, ny, 120);
  g.strokeStyle = 'rgba(255, 255, 255, .7)'; g.lineWidth = 1.4;
  g.strokeText(parts.dd, nx - 0.8, ny - 1, 120);

  // weekday pill: deep forest teal, raised (a shadow under it, a light edge on top)
  g.font = `800 20px ${FONT}`;
  const tw = Math.min(g.measureText(parts.weekdayLong).width, 130);
  const pw = tw + 38; const ph = 32; const px = atX(207) - pw / 2; const py = 207 - ph / 2;
  g.save();
  g.shadowColor = 'rgba(2, 30, 25, .55)'; g.shadowBlur = 6; g.shadowOffsetY = 4;
  g.fillStyle = '#083A31';
  roundRect(g, px, py, pw, ph, ph / 2); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(190, 255, 235, .45)'; g.lineWidth = 1.2;
  roundRect(g, px + 0.6, py + 0.6, pw - 1.2, ph - 1.2, ph / 2); g.stroke();
  g.fillStyle = CREAM;
  g.fillText(parts.weekdayLong, atX(207), 207 + 1, 130);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.repeat.set(1 / TEXW, 1 / h);
  tex.offset.set(0.5, 0.5);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}
