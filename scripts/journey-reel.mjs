// "All the way around Australia" (24 Dec 2026, Muse's brief): the 4th follower-ad creative. Sells the YEAR, not one place:
// Australia drawn in paper, a dotted ring revealed outward from Mooloolaba in both directions at once (no direction,
// no stops, no pins but Mooloolaba: the route stays secret), then eight landscapes flash past with Gran's van driving
// through each (beaches, reefs, red deserts, rainforests, snow country, islands, big cities, tiny towns: all generic,
// no identifiable landmark; every type is truly in the season), "Every state and territory.", then stamp 1, Mooloolaba,
// and the end card. Theme only. SITE=… ADMIN_KEY=… FFMPEG=… node scripts/journey-reel.mjs out.mp4 (STILLS=…, COVER=…)
import { Resvg } from '@resvg/resvg-js';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from './puppets.mjs';
import { prop, FEET } from './scenery.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { SITE = 'https://www.sunnystories.co', ADMIN_KEY, FFMPEG = 'ffmpeg', LOCAL, COVER } = process.env;
const out = process.argv[2] || '/tmp/journey-reel.mp4';
const W = 1080, H = 1920, FPS = 25, T = '/tmp/journey-reel'; mkdirSync(T, { recursive: true });
const fonts = ['fraunces-700.ttf', 'patrick-hand-400.ttf', 'plus-jakarta-sans-600.ttf'].flatMap((f) => [join(here, '../content/fonts', f), join(here, f)]).filter(existsSync);
const E = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const pop = (a, t, d = 0.4) => { const k = clamp((t - a) / d); return k === 0 ? 0 : 1 + Math.sin(k * Math.PI * 1.5) * 0.16 * (1 - k) - (1 - k) * (1 - k) * 0.9; };
const REL = { gran: 1, ruby: 0.37 / 0.46, sam: 0.30 / 0.46 };
const C = { deep: '#306ca4', ocean: '#38a2c2', terra: '#d86e59', ink: '#1a2e3a', paper: '#fffdf6', edge: '#ddd3bd', sand: '#eadfc8', stone: '#fbf6ea', sun: '#f2d58a', green: '#5a9a45', soft: '#4a6070' };
const blink = (seed, t) => ((t + seed) % 3.7) < 0.13 ? 1 : 0;

const ep = LOCAL ? JSON.parse(readFileSync(LOCAL, 'utf8'))
  : await (await fetch(`${SITE}/api/episode?n=1`, { headers: { 'x-admin-key': ADMIN_KEY } })).json();
const get = (u, f) => { if (!u) return null; if (existsSync(u)) return u; execFileSync('curl', ['-sfL', u, '-o', f]); return f; };

// ---- timeline (seconds)
const MAP0 = 0, CARDS = 3.4, CARD = 1.05, NCARD = 8, ALL = CARDS + CARD * NCARD, STAMP = ALL + 2.0, E0 = STAMP + 2.4, DUR = E0 + 4.8, WIPE = 0.34;


// ---- places: Mooloolaba from episode 1 (always public), upright where we have it
const bgFile = (id) => {
  const img = ep.images?.[id] || {}, f = get(img.tall?.bg || img.bg, `${T}/bg-${id}.jpg`), o = `${T}/bgt-${id}.jpg`;
  if (f && !existsSync(o)) execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', f, '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-q:v', '2', o]);
  return f ? `data:image/jpeg;base64,${readFileSync(o).toString('base64')}` : null;
};
const BG = { s1: bgFile('s1'), s6: bgFile('s6') };
const bg = (id, t, from, len, drift = 0.06) => {
  const k = clamp((t - from) / len), z = 1 + drift * k;
  return BG[id] ? `<g transform="translate(${W / 2} ${H / 2}) scale(${z}) translate(${-W / 2} ${-H / 2})"><image href="${BG[id]}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/></g>` : `<rect width="${W}" height="${H}" fill="#bfe3ee"/>`;
};
const paper = (fill = C.stone) => `<rect width="${W}" height="${H}" fill="${fill}"/>`;
const torn = (y, fill, amp = 18, seed = 1) => { let d = `M0 ${y}`; for (let x = 0; x <= W; x += 36) d += ` L${x} ${(y + Math.sin(x / 61 + seed) * amp + Math.sin(x / 17 + seed * 3) * amp * 0.25).toFixed(1)}`; return `<path d="${d} L${W} ${H} L0 ${H} Z" fill="${fill}" filter="url(#lift)"/>`; };

