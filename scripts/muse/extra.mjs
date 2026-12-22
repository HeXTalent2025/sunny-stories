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

// ---- 1. Tue 22 Dec (moved from 26 Dec, Jeff): the van is packed. Gear on the roof rack, laid on as paper (the van itself untouched).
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
  tile('post-tue22dec-van-packed.png', `
    ${head(200, 'The van is packed.', C.deep, 100)}
    ${lines(94, 284, 38, 54, ['13 sleeps until the first Monday.'], C.ink)}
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

// ---- 4. Tue 22 Dec: the passport. 52 empty stamp spaces on an open passport (not the map of the 29 Dec tile).
{ const bx = 96, by = 520, pw = 360, ph = 500;
  const page = (x, from, n) => { let c = ''; for (let i = 0; i < n; i++) { const col = i % 5, row = Math.floor(i / 5), cx = x + 52 + col * 64, cy = by + 70 + row * 72, k = from + i;
      c += k === 1 ? `<circle cx="${cx}" cy="${cy}" r="25" fill="${C.sun}" stroke="${C.terra}" stroke-width="5" stroke-dasharray="6 6"/><text x="${cx}" y="${cy + 10}" text-anchor="middle" font-family="Fraunces" font-size="28" fill="${C.ink}">1</text>`
        : `<circle cx="${cx}" cy="${cy}" r="25" fill="none" stroke="#c9b98f" stroke-width="3.5" stroke-dasharray="6 6"/>`; } return c; };
  const book = `<g filter="url(#lift)"><rect x="${bx - 16}" y="${by - 16}" width="${pw * 2 + 32}" height="${ph + 32}" rx="22" fill="${C.deep}"/></g>
    <rect x="${bx}" y="${by}" width="${pw}" height="${ph}" rx="10" fill="#ffffff"/><rect x="${bx + pw}" y="${by}" width="${pw}" height="${ph}" rx="10" fill="#fffdf6"/>
    <path d="M${bx + pw} ${by} L${bx + pw} ${by + ph}" stroke="#e3d6b6" stroke-width="4"/>
    ${page(bx, 1, 26)}${page(bx + pw, 27, 26)}`;
  tile('post-tue22dec-passport.png', `
    ${head(190, '52 stamps', C.deep, 112)}
    ${head(300, 'to collect.', C.deep, 112)}
    ${lines(94, 380, 36, 52, ['One for every place. The first goes on', 'Monday 4 January.'], C.ink)}
    ${book}
    ${torn(1080, 1110, C.sand, 14, 13)}
    ${P.ruby({ x: 925, y: 1215, scale: 0.3, t: 1.3, facing: -1, write: 1, arm: 70 })}
    ${P.sam({ x: 1010, y: 1215, scale: 0.24, t: 0.6, facing: -1, arm: -60 })}`); }

// ---- 5. Sat 26 Dec: Boxing Day. Van in the shade, towels drying, leftover pav. No presents.
{ const tree = `<g filter="url(#lift)"><path d="M300 1110 C 300 960 290 860 270 760 L330 760 C 330 860 340 960 350 1110 Z" fill="#8a6440"/></g>
    <g filter="url(#paper)">${[[300, 640, 190, '#6f9a52'], [190, 700, 130, '#5a8a45'], [420, 690, 140, '#7aa860'], [310, 560, 130, '#82b066']].map(([x, y, r, f]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" filter="url(#lift)"/>`).join('')}</g>`;
  const shade = `<ellipse cx="300" cy="1080" rx="300" ry="40" fill="#2a1d10" opacity="0.12"/>`;
  const vx = 800, vy = 1060, vs = 0.44;
    const towel = (x, y, w, h, a, b) => `<g filter="url(#lift)"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${a}"/>${[0.25, 0.5, 0.75].map((f) => `<rect x="${x}" y="${y + h * f - 8}" width="${w}" height="16" fill="${b}"/>`).join('')}</g>`;
  const table = `<g filter="url(#lift)"><rect x="380" y="980" width="200" height="16" rx="6" fill="#d9c79e"/><path d="M400 996 L390 1110 M560 996 L570 1110" stroke="#b5a072" stroke-width="10"/></g>
    <ellipse cx="480" cy="976" rx="88" ry="14" fill="#ffffff" stroke="#e3d6b6" stroke-width="3"/>
    <g filter="url(#lift)"><path d="M412 972 Q 416 920 480 914 Q 544 920 548 972 Z" fill="#fffaf0" stroke="#eee2c8" stroke-width="3"/></g>
    <ellipse cx="480" cy="918" rx="56" ry="12" fill="#ffffff"/>
    ${[[450, 912, '#d24a4a'], [470, 906, '#d24a4a'], [498, 910, '#7cb342'], [516, 914, '#d24a4a'], [484, 918, '#f2c14e']].map(([x, y, f]) => `<circle cx="${x}" cy="${y}" r="9" fill="${f}"/>`).join('')}`;
  tile('post-sat26dec-boxing-day.png', `
    ${head(190, 'Boxing Day.', C.deep, 112)}
    ${lines(94, 272, 38, 54, ['Leftover pav, salty towels', 'and a patch of shade.'], C.ink)}
    <rect x="0" y="400" width="1080" height="720" fill="${C.sky}"/><circle cx="930" cy="500" r="60" fill="${C.sun}"/>
    ${torn(1080, 1000, C.sand, 16, 15)}
    ${shade}${tree}
    ${P.van({ x: vx, y: vy, scale: vs, facing: -1 })}
    ${table}
    <g transform="translate(330 1150) skewX(-28)">${towel(0, 0, 150, 70, C.terra, '#f7efd9')}</g>
    <g transform="translate(560 1160) skewX(-28)"><rect width="150" height="66" rx="6" fill="${C.sea}" filter="url(#lift)"/>${[0.3, 0.7].map((f) => `<rect x="${150 * f - 8}" width="16" height="66" fill="#ffffff"/>`).join('')}</g>
    ${P.gran({ x: 160, y: 1150, scale: 0.36, t: 1, facing: 1, arm: -40 })}
    ${P.ruby({ x: 880, y: 1200, scale: 0.29, t: 1.3, facing: -1 })}
    ${P.sam({ x: 975, y: 1200, scale: 0.25, t: 0.6, facing: -1, arm: -60 })}`); }

// ---- 6. Wed 30 Dec: how it works, for parents. Not a sequence, so icons, not numbers.
{ const ic = {
    clock: (x, y) => `<circle cx="${x}" cy="${y}" r="30" fill="none" stroke="${C.ink}" stroke-width="6"/><path d="M${x} ${y - 16} L${x} ${y} L${x + 14} ${y + 8}" stroke="${C.ink}" stroke-width="6" fill="none" stroke-linecap="round"/>`,
    pin: (x, y) => `<path d="M${x} ${y + 34} C ${x - 22} ${y + 8} ${x - 28} ${y - 2} ${x - 28} ${y - 12} A28 28 0 0 1 ${x + 28} ${y - 12} C ${x + 28} ${y - 2} ${x + 22} ${y + 8} ${x} ${y + 34} Z" fill="${C.ink}"/><circle cx="${x}" cy="${y - 12}" r="10" fill="${C.sun}"/>`,
    lens: (x, y) => `<circle cx="${x - 6}" cy="${y - 6}" r="22" fill="none" stroke="${C.ink}" stroke-width="6"/><path d="M${x + 10} ${y + 10} L${x + 28} ${y + 28}" stroke="${C.ink}" stroke-width="8" stroke-linecap="round"/>`,
    page: (x, y) => `<rect x="${x - 22}" y="${y - 30}" width="44" height="60" rx="5" fill="none" stroke="${C.ink}" stroke-width="6"/><path d="M${x - 10} ${y - 12} L${x + 10} ${y - 12} M${x - 10} ${y + 2} L${x + 10} ${y + 2}" stroke="${C.ink}" stroke-width="5" stroke-linecap="round"/>`,
  };
  const rows = [['clock', C.sun, 'Every Monday, 6 am', 'A new episode on YouTube, about 8 minutes.'],
    ['pin', '#f3c3b6', 'One real place', '52 across Australia in 2027.'],
    ['lens', '#b9d9a8', 'One true thing, up close', 'Checked against an official source.'],
    ['page', '#cfe3f3', 'A page to print', 'Facts for ages 5 to 7 and 8 to 11, at sunnystories.co'],];
  const list = rows.map(([k, bg, h, sub], i) => { const y = 470 + i * 170;
    return `<g filter="url(#lift)"><circle cx="160" cy="${y}" r="62" fill="${bg}"/></g>${ic[k](160, y)}
      <text x="260" y="${y - 6}" font-family="Fraunces" font-size="46" fill="${C.ink}">${E(h)}</text>${lines(262, y + 44, 30, 40, [sub], C.soft)}`; }).join('');
  tile('post-wed30dec-how-it-works.png', `
    ${head(190, 'How it works.', C.deep, 112)}
    ${lines(94, 272, 38, 54, ['Gran\u2019s Van, for grown-ups.'], C.ink)}
    ${list}
    ${torn(1080, 1150, C.sand, 12, 17)}
    ${P.van({ x: 880, y: 1225, scale: 0.15, facing: -1 })}`); }

// ---- 7. Wed 23 Dec, 3:30 pm: the trust tile for parents. A fact card with a "checked" seal; nothing readable, no place named.
{ const cx = 540, cy = 760;
  const card = `<g transform="rotate(3 ${cx} ${cy})"><g filter="url(#lift)"><rect x="${cx - 250}" y="${cy - 190}" width="500" height="380" rx="18" fill="#ffffff" stroke="#e3d6b6" stroke-width="3"/></g>
    <rect x="${cx - 200}" y="${cy - 140}" width="180" height="22" rx="11" fill="${C.sun}"/>
    ${[380, 340, 300, 360, 250].map((w, i) => `<rect x="${cx - 200}" y="${cy - 84 + i * 44}" width="${w}" height="16" rx="8" fill="#d9d1bf"/>`).join('')}
    <g transform="translate(${cx + 170} ${cy + 130}) rotate(-12)" filter="url(#lift)">
      <circle r="92" fill="${C.green}"/><circle r="76" fill="none" stroke="#ffffff" stroke-width="4" stroke-dasharray="8 7"/>
      <path d="M-34 0 L-10 26 L38 -28" stroke="#ffffff" stroke-width="16" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g></g>`;
  tile('post-wed23dec-real-places-true-things.png', `
    ${head(190, 'Real places.', C.deep, 112)}
    ${head(300, 'True things.', C.ink, 112)}
    ${lines(94, 384, 34, 50, ['Every fact is checked against an official', 'source before it goes in. Made for kids 5 to 11.'], C.ink)}
    ${torn(1080, 1080, C.sand, 16, 19)}
    ${card}
    ${P.ruby({ x: 165, y: 1210, scale: 0.42, t: 1.3, facing: 1, write: 1, arm: 70 })}
    ${P.sam({ x: 935, y: 1210, scale: 0.35, t: 0.6, facing: -1, arm: -60 })}`); }
