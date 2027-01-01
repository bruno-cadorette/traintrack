import { memo } from 'react';
import seedrandom from 'seedrandom';
import { Animated, Pressable, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { fonts } from '../app/fonts';
import { TranslationKey } from '../app/locale';
import { Palette } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { theme } from '../app/theme';
import { CAMPAIGN_LEVELS_PER_ZONE } from '../content/campaignLevels';
import {
  DEFAULT_TRAIN_LIVERY,
  SmokeStyle,
  TrainLivery,
  TrainModel,
} from '../content/cosmetics';
import { Icon } from './Icon';
import { StarRow } from './Stars';
import { SmokeParticle, TopViewCar } from './trainArt';
import { shiftPhase, useLoopProgress } from './menuMotion';

export const STATION_SIZE = 66;
/** The map is drawn in horizontal slices so only what is near the screen gets rendered. */
export const MAP_TILE_HEIGHT = 512;
const STATION_GAP = 124;
const ZONE_HEADER = 260;
const ZONE_FOOTER = 36;
const ZONE_EDGE = 26;
const TERMINUS_SPACE = 250;
const WAVE = (2 * Math.PI) / 5;
const SLEEPER_SPACING = 16;
const SLEEPER_THICKNESS = 4;

export type DecorKind =
  | 'tree'
  | 'bush'
  | 'flowers'
  | 'pine'
  | 'mushroom'
  | 'cactus'
  | 'rock'
  | 'snowPine'
  | 'snowman'
  | 'iceRock'
  | 'building'
  | 'tower'
  | 'cityTree'
  | 'lamp';

export type ZoneTheme = {
  ground: string;
  groundEdge: string;
  speck: string;
  ballast: string;
  /** Dark enough for white text. */
  banner: string;
  decor: readonly DecorKind[];
  /** Average vertical distance between two scenery props (smaller = denser). */
  decorSpacing: number;
  /** Minimum horizontal distance between the track and a prop. */
  decorClearance: number;
};

export const ZONE_THEMES: readonly ZoneTheme[] = [
  {
    ground: '#CBDCC0',
    groundEdge: '#B5CBA8',
    speck: '#B5CBA8',
    ballast: '#DDD3BE',
    banner: '#4E8062',
    decor: ['tree', 'bush', 'flowers', 'flowers', 'tree'],
    decorSpacing: 52,
    decorClearance: 74,
  },
  {
    ground: '#ABC5AA',
    groundEdge: '#95B396',
    speck: '#95B396',
    ballast: '#D3CAB5',
    banner: '#2F6650',
    decor: ['pine', 'pine', 'mushroom', 'pine', 'bush'],
    decorSpacing: 44,
    decorClearance: 70,
  },
  {
    ground: '#EDDDBB',
    groundEdge: '#DECAA0',
    speck: '#DECAA0',
    ballast: '#F7EEDB',
    banner: '#A8641F',
    decor: ['cactus', 'cactus', 'rock'],
    decorSpacing: 56,
    decorClearance: 74,
  },
  {
    ground: '#DEE8EF',
    groundEdge: '#C6D6E1',
    speck: '#F8FBFD',
    ballast: '#F6F9FB',
    banner: '#3F7396',
    decor: ['snowPine', 'snowPine', 'iceRock', 'snowman', 'snowPine'],
    decorSpacing: 50,
    decorClearance: 72,
  },
  {
    ground: '#50536F',
    groundEdge: '#43465F',
    speck: '#7D80A0',
    ballast: '#9A9DB6',
    banner: '#5B5690',
    decor: ['building', 'building', 'tower', 'building', 'lamp', 'cityTree', 'building', 'tower'],
    decorSpacing: 15,
    decorClearance: 58,
  },
];

export const ZONE_NAME_KEYS: readonly TranslationKey[] = [
  'campaignZoneMeadow',
  'campaignZoneForest',
  'campaignZoneDesert',
  'campaignZoneGlacier',
  'campaignZoneCity',
];

export type MapPoint = { x: number; y: number };

export type MapZone = {
  index: number;
  top: number;
  height: number;
  firstLevelIndex: number;
  levelCount: number;
  theme: ZoneTheme;
};

type Bezier = [MapPoint, MapPoint, MapPoint, MapPoint];
type TrackSegment = { curve: Bezier; minY: number; maxY: number };
/** A sleeper centre on the track and the unit normal it spans along. */
type Sleeper = { x: number; y: number; nx: number; ny: number };

export type CampaignMapLayout = {
  width: number;
  height: number;
  tileCount: number;
  stations: MapPoint[];
  zones: MapZone[];
  terminus: MapPoint;
  trackPoints: MapPoint[];
  segments: TrackSegment[];
  sleepers: Sleeper[];
  zoneDecor: Decor[][];
};

/** Cubic Bézier for the segment points[i] → points[i + 1] of a Catmull-Rom curve. */
function segmentControls(points: MapPoint[], i: number): Bezier {
  const p0 = points[i - 1] ?? points[i]!;
  const p1 = points[i]!;
  const p2 = points[i + 1]!;
  const p3 = points[i + 2] ?? p2;
  return [
    p1,
    { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 },
    { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 },
    p2,
  ];
}

function bezierAt([p1, c1, c2, p2]: Bezier, t: number): MapPoint {
  const u = 1 - t;
  return {
    x: u * u * u * p1.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p2.x,
    y: u * u * u * p1.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p2.y,
  };
}

function bezierTangent([p1, c1, c2, p2]: Bezier, t: number): MapPoint {
  const u = 1 - t;
  return {
    x: 3 * u * u * (c1.x - p1.x) + 6 * u * t * (c2.x - c1.x) + 3 * t * t * (p2.x - c2.x),
    y: 3 * u * u * (c1.y - p1.y) + 6 * u * t * (c2.y - c1.y) + 3 * t * t * (p2.y - c2.y),
  };
}

/** Evenly spaced sleepers along the whole line, so any slice of the map can draw its own. */
function laySleepers(segments: TrackSegment[]): Sleeper[] {
  const sleepers: Sleeper[] = [];
  const samples = 32;
  let travelled = 0;
  let nextSleeper = SLEEPER_THICKNESS / 2;
  segments.forEach(({ curve }) => {
    let previous = bezierAt(curve, 0);
    for (let step = 1; step <= samples; step += 1) {
      const point = bezierAt(curve, step / samples);
      const length = Math.hypot(point.x - previous.x, point.y - previous.y);
      if (length > 0) {
        const tx = (point.x - previous.x) / length;
        const ty = (point.y - previous.y) / length;
        while (travelled + length >= nextSleeper) {
          const f = (nextSleeper - travelled) / length;
          sleepers.push({
            x: previous.x + (point.x - previous.x) * f,
            y: previous.y + (point.y - previous.y) * f,
            nx: -ty,
            ny: tx,
          });
          nextSleeper += SLEEPER_SPACING;
        }
      }
      travelled += length;
      previous = point;
    }
  });
  return sleepers;
}

/**
 * Lays the line out bottom-up: level 1 sits at the bottom of the map and the
 * track climbs zone after zone to the terminus at the top.
 */
export function buildCampaignMapLayout(
  levelCount: number,
  width: number,
): CampaignMapLayout {
  const centerX = width / 2;
  const amplitude = Math.min(width * 0.27, 150);
  const zoneCount = Math.max(1, Math.ceil(levelCount / CAMPAIGN_LEVELS_PER_ZONE));
  const zoneSizes = Array.from({ length: zoneCount }, (_, zone) => {
    const count = Math.min(
      CAMPAIGN_LEVELS_PER_ZONE,
      levelCount - zone * CAMPAIGN_LEVELS_PER_ZONE,
    );
    const height =
      ZONE_HEADER +
      Math.max(0, count - 1) * STATION_GAP +
      STATION_GAP / 2 +
      ZONE_FOOTER +
      (zone === zoneCount - 1 ? TERMINUS_SPACE : 0);
    return { count, height };
  });
  const totalHeight = zoneSizes.reduce((sum, { height }) => sum + height, 0);
  const stations: MapPoint[] = [];
  const zones: MapZone[] = [];
  let bottom = totalHeight;

  zoneSizes.forEach(({ count, height }, zone) => {
    const firstLevelIndex = zone * CAMPAIGN_LEVELS_PER_ZONE;
    for (let k = 0; k < count; k += 1) {
      stations.push({
        x: centerX + amplitude * Math.sin((firstLevelIndex + k) * WAVE),
        y: bottom - ZONE_HEADER - k * STATION_GAP,
      });
    }
    zones.push({
      index: zone,
      top: bottom - height,
      height,
      firstLevelIndex,
      levelCount: count,
      theme: ZONE_THEMES[zone % ZONE_THEMES.length]!,
    });
    bottom -= height;
  });

  const lastStation = stations[stations.length - 1] ?? {
    x: centerX,
    y: totalHeight - ZONE_HEADER,
  };
  const terminus = { x: centerX, y: lastStation.y - 130 };
  const trackPoints = [
    { x: stations[0]?.x ?? centerX, y: totalHeight + ZONE_EDGE + 10 },
    ...stations,
    terminus,
  ];
  const segments = trackPoints.slice(0, -1).map((_, i): TrackSegment => {
    const curve = segmentControls(trackPoints, i);
    const ys = curve.map(({ y }) => y);
    return { curve, minY: Math.min(...ys), maxY: Math.max(...ys) };
  });

  const layout: CampaignMapLayout = {
    width,
    height: totalHeight,
    tileCount: Math.ceil(totalHeight / MAP_TILE_HEIGHT),
    stations,
    zones,
    terminus,
    trackPoints,
    segments,
    sleepers: laySleepers(segments),
    zoneDecor: [],
  };
  layout.zoneDecor = zones.map((zone) => scatterDecor(zone, layout));
  return layout;
}

/** Track x at height y; the track climbs, so point heights strictly decrease. */
function trackXAt(points: MapPoint[], y: number): number {
  let low = 0;
  let high = points.length - 1;
  if (y >= points[low]!.y) {
    return points[low]!.x;
  }
  if (y <= points[high]!.y) {
    return points[high]!.x;
  }
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (points[middle]!.y > y) {
      low = middle;
    } else {
      high = middle;
    }
  }
  const a = points[low]!;
  const b = points[high]!;
  return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
}

