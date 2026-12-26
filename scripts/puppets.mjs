// Cut-paper puppets for Sunny Stories episodes. Each character is built once from flat paper shapes (the approved
import { breeze } from './scenery.mjs';
// cast's colours and clothes), with moving parts: head (tilt, blink, mouth), a front arm on a shoulder pivot, a body bob.
// Units: 1000 = a character's full height, feet at (0,0), facing right. Mirror with facing:-1.

const PAPER = `
  <filter id="paper" x="-10%" y="-10%" width="120%" height="120%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.25  0 0 0 0 0.18  0 0 0 0 0.1  0 0 0 0.22 0" result="g"/>
    <feComposite in="g" in2="SourceGraphic" operator="in" result="gm"/>
    <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="gm"/></feMerge>
  </filter>
  <filter id="lift" x="-20%" y="-20%" width="140%" height="140%">
    <feDropShadow dx="3" dy="5" stdDeviation="2.5" flood-color="#2a1d10" flood-opacity="0.28"/>
  </filter>`;

export const defs = () => PAPER;

const C = {
  skin: '#f2c9a7', skinD: '#d9a884', cheek: '#ec9a8a',
  hair: '#ebe8e2', hairD: '#c9c4bb',
  shirt: '#93b6d8', shirtD: '#6d8fb5', shirtL: '#b4cde6',
  pants: '#c2b08a', pantsD: '#9e8c66', pantsL: '#d6c7a3',
  boot: '#8a5a35', bootD: '#5f3c22',
  belt: '#6b4423', buckle: '#d4ad62',
  straw: '#dfc78f', strawD: '#b89e62', band: '#2f3e5c',
  ink: '#2b2523', glass: '#3b3430', lip: '#b4485a', tongue: '#d8706a', book: '#f2e8cf', bookD: '#c8b58b',
};

// Mouth shapes (visemes) from the spoken letters: A open (the default, sized by loudness), O round,
// E wide with teeth, F lower lip under the teeth, M lips pressed (m/b/p). m = how open (0–1, from the voice).
function shapeMouth(x, y, w, m, shape, lip, tongue) {
  const teeth = '#fbf7ee';
  if (shape === 'M') return `<path d="M${x - w * 0.8} ${y + 2} Q${x} ${y + 6} ${x + w * 0.8} ${y + 2}" stroke="${lip}" stroke-width="9" fill="none" stroke-linecap="round"/>`;
  if (shape === 'O') { const r = w * (0.32 + 0.22 * m); return `<ellipse cx="${x}" cy="${y + 6 + 8 * m}" rx="${r}" ry="${r * 1.25}" fill="${lip}"/><ellipse cx="${x}" cy="${y + 10 + 10 * m}" rx="${r * 0.45}" ry="${r * 0.35}" fill="${tongue}"/>`; }
  if (shape === 'F') return `<path d="M${x - w * 0.75} ${y + 2} Q${x} ${y + 12} ${x + w * 0.75} ${y + 2} Q${x} ${y + 18} ${x - w * 0.75} ${y + 2} Z" fill="${lip}"/><rect x="${x - w * 0.5}" y="${y}" width="${w}" height="6" rx="3" fill="${teeth}"/>`;
  if (shape === 'E') { const h = 6 + 18 * m; return `<path d="M${x - w * 1.12} ${y} Q${x} ${y + 3} ${x + w * 1.12} ${y} Q${x + w * 0.9} ${y + h} ${x} ${y + h + 2} Q${x - w * 0.9} ${y + h} ${x - w * 1.12} ${y} Z" fill="${lip}"/><rect x="${x - w * 0.7}" y="${y + 1}" width="${w * 1.4}" height="${Math.min(7, h * 0.5)}" rx="3" fill="${teeth}"/>`; }
  return null;
}
// mouth: 0 closed … 1 wide. blink: 0 open … 1 shut.
function granHead({ mouth = 0, blink = 0, look = 0, lookY = 0, face = '', vis = '', t = 0, wind = 0 }) {
  const b = breeze(t) * wind; // loose wisps lift in the gusts
  const ey = 6 * lookY, X = EXPR[face] || {};
  const ex = 6 * look; // eyes drift towards what she looks at
  const lidY = -786 + 20 * (X.lid || 0);
  const eye = (x) => X.happy ? `<path d="M${x - 10 + ex} -772 Q${x + ex} -790 ${x + 10 + ex} -772" stroke="${C.ink}" stroke-width="6" fill="none" stroke-linecap="round"/>` : blink > 0.5
    ? `<path d="M${x - 10 + ex} -776 Q${x + ex} -770 ${x + 10 + ex} -776" stroke="${C.ink}" stroke-width="6" fill="none" stroke-linecap="round"/>`
    : `<ellipse cx="${x + ex}" cy="${-776 + ey}" rx="8.5" ry="${10 * (1 - blink * 0.6)}" fill="${C.ink}"/><circle cx="${x + 3 + ex}" cy="${-780 + ey}" r="2.6" fill="#fff"/><path d="M${x + 8 + ex} -785 L${x + 15 + ex} -791 M${x + 9 + ex} -780 L${x + 17 + ex} -783" stroke="${C.ink}" stroke-width="3" stroke-linecap="round"/>${X.lid ? `<path d="M${x - 13 + ex} -790 L${x + 13 + ex} -790 L${x + 13 + ex} ${lidY} L${x - 13 + ex} ${lidY} Z" fill="${C.skin}"/><path d="M${x - 11 + ex} ${lidY} L${x + 11 + ex} ${lidY}" stroke="${C.ink}" stroke-width="3.5" stroke-linecap="round"/>` : ''}`;
  const m = Math.max(0, Math.min(1, mouth));
  const shaped = vis && m >= 0.05 && face !== 'wow' ? shapeMouth(48, -718, 20, m, vis, C.lip, C.tongue) : (vis === 'M' ? shapeMouth(48, -718, 20, 0, 'M', C.lip, C.tongue) : null);
  const mouthSvg = shaped ? shaped : face === 'wow' && m < 0.35
    ? `<ellipse cx="48" cy="-708" rx="11" ry="15" fill="${C.lip}"/>`
    : m < 0.12
    ? (idleMouth(face, 48, -717, 20, C.lip, 8) || `<path d="M28 -717 Q47 -702 68 -718" stroke="${C.lip}" stroke-width="8" fill="none" stroke-linecap="round"/>`)
    : `<path d="M28 -718 Q47 -714 68 -718 Q66 ${-716 + 30 * m} 48 ${-712 + 32 * m} Q30 ${-716 + 30 * m} 28 -718 Z" fill="${C.lip}"/>
       <ellipse cx="48" cy="${-711 + 24 * m}" rx="${11 * m}" ry="${6 * m}" fill="${C.tongue}"/>`;
  return `
  <g filter="url(#lift)">
    <circle cx="-128" cy="-790" r="70" fill="${C.hair}" stroke="${C.hairD}" stroke-width="4"/><path d="M-176 -800 Q-128 -770 -80 -800" stroke="${C.hairD}" stroke-width="4" fill="none"/><path d="M-170 -770 Q-128 -748 -86 -770" stroke="${C.hairD}" stroke-width="3" fill="none"/>
    <path d="M-128 -760 Q-140 -900 -10 -912 Q110 -915 128 -800 L120 -760 Z" fill="${C.hair}" stroke="${C.hairD}" stroke-width="4"/>
    <path d="M-150 -846 Q${(-178 - 10 * b).toFixed(1)} ${(-880 - 8 * b).toFixed(1)} ${(-196 - 24 * b).toFixed(1)} ${(-866 - 14 * b).toFixed(1)}" stroke="${C.hairD}" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M-40 -910 Q${(-62 - 8 * b).toFixed(1)} ${(-946 - 6 * b).toFixed(1)} ${(-92 - 22 * b).toFixed(1)} ${(-944 - 12 * b).toFixed(1)}" stroke="${C.hair}" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M-40 -910 Q${(-62 - 8 * b).toFixed(1)} ${(-946 - 6 * b).toFixed(1)} ${(-92 - 22 * b).toFixed(1)} ${(-944 - 12 * b).toFixed(1)}" stroke="${C.hairD}" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.6"/>
    <circle cx="4" cy="-768" r="124" fill="${C.skin}" stroke="${C.skinD}" stroke-width="4"/>
    <path d="M-120 -790 Q-118 -880 -30 -890 Q-80 -850 -95 -760 Q-108 -720 -122 -735 Z" fill="${C.hair}" stroke="${C.hairD}" stroke-width="4"/>
    <ellipse cx="-96" cy="-760" rx="20" ry="28" fill="${C.skin}" stroke="${C.skinD}" stroke-width="4"/><circle cx="-98" cy="-726" r="10" fill="#f6f1e6" stroke="#cfc6b4" stroke-width="3"/>
    <circle cx="-6" cy="-738" r="22" fill="${C.cheek}" opacity="0.38"/><circle cx="96" cy="-738" r="18" fill="${C.cheek}" opacity="0.38"/>
    ${brows('M8 -818 Q28 -830 48 -820 M72 -820 Q88 -828 104 -818', face, C.hairD, 7)}
    ${eye(28)}${eye(88)}
    <circle cx="28" cy="-776" r="30" fill="#fff" fill-opacity="0.12" stroke="${C.glass}" stroke-width="6"/>
    <circle cx="90" cy="-776" r="27" fill="#fff" fill-opacity="0.12" stroke="${C.glass}" stroke-width="6"/>
    <path d="M58 -780 Q61 -786 64 -780" stroke="${C.glass}" stroke-width="5" fill="none"/>
    <path d="M-2 -782 L-60 -790" stroke="${C.glass}" stroke-width="5"/>
    <path d="M70 -760 Q84 -744 70 -738" stroke="${C.skinD}" stroke-width="5" fill="none" stroke-linecap="round"/>
    ${mouthSvg}
  </g>
  <g filter="url(#lift)">
    <path d="M-92 -888 Q-96 -990 6 -996 Q108 -990 104 -888 Z" fill="${C.straw}" stroke="${C.strawD}" stroke-width="4"/>
    <rect x="-95" y="-912" width="201" height="28" fill="${C.band}"/>
    <ellipse cx="10" cy="-884" rx="196" ry="36" fill="${C.straw}" stroke="${C.strawD}" stroke-width="4"/>
    <path d="M-150 -884 Q10 -868 170 -884" stroke="${C.strawD}" stroke-width="3" fill="none" opacity="0.7"/>
  </g>`;
}

