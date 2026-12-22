// The site's share image (og:image), 1200×630, in the show's cut-paper look. node scripts/muse/og.mjs → og-season.png
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync } from 'node:fs';
import * as P from '../puppets.mjs';
const REPO = new URL('../..', import.meta.url).pathname;
const fonts = ['fraunces-700.ttf', 'plus-jakarta-sans-500.ttf', 'plus-jakarta-sans-600.ttf'].map((f) => `${REPO}content/fonts/${f}`);
const C = { paper: '#fbf6ea', ink: '#1a2e3a', deep: '#306ca4', sun: '#f2d58a', sky: '#dcefff', sea: '#8fd3e6', sand: '#f2e3c2' };
const W = 1200, H = 630;
const torn = (y, fill, amp, seed) => { let d = `M0 ${y}`; for (let x = 0; x <= W; x += 30) d += ` L${x} ${(y + Math.sin(x / 61 + seed) * amp + Math.sin(x / 17 + seed * 3) * amp * 0.25).toFixed(1)}`; return `<path d="${d} L${W} ${H} L0 ${H} Z" fill="${fill}" filter="url(#lift)"/>`; };
const GRAIN = `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0.3  0 0 0 0 0.22  0 0 0 0 0.12  0 0 0 0.07 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>`;
const mark = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="16" cy="13" r="6" fill="${C.sun}"/><path d="M3 23c4-3 9-3 13 0s9 3 13 0" fill="none" stroke="${C.deep}" stroke-width="2.6" stroke-linecap="round"/></g>`;
const feet = 590;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}${GRAIN}</defs>
  <rect width="${W}" height="${H}" fill="${C.paper}"/><rect width="${W}" height="${H}" fill="${C.paper}" filter="url(#grain)"/>
  <rect x="600" y="0" width="600" height="${H}" fill="${C.sky}"/><circle cx="1080" cy="110" r="54" fill="${C.sun}"/>
  <g clip-path="inset(0)"><svg x="600" y="0" width="600" height="${H}" overflow="hidden">
    <g transform="translate(-600 0)">${torn(430, C.sea, 9, 2)}${torn(505, C.sand, 11, 5)}</g></svg></g>
  ${P.van({ x: 1040, y: feet - 6, scale: 0.3, facing: -1 })}
  ${P.gran({ x: 722, y: feet, scale: 0.4, t: 1, facing: 1, arm: -50 })}
  ${P.ruby({ x: 855, y: feet, scale: 0.32, t: 1.3, facing: -1 })}
  ${P.sam({ x: 942, y: feet, scale: 0.26, t: 0.6, facing: -1, arm: -60 })}
  ${mark(64, 64, 1.5)}<text x="118" y="94" font-family="Fraunces" font-size="34" fill="${C.deep}" letter-spacing="-0.5">Sunny Stories</text>
  <text x="64" y="250" font-family="Fraunces" font-size="66" fill="${C.deep}" letter-spacing="-2">Learn Australia,</text>
  <text x="64" y="330" font-family="Fraunces" font-size="66" fill="${C.deep}" letter-spacing="-2">one place</text>
  <text x="64" y="410" font-family="Fraunces" font-size="66" fill="${C.deep}" letter-spacing="-2">at a time.</text>
  <text x="66" y="500" font-family="Plus Jakarta Sans Medium" font-size="28" fill="${C.ink}">Gran’s Van: a new Australian place</text>
  <text x="66" y="540" font-family="Plus Jakarta Sans Medium" font-size="28" fill="${C.ink}">every Monday.</text>
</svg>`;
writeFileSync(`${REPO}og-season.png`, new Resvg(svg, { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng());
console.log('og-season.png');