// a big paper label for each moment, and a line under it (all words on screen: most parents watch muted)
function label(text, sub, t, a, y = 360) {
  const p = pop(a, t, 0.45); if (p <= 0) return '';
  const fs = text.length > 15 ? 84 : text.length > 12 ? 96 : 116, w = Math.min(W - 80, Math.max(text.length * fs * 0.54 + 120, 560));
  const sp = ease(a + 0.35, a + 0.7, t), sw = Math.min(W - 100, sub.length * 27 + 100);
  return `<g transform="translate(${W / 2} ${y}) rotate(-3) scale(${p})">
    <rect x="${-w / 2 + 10}" y="${-fs * 0.95 + 12}" width="${w}" height="${fs * 1.45}" rx="30" fill="#2a1d10" opacity="0.18"/>
    <rect x="${-w / 2}" y="${-fs * 0.95}" width="${w}" height="${fs * 1.45}" rx="30" fill="${C.paper}" stroke="${C.terra}" stroke-width="8"/>
    <text x="0" y="${fs * 0.22}" text-anchor="middle" font-family="Fraunces" font-size="${fs}" fill="${C.deep}">${E(text)}</text></g>
    ${sp > 0 ? `<g opacity="${sp}" transform="translate(0 ${(1 - sp) * 20})"><rect x="${W / 2 - sw / 2}" y="${y + fs * 0.62}" width="${sw}" height="84" rx="42" fill="${C.paper}" stroke="${C.edge}" stroke-width="3"/>
    <text x="${W / 2}" y="${y + fs * 0.62 + 58}" text-anchor="middle" font-family="Patrick Hand" font-size="56" fill="${C.ink}">${E(sub)}</text></g>` : ''}`;
}
function wipe(t, a, colour = C.terra) {
  const k = (t - a) / WIPE; if (k <= 0 || k >= 1) return '';
  const x = -W * 0.4 + k * W * 1.8, tear = (o) => Array.from({ length: 25 }, (_, i) => `${(x + o + Math.sin(i * 2.3) * 18).toFixed(0)},${(i * H / 24).toFixed(0)}`).join(' ');
  return `<polygon points="${tear(-W * 0.55)} ${tear(0).split(' ').reverse().join(' ')}" fill="${colour}"/><polygon points="${tear(-W * 0.55 - 26)} ${tear(-W * 0.55).split(' ').reverse().join(' ')}" fill="${C.paper}"/>`;
}
const head = (text, y, t, a, fill = C.deep, size = 150) => { const k = ease(a, a + 0.35, t); return k <= 0 ? '' : `<g opacity="${k}" transform="translate(0 ${(1 - k) * 40})"><text x="${W / 2}" y="${y}" text-anchor="middle" font-family="Fraunces" font-size="${size}" fill="${fill}" letter-spacing="-4">${E(text)}</text></g>`; };

