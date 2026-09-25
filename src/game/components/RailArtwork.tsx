import { useId } from 'react';
import { Defs, G, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';

import { Direction, RailConnections, RailShape } from '../types';

const STRAIGHT_RAIL_PATHS = ['M 0 28 H 100', 'M 0 72 H 100'];
const CORNER_RAIL_PATHS = [
  'M 28 0 A 72 72 0 0 0 100 72',
  'M 72 0 A 28 28 0 0 0 100 28',
];

/** The crossing's wooden platform, framed by its sleepers. */
const HUB_MIN = 14;
const HUB_MAX = 86;
/** A "?" crossing: both rail pairs run edge to edge, like a # over the tile. */
const UNKNOWN_RAIL_PATHS = [
  'M 0 28 H 100',
  'M 0 72 H 100',
  'M 28 0 V 100',
  'M 72 0 V 100',
];
/** A path entered from the west that fades out before reaching the other sides. */
const PLACEHOLDER_RAIL_PATHS = ['M 0 28 H 72', 'M 0 72 H 72'];
/** Fully drawn up to FADE_START, gone by FADE_END. */
const FADE_START = 26;
const FADE_END = 70;

const SHAPE_ROTATIONS: Record<RailShape, number> = {
  horizontal: 0,
  vertical: 90,
  'north-east': 0,
  'east-south': 90,
  'south-west': 180,
  'west-north': 270,
};

const PLACEHOLDER_ROTATIONS: Record<Direction, number> = {
  west: 0,
  north: 90,
  east: 180,
  south: 270,
};

type Sleeper = { x: number; y: number; rotation: number };

const STRAIGHT_SLEEPERS: Sleeper[] = [14, 38, 62, 86].map((x) => ({
  x,
  y: 50,
  rotation: 90,
}));
const PLACEHOLDER_SLEEPERS: Sleeper[] = [14, 38, 62].map((x) => ({
  x,
  y: 50,
  rotation: 90,
}));
const CORNER_SLEEPERS: Sleeper[] = [160, 135, 110].map((angle) => {
  const radians = (angle * Math.PI) / 180;
  return {
    x: 100 + Math.cos(radians) * 50,
    y: Math.sin(radians) * 50,
    rotation: angle,
  };
});
/** A # of sleepers framing the crossing, leaving its middle clear for the "?". */
const HUB_SLEEPERS: Sleeper[] = [
  { x: HUB_MIN, y: 50, rotation: 90 },
  { x: HUB_MAX, y: 50, rotation: 90 },
  { x: 50, y: HUB_MIN, rotation: 0 },
  { x: 50, y: HUB_MAX, rotation: 0 },
];

const RAIL_OUTLINE = '#354650';
const SLEEPER = '#BD7548';
const SLEEPER_OUTLINE = '#71472F';
const SLEEPER_SHADOW = '#7E4A30';
const SLEEPER_HIGHLIGHT = '#E5AB78';
const SLEEPER_GRAIN = '#925A3B';
const PLATFORM = '#F1D6AA';

type RailArtworkProps = {
  railColor: string;
  highlightColor: string;
} & ({ shape: RailShape } | { incoming: Direction } | { unknown: true });

export function railShapeFromConnections(
  connections: RailConnections,
): RailShape {
  const joined = new Set(connections);

  if (joined.has('west') && joined.has('east')) {
    return 'horizontal';
  }
  if (joined.has('north') && joined.has('south')) {
    return 'vertical';
  }
  if (joined.has('north') && joined.has('east')) {
    return 'north-east';
  }
  if (joined.has('east') && joined.has('south')) {
    return 'east-south';
  }
  if (joined.has('south') && joined.has('west')) {
    return 'south-west';
  }
  return 'west-north';
}

export function RailArtwork(props: RailArtworkProps) {
  let rotation = 0;
  let railPaths: string[];
  let sleepers: Sleeper[];
  // Each cell needs its own mask id; React's ids carry characters url(#…) can't take.
  const fadeId = `rail-fade-${useId().replace(/[^\w-]/g, '')}`;
  let platform = false;
  let fade = false;

  if ('unknown' in props) {
    railPaths = UNKNOWN_RAIL_PATHS;
    sleepers = HUB_SLEEPERS;
    platform = true;
  } else if ('incoming' in props) {
    rotation = PLACEHOLDER_ROTATIONS[props.incoming];
    railPaths = PLACEHOLDER_RAIL_PATHS;
    sleepers = PLACEHOLDER_SLEEPERS;
    fade = true;
  } else {
    rotation = SHAPE_ROTATIONS[props.shape];
    const isStraight = props.shape === 'horizontal' || props.shape === 'vertical';
    railPaths = isStraight ? STRAIGHT_RAIL_PATHS : CORNER_RAIL_PATHS;
    sleepers = isStraight ? STRAIGHT_SLEEPERS : CORNER_SLEEPERS;
  }

  return (
    <G rotation={rotation} originX={50} originY={50}>
      {platform ? (
        <Rect
          fill={PLATFORM}
          height={HUB_MAX - HUB_MIN}
          opacity={0.75}
          rx={10}
          stroke={SLEEPER_OUTLINE}
          strokeOpacity={0.25}
          strokeWidth={2}
          width={HUB_MAX - HUB_MIN}
          x={HUB_MIN}
          y={HUB_MIN}
        />
      ) : null}
      {fade ? (
        <Defs>
          <LinearGradient
            gradientUnits="userSpaceOnUse"
            id={`${fadeId}-gradient`}
            x1={FADE_START}
            x2={FADE_END}
            y1={0}
            y2={0}
          >
            <Stop offset={0} stopColor="#FFFFFF" stopOpacity={1} />
            <Stop offset={1} stopColor="#FFFFFF" stopOpacity={0} />
          </LinearGradient>
          <Mask
            height={100}
            id={fadeId}
            maskUnits="userSpaceOnUse"
            width={100}
            x={0}
            y={0}
          >
            <Rect
              fill={`url(#${fadeId}-gradient)`}
              height={100}
              width={100}
              x={0}
              y={0}
            />
          </Mask>
        </Defs>
      ) : null}
      <G mask={fade ? `url(#${fadeId})` : undefined}>
        {sleepers.map(({ x, y, rotation: sleeperRotation }, index) => (
          <G
            key={`sleeper-${index}`}
            originX={x}
            originY={y}
            rotation={sleeperRotation}
          >
            <Rect
              fill={SLEEPER_SHADOW}
              height={12}
              rx={4}
              width={60}
              x={x - 30}
              y={y - 4}
            />
            <Rect
              fill={SLEEPER}
              height={12}
              rx={4}
              stroke={SLEEPER_OUTLINE}
              strokeWidth={2.5}
              width={60}
              x={x - 30}
              y={y - 7}
            />
            <Path
              d={`M ${x - 22} ${y - 4} H ${x + 20}`}
              fill="none"
              stroke={SLEEPER_HIGHLIGHT}
              strokeLinecap="round"
              strokeWidth={1.8}
            />
            <Path
              d={`M ${x - 12} ${y + 1} H ${x + 4}`}
              fill="none"
              opacity={0.7}
              stroke={SLEEPER_GRAIN}
              strokeLinecap="round"
              strokeWidth={1.3}
            />
          </G>
        ))}
        {/* Layer by layer, so crossing rails merge instead of stacking. */}
        {railPaths.map((path, index) => (
          <Path
            d={path}
            fill="none"
            key={`rail-outline-${index}`}
            stroke={RAIL_OUTLINE}
            strokeLinecap="round"
            strokeWidth={15}
          />
        ))}
        {railPaths.map((path, index) => (
          <Path
            d={path}
            fill="none"
            key={`rail-body-${index}`}
            stroke={props.railColor}
            strokeLinecap="round"
            strokeWidth={10.5}
          />
        ))}
        {railPaths.map((path, index) => (
          <Path
            d={path}
            fill="none"
            key={`rail-shine-${index}`}
            stroke={props.highlightColor}
            strokeLinecap="round"
            strokeWidth={2.3}
          />
        ))}
      </G>
    </G>
  );
}
