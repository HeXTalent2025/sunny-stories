// THE GRAN'S VAN MUSIC VIDEO (Jeff, 24 Dec 2026): the full theme song (season_song.full, 2:00.6) as a cut-paper clip,
// 1920×1080, every section its own idea, sing-along lyrics with each word lighting up as it's sung (word times from
// action songWords on the vocal stem; LYRIC_TIMES=times.json, else each line gets its two bars).
//   0:00 whistle: the Gran's Van stamp lands, the van rolls onto Mooloolaba beach
//   0:09 verse 1: Gran's map in red desert, Ruby's notebook in rainforest, Sam's binoculars on a coast, "one, two, three" in a country town
//   0:26 chorus: the paper map, a dotted ring spreading from Mooloolaba (no direction, no other place marked), the van bouncing
//   0:43 verse 2: the words, shown: a red dirt road, rainforest rain, a sandy beach, a sunburnt plain (cut on the sung word),
//        the passport stamp, waving goodbye in a country town
//   1:00 chorus: singing along in snow country, then in a big city
//   1:17 bridge: campfire by the van · moonlit hills, then the ocean swell · Sam listening, a shooting star · sunrise
// (Jeff, 24 Dec: "the clip is very beach" → Mooloolaba only where the story needs it: the start, stamp 1, Gran's line, the end card)
//   1:34 final chorus: landscapes flashing on the beat, stamp 1, confetti
//   1:51 outro: "Where to next?" over the map with a "?", Gran's line, the van drives off, end card
// Only Mooloolaba is ever named or shown; the landscapes are generic.
// SITE=… ADMIN_KEY=… FFMPEG=… node scripts/music-video.mjs out.mp4   (STILLS=1,2 → out.mp4.<t>.png; BOARD=1 one still per section)
import { Resvg } from '@resvg/resvg-js';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from './puppets.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { SITE = 'https://www.sunnystories.co', ADMIN_KEY, FFMPEG = 'ffmpeg', LOCAL, LYRIC_TIMES, PARTS = '1', PART = '0' } = process.env;
const out = process.argv[2] || '/tmp/music-video.mp4';
const W = 1920, H = 1080, PW = 1080, PH = 1920, FPS = 25, T = '/tmp/music-video'; mkdirSync(T, { recursive: true });
const fonts = ['fraunces-700.ttf', 'patrick-hand-400.ttf', 'plus-jakarta-sans-600.ttf'].flatMap((f) => [join(here, '../content/fonts', f), join(here, 'content/fonts', f), join(here, '../../content/fonts', f)]).filter(existsSync);
const E = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const pop = (a, t, d = 0.4) => { const k = clamp((t - a) / d); return k === 0 ? 0 : 1 + Math.sin(k * Math.PI * 1.5) * 0.16 * (1 - k) - (1 - k) * (1 - k) * 0.9; };
const REL = { gran: 1, ruby: 0.37 / 0.46, sam: 0.30 / 0.46 };
const C = { deep: '#306ca4', ocean: '#38a2c2', terra: '#d86e59', ink: '#1a2e3a', paper: '#fffdf6', edge: '#ddd3bd', sand: '#eadfc8', stone: '#fbf6ec', sun: '#f2b33d', green: '#6aa36f', night: '#1d2f55' };
const blink = (seed, t) => ((t + seed) % 3.7) < 0.13 ? 1 : 0;
const BEAT = 60 / 112, BAR = BEAT * 4, SEC = BAR * 8;
const S = { intro: 0, v1: BAR * 4, c1: BAR * 12, v2: BAR * 20, c2: BAR * 28, br: BAR * 36, c3: BAR * 44, out: BAR * 52 };
const DUR = 120.6;

const ep = LOCAL ? JSON.parse(readFileSync(LOCAL, 'utf8')) : await (await fetch(`${SITE}/api/episode?n=1`, { headers: { 'x-admin-key': ADMIN_KEY } })).json();
const get = (u, f) => { if (!u) return null; if (existsSync(u)) return u; execFileSync('curl', ['-sfL', u, '-o', f]); return f; };
const bgFile = (id) => {
  const img = ep.images?.[id] || {}, f = get(img.bg, `${T}/bg-${id}.jpg`), o = `${T}/bgw-${id}.jpg`;
  if (f && !existsSync(o)) execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', f, '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-q:v', '2', o]);
  return f ? `data:image/jpeg;base64,${readFileSync(o).toString('base64')}` : null;
};
const BEACH = bgFile('s1');
const beach = (t, from, len, drift = 0.05) => { const z = 1 + drift * clamp((t - from) / len); return BEACH ? `<g transform="translate(${W / 2} ${H / 2}) scale(${z}) translate(${-W / 2} ${-H / 2})"><image href="${BEACH}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/></g>` : `<rect width="${W}" height="${H}" fill="#bfe3ee"/><rect y="${H * 0.62}" width="${W}" height="${H}" fill="#efd9a8"/>`; };
const paper = (fill = C.stone) => `<rect width="${W}" height="${H}" fill="${fill}"/>`;

// ---- the lyrics, line by line; each line has its two bars unless real word times are given
const LINES = [
  ['v1', "Gran's got her hat and a paper map,"], ['v1', "Ruby's got her notebook open on her lap,"], ['v1', "Sam's got binoculars, scanning the sea,"], ['v1', 'Buckle up, buckle up, one, two, three!'],
  ['c1', "Hop in, hop in, it's Gran's Van!"], ['c1', "There's a real place waiting and we've got a plan,"], ['c1', 'Fifty-two Mondays, all the way round,'], ['c1', 'Real places, true things, waiting to be found!'],
  ['v2', 'Red dirt roads and the rainforest rain,'], ['v2', 'Sandy beaches and the sunburnt plain,'], ['v2', 'Stamp the passport, write it down,'], ['v2', "Wave goodbye, we're out of town!"],
  ['c2', "Hop in, hop in, it's Gran's Van!"], ['c2', "There's a real place waiting and we've got a plan,"], ['c2', 'Fifty-two Mondays, all the way round,'], ['c2', 'Real places, true things, waiting to be found!'],
  ['br', 'Every place has a story to tell,'], ['br', 'Old as the hills and the ocean swell,'], ['br', "Listen close and you'll hear it too,"], ['br', 'Something true, waiting for you!'],
  ['c3', "Hop in, hop in, it's Gran's Van!"], ['c3', "There's a real place waiting and we've got a plan,"], ['c3', 'Fifty-two Mondays, all the way round,'], ['c3', 'Real places, true things, waiting to be found!'],
  ['out', 'Where to next?'], ['out', 'Only one way to find out!'], ['out', "Gran's Van!"],
];
const counts = {};
let LYR = LINES.map(([sec, text]) => { const k = (counts[sec] = (counts[sec] ?? -1) + 1); const start = sec === 'out' ? S.out + [0.6, 3.0, 5.6][k] : S[sec] + k * BAR * 2 + 0.15;
  const end = sec === 'out' ? start + [2.0, 2.4, 2.0][k] : start + BAR * 2 - 0.5; const words = text.split(' ');
  return { sec, text, start, end, words: words.map((w, i) => ({ w, s: start + (end - start) * i / words.length, e: start + (end - start) * (i + 1) / words.length })) }; });
