// Cut-paper scenery for puppet episodes, in the same flat-paper look as the cast (scripts/puppets.mjs):
//   foreground(env, t, W, H): pieces of the setting that stand in FRONT of the cast in the bottom corners (dune grass,
//     ferns, spinifex, snow, reeds, a lookout post), swaying a little. Drawn on their own layer, which moves a touch more
//     than the cast as the camera moves, so a scene has depth.
//   prop(what, t): a real thing seen up close (a turtle, a shell, a gum leaf …), drawn about 600 units across around
//     (0,0), for close-up cutaways. PROPS lists them.

const INK = '#2b2523';
// THE BREEZE (Jeff, 26 Dec 2026): one wind for the whole frame. Gusts build and ease (-1..1); x delays it across the
// picture so a gust travels through the grass and reaches the cast a moment later. Puppets use the same function.
export const breeze = (t, x = 0) => { const u = t - x * 0.0006, g = 0.55 + 0.45 * Math.sin(u * 0.41 + 1.3) * Math.sin(u * 0.17 + 0.4);
  return (Math.sin(u * 2.1) * 0.55 + Math.sin(u * 3.7 + 1.1) * 0.3 + Math.sin(u * 0.9 + 2.2) * 0.15) * g; };
const rnd = (i) => { const x = Math.sin(i * 91.7 + 17.3) * 43758.5453; return x - Math.floor(x); };

// a tuft of blades from (x, y): n blades, height h, sway by t
function tuft(x, y, h, n, cols, t, seed, lean = 0) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1 || 1) - 0.5) * 1.1 + lean + (rnd(seed + i) - 0.5) * 0.3;
    const len = h * (0.6 + 0.4 * rnd(seed + i + 40));
    const sway = Math.sin(t * 1.3 + seed + i * 0.7) * 0.025 + (breeze(t, x) + 0.35) * 0.08 * (0.7 + 0.3 * rnd(seed + i + 3)); // leans with the gusts
    const tx = x + Math.sin(a + sway) * len, ty = y - Math.cos(a + sway) * len;
    const mx = x + Math.sin(a * 0.4 + sway) * len * 0.5, my = y - len * 0.55;
    const w = 7 + 5 * rnd(seed + i + 9);
    s += `<path d="M${x - w} ${y} Q${mx} ${my} ${tx} ${ty} Q${mx + w * 0.4} ${my} ${x + w} ${y} Z" fill="${cols[i % cols.length]}" stroke="${INK}" stroke-opacity="0.25" stroke-width="2"/>`;
  }
  return s;
}
function fern(x, y, len, ang, col, t, seed) { // a frond: a curved stem with leaflets both sides
  const sway = Math.sin(t * 0.9 + seed) * 2.5;
  let s = `<g transform="translate(${x} ${y}) rotate(${ang + sway})"><path d="M0 0 Q${len * 0.15} ${-len * 0.55} ${len * 0.05} ${-len}" stroke="${col}" stroke-width="6" fill="none"/>`;
  for (let i = 1; i < 12; i++) {
    const k = i / 12, py = -len * k, px = len * 0.15 * Math.sin(k * Math.PI) * 0.8, l = len * 0.28 * (1 - k * 0.75);
    s += `<path d="M${px} ${py} q${l * 0.5} ${-l * 0.15} ${l} ${-l * 0.45} q${-l * 0.55} ${l * 0.05} ${-l} ${l * 0.45}Z" fill="${col}"/>`;
    s += `<path d="M${px} ${py} q${-l * 0.5} ${-l * 0.15} ${-l} ${-l * 0.45} q${l * 0.55} ${l * 0.05} ${l} ${l * 0.45}Z" fill="${col}"/>`;
  }
  return s + '</g>';
}
const mound = (cx, y, rx, ry, fill, edge) => `<ellipse cx="${cx}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${edge}" stroke-width="4"/>`;