export type TrackPose = MapPoint & { angle: number };

/**
 * Where a train sits on the rails when its nose is `distance` px (along the
 * track) before trackPoints[pointIndex], with its heading in degrees.
 */
export function trackPoseBefore(
  layout: CampaignMapLayout,
  pointIndex: number,
  distance: number,
): TrackPose {
  const curve = layout.segments[Math.max(0, pointIndex - 1)]!.curve;
  const steps = 60;
  let travelled = 0;
  let t = 1;
  let previous = bezierAt(curve, 1);
  for (let step = steps - 1; step >= 0 && travelled < distance; step -= 1) {
    t = step / steps;
    const point = bezierAt(curve, t);
    travelled += Math.hypot(point.x - previous.x, point.y - previous.y);
    previous = point;
  }
  const tangent = bezierTangent(curve, t);
  return {
    ...bezierAt(curve, t),
    angle: (Math.atan2(tangent.y, tangent.x) * 180) / Math.PI,
  };
}

export type Decor = { kind: DecorKind | 'speck'; x: number; y: number; size: number };

const CITY_FACADES = ['#3A3D57', '#43465F', '#34374F', '#4A4D69'];

function scatterDecor(zone: MapZone, layout: CampaignMapLayout): Decor[] {
  const random = seedrandom(`campaign-zone-${zone.index}`);
  const startY = zone.top + 30;
  const endY = zone.top + zone.height - 108;
  const items: Decor[] = [];
  // Props only ever land near this zone's stations (or its neighbours' closest ones).
  const nearbyStations = layout.stations.slice(
    Math.max(0, zone.firstLevelIndex - 1),
    zone.firstLevelIndex + zone.levelCount + 1,
  );
  const blocked = (x: number, y: number) =>
    (y > layout.terminus.y - 150 &&
      y < layout.terminus.y + 40 &&
      Math.abs(x - layout.terminus.x) < 120) ||
    nearbyStations.some(
      (station) =>
        Math.abs(x - station.x) < 66 && y > station.y - 40 && y < station.y + 95,
    );

  const place = (y: number, clearance: number, margin: number) => {
    const trackX = trackXAt(layout.trackPoints, y);
    const left: [number, number] = [margin, trackX - clearance];
    const right: [number, number] = [trackX + clearance, layout.width - margin];
    const leftRoom = left[1] - left[0];
    const rightRoom = right[1] - right[0];
    if (Math.max(leftRoom, rightRoom) < 16) {
      return undefined;
    }
    const side =
      leftRoom < 16 ? right : rightRoom < 16 ? left : random() < 0.5 ? left : right;
    const x = side[0] + random() * (side[1] - side[0]);
    return blocked(x, y) ? undefined : x;
  };

  const decorCount = Math.round((endY - startY) / zone.theme.decorSpacing);
  for (let i = 0; i < decorCount; i += 1) {
    const y = startY + ((i + random() * 0.9) * (endY - startY)) / decorCount;
    const x = place(y, zone.theme.decorClearance, 14);
    const kind = zone.theme.decor[Math.floor(random() * zone.theme.decor.length)]!;
    const size = 0.8 + random() * 0.45;
    if (x !== undefined) {
      items.push({ kind, x, y, size });
    }
  }

  const speckCount = Math.round(zone.height / 26);
  for (let i = 0; i < speckCount; i += 1) {
    const y = zone.top + random() * zone.height;
    const x = place(y, 26, 6);
    if (x !== undefined) {
      items.push({ kind: 'speck', x, y, size: 0.7 + random() * 0.6 });
    }
  }

  return items.sort((a, b) =>
    a.kind === 'speck' && b.kind !== 'speck'
      ? -1
      : b.kind === 'speck' && a.kind !== 'speck'
        ? 1
        : a.y - b.y,
  );
}

