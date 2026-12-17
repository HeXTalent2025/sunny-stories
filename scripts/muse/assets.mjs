// Muse's account dressing, pre-launch and launch-week tiles. node scripts/muse/assets.mjs /tmp/muse
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync } from 'node:fs';
import * as P from '../puppets.mjs';
const OUT = process.argv[2] || '/tmp/muse', REPO = new URL('../..', import.meta.url).pathname, HERE = new URL('.', import.meta.url).pathname;
const fonts = [`${REPO}content/fonts/fraunces-700.ttf`, `${REPO}content/fonts/plus-jakarta-sans-500.ttf`, `${REPO}content/fonts/plus-jakarta-sans-600.ttf`];
const png = (svg, w, bg) => new Resvg(svg, { fitTo: { mode: 'width', value: w }, background: bg, font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();
const save = (name, svg, w, bg) => { writeFileSync(`${OUT}/${name}`, png(svg, w, bg)); console.log(name); };
const C = { paper: '#fbf6ea', paperD: '#efe4cb', ink: '#1a2e3a', soft: '#4a6070', deep: '#306ca4', sun: '#f2d58a', sunD: '#e0bd62', green: '#5a9a45', terra: '#d86e59', sky: '#dcefff', sea: '#8fd3e6', sand: '#f2e3c2' };
const E = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const mark = (x, y, s, ink = C.deep) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="16" cy="13" r="6" fill="${C.sun}"/><path d="M3 23c4-3 9-3 13 0s9 3 13 0" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/></g>`;
const word = (cx, y, size = 34, ink = C.deep) => `<g>${mark(cx - size * 4.1, y - size * 1.02, size / 26, ink)}<text x="${cx - size * 2.75}" y="${y}" font-family="Fraunces" font-size="${size}" fill="${ink}" letter-spacing="-0.5">Sunny Stories</text></g>`;
// paper grain, drawn once per image: a faint noise as in the episodes
const GRAIN = `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0.3  0 0 0 0 0.22  0 0 0 0 0.12  0 0 0 0.07 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>`;
const paperBg = (W, H, fill = C.paper) => `<rect width="${W}" height="${H}" fill="${fill}"/><rect width="${W}" height="${H}" fill="${fill}" filter="url(#grain)"/>`;
// torn-paper strip: a wavy hill edge, like cut paper laid down
const torn = (W, y, fill, amp = 14, seed = 1) => { let d = `M0 ${y}`; for (let x = 0; x <= W; x += 40) d += ` L${x} ${(y + Math.sin(x / 61 + seed) * amp + Math.sin(x / 17 + seed * 3) * amp * 0.25).toFixed(1)}`; return `<path d="${d} L${W} 99999 L0 99999 Z" fill="${fill}" filter="url(#lift)"/>`; };
const svgOpen = (W, H) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}${GRAIN}</defs>`;
const lines = (x, y, size, lh, arr, fill = C.ink, family = 'Plus Jakarta Sans', weight = 500, anchor = 'start') => arr.map((t, i) => `<text x="${x}" y="${y + i * lh}" font-family="${family === 'Plus Jakarta Sans' ? (weight >= 600 ? 'Plus Jakarta Sans SemiBold' : 'Plus Jakarta Sans Medium') : family}" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${E(t)}</text>`).join('');

// ---------- 1. account dressing ----------
// profile: the round logo on warm paper, inside the circle crop every platform uses
save('profile-1080.png', `${svgOpen(1080, 1080)}${paperBg(1080, 1080)}<g transform="translate(140 140) scale(1.6)">${readFileSync(`${REPO}logo.svg`, 'utf8').replace(/<\?xml[^>]*>/, '').replace(/<svg[^>]*>/, '').replace('</svg>', '')}</g></svg>`, 1080);
// cast group, transparent, reused everywhere
const cast = (x, feet, s, opts = {}) => P.gran({ x: x - 290 * s, y: feet, scale: 0.46 * s, facing: 1, t: 1, ...(opts.gran || {}) })
  + P.ruby({ x: x, y: feet, scale: 0.37 * s, facing: -1, t: 1.4, ...(opts.ruby || {}) })
  + P.sam({ x: x + 240 * s, y: feet, scale: 0.30 * s, facing: -1, t: 0.6, ...(opts.sam || {}) });
// YouTube banner: everything that matters inside the 1235×338 centre (text and logo safe area)
{ const W = 2560, H = 1440, sx = (W - 1235) / 2, sy = (H - 338) / 2, feet = sy + 330;
  save('youtube-banner-2560x1440.png', `${svgOpen(W, H)}<rect width="${W}" height="${H}" fill="${C.sky}"/>
    <circle cx="${sx + 1235 + 420}" cy="${sy - 30}" r="80" fill="${C.sun}"/>
    ${torn(W, feet - 110, C.sea, 10, 2)}${torn(W, feet - 40, C.sand, 12, 5)}
    ${P.van({ x: sx + 1235 + 360, y: feet + 2, scale: 0.4, facing: -1 })}
    ${cast(sx + 1020, feet, 0.66, { gran: { facing: 1 }, ruby: { facing: -1 }, sam: { facing: -1, arm: -60 } })}
    <text x="${sx + 10}" y="${sy + 160}" font-family="Fraunces" font-size="112" fill="${C.deep}" letter-spacing="-2">Sunny Stories</text>
    <text x="${sx + 14}" y="${sy + 230}" font-family="Fraunces" font-size="38" fill="${C.ink}">Gran's Van: a new Australian place every Monday</text></svg>`, W);
  save('youtube-banner-safe-area-check.png', `${svgOpen(W, H)}<image href="data:image/png;base64,${readFileSync(`${OUT}/youtube-banner-2560x1440.png`).toString('base64')}" width="${W}" height="${H}"/>
    <rect x="${sx}" y="${sy}" width="1235" height="338" fill="none" stroke="${C.terra}" stroke-width="8" stroke-dasharray="30 20"/><rect x="${(W - 1546) / 2}" y="${(H - 423) / 2}" width="1546" height="423" fill="none" stroke="${C.deep}" stroke-width="5" stroke-dasharray="10 14"/></svg>`, 1280); }
// Facebook cover 1640×924: key content in the middle 1100×520 (phones crop the sides)
{ const W = 1640, H = 924, feet = 790;
  save('facebook-cover-1640x924.png', `${svgOpen(W, H)}<rect width="${W}" height="${H}" fill="${C.sky}"/>
    <circle cx="1330" cy="230" r="66" fill="${C.sun}"/>
    ${torn(W, feet - 120, C.sea, 10, 2)}${torn(W, feet - 46, C.sand, 12, 5)}
    ${P.van({ x: 1350, y: feet + 2, scale: 0.36, facing: -1 })}
    ${cast(980, feet, 0.56, { gran: { facing: 1 }, ruby: { facing: -1 }, sam: { facing: -1, arm: -60 } })}
    <text x="300" y="300" font-family="Fraunces" font-size="96" fill="${C.deep}" letter-spacing="-2">Sunny Stories</text>
    <text x="304" y="364" font-family="Fraunces" font-size="36" fill="${C.ink}">Gran's Van: a new Australian place every Monday</text></svg>`, W); }
// highlight covers (1080×1920, the icon inside the centre circle)
const icons = {
  episodes: `<circle cx="540" cy="960" r="250" fill="${C.deep}"/><path d="M490 860 L640 960 L490 1060 Z" fill="${C.paper}"/>`,
  printables: `<circle cx="540" cy="960" r="250" fill="${C.green}"/><rect x="440" y="840" width="200" height="250" rx="14" fill="${C.paper}"/><path d="M475 900 L605 900 M475 950 L605 950 M475 1000 L570 1000" stroke="${C.green}" stroke-width="14" stroke-linecap="round"/>`,
  places: `<circle cx="540" cy="960" r="250" fill="${C.terra}"/><path d="M540 1090 C 470 1000 440 960 440 910 A100 100 0 0 1 640 910 C 640 960 610 1000 540 1090 Z" fill="${C.paper}"/><circle cx="540" cy="910" r="38" fill="${C.terra}"/>`,
};
for (const [k, ic] of Object.entries(icons)) save(`highlight-${k}.png`, `${svgOpen(1080, 1920)}${paperBg(1080, 1920)}${ic}</svg>`, 1080);
// character art, transparent
const art = { gran: (s) => P.gran({ x: 500, y: 1180, scale: s, t: 1 }), ruby: (s) => P.ruby({ x: 500, y: 1180, scale: s, t: 1.3 }), sam: (s) => P.sam({ x: 500, y: 1180, scale: s, t: 0.6 }),
  mum: (s) => P.parent({ who: 'mum', x: 500, y: 1180, scale: s, t: 1 }), dad: (s) => P.parent({ who: 'dad', x: 500, y: 1180, scale: s, t: 1 }) };
const scaleOf = { gran: 1.12, ruby: 1.12, sam: 1.12, mum: 1.12, dad: 1.12 };
for (const [k, f] of Object.entries(art)) save(`character-${k}.png`, `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1200"><defs>${P.defs()}</defs>${f(scaleOf[k])}</svg>`, 1000);
save('character-van.png', `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700"><defs>${P.defs()}</defs>${P.van({ x: 600, y: 680, scale: 1.05, facing: 1 })}</svg>`, 1200);
save('character-cast-group.png', `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900"><defs>${P.defs()}</defs>${cast(700, 880, 1.6, { gran: { facing: 1 }, ruby: { facing: -1 }, sam: { facing: -1 } })}</svg>`, 1400);

// ---------- 2. pre-launch tiles (1080×1350) ----------
const tile = (name, body) => save(name, `${svgOpen(1080, 1350)}${paperBg(1080, 1350)}${body}${word(540, 1290, 30)}</svg>`, 1080);
// Meet Gran
tile('post2-wed23dec-meet-gran.png', `
  <text x="90" y="200" font-family="Fraunces" font-size="120" fill="${C.deep}" letter-spacing="-3">Meet Gran.</text>
  ${lines(94, 282, 38, 54, ['A straw hat, a folded paper map,', 'and a plan: 52 places in one year.'], C.ink)}
  ${torn(1080, 1080, C.sand, 16, 3)}
  ${P.van({ x: 820, y: 1120, scale: 0.42, facing: -1 })}
  ${P.gran({ x: 400, y: 1130, scale: 0.7, t: 1, facing: 1, arm: -50 })}`);
// Meet Ruby / Meet Sam (carousel)
tile('post3-sun27dec-meet-ruby-and-sam-1.png', `
  <text x="90" y="200" font-family="Fraunces" font-size="120" fill="${C.deep}" letter-spacing="-3">Meet Ruby.</text>
  ${lines(94, 282, 38, 54, ['Eight. Asks why. Writes it all', 'down in her green notebook.'], C.ink)}
  ${torn(1080, 1080, C.sand, 16, 7)}
  ${P.ruby({ x: 560, y: 1130, scale: 0.66, t: 1.3, facing: -1, arm: -40 })}`);
tile('post3-sun27dec-meet-ruby-and-sam-2.png', `
  <text x="90" y="200" font-family="Fraunces" font-size="120" fill="${C.deep}" letter-spacing="-3">Meet Sam.</text>
  ${lines(94, 282, 38, 54, ['Six. Animal-mad, binoculars', 'ready, a turtle on his shirt.'], C.ink)}
  ${torn(1080, 1080, C.sand, 16, 9)}
  ${P.sam({ x: 540, y: 1130, scale: 0.7, t: 0.6, facing: -1, arm: -60 })}`);
// 52 places, one every Monday: the season's dots on the real coastline, names hidden but the start
{ const aus = JSON.parse(readFileSync(`${HERE}aus.json`, 'utf8')), season = JSON.parse(readFileSync(`${HERE}season-dots.json`, 'utf8'));
  const S = season.places || season, lonMin = 112.5, lonMax = 154.2, latMin = -44, latMax = -9.8;
  const mw = 900, mh = mw * ((latMax - latMin) / (lonMax - lonMin)) * 1.05, ox = 90, oy = 360;
  const X = (lon) => ox + ((lon - lonMin) / (lonMax - lonMin)) * mw, Y = (lat) => oy + ((latMax - lat) / (latMax - latMin)) * mh;
  let d = '';
  for (const f of aus.features) { const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (const poly of polys) for (const ring of poly) { if (ring.length < 25) continue; d += 'M' + ring.map(([lo, la]) => `${X(lo).toFixed(1)} ${Y(la).toFixed(1)}`).join('L') + 'Z'; } }
  const dots = S.map((s, i) => i === 0 ? '' : `<circle cx="${X(s.lon).toFixed(1)}" cy="${Y(s.lat).toFixed(1)}" r="9" fill="${C.paper}" stroke="${C.deep}" stroke-width="4"/>`).join('');
  const m = S[0];
  tile('post4-tue29dec-52-places.png', `
    <text x="90" y="190" font-family="Fraunces" font-size="104" fill="${C.deep}" letter-spacing="-3">52 places.</text>
    <text x="90" y="300" font-family="Fraunces" font-size="104" fill="${C.ink}" letter-spacing="-3">One every Monday.</text>
    <path d="${d}" fill="${C.sand}" stroke="#d9c79e" stroke-width="3" filter="url(#lift)"/>${dots}
    <circle cx="${X(m.lon)}" cy="${Y(m.lat)}" r="16" fill="${C.terra}" stroke="${C.paper}" stroke-width="5"/>
    <text x="${X(m.lon) - 26}" y="${Y(m.lat) + 6}" text-anchor="end" font-family="Fraunces" font-size="34" fill="${C.ink}">We start here</text>`); }
// We start at Mooloolaba
tile('post5-fri01jan-we-start-at-mooloolaba.png', `
  <text x="90" y="190" font-family="Fraunces" font-size="104" fill="${C.deep}" letter-spacing="-3">We start at</text>
  <text x="90" y="300" font-family="Fraunces" font-size="104" fill="${C.deep}" letter-spacing="-3">Mooloolaba.</text>
  ${lines(94, 380, 38, 54, ['Monday 4 January, 6 am, on YouTube.'], C.ink)}
  <rect x="0" y="560" width="1080" height="560" fill="${C.sky}"/><circle cx="880" cy="640" r="60" fill="${C.sun}"/>
  ${torn(1080, 880, C.sea, 12, 4)}${torn(1080, 980, C.sand, 14, 6)}
  ${P.van({ x: 900, y: 1110, scale: 0.3, facing: -1 })}
  ${cast(470, 1120, 0.95, { gran: { facing: 1, arm: -55 }, ruby: { facing: -1 }, sam: { facing: -1 } })}`);

// ---------- 3. launch week tiles ----------
// Learn it: Mooloolaba (words copied from the place's learning layer, next/_build.py, checked against the Council pages)
const wrap = (text, max) => { const out = []; let line = ''; for (const w of text.split(' ')) { if ((line + ' ' + w).trim().length > max) { out.push(line.trim()); line = w; } else line += ' ' + w; } if (line.trim()) out.push(line.trim()); return out; };
const factList = (y0, facts, max = 40, size = 36, lh = 50) => { let y = y0, s = ''; facts.forEach((f, i) => { const ls = wrap(f, max);
  s += `<circle cx="112" cy="${y - 12}" r="26" fill="${C.sun}"/><text x="112" y="${y}" text-anchor="middle" font-family="Fraunces" font-size="30" fill="${C.ink}">${i + 1}</text>` + lines(160, y, size, lh, ls, C.ink); y += ls.length * lh + 46; }); return s; };
const young = ["Mooloolaba sits where the Mooloolah River meets the sea.", "Its name may come from 'mulu', a word for snapper fish, or 'mullu', which means red-bellied black snake.", "Lots of little shellfish called pipis, or eugarie, live in the sand around The Spit."];
const older = ["In 1861 Lieutenant Heath surveyed the mouth of the Mooloolah River and its harbour.", "From 1870 to 1884 Mooloolah Heads was the way into the Maroochy district: a port sheltered by the headland at Point Cartwright.", "The name Mooloolaba was adopted when the first blocks of land were sold here, on 1 January 1921."];
const country = "Mooloolaba is Kabi Kabi Country. The Murulla people of Jhdungah Country, within the Kabi Kabi Nation, are saltwater people: shellfish eaters, canoe makers and people of the fishing nets. The Kabi Kabi had a permanent camp at Point Cartwright, and large shell middens have been found at The Spit.";
tile('post8-wed06jan-learn-mooloolaba-1.png', `
  <text x="90" y="200" font-family="Fraunces" font-size="112" fill="${C.deep}" letter-spacing="-3">Learn</text>
  <text x="90" y="310" font-family="Fraunces" font-size="112" fill="${C.deep}" letter-spacing="-3">Mooloolaba.</text>
  ${lines(94, 392, 36, 52, ['Three true things for ages 5 to 7,', 'three for ages 8 to 11.'], C.ink)}
  ${torn(1080, 1000, C.sand, 16, 2)}
  ${P.ruby({ x: 520, y: 1110, scale: 0.6, t: 1.3, facing: 1, write: 1, arm: 70 })}`);
tile('post8-wed06jan-learn-mooloolaba-2.png', `
  <text x="90" y="170" font-family="Fraunces" font-size="84" fill="${C.deep}" letter-spacing="-2">Ages 5 to 7</text>
  ${factList(300, young)}`);
tile('post8-wed06jan-learn-mooloolaba-3.png', `
  <text x="90" y="170" font-family="Fraunces" font-size="84" fill="${C.deep}" letter-spacing="-2">Ages 8 to 11</text>
  ${factList(300, older)}`);
tile('post8-wed06jan-learn-mooloolaba-4.png', `
  <text x="90" y="170" font-family="Fraunces" font-size="84" fill="${C.deep}" letter-spacing="-2">First Peoples</text>
  ${lines(90, 290, 37, 54, wrap(country, 44), C.ink)}
  ${lines(90, 1150, 26, 38, ['From the Sunshine Coast Council heritage pages.', 'Activity page and sources at sunnystories.co'], C.soft)}`);
// Friday clue: Gran's clue from the episode, word for word; place 2's number, state and date are already public on the site
tile('post9-fri08jan-clue.png', `
  <text x="90" y="200" font-family="Fraunces" font-size="112" fill="${C.deep}" letter-spacing="-3">Where to next?</text>
  ${lines(94, 300, 40, 58, wrap("Gran's one clue: \u201cNext week we're visiting someone who sleeps up to twenty hours a day. Up a tree.\u201d", 42), C.ink)}
  ${torn(1080, 1010, C.sand, 16, 8)}
  <g filter="url(#lift)"><path d="M120 760 C 380 700 600 760 960 690" stroke="#8a6440" stroke-width="22" fill="none" stroke-linecap="round"/>
  ${[[230, 728, -30], [330, 712, 20], [450, 730, -40], [560, 735, 25], [680, 718, -20], [800, 708, 30], [900, 694, -25]].map(([x, y, a]) => `<ellipse cx="${x}" cy="${y + 40}" rx="20" ry="62" fill="#7aa36a" transform="rotate(${a} ${x} ${y})"/>`).join('')}</g>
  <text x="540" y="960" text-anchor="middle" font-family="Fraunces" font-size="150" fill="${C.terra}">?</text>
  ${lines(540, 1170, 34, 48, ['Place 2 \u00b7 Queensland \u00b7 Monday 11 January'], C.ink, 'Plus Jakarta Sans', 600, 'middle')}`);