if (LYRIC_TIMES && existsSync(LYRIC_TIMES)) LYR = JSON.parse(readFileSync(LYRIC_TIMES, 'utf8'));
// the real timing: speech-to-text on the vocal stem heard all 174 sung words, in order (24 sung lines; the outro is spoken and keeps its estimate)
const WORDS_URL = process.env.WORDS || 'https://tjd5m5ojj6a2txyd.public.blob.vercel-storage.com/episodes/1/music-video-words.json';
try {
  const heard = LOCAL && !process.env.WORDS ? [] : await (await fetch(WORDS_URL)).json();
  const sung = LYR.filter((l) => l.sec !== 'out'), need = sung.reduce((n, l) => n + l.words.length, 0);
  if (heard.length === need) { let i = 0; for (const l of sung) { l.words = l.words.map((w) => { const h = heard[i++]; return { w: w.w, s: h.start, e: h.end }; }); l.start = l.words[0].s; l.end = l.words.at(-1).e; } }
  else if (heard.length) console.error(`word times: heard ${heard.length}, expected ${need}; using estimates`);
} catch (e) { console.error('word times unavailable, using estimates'); }
const lineAt = (t) => LYR.find((l) => t >= l.start - 0.25 && t <= l.end + 0.6);
const singing = (t) => 0; // Jeff, 25 Dec: the cast don't sing (it isn't their voices on the track)
const singingOld = (t) => { const l = LYR.find((x) => t >= x.start && t <= x.end); if (!l) return 0; const w = l.words.find((x) => t >= x.s && t <= x.e); return w ? 0.25 + 0.55 * Math.abs(Math.sin((t - w.s) / Math.max(0.12, w.e - w.s) * Math.PI)) : 0.05; };

// the sing-along strip: the line on a paper band, each word filling in as it's sung (kids read along; parents on mute)
function lyrics(t) {
  const l = lineAt(t); if (!l || !String(l.sec).startsWith('c')) return ''; // Jeff, 25 Dec: the words got in the way; only the choruses keep them
  const fs = l.text.length > 42 ? 42 : 48, k = ease(l.start - 0.25, l.start, t) * (1 - ease(l.end + 0.35, l.end + 0.6, t)), tw = Math.min(W - 160, l.text.length * fs * 0.5 + 80);
  const spans = l.words.map((w, i) => `<tspan fill="${t >= w.s ? C.deep : '#a9b8c3'}">${i ? ' ' : ''}${E(w.w)}</tspan>`).join('');
  return `<g opacity="${k}"><rect x="${W / 2 - tw / 2}" y="${H - 112}" width="${tw}" height="80" rx="40" fill="${C.paper}" opacity="0.88"/><text x="${W / 2}" y="${H - 57}" text-anchor="middle" font-family="Fraunces" font-size="${fs}" xml:space="preserve">${spans}</text></g>`;
}

