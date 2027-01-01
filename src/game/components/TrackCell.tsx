import { memo } from 'react';
import {
  GestureResponderEvent,
  Platform,
  PointerEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { fonts } from '../../app/fonts';
import {
  AppLanguage,
  DEFAULT_LANGUAGE,
  TranslationKey,
  t,
} from '../../app/locale';
import { makeStyles, useColors } from '../../app/ThemeProvider';
import { sameCell } from '../rules';
import { RailLivery } from '../../content/cosmetics';
import { RailArtwork, railShapeFromConnections } from './RailArtwork';
import {
  BridgeArtwork,
  IceGround,
  ObstacleArtwork,
  StationClock,
  StationGround,
} from './TerrainArtwork';
import { CellState, Direction, Position, Terrain } from '../types';

const IS_WEB = Platform.OS === 'web';

type WebCellElement = {
  getBoundingClientRect: () => { left: number; top: number };
  setPointerCapture?: (pointerId: number) => void;
};

// Stops the browser from claiming the gesture to scroll or zoom, which
// would cancel the drag halfway through.
const webCellStyle = { touchAction: 'none', userSelect: 'none' } as object;

type TrackCellProps = {
  cell: CellState;
  position: Position;
  size: number;
  fixed: boolean;
  invalid?: boolean;
  cancelable?: boolean;
  endpoint?: 'entry' | 'exit';
  /** Special ground under the cell: tree, station, ice or bridge. */
  terrain?: Terrain;
  language?: AppLanguage;
  /** Handed back to the callbacks, so one stable handler can serve every cell. */
  index?: number;
  railLivery?: RailLivery;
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

const TERRAIN_KEYS: Record<Terrain, TranslationKey> = {
  obstacle: 'terrainObstacle',
  station: 'terrainStation',
  ice: 'terrainIce',
  bridge: 'terrainBridge',
};

const CONNECTION_KEYS: Record<Direction, TranslationKey> = {
  north: 'connectionNorth',
  east: 'connectionEast',
  south: 'connectionSouth',
  west: 'connectionWest',
};

function cellDescription(cell: CellState, language: AppLanguage): string {
  if (cell.kind === 'crossing') {
    return t(language, 'cellBridge');
  }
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
  terrain,
  language = DEFAULT_LANGUAGE,
  index = 0,
  railLivery,
  onPress,
  onDragStart,
  onDragMove,
  onDragEnd,
}: TrackCellProps) {
  const c = useColors();
  const styles = useStyles();
  const endpointLabel = endpoint
    ? endpoint === 'entry'
      ? t(language, 'entry')
      : t(language, 'exit')
    : '';
  // Trees and bridges are fixed too, but their own name already says so.
  const imposedRail = fixed && terrain !== 'obstacle' && terrain !== 'bridge';
  const isTree = terrain === 'obstacle';
  const description = isTree ? '' : `, ${cellDescription(cell, language)}`;
  const terrainLabel = terrain && terrain !== 'bridge' ? `, ${t(language, TERRAIN_KEYS[terrain])}` : '';
  const label = `${t(language, 'rowLabel', { row: position.row + 1 })}, ${t(
    language,
    'columnLabel',
    { column: position.column + 1 },
  )}${description}${terrainLabel}${endpointLabel ? `, ${endpointLabel}` : ''}${
    imposedRail ? `, ${t(language, 'fixedCell')}` : ''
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
      {...(IS_WEB
        ? {
            // In a browser, touch events never fire for a mouse and the
            // web Pressable delays onPressIn, so the drag follows pointer
            // events instead, captured by the cell where it began.
            onPointerDown: (event: PointerEvent) => {
              const target = event.currentTarget as unknown as WebCellElement;
              target.setPointerCapture?.(event.nativeEvent.pointerId);
              const bounds = target.getBoundingClientRect();
              onDragStart?.(
                index,
                event.nativeEvent.pageX,
                event.nativeEvent.pageY,
                event.nativeEvent.clientX - bounds.left,
                event.nativeEvent.clientY - bounds.top,
              );
            },
            onPointerMove: (event: PointerEvent) =>
              onDragMove?.(event.nativeEvent.pageX, event.nativeEvent.pageY),
            onPointerUp: () => onDragEnd?.(false),
            onPointerCancel: () => onDragEnd?.(true),
          }
        : {
            onPressIn: (event: GestureResponderEvent) =>
              onDragStart?.(
                index,
                event.nativeEvent.pageX,
                event.nativeEvent.pageY,
                event.nativeEvent.locationX,
                event.nativeEvent.locationY,
              ),
            onTouchCancel: () => onDragEnd?.(true),
            onTouchEnd: () => onDragEnd?.(false),
            onTouchMove: (event: GestureResponderEvent) =>
              onDragMove?.(event.nativeEvent.pageX, event.nativeEvent.pageY),
          })}
      onPress={() => onPress(index)}
      style={({ pressed }) => [
        styles.cell,
        IS_WEB ? webCellStyle : undefined,
        { width: size, height: size },
        pressed && !fixed ? styles.pressed : undefined,
        imposedRail ? styles.fixed : undefined,
        invalid ? styles.invalid : undefined,
      ]}
    >
      <Svg height={size} viewBox="0 0 100 100" width={size}>
        {terrain === 'station' ? <StationGround /> : null}
        {terrain === 'ice' ? <IceGround /> : null}
        {cell.kind === 'crossing' ? (
          <BridgeArtwork livery={railLivery} />
        ) : cell.kind === 'rail' ? (
          <RailArtwork
            livery={railLivery}
            shape={railShapeFromConnections(cell.connections)}
          />
        ) : cell.kind === 'placeholder' ? (
          <RailArtwork incoming={cell.incoming} livery={railLivery} />
        ) : cell.kind === 'uncertain' ? (
          <RailArtwork livery={railLivery} unknown />
        ) : null}
        {isTree ? (
          <ObstacleArtwork variant={position.row + position.column} />
        ) : cell.kind === 'empty' ? (
          <>
            <Path
              d="M 35 35 L 65 65"
              stroke={c.boardCross}
              strokeWidth={overlayStrokeWidth}
            />
            <Path
              d="M 65 35 L 35 65"
              stroke={c.boardCross}
              strokeWidth={overlayStrokeWidth}
            />
          </>
        ) : null}
        {terrain === 'station' ? <StationClock /> : null}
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
      {imposedRail && !endpoint ? <Text style={styles.fixedMark}>•</Text> : null}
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
    previous.terrain === next.terrain &&
    previous.language === next.language &&
    previous.index === next.index &&
    previous.railLivery === next.railLivery &&
    previous.onPress === next.onPress &&
    previous.onDragStart === next.onDragStart &&
    previous.onDragMove === next.onDragMove &&
    previous.onDragEnd === next.onDragEnd
  );
}

/** Redraws only when its own cell changes, not on every board update. */
export const TrackCell = memo(TrackCellView, samePropsAs);

const useStyles = makeStyles((c) => ({
  cell: {
    alignItems: 'center',
    backgroundColor: c.boardCell,
    borderColor: c.boardGrid,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    overflow: 'visible',
  },
  pressed: {
    backgroundColor: c.boardPressed,
  },
  fixed: {
    backgroundColor: c.boardFixed,
  },
  invalid: {
    backgroundColor: c.boardInvalid,
  },
  fixedMark: {
    color: c.accentText,
    fontSize: 20,
    lineHeight: 16,
    position: 'absolute',
    right: 3,
    top: 0,
  },
  uncertainMark: {
    color: c.accentText,
    fontFamily: fonts.bold,
    fontSize: 26,
  },
  uncertainOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
