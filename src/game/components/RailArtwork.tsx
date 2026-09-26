import { useId } from 'react';
import { Defs, G, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';

import { DEFAULT_RAIL_LIVERY, RailLivery } from '../../content/cosmetics';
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

const PLATFORM = '#F1D6AA';

/** Rounds so the path strings stay short. */
function fmt(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** Turns (px, py) by `rotation` degrees around (cx, cy), as an SVG point. */
function rotatePoint(
  px: number,
  py: number,
  cx: number,
  cy: number,
  rotation: number,
): string {
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return `${fmt(cx + (px - cx) * cos - (py - cy) * sin)} ${fmt(
    cy + (px - cx) * sin + (py - cy) * cos,
  )}`;
}

/**
 * One sleeper plank (60 × 12, rounded by 4) centred on the sleeper and offset
 * by `dy` across it, as a single subpath. Rotation keeps the corner arcs
 * circular, so only the points need turning.
 */
function sleeperPlank({ x, y, rotation }: Sleeper, dy: number): string {
  const radius = 4;
  const left = x - 30;
  const right = x + 30;
  const top = y + dy;
  const bottom = top + 12;
  const at = (px: number, py: number) => rotatePoint(px, py, x, y, rotation);
  const arc = (px: number, py: number) =>
    `A ${radius} ${radius} 0 0 1 ${at(px, py)}`;
  return [
    `M ${at(left + radius, top)}`,
    `L ${at(right - radius, top)}`,
    arc(right, top + radius),
    `L ${at(right, bottom - radius)}`,
    arc(right - radius, bottom),
    `L ${at(left + radius, bottom)}`,
    arc(left, bottom - radius),
    `L ${at(left, top + radius)}`,
    arc(left + radius, top),
    'Z',
  ].join(' ');
}

/** A line along the sleeper, from x + `from` to x + `to`, `dy` across it. */
function sleeperLine(
  { x, y, rotation }: Sleeper,
  from: number,
  to: number,
  dy: number,
): string {
  return `M ${rotatePoint(x + from, y + dy, x, y, rotation)} L ${rotatePoint(
    x + to,
    y + dy,
    x,
    y,
    rotation,
  )}`;
}

/**
 * A track's sleepers and rails merged layer by layer into single paths, worked
 * out once per kind of tile. Each cell then mounts seven SVG nodes instead of
 * five per sleeper plus six rail strokes, which made laying many rails lag.
 */
type TrackLayers = {
  sleeperShadow: string;
  sleeperBody: string;
  sleeperHighlight: string;
  sleeperGrain: string;
  rails: string;
};

function trackLayers(sleepers: Sleeper[], railPaths: string[]): TrackLayers {
  const merge = (draw: (sleeper: Sleeper) => string) =>
    sleepers.map(draw).join(' ');
  return {
    sleeperShadow: merge((sleeper) => sleeperPlank(sleeper, -4)),
    sleeperBody: merge((sleeper) => sleeperPlank(sleeper, -7)),
    sleeperHighlight: merge((sleeper) => sleeperLine(sleeper, -22, 20, -4)),
    sleeperGrain: merge((sleeper) => sleeperLine(sleeper, -12, 4, 1)),
    rails: railPaths.join(' '),
  };
}

const STRAIGHT_TRACK = trackLayers(STRAIGHT_SLEEPERS, STRAIGHT_RAIL_PATHS);
const CORNER_TRACK = trackLayers(CORNER_SLEEPERS, CORNER_RAIL_PATHS);
const PLACEHOLDER_TRACK = trackLayers(
  PLACEHOLDER_SLEEPERS,
  PLACEHOLDER_RAIL_PATHS,
);
const UNKNOWN_TRACK = trackLayers(HUB_SLEEPERS, UNKNOWN_RAIL_PATHS);

type RailArtworkProps = {
  /** Rail and sleeper colours; defaults to the steel rails on oak sleepers. */
  livery?: RailLivery;
  /** Override the livery's rail colours, as the selected toolbar icon does. */
  railColor?: string;
  highlightColor?: string;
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
  const livery = props.livery ?? DEFAULT_RAIL_LIVERY;
  let rotation = 0;
  let track: TrackLayers;
  // Each cell needs its own mask id; React's ids carry characters url(#…) can't take.
  const fadeId = `rail-fade-${useId().replace(/[^\w-]/g, '')}`;
  let platform = false;
  let fade = false;

  if ('unknown' in props) {
    track = UNKNOWN_TRACK;
    platform = true;
  } else if ('incoming' in props) {
    rotation = PLACEHOLDER_ROTATIONS[props.incoming];
    track = PLACEHOLDER_TRACK;
    fade = true;
  } else {
    rotation = SHAPE_ROTATIONS[props.shape];
    const isStraight = props.shape === 'horizontal' || props.shape === 'vertical';
    track = isStraight ? STRAIGHT_TRACK : CORNER_TRACK;
  }

  return (
    <G rotation={rotation} originX={50} originY={50}>
      {platform ? (
        <Rect
          fill={PLATFORM}
          height={HUB_MAX - HUB_MIN}
          opacity={0.75}
          rx={10}
          stroke={livery.sleeperOutline}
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
        <Path d={track.sleeperShadow} fill={livery.sleeperShadow} />
        <Path
          d={track.sleeperBody}
          fill={livery.sleeper}
          stroke={livery.sleeperOutline}
          strokeWidth={2.5}
        />
        <Path
          d={track.sleeperHighlight}
          fill="none"
          stroke={livery.sleeperHighlight}
          strokeLinecap="round"
          strokeWidth={1.8}
        />
        <Path
          d={track.sleeperGrain}
          fill="none"
          opacity={0.7}
          stroke={livery.sleeperGrain}
          strokeLinecap="round"
          strokeWidth={1.3}
        />
        {/* Layer by layer, so crossing rails merge instead of stacking. */}
        <Path
          d={track.rails}
          fill="none"
          stroke={livery.railOutline}
          strokeLinecap="round"
          strokeWidth={15}
        />
        <Path
          d={track.rails}
          fill="none"
          stroke={props.railColor ?? livery.rail}
          strokeLinecap="round"
          strokeWidth={10.5}
        />
        <Path
          d={track.rails}
          fill="none"
          stroke={props.highlightColor ?? livery.railShine}
          strokeLinecap="round"
          strokeWidth={2.3}
        />
      </G>
    </G>
  );
}
