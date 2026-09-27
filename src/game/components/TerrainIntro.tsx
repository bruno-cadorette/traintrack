import { Modal, Text, View } from 'react-native';
import Svg, { G, Rect } from 'react-native-svg';

import { AppLanguage, t, TranslationKey } from '../../app/locale';
import { makeStyles, useColors } from '../../app/ThemeProvider';
import { useDialogStyles } from '../../components/dialogStyles';
import { ChunkyCard, GameButton } from '../../components/GameMenu';
import { RailLivery } from '../../content/cosmetics';
import { RailShape, Terrain } from '../types';
import { RailArtwork } from './RailArtwork';
import {
  BridgeArtwork,
  IceGround,
  ObstacleArtwork,
  StationClock,
  StationGround,
} from './TerrainArtwork';

export const TERRAIN_TEXT: Record<Terrain, { title: TranslationKey; body: TranslationKey }> = {
  obstacle: { title: 'terrainObstacleTitle', body: 'terrainObstacleBody' },
  station: { title: 'terrainStationTitle', body: 'terrainStationBody' },
  ice: { title: 'terrainIceTitle', body: 'terrainIceBody' },
  bridge: { title: 'terrainBridgeTitle', body: 'terrainBridgeBody' },
};

type PreviewCell = { rail?: RailShape; ground?: Terrain };

/** A few cells of real board showing the ground at work, row by row. */
const PREVIEWS: Record<Terrain, (PreviewCell | null)[][]> = {
  obstacle: [
    [{ rail: 'south-west' }, { ground: 'obstacle' }, { rail: 'east-south' }],
    [{ rail: 'north-east' }, { rail: 'horizontal' }, { rail: 'west-north' }],
  ],
  station: [
    [{ rail: 'horizontal' }, { rail: 'south-west' }, null],
    [null, { rail: 'vertical', ground: 'station' }, null],
    [null, { rail: 'north-east' }, { rail: 'horizontal' }],
  ],
  ice: [
    [{ rail: 'horizontal' }, { rail: 'horizontal', ground: 'ice' }, { rail: 'horizontal' }],
    [null, { ground: 'ice' }, null],
  ],
  bridge: [
    [null, { rail: 'vertical' }, null],
    [{ rail: 'horizontal' }, { ground: 'bridge' }, { rail: 'horizontal' }],
    [null, { rail: 'vertical' }, null],
  ],
};

export function TerrainPreview({
  livery,
  size = 64,
  terrain,
}: {
  livery?: RailLivery;
  size?: number;
  terrain: Terrain;
}) {
  const c = useColors();
  const rows = PREVIEWS[terrain];
  const columns = rows[0]?.length ?? 0;
  return (
    <Svg
      height={size * rows.length}
      viewBox={`-4 -4 ${columns * 100 + 8} ${rows.length * 100 + 8}`}
      width={size * columns}
    >
      <Rect
        fill={c.boardCell}
        height={rows.length * 100 + 4}
        rx={10}
        stroke={c.outline}
        strokeWidth={5}
        width={columns * 100 + 4}
        x={-2}
        y={-2}
      />
      {rows.map((row, rowIndex) =>
        row.map((cell, columnIndex) => (
          <G
            key={`${rowIndex}-${columnIndex}`}
            transform={`translate(${columnIndex * 100} ${rowIndex * 100})`}
          >
            <Rect fill="none" height={100} stroke={c.boardGrid} strokeWidth={1.5} width={100} />
            {cell?.ground === 'station' ? <StationGround /> : null}
            {cell?.ground === 'ice' ? <IceGround /> : null}
            {cell?.ground === 'obstacle' ? <ObstacleArtwork variant={0} /> : null}
            {cell?.ground === 'bridge' ? <BridgeArtwork livery={livery} /> : null}
            {cell?.rail ? <RailArtwork livery={livery} shape={cell.rail} /> : null}
            {cell?.ground === 'station' ? <StationClock /> : null}
          </G>
        )),
      )}
    </Svg>
  );
}

/** Shown the first time a board uses a ground the player has not met yet. */
export function TerrainIntroDialog({
  accentColor,
  language,
  livery,
  onClose,
  terrain,
}: {
  accentColor: string;
  language: AppLanguage;
  livery?: RailLivery;
  onClose: () => void;
  terrain: Terrain | null;
}) {
  const dialogStyles = useDialogStyles();
  const styles = useStyles();
  return (
    <Modal
      accessibilityViewIsModal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible={terrain !== null}
    >
      <View style={dialogStyles.modalBackdrop}>
        {terrain ? (
          <ChunkyCard style={dialogStyles.compactDialog}>
            <View style={dialogStyles.header}>
              <View style={[dialogStyles.ribbon, { backgroundColor: accentColor }]}>
                <Text style={dialogStyles.ribbonText}>{t(language, 'terrainIntroEyebrow')}</Text>
              </View>
              <Text style={dialogStyles.title}>{t(language, TERRAIN_TEXT[terrain].title)}</Text>
            </View>
            <View style={styles.preview}>
              <TerrainPreview livery={livery} size={70} terrain={terrain} />
            </View>
            <Text style={dialogStyles.text}>{t(language, TERRAIN_TEXT[terrain].body)}</Text>
            <GameButton label={t(language, 'terrainIntroStart')} onPress={onClose} />
          </ChunkyCard>
        ) : null}
      </View>
    </Modal>
  );
}

const useStyles = makeStyles(() => ({
  preview: {
    alignItems: 'center',
    paddingVertical: 4,
  },
}));
