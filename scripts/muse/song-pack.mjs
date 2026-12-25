// The Gran's Van Song, Boxing Day release (Jeff, 25 Dec 2026): the YouTube thumbnail (1280×720) and the two text layers for
// the vertical chorus cut (1080×1920: title at the top, where to hear the full song at the bottom, both clear of the
// Shorts/Reels buttons). node scripts/muse/song-pack.mjs <outdir>
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync, mkdirSync } from 'node:fs';
import * as P from '../puppets.mjs';
const REPO = new URL('../..', import.meta.url).pathname;
const [out = '/tmp/song-pack'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const fonts = ['fraunces-700.ttf', 'plus-jakarta-sans-600.ttf', 'patrick-hand-400.ttf'].map((f) => `${REPO}content/fonts/${f}`);
const C = { paper: '#fbf6ea', ink: '#1a2e3a', deep: '#306ca4', terra: '#d86e59', sun: '#f2b33d', sky: '#bfe3f2', sea: '#6fc3db', sand: '#f2e3c2' };
const svg = (w, h, body, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>${P.defs()}${defs}</defs>${body}</svg>`;
const png = (s, f) => writeFileSync(`${out}/${f}`, new Resvg(s, { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng());
const torn = (W, y, fill, amp, seed, H) => { let d = `M0 ${y}`; for (let x = 0; x <= W; x += 24) d += ` L${x} ${(y + Math.sin(x / 57 + seed) * amp + Math.sin(x / 15 + seed * 3) * amp * 0.25).toFixed(1)}`; return `<path d="${d} L${W} ${H} L0 ${H}Z" fill="${fill}"/>`; };
const note = (x, y, s, r, fill) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><ellipse cx="0" cy="0" rx="22" ry="16" fill="${fill}" transform="rotate(-20)"/><rect x="16" y="-86" width="8" height="86" fill="${fill}"/><path d="M24 -86 q34 14 30 46 q-8 -22 -30 -24z" fill="${fill}"/></g>`;

// THUMBNAIL: the song's title on a paper ticket, the three of them mid-hop and waving by the van on a beach, music notes
const W = 1280, H = 720, G = 640;
png(svg(W, H, `
  <rect width="${W}" height="${H}" fill="${C.sky}"/><circle cx="1150" cy="110" r="70" fill="${C.sun}"/>
  ${torn(W, 470, C.sea, 9, 1, H)}${torn(W, 540, C.sand, 10, 4, H)}
  ${P.van({ x: 1150, y: G + 22, scale: 0.26, facing: -1 })}
  ${P.gran({ x: 655, y: G, scale: 0.44, t: 1, facing: 1, arm: -58 })}
  ${P.ruby({ x: 840, y: G - 30, scale: 0.36, t: 1.3, facing: -1, arm: -58 })}
  ${P.sam({ x: 985, y: G - 16, scale: 0.29, t: 0.6, facing: -1, arm: -58 })}
  ${note(600, 150, 1, -10, C.deep)}${note(1010, 210, 0.9, 12, C.terra)}${note(1180, 300, 0.75, -6, C.deep)}
  <g transform="translate(290 300) rotate(-4)">
    <rect x="-260" y="-200" width="520" height="400" rx="26" fill="#2a1d10" opacity="0.16" transform="translate(10 12)"/>
    <rect x="-260" y="-200" width="520" height="400" rx="26" fill="#fffdf6" stroke="${C.terra}" stroke-width="9"/>
    <text x="0" y="-80" text-anchor="middle" font-family="Fraunces" font-size="62" fill="${C.ink}">The</text>
    <text x="0" y="10" text-anchor="middle" font-family="Fraunces" font-size="82" fill="${C.deep}" letter-spacing="-2">Gran’s Van</text>
    <text x="0" y="96" text-anchor="middle" font-family="Fraunces" font-size="72" fill="${C.ink}">Song</text>
    <rect x="-150" y="128" width="300" height="56" rx="28" fill="${C.terra}"/><text x="0" y="167" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="30" fill="#fff">Sing along!</text>
  </g>`), 'song-thumbnail.png');

// VERTICAL CUT LAYERS (transparent): title top, full song bottom
const VW = 1080, VH = 1920;
png(svg(VW, VH, `
  <g transform="translate(${VW / 2} 300) rotate(-3)"><rect x="-430" y="-110" width="860" height="220" rx="28" fill="#2a1d10" opacity="0.18" transform="translate(8 10)"/><rect x="-430" y="-110" width="860" height="220" rx="28" fill="#fffdf6" stroke="${C.terra}" stroke-width="8"/>
    <text x="0" y="-8" text-anchor="middle" font-family="Fraunces" font-size="80" fill="${C.deep}" letter-spacing="-1.5">The Gran’s Van Song</text>
    <text x="0" y="64" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="40" fill="${C.ink}">Sing along!</text></g>
  <g transform="translate(${VW / 2 - 60} 1500)"><rect x="-400" y="-58" width="800" height="116" rx="58" fill="${C.deep}"/>
    <text x="0" y="-6" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="36" fill="#fff">Full song on YouTube</text>
    <text x="0" y="38" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="34" fill="#dcefff">youtube.com/@GransVan</text></g>`), 'vertical-text.png');
console.log('song-thumbnail.png vertical-text.png');
