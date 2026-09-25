import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import {
  AppLanguage,
  DEFAULT_LANGUAGE,
  TranslationKey,
  t,
} from '../../app/locale';
import { theme } from '../../app/theme';
import { sameCell } from '../rules';
import { RailArtwork, railShapeFromConnections } from './RailArtwork';
import { CellState, Direction, Position } from '../types';

export const CELL_COLORS = {
  background: '#FFFDF6',
  gridLine: '#E6DCC4',
  pressed: '#E2EEFF',
  fixed: '#FFE9A8',
  invalid: '#FFC7C2',
  rail: '#7D8A99',
  railShine: '#EEF2F6',
  cross: '#8A98A8',
  mark: theme.menu.campaignEdge,
} as const;

type TrackCellProps = {
  cell: CellState;
  position: Position;
  size: number;
  fixed: boolean;
  invalid?: boolean;
  cancelable?: boolean;
  endpoint?: 'entry' | 'exit';
  language?: AppLanguage;
  /** Handed back to the callbacks, so one stable handler can serve every cell. */
  index?: number;
  onPress: (index: number) => void;
  onDragStart?: (
    index: number,
    pageX: number,
    pageY: number,
    locationX: number,
    locationY: number,
  ) => void;
  onDragMove?: (pageX: number, pageY: number) => void;
  onDragEnd?: (cancelled: boolean) => void;
};

const DIRECTION_KEYS: Record<Direction, TranslationKey> = {
  north: 'directionNorth',
  east: 'directionEast',
  south: 'directionSouth',
  west: 'directionWest',
};

const CONNECTION_KEYS: Record<Direction, TranslationKey> = {
  north: 'connectionNorth',
  east: 'connectionEast',
  south: 'connectionSouth',
  west: 'connectionWest',
};

function cellDescription(cell: CellState, language: AppLanguage): string {
  if (cell.kind === 'empty') {
    return t(language, 'cellEmpty');
  }
  if (cell.kind === 'unknown') {
    return t(language, 'cellUnknown');
  }
  if (cell.kind === 'uncertain') {
    return t(language, 'cellUncertain');
  }
  if (cell.kind === 'placeholder') {
    return t(language, 'cellPlaceholder', {
      direction: t(language, DIRECTION_KEYS[cell.incoming]),
    });
  }
  return t(language, 'cellRail', {
    connections: cell.connections
      .map((direction) => t(language, CONNECTION_KEYS[direction]))
      .join('-'),
  });
}

function TrackCellView({
  cell,
  position,
  size,
  fixed,
  invalid = false,
  cancelable = true,
  endpoint,
  language = DEFAULT_LANGUAGE,
  index = 0,
  onPress,
  onDragStart,
  onDragMove,
  onDragEnd,
}: TrackCellProps) {
  const endpointLabel = endpoint
    ? endpoint === 'entry'
      ? t(language, 'entry')
      : t(language, 'exit')
    : '';
  const label = `${t(language, 'rowLabel', { row: position.row + 1 })}, ${t(
    language,
    'columnLabel',
    { column: position.column + 1 },
  )}, ${cellDescription(cell, language)}${endpointLabel ? `, ${endpointLabel}` : ''}${
    fixed ? `, ${t(language, 'fixedCell')}` : ''
  }${
    invalid ? `, ${t(language, 'invalidRail')}` : ''
  }`;
  const overlayStrokeWidth = (Math.max(2, size * 0.035) / size) * 100;
  // Sized with the cell so the mark always fits between the crossing's rails.
  const uncertaintyFontSize = size * 0.3;

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      cancelable={cancelable}
      hitSlop={2}
      onPressIn={(event) =>
        onDragStart?.(
          index,
          event.nativeEvent.pageX,
          event.nativeEvent.pageY,
          event.nativeEvent.locationX,
          event.nativeEvent.locationY,
        )
      }
      onPress={() => onPress(index)}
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
            highlightColor={CELL_COLORS.railShine}
            railColor={CELL_COLORS.rail}
            shape={railShapeFromConnections(cell.connections)}
          />
        ) : cell.kind === 'placeholder' ? (
          <RailArtwork
            highlightColor={CELL_COLORS.railShine}
            incoming={cell.incoming}
            railColor={CELL_COLORS.rail}
          />
        ) : cell.kind === 'uncertain' ? (
          <RailArtwork
            highlightColor={CELL_COLORS.railShine}
            railColor={CELL_COLORS.rail}
            unknown
          />
        ) : null}
        {cell.kind === 'empty' ? (
          <>
            <Path
              d="M 35 35 L 65 65"
              stroke={CELL_COLORS.cross}
              strokeWidth={overlayStrokeWidth}
            />
            <Path
              d="M 65 35 L 35 65"
              stroke={CELL_COLORS.cross}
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

/** The reducer clones every cell on each move, so cells and positions compare by value. */
function samePropsAs(previous: TrackCellProps, next: TrackCellProps): boolean {
  return (
    sameCell(previous.cell, next.cell) &&
    previous.position.row === next.position.row &&
    previous.position.column === next.position.column &&
    previous.size === next.size &&
    previous.fixed === next.fixed &&
    previous.invalid === next.invalid &&
    previous.cancelable === next.cancelable &&
    previous.endpoint === next.endpoint &&
    previous.language === next.language &&
    previous.index === next.index &&
    previous.onPress === next.onPress &&
    previous.onDragStart === next.onDragStart &&
    previous.onDragMove === next.onDragMove &&
    previous.onDragEnd === next.onDragEnd
  );
}

/** Redraws only when its own cell changes, not on every board update. */
export const TrackCell = memo(TrackCellView, samePropsAs);

const styles = StyleSheet.create({
  cell: {
    alignItems: 'center',
    backgroundColor: CELL_COLORS.background,
    borderColor: CELL_COLORS.gridLine,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    overflow: 'visible',
  },
  pressed: {
    backgroundColor: CELL_COLORS.pressed,
  },
  fixed: {
    backgroundColor: CELL_COLORS.fixed,
  },
  invalid: {
    backgroundColor: CELL_COLORS.invalid,
  },
  fixedMark: {
    color: CELL_COLORS.mark,
    fontSize: 20,
    lineHeight: 16,
    position: 'absolute',
    right: 3,
    top: 0,
  },
  uncertainMark: {
    color: CELL_COLORS.mark,
    fontSize: 26,
    fontWeight: '900',
  },
  uncertainOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
