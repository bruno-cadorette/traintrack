import React from 'react';
import { G, Path, Rect } from 'react-native-svg';

import { Direction, RailConnections, RailShape } from '../types';

const STRAIGHT_RAIL_PATHS = ['M 0 36 H 100', 'M 0 64 H 100'];
const CORNER_RAIL_PATHS = [
  'M 36 0 A 64 64 0 0 0 100 64',
  'M 64 0 A 36 36 0 0 0 100 36',
];
const PLACEHOLDER_RAIL_PATHS = ['M 0 36 H 50', 'M 0 64 H 50'];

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

const STRAIGHT_SLEEPERS = [14, 38, 62, 86].map((x) => ({
  x,
  y: 50,
  rotation: 90,
}));
const PLACEHOLDER_SLEEPERS = [14, 36].map((x) => ({
  x,
  y: 50,
  rotation: 90,
}));
const CORNER_SLEEPERS = [160, 135, 110].map((angle) => {
  const radians = (angle * Math.PI) / 180;
  return {
    x: 100 + Math.cos(radians) * 50,
    y: Math.sin(radians) * 50,
    rotation: angle,
  };
});

const RAIL_OUTLINE = '#354650';
const SLEEPER = '#BD7548';
const SLEEPER_OUTLINE = '#71472F';
const SLEEPER_SHADOW = '#7E4A30';
const SLEEPER_HIGHLIGHT = '#E5AB78';
const SLEEPER_GRAIN = '#925A3B';

type RailArtworkProps = {
  railColor: string;
  highlightColor: string;
} & ({ shape: RailShape } | { incoming: Direction });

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
  let rotation: number;
  let railPaths: string[];
  let sleepers: { x: number; y: number; rotation: number }[];

  if ('incoming' in props) {
    rotation = PLACEHOLDER_ROTATIONS[props.incoming];
    railPaths = PLACEHOLDER_RAIL_PATHS;
    sleepers = PLACEHOLDER_SLEEPERS;
  } else {
    rotation = SHAPE_ROTATIONS[props.shape];
    const isStraight = props.shape === 'horizontal' || props.shape === 'vertical';
    railPaths = isStraight ? STRAIGHT_RAIL_PATHS : CORNER_RAIL_PATHS;
    sleepers = isStraight ? STRAIGHT_SLEEPERS : CORNER_SLEEPERS;
  }

  return (
    <G rotation={rotation} originX={50} originY={50}>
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
            width={40}
            x={x - 20}
            y={y - 4}
          />
          <Rect
            fill={SLEEPER}
            height={12}
            rx={4}
            stroke={SLEEPER_OUTLINE}
            strokeWidth={2.5}
            width={40}
            x={x - 20}
            y={y - 7}
          />
          <Path
            d={`M ${x - 13} ${y - 4} H ${x + 12}`}
            fill="none"
            stroke={SLEEPER_HIGHLIGHT}
            strokeLinecap="round"
            strokeWidth={1.8}
          />
          <Path
            d={`M ${x - 7} ${y + 1} H ${x + 2}`}
            fill="none"
            opacity={0.7}
            stroke={SLEEPER_GRAIN}
            strokeLinecap="round"
            strokeWidth={1.3}
          />
        </G>
      ))}
      {railPaths.map((path, index) => (
        <G key={`rail-${index}`}>
          <Path
            d={path}
            fill="none"
            stroke={RAIL_OUTLINE}
            strokeLinecap="round"
            strokeWidth={15}
          />
          <Path
            d={path}
            fill="none"
            stroke={props.railColor}
            strokeLinecap="round"
            strokeWidth={10.5}
          />
          <Path
            d={path}
            fill="none"
            stroke={props.highlightColor}
            strokeLinecap="round"
            strokeWidth={2.3}
          />
        </G>
      ))}
    </G>
  );
}