// ---- shared pieces
const MAPD = JSON.parse(readFileSync(join(here, 'segments-map.json'), 'utf8'));
const MOOL = MAPD.dots[0];
// THE LAP (Jeff, 25 Dec: the van should drive all the way round): a smooth loop just inside the mainland's coast, from its
// distance to the centre at every angle (averaged over ±18° so it rounds off the gulfs), scaled to run through Mooloolaba
const LAP = (() => {
  const pts = MAPD.coast[0].match(/-?[\d.]+ -?[\d.]+/g).map((q) => q.split(' ').map(Number));
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const N = 180, raw = new Array(N).fill(0);
  for (const [x, y] of pts) { const i = ((Math.round(Math.atan2(y - cy, x - cx) / (2 * Math.PI) * N) % N) + N) % N; raw[i] = Math.max(raw[i], Math.hypot(x - cx, y - cy)); }
  for (let k = 0; k < 3; k++) for (let i = 0; i < N; i++) if (!raw[i]) raw[i] = raw[(i + N - 1) % N] || raw[(i + 1) % N];
  const sm = raw.map((_, i) => { let a = 0; for (let j = -9; j <= 9; j++) a += raw[(i + j + N) % N]; return a / 19; });
  const th0 = Math.atan2(MOOL.y - cy, MOOL.x - cx), rAt = (th) => { const f = ((th / (2 * Math.PI) * N) % N + N) % N, i = Math.floor(f), u = f - i; return sm[i] * (1 - u) + sm[(i + 1) % N] * u; };
  const f = Math.hypot(MOOL.x - cx, MOOL.y - cy) / rAt(th0);
  const inside = (x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  const M = 10, safe = (x, y) => [[0, 0], [M, 0], [-M, 0], [0, M], [0, -M], [M * 0.7, M * 0.7], [-M * 0.7, M * 0.7], [M * 0.7, -M * 0.7], [-M * 0.7, -M * 0.7]].every(([dx, dy]) => inside(x + dx, y + dy));
  const K = 360, rs = Array.from({ length: K }, (_, i) => { const th = th0 - i / K * Math.PI * 2; let r = rAt(th) * f; while (r > 20 && !safe(cx + r * Math.cos(th), cy + r * Math.sin(th))) r *= 0.98; return r; });
  for (let pass = 0; pass < 2; pass++) { const sm2 = rs.map((_, i) => { let a = 0; for (let j = -4; j <= 4; j++) a += rs[(i + j + K) % K]; return a / 9; }); for (let i = 0; i < K; i++) { const th = th0 - i / K * Math.PI * 2; let r = Math.min(sm2[i], rs[i] * 1.02); while (r > 20 && !safe(cx + r * Math.cos(th), cy + r * Math.sin(th))) r *= 0.98; rs[i] = r; } }
  return (q) => { const f2 = ((q % 1) + 1) % 1 * K, i = Math.floor(f2), u = f2 - i, r = rs[i % K] * (1 - u) + rs[(i + 1) % K] * u, th = th0 - q * Math.PI * 2; return [cx + r * Math.cos(th), cy + r * Math.sin(th)]; };
})();
function map(t, { ring = 1, ask = 0 } = {}) {
  const MS = (H - 220) / MAPD.h, MX = (W - MAPD.w * MS) / 2, MY = 70, mp = (x, y) => [MX + x * MS, MY + y * MS];
  let s = paper(C.stone) + `<g transform="translate(${MX} ${MY}) scale(${MS})">${MAPD.coast.map((d) => `<path d="${d}" fill="#efcf93" stroke="#d9b26a" stroke-width="${3 / MS}"/>`).join('')}</g>`;
  if (ring > 0) { const [mx, my] = mp(MOOL.x, MOOL.y), R = Math.hypot(W, H) * ring; let d = ''; for (let i = 0; i <= 160; i++) { const [x, y] = mp(...LAP(i / 160)); d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }
    s += `<clipPath id="grow"><circle cx="${mx}" cy="${my}" r="${R.toFixed(0)}"/></clipPath><path d="${d}Z" fill="none" stroke="${C.terra}" stroke-width="8" stroke-dasharray="4 20" stroke-linecap="round" clip-path="url(#grow)"/>`; }
  const [mx, my] = mp(MOOL.x, MOOL.y);
  s += `<circle cx="${mx}" cy="${my}" r="16" fill="${C.terra}"/><circle cx="${mx}" cy="${my}" r="7" fill="#fff"/>`;
  if (ask > 0) { const [qx, qy] = mp(200, 140); s += `<g transform="translate(${qx} ${qy}) scale(${ask})"><circle r="90" fill="${C.paper}" stroke="${C.terra}" stroke-width="8"/><text x="0" y="40" text-anchor="middle" font-family="Fraunces" font-size="120" fill="${C.terra}">?</text></g>`; }
  const ringAt = (q) => mp(...LAP(q));
  return { s, mx, my, ringAt };
}
function stampLand(t, a, x, y, size = 1) {
  if (t < a) return ''; const land = a + 0.3, k = clamp((t - a) / 0.3), sc = (t >= land ? 1 + 0.07 * Math.exp(-(t - land) * 14) * Math.cos((t - land) * 42) : 3 - 2 * k * k) * size;
  return `<g transform="translate(${x} ${y}) rotate(-14) scale(${sc})" opacity="${Math.min(1, k * 1.6)}"><circle r="104" fill="${C.paper}"/><circle r="104" fill="${C.terra}" opacity="0.12"/><circle r="104" fill="none" stroke="${C.terra}" stroke-width="10"/><circle r="84" fill="none" stroke="${C.terra}" stroke-width="3"/>
    <text x="0" y="-18" text-anchor="middle" font-family="Fraunces" font-size="74" fill="${C.terra}">1</text><text x="0" y="40" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="21" fill="${C.terra}" letter-spacing="1">MOOLOOLABA</text></g>`;
}
function titleStamp(t, a, x, y, size = 1) {
  if (t < a) return ''; const land = a + 0.4, k = ease(a, land, t), sz = (t >= land ? 1 - 0.05 * Math.exp(-(t - land) * 12) * Math.cos((t - land) * 38) : 1.6 - 0.6 * k) * size;
  return `<g transform="translate(${x} ${y}) rotate(-4) scale(${sz})" opacity="${Math.min(1, k * 1.5)}"><rect x="-430" y="-130" width="860" height="230" rx="30" fill="#2a1d10" opacity="0.16" transform="translate(10 12)"/>
    <rect x="-430" y="-130" width="860" height="230" rx="30" fill="${C.paper}" stroke="${C.terra}" stroke-width="10"/><rect x="-408" y="-108" width="816" height="186" rx="22" fill="none" stroke="${C.terra}" stroke-width="3" stroke-dasharray="10 8"/>
    <text x="0" y="28" text-anchor="middle" font-family="Fraunces" font-size="138" fill="${C.deep}">Gran's Van</text></g>`;
}
const GROUND = H * 0.86, SC = 0.56;
const bob = (t, k = 1) => -5 * k * Math.abs(Math.sin(t / BEAT * Math.PI)); // a little nod along to the beat
const cast = (t, o = {}) => {
  const m = 0, wave = o.wave ? 80 - 150 + 16 * Math.sin(t * 9) : 80;
  return P.gran({ x: o.gx ?? W * 0.34, y: GROUND + bob(t), scale: SC, facing: 1, t, blink: blink(0.3, t), mouth: m, arm: o.wave ? wave : o.garm ?? 80, ...(o.gran || {}) })
    + P.ruby({ x: o.rx ?? W * 0.52, y: GROUND + bob(t + 0.12), scale: SC * REL.ruby, facing: -1, t, blink: blink(1.4, t), mouth: m * 0.9, arm: o.wave ? 80 - 140 + 16 * Math.sin(t * 9 + 1) : 80, ...(o.ruby || {}) })
    + P.sam({ x: o.sx ?? W * 0.66, y: GROUND + 6 + bob(t + 0.24), scale: SC * REL.sam, facing: -1, t, blink: blink(2.2, t), mouth: m * 0.9, arm: o.wave ? 80 - 150 + 16 * Math.sin(t * 9 + 2) : 80, ...(o.sam || {}) });
};
// the eight landscapes from the journey reel, drawn portrait and dealt as postcards
const g = (fill, d, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const hills = (y, amp, fill, seed, n = 3) => { let d = `M0 ${PH} L0 ${y}`; for (let x = 0; x <= PW; x += 30) d += ` L${x} ${(y - amp * (0.5 + 0.5 * Math.sin(x / (PW / n) * Math.PI + seed))).toFixed(1)}`; return g(fill, d + ` L${PW} ${PH} Z`); };
const sun = (x, y, r, fill = '#f2b33d') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const waves = (y, fill, amp = 14, seed = 0) => { let d = `M0 ${PH} L0 ${y}`; for (let x = 0; x <= PW; x += 20) d += ` L${x} ${(y + Math.sin(x / 40 + seed) * amp).toFixed(1)}`; return g(fill, d + ` L${PW} ${PH} Z`); };
const palm = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0 C10 -80 20 -160 0 -240" stroke="#7a5a3a" stroke-width="22" fill="none" stroke-linecap="round"/>${[-60, -20, 20, 60, 100].map((a) => `<path d="M0 -240 q${70 * Math.cos(a * Math.PI / 180)} ${-40 + 60 * Math.sin(a * Math.PI / 180) - 30} ${140 * Math.cos(a * Math.PI / 180)} ${30 + 60 * Math.sin(a * Math.PI / 180)}" stroke="#3f8f5a" stroke-width="26" fill="none" stroke-linecap="round"/>`).join('')}</g>`;
const LAND = [
  ['Beaches', () => `<rect width="${PW}" height="${PH}" fill="#bfe6f2"/>${sun(830, 760, 100)}${waves(1080, '#38a2c2', 16)}${waves(1180, '#7fd0de', 10, 2)}${hills(1380, 40, '#efd9a8', 1, 2)}`],
  ['Reefs', () => `<rect width="${PW}" height="${PH}" fill="#2f8fb8"/><rect y="${PH * 0.45}" width="${PW}" height="${PH}" fill="#2a7aa6"/>${[0, 1, 2, 3, 4, 5].map((i) => `<g transform="translate(${90 + i * 180} ${1500 - (i % 2) * 60})">${[-40, -15, 10, 35].map((a) => `<path d="M0 0 q${a} -120 ${a * 1.6} -${180 + (i % 3) * 40}" stroke="${['#f28b6b', '#f7c96a', '#d86e9a'][i % 3]}" stroke-width="22" fill="none" stroke-linecap="round"/>`).join('')}</g>`).join('')}${[[300, 800], [700, 1000], [500, 1180]].map(([x, y], i) => `<g transform="translate(${x} ${y}) scale(${i % 2 ? -1 : 1} 1)"><ellipse rx="70" ry="38" fill="#f2b33d"/><path d="M60 0 L110 -36 L110 36 Z" fill="#f2b33d"/><circle cx="-36" cy="-8" r="8" fill="${C.ink}"/></g>`).join('')}${hills(1700, 30, '#e8d6a8', 3)}`],
  ['Red deserts', () => `<rect width="${PW}" height="${PH}" fill="#f6c58f"/>${sun(260, 760, 110, '#fff2c8')}${hills(1150, 120, '#d9733f', 0.5, 2)}${hills(1350, 90, '#c25a2e', 2, 3)}${hills(1600, 60, '#a8461f', 4, 2)}${[160, 520, 880].map((x) => `<g transform="translate(${x} 1640)">${[-50, -25, 0, 25, 50].map((a) => `<path d="M0 0 l${a} -90" stroke="#c9b26a" stroke-width="10" stroke-linecap="round"/>`).join('')}</g>`).join('')}`],
  ['Rainforests', () => `<rect width="${PW}" height="${PH}" fill="#2f6b45"/>${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="M${i * 170 - 40} 0 C${i * 170 + 20} 500 ${i * 170 - 60} 900 ${i * 170 + 10} 1300" stroke="#5a3d2a" stroke-width="${30 + (i % 3) * 14}" fill="none"/>`).join('')}${Array.from({ length: 22 }, (_, i) => { const x = (i * 197) % PW, y = 300 + ((i * 331) % 1400), r = (i * 37) % 360; return `<ellipse cx="${x}" cy="${y}" rx="120" ry="44" transform="rotate(${r} ${x} ${y})" fill="${['#3f8f5a', '#57a86b', '#2f7a4c'][i % 3]}"/>`; }).join('')}${[200, 800].map((x) => `<path d="M${x} 0 Q${x + 40} 400 ${x - 20} 800" stroke="#4c8a3a" stroke-width="8" fill="none"/>`).join('')}`],
  ['Snow country', () => `<rect width="${PW}" height="${PH}" fill="#d8ecf6"/>${hills(1000, 260, '#ffffff', 1.2, 2)}${hills(1250, 150, '#eef5fa', 3.4, 3)}${[230, 760].map((x, i) => `<g transform="translate(${x} 1560)"><path d="M0 0 C${i ? 30 : -30} -120 ${i ? -40 : 40} -220 ${i ? 20 : -20} -340 M${i ? 5 : -5} -200 q${i ? 80 : -80} -40 ${i ? 120 : -120} -120" stroke="#cfc2b2" stroke-width="26" fill="none" stroke-linecap="round"/><ellipse cx="${i ? 60 : -60}" cy="-380" rx="140" ry="70" fill="#6f9a6a"/></g>`).join('')}${hills(1700, 30, '#ffffff', 2)}`],
  ['Islands', () => `<rect width="${PW}" height="${PH}" fill="#c6ecf4"/>${sun(830, 720, 90)}${waves(1000, '#38a2c2', 10)}<ellipse cx="380" cy="1040" rx="260" ry="70" fill="#efd9a8"/>${palm(360, 1010, 1)}${palm(470, 1020, 0.7)}<ellipse cx="880" cy="1080" rx="120" ry="34" fill="#efd9a8"/>${waves(1250, '#2f8fb8', 14, 1)}`],
  ['Big cities', () => `<rect width="${PW}" height="${PH}" fill="#f6d8b8"/>${sun(540, 700, 150, '#f7b267')}${[[40, 160, 620], [210, 130, 820], [350, 170, 520], [530, 140, 900], [680, 160, 640], [850, 190, 760]].map(([x, w, h], i) => `<rect x="${x}" y="${1500 - h}" width="${w}" height="${h}" fill="${['#6b8fb5', '#4f6f93', '#7fa3c4'][i % 3]}"/>${Array.from({ length: Math.floor(h / 90) }, (_, r) => `<rect x="${x + 24}" y="${1500 - h + 40 + r * 90}" width="${w - 48}" height="30" fill="#fbe7b8" opacity="0.7"/>`).join('')}`).join('')}<rect y="1500" width="${PW}" height="${PH}" fill="#8a8f96"/><rect y="1600" width="${PW}" height="12" fill="#f2e6c8" stroke-dasharray="0"/>${Array.from({ length: 8 }, (_, i) => `<rect x="${i * 150 + 20}" y="1640" width="90" height="14" fill="#f7f1e1"/>`).join('')}`],
  ['Tiny towns', () => `<rect width="${PW}" height="${PH}" fill="#cfe9f0"/>${sun(830, 720, 90)}${hills(1200, 40, '#c9d79a', 1, 2)}<rect y="1380" width="${PW}" height="${PH}" fill="#d9c49a"/>${[[60, 260], [340, 300], [660, 260]].map(([x, w], i) => `<g><rect x="${x}" y="1040" width="${w}" height="340" fill="${['#f3d6a4', '#e8b4a0', '#bfd8c6'][i]}"/><path d="M${x - 20} 1210 L${x + w + 20} 1210 L${x + w} 1170 L${x} 1170 Z" fill="${C.terra}"/>${[0, 1, 2].map((p) => `<rect x="${x + 20 + p * (w - 40) / 2.5}" y="1210" width="8" height="170" fill="#7a5a3a"/>`).join('')}<rect x="${x + w / 2 - 40}" y="1260" width="80" height="120" fill="#7a5a3a"/></g>`).join('')}<g transform="translate(960 1060)"><rect x="-8" y="0" width="16" height="320" fill="#8a8a8a"/><g>${[0, 60, 120, 180, 240, 300].map((a) => `<path d="M0 0 L${80 * Math.cos(a * Math.PI / 180)} ${80 * Math.sin(a * Math.PI / 180)}" stroke="#8a8a8a" stroke-width="10"/>`).join('')}</g></g>`],
  ['Sunburnt plains', () => `<rect width="${PW}" height="${PH}" fill="#f7dca0"/>${sun(300, 1120, 120, '#f7a64a')}<rect y="1250" width="${PW}" height="${PH}" fill="#e0b55a"/><rect y="1250" width="${PW}" height="26" fill="#c99a45"/>${[[180, 1300, 0.7], [820, 1330, 0.9], [560, 1270, 0.45]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 0 C-6 -90 10 -170 -4 -250 M-2 -170 q50 -30 70 -90" stroke="#efe6d6" stroke-width="22" fill="none" stroke-linecap="round"/><ellipse cx="-20" cy="-290" rx="120" ry="56" fill="#8aa36a"/><ellipse cx="70" cy="-250" rx="80" ry="40" fill="#7c9660"/></g>`).join('')}${Array.from({ length: 26 }, (_, i) => { const x = (i * 211) % PW, y = 1420 + ((i * 97) % 260); return `<path d="M${x} ${y} l-14 -40 M${x} ${y} l0 -48 M${x} ${y} l14 -40" stroke="#c48d32" stroke-width="7" stroke-linecap="round"/>`; }).join('')}`],
];
const LI = Object.fromEntries(LAND.map(([n], i) => [n, i]));
// a landscape across the whole frame (the portrait art scaled to width, the same crop as the final chorus), a slow push-in,
// and a ground strip where the cast stand
const GROUNDS = { 'Red deserts': '#b9542a', Rainforests: '#3d5f33', 'Snow country': '#f4f9fc', 'Big cities': '#7d838b', 'Tiny towns': '#d9c49a', Beaches: '#efd9a8', 'Sunburnt plains': '#d9a64a' };
function land(name, t, from, len, { road = false, rain = false } = {}) {
  const sc = W / PW, z = 1 + 0.05 * clamp((t - from) / len), gy = GROUND - 34;
  let s = `<g transform="translate(${W / 2} ${H / 2}) scale(${z}) translate(${-W / 2} ${-H / 2})"><g transform="translate(0 ${-1080 * sc + 40}) scale(${sc})">${LAND[LI[name]][1]()}</g>`;
  let d = `M0 ${H} L0 ${gy}`; for (let x = 0; x <= W; x += 40) d += ` L${x} ${(gy + Math.sin(x / 170 + name.length) * 7).toFixed(1)}`;
  s += `<path d="${d} L${W} ${H} Z" fill="${GROUNDS[name] || C.sand}"/>`;
  if (road) s += `<path d="M0 ${GROUND - 14} L${W} ${GROUND - 14} L${W} ${GROUND + 40} L0 ${GROUND + 40} Z" fill="#9c4322"/>${Array.from({ length: 12 }, (_, i) => `<rect x="${((i * 190 - t * 260) % (W + 190) + W + 190) % (W + 190) - 190}" y="${GROUND + 10}" width="90" height="8" rx="4" fill="#d98a5a"/>`).join('')}`;
  s += '</g>';
  if (rain) for (let i = 0; i < 90; i++) { const x = (i * 263 + t * 120) % (W + 100) - 50, y = ((i * 149) + t * 1500) % (H + 120) - 60; s += `<path d="M${x.toFixed(0)} ${y.toFixed(0)} l-10 34" stroke="#d6ecf4" stroke-width="4" stroke-linecap="round" opacity="0.6"/>`; }
  return s;
}
// the moment a sung word starts (from the real word times), so pictures change on the word
const wordT = (sec, word, fallback) => { const w = LYR.filter((l) => l.sec === sec).flatMap((l) => l.words).find((x) => x.w.toLowerCase().replace(/[^a-z]/g, '').startsWith(word)); return w ? w.s - 0.12 : fallback; };
function postcard(i, x, y, w, rot, k) {
  if (k <= 0) return ''; const h = w * 1.42, [name, draw] = LAND[i], sc = w / PW;
  return `<g transform="translate(${x} ${y + (1 - k) * 260}) rotate(${rot * k}) scale(${0.6 + 0.4 * k})" opacity="${Math.min(1, k * 2)}">
    <rect x="${-w / 2 - 14}" y="${-h / 2 - 14}" width="${w + 28}" height="${h + 90}" rx="10" fill="#2a1d10" opacity="0.18" transform="translate(10 12)"/>
    <rect x="${-w / 2 - 14}" y="${-h / 2 - 14}" width="${w + 28}" height="${h + 90}" rx="10" fill="${C.paper}"/>
    <clipPath id="pc${i}"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}"/></clipPath>
    <g clip-path="url(#pc${i})"><g transform="translate(${-w / 2} ${-h / 2 - (PH * sc - h) / 2}) scale(${sc})">${draw()}</g></g>
    <text x="0" y="${h / 2 + 52}" text-anchor="middle" font-family="Patrick Hand" font-size="${w * 0.14}" fill="${C.ink}">${E(name)}</text></g>`;
}

// ---- the sections
function intro(t) {
  let s = beach(t, 0, S.v1);
  const vx = -500 + ease(0.6, 4.2, t) * (W * 0.72 + 500);
  s += P.van({ x: vx, y: GROUND, scale: 0.72, facing: 1, roll: vx * 0.6, t });
  s += titleStamp(t, 4.6, W / 2, 300);
  // Jeff, 25 Dec: something small after the title so the intro doesn't sit still: the first episode's date, as a ticket
  const k = ease(5.5, 5.9, t), pop = k < 1 ? 0.6 + 0.4 * k + Math.sin(k * Math.PI) * 0.12 : 1;
  if (t > 5.5) s += `<g transform="translate(${W / 2} 452) rotate(2.5) scale(${pop.toFixed(3)})" opacity="${Math.min(1, k * 1.6).toFixed(2)}"><rect x="-370" y="-46" width="740" height="92" rx="46" fill="#2a1d10" opacity="0.14" transform="translate(6 8)"/><rect x="-370" y="-46" width="740" height="92" rx="46" fill="${C.deep}"/><text x="0" y="16" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="44" fill="#fff">Episode 1 · Monday 4 January</text></g>`;
  return s;
}
function verse1(t) {
  const k = Math.min(3, Math.floor((t - S.v1) / (BAR * 2))), a = S.v1 + k * BAR * 2, m = singing(t);
  let s = land(['Red deserts', 'Rainforests', 'Beaches', 'Tiny towns'][k], t, a, BAR * 2);
  if (k === 0) s += P.gran({ x: W / 2, y: H * 1.02, scale: 1.1, facing: 1, t, blink: blink(0.3, t), mouth: m, arm: 80 - 60 * ease(a, a + 0.6, t) });
  if (k === 1) s += P.ruby({ x: W / 2, y: H * 1.02, scale: 1.1 * REL.ruby * 1.25, facing: -1, t, blink: blink(1.4, t), mouth: m, write: 1 });
  if (k === 2) s += P.sam({ x: W / 2, y: H * 1.02, scale: 1.1 * REL.sam * 1.5, facing: 1, t, blink: blink(2.2, t), mouth: m, binocs: ease(a + 0.2, a + 0.6, t), arm: 80 - 192 * ease(a + 0.2, a + 0.6, t), look: Math.sin((t - a) * 1.4) * 0.6 });
  if (k === 3) {
    const vx = W * 0.72, hop = (who) => { const b = Math.floor((t - a) / BEAT); return b >= who && b < who + 1 ? -40 * Math.sin(((t - a) / BEAT - b) * Math.PI) : 0; };
    s += P.van({ x: vx, y: GROUND, scale: 0.72, facing: -1, roll: 0, t });
    s += cast(t, { sing: 1, gran: { y: GROUND + hop(0) }, ruby: { y: GROUND + hop(1) }, sam: { y: GROUND + 6 + hop(2) }, gx: W * 0.18, rx: W * 0.32, sx: W * 0.44 });
  }
  return s;
}
function chorus1(t) {
  const { s: m, mx, my, ringAt } = map(t, { ring: ease(S.c1 + 0.2, S.c1 + 2.2, t) });
  // a full lap of the ring (round the top first, the way the season goes), easing out of Mooloolaba and back into it
  const k = ease(S.c1 + 1.2, S.v2 - 0.6, t), q = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const [vx, vy] = ringAt(q), [ax] = ringAt(Math.max(0, q - 0.004)), [bx] = ringAt(Math.min(1, q + 0.004));
  const moving = q > 0.001 && q < 0.999, b = moving ? Math.abs(Math.sin((t - S.c1) / BEAT * Math.PI)) * 10 : 0;
  return m + P.van({ x: vx, y: vy - 8 - b, scale: 0.2, facing: bx >= ax ? 1 : -1, roll: q * 9000, t }) + `<g transform="translate(${mx - 330} ${my - 120})"><rect x="0" y="0" width="250" height="64" rx="32" fill="${C.paper}" stroke="${C.edge}" stroke-width="3"/><text x="125" y="44" text-anchor="middle" font-family="Patrick Hand" font-size="40" fill="${C.ink}">Mooloolaba</text></g>`;
}
function verse2(t) {
  const tRain = wordT('v2', 'rainforest', S.v2 + BAR), tSand = wordT('v2', 'sandy', S.v2 + BAR * 2), tPlain = wordT('v2', 'sunburnt', S.v2 + BAR * 3),
    tStamp = wordT('v2', 'stamp', S.v2 + BAR * 4), tWave = wordT('v2', 'wave', S.v2 + BAR * 6);
  const drive = (a, b, from = -500, to = W + 500, facing = 1, scale = 0.62) => { const vx = from + (to - from) * clamp((t - a) / (b - a)); return P.van({ x: vx, y: GROUND, scale, facing, roll: vx * 0.6 * facing, t }); };
  let s;
  if (t < tRain) s = land('Red deserts', t, S.v2 - 0.2, tRain - S.v2, { road: true }) + drive(S.v2 - 0.4, tRain + 0.6, W * 0.05, W * 0.75);
  else if (t < tSand) s = land('Rainforests', t, tRain, tSand - tRain, { rain: true }) + P.van({ x: W * 0.7, y: GROUND, scale: 0.62, facing: -1, t })
    + cast(t, { sing: 1, gx: W * 0.22, rx: W * 0.36, sx: W * 0.48, sam: { lookY: -0.5 }, ruby: { lookY: -0.4 } });
  else if (t < tPlain) s = land('Beaches', t, tSand, tPlain - tSand) + cast(t, { sing: 1, gx: W * 0.3, rx: W * 0.46, sx: W * 0.6 });
  else if (t < tStamp) s = land('Sunburnt plains', t, tPlain, tStamp - tPlain) + drive(tPlain - 0.3, tStamp + 0.8, W + 300, W * 0.2, -1, 0.5);
  else if (t < tWave) {
    const f = ease(tStamp, tStamp + 0.4, t);
    s = paper('#e9dcc2') + `<g opacity="${f}"><rect x="${W * 0.27}" y="${H * 0.1}" width="${W * 0.46}" height="${H * 0.66}" rx="18" fill="${C.deep}"/><rect x="${W * 0.27 + 22}" y="${H * 0.1 + 22}" width="${W * 0.46 - 44}" height="${H * 0.66 - 44}" rx="10" fill="${C.paper}"/>`
      + Array.from({ length: 12 }, (_, i) => { const cx = W * 0.27 + 22 + (W * 0.46 - 44) * ((i % 4) + 0.5) / 4, cy = H * 0.1 + 150 + (H * 0.66 - 172) * (Math.floor(i / 4) + 0.5) / 3; return i ? `<circle cx="${cx}" cy="${cy}" r="58" fill="none" stroke="#d6c9a8" stroke-width="5" stroke-dasharray="10 9"/>` : ''; }).join('') + '</g>';
    s += `<g opacity="${f}"><rect x="${W * 0.27 + 22}" y="${H * 0.1 + 22}" width="${W * 0.46 - 44}" height="96" fill="${C.paper}"/><text x="${W / 2}" y="${H * 0.1 + 92}" text-anchor="middle" font-family="Fraunces" font-size="62" fill="${C.deep}">My Gran's Van Passport</text><line x1="${W * 0.27 + 70}" y1="${H * 0.1 + 122}" x2="${W * 0.73 - 70}" y2="${H * 0.1 + 122}" stroke="${C.edge}" stroke-width="3"/>
      <text x="${W / 2}" y="${H * 0.1 + H * 0.66 + 70}" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="40" fill="${C.ink}">Stamp 1 of 52</text></g>`;
    s += stampLand(t, tStamp + 0.3, W * 0.27 + 22 + (W * 0.46 - 44) / 8, H * 0.1 + 150 + (H * 0.66 - 172) / 6, 0.62);
  } else s = land('Tiny towns', t, tWave, S.c2 - tWave) + cast(t, { wave: 1, sing: 1 }) + P.van({ x: W * 0.84, y: GROUND, scale: 0.6, facing: -1, t });
  for (const c of [tRain, tSand, tPlain, tStamp, tWave]) s += wipe(t, c - 0.1, C.paper, 0.22);
  return s;
}
function chorus2(t) {
  const mid = S.c2 + BAR * 4, snow = t < mid;
  return land(snow ? 'Snow country' : 'Big cities', t, snow ? S.c2 : mid, BAR * 4) + P.van({ x: W * 0.82, y: GROUND, scale: 0.6, facing: -1, t })
    + chorus2Cast(t);
}
// Jeff, 25 Dec: not four waves. One beat of business a bar: snow — look round, Gran points at the peaks, Ruby writes and
// Sam spots something, all three hop on the beats; city — Gran waves to us, Ruby points up at the towers, Ruby and Sam hop,
// then everyone waves goodbye to the chorus
function chorus2Cast(t) {
  const b = Math.floor((t - S.c2) / BAR), u = (t - S.c2) / BAR - b, beat = (t - S.c2 - b * BAR) / BEAT;
  const hop = (who) => { const k = beat - who; return k > 0 && k < 1 ? -46 * Math.sin(k * Math.PI) : 0; };
  const up = ease(0, 0.15, u) * (1 - ease(0.85, 1, u)), waveArm = (ph) => 80 - 150 * up + 16 * Math.sin(t * 9 + ph) * up;
  const o = { gran: {}, ruby: {}, sam: {} };
  if (b === 0) { o.gran.look = Math.sin(u * 6) * 0.6; o.ruby.look = Math.sin(u * 6 + 1) * 0.6; o.sam.lookY = -0.4; }
  if (b === 1) { o.gran.point = up; o.gran.arm = 80 - 115 * up; o.ruby.lookY = -0.5; o.sam.lookY = -0.5; }
  if (b === 2) { o.ruby.write = up; o.sam.binocs = up; o.sam.arm = 80 - 192 * up; }
  if (b === 3) { o.gran.y = hop(0); o.ruby.y = hop(1); o.sam.y = hop(2); }
  if (b === 4) { o.gran.arm = waveArm(0); }
  if (b === 5) { o.ruby.point = up; o.ruby.arm = 80 - 125 * up; o.ruby.facing = 1; o.gran.lookY = -0.6; o.sam.lookY = -0.6; }
  if (b === 6) { o.ruby.y = hop(1); o.sam.y = hop(2); }
  if (b === 7) { o.gran.arm = waveArm(0); o.ruby.arm = waveArm(1); o.sam.arm = waveArm(2); }
  const gy = o.gran.y || 0, ry = o.ruby.y || 0, sy = o.sam.y || 0; delete o.gran.y; delete o.ruby.y; delete o.sam.y;
  return P.gran({ x: W * 0.34, y: GROUND + bob(t) + gy, scale: SC, facing: 1, t, blink: blink(0.3, t), ...o.gran })
    + P.ruby({ x: W * 0.52, y: GROUND + bob(t + 0.12) + ry, scale: SC * REL.ruby, facing: -1, t, blink: blink(1.4, t), ...o.ruby })
    + P.sam({ x: W * 0.66, y: GROUND + 6 + bob(t + 0.24) + sy, scale: SC * REL.sam, facing: -1, t, blink: blink(2.2, t), ...o.sam });
}
// THE BRIDGE (Jeff, 25 Dec: "the image is still for the entire bridge"): four pictures, one per line, cut on its first word.
// "Every place has a story to tell" a campfire by the van · "Old as the hills…" moonlit hills, then on "ocean" the swell
// rolling in under the moon · "Listen close…" Sam up close, a shooting star on "hear" · "Something true…" the sun comes up
const NIGHT = (k = 1) => `<rect width="${W}" height="${H}" fill="${C.night}" opacity="${(0.72 * k).toFixed(2)}"/>`;
const STARS = (t, k = 1, n = 70) => { let s = ''; for (let i = 0; i < n; i++) { const x = (i * 271) % W, y = (i * 137) % (H * 0.5), tw = 0.5 + 0.5 * Math.sin(t * 2 + i); s += `<circle cx="${x}" cy="${y}" r="${1.5 + (i % 3)}" fill="#fff" opacity="${((0.5 + 0.5 * tw) * k).toFixed(2)}"/>`; } return s; };
const MOON = (x, y, r = 56, k = 1) => `<circle cx="${x}" cy="${y}" r="${r * 1.6}" fill="#fff6d8" opacity="${(0.12 * k).toFixed(2)}"/><circle cx="${x}" cy="${y}" r="${r}" fill="#fff6d8" opacity="${k}"/>`;
function fire(x, y, t) {
  const f = (i) => 0.85 + 0.15 * Math.sin(t * 13 + i * 2.1);
  let s = `<ellipse cx="${x}" cy="${y - 20}" rx="260" ry="120" fill="#ffb347" opacity="0.13"/>`;
  s += `<rect x="${x - 70}" y="${y - 18}" width="140" height="20" rx="10" fill="#6b4a2f" transform="rotate(-12 ${x} ${y})"/><rect x="${x - 70}" y="${y - 18}" width="140" height="20" rx="10" fill="#5a3d26" transform="rotate(12 ${x} ${y})"/>`;
  s += `<path d="M${x - 46} ${y - 10} Q${x - 40} ${y - 90 * f(1)} ${x} ${y - 150 * f(2)} Q${x + 42} ${y - 90 * f(3)} ${x + 46} ${y - 10}Z" fill="#f2903d"/><path d="M${x - 24} ${y - 10} Q${x - 18} ${y - 60 * f(4)} ${x} ${y - 96 * f(5)} Q${x + 20} ${y - 60 * f(6)} ${x + 24} ${y - 10}Z" fill="#f7d26a"/>`;
  for (let i = 0; i < 9; i++) { const k = ((t * 0.6 + i / 9) % 1); s += `<circle cx="${(x + Math.sin(i * 7 + t * 2) * 30 * k + (i - 4) * 6).toFixed(1)}" cy="${(y - 120 - k * 360).toFixed(1)}" r="${(4 - 3 * k).toFixed(1)}" fill="#ffd27a" opacity="${(1 - k).toFixed(2)}"/>`; }
  return s;
}
function swell(t, k = 1) { // moonlit sea: rolling bands and a shimmering path under the moon
  let s = `<rect y="${H * 0.52}" width="${W}" height="${H * 0.48}" fill="#21406f" opacity="${k}"/>`;
  for (let r = 0; r < 7; r++) { const y0 = H * 0.55 + r * r * 9 + r * 22, amp = 6 + r * 3, ph = t * (0.9 + r * 0.12) + r; let d = `M0 ${H}`; for (let x = 0; x <= W; x += 30) d += ` L${x} ${(y0 + Math.sin(x / (130 + r * 30) + ph) * amp).toFixed(1)}`; s += `<path d="${d} L${W} ${H}Z" fill="${['#2a4b7d', '#2f5689', '#356195', '#3b6ba0', '#4276ab', '#4a80b4', '#548bbd'][r]}" opacity="${(0.9 * k).toFixed(2)}"/>`; }
  for (let i = 0; i < 26; i++) { const y = H * 0.56 + i * 17, w = 30 + i * 9, o = 0.35 + 0.35 * Math.sin(t * 3 + i * 1.7); s += `<rect x="${(W * 0.72 - w / 2 + Math.sin(t * 2 + i) * 14).toFixed(1)}" y="${y}" width="${w}" height="5" rx="2.5" fill="#fff6d8" opacity="${(o * k).toFixed(2)}"/>`; }
  return s;
}
function bridge(t) {
  const L = ['every', 'old', 'listen', 'something'].map((w, i) => wordT('br', w, S.br + BAR * 2 * i) - 0.1);
  const tOcean = wordT('br', 'ocean', L[1] + BAR), tHear = wordT('br', 'hear', L[2] + BAR);
  let s;
  if (t < L[1]) { // a campfire by the van, the three of them round it, Gran telling it
    s = land('Red deserts', t, S.br, L[1] - S.br) + NIGHT(0.8) + STARS(t) + MOON(W * 0.84, H * 0.15)
      + P.van({ x: W * 0.9, y: GROUND, scale: 0.6, facing: -1, t }) + `<g transform="translate(${W * 0.47} ${GROUND + 4}) scale(1.7) translate(${-W * 0.47} ${-(GROUND + 4)})">${fire(W * 0.47, GROUND + 4, t)}</g>`
      + P.gran({ x: W * 0.3, y: GROUND, scale: SC, facing: 1, t, blink: blink(0.3, t), arm: -10 + 18 * Math.sin(t * 1.6), lookY: 0.1 })
      + P.ruby({ x: W * 0.62, y: GROUND, scale: SC * REL.ruby, facing: -1, t, blink: blink(1.4, t), look: -0.4 })
      + P.sam({ x: W * 0.71, y: GROUND + 6, scale: SC * REL.sam, facing: -1, t, blink: blink(2.2, t), look: -0.4 })
      + `<rect width="${W}" height="${H}" fill="#ff9a3d" opacity="0.06"/>`;
  } else if (t < tOcean) { // old as the hills: the ranges under the moon, drifting
    const k = clamp((t - L[1]) / (tOcean - L[1]));
    s = `<g transform="translate(${-60 * k} 0)">` + land('Red deserts', t, L[1], tOcean - L[1]) + '</g>' + NIGHT(0.78) + STARS(t, 1, 90) + MOON(W * (0.3 + 0.1 * k), H * 0.2, 70);
  } else if (t < L[2]) { // …and the ocean swell
    s = `<rect width="${W}" height="${H}" fill="${C.night}"/>` + STARS(t, 1, 90) + MOON(W * 0.72, H * 0.2, 70) + swell(t);
  } else if (t < L[3]) { // listen close: Sam up close, eyes on the sky; a shooting star on "hear"
    s = land('Red deserts', t, L[2], L[3] - L[2]) + NIGHT(0.82) + STARS(t, 1, 90)
      + P.sam({ x: W * 0.62, y: H * 1.02, scale: 1.1 * REL.sam * 1.5, facing: -1, t, blink: blink(2.2, t), lookY: -0.8, look: -0.3 });
    const k = clamp((t - tHear) / 0.9); if (k > 0 && k < 1) s += `<path d="M${W * 0.15 + k * 520} ${H * 0.12 + k * 170} l-${300} -${98}" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity="${(1 - k).toFixed(2)}"/><circle cx="${W * 0.15 + k * 520}" cy="${H * 0.12 + k * 170}" r="7" fill="#fff"/>`;
  } else { // something true, waiting for you: the sun comes up over the desert, the van and all three watching it
    const up = ease(L[3], S.c3, t);
    s = land('Red deserts', t, L[3], S.c3 - L[3]) + `<rect width="${W}" height="${H}" fill="#f7a64a" opacity="${(0.18 * up).toFixed(2)}"/>` + NIGHT(1 - up) + STARS(t, 1 - up)
      + `<circle cx="${W * 0.62}" cy="${H * 0.66 - 300 * up}" r="${180}" fill="#ffd27a" opacity="${(0.25 * up).toFixed(2)}"/><circle cx="${W * 0.62}" cy="${H * 0.66 - 300 * up}" r="${95}" fill="#f6c14e" opacity="${up.toFixed(2)}"/>`
      + P.van({ x: W * 0.8, y: GROUND, scale: 0.6, facing: -1, t })
      + cast(t, { gx: W * 0.16, rx: W * 0.29, sx: W * 0.4, gran: { lookY: -0.3 }, ruby: { write: 1, facing: 1 }, sam: { lookY: -0.3, facing: 1 } });
  }
  for (const c of [L[1], tOcean, L[2], L[3]]) s += wipe(t, c - 0.1, C.night, 0.22);
  return s;
}
function chorus3(t) {
  const half = BAR / 2, i = Math.floor((t - S.c3) / half) % LAND.length;
  let s = `<g transform="translate(${W / 2} ${H / 2}) rotate(90) translate(${-PH / 2} ${-PW / 2})"></g>`;
  const sc = W / PW; s = `<g transform="translate(0 ${-1080 * sc + 40}) scale(${sc})">${LAND[i][1]()}</g>`;
  const vx = W * 0.15 + W * 0.7 * clamp((t - S.c3) / SEC);
  if (!['Reefs', 'Islands', 'Beaches'].includes(LAND[i][0])) s += P.van({ x: vx, y: GROUND, scale: 0.62, facing: 1, roll: t * 900, t });
  s += `<text x="${W / 2}" y="170" text-anchor="middle" font-family="Fraunces" font-size="96" fill="#fff" stroke="${C.ink}" stroke-width="10" paint-order="stroke">${E(LAND[i][0])}</text>`;
  s += stampLand(t, S.c3 + BAR * 4, W * 0.86, H * 0.3, 1.2);
  for (let n = 0; n < 60; n++) { const st = S.c3 + BAR * 6; if (t < st) break; const f = (t - st), x = (n * 337) % W, y = -40 + ((f * (180 + (n % 5) * 40)) + n * 53) % (H + 80); s += `<rect x="${x}" y="${y}" width="16" height="10" rx="2" fill="${[C.terra, C.sun, C.ocean, C.green][n % 4]}" transform="rotate(${(f * 200 + n * 30) % 360} ${x} ${y})"/>`; }
  return s;
}
function outro(t) {
  const a = S.out;
  if (t < a + 2.8) { const { s } = map(t, { ring: 1, ask: pop(a + 0.5, t, 0.5) }); return s; }
  if (t < a + 5.4) return beach(t, a + 2.8, 2.6, 0.08) + P.gran({ x: W / 2, y: H * 1.02, scale: 1.1, facing: 1, t, blink: blink(0.3, t), mouth: singing(t), point: 1, arm: -30 });
  let s = beach(t, a + 5.4, DUR - a - 5.4);
  const vx = W * 0.5 + ease(a + 6, a + 8.4, t) * (W * 0.6 + 500);
  s += P.van({ x: vx, y: GROUND, scale: 0.72, facing: 1, roll: vx * 0.6, t });
  s += titleStamp(t, a + 6.2, W / 2, 300, 0.9);
  const k = ease(a + 7, a + 7.6, t);
  if (k > 0) s += `<g opacity="${k}"><rect x="${W / 2 - 330}" y="470" width="660" height="88" rx="44" fill="${C.deep}"/><text x="${W / 2}" y="528" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="44" fill="#fff">youtube.com/@GransVan</text>
    <rect x="${W / 2 - 300}" y="580" width="600" height="80" rx="40" fill="${C.paper}"/><text x="${W / 2}" y="633" text-anchor="middle" font-family="Patrick Hand" font-size="50" fill="${C.ink}">A new place every Monday</text></g>`;
  return s;
}
// TRANSITIONS (Jeff, 25 Dec: no page-turn wipes): cuts within a section land straight on the sung word; between sections
// the next picture dissolves in over 0.4 s, starting on the downbeat
function wipe() { return ''; }
const SECTIONS = [[0, intro], [S.v1, verse1], [S.c1, chorus1], [S.v2, verse2], [S.c2, chorus2], [S.br, bridge], [S.c3, chorus3], [S.out, outro]];
const XF = 0.4;
function frame(t) {
  let i = SECTIONS.length - 1; while (i > 0 && t < SECTIONS[i][0]) i--;
  const [a, fn] = SECTIONS[i], k = i > 0 ? (t - a) / XF : 1;
  // the incoming picture is drawn on its own and laid over as an image: resvg can crash on a semi-transparent group of these scenes
  const s = k < 1 ? SECTIONS[i - 1][1](t) + `<image href="data:image/png;base64,${render(fn(t)).toString('base64')}" x="0" y="0" width="${W}" height="${H}" opacity="${Math.max(0, k).toFixed(3)}"/>` : fn(t);
  return s + lyrics(t);
}
const render = (body) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>${body}</svg>`,
  { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();

const V2 = { rain: wordT('v2', 'rainforest', S.v2 + BAR), sand: wordT('v2', 'sandy', S.v2 + BAR * 2), plain: wordT('v2', 'sunburnt', S.v2 + BAR * 3), stamp: wordT('v2', 'stamp', S.v2 + BAR * 4), wave: wordT('v2', 'wave', S.v2 + BAR * 6) };
const BOARD = [['intro, Mooloolaba', 5.6], ['verse 1, Gran, red desert', S.v1 + 2], ['verse 1, Ruby, rainforest', S.v1 + BAR * 2 + 2], ['verse 1, Sam, the coast', S.v1 + BAR * 4 + 2], ['verse 1, one two three, country town', S.v1 + BAR * 6 + 3.2], ['chorus 1, the map', S.c1 + 5],
  ['verse 2, red dirt road', S.v2 + 0.9], ['verse 2, rainforest rain', V2.rain + 1], ['verse 2, sandy beach', V2.sand + 1], ['verse 2, sunburnt plain', V2.plain + 1.2], ['verse 2, stamp', V2.stamp + 1.6], ['verse 2, wave goodbye, country town', V2.wave + 1.5],
  ['chorus 2, snow country', S.c2 + 4], ['chorus 2, big city', S.c2 + BAR * 4 + 4], ['bridge, campfire', S.br + 2], ['bridge, hills', S.br + BAR * 2 + 1], ['bridge, ocean swell', S.br + BAR * 3 + 1], ['bridge, listen close', S.br + BAR * 4 + 2], ['bridge, sunrise', S.br + BAR * 7], ['final chorus', S.c3 + BAR * 4 + 1], ['final chorus, confetti', S.c3 + BAR * 7], ['outro, where to next', S.out + 1.6], ['outro, Gran at Mooloolaba', S.out + 4], ['end card', S.out + 8.2]];
// SRT=file: the sung words as YouTube captions, one cue a line, from the real word times (Boxing Day release, Jeff 25 Dec)
if (process.env.SRT) {
  const ts = (x) => { const ms = Math.round(x * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  const cues = LYR.map((l, i) => { const nx = LYR[i + 1]; const end = Math.min(l.end + 0.6, nx ? nx.start - 0.15 : DUR); return `${i + 1}\n${ts(Math.max(0, l.start - 0.1))} --> ${ts(end)}\n${l.text}\n`; });
  writeFileSync(process.env.SRT, cues.join('\n')); console.log('srt', cues.length); process.exit(0);
}
if (process.env.BOARD) { BOARD.forEach(([name, t], i) => writeFileSync(`${out}.${String(i).padStart(2, '0')}.png`, render(frame(t)))); writeFileSync(`${out}.board.json`, JSON.stringify(BOARD)); console.log('board', BOARD.length); }
else if (process.env.STILLS) { for (const t of process.env.STILLS.split(',').map(Number)) writeFileSync(`${out}.${t}.png`, render(frame(t))); console.log('stills'); }
else {
  // frames for this part (PART of PARTS) to a silent mp4; join and the song are added by the caller
  const parts = Number(PARTS), part = Number(PART), n = Math.ceil(DUR * FPS), a = Math.floor(n * part / parts), b = Math.floor(n * (part + 1) / parts);
  const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '19', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const w = (buf) => new Promise((r) => (ff.stdin.write(buf) ? r() : ff.stdin.once('drain', r)));
  for (let f = a; f < b; f++) await w(render(frame(f / FPS)));
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log('part', part, 'frames', a, b);
}