// Held things (Jeff, 17 Dec: "it doesn't look like they're holding books"): the thing hangs from a pinch grip, its top
// edge caught between the thumb (behind) and fingers wrapped over the front, so it reads as held, not stuck on.
function grip(cx, cy, r, skin, skinD, item) {
  const thumb = `<rect x="${cx - r * 0.35}" y="${cy - r * 0.2}" width="${r * 0.7}" height="${r * 1.5}" rx="${r * 0.35}" fill="${skin}" stroke="${skinD}" stroke-width="4"/>`;
  const fingers = [-0.62, -0.05, 0.52].map((dx, i) => `<rect x="${cx + dx * r - r * 0.26}" y="${cy + r * 0.25}" width="${r * 0.52}" height="${r * (i === 1 ? 1.25 : 1.05)}" rx="${r * 0.26}" fill="${skin}" stroke="${skinD}" stroke-width="4"/>`).join('');
  return `${thumb}${item}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${skin}" stroke="${skinD}" stroke-width="4"/>${fingers}`;
}
// Gran's folded paper map: three panels with soft fold shading, a river, bush, and a dotted route to a red dot
function foldedMap(x, y, w, h) {
  const p = w / 3;
  return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#f4ead2" stroke="#c8b58b" stroke-width="4"/>
    <rect x="${x + p}" y="${y + 2}" width="${p}" height="${h - 4}" fill="#e6d8b6"/>
    <path d="M${x + p} ${y} L${x + p} ${y + h} M${x + 2 * p} ${y} L${x + 2 * p} ${y + h}" stroke="#c8b58b" stroke-width="3"/>
    <path d="M${x + 6} ${y + h * 0.7} Q${x + w * 0.3} ${y + h * 0.55} ${x + w * 0.5} ${y + h * 0.72} T${x + w - 6} ${y + h * 0.6}" stroke="#7fb6d3" stroke-width="7" fill="none" stroke-linecap="round"/>
    <ellipse cx="${x + w * 0.72}" cy="${y + h * 0.3}" rx="${w * 0.16}" ry="${h * 0.12}" fill="#a8c98a"/>
    <path d="M${x + w * 0.18} ${y + h * 0.88} Q${x + w * 0.35} ${y + h * 0.4} ${x + w * 0.62} ${y + h * 0.3}" stroke="#d86e59" stroke-width="4" fill="none" stroke-dasharray="7 7" stroke-linecap="round"/>
    <circle cx="${x + w * 0.62}" cy="${y + h * 0.3}" r="7" fill="#d86e59"/></g>`;
}
// Ruby's green notebook: a cover, a darker spine, the page edges, and an elastic band
function notebook(x, y, w, h) {
  return `<g><rect x="${x + 4}" y="${y + 4}" width="${w}" height="${h}" rx="7" fill="#f7f0dc" stroke="#cfc3a6" stroke-width="3"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="#5a9a45" stroke="#3f7431" stroke-width="4"/>
    <rect x="${x}" y="${y}" width="${w * 0.17}" height="${h}" rx="6" fill="#3f7431"/>
    <rect x="${x + w * 0.74}" y="${y - 2}" width="${w * 0.08}" height="${h + 4}" fill="#2a4f22"/>
    <rect x="${x + w * 0.3}" y="${y + h * 0.18}" width="${w * 0.34}" height="${h * 0.14}" rx="4" fill="#f7f0dc" opacity="0.9"/></g>`;
}

// A paper hand at (cx, 0), radius r: three fingers and a thumb (open), or the index finger out and the rest curled (point)
function hand(cx, r, skin, skinD, point) {
  const fw = r * 1.05, fh = r * 0.5, fx = cx + r * 0.55;
  const fingers = point > 0.5
    ? `<rect x="${fx}" y="${-r * 0.7}" width="${r * 2.1}" height="${fh * 1.05}" rx="${fh * 0.52}" fill="${skin}" stroke="${skinD}" stroke-width="4"/>
       ${[0.05, 0.5].map((dy) => `<rect x="${fx - r * 0.1}" y="${r * dy}" width="${fw * 0.62}" height="${fh}" rx="${fh / 2}" fill="${skin}" stroke="${skinD}" stroke-width="4"/>`).join('')}`
    : [-0.62, -0.08, 0.46].map((dy, i) => `<rect x="${fx}" y="${r * dy}" width="${fw * (i === 1 ? 1.08 : 0.95)}" height="${fh}" rx="${fh / 2}" fill="${skin}" stroke="${skinD}" stroke-width="4"/>`).join('');
  const thumb = `<rect x="${cx - r * 0.15}" y="${-r * 1.25}" width="${fh}" height="${r * 0.95}" rx="${fh / 2}" fill="${skin}" stroke="${skinD}" stroke-width="4" transform="rotate(28 ${cx} ${-r * 0.8})"/>`;
  return `${thumb}${fingers}<circle cx="${cx}" cy="0" r="${r}" fill="${skin}" stroke="${skinD}" stroke-width="4"/>`;
}

// Front arm, drawn pointing along +x from the shoulder; angle in degrees (0 = straight ahead, 90 = hanging down).
function granArm(angle, point = 1, phone = 0) {
  return `<g transform="rotate(${angle})" filter="url(#lift)">${phone ? `<g transform="translate(250 0) rotate(${-angle})"><rect x="-30" y="-110" width="60" height="112" rx="12" fill="#2b2b2e" stroke="#151517" stroke-width="4"/><rect x="-22" y="-100" width="44" height="88" rx="6" fill="#f4e6cf"/></g>` : ''}
    <rect x="-30" y="-34" width="140" height="68" rx="30" fill="${C.shirt}" stroke="${C.shirtD}" stroke-width="4"/>
    <rect x="96" y="-36" width="32" height="72" rx="12" fill="${C.shirtL}" stroke="${C.shirtD}" stroke-width="4"/>
    <rect x="122" y="-23" width="112" height="46" rx="22" fill="${C.skin}" stroke="${C.skinD}" stroke-width="4"/>
    ${hand(242, 31, C.skin, C.skinD, point)}
  </g>
  <circle r="40" fill="${C.shirt}" stroke="${C.shirtD}" stroke-width="4"/>`;
}


// ---- THE WALK (23 Dec 2026): legs with a knee and an ankle, a gait per character, feet that stay planted.
// A walk is a phase p (0..1 per full stride, 2 steps) and a weight w (0 standing .. 1 walking). The near leg runs at p,
// the far leg at p + 0.5. In stance the foot slides back in a straight line at the ground (so scene-core can move the body
// exactly one stride per cycle and the foot never skates); in swing the knee bends and the foot comes through.
// L = hip to ground, Lt = hip to knee (puppet units); A = hip swing (deg); K = knee bend in swing; S = arm swing; lean = forward lean.
export const GAIT = {
  gran: { L: 350, Lt: 158, A: 17, K: 40, S: 13, lean: 4 },
  ruby: { L: 300, Lt: 140, A: 21, K: 50, S: 18, lean: 2.5 },
  sam: { L: 250, Lt: 110, A: 25, K: 62, S: 24, lean: 3.5 },
};
const RAD = Math.PI / 180;
// one full stride (2 steps) in puppet units: the body moves 2F per stance, F = L sin A
export const strideOf = (who) => 4 * GAIT[who].L * Math.sin(GAIT[who].A * RAD);
function legPose(g, q, w) {
  q = ((q % 1) + 1) % 1;
  let hip, knee;
  if (q < 0.5) { hip = Math.asin(Math.max(-1, Math.min(1, (g.L * Math.sin(g.A * RAD) * (1 - 4 * q)) / g.L))) / RAD; knee = 0; }
  else { const s = (q - 0.5) / 0.5; hip = -g.A * Math.cos(Math.PI * s); knee = g.K * Math.sin(Math.PI * s); }
  hip *= w; knee *= w;
  const Ls = g.L - g.Lt, h = g.Lt * Math.cos(hip * RAD) + Ls * Math.cos((hip - knee) * RAD);
  const ankle = (hip - knee) * (q < 0.5 ? 1 : 0.55); // flat on the ground in stance, toe trailing a little in swing
  return { hip, knee, ankle, h };
}
// the pose for a whole character: both legs, how far the body drops so the lower foot stays on the ground, arm swing, lean
export function gaitPose(who, walk) {
  if (!walk || !(walk.w > 0.001)) return null;
  const g = GAIT[who], w = Math.min(1, walk.w);
  const near = legPose(g, walk.p, w), far = legPose(g, walk.p + 0.5, w);
  const drop = g.L - Math.max(near.h, far.h);
  const c = Math.cos(2 * Math.PI * walk.p);
  return { near, far, drop, armNear: -g.S * w * Math.cos(2 * Math.PI * (walk.p + 0.5)), armFar: -g.S * 0.8 * w * c, lean: g.lean * w + (walk.lean || 0) };
}
// THE CROUCH (Jeff, 26 Dec 2026: "her knees don't bend, her legs just get shorter"): the same jointed legs as the walk,
// thighs forward and up, shins back, feet flat, the body lowered so the feet stay on the ground and leaning forward a
// little for balance. c = 0 standing .. 1 a full crouch.
export function crouchPose(who, c) {
  if (!(c > 0.001)) return null;
  const g = GAIT[who], k = Math.min(1, c), hip = 66 * k, knee = 112 * k, Ls = g.L - g.Lt;
  const h = g.Lt * Math.cos(hip * RAD) + Ls * Math.cos((hip - knee) * RAD);
  const pose = { hip, knee, ankle: hip - knee, h };
  return { near: pose, far: pose, drop: g.L - h, armNear: 0, armFar: 0, lean: 7 * k };
}
// how far the head comes down in a full crouch, as a share of the character's height (scene-core frames close-ups with it)
export const crouchDrop = (who) => { const p = crouchPose(who, 1); return p ? p.drop / 1000 : 0.2; };
// a leg: thigh turns at the hip, shin at the knee, foot at the ankle (SVG angles: + swings the foot backwards)
const leg = (pose, hip, knee, ankle, thigh, shin, foot) => !pose
  ? null
  : `<g transform="rotate(${(-pose.hip).toFixed(2)} ${hip[0]} ${hip[1]})">${thigh}<g transform="rotate(${pose.knee.toFixed(2)} ${knee[0]} ${knee[1]})">${shin}<g transform="rotate(${(pose.ankle).toFixed(2)} ${ankle[0]} ${ankle[1]})">${foot}</g></g></g>`;

export function gran({ x, y, scale, facing = 1, t = 0, wind = 0, vis = '', mouth = 0, blink = 0, arm = 80, point = 0, look = 0, nod = 0, step = 0, crouch = 0, face = '', lookY = 0, binocs = 0, phone = 0, walk = null, sx = 1 }) {
  const G = gaitPose('gran', walk) || crouchPose('gran', crouch);
  if (G && arm >= 60 && !point && !phone && !binocs) arm += G.armNear;
  const bob = G ? 0 : Math.sin(t * 2 * Math.PI / 3.2) * 4;
  const tilt = Math.sin(t * 2 * Math.PI / 4.1) * 1.2 + nod - look * 3;
  return `<g transform="translate(${x} ${y + (G ? G.drop * scale : 0)}) scale(${scale * facing * sx} ${scale})">
    <ellipse cx="0" cy="${G ? -2 - G.drop : -2}" rx="150" ry="20" fill="#2a1d10" opacity="0.2"/>
    <g filter="url(#paper)">
    <g filter="url(#lift)" transform="scale(1 1)">
      ${G ? `
      ${leg(G.far, [-48, -350], [-48, -192], [-48, -60],
        `<rect x="-82" y="-350" width="68" height="170" rx="14" fill="${C.pants}" stroke="${C.pantsD}" stroke-width="4"/><rect x="-82" y="-350" width="68" height="170" rx="14" fill="#1a1208" opacity="0.13"/>`,
        `<rect x="-82" y="-206" width="68" height="156" rx="14" fill="${C.pants}" stroke="${C.pantsD}" stroke-width="4"/><rect x="-82" y="-206" width="68" height="156" rx="14" fill="#1a1208" opacity="0.13"/><rect x="-86" y="-108" width="76" height="40" rx="10" fill="${C.pantsL}" stroke="${C.pantsD}" stroke-width="4"/>`,
        `<path d="M-92 -70 L-12 -70 L-8 -4 L-100 -4 Q-104 -40 -92 -70 Z" fill="${C.bootD}"/>`)}
      ${leg(G.near, [36, -350], [37, -192], [37, -60],
        `<rect x="2" y="-350" width="70" height="170" rx="14" fill="${C.pants}" stroke="${C.pantsD}" stroke-width="4"/>`,
        `<rect x="2" y="-206" width="70" height="156" rx="14" fill="${C.pants}" stroke="${C.pantsD}" stroke-width="4"/><rect x="-2" y="-108" width="78" height="40" rx="10" fill="${C.pantsL}" stroke="${C.pantsD}" stroke-width="4"/>`,
        `<path d="M-4 -70 L74 -70 Q120 -40 112 -4 L-6 -4 Z" fill="${C.boot}" stroke="${C.bootD}" stroke-width="4"/>`)}
    </g>` : `
      <g transform="rotate(${-step * 26} -48 -350)">
      <rect x="-82" y="-350" width="68" height="300" rx="14" fill="${C.pants}" stroke="${C.pantsD}" stroke-width="4"/><rect x="-82" y="-350" width="68" height="300" rx="14" fill="#1a1208" opacity="0.13"/>
      <rect x="-86" y="-108" width="76" height="40" rx="10" fill="${C.pantsL}" stroke="${C.pantsD}" stroke-width="4"/>
      <path d="M-92 -70 L-12 -70 L-8 -4 L-100 -4 Q-104 -40 -92 -70 Z" fill="${C.bootD}"/></g>
      <g transform="rotate(${step * 26} 36 -350)">
      <rect x="2" y="-350" width="70" height="300" rx="14" fill="${C.pants}" stroke="${C.pantsD}" stroke-width="4"/>
      <rect x="-2" y="-108" width="78" height="40" rx="10" fill="${C.pantsL}" stroke="${C.pantsD}" stroke-width="4"/>
      <path d="M-4 -70 L74 -70 Q120 -40 112 -4 L-6 -4 Z" fill="${C.boot}" stroke="${C.bootD}" stroke-width="4"/></g>
    </g>`}
    <g transform="rotate(${G ? G.lean : 0} 0 -350) translate(0 ${bob})">
      <g filter="url(#lift)">
        <g transform="rotate(${10 + Math.sin(t * 2 * Math.PI / 3.7) * 2 + (G ? G.armFar : 0)} -112 -600)">
        <rect x="-162" y="-614" width="72" height="168" rx="30" fill="${C.shirt}" stroke="${C.shirtD}" stroke-width="4"/>
        <rect x="-154" y="-470" width="54" height="100" rx="24" fill="${C.skin}" stroke="${C.skinD}" stroke-width="4"/>
        <rect x="-162" y="-614" width="72" height="250" rx="30" fill="#1a1208" opacity="0.1"/>
        <g transform="rotate(-5 -128 -372)">${grip(-128, -372, 26, C.skin, C.skinD, foldedMap(-172, -382, 88, 124))}</g></g>
      </g>
      <g filter="url(#lift)">
        <path d="M-22 -660 L22 -660 L26 -620 L-26 -620 Z" fill="${C.skinD}"/>
        <path d="M-118 -612 Q-60 -652 0 -650 Q60 -652 118 -612 Q132 -470 116 -342 L-116 -342 Q-132 -470 -118 -612 Z" fill="${C.shirt}" stroke="${C.shirtD}" stroke-width="4"/>
        <path d="M-40 -646 L0 -596 L-12 -646 Z" fill="${C.shirtL}" stroke="${C.shirtD}" stroke-width="3"/>
        <path d="M40 -646 L0 -596 L12 -646 Z" fill="${C.shirtL}" stroke="${C.shirtD}" stroke-width="3"/>
        <path d="M0 -596 L0 -360" stroke="${C.shirtD}" stroke-width="3"/>
        <path d="M-46 -640 Q0 -572 46 -640" fill="none" stroke="#e98a6f" stroke-width="0"/>
        ${Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (0.15 + 0.7 * i / 8); return `<circle cx="${(-Math.cos(a) * 48).toFixed(1)}" cy="${(-640 + Math.sin(a) * 52).toFixed(1)}" r="9" fill="${i % 2 ? '#e98a6f' : '#f3c34a'}" stroke="#b5654c" stroke-width="2"/>`; }).join('')}
        ${[-560, -500, -440].map((b) => `<circle cx="10" cy="${b}" r="6" fill="${C.shirtL}" stroke="${C.shirtD}" stroke-width="2"/>`).join('')}
        <path d="M44 -560 L92 -560 L92 -510 L44 -510 Z" fill="none" stroke="${C.shirtD}" stroke-width="3"/>
        <rect x="-118" y="-372" width="236" height="34" fill="${C.belt}"/>
        <rect x="-16" y="-376" width="34" height="42" rx="4" fill="none" stroke="${C.buckle}" stroke-width="7"/>
      </g>
      <g transform="rotate(${tilt} 0 -650)">${granHead({ mouth, blink, look, lookY, face, vis, t, wind })}</g>
      <g transform="translate(96 -596)">${granArm(arm, point, phone)}</g>
    </g>
    </g>
  </g>`;
}

// Shoulder position in frame pixels, so an arm can be aimed at a point in the picture.
export const granShoulder = ({ x, y, scale, facing = 1 }) => ({ x: x + 96 * scale * facing, y: y - 596 * scale });

// ---- shared bits for the kids ----
const K = {
  rubySkin: '#cf9f78', rubySkinD: '#aa7a55', rubyHair: '#3a2a22', rubyHairD: '#241912', teal: '#4fa39d', tealD: '#357d78', tealL: '#78bdb7',
  khaki: '#d8c397', khakiD: '#b29d6f', sandal: '#8a5a35',
  samSkin: '#f4cfb0', samSkinD: '#dcaa86', samHair: '#efcd6f', samHairD: '#c9a64a', yellow: '#f0c23b', yellowD: '#c99d1d',
  denim: '#4f7cb2', denimD: '#375d8c', denimL: '#7ea3cf', red: '#d64a3a', redD: '#a7342a', sole: '#f3efe6',
  hat: '#c9b27c', hatD: '#a38c58', navy: '#2f3e5c', binoc: '#2b2b2b',
};


// EXPRESSIONS (Jeff, 26 Dec 2026: "a series with the quality of the best animated studios"; the acting pass). Each face
// sets the brows (each one's lift and tilt), the eyelids, happy eyes and the resting mouth; the talking mouth still
// shapes the words. brow: [left lift, right lift, left tilt°, right tilt°] (negative lift = up; tilt lifts the inner end).
const EXPR = {
  wow: { brow: [-14, -14, 0, 0] },
  think: { brow: [-6, -6, 0, 0] },
  smirk: { brow: [3, -16, 0, -8], lid: 0.22, idle: 'smirk' },
  proud: { brow: [-8, -8, 0, 0], lid: 0.15, idle: 'grin' },
  grin: { brow: [-7, -7, 0, 0], happy: 1, idle: 'grin' },
  giggle: { brow: [-7, -7, 0, 0], happy: 1, idle: 'grin' },
  unsure: { brow: [-9, -9, -18, 18], lid: 0.12, idle: 'wobble' },
  eyeroll: { brow: [3, 3, 0, 0], lid: 0.32, idle: 'flat' },
  sideeye: { brow: [5, 5, 5, -5], lid: 0.5, idle: 'flat' },
  sad: { brow: [-8, -8, -24, 24], lid: 0.3, idle: 'down' },
};
export const FACES = Object.keys(EXPR);
// two brows from one "M… Q… M… Q…" path, each lifted and tilted about its own middle
function brows(d, face, stroke, width) {
  const e = EXPR[face]?.brow || [0, 0, 0, 0];
  return d.split(/(?=M)/).map((one, i) => {
    const n = one.match(/-?[\d.]+/g).map(Number), cx = (n[0] + n.at(-2)) / 2, cy = (n[1] + n.at(-1)) / 2;
    const tilt = (i === 0 ? 1 : 1) * e[2 + i];
    return `<path transform="translate(0 ${e[i]}) rotate(${tilt} ${cx} ${cy})" d="${one.trim()}" stroke="${stroke}" stroke-width="${width}" fill="none" stroke-linecap="round"/>`;
  }).join('');
}
// a resting mouth for a face (when not speaking); null = the usual one
function idleMouth(face, x, y, w, lip, sw = 6) {
  const k = EXPR[face]?.idle, P = (d) => `<path d="${d}" stroke="${lip}" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (k === 'smirk') return P(`M${x - w * 0.9} ${y + 3} Q${x + w * 0.15} ${y + w * 0.55} ${x + w * 1.05} ${y - 9}`);
  if (k === 'grin') return `<path d="M${x - w * 1.2} ${y - 3} Q${x} ${y + w * 1.05} ${x + w * 1.2} ${y - 3} Q${x} ${y + w * 0.45} ${x - w * 1.2} ${y - 3} Z" fill="${lip}"/>`;
  if (k === 'wobble') return P(`M${x - w * 0.65} ${y + 5} q${w * 0.32} -6 ${w * 0.65} 0 t${w * 0.65} 0`);
  if (k === 'flat') return P(`M${x - w * 0.6} ${y + 4} L${x + w * 0.6} ${y + 2}`);
  if (k === 'down') return P(`M${x - w * 0.7} ${y + 9} Q${x} ${y - 3} ${x + w * 0.7} ${y + 9}`);
  return null;
}
function eyes(xs, y, r, blink, look, ink = '#2b2523', lookY = 0, face = '', skin = '#f1c7a3') {
  const ey = 6 * lookY, ex = EXPR[face] || {};
  if (ex.happy) return xs.map((x) => `<path d="M${x - r} ${y + r * 0.35} Q${x} ${y - r * 1.05} ${x + r} ${y + r * 0.35}" stroke="${ink}" stroke-width="6" fill="none" stroke-linecap="round"/>`).join('');
  const lid = (x) => ex.lid && blink <= 0.5 ? `<path d="M${x - r * 1.5 + 7 * look} ${y + ey - r * 1.5} L${x + r * 1.5 + 7 * look} ${y + ey - r * 1.5} L${x + r * 1.5 + 7 * look} ${y + ey - r * 1.15 + r * 2.3 * ex.lid} L${x - r * 1.5 + 7 * look} ${y + ey - r * 1.15 + r * 2.3 * ex.lid} Z" fill="${skin}"/><path d="M${x - r * 1.2 + 7 * look} ${y + ey - r * 1.15 + r * 2.3 * ex.lid} L${x + r * 1.2 + 7 * look} ${y + ey - r * 1.15 + r * 2.3 * ex.lid}" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>` : '';
  return xs.map((x) => blink > 0.5
    ? `<path d="M${x - r} ${y} Q${x} ${y + r * 0.7} ${x + r} ${y}" stroke="${ink}" stroke-width="6" fill="none" stroke-linecap="round"/>`
    : `<ellipse cx="${x + 7 * look}" cy="${y + ey}" rx="${r}" ry="${r * 1.15}" fill="${ink}"/><circle cx="${x + 4 + 7 * look}" cy="${y + ey - r * 0.45}" r="${r * 0.38}" fill="#fff"/>${lid(x)}`).join('');
}
function kidMouth(x, y, w, m, lip = '#8a3b33', tongue = '#d8706a', face = '', vis = '') {
  m = Math.max(0, Math.min(1, m));
  if (vis && face !== 'wow' && (m >= 0.05 || vis === 'M')) return shapeMouth(x, y, w, m, vis, lip, tongue);
  if (face === 'wow' && m < 0.35) return `<ellipse cx="${x}" cy="${y + 6}" rx="${w * 0.5}" ry="${w * 0.7}" fill="${lip}"/>`;
  if (m < 0.12 && !vis) { const idle = idleMouth(face, x, y, w, lip); if (idle) return idle; }
  return m < 0.12
    ? `<path d="M${x - w} ${y} Q${x} ${y + w * 0.55} ${x + w} ${y}" stroke="${lip}" stroke-width="6" fill="none" stroke-linecap="round"/>`
    : `<path d="M${x - w} ${y} Q${x} ${y + 4} ${x + w} ${y} Q${x + w * 0.8} ${y + 4 + 30 * m} ${x} ${y + 6 + 32 * m} Q${x - w * 0.8} ${y + 4 + 30 * m} ${x - w} ${y} Z" fill="${lip}"/><ellipse cx="${x}" cy="${y + 4 + 24 * m}" rx="${w * 0.5 * m}" ry="${6 * m}" fill="${tongue}"/>`;
}
// a T-shirt arm: short sleeve then bare arm; angle as for Gran's
function kidArm(angle, len, sleeve, sleeveD, skin, skinD, point) {
  return `<g transform="rotate(${angle})" filter="url(#lift)">
    <rect x="${len * 0.22}" y="-18" width="${len * 0.78}" height="36" rx="18" fill="${skin}" stroke="${skinD}" stroke-width="4"/>
    ${hand(len + 4, 24, skin, skinD, point)}
    <rect x="-26" y="-30" width="${len * 0.42}" height="60" rx="24" fill="${sleeve}" stroke="${sleeveD}" stroke-width="4"/>
  </g>
  <circle r="33" fill="${sleeve}" stroke="${sleeveD}" stroke-width="4"/>`;
}

