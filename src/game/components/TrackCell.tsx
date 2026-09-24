import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { theme } from '../../app/theme';
import { RailArtwork, railShapeFromConnections } from './RailArtwork';
import { CellState, Direction, Position } from '../types';

type TrackCellProps = {
  cell: CellState;
  position: Position;
  size: number;
  fixed: boolean;
  invalid?: boolean;
  cancelable?: boolean;
  endpoint?: 'entry' | 'exit';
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

const directionLabels: Record<Direction, string> = {
  north: 'le haut',
  east: 'la droite',
  south: 'le bas',
  west: 'la gauche',
};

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
  const overlayStrokeWidth = (Math.max(2, size * 0.035) / size) * 100;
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
      <Svg height={size} viewBox="0 0 100 100" width={size}>
        {cell.kind === 'rail' ? (
          <RailArtwork
            highlightColor={theme.gameHud.railShine}
            railColor={theme.gameHud.rail}
            shape={railShapeFromConnections(cell.connections)}
          />
        ) : cell.kind === 'placeholder' ? (
          <RailArtwork
            highlightColor={theme.gameHud.railShine}
            incoming={cell.incoming}
            railColor={theme.gameHud.rail}
          />
        ) : null}
        {cell.kind === 'empty' ? (
          <>
            <Path
              d="M 35 35 L 65 65"
              stroke={theme.gameHud.muted}
              strokeWidth={overlayStrokeWidth}
            />
            <Path
              d="M 65 35 L 35 65"
              stroke={theme.gameHud.muted}
              strokeWidth={overlayStrokeWidth}
            />
          </>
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
      {fixed && !endpoint ? <Text style={styles.fixedMark}>•</Text> : null}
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
});
