import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { theme } from '../../app/theme';
import {
  CellState,
  Direction,
  Position,
  RailConnections,
} from '../types';

type TrackCellProps = {
  cell: CellState;
  position: Position;
  size: number;
  fixed: boolean;
  endpoint?: 'entry' | 'exit';
  endpointSide?: Direction;
  onPress: () => void;
  onDragStart?: (pageX: number, pageY: number) => void;
  onDragMove?: (pageX: number, pageY: number) => void;
  onDragEnd?: () => void;
};

const points: Record<Direction, (size: number) => string> = {
  north: (size) => `${size / 2},2`,
  east: (size) => `${size - 2},${size / 2}`,
  south: (size) => `${size / 2},${size - 2}`,
  west: (size) => `2,${size / 2}`,
};

function railPath(size: number, connections: RailConnections): string {
  const center = `${size / 2},${size / 2}`;
  return `M ${points[connections[0]](size)} L ${center} L ${points[
    connections[1]
  ](size)}`;
}

function cellDescription(cell: CellState): string {
  if (cell.kind === 'empty') {
    return 'case marquée vide';
  }
  if (cell.kind === 'unknown') {
    return 'case indéterminée';
  }
  if (cell.kind === 'uncertain') {
    return 'case marquée incertaine';
  }
  return `rail ${cell.connections.join('-')}`;
}

export function TrackCell({
  cell,
  position,
  size,
  fixed,
  endpoint,
  endpointSide,
  onPress,
  onDragStart,
  onDragMove,
  onDragEnd,
}: TrackCellProps) {
  const endpointLabel = endpoint
    ? endpoint === 'entry'
      ? 'entrée'
      : 'sortie'
    : '';
  const label = `Ligne ${position.row + 1}, colonne ${position.column + 1}, ${cellDescription(
    cell,
  )}${endpointLabel ? `, ${endpointLabel}` : ''}${fixed ? ', case imposée' : ''}`;

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: fixed }}
      disabled={fixed}
      hitSlop={2}
      onPressIn={(event) =>
        onDragStart?.(event.nativeEvent.pageX, event.nativeEvent.pageY)
      }
      onPress={onPress}
      onTouchCancel={onDragEnd}
      onTouchEnd={onDragEnd}
      onTouchMove={(event) =>
        onDragMove?.(event.nativeEvent.pageX, event.nativeEvent.pageY)
      }
      style={({ pressed }) => [
        styles.cell,
        { width: size, height: size },
        pressed && !fixed ? styles.pressed : undefined,
        fixed ? styles.fixed : undefined,
      ]}
    >
      <Svg height={size} width={size}>
        {cell.kind === 'rail' ? (
          <>
            <Path
              d={railPath(size, cell.connections)}
              fill="none"
              stroke={theme.colors.rail}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={10}
            />
            <Path
              d={railPath(size, cell.connections)}
              fill="none"
              stroke={theme.colors.railHighlight}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={3}
            />
          </>
        ) : null}
        {cell.kind === 'empty' ? (
          <>
            <Path
              d={`M ${size * 0.35} ${size * 0.35} L ${size * 0.65} ${
                size * 0.65
              }`}
              stroke={theme.colors.muted}
              strokeWidth={2}
            />
            <Path
              d={`M ${size * 0.65} ${size * 0.35} L ${size * 0.35} ${
                size * 0.65
              }`}
              stroke={theme.colors.muted}
              strokeWidth={2}
            />
          </>
        ) : null}
        {endpoint ? (
          <Circle
            cx={endpointSide ? points[endpointSide](size).split(',')[0] : size / 2}
            cy={endpointSide ? points[endpointSide](size).split(',')[1] : size / 2}
            fill={endpoint === 'entry' ? theme.colors.success : theme.colors.accent}
            r={6}
            stroke={theme.colors.panel}
            strokeWidth={2}
          />
        ) : null}
      </Svg>
      {cell.kind === 'uncertain' ? (
        <View pointerEvents="none" style={styles.uncertainOverlay}>
          <Text style={styles.uncertainMark}>?</Text>
        </View>
      ) : null}
      {fixed ? <Text style={styles.fixedMark}>•</Text> : null}
      {endpoint ? (
        <View
          accessible={false}
          style={[
            styles.endpointLabel,
            endpointSide === 'north' ? styles.northLabel : undefined,
            endpointSide === 'east' ? styles.eastLabel : undefined,
            endpointSide === 'south' ? styles.southLabel : undefined,
            endpointSide === 'west' ? styles.westLabel : undefined,
          ]}
        >
          <Text style={styles.endpointText}>{endpoint === 'entry' ? 'E' : 'S'}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cell: {
    alignItems: 'center',
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.line,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    overflow: 'visible',
  },
  pressed: {
    backgroundColor: theme.colors.railHighlight,
  },
  fixed: {
    backgroundColor: '#E8F0F1',
  },
  fixedMark: {
    color: theme.colors.primaryDark,
    fontSize: 20,
    lineHeight: 16,
    position: 'absolute',
    right: 3,
    top: 0,
  },
  uncertainMark: {
    color: theme.colors.primary,
    fontSize: 26,
    fontWeight: '900',
  },
  uncertainOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endpointLabel: {
    alignItems: 'center',
    backgroundColor: theme.colors.ink,
    borderRadius: 8,
    height: 16,
    justifyContent: 'center',
    position: 'absolute',
    width: 16,
  },
  northLabel: { left: '50%', top: -8 },
  eastLabel: { right: -8, top: '50%' },
  southLabel: { bottom: -8, left: '50%' },
  westLabel: { left: -8, top: '50%' },
  endpointText: {
    color: theme.colors.panel,
    fontSize: 10,
    fontWeight: '800',
  },
});