/** One scenery prop (tree, cactus, building…) standing on the ground at (x, y), in flat colours. */
function DecorShape({ item, speck }: { item: Decor; speck: string }) {
  const c = useColors();
  const { x, y, size: s } = item;
  switch (item.kind) {
    case 'speck':
      return <Ellipse cx={x} cy={y} fill={speck} rx={3.5 * s} ry={2 * s} />;
    case 'tree':
      return (
        <G>
          <Rect fill="#9A8068" height={14 * s} rx={1} width={4 * s} x={x - 2 * s} y={y - 14 * s} />
          <Circle cx={x} cy={y - 24 * s} fill="#7FA67C" r={14 * s} />
          <Circle cx={x - 4 * s} cy={y - 28 * s} fill="#93B78F" r={6 * s} />
        </G>
      );
    case 'bush':
      return (
        <G fill="#8BAF86">
          <Circle cx={x - 7 * s} cy={y - 5 * s} r={6 * s} />
          <Circle cx={x + 7 * s} cy={y - 5 * s} r={6 * s} />
          <Circle cx={x} cy={y - 8 * s} r={8 * s} />
        </G>
      );
    case 'flowers':
      return (
        <G>
          <Circle cx={x - 8 * s} cy={y} fill="#D99A8C" r={2.6 * s} />
          <Circle cx={x + 6 * s} cy={y - 5 * s} fill="#FBFAF5" r={2.6 * s} />
          <Circle cx={x + 2 * s} cy={y + 7 * s} fill="#E6C67A" r={2.6 * s} />
        </G>
      );
    case 'pine':
    case 'snowPine': {
      const [low, high] = item.kind === 'pine' ? ['#5B8A6C', '#699979'] : ['#7E9F98', '#8FAFA8'];
      return (
        <G>
          <Rect fill="#8A7260" height={8 * s} width={4 * s} x={x - 2 * s} y={y - 7 * s} />
          <Path d={`M${x - 14 * s} ${y - 6 * s} L${x} ${y - 30 * s} L${x + 14 * s} ${y - 6 * s} Z`} fill={low} />
          <Path d={`M${x - 10.5 * s} ${y - 20 * s} L${x} ${y - 42 * s} L${x + 10.5 * s} ${y - 20 * s} Z`} fill={high} />
          {item.kind === 'snowPine' ? (
            <Path
              d={`M${x - 5 * s} ${y - 31.5 * s} L${x} ${y - 42 * s} L${x + 5 * s} ${y - 31.5 * s} Z`}
              fill="#FFFFFF"
            />
          ) : null}
        </G>
      );
    }
    case 'mushroom':
      return (
        <G>
          <Rect fill="#F1E9D8" height={8 * s} rx={2} width={6 * s} x={x - 3 * s} y={y - 8 * s} />
          <Path d={`M${x - 9 * s} ${y - 7 * s} Q${x} ${y - 22 * s} ${x + 9 * s} ${y - 7 * s} Z`} fill="#BC6E5E" />
        </G>
      );
    case 'cactus':
      return (
        <G
          fill="none"
          stroke="#7FA37A"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={4.5 * s}
        >
          <Path d={`M${x - 11 * s} ${y - 21 * s} V${y - 13 * s} H${x}`} />
          <Path d={`M${x + 11 * s} ${y - 27 * s} V${y - 19 * s} H${x}`} />
          <Path d={`M${x} ${y - 4 * s} V${y - 32 * s}`} strokeWidth={9 * s} />
        </G>
      );
    case 'rock':
      return (
        <G>
          <Path d={`M${x - 13 * s} ${y} Q${x - 13 * s} ${y - 13 * s} ${x - 2 * s} ${y - 14 * s} Q${x + 13 * s} ${y - 13 * s} ${x + 13 * s} ${y} Z`} fill="#CFAF84" />
          <Path d={`M${x - 13 * s} ${y} Q${x - 13 * s} ${y - 13 * s} ${x - 2 * s} ${y - 14 * s} Q${x - 4 * s} ${y - 6 * s} ${x - 3 * s} ${y} Z`} fill="#DBC09A" />
        </G>
      );
    case 'snowman':
      return (
        <G>
          <Circle cx={x} cy={y - 9 * s} fill="#FFFFFF" r={10 * s} />
          <Circle cx={x} cy={y - 24 * s} fill="#FFFFFF" r={7 * s} />
          <Rect fill="#B87A6C" height={2.6 * s} rx={1} width={12 * s} x={x - 6 * s} y={y - 19.5 * s} />
          <Circle cx={x - 2.4 * s} cy={y - 26 * s} fill={c.outline} r={1 * s} />
          <Circle cx={x + 2.4 * s} cy={y - 26 * s} fill={c.outline} r={1 * s} />
        </G>
      );
    case 'iceRock':
      return (
        <G>
          <Path d={`M${x - 12 * s} ${y} L${x - 8 * s} ${y - 18 * s} L${x} ${y - 26 * s} L${x + 8 * s} ${y - 16 * s} L${x + 13 * s} ${y} Z`} fill="#AFC9D8" />
          <Path d={`M${x - 12 * s} ${y} L${x - 8 * s} ${y - 18 * s} L${x} ${y - 26 * s} L${x - 1 * s} ${y} Z`} fill="#C9DCE7" />
        </G>
      );
    case 'building':
    case 'tower': {
      const hash = Math.abs(Math.round(x * 13 + y * 7));
      const isTower = item.kind === 'tower';
      const columns = isTower ? 2 : 2 + (hash % 2);
      const floors = isTower ? 7 + (hash % 3) : 2 + (hash % 4);
      const w = columns * 11 + 6 + (isTower ? 0 : Math.round(s * 4));
      const h = floors * 11 + 6;
      const left = x - w / 2;
      return (
        <G>
          <Rect
            fill={CITY_FACADES[hash % CITY_FACADES.length]}
            height={h}
            rx={1.5}
            width={w}
            x={left}
            y={y - h}
          />
          {Array.from({ length: floors }, (_, row) =>
            Array.from({ length: columns }, (_, col) => (
              <Rect
                fill={(row * 3 + col + hash) % 3 === 0 ? '#DFC387' : '#5C5F7C'}
                height={5}
                key={`${row}-${col}`}
                width={5}
                x={left + 5.5 + col * 11 + (w - columns * 11 - 6) / 2}
                y={y - h + 5.5 + row * 11}
              />
            )),
          )}
          {isTower ? (
            <Path d={`M${x} ${y - h} V${y - h - 12}`} stroke="#34374F" strokeWidth={2} />
          ) : null}
        </G>
      );
    }
    case 'cityTree':
      return (
        <G>
          <Rect fill="#6B5F58" height={10 * s} width={3 * s} x={x - 1.5 * s} y={y - 10 * s} />
          <Circle cx={x} cy={y - 17 * s} fill="#55796B" r={9 * s} />
        </G>
      );
    case 'lamp':
      return (
        <G>
          <Circle cx={x} cy={y - 30} fill="#F0D79A" opacity={0.18} r={13} />
          <Rect fill="#34374F" height={28} width={2.5} x={x - 1.25} y={y - 28} />
          <Circle cx={x} cy={y - 30} fill="#F0D79A" r={3.5} />
        </G>
      );
  }
}

