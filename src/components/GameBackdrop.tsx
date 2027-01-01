import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { useColors } from '../app/ThemeProvider';
import { calendarDayNumber, isDateKey, positiveModulo } from '../game/daily';

export type Scenery = {
  skyTop: string;
  skyBottom: string;
  far: string;
  farShape: 'hills' | 'pines' | 'dunes' | 'peaks' | 'skyline';
  ground: string;
};

/** One scenery per campaign zone, in the same order as ZONE_THEMES: pale, so the board stands out. */
export const SCENERIES: readonly Scenery[] = [
  {
    skyTop: '#DCE8E4',
    skyBottom: '#F1F1E6',
    far: '#C9DACB',
    farShape: 'hills',
    ground: '#DDE6D6',
  },
  {
    skyTop: '#D5E2DC',
    skyBottom: '#EAF0E6',
    far: '#B0C8B7',
    farShape: 'pines',
    ground: '#CBDACB',
  },
  {
    skyTop: '#F3E2CB',
    skyBottom: '#F8EEDC',
    far: '#EAD4B0',
    farShape: 'dunes',
    ground: '#F0DEBF',
  },
  {
    skyTop: '#DCE7EF',
    skyBottom: '#F1F5F7',
    far: '#CBDAE4',
    farShape: 'peaks',
    ground: '#E4ECF1',
  },
  {
    skyTop: '#3A4160',
    skyBottom: '#666A88',
    far: '#34395A',
    farShape: 'skyline',
    ground: '#474C6A',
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
  const horizon = Math.round(height * 0.3);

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
        <Path d={farLayer(scenery.farShape, width, horizon)} fill={scenery.far} />
        <Rect fill={scenery.ground} height={height - horizon} width={width} y={horizon} />
        <Rect fill={c.sceneryShade} height={height} width={width} />
      </Svg>
    </View>
  );
}

/** Quiet scenery behind the game board, matching the level's campaign zone. */
export const GameBackdrop = memo(GameBackdropArt);

/**
 * The daily puzzle's scenery follows the calendar: each day takes the next
 * zone's look, so everyone shares the same scenery on a given day.
 */
export function dailySceneryIndex(dateKey: string): number {
  return isDateKey(dateKey) ? positiveModulo(calendarDayNumber(dateKey), SCENERIES.length) : 0;
}
