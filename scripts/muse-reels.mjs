// SIX JOURNEY REELS (Muse's brief, 26 Dec 2026: fresh creatives before the journey reel tires; Jeff approves each one
// before anything is scheduled or used in ads). 1080 × 1920, made for the phone, drawn by code from the show's own
// cut-paper cast, map, stamp and sounds. Generic places only; Mooloolaba is the only place named; no prices, no "free",
// no bait. Text is burned in (most people scroll with the sound off) and kept clear of Instagram's buttons and caption.
//   REEL=stamp      the passport page: the stamp slams down on MOOLOOLABA, 51 empty circles wait (loops)
//   REEL=gran       Gran to camera, to the grown-ups: "Every Monday, I'll take them somewhere real."
//   REEL=countdown  grey Australia, one pin drops, "51 Mondays to go"
//   REEL=chorus     the song's chorus from the first second, the 52 dots lighting round the loop on the beat
//   REEL=monday     Monday morning: breakfast, a tablet, Gran's van door opens, "Monday sorted"
//   REEL=postcard   a postcard from Gran flips over: "Wish you were here. Next stop: Monday."
// SITE=… ADMIN_KEY=… FFMPEG=… REEL=stamp node scripts/muse-reels.mjs out.mp4   (COVER=out.png draws the cover; STILLS=1,3)
// GRAN_VOICE=<url> reuses a recording for REEL=gran (else it is made with Gran's season voice through /api/voice-lab).
import { Resvg } from '@resvg/resvg-js';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from './puppets.mjs';
import { fxWav } from './sound.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { SITE = 'https://www.sunnystories.co', ADMIN_KEY, FFMPEG = 'ffmpeg', COVER, REEL = 'stamp' } = process.env;
const out = process.argv[2] || `/tmp/muse-${REEL}.mp4`;
const W = 1080, H = 1920, FPS = 25;
const T = `/tmp/muse-${REEL}`; mkdirSync(T, { recursive: true });
const M = JSON.parse(readFileSync(join(here, 'segments-map.json'), 'utf8'));
const fonts = ['fraunces-700.ttf', 'patrick-hand-400.ttf', 'plus-jakarta-sans-600.ttf'].flatMap((f) => [join(here, '../content/fonts', f), join(here, f)]).filter(existsSync);
const E = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const pop = (a, t, d = 0.4) => { const k = clamp((t - a) / d); return k === 0 ? 0 : 1 + Math.sin(k * Math.PI * 1.5) * 0.16 * (1 - k) - (1 - k) * (1 - k) * 0.9; };
const blink = (seed, t) => ((t + seed) % 3.7) < 0.13 ? 1 : 0;
const REL = { gran: 1, ruby: 0.37 / 0.46, sam: 0.30 / 0.46 };
const C = { deep: '#306ca4', ocean: '#38a2c2', bright: '#40dbe1', terra: '#d86e59', ink: '#1a2e3a', soft: '#4a6070', paper: '#fffdf6', edge: '#ddd3bd', sand: '#eadfc8', mist: '#eef6fa' };
const H_ = { 'x-admin-key': ADMIN_KEY, 'Content-Type': 'application/json' };
const ep = await (await fetch(`${SITE}/api/episode?n=1`, { headers: { 'x-admin-key': ADMIN_KEY } })).json();
const get = (u, f) => { if (!u) return null; if (existsSync(f)) return f; execFileSync('curl', ['-sfL', u, '-o', f]); return f; };
const dur = (f) => Number(execFileSync(FFMPEG.replace(/ffmpeg$/, 'ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim());

// ---- the places, upright: the season's own painted places (generic beach and park; never named on screen)
const bgImg = (id) => {
  const img = ep.images?.[id] || {}, f = get(img.tall?.bg || img.bg, `${T}/bg-${id}.jpg`), o = `${T}/bgt-${id}.jpg`;
  if (f && !existsSync(o)) execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', f, '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-q:v', '2', o]);
  return f ? `data:image/jpeg;base64,${readFileSync(o).toString('base64')}` : null;
};
const place = (href, t, from = 0, len = 10, drift = 0.05) => {
  const z = 1 + drift * clamp((t - from) / len);
  return href ? `<g transform="translate(${W / 2} ${H / 2}) scale(${z}) translate(${-W / 2} ${-H / 2})"><image href="${href}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/></g>` : `<rect width="${W}" height="${H}" fill="#bfe3ee"/>`;
};

// ---- shared pieces
// a sheet of warm paper with a faint grain of fibres, the ground every reel sits on
const paperGround = (fill = C.paper) => `<rect width="${W}" height="${H}" fill="${fill}"/>` + Array.from({ length: 70 }, (_, i) => {
  const r = (k) => { const x = Math.sin(i * 91.7 + k * 17.3) * 43758.5; return x - Math.floor(x); };
  return `<path d="M${(r(1) * W).toFixed(0)} ${(r(2) * H).toFixed(0)} q${(r(3) * 40 - 20).toFixed(0)} ${(r(4) * 10 - 5).toFixed(0)} ${(r(5) * 60 + 20).toFixed(0)} ${(r(6) * 6 - 3).toFixed(0)}" stroke="#d9cdb2" stroke-width="1.4" fill="none" opacity="0.35"/>`;
}).join('');
const card = (x, y, w, h, rot = 0, fill = C.paper, stroke = C.edge) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="${-w / 2 + 12}" y="${-h / 2 + 14}" width="${w}" height="${h}" rx="30" fill="#2a1d10" opacity="0.16"/><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="30" fill="${fill}" stroke="${stroke}" stroke-width="4"/></g>`;
const pill = (text, cx, cy, { size = 52, bg = C.paper, ink = C.ink, family = 'Patrick Hand', stroke = C.edge, op = 1 } = {}) => {
  const w = Math.min(W - 80, Math.max(220, text.length * size * (family.startsWith('Plus') ? 0.58 : 0.5) + 100)), h = size * 1.65;
  return `<g opacity="${op}"><rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${bg}"${stroke ? ` stroke="${stroke}" stroke-width="3"` : ''}/><text x="${cx}" y="${cy + size * 0.34}" text-anchor="middle" font-family="${family}" font-size="${size}" fill="${ink}">${E(text)}</text></g>`;
};
// the paper wipe between two parts: a torn strip of card sweeps across
function wipe(t, a, colour = C.terra, len = 0.42) {
  const k = (t - a) / len; if (k <= 0 || k >= 1) return '';
  const x = -W * 0.4 + k * W * 1.8, tear = (o) => Array.from({ length: 25 }, (_, i) => `${(x + o + Math.sin(i * 2.3) * 18).toFixed(0)},${(i * H / 24).toFixed(0)}`).join(' ');
  return `<polygon points="${tear(-W * 0.55)} ${tear(0).split(' ').reverse().join(' ')}" fill="${colour}"/><polygon points="${tear(-W * 0.55 - 26)} ${tear(-W * 0.55).split(' ').reverse().join(' ')}" fill="${C.paper}"/>`;
}
// the passport stamp, as on the site and in the episode
function stampMark(n = 1, name = 'MOOLOOLABA', state = 'QLD', theme = 'coast') {
  const bg = M.stateFill[state], ink = M.stateInk[state];
  return `<circle cx="60" cy="60" r="56" fill="${bg}"/>
    <circle cx="60" cy="60" r="53" fill="none" stroke="${ink}" stroke-width="1.6" stroke-dasharray="2 3"/>
    <circle cx="60" cy="60" r="34" fill="none" stroke="${ink}" stroke-width="1.6"/>
    <path id="ring${n}" d="M60 103 a43 43 0 1 1 0 -86 a43 43 0 1 1 0 86" fill="none"/>
    <text font-family="Fraunces" font-size="9.5" letter-spacing="1.1" fill="${ink}"><textPath href="#ring${n}" startOffset="50%" text-anchor="middle">${E(name)}</textPath></text>
    <g transform="translate(48 38)" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${M.icons[theme] || M.icons.coast}"/></g>
    <text x="60" y="80" text-anchor="middle" font-family="Fraunces" font-size="15" fill="${ink}">${n}</text>`;
}
// the show's sign-off: Gran's Van stamps down, a new place every Monday, where to find it
function signOff(t, a) {
  const land = a + 0.45; if (t < a) return '';
  const drop = ease(a, land, t), hit = t >= land, sq = hit ? 1 - 0.05 * Math.exp(-(t - land) * 12) * Math.cos((t - land) * 38) : 1, sz = (hit ? 1 : 1.6 - 0.6 * drop) * sq;
  let s = `<g transform="translate(${W / 2} 500) rotate(-4) scale(${sz})" opacity="${Math.min(1, drop * 1.5)}">
    <rect x="-410" y="-126" width="820" height="222" rx="30" fill="#2a1d10" opacity="0.16" transform="translate(10 12)"/>
    <rect x="-410" y="-126" width="820" height="222" rx="30" fill="${C.paper}" stroke="${C.terra}" stroke-width="10"/>
    <rect x="-388" y="-104" width="776" height="178" rx="22" fill="none" stroke="${C.terra}" stroke-width="3" stroke-dasharray="10 8"/>
    <text x="0" y="28" text-anchor="middle" font-family="Fraunces" font-size="132" fill="${C.deep}">Gran's Van</text></g>`;
  s += pill('A new place every Monday', W / 2, 720, { size: 58, op: ease(land + 0.25, land + 0.6, t) });
  s += pill('youtube.com/@GransVan', W / 2, 840, { size: 50, bg: C.deep, ink: '#fff', family: 'Plus Jakarta Sans SemiBold', stroke: '', op: ease(land + 0.55, land + 0.9, t) });
  return s;
}
// word-by-word captions: the words pop in as they're said, the one being said in terracotta (two lines at most)
function caption(words, t, y = 360, size = 78) {
  const shown = words.filter((w) => t >= w[0] - 0.05); if (!shown.length) return '';
  const rows = [[]]; let len = 0;
  words.forEach((w) => { if (len && len + w[2].length + 1 > 18) { rows.push([]); len = 0; } rows.at(-1).push(w); len += w[2].length + 1; });
  const lh = size * 1.18, wid = Math.max(...rows.map((r) => r.map((w) => w[2]).join(' ').length)) * size * 0.5 + 100;
  let s = `<g transform="rotate(-1.5 ${W / 2} ${y})"><rect x="${W / 2 - wid / 2 + 10}" y="${y - size - 6}" width="${wid}" height="${rows.length * lh + 52}" rx="32" fill="#2a1d10" opacity="0.15"/>
    <rect x="${W / 2 - wid / 2}" y="${y - size - 18}" width="${wid}" height="${rows.length * lh + 52}" rx="32" fill="${C.paper}" stroke="${C.edge}" stroke-width="3"/>`;
  rows.forEach((r, i) => {
    const txt = r.map((w) => { const on = t >= w[0] - 0.05, now = t >= w[0] - 0.05 && t <= w[1] + 0.05; return `<tspan fill="${now ? C.terra : C.deep}" opacity="${on ? 1 : 0}">${E(w[2])}</tspan>`; }).join(' ');
    s += `<text x="${W / 2}" y="${y + i * lh}" text-anchor="middle" font-family="Fraunces" font-size="${size}" xml:space="preserve">${txt}</text>`;
  });
  return s + '</g>';
}
// the map of Australia (the season's own outline and 52 dots), scaled into a box
const mapG = (x, y, s, { fill = '#d9dee2', stroke = '#9aa6ae', dotsOn = 0, ring = 0.25, pin = -1 } = {}) => {
  let g = `<g transform="translate(${x} ${y}) scale(${s})">` + M.coast.map((d) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${1.6 / s * 2}" stroke-linejoin="round"/>`).join('');
  const loop = M.dots.map((d) => `${d.x},${d.y}`).join(' ');
  g += `<polyline points="${loop} ${M.dots[0].x},${M.dots[0].y}" fill="none" stroke="${C.deep}" stroke-width="${1.2}" stroke-dasharray="3 4" opacity="${ring}"/>`;
  g += M.dots.map((d, i) => { const on = i < dotsOn; return `<circle cx="${d.x}" cy="${d.y}" r="${on ? 4.2 : 2.6}" fill="${on ? M.stateInk[d.state] || C.deep : '#fff'}" stroke="${on ? '#fff' : C.deep}" stroke-width="${on ? 1.2 : 0.9}" opacity="${on ? 1 : 0.55}"/>`; }).join('');
  return g + '</g>';
};
const map = { w: M.w, h: M.h };

// ---- the six reels: each returns { DUR, frame(t), fx [], music {url, from, gain}, voice {file}, cover() }
const R = {};

// 1. THE STAMP (ASMR-ish, loops): a passport page of 52 empty circles; the stamp hovers, slams down on the first, the page
// shivers, then a slow look across the 51 still waiting
R.stamp = () => {
  const DUR = 9.6, land = 2.1, cols = 4, rows = 13, gx = 170, gy = 112, x0 = W / 2 - (cols - 1) * gx / 2, y0 = 640;
  const cell = (i) => ({ x: x0 + (i % cols) * gx, y: y0 + Math.floor(i / cols) * gy });
  function page(t, camY = 0, z = 1) {
    const hit = t >= land, shake = hit ? Math.exp(-(t - land) * 10) * Math.sin((t - land) * 60) * 6 : 0;
    let s = `<g transform="translate(${W / 2} ${H / 2}) scale(${z}) translate(${-W / 2} ${-H / 2 - camY}) translate(0 ${shake})">`;
    s += `<rect x="70" y="330" width="${W - 140}" height="1860" rx="34" fill="#2a1d10" opacity="0.14" transform="translate(12 14)"/><rect x="70" y="330" width="${W - 140}" height="1860" rx="34" fill="${C.paper}" stroke="${C.edge}" stroke-width="5"/>`;
    // the page's title only shows once the camera has pulled back far enough to see it whole (cut off, it read as broken)
    s += `<g opacity="${clamp((1.5 - z) / 0.25).toFixed(2)}"><text x="${W / 2}" y="440" text-anchor="middle" font-family="Fraunces" font-size="58" fill="${C.deep}" letter-spacing="3">GRAN'S VAN PASSPORT</text><text x="${W / 2}" y="520" text-anchor="middle" font-family="Patrick Hand" font-size="46" fill="${C.soft}">Season 1 · 52 places</text></g>`;
    for (let i = 0; i < 52; i++) { const c = cell(i); s += `<circle cx="${c.x}" cy="${c.y}" r="48" fill="none" stroke="#c9bfa7" stroke-width="3" stroke-dasharray="6 7"/>`; }
    if (hit) { const c = cell(0); s += `<g transform="translate(${c.x} ${c.y}) rotate(-8) scale(0.86) translate(-60 -60)">${stampMark()}</g>`; }
    return s + '</g>';
  }
  const frame = (t) => {
    let s = paperGround('#f4ecd9');
    // the camera: close on the first circle, then a slow pull up the page to the empty ones
    const pull = ease(land + 1.6, DUR - 1.2, t), z = 1.9 - 0.75 * pull, camY = -300 + 1000 * pull;
    s += page(t, camY * (1 / z), z);
    // the stamp: hovers, rises a touch, slams down, lifts away
    const c = cell(0), sx = W / 2 + (c.x - W / 2) * z, sy = H / 2 + (c.y - H / 2 - camY / z) * z;
    if (t < land + 0.5) {
      const hover = t < land - 0.35 ? Math.sin(t * 2.4) * 10 - 110 * ease(0.4, land - 0.35, t) : -110 + 110 * ease(land - 0.35, land, t), lift = t > land ? -260 * ease(land + 0.1, land + 0.5, t) : 0;
      const by = sy - 330 + hover + lift, sc = z * 0.9;
      s += `<ellipse cx="${sx}" cy="${sy + 6}" rx="${90 * z * (0.6 + 0.4 * ease(0, land, t))}" ry="${22 * z}" fill="#2a1d10" opacity="${0.18 * ease(0.3, land, t)}"/>
        <g transform="translate(${sx} ${by}) scale(${sc})"><rect x="-70" y="-20" width="140" height="56" rx="10" fill="#7c4a2a"/><rect x="-62" y="30" width="124" height="22" rx="6" fill="${M.stateInk.QLD}"/>
        <path d="M-30 -20 Q-34 -150 0 -170 Q34 -150 30 -20 Z" fill="#a9673d"/><ellipse cx="0" cy="-178" rx="58" ry="46" fill="#c07a48"/><ellipse cx="-16" cy="-196" rx="20" ry="12" fill="#e0a272" opacity="0.6"/></g>`;
    }
    if (t >= land) s += pill('Stamp 1 of 52', W / 2, 340, { size: 64, bg: C.terra, ink: '#fff', family: 'Fraunces', stroke: '', op: ease(land + 0.15, land + 0.5, t) });
    s += pill('51 more to go', W / 2, H - 330, { size: 56, op: ease(DUR - 3.4, DUR - 2.9, t) });
    if (t < land) s += pill('Monday 4 January', W / 2, 340, { size: 56, op: 1 - ease(land - 0.3, land, t) });
    return s;
  };
  const fx = [{ sound: 'rustle', t: 0.3 }, { sound: 'whoosh', t: land - 0.32 }, { sound: 'door', t: land }, { sound: 'warm', t: land + 0.5 }, { sound: 'rustle', t: land + 2.2 }];
  return { DUR, frame, fx, music: { url: ep.theme?.chosen, from: 2, gain: 0.32 }, thud: land,
    cover: () => frame(land + 1.2), caption: 'Stamp 1 of 52. Every Monday in 2027, a new real place in Australia, a new episode of Gran\'s Van, and a new stamp for the passport. We start at Mooloolaba on Monday 4 January.\n\nyoutube.com/@GransVan',
    alt: 'Cut-paper animation of a passport page with 52 empty dotted circles. A wooden rubber stamp hovers, then slams down on the first circle, leaving a yellow stamp marked Mooloolaba, number 1. The camera pulls back over the 51 empty circles still waiting.' };
};

// 2. GRAN TO CAMERA, to the grown-ups: Gran close by her van on the beach, a warm word to parents
R.gran = async () => {
  const text = 'Every Monday, I\'ll take them somewhere real. You just press play.';
  let vf = process.env.GRAN_VOICE ? get(process.env.GRAN_VOICE, `${T}/gran.mp3`) : null;
  if (!vf) {
    const r = await (await fetch(`${SITE}/api/voice-lab`, { method: 'POST', headers: H_, body: JSON.stringify({ action: 'cast', name: 'reel-gran-parents', lines: [{ voiceId: ep.voices?.gran, text, delivery: 'elder' }] }) })).json();
    if (!r.url) throw new Error('Gran\'s voice: ' + JSON.stringify(r).slice(0, 200));
    console.log('gran voice', r.url); vf = get(r.url, `${T}/gran.mp3`);
  }
  const D = dur(vf), lead = 1.0;
  // loudness per frame for the mouth, and the voiced stretch to spread the words over (letters as a guide to length)
  const b = execFileSync(FFMPEG, ['-loglevel', 'error', '-i', vf, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 });
  const x = new Int16Array(b.buffer, b.byteOffset, b.length / 2), n = 8000 / FPS, env = [];
  for (let i = 0; i + n <= x.length; i += n) { let q = 0; for (let k = 0; k < n; k++) q += x[i + k] ** 2; env.push(Math.sqrt(q / n)); }
  const top = [...env].sort((a, c) => a - c)[Math.floor(env.length * 0.95)] || 1, lv = env.map((v) => clamp(v / top));
  const on = lv.findIndex((v) => v > 0.12) / FPS, off = (lv.length - [...lv].reverse().findIndex((v) => v > 0.12)) / FPS;
  const ws = text.split(' '), tot = ws.reduce((a, w) => a + w.length + 2, 0); let acc = on;
  const words = ws.map((w) => { const d = (off - on) * (w.length + 2) / tot, r = [lead + acc, lead + acc + d * 0.9, w]; acc += d; return r; });
  const DUR = lead + D + 1.0 + 3.4, so = lead + D + 0.9, beach = bgImg('s1'), van = 0;
  const frame = (t) => {
    let s = place(beach, t, 0, DUR, 0.05);
    if (t < so) {
      const mouth = t > lead ? (lv[Math.round((t - lead) * FPS) + 1] ?? 0) : 0, k = ease(0, so, t);
      s += P.van({ x: W * 0.9, y: H * 0.88, scale: 1.0, facing: -1, t: 0 });
      s += P.gran({ x: W * 0.43, y: H + 300, scale: 1.82 + 0.08 * k, facing: 1, t, mouth, blink: blink(0.7, t) && mouth < 0.15 ? 1 : 0, arm: 78 - 8 * mouth, look: -0.35, nod: Math.sin(t * 3.1) * 2 + mouth * 3, face: t > words[6][0] ? 'proud' : '' });
      s += caption(words, t, 470, 74);
      s += pill('For the grown-ups', W / 2, 290, { size: 46, op: ease(0.2, 0.6, t) * (1 - ease(so - 0.6, so - 0.2, t)) });
    } else {
      s += `<rect width="${W}" height="${H}" fill="${C.paper}" opacity="${0.88 * ease(so, so + 0.3, t)}"/>`;
      s += P.van({ x: W / 2, y: H * 0.8, scale: 0.8, facing: 1, t: 0 });
      s += signOff(t, so + 0.2);
    }
    return s;
  };
  return { DUR, frame, fx: [{ sound: 'warm', t: lead + 0.1 }, { sound: 'whoosh', t: so - 0.1 }, { sound: 'door', t: so + 0.65 }], voice: { file: vf, at: lead }, music: { url: ep.theme?.chosen, from: 0, gain: 0.16 },
    cover: () => frame(lead + words[3][1] + 0.1), caption: 'For the grown-ups: every Monday in 2027, Gran takes your kids somewhere real in Australia. One place, one episode, one question to talk about together. You just press play.\n\nWe start at Mooloolaba on Monday 4 January. youtube.com/@GransVan',
    alt: 'Cut-paper animation of Gran, an older woman in a sun hat and glasses, standing close to camera on a beach beside her van. She says: Every Monday, I\'ll take them somewhere real. You just press play. The words appear on screen as she speaks, then the Gran\'s Van sign stamps down.' };
};

// 3. THE COUNTDOWN: grey Australia, the 52 dots faint around the loop, one pin drops, 52 becomes 51
R.countdown = () => {
  const DUR = 10, drop = 2.4, s0 = 1.9, mx = W * 0.5 - map.w * s0 * 0.56, my = 600;
  const d0 = M.dots[0], px = mx + d0.x * s0, py = my + d0.y * s0;
  const frame = (t) => {
    let s = paperGround();
    const z = 1 + 0.08 * ease(drop, DUR, t);
    s += `<g transform="translate(${px} ${py}) scale(${z}) translate(${-px} ${-py})">`;
    s += `<ellipse cx="${mx + map.w * s0 * 0.5}" cy="${my + map.h * s0 * 0.92}" rx="${map.w * s0 * 0.42}" ry="34" fill="#2a1d10" opacity="0.08"/>`;
    s += mapG(mx, my, s0, { ring: 0.2 + 0.25 * ease(0.4, 1.6, t), dotsOn: t > drop + 0.1 ? 1 : 0 });
    // the pin drops onto the first dot
    if (t > drop - 0.5) { const k = ease(drop - 0.5, drop, t), y = py - 260 * (1 - k), sq = t > drop ? 1 - 0.18 * Math.exp(-(t - drop) * 12) * Math.cos((t - drop) * 30) : 1;
      s += `<ellipse cx="${px}" cy="${py + 4}" rx="${16 * k}" ry="${5 * k}" fill="#2a1d10" opacity="0.25"/><g transform="translate(${px} ${y}) scale(1 ${sq})"><path d="M0 0 C-8 -16 -22 -26 -22 -44 A22 22 0 1 1 22 -44 C22 -26 8 -16 0 0 Z" fill="${C.terra}" stroke="#fff" stroke-width="3"/><circle cx="0" cy="-44" r="8" fill="#fff"/></g>`; }
    s += '</g>';
    if (t > drop + 0.2) s += pill('Mooloolaba', Math.min(px, W - 260), py - 130, { size: 48, op: ease(drop + 0.2, drop + 0.5, t) });
    // the counter: a flip card, 52 turns over to 51
    const flip = ease(drop + 0.6, drop + 1.1, t), num = flip < 0.5 ? 52 : 51, sy = Math.abs(Math.cos(flip * Math.PI));
    s += card(W / 2, 1460, 520, 300, -1.5);
    const bounce = t > drop + 1.1 ? 1 + 0.12 * Math.exp(-(t - drop - 1.1) * 7) * Math.cos((t - drop - 1.1) * 22) : 1;
    s += `<g transform="translate(${W / 2} 1470) scale(${bounce.toFixed(3)} ${(sy * bounce).toFixed(3)})"><text x="0" y="60" text-anchor="middle" font-family="Fraunces" font-size="220" fill="${C.deep}">${num}</text></g>`;
    s += pill('Mondays to go', W / 2, 1700, { size: 60, bg: C.deep, ink: '#fff', family: 'Fraunces', stroke: '' });
    s += pill('Every Monday in 2027, somewhere new', W / 2, 360, { size: 50, op: ease(0.3, 0.8, t) });
    return s;
  };
  return { DUR, frame, fx: [{ sound: 'whoosh', t: drop - 0.45 }, { sound: 'hop', t: drop }, { sound: 'rustle', t: drop + 0.7 }, { sound: 'curious', t: drop + 1.3 }], music: { url: ep.theme?.chosen, from: 4, gain: 0.35 },
    cover: () => frame(drop + 2), caption: '51 Mondays to go. The first pin is in: Mooloolaba, Monday 4 January. Then every Monday in 2027, Gran\'s van goes somewhere new, all the way around Australia.\n\nyoutube.com/@GransVan',
    alt: 'Cut-paper animation of a pale grey map of Australia with 52 small dots in a loop around the country. A red pin drops onto the first dot on the Queensland coast, labelled Mooloolaba, and a flip counter turns from 52 to 51 above the words Mondays to go.' };
};

// 4. THE CHORUS: straight into "Hop in, hop in, it's Gran's Van!", the dots lighting round the loop on the beat, the
// words lit as they're sung, the cast bouncing along at the bottom
R.chorus = () => {
  const from = 25.714, len = 17.143, DUR = len + 3.2, bpm = 112, beat = 60 / bpm;
  const wordsAll = JSON.parse(execFileSync('curl', ['-sfL', 'https://tjd5m5ojj6a2txyd.public.blob.vercel-storage.com/episodes/1/music-video-words.json']).toString());
  const list = (Array.isArray(wordsAll) ? wordsAll : wordsAll.words || []).map((w) => Array.isArray(w) ? w : [w.start, w.end, w.word || w.text])
    .filter((w) => w[0] >= from - 0.05 && w[0] < from + len).map((w) => [w[0] - from, w[1] - from, String(w[2]).replace(/^[\s]+|[\s]+$/g, '')]);
  // the chorus in sung lines (a new line after each comma or full stop)
  const lines = [[]]; list.forEach((w) => { lines.at(-1).push(w); if (/[,.!?]$/.test(w[2])) lines.push([]); });
  const ls = lines.filter((l) => l.length);
  const s0 = 2.0, mx = W / 2 - map.w * s0 * 0.53, my = 330;
  const frame = (t) => {
    let s = paperGround();
    const b = Math.max(0, Math.floor(t / beat)), lit = t < len ? Math.min(52, Math.floor(t / len * 52) + 1) : 52, pulse = 1 + 0.02 * Math.exp(-((t % beat)) * 8);
    s += `<g transform="translate(${W / 2} ${my + map.h * s0 / 2}) scale(${pulse}) translate(${-W / 2} ${-(my + map.h * s0 / 2)})">${mapG(mx, my, s0, { fill: '#f3e6c8', stroke: '#c9ae7c', ring: 0.5, dotsOn: lit })}</g>`;
    // the line being sung, big, under the map
    if (t < len) {
      const li = ls.findLastIndex((l) => t >= l[0][0] - 0.15); const l = ls[Math.max(0, li)];
      if (l) s += caption(l, t, 1130, 84);
    } else s += signOff(t, len + 0.2);
    // Gran's van and the three of them bobbing on the beat
    const bob = (k) => Math.abs(Math.sin((t / beat + k) * Math.PI)) * 22;
    if (t < len + 0.3) {
      s += P.van({ x: W * 0.74, y: 1810, scale: 0.62, facing: -1, t: 0 });
      [['gran', W * 0.2, 0], ['ruby', W * 0.36, 0.33], ['sam', W * 0.5, 0.66]].forEach(([who, x, k]) => {
        s += P[who]({ x, y: 1840 - bob(k), scale: 0.62 * REL[who], facing: 1, t, arm: who === 'sam' ? 30 + 30 * Math.sin(t * 5) : 80 - 30 * Math.abs(Math.sin(t / beat * Math.PI)), blink: blink(k * 3, t), mouth: 0.35 + 0.25 * Math.abs(Math.sin(t * 6 + k * 3)), face: 'grin' });
      });
    }
    return s;
  };
  return { DUR, frame, fx: [{ sound: 'door', t: len + 0.65 }], music: { url: ep.song?.full, from, gain: 1, fadeAt: len - 0.4 },
    cover: () => frame(1.3), caption: 'Hop in, hop in, it\'s Gran\'s Van! The chorus your kids will be singing every Monday in 2027. Learn it now and you\'ll know it by Mooloolaba on Monday 4 January.\n\nThe full song is on YouTube: youtube.com/@GransVan',
    alt: 'Cut-paper animation of a map of Australia with 52 dots around the coast lighting up one by one in time with the music, while the words of the Gran\'s Van song chorus appear below. Gran, Ruby and Sam bob along to the beat beside Gran\'s van at the bottom of the screen.' };
};

// 5. MONDAY MORNING: breakfast, the tablet, Gran's van door opens, and we're in; "Monday sorted"
R.monday = () => {
  const DUR = 12, zoomAt = 4.2, inAt = 5.6, beach = bgImg('s1');
  const kitchen = (t) => {
    let s = `<rect width="${W}" height="${H}" fill="#fbe9c9"/>`;
    // the window with morning light, the wall, a little shelf
    s += `<rect x="150" y="230" width="780" height="620" rx="26" fill="#fff6e0" stroke="#e6cfa3" stroke-width="14"/><rect x="172" y="252" width="736" height="576" rx="14" fill="#bfe3f0"/>
      <circle cx="${720 + 10 * Math.sin(t * 0.3)}" cy="420" r="70" fill="#ffe08a"/><path d="M172 700 Q360 610 540 680 T908 650 V828 H172 Z" fill="#9fcf9a"/><path d="M172 760 Q420 700 640 760 T908 740 V828 H172 Z" fill="#7fb98a"/>
      <line x1="540" y1="252" x2="540" y2="828" stroke="#e6cfa3" stroke-width="10"/><rect x="120" y="860" width="840" height="22" rx="6" fill="#d7b98a"/>`;
    // the table
    s += `<rect x="-40" y="1180" width="${W + 80}" height="${H}" fill="#c98d5c"/><rect x="-40" y="1180" width="${W + 80}" height="26" fill="#b27848"/>`;
    // bowl, spoon, juice
    s += `<ellipse cx="250" cy="1330" rx="150" ry="40" fill="#2a1d10" opacity="0.15"/><path d="M110 1270 Q250 1420 390 1270 Z" fill="${C.ocean}"/><ellipse cx="250" cy="1270" rx="140" ry="30" fill="#f3e2b8"/>
      ${[0, 1, 2, 3, 4].map((i) => `<circle cx="${180 + i * 34}" cy="${1266 + (i % 2) * 6}" r="11" fill="#e0a64c"/>`).join('')}
      <rect x="330" y="1150" width="14" height="170" rx="7" fill="#b8c2c8" transform="rotate(18 337 1235)"/>
      <rect x="820" y="1150" width="110" height="170" rx="16" fill="#ffffff" opacity="0.85"/><rect x="826" y="1200" width="98" height="114" rx="12" fill="#ffb347"/>`;
    return s;
  };
  // the tablet, with the show's first frame on it: the beach, Gran's van, the door
  const tablet = (t, x, y, w, h) => {
    const door = ease(zoomAt - 0.4, zoomAt + 0.4, t);
    let s = `<rect x="${x - w / 2 - 26 + 10}" y="${y - h / 2 - 26 + 14}" width="${w + 52}" height="${h + 52}" rx="44" fill="#2a1d10" opacity="0.2"/><rect x="${x - w / 2 - 26}" y="${y - h / 2 - 26}" width="${w + 52}" height="${h + 52}" rx="44" fill="#26323a"/>
      <clipPath id="scr"><rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="18"/></clipPath><g clip-path="url(#scr)">
      <image href="${beach}" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>
      <g transform="translate(${x} ${y + h * 0.36}) scale(${w / 1400})">${P.van({ x: 0, y: 0, scale: 1, facing: 1, t: 0 })}</g>
      <rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" fill="#000" opacity="${0.25 * (1 - ease(0.8, 1.4, t))}"/></g>`;
    if (t < zoomAt - 0.6) s += `<g opacity="${ease(1.2, 1.6, t)}"><circle cx="${x}" cy="${y}" r="${70 + 6 * Math.sin(t * 5)}" fill="#fff" opacity="0.92"/><path d="M${x - 22} ${y - 36} L${x + 40} ${y} L${x - 22} ${y + 36} Z" fill="${C.terra}"/></g>`;
    return s + (door > 0 ? `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="18" fill="${C.paper}" opacity="${0.0}"/>` : '');
  };
  const frame = (t) => {
    let s = '';
    if (t < inAt) {
      // a slow push towards the tablet, then into it as the van door opens
      const z = 1 + 0.06 * ease(0, zoomAt, t) + 0.35 * ease(zoomAt, inAt, t), cx = W / 2, cy = 1100;
      s += `<g transform="translate(${cx} ${cy}) scale(${z}) translate(${-cx} ${-cy})">${kitchen(t)}${tablet(t, W / 2, 1100, 640, 420)}</g>`;
      // a small hand taps play
      if (t > 1.6 && t < 2.6) { const k = ease(1.6, 2.1, t) - ease(2.2, 2.6, t); s += `<g transform="translate(${W / 2 + 60 + 140 * (1 - k)} ${1240 + 220 * (1 - k)})"><ellipse cx="0" cy="0" rx="44" ry="56" fill="#f2c9a5"/><rect x="-14" y="-110" width="28" height="90" rx="14" fill="#f2c9a5"/></g>`; }
      s += pill('Monday, 6 am', W / 2, 260, { size: 66, family: 'Fraunces', op: ease(0.2, 0.6, t) * (1 - ease(zoomAt, zoomAt + 0.3, t)) });
      s += pill('A new place is up', W / 2, 1620, { size: 54, op: ease(2.3, 2.7, t) * (1 - ease(zoomAt, zoomAt + 0.3, t)) });
    } else {
      // through the tablet and onto the beach: the three of them wave from beside the van
      s += place(beach, t, inAt, 4, 0.04);
      const k = ease(inAt, inAt + 0.4, t);
      s += P.van({ x: W * 0.76, y: H * 0.86, scale: 0.86, facing: -1, t: 0 });
      [['gran', W * 0.22, 0.86, 0.7], ['ruby', W * 0.42, 0.86, 1.9], ['sam', W * 0.58, 0.86, 3.1]].forEach(([who, x, sc, seed], j) => {
        const wave = Math.sin(t * 9 + j) * 18;
        s += P[who]({ x, y: H * 0.9, scale: sc * REL[who], facing: 1, t, arm: -40 + wave, blink: blink(seed, t), mouth: 0.3 * Math.abs(Math.sin(t * 5 + j)), face: 'grin' });
      });
      s += `<g transform="translate(${W / 2} 380) rotate(-3) scale(${pop(inAt + 0.5, t, 0.45)})">${card(0, 0, 760, 220, 0)}<text x="0" y="44" text-anchor="middle" font-family="Fraunces" font-size="120" fill="${C.deep}">Monday sorted.</text></g>`;
      s += pill('Every Monday in 2027', W / 2, 590, { size: 50, op: ease(inAt + 1.1, inAt + 1.5, t) });
      s += pill('youtube.com/@GransVan', W / 2, 700, { size: 44, bg: C.deep, ink: '#fff', family: 'Plus Jakarta Sans SemiBold', stroke: '', op: ease(inAt + 1.4, inAt + 1.8, t) });
    }
    return s + wipe(t, inAt - 0.21, C.terra);
  };
  return { DUR, frame, fx: [{ sound: 'click', t: 2.15 }, { sound: 'door', t: zoomAt + 0.1 }, { sound: 'whoosh', t: inAt - 0.4 }, { sound: 'hello', t: inAt + 0.2 }, { sound: 'cheer', t: inAt + 0.6 }],
    music: { url: ep.theme?.chosen, from: 0, gain: 0.5, startAt: zoomAt - 0.2 },
    cover: () => frame(2.8), caption: 'Monday, 6 am. A new place is up. Breakfast, one episode of Gran\'s Van, and a question to talk about together before school. Every Monday in 2027, starting at Mooloolaba on 4 January.\n\nyoutube.com/@GransVan',
    alt: 'Cut-paper animation of a sunny kitchen at breakfast: a bowl of cereal, a glass of juice and a tablet showing a beach and a van. A small hand taps play, the camera flies into the screen, and Gran, Ruby and Sam wave beside the van on the beach under the words Monday sorted.' };
};

// 6. A POSTCARD FROM GRAN: the front (her van on the beach), it flips over to her handwriting
R.postcard = () => {
  const DUR = 11, flipAt = 3.2, so = 8.0, beach = bgImg('s1');
  const msg = ['Dear you,', 'Wish you were here.', 'Next stop: Monday.', 'Love, Gran x'];
  const frame = (t) => {
    let s = paperGround('#efe4cc');
    if (t < so) {
      const f = ease(flipAt, flipAt + 0.8, t), back = f > 0.5, sx = Math.abs(Math.cos(f * Math.PI)), tilt = -4 + 6 * f, lift = Math.sin(f * Math.PI) * 60;
      const cw = 940, ch = 640, cx = W / 2, cy = H / 2 + 40 - lift;
      s += `<ellipse cx="${cx}" cy="${H / 2 + ch / 2 + 40}" rx="${cw / 2 * sx}" ry="30" fill="#2a1d10" opacity="0.12"/>`;
      s += `<g transform="translate(${cx} ${cy}) rotate(${tilt}) scale(${sx.toFixed(3)} 1)">`;
      if (!back) {
        s += `<rect x="${-cw / 2}" y="${-ch / 2}" width="${cw}" height="${ch}" rx="18" fill="#fff"/><clipPath id="pc"><rect x="${-cw / 2 + 24}" y="${-ch / 2 + 24}" width="${cw - 48}" height="${ch - 48}" rx="8"/></clipPath>
          <g clip-path="url(#pc)"><image href="${beach}" x="${-cw / 2}" y="${-ch / 2 - 300}" width="${cw}" height="${ch + 700}" preserveAspectRatio="xMidYMid slice"/><g transform="translate(120 ${ch / 2 - 40}) scale(0.5)">${P.van({ x: 0, y: 0, scale: 1, facing: -1, t: 0 })}</g></g>
          <g transform="translate(0 ${-ch / 2 + 110}) rotate(-4)"><rect x="-340" y="-70" width="680" height="110" rx="20" fill="${C.paper}" opacity="0.94"/><text x="0" y="12" text-anchor="middle" font-family="Fraunces" font-size="62" fill="${C.deep}">Greetings from the road</text></g>`;
      } else {
        s += `<rect x="${-cw / 2}" y="${-ch / 2}" width="${cw}" height="${ch}" rx="18" fill="${C.paper}" stroke="${C.edge}" stroke-width="3"/>
          <line x1="40" y1="${-ch / 2 + 60}" x2="40" y2="${ch / 2 - 60}" stroke="#d4cab2" stroke-width="3"/>
          ${[0, 1, 2].map((i) => `<line x1="80" y1="${-20 + i * 80}" x2="${cw / 2 - 50}" y2="${-20 + i * 80}" stroke="#d4cab2" stroke-width="3"/>`).join('')}
          <text x="80" y="-36" font-family="Patrick Hand" font-size="54" fill="${C.soft}">To: the kids at home</text>
          <g transform="translate(${cw / 2 - 170} ${-ch / 2 + 44}) rotate(6) scale(0.88)"><rect x="0" y="0" width="120" height="140" rx="6" fill="#fff" stroke="#d4cab2" stroke-width="3" stroke-dasharray="6 5"/><g transform="translate(0 10)">${stampMark()}</g></g>`;
        // the handwriting appears as if written, line by line, letter by letter
        msg.forEach((m, i) => { const a = flipAt + 0.9 + i * 0.9, k = clamp((t - a) / 0.8), n = Math.floor(m.length * k);
          if (n > 0) s += `<text x="${-cw / 2 + 50}" y="${-ch / 2 + 130 + i * 112}" font-family="Patrick Hand" font-size="${i === 3 ? 60 : 64}" fill="${C.deep}">${E(m.slice(0, n))}</text>`; });
      }
      s += '</g>';
      s += pill('A postcard from Gran', W / 2, 380, { size: 58, family: 'Fraunces', op: ease(0.3, 0.7, t) });
    } else {
      s += P.van({ x: W / 2, y: H * 0.8, scale: 0.8, facing: 1, t: 0 });
      s += signOff(t, so + 0.15);
    }
    return s;
  };
  return { DUR, frame, fx: [{ sound: 'rustle', t: 0.4 }, { sound: 'whoosh', t: flipAt + 0.1 }, { sound: 'scratch', t: flipAt + 0.9, dur: 3.4 }, { sound: 'warm', t: flipAt + 3.8 }, { sound: 'door', t: so + 0.6 }],
    music: { url: ep.theme?.chosen, from: 8, gain: 0.3 },
    cover: () => frame(flipAt + 4.2), caption: 'A postcard from Gran: wish you were here. Next stop, Monday. Every Monday in 2027, Gran\'s van goes somewhere real in Australia, starting at Mooloolaba on 4 January.\n\nyoutube.com/@GransVan',
    alt: 'Cut-paper animation of a postcard showing a beach and a van with the words Greetings from the road. It flips over to the back, where handwriting appears line by line: Dear you, Wish you were here. Next stop: Monday. Love, Gran x, beside a Mooloolaba passport stamp.' };
};

// ---- render
const make = await R[REEL]();
const render = (body) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>${body}</svg>`, { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();
writeFileSync(`${out}.json`, JSON.stringify({ reel: REEL, seconds: make.DUR, caption: make.caption, alt: make.alt }, null, 2));
if (COVER) { writeFileSync(COVER, render(make.cover())); console.log('cover', COVER); process.exit(0); }
if (process.env.STILLS) { for (const t of process.env.STILLS.split(',').map(Number)) writeFileSync(`${out}.${t}.png`, render(make.frame(t))); console.log('stills', REEL, make.DUR); process.exit(0); }

// sound: the music bed (faded in and out; the chorus at full level), the action sounds, Gran's voice
writeFileSync(`${T}/fx.wav`, fxWav(make.fx, make.DUR + 0.5));
const mu = make.music?.url ? get(make.music.url, `${T}/music.mp3`) : null;
const inputs = ['-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-i', `${T}/fx.wav`];
let mix = `[1:a]volume=0.75,aresample=48000,aformat=channel_layouts=stereo[f]`, ins = ['[f]'];
if (mu) {
  inputs.push('-ss', String(make.music.from || 0), '-i', mu);
  const st = make.music.startAt || 0, fo = make.music.fadeAt ?? make.DUR - 1.2;
  mix += `;[${inputs.filter((x) => x === '-i').length - 1}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${make.music.gain ?? 0.4},afade=t=in:d=${st ? 0.6 : 0.4},afade=t=out:st=${(fo - st).toFixed(2)}:d=${(make.DUR - fo).toFixed(2)},adelay=${Math.round(st * 1000)}|${Math.round(st * 1000)}[m]`; ins.push('[m]');
}
if (make.voice) {
  inputs.push('-i', make.voice.file);
  mix += `;[${inputs.filter((x) => x === '-i').length - 1}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(make.voice.at * 1000)}|${Math.round(make.voice.at * 1000)}[v]`; ins.push('[v]');
}
mix += `;${ins.join('')}amix=inputs=${ins.length}:duration=longest:normalize=0,atrim=0:${make.DUR.toFixed(2)},loudnorm=I=-14:TP=-1.5:LRA=11,alimiter=limit=0.89:level=false[a]`;
const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', `[0]format=yuv420p[vv];${mix}`, '-map', '[vv]', '-map', '[a]', '-t', make.DUR.toFixed(2),
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '20', '-maxrate', '6M', '-bufsize', '12M', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const w = (b) => new Promise((r) => (ff.stdin.write(b) ? r() : ff.stdin.once('drain', r)));
for (let f = 0; f < make.DUR * FPS; f++) await w(render(make.frame(f / FPS)));
ff.stdin.end(); await new Promise((r) => ff.on('close', r));
console.log('done', REEL, out, make.DUR.toFixed(1));
