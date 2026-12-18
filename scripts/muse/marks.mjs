// The chosen marks (Jeff, 18 Dec 2026), in cut paper: Sunny Stories = the sun through the van window;
// Gran's Van = Gran waving in front of her van. Profile pictures, YouTube banner and Facebook cover.
//   node scripts/muse/marks.mjs /tmp/marks
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync, mkdirSync } from 'node:fs';
import * as P from '../puppets.mjs';
const OUT = process.argv[2] || '/tmp/marks', REPO = new URL('../..', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const fonts = ['fraunces-700.ttf', 'plus-jakarta-sans-600.ttf'].map((f) => `${REPO}content/fonts/${f}`);
const save = (name, w, h, body) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${P.defs()}${SH}</defs>${body}</svg>`;
  writeFileSync(`${OUT}/${name}`, new Resvg(svg, { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng()); console.log(name);
};
const C = { sky: '#9fd8e8', sun: '#ec9f45', sand: '#ebcd84', paper: '#fbf6ea', deep: '#306ca4', ocean: '#38a2c2', ink: '#1a2e3a', glass: '#bfe6f2' };
// cut paper: hard little shadow under every piece
const SH = '<filter id="cp" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2.5" stdDeviation="0.4" flood-color="#1a2e3a" flood-opacity="0.2"/></filter>';
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const j = (a) => (rnd() * 2 - 1) * a, f = (v) => v.toFixed(1);
const disc = (cx, cy, r, n = 46, jit = r * 0.036) => 'M' + Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * i / n, rr = r + j(jit); return `${f(cx + rr * Math.cos(a))},${f(cy + rr * Math.sin(a))}`; }).join(' L') + 'Z';
const tornTop = (x0, x1, y, bottom, step = 7, jit = 2.2) => { const p = [`${x0},${bottom}`]; for (let x = x0; x <= x1; x += step) p.push(`${f(x)},${f(y + j(jit))}`); p.push(`${x1},${bottom}`); return 'M' + p.join(' L') + 'Z'; };
const tornRect = (x, y, w, h, jit) => { const p = []; const s = w / 12; for (let i = 0; i <= 12; i++) p.push(`${f(x + i * s)},${f(y + j(jit))}`); for (let i = 12; i >= 0; i--) p.push(`${f(x + i * s)},${f(y + h + j(jit))}`); return 'M' + p.join(' L') + 'Z'; };
const cp = (s) => `<g filter="url(#cp)">${s}</g>`;

// Sunny Stories: the sun setting into the sea, seen through the van window (200 box)
function sunWindow(bg = C.paper) {
  seed = 11;
  return `${bg ? `<rect width="200" height="200" fill="${bg}"/>` : ''}<clipPath id="win"><rect x="38" y="30" width="124" height="140" rx="40"/></clipPath>
<g clip-path="url(#win)"><rect x="30" y="20" width="140" height="160" fill="${C.glass}"/><path d="${disc(100, 118, 32)}" fill="${C.sun}"/>
${cp(`<path d="${tornTop(30, 170, 118, 180)}" fill="${C.ocean}"/>`)}${cp(`<path d="${tornTop(30, 170, 140, 180)}" fill="${C.deep}"/>`)}</g>
${cp(`<path d="M38 70 Q38 30 78 30 L122 30 Q162 30 162 70 L162 130 Q162 170 122 170 L78 170 Q38 170 38 130Z M50 72 Q50 42 80 42 L120 42 Q150 42 150 72 L150 128 Q150 158 120 158 L80 158 Q50 158 50 128Z" fill="${C.sand}" fill-rule="evenodd"/>`)}`;
}
// Gran waving in front of her van, the sun on its door (puppet units; feet at y=0)
const granVan = (x, y, s) => P.van({ x: x + 380 * s, y: y - 90 * s, scale: 1.25 * s, facing: -1 }) + P.gran({ x, y, scale: 1.15 * s, facing: 1, arm: -70, mouth: 0.3 });
// "Gran's" on cream paper over "Van" on yellow paper
function wordmark(x, y, s) {
  seed = 23;
  return `<g transform="translate(${x} ${y}) scale(${s})">
<g transform="rotate(2.5 300 260)">${cp(`<path d="${tornRect(40, 170, 520, 230, 7)}" fill="${C.sand}"/>`)}<text x="300" y="360" text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="210" letter-spacing="-8" fill="${C.ink}">Van</text></g>
<g transform="rotate(-4 260 110) translate(40 0)">${cp(`<path d="${tornRect(0, 40, 400, 150, 6)}" fill="${C.paper}"/>`)}<text x="200" y="150" text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="118" letter-spacing="-3" fill="${C.deep}">Gran's</text></g></g>`;
}

// profile pictures (circle-safe: everything that matters inside the middle 80%)
save('sunny-stories-profile-1080.png', 1080, 1080, `<rect width="1080" height="1080" fill="${C.paper}"/><g transform="scale(5.4) translate(-17 -17) scale(1.17)">${sunWindow(null)}</g>`);
seed = 5;
save('grans-van-profile-1080.png', 1080, 1080, `<rect width="1080" height="1080" fill="${C.sky}"/>
<g transform="scale(5.4)">${cp(`<path d="${disc(150, 42, 17, 40)}" fill="${C.sun}"/>`)}${cp(`<path d="${tornTop(0, 200, 176, 200, 8, 3)}" fill="${C.sand}"/>`)}</g>
${granVan(330, 1110, 0.83)}`);

// YouTube banner 2560×1440: wordmark and Gran inside the 1235×338 centre (x 662–1897, y 551–889)
seed = 9;
save('grans-van-youtube-banner-2560x1440.png', 2560, 1440, `<rect width="2560" height="1440" fill="${C.sky}"/>
${cp(`<path d="${disc(2160, 360, 110, 70)}" fill="${C.sun}"/>`)}${cp(`<path d="${tornTop(0, 2560, 872, 1440, 40, 10)}" fill="${C.sand}"/>`)}
${wordmark(700, 566, 0.74)}
${granVan(1430, 876, 0.275)}`);

// Facebook cover 1640×924 (Sunny Stories page): key content inside the middle 1100×520
seed = 13;
save('sunny-stories-facebook-cover-1640x924.png', 1640, 924, `<rect width="1640" height="924" fill="${C.paper}"/>
${cp(`<path d="${tornTop(0, 1640, 742, 924, 26, 7)}" fill="${C.sand}"/>`)}
<g transform="translate(190 250) scale(1.6)">${sunWindow(null)}</g>
<text x="530" y="420" font-family="Fraunces" font-weight="800" font-size="104" letter-spacing="-3" fill="${C.deep}">Sunny Stories</text>
<text x="536" y="490" font-family="Plus Jakarta Sans SemiBold" font-size="36" fill="${C.ink}">Gran's Van. A new place every Monday</text>
${granVan(1400, 772, 0.33)}`);
