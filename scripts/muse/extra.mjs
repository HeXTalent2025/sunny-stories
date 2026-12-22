// Three extra pre-launch tiles (Jeff via Muse, 22 Dec 2026).
// Same paper look, type and cast as scripts/muse/assets.mjs. node scripts/muse/extra.mjs /tmp/extra
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync, mkdirSync } from 'node:fs';
import * as P from '../puppets.mjs';
const OUT = process.argv[2] || '/tmp/extra', REPO = new URL('../..', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const fonts = [`${REPO}content/fonts/fraunces-700.ttf`, `${REPO}content/fonts/plus-jakarta-sans-500.ttf`, `${REPO}content/fonts/plus-jakarta-sans-600.ttf`, `${REPO}content/fonts/patrick-hand-400.ttf`];
const png = (svg, w) => new Resvg(svg, { fitTo: { mode: 'width', value: w }, font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();
const save = (name, svg) => { writeFileSync(`${OUT}/${name}`, png(svg, 1080)); console.log(name); };
const C = { paper: '#fbf6ea', paperD: '#efe4cb', ink: '#1a2e3a', soft: '#4a6070', deep: '#306ca4', sun: '#f2d58a', sunD: '#e0bd62', green: '#5a9a45', terra: '#d86e59', sky: '#dcefff', sea: '#8fd3e6', sand: '#f2e3c2' };
const E = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const mark = (x, y, s, ink = C.deep) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="16" cy="13" r="6" fill="${C.sun}"/><path d="M3 23c4-3 9-3 13 0s9 3 13 0" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/></g>`;
const word = (cx, y, size = 34, ink = C.deep) => `<g>${mark(cx - size * 4.1, y - size * 1.02, size / 26, ink)}<text x="${cx - size * 2.75}" y="${y}" font-family="Fraunces" font-size="${size}" fill="${ink}" letter-spacing="-0.5">Sunny Stories</text></g>`;
const GRAIN = `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0.3  0 0 0 0 0.22  0 0 0 0 0.12  0 0 0 0.07 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>`;
const paperBg = (W, H, fill = C.paper) => `<rect width="${W}" height="${H}" fill="${fill}"/><rect width="${W}" height="${H}" fill="${fill}" filter="url(#grain)"/>`;
const torn = (W, y, fill, amp = 14, seed = 1) => { let d = `M0 ${y}`; for (let x = 0; x <= W; x += 40) d += ` L${x} ${(y + Math.sin(x / 61 + seed) * amp + Math.sin(x / 17 + seed * 3) * amp * 0.25).toFixed(1)}`; return `<path d="${d} L${W} 99999 L0 99999 Z" fill="${fill}" filter="url(#lift)"/>`; };
const lines = (x, y, size, lh, arr, fill = C.ink, weight = 500, anchor = 'start') => arr.map((t, i) => `<text x="${x}" y="${y + i * lh}" font-family="${weight >= 600 ? 'Plus Jakarta Sans SemiBold' : 'Plus Jakarta Sans Medium'}" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${E(t)}</text>`).join('');
const tile = (name, body) => save(name, `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><defs>${P.defs()}${GRAIN}</defs>${paperBg(1080, 1350)}${body}${word(540, 1290, 30)}</svg>`);
const head = (y, t, fill = C.deep, size = 112) => `<text x="90" y="${y}" font-family="Fraunces" font-size="${size}" fill="${fill}" letter-spacing="-3">${E(t)}</text>`;

// ---- 1. Sat 26 Dec: the van is packed. Gear on the roof rack, laid on as paper (the van itself untouched).
{ const vx = 600, vy = 1110, s = 0.62, roof = vy - 604 * s; // roof top in tile space
  const L = (x) => vx + x * s; // van units → tile x
  const rack = `<rect x="${L(-440)}" y="${roof - 16}" width="${(840) * s}" height="14" rx="7" fill="#8d8577" filter="url(#lift)"/>`;
  const load = `<g filter="url(#paper)">
    <g filter="url(#lift)"><rect x="${L(-420)}" y="${roof - 118}" width="${250 * s}" height="104" rx="16" fill="${C.terra}" stroke="#b5584a" stroke-width="4"/>
      <rect x="${L(-420) + 52}" y="${roof - 132}" width="56" height="20" rx="8" fill="none" stroke="#8a4438" stroke-width="7"/>
      <path d="M${L(-420) + 26} ${roof - 72} L${L(-420) + 250 * s - 26} ${roof - 72}" stroke="#b5584a" stroke-width="5"/></g>
    <g filter="url(#lift)"><rect x="${L(-150)}" y="${roof - 88}" width="${300 * s}" height="74" rx="37" fill="${C.green}" stroke="#467a35" stroke-width="4"/>
      ${[0.3, 0.7].map((f) => `<rect x="${L(-150) + 300 * s * f - 6}" y="${roof - 92}" width="12" height="82" rx="4" fill="#6b4423"/>`).join('')}</g>
    <g filter="url(#lift)"><rect x="${L(190)}" y="${roof - 96}" width="${190 * s}" height="82" rx="12" fill="#f7efd9" stroke="#c9b98f" stroke-width="4"/>
      <rect x="${L(190)}" y="${roof - 96}" width="${190 * s}" height="26" rx="12" fill="${C.deep}"/></g>
  </g>`;
  tile('post-sat26dec-van-packed.png', `
    ${head(200, 'The van is packed.', C.deep, 100)}
    ${lines(94, 284, 38, 54, ['Nine sleeps until the first Monday.'], C.ink)}
    <rect x="0" y="420" width="1080" height="700" fill="${C.sky}"/><circle cx="210" cy="560" r="64" fill="${C.sun}"/>
    ${torn(1080, 1010, C.sand, 16, 11)}
    ${rack}${load}
    ${P.van({ x: vx, y: vy, scale: s, facing: -1 })}
    ${P.gran({ x: 150, y: 1150, scale: 0.5, t: 1, facing: 1, arm: -40 })}`); }

// ---- 2. Thu 31 Dec: four sleeps. January 2027 on paper, every Monday marked, the 4th circled.
{ const x0 = 150, y0 = 440, cw = 112, rh = 84, days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const first = 4; // 1 Jan 2027 is a Friday (column index 4)
  let cells = '';
  for (let d = 1; d <= 31; d++) { const i = first + d - 1, c = i % 7, r = Math.floor(i / 7), cx = x0 + c * cw + cw / 2, cy = y0 + 110 + r * rh;
    const mon = c === 0;
    if (d === 4) cells += `<circle cx="${cx}" cy="${cy - 12}" r="38" fill="none" stroke="${C.terra}" stroke-width="7" filter="url(#lift)"/>`;
    else if (mon) cells += `<circle cx="${cx}" cy="${cy - 12}" r="34" fill="${C.sun}"/>`;
    cells += `<text x="${cx}" y="${cy}" text-anchor="middle" font-family="${mon ? 'Plus Jakarta Sans SemiBold' : 'Plus Jakarta Sans Medium'}" font-size="32" fill="${mon ? C.ink : C.soft}">${d}</text>`; }
  const cal = `<g filter="url(#lift)"><rect x="${x0 - 30}" y="${y0 - 70}" width="${cw * 7 + 60}" height="600" rx="22" fill="#ffffff" stroke="#e3d6b6" stroke-width="4"/></g>
    <rect x="${x0 - 30}" y="${y0 - 70}" width="${cw * 7 + 60}" height="78" rx="22" fill="${C.deep}"/><rect x="${x0 - 30}" y="${y0 - 14}" width="${cw * 7 + 60}" height="22" fill="${C.deep}"/>
    <text x="540" y="${y0 - 18}" text-anchor="middle" font-family="Fraunces" font-size="42" fill="#ffffff">January 2027</text>
    ${days.map((d, c) => `<text x="${x0 + c * cw + cw / 2}" y="${y0 + 44}" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="26" fill="${c === 0 ? C.terra : C.soft}">${d}</text>`).join('')}${cells}`;
  tile('post-thu31dec-four-sleeps.png', `
    ${head(190, 'Four sleeps.')}
    ${lines(94, 272, 38, 54, ['A whole year of Monday mornings', 'starts on the 4th.'], C.ink)}
    ${cal}
    ${torn(1080, 1112, C.sand, 14, 4)}
    ${P.gran({ x: 250, y: 1215, scale: 0.3, t: 1, facing: 1, arm: -55, lookY: -0.6 })}
    ${P.ruby({ x: 830, y: 1215, scale: 0.25, t: 1.3, facing: -1, lookY: -0.6 })}
    ${P.sam({ x: 945, y: 1215, scale: 0.21, t: 0.6, facing: -1, arm: -60, lookY: -0.6 })}`); }

// ---- 3. Sat 2 Jan: a page to print with every episode. A blank example sheet: section shapes only, nothing readable.
{ const px = 330, py = 470, pw = 520, ph = 600;
  const bar = (x, y, w, c = '#d9d1bf') => `<rect x="${x}" y="${y}" width="${w}" height="14" rx="7" fill="${c}"/>`;
  const sect = (y, colour, n, widths) => `<rect x="${px + 44}" y="${y}" width="150" height="20" rx="10" fill="${colour}"/>` + widths.slice(0, n).map((w, i) => bar(px + 44, y + 42 + i * 30, w)).join('');
  const sheet = `<g transform="rotate(-4 ${px + pw / 2} ${py + ph / 2})"><g filter="url(#lift)"><rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="8" fill="#ffffff" stroke="#e3d6b6" stroke-width="3"/></g>
    <rect x="${px + 44}" y="${py + 48}" width="300" height="34" rx="12" fill="${C.deep}"/>
    ${sect(py + 110, C.sun, 3, [400, 360, 290])}${sect(py + 230, '#b9d9a8', 3, [410, 340, 300])}${sect(py + 350, '#f3c3b6', 2, [380, 260])}
    <rect x="${px + 44}" y="${py + 458}" width="${pw - 88}" height="110" rx="14" fill="none" stroke="#c9b98f" stroke-width="4" stroke-dasharray="14 10"/>
    <circle cx="${px + pw - 110}" cy="${py + 66}" r="40" fill="none" stroke="${C.terra}" stroke-width="5" stroke-dasharray="7 7"/></g>`;
  tile('post-sat02jan-printable.png', `
    ${head(180, 'A page to print,', C.deep, 96)}
    ${head(282, 'every Monday.', C.deep, 96)}
    ${lines(94, 360, 34, 50, ['Facts for ages 5 to 7 and 8 to 11, a question to', 'talk about together and a space to draw.'], C.ink)}
    ${torn(1080, 1080, C.sand, 16, 5)}
    ${sheet}
    ${P.ruby({ x: 200, y: 1190, scale: 0.42, t: 1.3, facing: 1, write: 1, arm: 70 })}
    ${lines(1000, 1180, 30, 44, ['From Monday 4 January', 'at sunnystories.co'], C.ink, 600, 'end')}`); }