/** Ground of a zone; every zone above the first spills a wavy edge down onto its neighbour. */
function zoneGround(zone: MapZone, width: number): { fill: string; edge?: string } {
  const top = zone.top;
  const bottom = zone.top + zone.height;
  if (zone.index === 0) {
    return { fill: `M0 ${top} H${width} V${bottom + ZONE_EDGE} H0 Z` };
  }
  const bumps = Math.max(3, Math.round(width / 110));
  const step = width / bumps;
  let waves = '';
  for (let i = bumps - 1; i >= 0; i -= 1) {
    const x0 = i * step;
    waves += ` Q${x0 + step / 2} ${bottom + ZONE_EDGE * 1.6} ${x0} ${bottom}`;
  }
  return {
    fill: `M0 ${top} H${width} V${bottom}${waves} Z`,
    edge: `M${width} ${bottom}${waves}`,
  };
}

function curvePath(segments: TrackSegment[]): string {
  const f = (p: MapPoint) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  return segments
    .map(({ curve: [p1, c1, c2, p2] }, index) =>
      `${index === 0 ? `M${f(p1)} ` : ''}C${f(c1)} ${f(c2)} ${f(p2)}`,
    )
    .join(' ');
}

function SleeperLines({
  halfLength,
  sleepers,
}: {
  halfLength: number;
  sleepers: Sleeper[];
}) {
  return (
    <Path
      d={sleepers
        .map(
          ({ x, y, nx, ny }) =>
            `M${(x - nx * halfLength).toFixed(1)} ${(y - ny * halfLength).toFixed(1)} L${(x + nx * halfLength).toFixed(1)} ${(y + ny * halfLength).toFixed(1)}`,
        )
        .join(' ')}
      fill="none"
      stroke="#A58B72"
      strokeWidth={SLEEPER_THICKNESS}
    />
  );
}

