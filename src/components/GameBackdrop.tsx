import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { useColors } from '../app/ThemeProvider';
import { calendarDayNumber, isDateKey, positiveModulo } from '../game/daily';
import { Decor, DecorKind, DecorShape, ZONE_THEMES } from './CampaignMap';

export type Scenery = {
  skyTop: string;
  skyBottom: string;
  celestial: 'sun' | 'sunset' | 'moon';
  far: string;
  farShape: 'hills' | 'pines' | 'dunes' | 'peaks' | 'skyline';
  props: readonly DecorKind[];
};

/** One scenery per campaign zone, in the same order as ZONE_THEMES. */
export const SCENERIES: readonly Scenery[] = [
  {
    skyTop: '#2E8BE6',
    skyBottom: '#C9EEFF',
    celestial: 'sun',
    far: '#9ED8B4',
    farShape: 'hills',
    props: ['tree', 'flowers', 'bush', 'tree', 'flowers'],
  },
  {
    skyTop: '#3A9CC4',
    skyBottom: '#D3F1E1',
    celestial: 'sun',
    far: '#3E8E5E',
    farShape: 'pines',
    props: ['pine', 'mushroom', 'pine', 'bush', 'pine'],
  },
  {
    skyTop: '#F0873A',
    skyBottom: '#FFE3A3',
    celestial: 'sunset',
    far: '#E7B25F',
    farShape: 'dunes',
    props: ['cactus', 'rock', 'cactus'],
  },
  {
    skyTop: '#6FA8DE',
    skyBottom: '#EAF6FF',
    celestial: 'sun',
    far: '#F4FAFF',
    farShape: 'peaks',
    props: ['snowPine', 'iceRock', 'snowman', 'snowPine'],
  },
  {
    skyTop: '#121235',
    skyBottom: '#4B3F86',
    celestial: 'moon',
    far: '#2A2860',
    farShape: 'skyline',
    props: ['building', 'tower', 'lamp', 'building', 'cityTree'],
  },
];

export function farLayer(shape: Scenery['farShape'], width: number, horizon: number): string {
  const steps = Math.max(4, Math.round(width / 70));
  const step = width / steps;
  let d = `M0 ${horizon}`;
  for (let i = 0; i < steps; i += 1) {
    const x0 = i * step;
    const x1 = x0 + step;
    const mid = x0 + step / 2;
    const bump = i % 2 === 0 ? 1 : 0.65;
    switch (shape) {
      case 'hills':
        d += ` Q${mid} ${horizon - 70 * bump} ${x1} ${horizon}`;
        break;
      case 'dunes':
        d += ` C${x0 + step * 0.3} ${horizon - 44 * bump} ${x0 + step * 0.6} ${horizon - 44 * bump} ${x1} ${horizon}`;
        break;
      case 'peaks':
        d += ` L${mid} ${horizon - 110 * bump} L${x1} ${horizon}`;
        break;
      case 'pines':
        d += ` L${x0 + step * 0.25} ${horizon - 50 * bump} L${mid} ${horizon - 12} L${x0 + step * 0.75} ${horizon - 64 * bump} L${x1} ${horizon}`;
        break;
      case 'skyline': {
        const tall = horizon - (60 + ((i * 37) % 70));
        const low = horizon - (30 + ((i * 53) % 40));
        d += ` V${tall} H${mid} V${low} H${x1} V${horizon}`;
        break;
      }
    }
  }
  return `${d} V${horizon + 400} H0 Z`;
}

function Celestial({ kind, width }: { kind: Scenery['celestial']; width: number }) {
  const c = useColors();
  const x = width - 64;
  if (kind === 'moon') {
    return (
      <G>
        <Circle cx={x} cy={96} fill="#FFF6D6" opacity={0.18} r={46} />
        <Circle cx={x} cy={96} fill="#FFF6D6" r={30} />
        <Circle cx={x + 13} cy={86} fill="#121235" r={26} />
        {[
          [30, 60, 1.6],
          [90, 140, 1.2],
          [150, 70, 2],
          [210, 170, 1.3],
          [60, 210, 1.5],
          [width - 150, 180, 1.8],
          [width - 30, 220, 1.2],
          [width / 2, 120, 1.4],
        ].map(([sx, sy, r], index) => (
          <Circle cx={sx} cy={sy} fill="#FFFFFF" key={index} opacity={0.85} r={r} />
        ))}
      </G>
    );
  }
  const cy = kind === 'sunset' ? 150 : 84;
  return (
    <G>
      <Circle cx={x} cy={cy} fill={c.sunGlow} opacity={0.45} r={kind === 'sunset' ? 70 : 52} />
      <Circle cx={x} cy={cy} fill={kind === 'sunset' ? '#FFB347' : c.sun} r={kind === 'sunset' ? 48 : 34} />
    </G>
  );
}

