// Draws the app icon, Android adaptive icon layers, web favicon and splash
// screen image into assets/.
// Run with `node scripts/generate-icons.mjs` after tweaking the artwork.
//
// The locomotive reuses the shapes of the menu's CartoonTrain (320×170 canvas,
// rail top at y = 164), without its tender, on a short piece of track.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Resvg } from '@resvg/resvg-js';

const ASSETS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');

// Same palette as src/app/theme.ts.
const C = {
  outline: '#1D2B3A',
  skyTop: '#2E8BE6',
  skyMid: '#6CC4FF',
  skyHorizon: '#D4F1FF',
  sun: '#FFE066',
  sunGlow: '#FFF3B0',
  cloud: '#FFFFFF',
  cloudShade: '#D6ECFA',
  hillFar: '#9ED8B4',
  hillNear: '#6CC266',
  grass: '#4DB848',
  grassDark: '#3A9A3A',
  ballast: '#B89572',
  ballastDark: '#8F7055',
  sleeper: '#7A4B26',
  rail: '#5D6673',
  railShine: '#C9D2DC',
  red: '#E63946',
  redDark: '#B3262F',
  gold: '#FFC23C',
  iron: '#2B2D42',
  window: '#BDE7FF',
  white: '#FFFFFF',
};

const RAIL_Y = 164;
const WHEELS = [
  { cx: 138, r: 24, crank: true },
  { cx: 194, r: 24, crank: true },
  { cx: 266, r: 16, crank: false },
];

function wheel({ cx, r, crank }) {
  const cy = RAIL_Y - r;
  const inner = r - 6;
  const spokes = [0, 60, 120]
    .map((angle) => {
      const rad = (angle * Math.PI) / 180;
      const x = Math.cos(rad) * inner;
      const y = Math.sin(rad) * inner;
      return `<line x1="${cx - x}" y1="${cy - y}" x2="${cx + x}" y2="${cy + y}" stroke="${C.iron}" stroke-width="${r > 20 ? 4 : 3}" stroke-linecap="round"/>`;
    })
    .join('');
  return `
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.iron}" stroke="${C.outline}" stroke-width="4"/>
    <circle cx="${cx}" cy="${cy}" r="${inner}" fill="${C.red}"/>
    ${spokes}
    <circle cx="${cx}" cy="${cy}" r="${r * 0.3}" fill="${C.gold}" stroke="${C.outline}" stroke-width="2.5"/>
    ${crank ? `<circle cx="${cx + 11}" cy="${cy}" r="3.5" fill="${C.gold}" stroke="${C.outline}" stroke-width="2"/>` : ''}`;
}

/** The locomotive in CartoonTrain units (x from 98 to 318, y from 14 to the rail at 164). */
function locomotive() {
  return `
  <g stroke="${C.outline}" stroke-linejoin="round" stroke-width="4">
    <rect x="102" y="120" width="196" height="16" rx="5" fill="${C.iron}"/>
    <rect x="222" y="118" width="30" height="20" rx="6" fill="${C.iron}"/>
    <rect x="226" y="125" width="22" height="5" rx="2" fill="${C.gold}" stroke-width="2.5"/>
    <path d="M286 122 L298 122 L318 156 L286 156 Z" fill="${C.gold}"/>
    <path d="M294 126 L294 156 M303 138 L303 156" fill="none" stroke-width="3"/>
    <rect x="170" y="64" width="120" height="58" rx="14" fill="${C.red}"/>
    <rect x="204" y="64" width="9" height="58" fill="${C.gold}" stroke-width="3"/>
    <rect x="246" y="64" width="9" height="58" fill="${C.gold}" stroke-width="3"/>
    <rect x="284" y="67" width="16" height="52" rx="7" fill="${C.iron}"/>
    <path d="M216 66 Q216 44 230 44 Q244 44 244 66 Z" fill="${C.gold}"/>
    <path d="M256 66 L259 36 L250 24 L286 24 L277 36 L280 66 Z" fill="${C.iron}"/>
    <rect x="245" y="14" width="46" height="11" rx="4" fill="${C.iron}"/>
    <rect x="283" y="44" width="18" height="20" rx="4" fill="${C.iron}"/>
    <circle cx="301" cy="54" r="8" fill="#FFF6C2"/>
    <rect x="106" y="36" width="72" height="88" rx="7" fill="${C.red}"/>
    <rect x="119" y="50" width="46" height="36" rx="9" fill="${C.window}" stroke-width="3.5"/>
    <rect x="110" y="100" width="64" height="7" rx="3" fill="${C.gold}" stroke-width="3"/>
    <rect x="98" y="24" width="88" height="16" rx="8" fill="${C.redDark}"/>
  </g>
  <g fill="${C.white}">
    <rect x="182" y="72" width="16" height="6" rx="3" opacity="0.4"/>
    <rect x="219" y="72" width="22" height="6" rx="3" opacity="0.4"/>
    <rect x="260" y="72" width="20" height="6" rx="3" opacity="0.4"/>
    <rect x="112" y="42" width="60" height="4" rx="2" opacity="0.35"/>
    <path d="M126 78 L140 56 L148 56 L134 78 Z" opacity="0.75"/>
    <circle cx="298" cy="51" r="2.5" opacity="0.9"/>
  </g>
  ${WHEELS.map(wheel).join('')}
  <rect x="132" y="131.5" width="68" height="9" rx="4" fill="${C.railShine}" stroke="${C.outline}" stroke-width="2.5"/>`;
}

/** Steam puffs rising from the smokestack, in the same units. */
function smoke() {
  return [
    [262, -8, 15],
    [236, -30, 20],
    [202, -50, 25],
  ]
    .map(
      ([cx, cy, r]) =>
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.white}" stroke="${C.cloudShade}" stroke-width="3"/>`,
    )
    .join('');
}