// ---- the end card: Gran's van, the show, who it's for and when
function endCard(t) {
  let s = bg('s1', t, E0, DUR - E0, 0.03);
  const vk = ease(E0 + 0.1, E0 + 1.5, t), vx = -500 + vk * (W / 2 + 500);
  s += P.van({ x: vx, y: H * 0.84, scale: 0.78, facing: 1, roll: vx * 0.6, t: vk < 1 ? t : 0 });
  const st = E0 + 1.3, land = st + 0.45;
  if (t > st) {
    const drop = ease(st, land, t), hit = t >= land, sq = hit ? 1 - 0.05 * Math.exp(-(t - land) * 12) * Math.cos((t - land) * 38) : 1, sz = (hit ? 1 : 1.6 - 0.6 * drop) * sq;
    s += `<g transform="translate(${W / 2} 430) rotate(-4) scale(${sz})" opacity="${Math.min(1, drop * 1.5)}">
      <rect x="-430" y="-130" width="860" height="230" rx="30" fill="#2a1d10" opacity="0.16" transform="translate(10 12)"/>
      <rect x="-430" y="-130" width="860" height="230" rx="30" fill="${C.paper}" stroke="${C.terra}" stroke-width="10"/>
      <rect x="-408" y="-108" width="816" height="186" rx="22" fill="none" stroke="${C.terra}" stroke-width="3" stroke-dasharray="10 8"/>
      <text x="0" y="28" text-anchor="middle" font-family="Fraunces" font-size="138" fill="${C.deep}">Gran's Van</text></g>`;
  }
  const pill = (text, y, a, dark = false, fs = 54) => { const k = ease(a, a + 0.4, t); if (k <= 0) return ''; const w = Math.min(W - 80, text.length * fs * 0.5 + 110);
    return `<g opacity="${k}" transform="translate(0 ${(1 - k) * 16})"><rect x="${W / 2 - w / 2}" y="${y - fs - 14}" width="${w}" height="${fs + 52}" rx="${(fs + 52) / 2}" fill="${dark ? C.deep : C.paper}" stroke="${dark ? C.deep : C.edge}" stroke-width="3"/>
      <text x="${W / 2}" y="${y + 6}" text-anchor="middle" font-family="${dark ? 'Plus Jakarta Sans SemiBold' : 'Patrick Hand'}" font-size="${dark ? fs - 6 : fs + 4}" fill="${dark ? '#fff' : C.ink}">${E(text)}</text></g>`; };
  s += pill('Made for kids 5 to 11', 680, land + 0.3);
  s += pill('Episode 1: Monday 4 January, 6 am', 800, land + 0.7);
  s += pill('youtube.com/@GransVan', 930, land + 1.1, true);
  const f = pop(DUR - 1.9, t, 0.45);
  if (f > 0) s += `<g transform="translate(${W / 2} 1070) rotate(2) scale(${f})"><rect x="-330" y="-70" width="660" height="120" rx="30" fill="${C.terra}"/><text x="0" y="14" text-anchor="middle" font-family="Fraunces" font-size="66" fill="#fff">Follow for Mondays</text></g>`;
  return s;
}

// ---- big type that slams in from too big, with a little shudder as it lands
function slam(text, y, t, a, { fill = C.deep, size = 170, rot = 0, font = 'Fraunces' } = {}) {
  if (t < a) return '';
  const k = clamp((t - a) / 0.18), land = t - a - 0.18;
  const sc = k < 1 ? 2.4 - 1.4 * k * k : 1 + 0.05 * Math.exp(-land * 16) * Math.cos(land * 44);
  return `<g transform="translate(${W / 2} ${y}) rotate(${rot}) scale(${sc})" opacity="${Math.min(1, k * 2)}"><text x="0" y="0" text-anchor="middle" font-family="${font}" font-size="${size}" fill="${fill}" letter-spacing="-4">${E(text)}</text></g>`;
}
const shake = (t, a, amt = 14) => { const d = t - a; return d > 0 && d < 0.35 ? `translate(${(Math.sin(d * 90) * amt * (1 - d / 0.35)).toFixed(1)} ${(Math.cos(d * 70) * amt * 0.6 * (1 - d / 0.35)).toFixed(1)})` : ''; };

