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
  invalid?: boolean;
  cancelable?: boolean;
  endpoint?: 'entry' | 'exit';
  endpointSide?: Direction;
  onPress: () => void;
  onDragStart?: (
    pageX: number,
    pageY: number,
    locationX: number,
    locationY: number,
  ) => void;
  onDragMove?: (pageX: number, pageY: number) => void;
  onDragEnd?: (cancelled: boolean) => void;
};

const points: Record<Direction, (size: number) => string> = {
  north: (size) => `${size / 2},2`,
  east: (size) => `${size - 2},${size / 2}`,
  south: (size) => `${size / 2},${size - 2}`,
  west: (size) => `2,${size / 2}`,
};

const directionLabels: Record<Direction, string> = {
  north: 'le haut',
  east: 'la droite',
  south: 'le bas',
  west: 'la gauche',
};

function railPath(size: number, connections: RailConnections): string {
  const center = `${size / 2},${size / 2}`;
  return `M ${points[connections[0]](size)} L ${center} L ${points[
    connections[1]
  ](size)}`;
}

function railStubPath(size: number, incoming: Direction): string {
  return `M ${points[incoming](size)} L ${size / 2},${size / 2}`;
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
  if (cell.kind === 'placeholder') {
    return `chemin provisoire entrant par ${directionLabels[cell.incoming]}`;
  }
  return `rail ${cell.connections.join('-')}`;
}

export function TrackCell({
  cell,
  position,
  size,
  fixed,
  invalid = false,
  cancelable = true,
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
  )}${endpointLabel ? `, ${endpointLabel}` : ''}${fixed ? ', case imposée' : ''}${
    invalid ? ', rail incompatible avec une case voisine' : ''
  }`;
  const railStrokeWidth = Math.min(18, Math.max(8, size * 0.22));
  const railHighlightWidth = Math.max(2, railStrokeWidth * 0.32);
  const uncertaintyFontSize = Math.min(24, Math.max(16, size * 0.34));

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      cancelable={cancelable}
      hitSlop={2}
      onPressIn={(event) =>
        onDragStart?.(
          event.nativeEvent.pageX,
          event.nativeEvent.pageY,
          event.nativeEvent.locationX,
          event.nativeEvent.locationY,
        )
      }
      onPress={onPress}
      onTouchCancel={() => onDragEnd?.(true)}
      onTouchEnd={() => onDragEnd?.(false)}
      onTouchMove={(event) =>
        onDragMove?.(event.nativeEvent.pageX, event.nativeEvent.pageY)
      }
      style={({ pressed }) => [
        styles.cell,
        { width: size, height: size },
        pressed && !fixed ? styles.pressed : undefined,
        fixed ? styles.fixed : undefined,
        invalid ? styles.invalid : undefined,
      ]}
    >
      <Svg height={size} width={size}>
        {cell.kind === 'rail' || cell.kind === 'placeholder' ? (
          <>
            <Path
              d={
                cell.kind === 'rail'
                  ? railPath(size, cell.connections)
                  : railStubPath(size, cell.incoming)
              }
              fill="none"
              stroke={theme.gameHud.rail}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={railStrokeWidth}
            />
            <Path
              d={
                cell.kind === 'rail'
                  ? railPath(size, cell.connections)
                  : railStubPath(size, cell.incoming)
              }
              fill="none"
              stroke={theme.gameHud.railShine}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={railHighlightWidth}
            />
          </>
        ) : null}
        {cell.kind === 'empty' ? (
          <>
            <Path
              d={`M ${size * 0.35} ${size * 0.35} L ${size * 0.65} ${
                size * 0.65
              }`}
              stroke={theme.gameHud.muted}
              strokeWidth={Math.max(2, size * 0.035)}
            />
            <Path
              d={`M ${size * 0.65} ${size * 0.35} L ${size * 0.35} ${
                size * 0.65
              }`}
              stroke={theme.gameHud.muted}
              strokeWidth={Math.max(2, size * 0.035)}
            />
          </>
        ) : null}
        {endpoint ? (
          <Circle
            cx={endpointSide ? points[endpointSide](size).split(',')[0] : size / 2}
            cy={endpointSide ? points[endpointSide](size).split(',')[1] : size / 2}
            fill={endpoint === 'entry' ? theme.gameHud.green : theme.gameHud.coral}
            r={Math.min(12, Math.max(6, size * 0.14))}
            stroke={theme.gameHud.panel}
            strokeWidth={2}
          />
        ) : null}
      </Svg>
      {cell.kind === 'uncertain' || cell.kind === 'placeholder' ? (
        <View pointerEvents="none" style={styles.uncertainOverlay}>
          <Text
            style={[
              styles.uncertainMark,
              { fontSize: uncertaintyFontSize, lineHeight: uncertaintyFontSize * 1.1 },
            ]}
          >
            ?
          </Text>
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
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.gridLine,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    overflow: 'visible',
  },
  pressed: {
    backgroundColor: theme.gameHud.activeSoft,
  },
  fixed: {
    backgroundColor: theme.gameHud.fixed,
  },
  invalid: {
    backgroundColor: theme.colors.dangerHighlight,
  },
  fixedMark: {
    color: theme.gameHud.tealDark,
    fontSize: 20,
    lineHeight: 16,
    position: 'absolute',
    right: 3,
    top: 0,
  },
  uncertainMark: {
    color: theme.gameHud.coral,
    fontSize: 26,
    fontWeight: '700',
  },
  uncertainOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endpointLabel: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.outline,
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
    color: theme.gameHud.panel,
    fontSize: 10,
    fontWeight: '800',
  },
});