export const FOREGROUND = ['beach', 'river', 'bush', 'rainforest', 'desert', 'snow', 'rain', 'night', 'lookout'];
// seen(l, t, r, b): whether a box is in view. resvg panics on a group wholly outside a zoomed view, so off-view pieces are left out
export function foreground(env, t, W, H, seen = () => true) {
  const B = H + 14, L = W * 0.04, R = W * 0.96, h = H * 0.27;
  const near = (x) => seen(x - 340, B - h * 2.1, x + 340, B + 130);
  const both = (fn) => (near(L) ? fn(L, -1) : '') + (near(R) ? fn(R, 1) : '');
  switch (env) {
    case 'beach': return both((x, d) => mound(x, B + 4, 240, 95, '#e2c78e', '#c7a866') + tuft(x + d * 30, B - 50, h, 12, ['#9bab5e', '#b8b56c', '#7f9550'], t, x, d * 0.15));
    case 'river': return both((x, d) => tuft(x, B, h * 1.3, 10, ['#6f8a45', '#8aa057', '#5d7a3b'], t, x)
      + [0, 1].map((i) => { const rx = x + d * (40 + i * 50), sw = Math.sin(t * 1.1 + i + x) * 4; return `<path d="M${rx} ${B} L${rx + sw} ${B - h * (1.45 + i * 0.2)}" stroke="#6b7a3a" stroke-width="5"/><rect x="${rx + sw - 9}" y="${B - h * (1.45 + i * 0.2)}" width="18" height="${h * 0.32}" rx="9" fill="#7a4a2b"/>`; }).join(''));
    case 'bush': return both((x, d) => tuft(x, B, h, 14, ['#7d9a4a', '#97ad5a', '#6a8540', '#a8a85c'], t, x, d * 0.1) + tuft(x + d * 90, B, h * 0.7, 9, ['#6a8540', '#8aa057'], t, x + 5, -d * 0.1));
    case 'rainforest': return both((x, d) => [0, 1, 2].map((i) => fern(x + d * i * 30, B, h * (1.9 - i * 0.3), d * (-30 + i * 22) * -1, ['#3f6b2f', '#4f7d38', '#355e28'][i], t, x + i)).join(''));
    case 'desert': return both((x, d) => `<path d="M${x - d * 160} ${B} Q${x - d * 150} ${B - 120} ${x - d * 40} ${B - 135} Q${x + d * 60} ${B - 120} ${x + d * 90} ${B} Z" fill="#a8532f" stroke="#7d3a1f" stroke-width="4"/>`
      + tuft(x + d * 110, B, h * 0.8, 14, ['#c2a64e', '#a89040', '#d1b866'], t, x, 0));
    case 'snow': return both((x, d) => tuft(x + d * 40, B - 40, h * 0.7, 6, ['#5b6b4a', '#47573a'], t, x) + mound(x, B + 20, 230, 95, '#f7fafc', '#c9d8e6'));
    case 'rain': return both((x, d) => tuft(x, B, h * 1.1, 11, ['#4f6b3c', '#5e7a47', '#3f5a30'], t, x, d * 0.1));
    case 'night': return both((x, d) => tuft(x, B, h * 1.1, 12, ['#16241a', '#1d2e21', '#101a13'], t, x, d * 0.1));
    case 'lookout': return (near(R) ? `<rect x="${W * 0.94}" y="${B - h * 1.6}" width="46" height="${h * 1.6}" rx="6" fill="#8a5a32" stroke="#5f3c22" stroke-width="4"/>
      <rect x="${W * 0.86}" y="${B - h * 1.45}" width="${W * 0.16}" height="26" rx="8" fill="#9a6a3c" stroke="#5f3c22" stroke-width="4"/>` : '')
      + (near(L) ? tuft(L, B, h, 9, ['#7d9a4a', '#97ad5a', '#6a8540'], t, 3) : '');
    default: return '';
  }
}