// ---- the map: mainland and Tasmania in paper, a dotted ring that grows out from Mooloolaba both ways at once
const MAPD = JSON.parse(readFileSync(join(here, 'segments-map.json'), 'utf8'));
const MS = (W - 100) / MAPD.w, MX = 50, MY = 820;            // map space → frame
const MOOL = MAPD.dots[0];                                    // only Mooloolaba is ever marked
const mp = (x, y) => [MX + x * MS, MY + y * MS];
// the ring: an ellipse inside the coast, centred on the mainland, passing near Mooloolaba
const RC = { x: 255, y: 150 }, RX = 158, RY = 104;
function ring(t, a, b) {
  const k = ease(a, b, t); if (k <= 0) return '';
  const [mx, my] = mp(MOOL.x, MOOL.y), [cx, cy] = mp(RC.x, RC.y), R = Math.hypot(W, H) * k;
  let d = ''; for (let i = 0; i <= 120; i++) { const th = (i / 120) * Math.PI * 2; const [x, y] = mp(RC.x + RX * Math.cos(th), RC.y + RY * Math.sin(th)); d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }
  return `<defs><clipPath id="grow"><circle cx="${mx}" cy="${my}" r="${R.toFixed(0)}"/></clipPath></defs><path d="${d}Z" fill="none" stroke="${C.terra}" stroke-width="9" stroke-dasharray="4 22" stroke-linecap="round" clip-path="url(#grow)"/>`;
}
function map(t) {
  let s = paper(C.stone);
  const k = ease(0.15, 0.7, t);
  s += `<g opacity="${k}" transform="translate(0 ${(1 - k) * 30})"><g transform="translate(${MX} ${MY}) scale(${MS})">${MAPD.coast.map((d) => `<path d="${d}" fill="#efcf93" stroke="#d9b26a" stroke-width="${3 / MS}"/>`).join('')}</g></g>`;
  s += ring(t, 0.9, 2.6);
  const [mx, my] = mp(MOOL.x, MOOL.y), pk = pop(0.7, t, 0.4);
  if (pk > 0) s += `<g transform="translate(${mx} ${my}) scale(${pk})"><circle r="20" fill="${C.terra}"/><circle r="9" fill="#fff"/></g>`;
  const lk = ease(2.3, 2.7, t);
  if (lk > 0) s += `<g opacity="${lk}" transform="translate(${mx - 30} ${my + 70})"><rect x="-300" y="-50" width="330" height="76" rx="38" fill="${C.paper}" stroke="${C.edge}" stroke-width="3"/><text x="-135" y="0" text-anchor="middle" font-family="Patrick Hand" font-size="48" fill="${C.ink}">We start here</text></g>`;
  s += slam('In 2027,', 300, t, 0.05, { size: 110, fill: C.ink });
  s += slam('your kids go all the way', 450, t, 0.55, { size: 76, fill: C.deep });
  s += slam('around Australia.', 560, t, 0.85, { size: 104, fill: C.deep, rot: -2 });
  return s;
}

