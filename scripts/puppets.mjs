// Cut-paper puppets for Sunny Stories episodes. Each character is built once from flat paper shapes (the approved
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
  ink: '#2b2523', glass: '#3b3430', lip: '#7c2f2c', tongue: '#d8706a', book: '#f2e8cf', bookD: '#c8b58b',
};

// mouth: 0 closed … 1 wide. blink: 0 open … 1 shut.
function granHead({ mouth = 0, blink = 0, look = 0 }) {
  const ex = 6 * look; // eyes drift towards what she looks at
  const eye = (x) => blink > 0.5
    ? `<path d="M${x - 10 + ex} -776 Q${x + ex} -770 ${x + 10 + ex} -776" stroke="${C.ink}" stroke-width="6" fill="none" stroke-linecap="round"/>`
    : `<ellipse cx="${x + ex}" cy="-776" rx="8.5" ry="${10 * (1 - blink * 0.6)}" fill="${C.ink}"/><circle cx="${x + 3 + ex}" cy="-780" r="2.6" fill="#fff"/>`;
  const m = Math.max(0, Math.min(1, mouth));
  const mouthSvg = m < 0.12
    ? `<path d="M30 -716 Q47 -704 66 -717" stroke="${C.lip}" stroke-width="6" fill="none" stroke-linecap="round"/>`
    : `<path d="M28 -718 Q47 -714 68 -718 Q66 ${-716 + 30 * m} 48 ${-712 + 32 * m} Q30 ${-716 + 30 * m} 28 -718 Z" fill="${C.lip}"/>
       <ellipse cx="48" cy="${-711 + 24 * m}" rx="${11 * m}" ry="${6 * m}" fill="${C.tongue}"/>`;
  return `
  <g filter="url(#lift)">
    <circle cx="-112" cy="-812" r="54" fill="${C.hair}" stroke="${C.hairD}" stroke-width="4"/>
    <path d="M-128 -760 Q-140 -900 -10 -912 Q110 -915 128 -800 L120 -760 Z" fill="${C.hair}" stroke="${C.hairD}" stroke-width="4"/>
    <circle cx="4" cy="-768" r="124" fill="${C.skin}" stroke="${C.skinD}" stroke-width="4"/>
    <path d="M-120 -790 Q-118 -880 -30 -890 Q-80 -850 -95 -760 Q-108 -720 -122 -735 Z" fill="${C.hair}" stroke="${C.hairD}" stroke-width="4"/>
    <ellipse cx="-96" cy="-760" rx="20" ry="28" fill="${C.skin}" stroke="${C.skinD}" stroke-width="4"/>
    <circle cx="-6" cy="-738" r="22" fill="${C.cheek}" opacity="0.38"/><circle cx="96" cy="-738" r="18" fill="${C.cheek}" opacity="0.38"/>
    <path d="M8 -818 Q28 -830 48 -820" stroke="${C.hairD}" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M72 -820 Q88 -828 104 -818" stroke="${C.hairD}" stroke-width="7" fill="none" stroke-linecap="round"/>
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

// Front arm, drawn pointing along +x from the shoulder; angle in degrees (0 = straight ahead, 90 = hanging down).
function granArm(angle, point = 1) {
  return `<g transform="rotate(${angle})" filter="url(#lift)">
    <rect x="-30" y="-34" width="140" height="68" rx="30" fill="${C.shirt}" stroke="${C.shirtD}" stroke-width="4"/>
    <rect x="96" y="-36" width="32" height="72" rx="12" fill="${C.shirtL}" stroke="${C.shirtD}" stroke-width="4"/>
    <rect x="122" y="-23" width="112" height="46" rx="22" fill="${C.skin}" stroke="${C.skinD}" stroke-width="4"/>
    <circle cx="242" cy="0" r="31" fill="${C.skin}" stroke="${C.skinD}" stroke-width="4"/>
    ${point > 0.5
      ? `<rect x="252" y="-21" width="70" height="20" rx="10" fill="${C.skin}" stroke="${C.skinD}" stroke-width="4"/>
         <path d="M236 22 Q262 30 270 12" stroke="${C.skinD}" stroke-width="4" fill="none"/>`
      : `<path d="M262 -14 Q282 0 262 16" stroke="${C.skinD}" stroke-width="4" fill="none"/>`}
  </g>`;
}

export function gran({ x, y, scale, facing = 1, t = 0, mouth = 0, blink = 0, arm = 80, point = 0, look = 0, nod = 0 }) {
  const bob = Math.sin(t * 2 * Math.PI / 3.2) * 4;
  const tilt = Math.sin(t * 2 * Math.PI / 4.1) * 1.2 + nod - look * 3;
  return `<g transform="translate(${x} ${y}) scale(${scale * facing} ${scale})">
    <ellipse cx="0" cy="-2" rx="150" ry="20" fill="#2a1d10" opacity="0.2"/>
    <g filter="url(#paper)">
    <g filter="url(#lift)">
      <rect x="-82" y="-350" width="68" height="300" rx="14" fill="${C.pantsD}"/>
      <rect x="-86" y="-108" width="76" height="40" rx="10" fill="${C.pantsL}" stroke="${C.pantsD}" stroke-width="4"/>
      <path d="M-92 -70 L-12 -70 L-8 -4 L-100 -4 Q-104 -40 -92 -70 Z" fill="${C.bootD}"/>
      <rect x="2" y="-350" width="70" height="300" rx="14" fill="${C.pants}" stroke="${C.pantsD}" stroke-width="4"/>
      <rect x="-2" y="-108" width="78" height="40" rx="10" fill="${C.pantsL}" stroke="${C.pantsD}" stroke-width="4"/>
      <path d="M-4 -70 L74 -70 Q120 -40 112 -4 L-6 -4 Z" fill="${C.boot}" stroke="${C.bootD}" stroke-width="4"/>
    </g>
    <g transform="translate(0 ${bob})">
      <g filter="url(#lift)">
        <rect x="-150" y="-610" width="62" height="150" rx="28" fill="${C.shirtD}"/>
        <rect x="-146" y="-470" width="46" height="96" rx="22" fill="${C.skinD}"/>
        <rect x="-172" y="-418" width="88" height="112" rx="6" fill="${C.book}" stroke="${C.bookD}" stroke-width="4" transform="rotate(-8 -128 -362)"/>
        <circle cx="-122" cy="-372" r="27" fill="${C.skin}" stroke="${C.skinD}" stroke-width="4"/>
      </g>
      <g filter="url(#lift)">
        <path d="M-22 -660 L22 -660 L26 -620 L-26 -620 Z" fill="${C.skinD}"/>
        <path d="M-118 -612 Q-60 -652 0 -650 Q60 -652 118 -612 Q132 -470 116 -342 L-116 -342 Q-132 -470 -118 -612 Z" fill="${C.shirt}" stroke="${C.shirtD}" stroke-width="4"/>
        <path d="M-40 -646 L0 -596 L-12 -646 Z" fill="${C.shirtL}" stroke="${C.shirtD}" stroke-width="3"/>
        <path d="M40 -646 L0 -596 L12 -646 Z" fill="${C.shirtL}" stroke="${C.shirtD}" stroke-width="3"/>
        <path d="M0 -596 L0 -360" stroke="${C.shirtD}" stroke-width="3"/>
        ${[-560, -500, -440].map((b) => `<circle cx="10" cy="${b}" r="6" fill="${C.shirtL}" stroke="${C.shirtD}" stroke-width="2"/>`).join('')}
        <path d="M44 -560 L92 -560 L92 -510 L44 -510 Z" fill="none" stroke="${C.shirtD}" stroke-width="3"/>
        <rect x="-118" y="-372" width="236" height="34" fill="${C.belt}"/>
        <rect x="-16" y="-376" width="34" height="42" rx="4" fill="none" stroke="${C.buckle}" stroke-width="7"/>
      </g>
      <g transform="rotate(${tilt} 0 -650)">${granHead({ mouth, blink, look })}</g>
      <g transform="translate(96 -596)">${granArm(arm, point)}</g>
    </g>
    </g>
  </g>`;
}

// Shoulder position in frame pixels, so an arm can be aimed at a point in the picture.
export const granShoulder = ({ x, y, scale, facing = 1 }) => ({ x: x + 96 * scale * facing, y: y - 596 * scale });