// ---- props for close-ups ----
const P = {
  turtle: (t) => `<g transform="rotate(${Math.sin(t * 0.8) * 4})">
    ${[[-170, -120, -30], [170, -120, 30], [-150, 130, -150], [150, 130, 150]].map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="110" ry="46" fill="#7aa05a" stroke="#4d6d38" stroke-width="6" transform="rotate(${r + Math.sin(t * 2 + x) * 10} ${x} ${y})"/>`).join('')}
    <ellipse cx="0" cy="-250" rx="62" ry="78" fill="#86ad63" stroke="#4d6d38" stroke-width="6"/><circle cx="-24" cy="-272" r="9" fill="${INK}"/><circle cx="24" cy="-272" r="9" fill="${INK}"/>
    <ellipse cx="0" cy="0" rx="200" ry="230" fill="#8c6a3e" stroke="#5c4223" stroke-width="8"/>
    ${[[0, -80], [-90, 10], [90, 10], [0, 100], [-60, -150], [60, -150]].map(([x, y]) => `<path d="M${x} ${y - 55} l50 28 v56 l-50 28 l-50 -28 v-56z" fill="#a8844c" stroke="#5c4223" stroke-width="5"/>`).join('')}</g>`,
  shell: () => `<path d="M0 220 L-250 -20 ${Array.from({ length: 7 }, (_, i) => { const a = Math.PI * (1 - (i + 1) / 7), x = Math.cos(a) * 250, y = -20 - Math.sin(a) * 230; return `Q${(Math.cos(a + 0.22) * 275).toFixed(0)} ${(-20 - Math.sin(a + 0.22) * 255).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)}`; }).join(' ')} Z" fill="#f3d6c2" stroke="#b98a6e" stroke-width="8"/>
    ${[-160, -95, -32, 32, 95, 160].map((x) => `<path d="M0 210 Q${x * 0.6} 0 ${x} -200" stroke="#d9a98a" stroke-width="10" fill="none"/>`).join('')}
    <path d="M-60 220 L60 220 L40 270 L-40 270 Z" fill="#e8c2a8" stroke="#b98a6e" stroke-width="6"/>`,
  leaf: (t) => `<g transform="rotate(${-25 + Math.sin(t) * 5})"><path d="M0 -300 Q130 -120 40 140 Q10 220 0 300 Q-10 220 -40 140 Q-130 -120 0 -300Z" fill="#8aa35e" stroke="#5f7a3c" stroke-width="7"/>
    <path d="M0 -280 Q8 0 0 300" stroke="#c9c27a" stroke-width="8" fill="none"/>${[-180, -100, -20, 60].map((y) => `<path d="M2 ${y} Q40 ${y - 30} 70 ${y - 80}M-2 ${y} Q-40 ${y - 30} -70 ${y - 80}" stroke="#c9c27a" stroke-width="5" fill="none"/>`).join('')}</g>`,
  fish: (t) => `<g transform="translate(${Math.sin(t * 1.2) * 20} 0)"><path d="M180 0 L300 -110 L290 110 Z" fill="#f0a64a" stroke="#b9722a" stroke-width="7" transform="rotate(${Math.sin(t * 6) * 8} 180 0)"/>
    <ellipse cx="0" cy="0" rx="230" ry="130" fill="#f6c25a" stroke="#b9722a" stroke-width="8"/><path d="M-60 -125 Q0 -200 70 -125" fill="#f0a64a" stroke="#b9722a" stroke-width="6"/>
    ${[-40, 40, 120].map((x) => `<path d="M${x} -110 Q${x + 40} 0 ${x} 110" stroke="#38a2c2" stroke-width="22" fill="none" opacity="0.8"/>`).join('')}<circle cx="-150" cy="-25" r="24" fill="#fff"/><circle cx="-155" cy="-25" r="13" fill="${INK}"/></g>`,
  feather: (t) => `<g transform="rotate(${30 + Math.sin(t * 0.9) * 6})"><path d="M0 -320 Q150 -60 30 260 L0 300 L-30 260 Q-150 -60 0 -320Z" fill="#e8e2d6" stroke="#a9a293" stroke-width="7"/>
    <path d="M0 -300 L0 330" stroke="#8d8577" stroke-width="9"/>${[-220, -150, -80, -10, 60, 130].map((y) => `<path d="M0 ${y} L80 ${y - 50}M0 ${y} L-80 ${y - 50}" stroke="#cfc7b8" stroke-width="5"/>`).join('')}</g>`,
  crab: (t) => `<g transform="translate(${Math.sin(t * 2) * 30} 0)">${[-1, 1].map((d) => [0, 1, 2].map((i) => `<path d="M${d * 150} ${-10 + i * 45} l${d * 110} ${30 + i * 25}" stroke="#c95d3c" stroke-width="20" stroke-linecap="round"/>`).join('')
    + `<path d="M${d * 120} -90 l${d * 80} -120" stroke="#c95d3c" stroke-width="24" stroke-linecap="round"/><path d="M${d * 200} -210 a70 60 0 1 1 ${d * 2} 0 l${d * -10} 40z" fill="#e2704a" stroke="#9a3f26" stroke-width="7" transform="rotate(${d * Math.sin(t * 3) * 10} ${d * 200} -210)"/>`).join('')}
    <ellipse cx="0" cy="0" rx="190" ry="120" fill="#e2704a" stroke="#9a3f26" stroke-width="8"/><path d="M-50 -110 l0 -60M50 -110 l0 -60" stroke="#9a3f26" stroke-width="10"/><circle cx="-50" cy="-178" r="20" fill="${INK}"/><circle cx="50" cy="-178" r="20" fill="${INK}"/></g>`,
  starfish: (t) => `<g transform="rotate(${t * 6})"><path d="${Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 110 : 280, a = (i * 36 - 90) * Math.PI / 180; return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(0)} ${(Math.sin(a) * r).toFixed(0)}`; }).join(' ')}Z" fill="#e8895a" stroke="#a85432" stroke-width="10" stroke-linejoin="round"/>
    ${Array.from({ length: 14 }, (_, i) => `<circle cx="${(Math.cos(i * 2.4) * (40 + (i % 5) * 35)).toFixed(0)}" cy="${(Math.sin(i * 2.4) * (40 + (i % 5) * 35)).toFixed(0)}" r="11" fill="#f6c09a"/>`).join('')}</g>`,
  flower: (t) => `<g transform="rotate(${Math.sin(t * 0.7) * 4})"><path d="M0 60 Q20 200 -10 330" stroke="#5f7a3c" stroke-width="16" fill="none"/>
    ${Array.from({ length: 8 }, (_, i) => `<ellipse cx="0" cy="-130" rx="62" ry="125" fill="#f3d14a" stroke="#c49a22" stroke-width="6" transform="rotate(${i * 45} 0 0)"/>`).join('')}<circle r="85" fill="#8a5a32" stroke="#5f3c22" stroke-width="6"/></g>`,
  banksia: (t) => `<g transform="rotate(${-8 + Math.sin(t * 0.8) * 3})"><rect x="-14" y="200" width="28" height="140" fill="#6b4423"/>
    <rect x="-120" y="-280" width="240" height="500" rx="120" fill="#e7a23a" stroke="#a8691c" stroke-width="8"/>
    ${Array.from({ length: 60 }, (_, i) => { const y = -240 + (i % 15) * 31, x = -95 + Math.floor(i / 15) * 63 + (i % 2) * 14; return `<path d="M${x} ${y} l18 -14" stroke="#b5741f" stroke-width="7" stroke-linecap="round"/>`; }).join('')}
    ${[-1, 1].map((d) => `<path d="M${d * 20} 240 Q${d * 200} 220 ${d * 260} 120 Q${d * 150} 160 ${d * 20} 240Z" fill="#6f8a45" stroke="#4d6d38" stroke-width="6"/>`).join('')}</g>`,
  // an Australian pelican: white, black wing feathers, the long pale-pink bill with its pouch (Jeff, 18 Dec: "it would be great to see one")
  pelican: (t) => `<g>
    ${[-60, 20].map((x, i) => `<path d="M${x} 130 L${x + 5} 228" stroke="#8d8577" stroke-width="20" stroke-linecap="round"/><path d="M${x - 36} 250 L${x + 5} 224 L${x + 52} 250 Q${x + 8} 260 ${x - 36} 250Z" fill="#c9a07a" stroke="#8d6a4c" stroke-width="5"/>`).join('')}
    <g transform="rotate(${Math.sin(t * 0.8) * 2} 0 140)">
    <path d="M70 40 Q60 -110 120 -190" stroke="#a9a293" stroke-width="58" fill="none" stroke-linecap="round"/><path d="M70 40 Q60 -110 120 -190" stroke="#f6f3ec" stroke-width="46" fill="none" stroke-linecap="round"/>
    <path d="M-250 60 Q-150 -70 20 -40 Q120 -20 140 60 Q120 150 -40 160 Q-200 160 -250 60Z" fill="#f6f3ec" stroke="#a9a293" stroke-width="7"/>
    <path d="M-270 40 Q-160 -40 0 0 Q-60 60 -180 80 Q-240 80 -270 40Z" fill="#2b2523" stroke="#1a1614" stroke-width="5"/>
    <path d="M-230 30 Q-140 -20 -20 10" stroke="#e8e2d6" stroke-width="10" fill="none" stroke-linecap="round"/>
    <circle cx="125" cy="-205" r="52" fill="#f6f3ec" stroke="#a9a293" stroke-width="7"/>
    <path d="M150 -190 Q240 -120 330 -140 Q380 -150 395 -170 Q300 -165 165 -215Z" fill="#f2b8a6" stroke="#b9786a" stroke-width="6" transform="rotate(${Math.sin(t * 1.7) * 2} 150 -200)"/>
    <path d="M160 -222 L400 -178 Q405 -168 395 -166 L158 -200Z" fill="#f3d27e" stroke="#b98d3a" stroke-width="6"/>
    <circle cx="138" cy="-222" r="15" fill="#f6dc8a"/><circle cx="138" cy="-222" r="8" fill="${INK}"/><circle cx="141" cy="-225" r="2.6" fill="#fff"/></g></g>`,
  // pipis (eugarie): little smooth wedge shells, pale with a lilac blush, sitting in wet sand (Jeff, 24 Dec: "show a pippi in the sand")
  pipi: (t) => {
    const shell = (x, y, r, k, sunk) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})">
      <path d="M-100 28 Q-78 -58 0 -64 Q78 -58 104 22 Q2 58 -100 28Z" fill="#f2e6d6" stroke="#b9a088" stroke-width="6"/>
      <path d="M-70 22 Q-52 -36 2 -40 Q56 -36 76 18" fill="none" stroke="#c7a6c4" stroke-width="7" opacity="0.8"/>
      <path d="M-42 18 Q-30 -14 4 -16 Q36 -14 48 14" fill="none" stroke="#c7a6c4" stroke-width="6" opacity="0.6"/>
      <path d="M-60 -30 Q-30 -52 10 -52" stroke="#fff" stroke-width="7" opacity="0.7" fill="none" stroke-linecap="round"/>
      ${sunk ? `<path d="M-120 ${sunk} Q0 ${sunk - 14} 120 ${sunk} L120 80 L-120 80Z" fill="#d6c095"/>` : ''}</g>`;
    const bub = [0, 1, 2].map((i) => { const k = ((t * 0.35 + i / 3) % 1); return `<circle cx="${-150 + i * 140}" cy="${60 - k * 120}" r="${6 + 3 * i}" fill="none" stroke="#fff" stroke-width="3" opacity="${(0.7 * (1 - k)).toFixed(2)}"/>`; }).join('');
    return `<ellipse cx="0" cy="60" rx="340" ry="150" fill="#dcc79c" stroke="#b9a274" stroke-width="7"/>
      <ellipse cx="-80" cy="90" rx="170" ry="60" fill="#c9b385" opacity="0.7"/><ellipse cx="150" cy="40" rx="110" ry="40" fill="#c9b385" opacity="0.5"/>
      ${[[-230, 120], [250, 110], [-20, 170], [120, 150]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="9" ry="5" fill="#a88f62"/>`).join('')}
      ${shell(-160, 40, -14, 1.05, 0)}${shell(70, -10, 10, 1.25, 0)}${shell(220, 85, 24, 0.9, 30)}${shell(-30, 120, -4, 0.8, 22)}${bub}`;
  },
  rock: () => `<path d="M-280 160 Q-300 -40 -150 -170 Q20 -260 170 -150 Q300 -50 270 160 Z" fill="#a08a72" stroke="#6e5c49" stroke-width="9"/>
    <path d="M-180 60 Q-60 0 60 40 Q160 70 230 20" stroke="#c7b39a" stroke-width="18" fill="none" opacity="0.7"/><path d="M-120 -80 Q0 -120 120 -90" stroke="#c7b39a" stroke-width="14" fill="none" opacity="0.6"/>`,
};
export const PROPS = Object.keys(P);
export const FEET = { pelican: 255 }; // props that stand: how far below their middle their feet are
export const prop = (what, t = 0) => (P[what] ? P[what](t) : '');