// ---- eight landscapes, flat paper, generic (no landmark that could give a stop away)
const g = (fill, d, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const hills = (y, amp, fill, seed, n = 3) => { let d = `M0 ${H} L0 ${y}`; for (let x = 0; x <= W; x += 30) d += ` L${x} ${(y - amp * (0.5 + 0.5 * Math.sin(x / (W / n) * Math.PI + seed))).toFixed(1)}`; return g(fill, d + ` L${W} ${H} Z`); };
const sun = (x, y, r, fill = '#f2b33d') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const waves = (y, fill, amp = 14, seed = 0) => { let d = `M0 ${H} L0 ${y}`; for (let x = 0; x <= W; x += 20) d += ` L${x} ${(y + Math.sin(x / 40 + seed) * amp).toFixed(1)}`; return g(fill, d + ` L${W} ${H} Z`); };
const palm = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0 C10 -80 20 -160 0 -240" stroke="#7a5a3a" stroke-width="22" fill="none" stroke-linecap="round"/>${[-60, -20, 20, 60, 100].map((a) => `<path d="M0 -240 q${70 * Math.cos(a * Math.PI / 180)} ${-40 + 60 * Math.sin(a * Math.PI / 180) - 30} ${140 * Math.cos(a * Math.PI / 180)} ${30 + 60 * Math.sin(a * Math.PI / 180)}" stroke="#3f8f5a" stroke-width="26" fill="none" stroke-linecap="round"/>`).join('')}</g>`;
const LAND = [
  ['Beaches', () => `<rect width="${W}" height="${H}" fill="#bfe6f2"/>${sun(830, 760, 100)}${waves(1080, '#38a2c2', 16)}${waves(1180, '#7fd0de', 10, 2)}${hills(1380, 40, '#efd9a8', 1, 2)}`],
  ['Reefs', () => `<rect width="${W}" height="${H}" fill="#2f8fb8"/><rect y="${H * 0.45}" width="${W}" height="${H}" fill="#2a7aa6"/>${[0, 1, 2, 3, 4, 5].map((i) => `<g transform="translate(${90 + i * 180} ${1500 - (i % 2) * 60})">${[-40, -15, 10, 35].map((a) => `<path d="M0 0 q${a} -120 ${a * 1.6} -${180 + (i % 3) * 40}" stroke="${['#f28b6b', '#f7c96a', '#d86e9a'][i % 3]}" stroke-width="22" fill="none" stroke-linecap="round"/>`).join('')}</g>`).join('')}${[[300, 800], [700, 1000], [500, 1180]].map(([x, y], i) => `<g transform="translate(${x} ${y}) scale(${i % 2 ? -1 : 1} 1)"><ellipse rx="70" ry="38" fill="#f2b33d"/><path d="M60 0 L110 -36 L110 36 Z" fill="#f2b33d"/><circle cx="-36" cy="-8" r="8" fill="${C.ink}"/></g>`).join('')}${hills(1700, 30, '#e8d6a8', 3)}`],
  ['Red deserts', () => `<rect width="${W}" height="${H}" fill="#f6c58f"/>${sun(260, 760, 110, '#fff2c8')}${hills(1150, 120, '#d9733f', 0.5, 2)}${hills(1350, 90, '#c25a2e', 2, 3)}${hills(1600, 60, '#a8461f', 4, 2)}${[160, 520, 880].map((x) => `<g transform="translate(${x} 1640)">${[-50, -25, 0, 25, 50].map((a) => `<path d="M0 0 l${a} -90" stroke="#c9b26a" stroke-width="10" stroke-linecap="round"/>`).join('')}</g>`).join('')}`],
  ['Rainforests', () => `<rect width="${W}" height="${H}" fill="#2f6b45"/>${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="M${i * 170 - 40} 0 C${i * 170 + 20} 500 ${i * 170 - 60} 900 ${i * 170 + 10} 1300" stroke="#5a3d2a" stroke-width="${30 + (i % 3) * 14}" fill="none"/>`).join('')}${Array.from({ length: 22 }, (_, i) => { const x = (i * 197) % W, y = 300 + ((i * 331) % 1400), r = (i * 37) % 360; return `<ellipse cx="${x}" cy="${y}" rx="120" ry="44" transform="rotate(${r} ${x} ${y})" fill="${['#3f8f5a', '#57a86b', '#2f7a4c'][i % 3]}"/>`; }).join('')}${[200, 800].map((x) => `<path d="M${x} 0 Q${x + 40} 400 ${x - 20} 800" stroke="#4c8a3a" stroke-width="8" fill="none"/>`).join('')}`],
  ['Snow country', () => `<rect width="${W}" height="${H}" fill="#d8ecf6"/>${hills(1000, 260, '#ffffff', 1.2, 2)}${hills(1250, 150, '#eef5fa', 3.4, 3)}${[230, 760].map((x, i) => `<g transform="translate(${x} 1560)"><path d="M0 0 C${i ? 30 : -30} -120 ${i ? -40 : 40} -220 ${i ? 20 : -20} -340 M${i ? 5 : -5} -200 q${i ? 80 : -80} -40 ${i ? 120 : -120} -120" stroke="#cfc2b2" stroke-width="26" fill="none" stroke-linecap="round"/><ellipse cx="${i ? 60 : -60}" cy="-380" rx="140" ry="70" fill="#6f9a6a"/></g>`).join('')}${hills(1700, 30, '#ffffff', 2)}`],
  ['Islands', () => `<rect width="${W}" height="${H}" fill="#c6ecf4"/>${sun(830, 720, 90)}${waves(1000, '#38a2c2', 10)}<ellipse cx="380" cy="1040" rx="260" ry="70" fill="#efd9a8"/>${palm(360, 1010, 1)}${palm(470, 1020, 0.7)}<ellipse cx="880" cy="1080" rx="120" ry="34" fill="#efd9a8"/>${waves(1250, '#2f8fb8', 14, 1)}`],
  ['Big cities', () => `<rect width="${W}" height="${H}" fill="#f6d8b8"/>${sun(540, 700, 150, '#f7b267')}${[[40, 160, 620], [210, 130, 820], [350, 170, 520], [530, 140, 900], [680, 160, 640], [850, 190, 760]].map(([x, w, h], i) => `<rect x="${x}" y="${1500 - h}" width="${w}" height="${h}" fill="${['#6b8fb5', '#4f6f93', '#7fa3c4'][i % 3]}"/>${Array.from({ length: Math.floor(h / 90) }, (_, r) => `<rect x="${x + 24}" y="${1500 - h + 40 + r * 90}" width="${w - 48}" height="30" fill="#fbe7b8" opacity="0.7"/>`).join('')}`).join('')}<rect y="1500" width="${W}" height="${H}" fill="#8a8f96"/><rect y="1600" width="${W}" height="12" fill="#f2e6c8" stroke-dasharray="0"/>${Array.from({ length: 8 }, (_, i) => `<rect x="${i * 150 + 20}" y="1640" width="90" height="14" fill="#f7f1e1"/>`).join('')}`],
  ['Tiny towns', () => `<rect width="${W}" height="${H}" fill="#cfe9f0"/>${sun(830, 720, 90)}${hills(1200, 40, '#c9d79a', 1, 2)}<rect y="1380" width="${W}" height="${H}" fill="#d9c49a"/>${[[60, 260], [340, 300], [660, 260]].map(([x, w], i) => `<g><rect x="${x}" y="1040" width="${w}" height="340" fill="${['#f3d6a4', '#e8b4a0', '#bfd8c6'][i]}"/><path d="M${x - 20} 1210 L${x + w + 20} 1210 L${x + w} 1170 L${x} 1170 Z" fill="${C.terra}"/>${[0, 1, 2].map((p) => `<rect x="${x + 20 + p * (w - 40) / 2.5}" y="1210" width="8" height="170" fill="#7a5a3a"/>`).join('')}<rect x="${x + w / 2 - 40}" y="1260" width="80" height="120" fill="#7a5a3a"/></g>`).join('')}<g transform="translate(960 1060)"><rect x="-8" y="0" width="16" height="320" fill="#8a8a8a"/><g>${[0, 60, 120, 180, 240, 300].map((a) => `<path d="M0 0 L${80 * Math.cos(a * Math.PI / 180)} ${80 * Math.sin(a * Math.PI / 180)}" stroke="#8a8a8a" stroke-width="10"/>`).join('')}</g></g>`],
];
function cards(t) {
  const i = Math.min(NCARD - 1, Math.floor((t - CARDS) / CARD)), a = CARDS + i * CARD, k = clamp((t - a) / CARD);
  const [name, draw] = LAND[i];
  const z = 1.04 - 0.04 * k;
  let s = `<g transform="translate(${W / 2} ${H / 2}) scale(${z}) translate(${-W / 2} ${-H / 2})">${draw()}</g>`;
  const vx = W * 0.18 + W * 0.64 * k;
  if (!['Reefs', 'Islands'].includes(name)) s += P.van({ x: vx, y: H * 0.88, scale: 0.6, facing: 1, roll: (t - CARDS) * 900, t });
  s += slam(name + '.', 420, t, a + 0.02, { size: name.length > 10 ? 120 : 140, fill: '#fff' });
  s = s.replace(`fill="#fff" letter-spacing="-4">${E(name + '.')}`, `fill="#fff" stroke="${C.ink}" stroke-width="10" paint-order="stroke" letter-spacing="-4">${E(name + '.')}`);
  const n = `<g opacity="0.9"><rect x="${W / 2 - 170}" y="130" width="340" height="90" rx="45" fill="${C.paper}"/><text x="${W / 2}" y="190" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="46" fill="${C.ink}">Every Monday</text></g>`;
  return s + n;
}
// ---- every state and territory, from the couch
function couch(t) {
  let s = paper(C.stone) + torn(1500, C.sand, 16, 2);
  s += slam('52 Mondays.', 560, t, ALL + 0.05, { size: 150, fill: C.deep, rot: -2 });
  s += slam('Every state and territory.', 720, t, ALL + 0.45, { size: 74, fill: C.ink });
  s += slam('From the couch.', 880, t, ALL + 0.95, { size: 96, fill: C.terra, rot: 2 });
  s += P.gran({ x: W * 0.28, y: H * 0.9, scale: 0.62, facing: 1, t, blink: blink(0.4, t), arm: 80 - 150 * ease(ALL + 0.6, ALL + 0.9, t) + 14 * Math.sin(t * 11) * ease(ALL + 0.6, ALL + 0.9, t) });
  s += P.ruby({ x: W * 0.55, y: H * 0.9, scale: 0.62 * REL.ruby, facing: -1, t, blink: blink(1.2, t), write: 1 });
  s += P.sam({ x: W * 0.76, y: H * 0.9, scale: 0.62 * REL.sam, facing: -1, t, blink: blink(2.1, t), face: t > ALL + 1.1 ? 'wow' : '', mouth: t > ALL + 1.1 ? 0.4 : 0 });
  return s;
}
function stamp(t) {
  let s = paper('#f1e6cc') + torn(1640, C.sand, 14, 5);
  const px = 110, py = 620, pw = W - 220, ph = 900;
  s += `<rect x="${px + 14}" y="${py + 16}" width="${pw}" height="${ph}" rx="20" fill="#2a1d10" opacity="0.16"/><rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="20" fill="${C.deep}"/>
    <rect x="${px + 26}" y="${py + 26}" width="${pw - 52}" height="${ph - 52}" rx="12" fill="${C.paper}"/>`;
  const cols = 4, rows = 4, gx = (pw - 52) / cols, gy = (ph - 120) / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = r * cols + c; const cx = px + 26 + gx * (c + 0.5), cy = py + 90 + gy * (r + 0.5);
    s += `<circle cx="${cx}" cy="${cy}" r="${Math.min(gx, gy) * 0.38}" fill="none" stroke="#d6c9a8" stroke-width="5" stroke-dasharray="10 9"/>`;
    if (i > 0) s += `<text x="${cx}" y="${cy + 16}" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="44" fill="#c9b98f">${i + 1}</text>`; }
  const cx = px + 26 + gx * 0.5, cy = py + 90 + gy * 0.5, land = STAMP + 0.35;
  if (t > STAMP) {
    const k = clamp((t - STAMP) / 0.35), hit = t >= land, sc = hit ? 1 + 0.07 * Math.exp(-(t - land) * 14) * Math.cos((t - land) * 42) : 3.2 - 2.2 * k * k;
    s = `<g transform="${shake(t, land, 16)}">${s}`;
    s += `<g transform="translate(${cx} ${cy}) rotate(-14) scale(${sc})" opacity="${Math.min(1, k * 1.6)}"><circle r="104" fill="${C.terra}" opacity="0.12"/><circle r="104" fill="none" stroke="${C.terra}" stroke-width="10"/><circle r="84" fill="none" stroke="${C.terra}" stroke-width="3"/>
      <text x="0" y="-18" text-anchor="middle" font-family="Fraunces" font-size="74" fill="${C.terra}">1</text><text x="0" y="40" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="21" fill="${C.terra}" letter-spacing="1">MOOLOOLABA</text></g></g>`;
  }
  s += slam('Stamp 1: Mooloolaba.', 330, t, STAMP + 0.5, { size: 92, fill: C.deep, rot: -2 });
  s += slam('Monday 4 January.', 470, t, STAMP + 0.8, { size: 92, fill: C.ink });
  return s;
}

function frame(t) {
  let s = t < CARDS ? map(t) : t < ALL ? cards(t) : t < STAMP ? couch(t) : t < E0 ? stamp(t) : endCard(t);
  [CARDS, ALL, STAMP, E0].forEach((a, i) => { s += wipe(t, a - WIPE / 2, [C.ocean, C.terra, C.deep, C.terra][i]); });
  return s;
}
function cover() { // inside the grid's 3:4 crop (y 240 to 1680): the headline, the map with the ring, the van
  let s = paper(C.stone);
  s += `<text x="${W / 2}" y="420" text-anchor="middle" font-family="Fraunces" font-size="96" fill="${C.ink}" letter-spacing="-3">All the way around</text>
    <text x="${W / 2}" y="540" text-anchor="middle" font-family="Fraunces" font-size="130" fill="${C.deep}" letter-spacing="-4">Australia.</text>`;
  s += `<g transform="translate(${MX} ${MY - 200}) scale(${MS})">${MAPD.coast.map((d) => `<path d="${d}" fill="#f3e3bf" stroke="${C.edge}" stroke-width="${2 / MS}"/>`).join('')}</g>`;
  s += ring(9, 0, 1).replace(/clip-path="url\(#grow\)"/, `transform="translate(0 -200)"`);
  const [mx, my] = mp(MOOL.x, MOOL.y);
  s += `<circle cx="${mx}" cy="${my - 200}" r="20" fill="${C.terra}"/><circle cx="${mx}" cy="${my - 200}" r="9" fill="#fff"/>`;
  s += `<g transform="translate(${W / 2} 1520) rotate(-3)"><rect x="-360" y="-62" width="720" height="104" rx="52" fill="${C.deep}"/><text x="0" y="12" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="46" fill="#fff">Gran's Van · 52 Mondays · 2027</text></g>`;
  return s;
}