/** A stretch of track from `x`, `width` long, in train units with the rail top at y = 0. */
function track(x, width) {
  const count = Math.ceil(width / 18) + 1;
  const sleepers = Array.from({ length: count }, (_, i) =>
    `<rect x="${x + i * 18}" y="1" width="9" height="8" rx="2" fill="${C.sleeper}" stroke="${C.outline}" stroke-width="1.5"/>`,
  ).join('');
  return `
    <rect x="${x}" y="3" width="${width}" height="10" fill="${C.ballast}"/>
    <rect x="${x}" y="11" width="${width}" height="2" fill="${C.ballastDark}"/>
    ${sleepers}
    <rect x="${x}" y="-4" width="${width}" height="6" rx="2" fill="${C.rail}" stroke="${C.outline}" stroke-width="2"/>
    <rect x="${x}" y="-2.6" width="${width}" height="1.4" fill="${C.railShine}"/>`;
}

function cloud(x, y, scale) {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M0 40 Q0 18 24 18 Q30 0 54 4 Q72 -6 88 12 Q112 10 112 32 Q116 40 108 44 L6 44 Q0 44 0 40 Z" fill="${C.cloud}" stroke="${C.cloudShade}" stroke-width="4"/>
  </g>`;
}

/** Little tufts of grass and flowers dotted over the ground. */
function tufts(groundY) {
  const spots = [
    [90, 110], [260, 170], [430, 95], [610, 160], [800, 120], [950, 185], [170, 205], [720, 215],
  ];
  return spots
    .map(([x, dy], i) => {
      const y = groundY + dy;
      const tuft = `<path d="M${x - 18} ${y} Q${x - 12} ${y - 22} ${x - 4} ${y} Q${x} ${y - 30} ${x + 6} ${y} Q${x + 14} ${y - 20} ${x + 20} ${y}" fill="none" stroke="${C.grassDark}" stroke-width="7" stroke-linecap="round"/>`;
      const flower = i % 3 === 0
        ? `<circle cx="${x + 34}" cy="${y - 8}" r="9" fill="${i % 2 ? C.gold : C.white}" stroke="${C.outline}" stroke-width="3"/>`
        : "";
      return tuft + flower;
    })
    .join("");
}

/** Sky, sun, clouds and hills filling a 1024 square, with the ground from `groundY` down. */
function scenery(groundY) {
  return `
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.skyTop}"/>
      <stop offset="0.65" stop-color="${C.skyMid}"/>
      <stop offset="1" stop-color="${C.skyHorizon}"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#sky)"/>
  <circle cx="780" cy="250" r="185" fill="${C.white}" opacity="0.25"/>
  <circle cx="780" cy="250" r="128" fill="${C.sun}" stroke="#F4B400" stroke-width="10"/>
  ${cloud(70, 110, 1.7)}
  ${cloud(560, 420, 1.3)}
  <path d="M0 ${groundY - 150} Q220 ${groundY - 290} 470 ${groundY - 150} T1024 ${groundY - 170} V1024 H0 Z" fill="${C.hillFar}"/>
  <path d="M0 ${groundY - 60} Q300 ${groundY - 200} 620 ${groundY - 70} T1024 ${groundY - 90} V1024 H0 Z" fill="${C.hillNear}"/>
  <rect y="${groundY}" width="1024" height="${1024 - groundY}" fill="${C.grass}"/>
  <rect y="${groundY}" width="1024" height="10" fill="${C.grassDark}"/>
  ${tufts(groundY)}`;
}

/**
 * The locomotive on its rail, centred on `centerX` with the rail top at
 * `railY`, `scale` times its CartoonTrain size.
 */
function trainOnTrack({ centerX, railY, scale, trackWidth }) {
  const trainCenter = 208;
  const trackLength = trackWidth / scale;
  return `
  <g transform="translate(${centerX - trainCenter * scale} ${railY - RAIL_Y * scale}) scale(${scale})">
    <g transform="translate(0 ${RAIL_Y})">${track(trainCenter - trackLength / 2, trackLength)}</g>
    ${smoke()}
    ${locomotive()}
  </g>`;
}

function svg(body, size = 1024) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`;
}

function writePng(name, source, width) {
  const png = new Resvg(source, { fitTo: { mode: 'width', value: width } }).render().asPng();
  writeFileSync(join(ASSETS_DIR, name), png);
  console.log(`${name} (${width}px)`);
}

mkdirSync(ASSETS_DIR, { recursive: true });

const GROUND_Y = 800;
const icon = svg(
  scenery(GROUND_Y) +
    trainOnTrack({ centerX: 500, railY: GROUND_Y + 4, scale: 3.3, trackWidth: 1100 }),
);
writePng('icon.png', icon, 1024);
writePng('favicon.png', icon, 64);

// Android crops adaptive icons to various shapes and only guarantees the
// middle 66%, so the foreground keeps the train well inside that circle.
const ADAPTIVE_GROUND_Y = 700;
writePng('adaptive-icon-background.png', svg(scenery(ADAPTIVE_GROUND_Y)), 1024);
writePng(
  'adaptive-icon.png',
  svg(trainOnTrack({ centerX: 512, railY: ADAPTIVE_GROUND_Y + 4, scale: 2.2, trackWidth: 1100 })),
  1024,
);

// Android 12+ shows the splash image inside a circle two thirds of its size,
// on the splash background colour, so the train sits in the middle.
writePng(
  'splash-icon.png',
  svg(trainOnTrack({ centerX: 512, railY: 690, scale: 2.2, trackWidth: 640 })),
  1024,
);

export { C as PALETTE, locomotive, scenery, smoke, svg, track, trainOnTrack, writePng };