function Clouds({ width, tint }: { width: number; tint: string }) {
  return (
    <G fill={tint} opacity={0.9}>
      {[
        [width * 0.16, 70, 1],
        [width * 0.62, 150, 0.8],
        [width * 0.3, 230, 0.7],
      ].map(([x, y, s], index) => (
        <G key={index}>
          <Circle cx={x - 22 * s} cy={y} r={16 * s} />
          <Circle cx={x} cy={y - 10 * s} r={22 * s} />
          <Circle cx={x + 24 * s} cy={y} r={15 * s} />
          <Rect height={20 * s} rx={10 * s} width={80 * s} x={x - 40 * s} y={y - 2 * s} />
        </G>
      ))}
    </G>
  );
}

function GameBackdropArt({
  height,
  width,
  zoneIndex,
}: {
  height: number;
  width: number;
  zoneIndex: number;
}) {
  const c = useColors();
  const scenery = SCENERIES[zoneIndex % SCENERIES.length]!;
  const zone = ZONE_THEMES[zoneIndex % ZONE_THEMES.length]!;
  const horizon = Math.round(height * 0.42);
  // Props line up along a few rows of ground; the board and toolbox cover the middle.
  const props: Decor[] = [];
  const rows = [horizon + 26, horizon + 120, height * 0.72, height * 0.9];
  rows.forEach((y, row) => {
    const count = scenery.farShape === 'skyline' ? 7 : 5;
    for (let i = 0; i < count; i += 1) {
      const x = ((i + (row % 2) * 0.5 + 0.25) / count) * width;
      props.push({
        kind: scenery.props[(i + row) % scenery.props.length]!,
        size: 0.9 + ((i * 7 + row * 3) % 5) * 0.08,
        x,
        y,
      });
    }
  });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg height={height} width={width}>
        <Defs>
          <LinearGradient id="gameSky" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor={scenery.skyTop} />
            <Stop offset="1" stopColor={scenery.skyBottom} />
          </LinearGradient>
        </Defs>
        <Rect fill="url(#gameSky)" height={horizon + 10} width={width} />
        <Celestial kind={scenery.celestial} width={width} />
        {scenery.celestial === 'moon' ? null : (
          <Clouds tint={scenery.celestial === 'sunset' ? '#FFF1DC' : c.cloud} width={width} />
        )}
        <Path d={farLayer(scenery.farShape, width, horizon)} fill={scenery.far} />
        {scenery.farShape === 'peaks' ? (
          <Path d={farLayer('hills', width, horizon + 18)} fill="#BFD8EE" />
        ) : null}
        <Rect fill={zone.ground} height={height - horizon} width={width} y={horizon + 8} />
        <Path
          d={`M0 ${horizon + 8} H${width}`}
          stroke={zone.groundEdge}
          strokeWidth={4}
        />
        {props.map((item, index) => (
          <DecorShape item={item} key={index} speck={zone.speck} />
        ))}
        <Rect fill={c.sceneryShade} height={height} width={width} />
      </Svg>
    </View>
  );
}

/** Static themed scenery behind the game board, matching the level's campaign zone. */
export const GameBackdrop = memo(GameBackdropArt);

/**
 * The daily puzzle's scenery follows the calendar: each day takes the next
 * zone's look, so everyone shares the same scenery on a given day.
 */
export function dailySceneryIndex(dateKey: string): number {
  return isDateKey(dateKey) ? positiveModulo(calendarDayNumber(dateKey), SCENERIES.length) : 0;
}
