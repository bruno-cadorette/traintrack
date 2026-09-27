import { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { useColors } from '../../app/ThemeProvider';
import { RailLivery } from '../../content/cosmetics';
import { RailArtwork } from './RailArtwork';

/*
 * Special ground, drawn in the 100 × 100 box of a board cell. Grounds go
 * under the rails, and props (the station clock) over them, so a laid track
 * never hides what the cell is.
 */

const OUTLINE_WIDTH = 3.5;

/** A tree standing where no track can go; `variant` alternates pine and oak. */
export function ObstacleArtwork({ variant }: { variant: number }) {
  const c = useColors();
  const leafLight = '#6CC66A';
  return (
    <G>
      <Ellipse cx={50} cy={86} fill={c.terrainShadow} rx={28} ry={7} />
      <Rect
        fill={c.treeTrunk}
        height={18}
        rx={2}
        stroke={c.outline}
        strokeWidth={OUTLINE_WIDTH}
        width={12}
        x={44}
        y={68}
      />
      {variant % 2 === 0 ? (
        <G stroke={c.outline} strokeLinejoin="round" strokeWidth={OUTLINE_WIDTH}>
          <Path d="M50 32 L78 72 H22 Z" fill={c.treeLeaf} />
          <Path d="M50 20 L72 52 H28 Z" fill={c.treeLeaf} />
          <Path d="M50 9 L65 34 H35 Z" fill={c.treeLeaf} />
          <Path d="M50 32 L34 55 L40 55 Z M50 20 L38 38 L43 38 Z" fill={leafLight} stroke="none" />
        </G>
      ) : (
        <G>
          {/* Outlines first, then the leaves, so the crown reads as one shape. */}
          <Circle cx={50} cy={36} fill={c.outline} r={24 + OUTLINE_WIDTH} />
          <Circle cx={33} cy={52} fill={c.outline} r={16 + OUTLINE_WIDTH} />
          <Circle cx={67} cy={52} fill={c.outline} r={16 + OUTLINE_WIDTH} />
          <Circle cx={50} cy={36} fill={c.treeLeaf} r={24} />
          <Circle cx={33} cy={52} fill={c.treeLeaf} r={16} />
          <Circle cx={67} cy={52} fill={c.treeLeaf} r={16} />
          <Circle cx={42} cy={28} fill={leafLight} r={8} />
          <Circle cx={29} cy={49} fill={leafLight} r={5} />
        </G>
      )}
    </G>
  );
}

/** A platform the train must stop at: paved ground edged by a safety line. */
export function StationGround() {
  const c = useColors();
  return (
    <G>
      <Rect fill={c.boardStation} height={100} width={100} x={0} y={0} />
      <Rect
        fill="none"
        height={86}
        rx={10}
        stroke={c.boardStationLine}
        strokeDasharray="10 7"
        strokeWidth={4}
        width={86}
        x={7}
        y={7}
      />
    </G>
  );
}

/** The platform clock, hung in the corner so any track shape leaves it visible. */
export function StationClock() {
  const c = useColors();
  return (
    <G>
      <Circle cx={20} cy={20} fill={c.outline} r={17} />
      <Circle cx={20} cy={20} fill={c.white} r={13.5} />
      <Circle cx={20} cy={20} fill="none" r={10} stroke={c.trainRed} strokeWidth={2.2} />
      <Path
        d="M20 13 V20 L25 23"
        fill="none"
        stroke={c.outline}
        strokeLinecap="round"
        strokeWidth={2.6}
      />
    </G>
  );
}

/** Ice: the train slides straight across, so a track laid here cannot turn. */
export function IceGround() {
  const c = useColors();
  return (
    <G>
      <Rect fill={c.boardIce} height={100} width={100} x={0} y={0} />
      <Path
        d="M58 14 L52 30 L62 38 L55 52 M62 38 L74 42"
        fill="none"
        stroke={c.boardIceCrack}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.2}
      />
      <G stroke={c.boardIceGlint} strokeLinecap="round">
        <Path d="M10 30 L30 10" strokeWidth={5} />
        <Path d="M12 44 L22 34" strokeWidth={3.5} />
        <Path d="M70 90 L90 70" strokeWidth={5} />
      </G>
    </G>
  );
}

/**
 * A bridge: one track runs under the deck, the other over it, so the route
 * crosses itself here, once each way.
 */
export function BridgeArtwork({ livery }: { livery?: RailLivery }) {
  const c = useColors();
  return (
    <G>
      <RailArtwork livery={livery} shape="vertical" />
      {/* The deck's shadow falls on the lower track, just past the south wall. */}
      <Rect fill={c.terrainShadow} height={12} width={100} x={0} y={88} />
      <Rect fill={c.terrainShadow} height={5} width={100} x={0} y={88} />
      <Rect fill={c.bridgeDeck} height={76} width={100} x={0} y={12} />
      <RailArtwork livery={livery} shape="horizontal" />
      <G stroke={c.outline} strokeWidth={OUTLINE_WIDTH}>
        <Rect fill={c.bridgeStone} height={11} rx={2} width={106} x={-3} y={4} />
        <Rect fill={c.bridgeStone} height={11} rx={2} width={106} x={-3} y={85} />
      </G>
      <Path
        d="M20 6.5 V13 M45 6.5 V13 M70 6.5 V13 M95 6.5 V13 M8 87.5 V94 M33 87.5 V94 M58 87.5 V94 M83 87.5 V94"
        stroke={c.outline}
        strokeOpacity={0.35}
        strokeWidth={2}
      />
    </G>
  );
}
