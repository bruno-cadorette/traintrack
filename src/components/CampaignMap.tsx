import { memo } from 'react';
import seedrandom from 'seedrandom';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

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
import { ChunkyFrame } from './GameMenu';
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
const SLEEPER_THICKNESS = 6;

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
  banner: string;
  bannerDark: string;
  decor: readonly DecorKind[];
  /** Average vertical distance between two scenery props (smaller = denser). */
  decorSpacing: number;
  /** Minimum horizontal distance between the track and a prop. */
  decorClearance: number;
};

export const ZONE_THEMES: readonly ZoneTheme[] = [
  {
    ground: '#8BD66B',
    groundEdge: '#6CC04E',
    speck: '#6CC04E',
    ballast: '#CDB48E',
    banner: '#E63946',
    bannerDark: '#A61E2A',
    decor: ['tree', 'bush', 'flowers', 'flowers', 'tree'],
    decorSpacing: 52,
    decorClearance: 74,
  },
  {
    ground: '#4FA65B',
    groundEdge: '#3D8C49',
    speck: '#3D8C49',
    ballast: '#B89572',
    banner: '#FF9F1C',
    bannerDark: '#C8620A',
    decor: ['pine', 'pine', 'mushroom', 'pine', 'bush'],
    decorSpacing: 44,
    decorClearance: 70,
  },
  {
    ground: '#F3CF7A',
    groundEdge: '#E2B75B',
    speck: '#E2B75B',
    ballast: '#D9A864',
    banner: '#14A3A0',
    bannerDark: '#0B706E',
    decor: ['cactus', 'cactus', 'rock'],
    decorSpacing: 56,
    decorClearance: 74,
  },
  {
    ground: '#CFE7F6',
    groundEdge: '#A5CFEA',
    speck: '#F4FAFE',
    ballast: '#A9B9C6',
    banner: '#3B82F6',
    bannerDark: '#1E4FB0',
    decor: ['snowPine', 'snowPine', 'iceRock', 'snowman', 'snowPine'],
    decorSpacing: 50,
    decorClearance: 72,
  },
  {
    ground: '#4B4A86',
    groundEdge: '#3A3970',
    speck: '#FFE066',
    ballast: '#6E6C9E',
    banner: '#C04BD8',
    bannerDark: '#852E99',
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

const CITY_FACADES = ['#2E2C5C', '#3B3874', '#27254F', '#46417F'];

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

/** One scenery prop (tree, cactus, building…) standing on the ground at (x, y). */
export function DecorShape({ item, speck }: { item: Decor; speck: string }) {
  const c = useColors();
  const { x, y, size: s } = item;
  const o = c.outline;
  switch (item.kind) {
    case 'speck':
      return <Ellipse cx={x} cy={y} fill={speck} rx={3.5 * s} ry={2 * s} />;
    case 'tree':
      return (
        <G stroke={o} strokeWidth={2.5}>
          <Rect fill={c.treeTrunk} height={18 * s} rx={2} width={7 * s} x={x - 3.5 * s} y={y - 16 * s} />
          <Circle cx={x} cy={y - 26 * s} fill="#4DB848" r={15 * s} />
          <Circle cx={x - 5 * s} cy={y - 31 * s} fill={c.white} opacity={0.3} r={4 * s} stroke="none" />
        </G>
      );
    case 'bush':
      return (
        <G fill="#3E9E4A" stroke={o} strokeWidth={2.5}>
          <Circle cx={x - 8 * s} cy={y - 6 * s} r={8 * s} />
          <Circle cx={x + 8 * s} cy={y - 6 * s} r={8 * s} />
          <Circle cx={x} cy={y - 11 * s} r={10 * s} />
        </G>
      );
    case 'flowers':
      return (
        <G stroke={o} strokeWidth={1.5}>
          {[
            [-8, 0, '#FF6B9A'],
            [6, -5, '#FFFFFF'],
            [2, 7, '#FFD23F'],
          ].map(([dx, dy, color]) => (
            <G key={`${dx}`}>
              <Circle cx={x + (dx as number) * s} cy={y + (dy as number) * s} fill={color as string} r={4.5 * s} />
              <Circle cx={x + (dx as number) * s} cy={y + (dy as number) * s} fill="#FFB800" r={1.6 * s} stroke="none" />
            </G>
          ))}
        </G>
      );
    case 'pine':
    case 'snowPine': {
      const leaf = item.kind === 'pine' ? '#2F7F3A' : '#3C8C5A';
      return (
        <G stroke={o} strokeLinejoin="round" strokeWidth={2.5}>
          <Rect fill={c.treeTrunk} height={10 * s} width={6 * s} x={x - 3 * s} y={y - 8 * s} />
          <Path d={`M${x - 16 * s} ${y - 6 * s} L${x} ${y - 30 * s} L${x + 16 * s} ${y - 6 * s} Z`} fill={leaf} />
          <Path d={`M${x - 12 * s} ${y - 20 * s} L${x} ${y - 42 * s} L${x + 12 * s} ${y - 20 * s} Z`} fill={leaf} />
          {item.kind === 'snowPine' ? (
            <Path
              d={`M${x - 5 * s} ${y - 33 * s} L${x} ${y - 42 * s} L${x + 5 * s} ${y - 33 * s} Q${x} ${y - 30 * s} ${x - 5 * s} ${y - 33 * s} Z`}
              fill={c.white}
              strokeWidth={1.5}
            />
          ) : null}
        </G>
      );
    }
    case 'mushroom':
      return (
        <G stroke={o} strokeWidth={2}>
          <Rect fill="#FFF3DC" height={10 * s} rx={3} width={8 * s} x={x - 4 * s} y={y - 9 * s} />
          <Path d={`M${x - 12 * s} ${y - 8 * s} Q${x} ${y - 26 * s} ${x + 12 * s} ${y - 8 * s} Z`} fill={c.trainRed} />
          <Circle cx={x - 4 * s} cy={y - 13 * s} fill={c.white} r={2 * s} stroke="none" />
          <Circle cx={x + 4 * s} cy={y - 15 * s} fill={c.white} r={1.6 * s} stroke="none" />
        </G>
      );
    case 'cactus':
      return (
        <G fill="#3FA34D" stroke={o} strokeLinejoin="round" strokeWidth={2.5}>
          <Path d={`M${x - 12 * s} ${y - 20 * s} L${x - 12 * s} ${y - 12 * s} L${x - 4 * s} ${y - 12 * s}`} fill="none" strokeLinecap="round" strokeWidth={7 * s} stroke={o} />
          <Path d={`M${x + 12 * s} ${y - 26 * s} L${x + 12 * s} ${y - 18 * s} L${x + 4 * s} ${y - 18 * s}`} fill="none" strokeLinecap="round" strokeWidth={7 * s} stroke={o} />
          <Path d={`M${x - 12 * s} ${y - 20 * s} L${x - 12 * s} ${y - 12 * s} L${x - 4 * s} ${y - 12 * s}`} fill="none" stroke="#3FA34D" strokeLinecap="round" strokeWidth={3 * s} />
          <Path d={`M${x + 12 * s} ${y - 26 * s} L${x + 12 * s} ${y - 18 * s} L${x + 4 * s} ${y - 18 * s}`} fill="none" stroke="#3FA34D" strokeLinecap="round" strokeWidth={3 * s} />
          <Rect height={36 * s} rx={6 * s} width={12 * s} x={x - 6 * s} y={y - 34 * s} />
        </G>
      );
    case 'rock':
      return (
        <G stroke={o} strokeWidth={2.5}>
          <Path d={`M${x - 14 * s} ${y} Q${x - 14 * s} ${y - 14 * s} ${x - 2 * s} ${y - 15 * s} Q${x + 14 * s} ${y - 14 * s} ${x + 14 * s} ${y} Z`} fill="#C08A55" />
          <Path d={`M${x - 6 * s} ${y - 10 * s} Q${x} ${y - 13 * s} ${x + 4 * s} ${y - 11 * s}`} fill="none" stroke={c.white} strokeOpacity={0.5} strokeWidth={2} />
        </G>
      );
    case 'snowman':
      return (
        <G stroke={o} strokeWidth={2.5}>
          <Circle cx={x} cy={y - 10 * s} fill={c.white} r={11 * s} />
          <Circle cx={x} cy={y - 27 * s} fill={c.white} r={8 * s} />
          <Path d={`M${x} ${y - 27 * s} L${x + 9 * s} ${y - 25 * s} L${x} ${y - 24 * s} Z`} fill="#FF8A1C" strokeWidth={1.5} />
          <Circle cx={x - 3 * s} cy={y - 30 * s} fill={o} r={1.2 * s} stroke="none" />
          <Circle cx={x + 3 * s} cy={y - 30 * s} fill={o} r={1.2 * s} stroke="none" />
          <Path d={`M${x - 8 * s} ${y - 20 * s} L${x + 8 * s} ${y - 20 * s}`} stroke={c.trainRed} strokeWidth={3} />
        </G>
      );
    case 'iceRock':
      return (
        <G stroke={o} strokeLinejoin="round" strokeWidth={2.5}>
          <Path d={`M${x - 12 * s} ${y} L${x - 8 * s} ${y - 18 * s} L${x} ${y - 26 * s} L${x + 8 * s} ${y - 16 * s} L${x + 13 * s} ${y} Z`} fill="#9FD8F5" />
          <Path d={`M${x - 4 * s} ${y - 17 * s} L${x} ${y - 23 * s}`} stroke={c.white} strokeWidth={2.5} />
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
            rx={2}
            stroke={o}
            strokeWidth={2.5}
            width={w}
            x={left}
            y={y - h}
          />
          {Array.from({ length: floors }, (_, row) =>
            Array.from({ length: columns }, (_, col) => (
              <Rect
                fill={(row * 3 + col + hash) % 4 === 0 ? '#5B5890' : c.sun}
                height={6}
                key={`${row}-${col}`}
                rx={1}
                width={6}
                x={left + 5 + col * 11 + (w - columns * 11 - 6) / 2}
                y={y - h + 5 + row * 11}
              />
            )),
          )}
          {isTower ? (
            <G stroke={o} strokeWidth={2}>
              <Path d={`M${x} ${y - h} V${y - h - 14}`} />
              <Circle cx={x} cy={y - h - 15} fill={c.trainRed} r={3} />
            </G>
          ) : hash % 3 === 0 ? (
            <Rect fill="#27254F" height={7} stroke={o} strokeWidth={2} width={10} x={left + 4} y={y - h - 7} />
          ) : null}
        </G>
      );
    }
    case 'cityTree':
      return (
        <G stroke={o} strokeWidth={2.5}>
          <Rect fill={c.treeTrunk} height={12 * s} width={5 * s} x={x - 2.5 * s} y={y - 10 * s} />
          <Circle cx={x} cy={y - 18 * s} fill="#2F7A55" r={10 * s} />
        </G>
      );
    case 'lamp':
      return (
        <G stroke={o} strokeWidth={2}>
          <Circle cx={x} cy={y - 30} fill={c.sun} opacity={0.25} r={14} stroke="none" />
          <Rect fill="#2E2C5C" height={28} width={4} x={x - 2} y={y - 28} />
          <Circle cx={x} cy={y - 31} fill={c.sunGlow} r={5} />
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
  const c = useColors();
  return (
    <Path
      d={sleepers
        .map(
          ({ x, y, nx, ny }) =>
            `M${(x - nx * halfLength).toFixed(1)} ${(y - ny * halfLength).toFixed(1)} L${(x + nx * halfLength).toFixed(1)} ${(y + ny * halfLength).toFixed(1)}`,
        )
        .join(' ')}
      fill="none"
      stroke={c.sleeper}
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
              <Path d={ground.edge} fill="none" stroke={zone.theme.groundEdge} strokeWidth={4} />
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
        {trackLayer(c.outline, 34)}
        {trackLayer(null, 29)}
        <SleeperLines halfLength={13} sleepers={sleepers} />
        {trackLayer(c.outline, 18)}
        {trackLayer(c.railShine, 14)}
        {trackLayer(c.outline, 9)}
        {trackLayer(null, 7)}
        <SleeperLines halfLength={3.5} sleepers={sleepers} />
      </G>
      {showBuffer ? (
        <G stroke={c.outline} strokeWidth={3}>
          <Rect fill={c.trainRed} height={16} rx={4} width={52} x={tx - 26} y={ty - 12} />
          <Path
            d={`M${tx - 14} ${ty - 12} l-6 16 M${tx + 2} ${ty - 12} l-6 16 M${tx + 18} ${ty - 12} l-6 16`}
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
      <View style={styles.banner}>
        <Svg height={58} style={StyleSheet.absoluteFill} viewBox="0 0 300 58" width={300}>
          <G stroke={c.outline} strokeLinejoin="round" strokeWidth={3}>
            <Path d="M2 18 L36 18 L36 52 L2 52 L14 35 Z" fill={zoneTheme.bannerDark} />
            <Path d="M298 18 L264 18 L264 52 L298 52 L286 35 Z" fill={zoneTheme.bannerDark} />
            <Rect fill={zoneTheme.banner} height={40} rx={4} width={250} x={25} y={4} />
          </G>
          <Rect fill={c.white} height={5} opacity={0.3} rx={2.5} width={230} x={35} y={9} />
        </Svg>
        <Text numberOfLines={1} style={styles.bannerTitle}>
          {title}
        </Text>
      </View>
      <View
        style={[
          styles.bannerPill,
          done ? styles.bannerPillDone : undefined,
          locked ? styles.bannerPillLocked : undefined,
        ]}
      >
        {done ? <CheckMark size={14} /> : null}
        {locked ? <Padlock size={14} /> : null}
        <Text style={[styles.bannerPillText, done ? styles.bannerPillTextDone : undefined]}>
          {subtitle}
        </Text>
      </View>
    </View>
  );
}

function CheckMark({ size }: { size: number }) {
  const c = useColors();
  return (
    <Svg height={size} viewBox="0 0 16 16" width={size}>
      <Path
        d="M3 8.5 L6.5 12 L13 4.5"
        fill="none"
        stroke={c.white}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={3}
      />
    </Svg>
  );
}

export function Padlock({ size, color }: { size: number; color?: string }) {
  const c = useColors();
  const ink = color ?? c.text;
  return (
    <Svg height={size} viewBox="0 0 16 16" width={size}>
      <Path
        d="M5 7 V5 A3 3 0 0 1 11 5 V7"
        fill="none"
        stroke={ink}
        strokeLinecap="round"
        strokeWidth={2}
      />
      <Rect fill={ink} height={7.5} rx={1.5} width={10} x={3} y={7} />
    </Svg>
  );
}

export type StationState = 'completed' | 'inProgress' | 'ready' | 'locked';

function stationColors(
  c: Palette,
): Record<StationState | 'next', { edge: string; face: string; text: string }> {
  return {
    completed: { edge: c.statusDoneEdge, face: c.statusDone, text: c.white },
    locked: { edge: c.settingsEdge, face: c.switchOff, text: '#6F7B88' },
    inProgress: { edge: c.campaignEdge, face: c.campaignFace, text: c.white },
    next: { edge: c.dailyEdge, face: c.dailyFace, text: c.white },
    ready: { edge: c.settingsEdge, face: c.surface, text: c.text },
  };
}

function difficultyPips(c: Palette): Record<string, { count: number; color: string }> {
  return {
    Facile: { count: 1, color: c.statusDone },
    Moyen: { count: 2, color: c.campaignFace },
    Difficile: { count: 3, color: c.trainRed },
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
  /** The zone's last stop, drawn in gold with a ribbon instead of difficulty pips. */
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
      ? { edge: '#B57A00', face: c.trainGold, text: c.outline }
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
            <View style={{ width: STATION_SIZE }}>
              <ChunkyFrame
                depth={6}
                edge={colors.edge}
                face={colors.face}
                pressed={pressed}
                radius={STATION_SIZE / 2}
                style={styles.stationFace}
              >
                <Text
                  style={[
                    styles.stationNumber,
                    { color: colors.text },
                    colors.text === c.white ? styles.stationNumberShadow : undefined,
                  ]}
                >
                  {level}
                </Text>
              </ChunkyFrame>
              {state === 'locked' ? (
                <View style={styles.stationLock}>
                  <Padlock color={c.white} size={13} />
                </View>
              ) : null}
            </View>
          </Animated.View>
          {state === 'completed' ? (
            <View pointerEvents="none" style={styles.stationStars}>
              <StarRow arc count={stars} size={17} />
            </View>
          ) : null}
          {finale ? (
            <View style={[styles.stationTag, styles.finaleTag]}>
              <Text style={[styles.stationTagText, styles.finaleTagText]}>
                {finaleLabel ? `${finaleLabel} · ${gridLabel}` : gridLabel}
              </Text>
            </View>
          ) : (
          <View style={styles.stationTag}>
            <Text style={styles.stationTagText}>{gridLabel}</Text>
            <View style={styles.pips}>
              {Array.from({ length: 3 }, (_, index) => (
                <View
                  key={index}
                  style={[
                    styles.pip,
                    { backgroundColor: index < pips.count ? pips.color : '#DCE3EA' },
                  ]}
                />
              ))}
            </View>
          </View>
          )}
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
  const gold = finished ? c.trainGold : '#D5DCE4';
  const shade = finished ? '#E09A00' : '#AEB8C4';
  return (
    <Svg height={size} viewBox="0 0 64 64" width={size}>
      <G stroke={c.outline} strokeLinejoin="round" strokeWidth={3}>
        <Path d="M16 12 C4 12 4 30 20 32 M48 12 C60 12 60 30 44 32" fill="none" strokeWidth={4} />
        <Path d="M16 8 H48 V22 C48 34 40 40 32 40 C24 40 16 34 16 22 Z" fill={gold} />
        <Rect fill={shade} height={10} width={8} x={28} y={39} />
        <Rect fill={gold} height={9} rx={3} width={30} x={17} y={48} />
      </G>
      <Path d="M22 12 V22 C22 28 25 32 28 34" fill="none" opacity={0.6} stroke={c.white} strokeLinecap="round" strokeWidth={3} />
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
      <Trophy finished={finished} size={76} />
      <View style={[styles.terminusSign, finished ? styles.terminusSignDone : undefined]}>
        <Text style={styles.terminusText}>{label}</Text>
      </View>
    </View>
  );
}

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
            <Rect fill="rgba(29, 43, 58, 0.25)" height={26} rx={8} width={84} x={3} y={5} />
            <G stroke={c.outline} strokeLinejoin="round" strokeWidth={2.5}>
              {[7, 21, 42, 56, 70].map((x) => (
                <Rect fill={livery.iron} height={29} key={x} rx={2} width={7} x={x} y={0.5} />
              ))}
              <Rect fill={livery.tender} height={22} rx={5} width={28} x={2} y={4} />
              <Rect fill={c.coal} height={14} rx={4} strokeWidth={2} width={20} x={6} y={8} />
              <Rect fill={livery.iron} height={6} strokeWidth={2} width={7} x={29} y={12} />
              <Rect fill={livery.body} height={24} rx={8} width={50} x={35} y={3} />
              <Rect fill={livery.bodyDark} height={24} rx={6} width={17} x={35} y={3} />
              <Rect fill={livery.trim} height={23} strokeWidth={1.5} width={4} x={57} y={3.5} />
              <Rect fill={livery.trim} height={23} strokeWidth={1.5} width={4} x={69} y={3.5} />
              <Circle cx={65} cy={15} fill={livery.trim} r={4} strokeWidth={2} />
              <Circle cx={78} cy={15} fill={livery.iron} r={5} strokeWidth={2} />
              <Circle cx={85} cy={15} fill="#FFF6C2" r={2.6} strokeWidth={1.5} />
            </G>
            <Circle cx={78} cy={15} fill="#101018" r={2.4} />
            <Circle cx={10} cy={12} fill="#5A5A6E" r={2} />
            <Circle cx={18} cy={17} fill="#5A5A6E" r={2.2} />
            <Rect fill={c.white} height={3} opacity={0.4} rx={1.5} width={10} x={39} y={6} />
            <Rect fill={c.white} height={3} opacity={0.4} rx={1.5} width={6} x={62} y={6} />
            <Rect fill={c.white} height={3} opacity={0.4} rx={1.5} width={20} x={6} y={5.5} />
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
    height: 58,
    paddingBottom: 12,
    paddingHorizontal: 44,
    justifyContent: 'center',
    width: 300,
  },
  bannerTitle: {
    color: c.white,
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: 1,
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
    textTransform: 'uppercase',
  },
  bannerPill: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 12,
    borderWidth: 2.5,
    flexDirection: 'row',
    gap: 4,
    marginTop: -4,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  bannerPillDone: {
    backgroundColor: c.statusDone,
  },
  bannerPillLocked: {
    backgroundColor: c.surfaceSunken,
  },
  bannerPillText: {
    color: c.text,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  bannerPillTextDone: {
    color: c.white,
  },
  station: {
    alignItems: 'center',
    position: 'absolute',
    width: STATION_BOX_WIDTH,
  },
  stationFace: {
    alignItems: 'center',
    height: STATION_SIZE - 12,
    justifyContent: 'center',
  },
  stationNumber: {
    fontSize: 24,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  stationNumberShadow: {
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  },
  stationLock: {
    alignItems: 'center',
    backgroundColor: '#6F7B88',
    borderColor: c.outline,
    borderRadius: 12,
    borderWidth: 2.5,
    height: 24,
    justifyContent: 'center',
    position: 'absolute',
    right: -6,
    top: -4,
    width: 24,
  },
  stationStars: {
    position: 'absolute',
    top: -16,
  },
  stationTag: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 9,
    borderWidth: 2,
    flexDirection: 'row',
    gap: 5,
    marginTop: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  stationTagText: {
    color: c.text,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  finaleTag: {
    backgroundColor: c.ribbon,
  },
  finaleTagText: {
    color: c.white,
    letterSpacing: 0.6,
    textShadowColor: c.outline,
    textShadowOffset: { height: 1, width: 0 },
    textShadowRadius: 0,
  },
  pips: {
    flexDirection: 'row',
    gap: 2,
  },
  pip: {
    borderColor: c.outline,
    borderRadius: 3,
    borderWidth: 1,
    height: 6,
    width: 6,
  },
  callout: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 12,
    borderWidth: 2.5,
    bottom: STATION_SIZE + 22,
    paddingHorizontal: 10,
    paddingVertical: 4,
    position: 'absolute',
  },
  calloutText: {
    color: c.text,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  calloutPointer: {
    backgroundColor: c.surface,
    borderBottomWidth: 2.5,
    borderColor: c.outline,
    borderRightWidth: 2.5,
    bottom: -7,
    height: 12,
    position: 'absolute',
    transform: [{ rotate: '45deg' }],
    width: 12,
  },
  terminus: {
    alignItems: 'center',
    position: 'absolute',
    width: 180,
  },
  terminusSign: {
    backgroundColor: c.settingsEdge,
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2.5,
    marginTop: 2,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  terminusSignDone: {
    backgroundColor: c.trainRed,
  },
  terminusText: {
    color: c.white,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1,
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  },
}));
