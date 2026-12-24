// "Meet the creator" (Jeff, 24 Dec 2026): two 1080×1350 slides for Instagram/Facebook. Slide 1: Jeff's real photo taped
// into the scrapbook like a postcard (not cartoonised: a real dad parents can trust), the cast peeking in. Slide 2: a line
// in Jeff's own words with Gran, Ruby, Sam and the van. node scripts/muse/creator.mjs <photo.jpg> <outdir>
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import * as P from '../puppets.mjs';
const REPO = new URL('../..', import.meta.url).pathname;
const [photo = `${REPO}jeff-teale.jpg`, out = '/tmp/creator'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const fonts = ['fraunces-700.ttf', 'plus-jakarta-sans-500.ttf', 'plus-jakarta-sans-600.ttf', 'patrick-hand-400.ttf'].map((f) => `${REPO}content/fonts/${f}`);
const C = { paper: '#fbf6ea', ink: '#1a2e3a', soft: '#4a6070', deep: '#306ca4', terra: '#d86e59', sun: '#f2d58a', sky: '#dcefff', sea: '#8fd3e6', sand: '#f2e3c2', card: '#fffdf6' };
const W = 1080, H = 1350;
const img = `data:image/jpeg;base64,${readFileSync(photo).toString('base64')}`;
const GRAIN = `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0.3  0 0 0 0 0.22  0 0 0 0 0.12  0 0 0 0.07 0"/></filter>`;
const torn = (y, fill, amp, seed) => { let d = `M0 ${y}`; for (let x = 0; x <= W; x += 30) d += ` L${x} ${(y + Math.sin(x / 61 + seed) * amp + Math.sin(x / 17 + seed * 3) * amp * 0.25).toFixed(1)}`; return `<path d="${d} L${W} ${H} L0 ${H}Z" fill="${fill}"/>`; };
const mark = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="16" cy="13" r="6" fill="${C.sun}"/><path d="M3 23c4-3 9-3 13 0s9 3 13 0" fill="none" stroke="${C.deep}" stroke-width="2.6" stroke-linecap="round"/></g>`;
const bg = `<rect width="${W}" height="${H}" fill="${C.paper}"/><rect width="${W}" height="${H}" filter="url(#grain)"/>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}"><defs>${P.defs()}${GRAIN}<clipPath id="ph"><rect x="-300" y="-375" width="600" height="750" rx="6"/></clipPath></defs>${bg}${body}</svg>`;
const render = (s, f) => writeFileSync(`${out}/${f}`, new Resvg(s, { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng());

// slide 1: the photo as a taped postcard, title below, Gran and Sam peeking in at the corner
render(svg(`
  ${mark(72, 70, 1.6)}<text x="130" y="104" font-family="Fraunces" font-size="36" fill="${C.deep}">Gran’s Van</text>
  <g transform="translate(470 590) rotate(-2.5)">
    <rect x="-326" y="-401" width="652" height="842" rx="10" fill="#2a1d10" opacity="0.14" transform="translate(12 16)"/>
    <rect x="-326" y="-401" width="652" height="842" rx="10" fill="${C.card}"/>
    <image href="${img}" x="-300" y="-375" width="600" height="750" preserveAspectRatio="xMidYMid slice" clip-path="url(#ph)"/>
    <text x="0" y="420" text-anchor="middle" font-family="Patrick Hand" font-size="34" fill="${C.soft}">Jeff Teale, creator</text>
    <rect x="-80" y="-422" width="160" height="44" rx="3" fill="${C.terra}" opacity="0.6" transform="rotate(3)"/>
  </g>
  ${P.gran({ x: 905, y: 1075, scale: 0.42, t: 1, facing: -1, arm: -55 })}
  ${P.sam({ x: 1010, y: 1080, scale: 0.28, t: 0.6, facing: -1, arm: -62 })}
  <text x="72" y="1190" font-family="Fraunces" font-size="92" fill="${C.deep}" letter-spacing="-2">Meet the creator</text>
  <text x="74" y="1258" font-family="Plus Jakarta Sans Medium" font-size="34" fill="${C.ink}">Dad of three. Sunshine Coast.</text>`), 'creator-1.png');

// slide 2: Jeff's line, the cast and the van on a little torn-paper beach
render(svg(`
  <rect y="830" width="${W}" height="${H - 830}" fill="${C.sky}"/><circle cx="920" cy="915" r="56" fill="${C.sun}"/>
  ${torn(1060, C.sea, 10, 2)}${torn(1150, C.sand, 12, 5)}
  ${P.van({ x: 830, y: 1262, scale: 0.36, facing: -1 })}
  ${P.gran({ x: 250, y: 1270, scale: 0.46, t: 1, facing: 1, arm: -50 })}
  ${P.ruby({ x: 410, y: 1270, scale: 0.37, t: 1.3, facing: -1 })}
  ${P.sam({ x: 520, y: 1270, scale: 0.3, t: 0.6, facing: -1, arm: -60 })}
  ${mark(72, 70, 1.6)}<text x="130" y="104" font-family="Fraunces" font-size="36" fill="${C.deep}">Gran’s Van</text>
  <text x="72" y="250" font-family="Fraunces" font-size="120" fill="${C.terra}">“</text>
  ${['Stories, songs and', 'a van full of kids', 'discovering', 'this country.'].map((l, i) => `<text x="72" y="${330 + i * 92}" font-family="Fraunces" font-size="80" fill="${C.deep}" letter-spacing="-1.5">${l}</text>`).join('')}
  <text x="74" y="${330 + 4 * 92 + 10}" font-family="Plus Jakarta Sans Medium" font-size="32" fill="${C.ink}">Jeff Teale, creator</text>
  <text x="74" y="${330 + 4 * 92 + 60}" font-family="Plus Jakarta Sans SemiBold" font-size="32" fill="${C.soft}">Every Monday in 2027 · youtube.com/@GransVan</text>`), 'creator-2.png');
console.log('creator-1.png creator-2.png');