/**
 * One horizontal slice of the map (ground, scenery and railway). Slices tile
 * seamlessly, so the screen only mounts those near the viewport.
 */
function MapTileArt({ index, layout }: { index: number; layout: CampaignMapLayout }) {
  const c = useColors();
  const styles = useStyles();
  const top = index * MAP_TILE_HEIGHT;
  const bottom = top + MAP_TILE_HEIGHT;
  const zones = layout.zones.filter(
    (zone) => zone.top <= bottom && zone.top + zone.height + ZONE_EDGE * 1.6 >= top,
  );
  const lastZone = layout.zones.length - 1;

  // Consecutive track segments, grouped by the zone whose ballast colour they use.
  const trackGroups: { ballast: string; d: string }[] = [];
  let run: TrackSegment[] = [];
  let runZone = -1;
  layout.segments.forEach((segment, segmentIndex) => {
    const visible = segment.minY <= bottom + 20 && segment.maxY >= top - 20;
    const zone = Math.min(lastZone, Math.floor(segmentIndex / CAMPAIGN_LEVELS_PER_ZONE));
    if ((!visible || zone !== runZone) && run.length > 0) {
      trackGroups.push({ ballast: layout.zones[runZone]!.theme.ballast, d: curvePath(run) });
      run = [];
    }
    if (visible) {
      run.push(segment);
      runZone = zone;
    }
  });
  if (run.length > 0) {
    trackGroups.push({ ballast: layout.zones[runZone]!.theme.ballast, d: curvePath(run) });
  }
  const sleepers = layout.sleepers.filter(({ y }) => y >= top - 16 && y <= bottom + 16);
  const { x: tx, y: ty } = layout.terminus;
  const showBuffer = ty >= top - 20 && ty <= bottom + 20;
  const trackLayer = (stroke: string | null, width: number) =>
    trackGroups.map(({ ballast, d }, groupIndex) => (
      <Path d={d} fill="none" key={groupIndex} stroke={stroke ?? ballast} strokeWidth={width} />
    ));

  return (
    <Svg
      height={MAP_TILE_HEIGHT}
      pointerEvents="none"
      style={[styles.absolute, { left: 0, top }]}
      viewBox={`0 ${top} ${layout.width} ${MAP_TILE_HEIGHT}`}
      width={layout.width}
    >
      {zones.map((zone) => {
        const ground = zoneGround(zone, layout.width);
        return (
          <G key={zone.index}>
            <Path d={ground.fill} fill={zone.theme.ground} />
            {ground.edge ? (
              <Path d={ground.edge} fill="none" stroke={zone.theme.groundEdge} strokeWidth={3} />
            ) : null}
          </G>
        );
      })}
      {zones.map((zone) =>
        layout.zoneDecor[zone.index]!
          .filter(({ y }) => y >= top - 10 && y <= bottom + 130)
          .map((item, itemIndex) => (
            <DecorShape
              item={item}
              key={`${zone.index}-${itemIndex}`}
              speck={zone.theme.speck}
            />
          )),
      )}
      <G strokeLinejoin="round">
        {trackLayer(null, 32)}
        <SleeperLines halfLength={12} sleepers={sleepers} />
        {/* One wide stroke with a narrower one over it leaves the two rails. */}
        {trackLayer(c.rail, 17)}
        {trackLayer(null, 12)}
        <SleeperLines halfLength={6} sleepers={sleepers} />
      </G>
      {showBuffer ? (
        <G>
          <Rect fill={c.trainRed} height={12} rx={2} width={48} x={tx - 24} y={ty - 10} />
          <Path
            d={`M${tx - 12} ${ty - 10} l-5 12 M${tx + 2} ${ty - 10} l-5 12 M${tx + 16} ${ty - 10} l-5 12`}
            stroke={c.white}
            strokeWidth={4}
          />
        </G>
      ) : null}
    </Svg>
  );
}

