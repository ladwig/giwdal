// Shared pipeline: a scene paints a tiny float RGB image into img -> dither + posterise -> dots or glyphs -> haze.
// A scene page defines LOOP (seconds) and scene(t), then calls run(scene).
// Click toggles dots/glyphs. URL params: ?t=3.5 freezes time, ?mode=glyphs picks the style, ?speed=4 fast-forwards.
const W = 120, H = 160, CELL = 8, TAU = Math.PI * 2;
const img = new Float32Array(W * H * 3);

// ---------- helpers ----------
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };
const hash = (x, y) => {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = smooth(x - xi), fy = smooth(y - yi);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fbm = (x, y) => noise(x, y) * .6 + noise(x * 2.1 + 7, y * 2.1 + 3) * .3 + noise(x * 4.3 + 1, y * 4.3 + 9) * .1;
// sideways drift that loops seamlessly: crossfade the field with itself one LOOP earlier
const drift = (fn, x, y, speed, t) => {
  const k = t / LOOP;
  return fn(x + speed * t, y) * (1 - k) + fn(x + speed * (t - LOOP), y) * k;
};

// ---------- post + draw ----------
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16 - .5);
const LEVELS = 8; // ponytail: per-channel posterise; swap for a nearest-colour palette LUT if you want a strict palette
const RAMP = ' .:-=+*#%@';
const canvas = document.getElementById('c'), ctx = canvas.getContext('2d');
canvas.width = W * CELL; canvas.height = H * CELL;
const small = Object.assign(document.createElement('canvas'), { width: W, height: H });
const sctx = small.getContext('2d'), id = sctx.createImageData(W, H);
const dots = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
{
  const d = dots.getContext('2d');
  d.fillRect(0, 0, dots.width, dots.height); d.fillStyle = '#fff';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { d.beginPath(); d.arc((x + .5) * CELL, (y + .5) * CELL, CELL * .47, 0, TAU); d.fill(); }
}

const params = new URLSearchParams(location.search);
let mode = params.get('mode') || 'dots';
canvas.onclick = () => mode = mode === 'dots' ? 'glyphs' : 'dots';

function draw() {
  const px = id.data;
  for (let y = 0, p = 0, q = 0; y < H; y++) for (let x = 0; x < W; x++, q += 4) {
    const b = BAYER[(y & 3) * 4 + (x & 3)];
    for (let ch = 0; ch < 3; ch++, p++) { // quantise in sqrt space so the darks keep some steps
      const l = clamp(Math.floor(Math.sqrt(clamp(img[p])) * (LEVELS - 1) + b + .5) / (LEVELS - 1));
      px[q + ch] = l * l * 255;
    }
    px[q + 3] = 255;
  }
  sctx.putImageData(id, 0, 0);
  const cw = canvas.width, chh = canvas.height;
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = false;
  if (mode === 'dots') {
    ctx.drawImage(small, 0, 0, cw, chh);
    ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(dots, 0, 0);
  } else {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cw, chh);
    ctx.globalAlpha = .3; ctx.drawImage(small, 0, 0, cw, chh); ctx.globalAlpha = 1;
    ctx.font = `${CELL + 2}px ui-monospace, Menlo, monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let y = 0, q = 0; y < H; y++) for (let x = 0; x < W; x++, q += 4) {
      const r = px[q], g = px[q + 1], b = px[q + 2];
      const ch = RAMP[Math.min(RAMP.length - 1, Math.floor(Math.sqrt((r * .3 + g * .59 + b * .11) / 255) * RAMP.length))];
      if (ch === ' ') continue;
      ctx.fillStyle = `rgb(${r * 1.6},${g * 1.6},${b * 1.6})`;
      ctx.fillText(ch, (x + .5) * CELL, (y + .5) * CELL);
    }
  }
  // soft haze: a bilinear-upscaled copy screened over the cells
  ctx.globalCompositeOperation = 'screen'; ctx.imageSmoothingEnabled = true; ctx.globalAlpha = .3;
  ctx.drawImage(small, 0, 0, cw, chh);
}

function run(scene) {
  console.assert(Math.abs(drift(fbm, 3.3, 1.7, .05, 0) - drift(fbm, 3.3, 1.7, .05, LOOP)) < 1e-9, 'loop seam');
  const fixed = params.has('t') ? +params.get('t') : null, speed = +params.get('speed') || 1;
  let last = -1e9;
  (function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 33) return; // ~30 fps
    last = now;
    scene(fixed ?? (now / 1000 * speed) % LOOP);
    draw();
  })(0);
}