const render = (body) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>${body}</svg>`,
  { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();

if (COVER) { writeFileSync(COVER, render(cover())); console.log('cover', COVER); }
else if (process.env.STILLS) { for (const t of process.env.STILLS.split(',').map(Number)) writeFileSync(`${out}.${t}.png`, render(frame(t))); console.log('stills', DUR.toFixed(2)); }
else {
  // the one track: the theme's last stretch, so its final chord lands on the last frame. Nothing else.
  const theme = get(ep.theme?.chosen, `${T}/theme.mp3`);
  if (!theme) throw new Error('No theme chosen');
  const themeLen = execFileSync('bash', ['-c', `"${FFMPEG}" -hide_banner -i "${theme}" 2>&1 | grep -o 'Duration: [0-9:.]*' | cut -d' ' -f2`], { encoding: 'utf8' }).trim().split(':').reduce((x, v) => x * 60 + Number(v), 0);
  const musicFrom = Math.max(0, themeLen - DUR);
  const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-ss', musicFrom.toFixed(2), '-i', theme,
    '-filter_complex', `[0]format=yuv420p,fade=t=out:st=${(DUR - 0.25).toFixed(2)}:d=0.25:color=${C.paper}[vv];[1:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.3,atrim=0:${DUR.toFixed(2)},loudnorm=I=-14:TP=-1.5:LRA=11[a]`,
    '-map', '[vv]', '-map', '[a]', '-t', DUR.toFixed(2), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '20', '-maxrate', '5M', '-bufsize', '10M', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const w = (b) => new Promise((r) => (ff.stdin.write(b) ? r() : ff.stdin.once('drain', r)));
  for (let f = 0; f < DUR * FPS; f++) await w(render(frame(f / FPS)));
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
  console.log('done', out, DUR.toFixed(1), 'theme from', musicFrom.toFixed(1));
}