export const MapTile = memo(MapTileArt);

export function ZoneBanner({
  done,
  locked = false,
  subtitle,
  theme: zoneTheme,
  title,
  top,
}: {
  done: boolean;
  locked?: boolean;
  subtitle: string;
  theme: ZoneTheme;
  title: string;
  top: number;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View pointerEvents="none" style={[styles.bannerWrap, { top }]}>
      <View style={[styles.banner, { backgroundColor: zoneTheme.banner }]}>
        <Text numberOfLines={1} style={styles.bannerTitle}>
          {title}
        </Text>
        <View style={styles.bannerStatus}>
          {done ? <Icon color={c.white} name="check" size={15} weight={2.6} /> : null}
          {locked ? <Icon color={c.white} name="padlock" size={14} weight={2.4} /> : null}
          <Text style={styles.bannerSubtitle}>{subtitle}</Text>
        </View>
      </View>
    </View>
  );
}

export type StationState = 'completed' | 'inProgress' | 'ready' | 'locked';

function stationColors(c: Palette): Record<StationState | 'next', { face: string; text: string }> {
  return {
    completed: { face: '#3F8566', text: c.white },
    locked: { face: c.surfaceSunken, text: c.textMuted },
    inProgress: { face: '#A4630F', text: c.white },
    next: { face: c.primary, text: c.white },
    ready: { face: c.surface, text: c.text },
  };
}

function difficultyPips(c: Palette): Record<string, { count: number; color: string }> {
  return {
    Facile: { count: 1, color: c.statusDone },
    Moyen: { count: 2, color: c.statusDraft },
    Difficile: { count: 3, color: c.statusTodo },
  };
}

const STATION_BOX_WIDTH = 96;

