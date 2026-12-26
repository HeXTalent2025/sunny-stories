// COLOUR CONTINUITY (Jeff, 26 Dec 2026): the places come from photos with very different colour, so after the
// places are drawn, every picture in the episode is pulled onto one shared palette. Done in code, not by the image
// model (which redraws things): shapes and edges stay exactly as drawn, only colours move.
//
//   1. each place's main colours (k-means in OKLab on a sample of its pixels)
//   2. one episode palette from all of them (weighted k-means), or, after episode 1, the season's palette
//      (episode 1's, saved on it) blended with this episode's own, so the whole season matches
//   3. each picture's colours move towards their nearest palette colour: close matches (two skies, two greens)
//      almost all the way, colours that are this place's own (a red roof, red desert) only a little
//   4. every pixel moves by a soft blend of its nearby colours' moves, so gradients and soft edges stay smooth
//
// Run in a sandbox: SITE, ADMIN_KEY, N, FFMPEG (needs @vercel/blob). DRY=1 writes the new pictures to OUT_DIR only.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const SITE = process.env.SITE || 'https://www.sunnystories.co', KEY = process.env.ADMIN_KEY, N = Number(process.env.N || 1);
const FF = process.env.FFMPEG || 'ffmpeg', OUT = process.env.OUT_DIR || '/tmp/continuity';
const H = { 'x-admin-key': KEY, 'Content-Type': 'application/json' };
const post = async (b) => { const r = await fetch(`${SITE}/api/episode`, { method: 'POST', headers: H, body: JSON.stringify({ n: N, ...b }) }); const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || r.status); return j; };
const get = async (n) => (await fetch(`${SITE}/api/episode?n=${n}`, { headers: H })).json();
mkdirSync(OUT, { recursive: true });