// Sam's shirt turtle (the cast brief: "a mustard-yellow t-shirt with a small turtle on it"), a little paper appliqué
function samTurtle(cx, cy) {
  const fl = (x, y, a) => `<ellipse cx="${cx + x}" cy="${cy + y}" rx="11" ry="6" fill="#4f8f3f" transform="rotate(${a} ${cx + x} ${cy + y})"/>`;
  return `<g>${fl(-24, -12, -35)}${fl(24, -12, 35)}${fl(-22, 13, 30)}${fl(22, 13, -30)}
    <circle cx="${cx + 33}" cy="${cy - 2}" r="9" fill="#4f8f3f"/><circle cx="${cx + 36}" cy="${cy - 4}" r="2" fill="#2b2523"/>
    <ellipse cx="${cx}" cy="${cy}" rx="25" ry="18" fill="#5a9a45" stroke="#3f7431" stroke-width="3"/>
    <path d="M${cx - 12} ${cy - 13} L${cx - 12} ${cy + 13} M${cx + 12} ${cy - 13} L${cx + 12} ${cy + 13} M${cx - 24} ${cy} L${cx + 24} ${cy}" stroke="#3f7431" stroke-width="2.5" opacity="0.8"/></g>`;
}

export function ruby({ x, y, scale, facing = 1, t = 0, wind = 0, vis = '', mouth = 0, blink = 0, arm = 80, point = 0, look = 0, nod = 0, write = 0, step = 0, crouch = 0, face = '', lookY = 0, binocs = 0, walk = null, sx = 1 }) {
  const G = gaitPose('ruby', walk) || crouchPose('ruby', crouch);
  if (G && arm >= 60 && !point && !binocs) arm += G.armNear;
  const bob = G ? 0 : Math.sin(t * 2 * Math.PI / 2.7 + 1) * 4;
  const tilt = Math.sin(t * 2 * Math.PI / 3.6 + 2) * 1.5 + nod + write * 12;
  const curls = (cx, cy, r, n) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return `<circle cx="${cx + Math.cos(a) * r}" cy="${cy + Math.sin(a) * r}" r="${r * 0.42}"/>`; }).join('');
  return `<g transform="translate(${x} ${y + (G ? G.drop * scale : 0)}) scale(${scale * facing * sx} ${scale})">
    <ellipse cx="0" cy="${G ? -2 - G.drop : -2}" rx="125" ry="18" fill="#2a1d10" opacity="0.2"/>
    <g filter="url(#paper)">
    <g filter="url(#lift)" transform="scale(1 1)">
      ${G ? `
      ${leg(G.far, [-36, -300], [-36, -160], [-36, -30],
        `<rect x="-62" y="-300" width="52" height="152" rx="20" fill="${K.rubySkin}" stroke="${K.rubySkinD}" stroke-width="4"/><rect x="-62" y="-300" width="52" height="152" rx="20" fill="#1a1208" opacity="0.13"/>`,
        `<rect x="-62" y="-172" width="52" height="142" rx="20" fill="${K.rubySkin}" stroke="${K.rubySkinD}" stroke-width="4"/><rect x="-62" y="-172" width="52" height="142" rx="20" fill="#1a1208" opacity="0.13"/>`,
        `<path d="M-74 -30 L-6 -30 L-2 -4 L-80 -4 Z" fill="${K.sandal}"/>`)}
      ${leg(G.near, [35, -300], [35, -160], [35, -30],
        `<rect x="8" y="-300" width="54" height="152" rx="20" fill="${K.rubySkin}" stroke="${K.rubySkinD}" stroke-width="4"/>`,
        `<rect x="8" y="-172" width="54" height="142" rx="20" fill="${K.rubySkin}" stroke="${K.rubySkinD}" stroke-width="4"/>`,
        `<path d="M2 -32 L68 -32 Q98 -18 96 -4 L0 -4 Z" fill="${K.sandal}"/><path d="M12 -32 L40 -52 L64 -32" stroke="${K.sandal}" stroke-width="9" fill="none"/>`)}
    </g>` : `
      <g transform="rotate(${-step * 28} -36 -300)"><rect x="-62" y="-300" width="52" height="270" rx="20" fill="${K.rubySkin}" stroke="${K.rubySkinD}" stroke-width="4"/><rect x="-62" y="-300" width="52" height="270" rx="20" fill="#1a1208" opacity="0.13"/>
      <path d="M-74 -30 L-6 -30 L-2 -4 L-80 -4 Z" fill="${K.sandal}"/></g>
      <g transform="rotate(${step * 28} 35 -300)"><rect x="8" y="-300" width="54" height="270" rx="20" fill="${K.rubySkin}" stroke="${K.rubySkinD}" stroke-width="4"/>
      <path d="M2 -32 L68 -32 Q98 -18 96 -4 L0 -4 Z" fill="${K.sandal}"/>
      <path d="M12 -32 L40 -52 L64 -32" stroke="${K.sandal}" stroke-width="9" fill="none"/></g>
    </g>`}
    <g transform="rotate(${G ? G.lean : 0} 0 -300) translate(0 ${bob})">
      <g filter="url(#lift)">
        <g transform="rotate(${18 + Math.sin(t * 2 * Math.PI / 3.3 + 1) * 2 - write * 10 + (G && !write ? G.armFar * 0.5 : 0)} -98 -548)">
        <rect x="-140" y="-560" width="64" height="78" rx="26" fill="${K.teal}" stroke="${K.tealD}" stroke-width="4"/>
        <rect x="-130" y="-494" width="44" height="146" rx="20" fill="${K.rubySkin}" stroke="${K.rubySkinD}" stroke-width="4"/>
        <rect x="-140" y="-560" width="64" height="212" rx="26" fill="#1a1208" opacity="0.1"/>
        <g transform="rotate(${-4 - write * 40} -108 -350) translate(0 ${-write * 40})">${grip(-108, -350, 23, K.rubySkin, K.rubySkinD, write > 0.5 ? '' : notebook(-150, -358, 84, 120))}</g></g>
      </g>
      <g filter="url(#lift)">
        <path d="M-18 -660 L18 -660 L20 -560 L-20 -560 Z" fill="${K.rubySkinD}"/>
        <path d="M-100 -560 Q0 -590 100 -560 Q112 -440 104 -330 L-104 -330 Q-112 -440 -100 -560 Z" fill="${K.teal}" stroke="${K.tealD}" stroke-width="4"/>
        <path d="M-30 -572 Q0 -548 30 -572" stroke="${K.tealD}" stroke-width="5" fill="none"/>
        <path d="M-104 -340 L104 -340 L112 -250 L8 -250 L0 -280 L-8 -250 L-112 -250 Z" fill="${K.khaki}" stroke="${K.khakiD}" stroke-width="4"/>
      </g>
      <g transform="rotate(${tilt} 0 -590)">
        <g filter="url(#lift)" fill="${K.rubyHair}" transform="rotate(${(-breeze(t) * wind * 1.6).toFixed(2)} 0 -700)">
          <g transform="translate(${(-breeze(t - 0.15) * wind * 7).toFixed(1)} ${(-Math.abs(breeze(t - 0.15)) * wind * 3).toFixed(1)})">${curls(-168, -640, 30, 7)}<circle cx="-168" cy="-640" r="34"/><circle cx="-150" cy="-700" r="26"/></g>
          <circle cx="0" cy="-778" r="152"/>
          ${curls(0, -790, 140, 12).replace(/r="[\d.]+"/g, 'r="40"')}
        </g>
        <g filter="url(#lift)">
          <circle cx="12" cy="-760" r="142" fill="${K.rubySkin}" stroke="${K.rubySkinD}" stroke-width="4"/>
          <path d="M-128 -770 Q-130 -905 10 -908 Q130 -905 150 -800 Q110 -850 70 -846 Q40 -872 6 -850 Q-30 -870 -60 -842 Q-100 -846 -128 -770 Z" fill="${K.rubyHair}"/>
          <g fill="${K.rubyHair}"><circle cx="-112" cy="-812" r="30"/><circle cx="-76" cy="-858" r="28"/><circle cx="-30" cy="-880" r="28"/><circle cx="20" cy="-886" r="28"/><circle cx="70" cy="-874" r="26"/><circle cx="112" cy="-850" r="24"/></g>
          <ellipse cx="-110" cy="-750" rx="22" ry="30" fill="${K.rubySkin}" stroke="${K.rubySkinD}" stroke-width="4"/>
          ${brows('M14 -812 Q34 -824 54 -814 M84 -814 Q104 -824 120 -810', face, K.rubyHairD, 8)}
          ${eyes([34, 100], -770, 13, blink, look, undefined, lookY, face, K.rubySkin)}
          ${[[10, -735], [24, -725], [118, -735], [104, -726], [16, -720]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="4" fill="#9c6646" opacity="0.7"/>`).join('')}
          <path d="M80 -748 Q92 -734 78 -728" stroke="${K.rubySkinD}" stroke-width="5" fill="none" stroke-linecap="round"/>
          ${kidMouth(66, -704, 20, mouth, undefined, undefined, face, vis)}
        </g>
      </g>
      ${write > 0.5 ? openBook(t, write, wind) : ''}
      <g transform="translate(86 -548)">${kidArm(write > 0.5 && !point ? 96 + Math.sin(t * 17) * 4 : arm, 175, K.teal, K.tealD, K.rubySkin, K.rubySkinD, point)}</g>
      ${write > 0.5 && !point ? pencil(86 + 179 * Math.cos((96 + Math.sin(t * 17) * 4) * Math.PI / 180), -548 + 179 * Math.sin((96 + Math.sin(t * 17) * 4) * Math.PI / 180)) : ''}
    </g>
    </g>
  </g>`;
}
// Ruby writing (Jeff, 24 Dec: "an action for her to actually write in her notepad"): the notebook open in front of her,
// lines of her writing growing across the page, the pencil in her hand moving in small strokes
function openBook(t, k, wind = 0) {
  const lift = Math.max(0, breeze(t) * wind); // the breeze lifts the corner of the right-hand page
  const lines = [0, 1, 2, 3].map((i) => { const grow = Math.max(0, Math.min(1, ((t * 0.55) % 2.4) - i * 0.45)); if (grow <= 0) return '';
    const y0 = -450 + i * 17, n = Math.max(2, Math.round(14 * grow)); let d = `M-14 ${y0}`; for (let j = 1; j <= n; j++) d += ` L${(-14 + j * 5.2).toFixed(1)} ${(y0 - 3 * Math.sin(j * 1.7 + i)).toFixed(1)}`;
    return `<path d="${d}" stroke="#41506a" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`; }).join('');
  return `<g filter="url(#lift)" transform="rotate(-6 60 -420)" opacity="${Math.min(1, (k - 0.5) * 4).toFixed(2)}">
    <path d="M-30 -470 L60 -462 L60 -372 L-30 -380Z" fill="#5a9a45" stroke="#3f7431" stroke-width="4"/>
    <path d="M60 -462 L150 -470 L150 -380 L60 -372Z" fill="#5a9a45" stroke="#3f7431" stroke-width="4"/>
    <path d="M-22 -464 L60 -456 L60 -378 L-22 -385Z" fill="#fbf6e6" stroke="#d8ccb0" stroke-width="3"/>
    <path d="M60 -456 L142 -464 L142 -385 L60 -378Z" fill="#fbf6e6" stroke="#d8ccb0" stroke-width="3"/>
    ${[0, 1, 2, 3].map((i) => `<path d="M68 ${-446 + i * 17} L134 ${-452 + i * 17}" stroke="#c9d6e2" stroke-width="2"/>`).join('')}
    <g transform="translate(0 -2)">${lines}</g>
    ${lift > 0.08 ? `<path d="M142 -464 L${(142 - 26 * lift).toFixed(1)} ${(-466 - 3 * lift).toFixed(1)} L${(140 - 6 * lift).toFixed(1)} ${(-440 + 4 * lift).toFixed(1)} Z" fill="#efe6cc" stroke="#d8ccb0" stroke-width="2"/>` : ''}
    <path d="M60 -460 L60 -374" stroke="#3f7431" stroke-width="4"/></g>`;
}
function pencil(hx, hy) {
  return `<g transform="translate(${hx.toFixed(1)} ${hy.toFixed(1)}) rotate(-35)"><rect x="-8" y="-70" width="16" height="64" rx="3" fill="#f2c14e" stroke="#b98d3a" stroke-width="3"/>
    <rect x="-8" y="-78" width="16" height="10" rx="3" fill="#e89a9a"/><path d="M-8 -6 L8 -6 L0 14Z" fill="#f3dfb8" stroke="#b98d3a" stroke-width="3"/><path d="M-3 6 L3 6 L0 14Z" fill="#2b2523"/></g>`;
}
export const rubyShoulder = ({ x, y, scale, facing = 1 }) => ({ x: x + 86 * scale * facing, y: y - 548 * scale });

export function sam({ x, y, scale, facing = 1, t = 0, wind = 0, vis = '', mouth = 0, blink = 0, arm = 80, point = 0, look = 0, nod = 0, step = 0, crouch = 0, face = '', lookY = 0, binocs = 0, walk = null, sx = 1 }) {
  const G = gaitPose('sam', walk) || crouchPose('sam', crouch);
  if (G && arm >= 60 && !point && !binocs) arm += G.armNear;
  const bob = G ? 0 : Math.sin(t * 2 * Math.PI / 2.2 + 2) * 5;
  const tilt = Math.sin(t * 2 * Math.PI / 3.1) * 2 + nod;
  return `<g transform="translate(${x} ${y + (G ? G.drop * scale : 0)}) scale(${scale * facing * sx} ${scale})">
    <ellipse cx="0" cy="${G ? -2 - G.drop : -2}" rx="115" ry="17" fill="#2a1d10" opacity="0.2"/>
    <g filter="url(#paper)">
    <g filter="url(#lift)" transform="scale(1 1)">
      ${G ? `
      ${leg(G.far, [-33, -250], [-33, -140], [-33, -40],
        `<rect x="-58" y="-250" width="50" height="122" rx="20" fill="${K.samSkin}" stroke="${K.samSkinD}" stroke-width="4"/><rect x="-58" y="-250" width="50" height="122" rx="20" fill="#1a1208" opacity="0.13"/>`,
        `<rect x="-58" y="-152" width="50" height="102" rx="20" fill="${K.samSkin}" stroke="${K.samSkinD}" stroke-width="4"/><rect x="-58" y="-152" width="50" height="102" rx="20" fill="#1a1208" opacity="0.13"/>`,
        `<path d="M-74 -62 L-4 -62 L0 -22 L-80 -22 Q-84 -46 -74 -62 Z" fill="${K.redD}"/><rect x="-82" y="-24" width="86" height="20" rx="8" fill="${K.sole}"/>`)}
      ${leg(G.near, [32, -250], [32, -140], [32, -40],
        `<rect x="6" y="-250" width="52" height="122" rx="20" fill="${K.samSkin}" stroke="${K.samSkinD}" stroke-width="4"/>`,
        `<rect x="6" y="-152" width="52" height="102" rx="20" fill="${K.samSkin}" stroke="${K.samSkinD}" stroke-width="4"/>`,
        `<path d="M0 -64 L60 -64 Q104 -44 100 -22 L-2 -22 Z" fill="${K.red}" stroke="${K.redD}" stroke-width="4"/><rect x="-4" y="-24" width="108" height="20" rx="8" fill="${K.sole}" stroke="#d9d2c2" stroke-width="3"/><path d="M20 -56 L44 -48 M18 -44 L42 -36" stroke="${K.sole}" stroke-width="5"/>`)}
    </g>` : `
      <g transform="rotate(${-step * 30} -33 -250)"><rect x="-58" y="-250" width="50" height="200" rx="20" fill="${K.samSkin}" stroke="${K.samSkinD}" stroke-width="4"/><rect x="-58" y="-250" width="50" height="200" rx="20" fill="#1a1208" opacity="0.13"/>
      <path d="M-74 -62 L-4 -62 L0 -22 L-80 -22 Q-84 -46 -74 -62 Z" fill="${K.redD}"/>
      <rect x="-82" y="-24" width="86" height="20" rx="8" fill="${K.sole}"/></g>
      <g transform="rotate(${step * 30} 32 -250)"><rect x="6" y="-250" width="52" height="200" rx="20" fill="${K.samSkin}" stroke="${K.samSkinD}" stroke-width="4"/>
      <path d="M0 -64 L60 -64 Q104 -44 100 -22 L-2 -22 Z" fill="${K.red}" stroke="${K.redD}" stroke-width="4"/>
      <rect x="-4" y="-24" width="108" height="20" rx="8" fill="${K.sole}" stroke="#d9d2c2" stroke-width="3"/>
      <path d="M20 -56 L44 -48 M18 -44 L42 -36" stroke="${K.sole}" stroke-width="5"/></g>
    </g>`}
    <g transform="rotate(${G ? G.lean : 0} 0 -250) translate(0 ${bob})">
      <g filter="url(#lift)">
        <g transform="rotate(${11 + Math.sin(t * 2 * Math.PI / 3.1 + 2) * 2 + (G ? G.armFar : 0)} -90 -482)">
        <rect x="-130" y="-492" width="60" height="74" rx="24" fill="${K.yellow}" stroke="${K.yellowD}" stroke-width="4"/>
        <rect x="-121" y="-428" width="40" height="122" rx="19" fill="${K.samSkin}" stroke="${K.samSkinD}" stroke-width="4"/>
        <rect x="-130" y="-492" width="60" height="186" rx="24" fill="#1a1208" opacity="0.1"/>
        <circle cx="-101" cy="-304" r="23" fill="${K.samSkin}" stroke="${K.samSkinD}" stroke-width="4"/></g>
      </g>
      <g filter="url(#lift)">
        <path d="M-17 -570 L17 -570 L18 -488 L-18 -488 Z" fill="${K.samSkinD}"/>
        <path d="M-92 -490 Q0 -516 92 -490 Q104 -380 96 -290 L-96 -290 Q-104 -380 -92 -490 Z" fill="${K.yellow}" stroke="${K.yellowD}" stroke-width="4"/>
        <path d="M-96 -300 L96 -300 L104 -200 L6 -200 L0 -230 L-6 -200 L-104 -200 Z" fill="${K.denim}" stroke="${K.denimD}" stroke-width="4"/>
        <rect x="-104" y="-214" width="96" height="16" fill="${K.denimL}"/><rect x="6" y="-214" width="98" height="16" fill="${K.denimL}"/>
        ${samTurtle(18, -338)}
        ${binocs > 0.5 ? '' : `<path d="M-40 -500 L-10 -430 M40 -500 L10 -430" stroke="${K.binoc}" stroke-width="6"/>
        <rect x="-38" y="-440" width="32" height="44" rx="8" fill="${K.binoc}"/><rect x="6" y="-440" width="32" height="44" rx="8" fill="${K.binoc}"/>
        <rect x="-8" y="-430" width="16" height="16" fill="${K.binoc}"/>
        <circle cx="-22" cy="-400" r="9" fill="#6f8fa3"/><circle cx="22" cy="-400" r="9" fill="#6f8fa3"/>`}
      </g>
      <g transform="rotate(${tilt} 0 -520)">
        <g filter="url(#lift)">
          <path d="M-150 -720 Q-160 -620 -120 -600 L-100 -700 Z" fill="${K.samHair}"/>
          <circle cx="10" cy="-680" r="152" fill="${K.samSkin}" stroke="${K.samSkinD}" stroke-width="4"/>
          <path d="M-138 -740 Q-120 -660 -96 -680 Q-90 -640 -60 -700 Q-30 -660 -20 -730 Q10 -690 30 -740 L20 -790 L-130 -790 Z" fill="${K.samHair}" stroke="${K.samHairD}" stroke-width="3"/>
          <ellipse cx="-118" cy="-670" rx="22" ry="30" fill="${K.samSkin}" stroke="${K.samSkinD}" stroke-width="4"/>
          ${brows('M22 -728 Q42 -738 62 -730 M88 -730 Q106 -738 126 -728', face, K.samHairD, 7)}
          ${eyes([42, 106], -690, 14, blink, look, undefined, lookY, face, K.samSkin)}
          ${binocs > 0.5 ? `<g fill="${K.binoc}"><rect x="18" y="-716" width="46" height="50" rx="10"/><rect x="84" y="-716" width="46" height="50" rx="10"/><rect x="60" y="-702" width="28" height="18"/></g><circle cx="41" cy="-691" r="12" fill="#6f8fa3"/><circle cx="107" cy="-691" r="12" fill="#6f8fa3"/>` : ''}
          <circle cx="20" cy="-648" r="22" fill="#ee9a8a" opacity="0.4"/><circle cx="124" cy="-650" r="18" fill="#ee9a8a" opacity="0.4"/>
          <path d="M84 -668 Q96 -654 82 -648" stroke="${K.samSkinD}" stroke-width="5" fill="none" stroke-linecap="round"/>
          ${kidMouth(72, -622, 20, mouth, undefined, undefined, face, vis)}
        </g>
        <g filter="url(#lift)">
          <path d="M-110 -770 Q-112 -930 10 -936 Q132 -930 130 -770 Z" fill="${K.hat}" stroke="${K.hatD}" stroke-width="4"/>
          <rect x="-112" y="-800" width="244" height="30" fill="${K.navy}"/>
          <path transform="rotate(${(breeze(t - 0.1) * wind * 2.2).toFixed(2)} 10 -760)" d="M-210 ${(-756 - Math.max(0, breeze(t - 0.1)) * wind * 10).toFixed(1)} Q10 -812 230 ${(-756 + Math.min(0, breeze(t - 0.1)) * wind * 10).toFixed(1)} Q240 -730 210 -726 Q10 -766 -190 -726 Q-220 -730 -210 ${(-756 - Math.max(0, breeze(t - 0.1)) * wind * 10).toFixed(1)} Z" fill="${K.hat}" stroke="${K.hatD}" stroke-width="4"/>
        </g>
      </g>
      <g transform="translate(80 -476)">${kidArm(arm, 150, K.yellow, K.yellowD, K.samSkin, K.samSkinD, point)}</g>
    </g>
    </g>
  </g>`;
}
export const samShoulder = ({ x, y, scale, facing = 1 }) => ({ x: x + 80 * scale * facing, y: y - 476 * scale });

// Gran's butter-yellow campervan, side on, facing right. 1000 units long; wheel turns by `roll` degrees.
export function van({ x, y, scale, facing = 1, roll = 0, t = 0 }) {
  const wheel = (cx) => `<g transform="translate(${cx} -70) rotate(${roll})" filter="url(#lift)">
    <circle r="78" fill="#2a2523"/><circle r="40" fill="#e9e3d6" stroke="#bdb5a5" stroke-width="5"/>
    ${[0, 60, 120].map((a) => `<rect x="-36" y="-5" width="72" height="10" rx="5" fill="#bdb5a5" transform="rotate(${a})"/>`).join('')}<circle r="10" fill="#8d8577"/></g>`;
  const rock = Math.sin(t * 9) * (roll ? 1.5 : 0);
  return `<g transform="translate(${x} ${y}) scale(${scale * facing} ${scale})">
    <ellipse cx="0" cy="-4" rx="520" ry="26" fill="#2a1d10" opacity="0.22"/>
    <g filter="url(#paper)">
    <g transform="translate(0 ${rock})" filter="url(#lift)">
      <path d="M-480 -110 L-480 -470 Q-480 -560 -380 -560 L330 -560 Q440 -560 470 -440 L500 -200 Q506 -110 440 -110 Z" fill="#f2d58a" stroke="#c9a85a" stroke-width="5"/>
      <path d="M-480 -330 L492 -330 L497 -290 L-480 -290 Z" fill="#f7efd9"/>
      <path d="M-470 -560 Q-470 -600 -380 -604 L320 -604 Q400 -600 410 -560 Z" fill="#f7efd9" stroke="#c9a85a" stroke-width="4"/>
      ${[-410, -230, -50].map((wx) => `<rect x="${wx}" y="-510" width="150" height="130" rx="22" fill="#bcd6e2" stroke="#8fb0c0" stroke-width="5"/><path d="M${wx + 20} -490 L${wx + 60} -490" stroke="#fff" stroke-width="7" opacity="0.7" stroke-linecap="round"/>`).join('')}
      <path d="M150 -510 L340 -510 Q420 -500 440 -390 L150 -390 Z" fill="#bcd6e2" stroke="#8fb0c0" stroke-width="5"/>
      <path d="M130 -540 L130 -130" stroke="#c9a85a" stroke-width="4"/>
      <rect x="96" y="-250" width="26" height="10" rx="5" fill="#bdb5a5"/>
      <circle cx="-160" cy="-205" r="52" fill="#f0a64a"/>
      ${Array.from({ length: 10 }, (_, i) => { const a = i * 36; return `<rect x="58" y="-6" width="30" height="12" rx="6" fill="#f0a64a" transform="translate(-160 -205) rotate(${a})"/>`; }).join('')}
      <rect x="430" y="-250" width="40" height="34" rx="10" fill="#fff6d9" stroke="#c9a85a" stroke-width="4"/>
      <rect x="-500" y="-150" width="1020" height="40" rx="18" fill="#d9d4c8" stroke="#a9a293" stroke-width="4"/>
    </g>
    ${wheel(-300)}${wheel(300)}
    </g>
  </g>`;
}

// ---- Mum and Dad (Jeff, 17 Dec 2026): at home while Gran takes the kids round Australia. Same paper style as the cast.
// Mum shares Ruby's dark curls and warm brown skin; Dad shares Sam's sandy colouring. Units as for the others.
const F = {
  mum: { skin: '#c48f6a', skinD: '#a06e4b', hair: '#3a2a22', hairD: '#241912', top: '#e3876d', topD: '#bb664f', topL: '#f0a892', legs: '#4f6f9a', legsD: '#3b5679', shoe: '#e9e3d6', lip: '#8a3b33' },
  dad: { skin: '#f1c7a3', skinD: '#d6a37e', hair: '#a07a4a', hairD: '#7a5a32', top: '#6f9f84', topD: '#527d66', topL: '#93bda5', legs: '#c2b08a', legsD: '#9e8c66', shoe: '#5f4a3a', lip: '#8a3b33' },
};
function parentArm(angle, c, point) {
  return `<g transform="rotate(${angle})" filter="url(#lift)">
    <rect x="44" y="-21" width="160" height="42" rx="21" fill="${c.skin}" stroke="${c.skinD}" stroke-width="4"/>
    ${hand(210, 28, c.skin, c.skinD, point)}
    <rect x="-30" y="-34" width="96" height="68" rx="28" fill="${c.top}" stroke="${c.topD}" stroke-width="4"/>
  </g>
  <circle r="38" fill="${c.top}" stroke="${c.topD}" stroke-width="4"/>`;
}
export function parent({ who = 'mum', x, y, scale, facing = 1, t = 0, vis = '', mouth = 0, blink = 0, arm = 80, point = 0, look = 0, nod = 0, face = '', lookY = 0 }) {
  const c = F[who], dad = who === 'dad';
  const bob = Math.sin(t * 2 * Math.PI / 3 + (dad ? 2 : 0.5)) * 4, tilt = Math.sin(t * 2 * Math.PI / 3.9 + (dad ? 1 : 0)) * 1.3 + nod;
  const curls = (cx, cy, r, n, rr) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return `<circle cx="${(cx + Math.cos(a) * r).toFixed(1)}" cy="${(cy + Math.sin(a) * r).toFixed(1)}" r="${rr}"/>`; }).join('');
  const hairBack = dad ? '' : `<g fill="${c.hair}">${curls(-20, -790, 120, 11, 46)}<circle cx="-20" cy="-790" r="130"/><circle cx="-150" cy="-700" r="40"/><circle cx="-120" cy="-650" r="34"/></g>`;
  const hairTop = dad
    ? `<path d="M-118 -790 Q-120 -905 10 -910 Q120 -905 128 -800 Q100 -850 60 -846 Q30 -870 0 -852 Q-40 -872 -70 -846 Q-100 -840 -118 -790 Z" fill="${c.hair}" stroke="${c.hairD}" stroke-width="3"/>
       <path d="M-30 -690 Q30 -632 104 -690 Q108 -650 70 -628 Q30 -612 -8 -628 Q-30 -646 -30 -690 Z" fill="${c.hair}" opacity="0.45"/>`
    : `<g fill="${c.hair}"><circle cx="-100" cy="-840" r="40"/><circle cx="-56" cy="-884" r="40"/><circle cx="0" cy="-900" r="40"/><circle cx="56" cy="-890" r="36"/><circle cx="100" cy="-858" r="32"/><circle cx="-10" cy="-958" r="46"/></g>`;
  return `<g transform="translate(${x} ${y}) scale(${scale * facing} ${scale})">
    <ellipse cx="0" cy="-2" rx="140" ry="20" fill="#2a1d10" opacity="0.2"/>
    <g filter="url(#paper)">
    <g filter="url(#lift)">
      <rect x="-78" y="-340" width="66" height="300" rx="16" fill="${c.legs}" stroke="${c.legsD}" stroke-width="4"/><rect x="-78" y="-340" width="66" height="300" rx="16" fill="#1a1208" opacity="0.13"/>
      <rect x="4" y="-340" width="68" height="300" rx="16" fill="${c.legs}" stroke="${c.legsD}" stroke-width="4"/>
      <path d="M-88 -44 L-8 -44 L-4 -4 L-96 -4 Z" fill="${c.shoe}"/><path d="M0 -44 L78 -44 Q112 -26 106 -4 L-2 -4 Z" fill="${c.shoe}" stroke="#00000022" stroke-width="3"/>
    </g>
    <g transform="translate(0 ${bob})">
      <g filter="url(#lift)"><g transform="rotate(${10 + Math.sin(t * 2 * Math.PI / 3.5) * 2} -108 -600)">
        <rect x="-160" y="-614" width="70" height="120" rx="28" fill="${c.top}" stroke="${c.topD}" stroke-width="4"/>
        <rect x="-150" y="-510" width="50" height="150" rx="22" fill="${c.skin}" stroke="${c.skinD}" stroke-width="4"/>
        <rect x="-160" y="-614" width="70" height="254" rx="28" fill="#1a1208" opacity="0.1"/>
        <circle cx="-126" cy="-356" r="27" fill="${c.skin}" stroke="${c.skinD}" stroke-width="4"/></g></g>
      <g filter="url(#lift)">
        <path d="M-22 -660 L22 -660 L26 -600 L-26 -600 Z" fill="${c.skinD}"/>
        <path d="M-112 -612 Q-60 -648 0 -646 Q60 -648 112 -612 Q126 -470 112 -330 L-112 -330 Q-126 -470 -112 -612 Z" fill="${c.top}" stroke="${c.topD}" stroke-width="4"/>
        ${dad ? `<path d="M-40 -644 L0 -590 L40 -644" fill="${c.topL}" stroke="${c.topD}" stroke-width="3"/><path d="M0 -590 L0 -340" stroke="${c.topD}" stroke-width="3"/>${[-540, -470, -400].map((b) => `<circle cx="8" cy="${b}" r="6" fill="${c.topL}" stroke="${c.topD}" stroke-width="2"/>`).join('')}`
          : `<path d="M-50 -642 Q0 -590 50 -642" fill="${c.skinD}" stroke="${c.topD}" stroke-width="3"/><path d="M-112 -400 Q0 -385 112 -400" stroke="${c.topL}" stroke-width="10" fill="none" opacity="0.7"/>`}
      </g>
      <g transform="rotate(${tilt} 0 -650)">
        <g filter="url(#lift)">${hairBack}</g>
        <g filter="url(#lift)">
          <circle cx="8" cy="-760" r="122" fill="${c.skin}" stroke="${c.skinD}" stroke-width="4"/>
          <ellipse cx="-104" cy="-752" rx="20" ry="28" fill="${c.skin}" stroke="${c.skinD}" stroke-width="4"/>${dad ? '' : `<circle cx="-106" cy="-720" r="8" fill="#e2b85c"/>`}
          ${hairTop}
          ${brows('M10 -812 Q30 -824 50 -814 M78 -814 Q98 -824 116 -810', face, c.hairD, 8)}
          ${eyes([32, 96], -772, 12.5, blink, look, undefined, lookY, face, c.skin)}
          <circle cx="12" cy="-728" r="20" fill="#ec9a8a" opacity="0.32"/><circle cx="112" cy="-728" r="16" fill="#ec9a8a" opacity="0.32"/>
          <path d="M78 -752 Q92 -738 76 -730" stroke="${c.skinD}" stroke-width="5" fill="none" stroke-linecap="round"/>
          ${kidMouth(64, -702, 22, mouth, c.lip, undefined, face, vis)}
        </g>
      </g>
      <g transform="translate(92 -596)">${parentArm(arm, c, point)}</g>
    </g>
    </g>
  </g>`;
}
export const parentShoulder = ({ x, y, scale, facing = 1 }) => ({ x: x + 92 * scale * facing, y: y - 596 * scale });

// The video call: Gran's phone held up to the camera, filling the frame; Mum and Dad in their kitchen.
// who = { mum: {mouth, blink, look, arm, face}, dad: {...} }; t for their small life.
export function callScreen({ W, H, t = 0, who = {} }) {
  const ph = H * 0.74, pw = ph * 1.9, px = (W - pw) / 2, py = (H - ph) / 2 + Math.sin(t * 1.3) * 4, r = 46; // held sideways, like a video call
  const sx = px + 22, sy = py + 22, sw = pw - 44, sh = ph - 44;
  const kitchen = `<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="#f4e6cf"/>
    <rect x="${sx}" y="${sy + sh * 0.62}" width="${sw}" height="${sh * 0.38}" fill="#e8d3b0"/>
    <rect x="${sx + sw * 0.08}" y="${sy + sh * 0.1}" width="${sw * 0.38}" height="${sh * 0.26}" rx="10" fill="#bfe0ee" stroke="#f9f4ea" stroke-width="10"/>
    <path d="M${sx + sw * 0.27} ${sy + sh * 0.1} L${sx + sw * 0.27} ${sy + sh * 0.36}" stroke="#f9f4ea" stroke-width="8"/>
    <rect x="${sx + sw * 0.58}" y="${sy + sh * 0.2}" width="${sw * 0.34}" height="12" rx="6" fill="#c59c6c"/>
    <circle cx="${sx + sw * 0.66}" cy="${sy + sh * 0.2 - 22}" r="20" fill="#6f9f84"/><rect x="${sx + sw * 0.64}" y="${sy + sh * 0.2 - 10}" width="${sw * 0.05}" height="12" fill="#d86e59"/>
    <rect x="${sx + sw * 0.78}" y="${sy + sh * 0.2 - 40}" width="${sw * 0.08}" height="40" rx="8" fill="#f2d58a"/>`;
  const sc = (sh * 0.84) / 620, feet = sy + sh + 380 * sc; // head-and-shoulders: hair to the waist fills the screen
  const m = who.mum || {}, d = who.dad || {};
  const people = parent({ who: 'dad', x: sx + sw * 0.64, y: feet, scale: sc * 1.04, facing: -1, t, ...d }) + parent({ who: 'mum', x: sx + sw * 0.36, y: feet + 14 * sc, scale: sc, facing: 1, t, ...m });
  return `<defs><clipPath id="callclip"><rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="${r - 16}"/></clipPath></defs>
    <rect x="${px + 10}" y="${py + 16}" width="${pw}" height="${ph}" rx="${r}" fill="#2a1d10" opacity="0.25"/>
    <rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="${r}" fill="#2b2b2e" stroke="#151517" stroke-width="4"/>
    <g clip-path="url(#callclip)">${kitchen}${people}
      <rect x="${sx + sw - sw * 0.16 - 18}" y="${sy + sh - sh * 0.24 - 18}" width="${sw * 0.16}" height="${sh * 0.24}" rx="14" fill="#cfe6f0" stroke="#fff" stroke-width="5"/>
      <circle cx="${sx + sw - sw * 0.08 - 18}" cy="${sy + sh - sh * 0.12 - 18}" r="${sw * 0.03}" fill="#f2d58a"/></g>
    <rect x="${px + 8}" y="${py + ph / 2 - 50}" width="8" height="100" rx="4" fill="#151517"/>`;
}