export function StationButton({
  accessibilityHint,
  accessibilityLabel,
  animated,
  callout,
  difficulty,
  finale = false,
  finaleLabel,
  gridLabel,
  isNext,
  level,
  onPress,
  point,
  stars = 0,
  state,
}: {
  accessibilityHint: string;
  accessibilityLabel: string;
  animated: boolean;
  callout?: string;
  difficulty: string;
  /** The zone's last stop, drawn in gold with its name instead of difficulty pips. */
  finale?: boolean;
  finaleLabel?: string;
  gridLabel: string;
  isNext: boolean;
  level: number;
  onPress: () => void;
  point: MapPoint;
  /** Best star count, shown above completed stations. */
  stars?: number;
  state: StationState;
}) {
  const c = useColors();
  const styles = useStyles();
  const beat = useLoopProgress(1400, animated && isNext);
  const stateColors = stationColors(c)[isNext && state === 'ready' ? 'next' : state];
  const colors =
    finale && state !== 'locked' && state !== 'completed'
      ? { face: c.trainGold, text: c.outline }
      : stateColors;
  const pipsByDifficulty = difficultyPips(c);
  const pips = pipsByDifficulty[difficulty] ?? pipsByDifficulty.Difficile!;

  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      hitSlop={6}
      onPress={onPress}
      style={[
        styles.station,
        { left: point.x - STATION_BOX_WIDTH / 2, top: point.y - STATION_SIZE / 2 },
      ]}
    >
      {({ pressed }) => (
        <>
          <Animated.View
            style={{
              transform: [
                {
                  scale: beat.interpolate({
                    inputRange: [0, 0.5, 1],
                    outputRange: [1, 1.08, 1],
                  }),
                },
              ],
            }}
          >
            <View style={styles.stationSpot}>
              <View
                style={[
                  styles.stationFace,
                  { backgroundColor: colors.face },
                  pressed ? styles.stationPressed : undefined,
                ]}
              >
                <Text style={[styles.stationNumber, { color: colors.text }]}>{level}</Text>
              </View>
              {state === 'locked' ? (
                <View style={styles.stationLock}>
                  <Icon color={c.surface} name="padlock" size={12} weight={2.8} />
                </View>
              ) : null}
            </View>
          </Animated.View>
          {state === 'completed' ? (
            <View pointerEvents="none" style={styles.stationStars}>
              <StarRow count={stars} size={13} />
            </View>
          ) : null}
          <View style={[styles.stationTag, finale ? styles.finaleTag : undefined]}>
            <Text style={[styles.stationTagText, finale ? styles.finaleTagText : undefined]}>
              {finale && finaleLabel ? `${finaleLabel} · ${gridLabel}` : gridLabel}
            </Text>
            {finale ? null : (
              <View style={styles.pips}>
                {Array.from({ length: 3 }, (_, index) => (
                  <View
                    key={index}
                    style={[
                      styles.pip,
                      { backgroundColor: index < pips.count ? pips.color : c.starEmpty },
                    ]}
                  />
                ))}
              </View>
            )}
          </View>
          {callout ? (
            <View style={styles.callout}>
              <Text style={styles.calloutText}>{callout}</Text>
              <View style={styles.calloutPointer} />
            </View>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

function Trophy({ finished, size }: { finished: boolean; size: number }) {
  const c = useColors();
  const gold = finished ? c.trainGold : '#C3CAD1';
  const shade = finished ? '#B9842A' : '#A3ADB6';
  return (
    <Svg height={size} viewBox="0 0 64 64" width={size}>
      <Path
        d="M16 13 C6 13 6 29 19 30 M48 13 C58 13 58 29 45 30"
        fill="none"
        stroke={shade}
        strokeWidth={3.5}
      />
      <Path d="M16 8 H48 V22 C48 34 40 40 32 40 C24 40 16 34 16 22 Z" fill={gold} />
      <Rect fill={shade} height={9} width={6} x={29} y={39} />
      <Rect fill={gold} height={7} rx={2} width={28} x={18} y={48} />
      {finished ? (
        <Path d="M32 15 L34 20 L39 20.5 L35.3 24 L36.4 29 L32 26.5 L27.6 29 L28.7 24 L25 20.5 L30 20 Z" fill={c.white} />
      ) : null}
    </Svg>
  );
}

export function TerminusMarker({
  finished,
  label,
  point,
}: {
  finished: boolean;
  label: string;
  point: MapPoint;
}) {
  const styles = useStyles();
  return (
    <View pointerEvents="none" style={[styles.terminus, { left: point.x - 90, top: point.y - 134 }]}>
      <Trophy finished={finished} size={72} />
      <View style={[styles.terminusSign, finished ? styles.terminusSignDone : undefined]}>
        <Text style={styles.terminusText}>{label}</Text>
      </View>
    </View>
  );
}

/** Lifts signs and stations off the scenery. */
const MAP_SHADOW = '0px 1px 4px rgba(20, 30, 40, 0.18)';

export const MAP_TRAIN_LENGTH = 88;
const MAP_TRAIN_WIDTH = 30;
const MAP_SMOKE_PUFFS = 3;

function MapTrainSmoke({
  clock,
  index,
  smoke,
}: {
  clock: Animated.Value;
  index: number;
  smoke: SmokeStyle;
}) {
  const styles = useStyles();
  const phase = shiftPhase(clock, index / MAP_SMOKE_PUFFS);
  return (
    <Animated.View
      style={[
        styles.mapSmoke,
        {
          opacity: phase.interpolate({
            inputRange: [0, 0.1, 0.6, 1],
            outputRange: [0, 0.8, 0.45, 0],
          }),
          transform: [
            {
              translateX: phase.interpolate({ inputRange: [0, 1], outputRange: [0, -46] }),
            },
            {
              translateY: phase.interpolate({
                inputRange: [0, 1],
                outputRange: [0, index % 2 === 0 ? -12 : 12],
              }),
            },
            { scale: phase.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1.3] }) },
          ],
        },
      ]}
    >
      <SmokeParticle index={index} size={16} style={smoke} />
    </Animated.View>
  );
}

/** The train seen from above, sitting on the rails and heading along them. */
export function MapTrain({
  animated,
  livery = DEFAULT_TRAIN_LIVERY,
  model = 'steam',
  pose,
  smoke: smokeStyle = 'classic',
}: {
  animated: boolean;
  livery?: TrainLivery;
  model?: TrainModel;
  pose: TrackPose;
  smoke?: SmokeStyle;
}) {
  const c = useColors();
  const styles = useStyles();
  const chug = useLoopProgress(520, animated);
  const smoke = useLoopProgress(2200, animated);

  return (
    <View
      pointerEvents="none"
      style={[
        styles.mapTrain,
        {
          left: pose.x - MAP_TRAIN_LENGTH / 2,
          top: pose.y - MAP_TRAIN_WIDTH / 2,
          transform: [{ rotate: `${pose.angle}deg` }],
        },
      ]}
    >
      <Animated.View
        style={{
          transform: [
            {
              translateX: chug.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [0, 1.2, 0],
              }),
            },
          ],
        }}
      >
        {model === 'steam' ? null : (
          <View style={styles.mapCars}>
            <View style={styles.mapCoach}>
              <TopViewCar kind="coach" livery={livery} model={model} />
            </View>
            <View style={styles.mapEngine}>
              <TopViewCar kind="engine" livery={livery} model={model} />
            </View>
          </View>
        )}
        {model !== 'steam' ? null : (
          <Svg height={MAP_TRAIN_WIDTH} viewBox="0 0 88 30" width={MAP_TRAIN_LENGTH}>
            <Rect fill="rgba(34, 48, 60, 0.2)" height={26} rx={8} width={84} x={3} y={5} />
            <G stroke={c.outline} strokeLinejoin="round" strokeWidth={1.5}>
              {[7, 21, 42, 56, 70].map((x) => (
                <Rect fill={livery.iron} height={29} key={x} rx={2} width={7} x={x} y={0.5} />
              ))}
              <Rect fill={livery.tender} height={22} rx={5} width={28} x={2} y={4} />
              <Rect fill={c.coal} height={14} rx={4} strokeWidth={1.2} width={20} x={6} y={8} />
              <Rect fill={livery.iron} height={6} strokeWidth={1.2} width={7} x={29} y={12} />
              <Rect fill={livery.body} height={24} rx={8} width={50} x={35} y={3} />
              <Rect fill={livery.bodyDark} height={24} rx={6} width={17} x={35} y={3} />
              <Rect fill={livery.trim} height={23} strokeWidth={1} width={4} x={57} y={3.5} />
              <Rect fill={livery.trim} height={23} strokeWidth={1} width={4} x={69} y={3.5} />
              <Circle cx={65} cy={15} fill={livery.trim} r={4} strokeWidth={1.2} />
              <Circle cx={78} cy={15} fill={livery.iron} r={5} strokeWidth={1.2} />
              <Circle cx={85} cy={15} fill="#FFF6C2" r={2.6} strokeWidth={1.5} />
            </G>
            <Circle cx={78} cy={15} fill="#101018" r={2.4} />
            <Circle cx={10} cy={12} fill="#5A5A6E" r={2} />
            <Circle cx={18} cy={17} fill="#5A5A6E" r={2.2} />
            <Rect fill={c.white} height={3} opacity={0.25} rx={1.5} width={10} x={39} y={6} />
            <Rect fill={c.white} height={3} opacity={0.25} rx={1.5} width={6} x={62} y={6} />
            <Rect fill={c.white} height={3} opacity={0.25} rx={1.5} width={20} x={6} y={5.5} />
          </Svg>
        )}
        {Array.from({ length: MAP_SMOKE_PUFFS }, (_, index) => (
          <MapTrainSmoke clock={smoke} index={index} key={index} smoke={smokeStyle} />
        ))}
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  mapTrain: {
    height: MAP_TRAIN_WIDTH,
    position: 'absolute',
    width: MAP_TRAIN_LENGTH,
  },
  mapCars: {
    flexDirection: 'row',
    height: MAP_TRAIN_WIDTH,
    justifyContent: 'flex-end',
  },
  mapCoach: {
    height: 26,
    marginRight: -3,
    marginTop: 2,
    width: 42,
  },
  mapEngine: {
    height: MAP_TRAIN_WIDTH,
    width: 48,
  },
  mapSmoke: {
    height: 16,
    left: 78 - 8,
    position: 'absolute',
    top: 15 - 8,
    width: 16,
  },
  absolute: {
    position: 'absolute',
  },
  bannerWrap: {
    alignItems: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
  },
  banner: {
    alignItems: 'center',
    borderRadius: theme.radius.md,
    boxShadow: MAP_SHADOW,
    gap: 1,
    maxWidth: 320,
    minWidth: 220,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  bannerTitle: {
    color: c.white,
    fontFamily: fonts.bold,
    fontSize: 21,
  },
  bannerStatus: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  bannerSubtitle: {
    color: c.white,
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    opacity: 0.9,
    textAlign: 'center',
  },
  station: {
    alignItems: 'center',
    position: 'absolute',
    width: STATION_BOX_WIDTH,
  },
  stationSpot: {
    alignItems: 'center',
    height: STATION_SIZE,
    justifyContent: 'center',
    width: STATION_SIZE,
  },
  stationFace: {
    alignItems: 'center',
    borderColor: c.surface,
    borderRadius: 30,
    borderWidth: 3,
    boxShadow: MAP_SHADOW,
    height: 60,
    justifyContent: 'center',
    width: 60,
  },
  stationPressed: {
    opacity: 0.8,
  },
  stationNumber: {
    fontFamily: fonts.bold,
    fontSize: 22,
    fontVariant: ['tabular-nums'],
  },
  stationLock: {
    alignItems: 'center',
    backgroundColor: c.textMuted,
    borderColor: c.surface,
    borderRadius: 12,
    borderWidth: 2,
    height: 24,
    justifyContent: 'center',
    position: 'absolute',
    right: -1,
    top: 0,
    width: 24,
  },
  stationStars: {
    backgroundColor: c.surface,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    position: 'absolute',
    top: -9,
  },
  stationTag: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderRadius: 7,
    boxShadow: MAP_SHADOW,
    flexDirection: 'row',
    gap: 6,
    marginTop: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  stationTagText: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  finaleTag: {
    backgroundColor: c.outline,
  },
  finaleTagText: {
    color: c.white,
  },
  pips: {
    flexDirection: 'row',
    gap: 2,
  },
  pip: {
    borderRadius: 2.5,
    height: 5,
    width: 5,
  },
  callout: {
    alignItems: 'center',
    backgroundColor: c.primaryDark,
    borderRadius: theme.radius.sm,
    bottom: STATION_SIZE + 26,
    paddingHorizontal: 12,
    paddingVertical: 5,
    position: 'absolute',
  },
  calloutText: {
    color: c.white,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  calloutPointer: {
    backgroundColor: c.primaryDark,
    bottom: -4,
    height: 10,
    position: 'absolute',
    transform: [{ rotate: '45deg' }],
    width: 10,
  },
  terminus: {
    alignItems: 'center',
    position: 'absolute',
    width: 180,
  },
  terminusSign: {
    backgroundColor: '#5E6A75',
    borderRadius: theme.radius.sm,
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  terminusSignDone: {
    backgroundColor: '#3F8566',
  },
  terminusText: {
    color: c.white,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
}));