// ---- OKLab ----
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function toLab(r, g, b) {
  r = lin(r / 255); g = lin(g / 255); b = lin(b / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function toRgb(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const c = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return c.map((v) => Math.max(0, Math.min(255, Math.round(gam(Math.max(0, Math.min(1, v))) * 255))));
}
const d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

// weighted k-means, seeded by k-means++ on the weights (deterministic: a fixed-seed random)
function kmeans(pts, w, k, iters = 18) {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const C = [pts[w.indexOf(Math.max(...w))].slice()];
  while (C.length < Math.min(k, pts.length)) {
    const ds = pts.map((p, i) => w[i] * Math.min(...C.map((c) => d2(p, c))));
    let t = rnd() * ds.reduce((a, b) => a + b, 0), i = 0;
    while (t > ds[i] && i < ds.length - 1) t -= ds[i++];
    C.push(pts[i].slice());
  }
  let asg = new Array(pts.length).fill(0);
  for (let it = 0; it < iters; it++) {
    asg = pts.map((p) => { let bi = 0, bd = Infinity; C.forEach((c, j) => { const d = d2(p, c); if (d < bd) { bd = d; bi = j; } }); return bi; });
    const sum = C.map(() => [0, 0, 0, 0]);
    pts.forEach((p, i) => { const s = sum[asg[i]]; s[0] += p[0] * w[i]; s[1] += p[1] * w[i]; s[2] += p[2] * w[i]; s[3] += w[i]; });
    sum.forEach((s, j) => { if (s[3]) C[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  const share = C.map(() => 0); asg.forEach((j, i) => { share[j] += w[i]; });
  return { C, share };
}

function decode(file) {
  const probe = execFileSync(FF.replace(/ffmpeg$/, 'ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim().split(',').map(Number);
  const [W, Hh] = probe;
  const raw = execFileSync(FF, ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
  return { W, H: Hh, raw };
}

// THE SKY MAP (Jeff, 26 Dec 2026: movement in the sky, clouds that never cross a tree or building): a 64 × 36 grid of
// the picture, '1' where it is open sky: grown from the top edge through sky-coloured cells (blue, or the near-white of
// a pale sky) that change gently from their neighbours. The renderer only shows clouds and gulls on it.
function skyMap(img) {
  const GW = 64, GH = 36, cell = [];
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = Math.floor(gy * img.H / GH); y < Math.floor((gy + 1) * img.H / GH); y += 3) for (let x = Math.floor(gx * img.W / GW); x < Math.floor((gx + 1) * img.W / GW); x += 3) { const i = (y * img.W + x) * 3; r += img.raw[i]; g += img.raw[i + 1]; b += img.raw[i + 2]; n++; }
    cell.push(toLab(r / n, g / n, b / n));
  }
  // properly blue (a distant blue-grey headland is not), or the near-white of a pale sky
  const skyish = (c) => (c[2] < -0.035 && c[0] > 0.6 && c[1] < 0.01) || (c[0] > 0.93 && Math.hypot(c[1], c[2]) < 0.025);
  const sky = new Uint8Array(GW * GH), q = [];
  for (let gx = 0; gx < GW; gx++) if (skyish(cell[gx])) { sky[gx] = 1; q.push(gx); }
  while (q.length) { const i = q.pop(), x = i % GW, y = (i / GW) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, j = ny * GW + nx;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || sky[j] || !skyish(cell[j]) || Math.sqrt(d2(cell[i], cell[j])) > 0.028) continue; sky[j] = 1; q.push(j); } }
  return { w: GW, h: GH, rows: Array.from({ length: GH }, (_, y) => Array.from(sky.slice(y * GW, (y + 1) * GW)).join('')) };
}
const ep = await get(N);
const ids = ep.script.scenes.map((s) => s.id).filter((id) => ep.images?.[id]?.bg);
const groups = new Map(); // one picture can serve several scenes
for (const id of ids) { const u = ep.images[id].preContinuity || ep.images[id].bg; if (!groups.has(u)) groups.set(u, []); groups.get(u).push(id); }
console.log('places', [...groups.values()].map((g) => g.join('+')).join('  '));

if (process.env.SKY_ONLY) {
  const seen = new Map();
  for (const id of ids) { const u = ep.images[id].bg; if (!seen.has(u)) seen.set(u, []); seen.get(u).push(id); }
  for (const [u, scenes] of seen) { const f = `${OUT}/${scenes[0]}-cur.jpg`; writeFileSync(f, Buffer.from(await (await fetch(u)).arrayBuffer()));
    const sky = skyMap(decode(f)); await post({ action: 'setSky', scenes, sky });
    console.log('sky', scenes.join('+'), Math.round(100 * sky.rows.join('').split('').filter((c) => c === '1').length / (sky.w * sky.h)) + '% sky'); }
  console.log('SKYDONE'); process.exit(0);
}
// 1. each place's colours
const places = [];
for (const [url, scenes] of groups) {
  const f = `${OUT}/${scenes[0]}-in.jpg`;
  writeFileSync(f, Buffer.from(await (await fetch(url)).arrayBuffer()));
  const img = decode(f), pts = [], w = [];
  for (let y = 0; y < img.H; y += 6) for (let x = 0; x < img.W; x += 6) { const i = (y * img.W + x) * 3; pts.push(toLab(img.raw[i], img.raw[i + 1], img.raw[i + 2])); w.push(1); }
  const km = kmeans(pts, w, 10);
  places.push({ url, scenes, img, file: f, C: km.C, share: km.share.map((s) => s / pts.length) });
}

// 2. the palette: this episode's colours, pulled towards the season's (episode 1's) when there is one
const pool = places.flatMap((p) => p.C), pw = places.flatMap((p) => p.share);
let palette = kmeans(pool, pw, 9).C;
const season = N > 1 ? (await get(1)).palette : null;
if (season?.length) palette = palette.map((c) => { let best = season[0]; for (const s of season) if (d2(c, s) < d2(c, best)) best = s; return Math.sqrt(d2(c, best)) < 0.12 ? c.map((v, k) => v * 0.3 + best[k] * 0.7) : c; });

// 3 + 4. move each picture's colours, pixel by pixel
const pull = (d) => (d < 0.1 ? 0.9 : d > 0.26 ? 0.2 : 0.9 - ((d - 0.1) / 0.16) * 0.7);
const SIG = 0.075 ** 2, RESID = 0.45;
// one overall correction per picture (per channel: scale and shift, fitted to where its colours want to go), so a
// picture's colours keep their contrast with each other (a wall stays apart from the path beside it); then a
// smaller nudge per colour on top for what the overall correction can't reach
function fit(xs, ys, ws) {
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  xs.forEach((x, i) => { const w = ws[i]; sw += w; sx += w * x; sy += w * ys[i]; sxx += w * x * x; sxy += w * x * ys[i]; });
  const den = sw * sxx - sx * sx, a = den > 1e-9 ? Math.max(0.85, Math.min(1.15, (sw * sxy - sx * sy) / den)) : 1;
  return [a, (sy - a * sx) / sw];
}
for (const p of places) {
  const want = p.C.map((c) => { let best = palette[0]; for (const q of palette) if (d2(c, q) < d2(c, best)) best = q; const s = pull(Math.sqrt(d2(c, best))); return { t: c.map((v, k) => v + (best[k] - v) * s), w: s }; });
  const ab = [0, 1, 2].map((k) => fit(p.C.map((c) => c[k]), want.map((x) => x.t[k]), p.share.map((sh, j) => sh * want[j].w)));
  const glob = (c) => c.map((v, k) => ab[k][0] * v + ab[k][1]);
  const moves = p.C.map((c, j) => { const g = glob(c); return [0, 1, 2].map((k) => g[k] - c[k] + (want[j].t[k] - g[k]) * RESID); });
  const { W, H: Hh, raw } = p.img, out = Buffer.alloc(raw.length);
  for (let i = 0; i < raw.length; i += 3) {
    const lab = toLab(raw[i], raw[i + 1], raw[i + 2]);
    // the overall correction applies to the pixel itself; the nudges blend from the colours near it
    const g = glob(lab);
    let ws = 0, m0 = 0, m1 = 0, m2 = 0;
    for (let j = 0; j < p.C.length; j++) { const wt = Math.exp(-d2(lab, p.C[j]) / SIG) + 1e-9, gc = glob(p.C[j]); ws += wt; m0 += (moves[j][0] - (gc[0] - p.C[j][0])) * wt; m1 += (moves[j][1] - (gc[1] - p.C[j][1])) * wt; m2 += (moves[j][2] - (gc[2] - p.C[j][2])) * wt; }
    const rgb = toRgb(g[0] + m0 / ws, g[1] + m1 / ws, g[2] + m2 / ws);
    out[i] = rgb[0]; out[i + 1] = rgb[1]; out[i + 2] = rgb[2];
  }
  const f = `${OUT}/${p.scenes[0]}-matched.jpg`;
  execFileSync(FF, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${Hh}`, '-i', '-', '-q:v', '2', f], { input: out });
  p.out = f; p.sky = skyMap({ W, H: Hh, raw: out });
  console.log('matched', p.scenes.join('+'), 'moves', moves.map((m) => Math.hypot(...m).toFixed(3)).join(' '));
}
if (process.env.DRY) { console.log('DRY: pictures in', OUT); process.exit(0); }

const { put } = await import('@vercel/blob');
const { readFileSync } = await import('node:fs');
for (const p of places) {
  const name = `bg-${p.scenes[0]}-matched-${Date.now().toString(36)}.jpg`;
  const { token } = await post({ action: 'uploadToken', name });
  const r = await put(`episodes/${N}/${name}`, readFileSync(p.out), { access: 'public', token, contentType: 'image/jpeg', addRandomSuffix: false });
  await post({ action: 'setPlace', scenes: p.scenes, bg: r.url, from: p.url, sky: p.sky });
}
await post({ action: 'setPalette', palette: palette.map((c) => c.map((v) => +v.toFixed(4))) });
console.log('CONTINUITYDONE');
