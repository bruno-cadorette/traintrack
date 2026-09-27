import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppLanguage, t, TranslationKey } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { BackButton, ChunkyFrame, GameButton } from '../components/GameMenu';
import { InkStamp } from '../components/InkStamp';
import { TicketButton } from '../components/TicketButton';
import { getEquippedLook, RailLivery } from '../content/cosmetics';
import {
  canHaveTerrain,
  DEFAULT_FREE_PLAY_SETTINGS,
  FREE_PLAY_REWARD_MIN_SIZE,
  FREE_PLAY_SIZES,
  FreePlaySettings,
  newFreePuzzleId,
  normalizeTerrains,
  parseFreePuzzleId,
} from '../content/freePlay';
import { TerrainPreview } from '../game/components/TerrainIntro';
import { Terrain, TERRAINS } from '../game/types';
import { TICKETS_PER_FREE } from '../game/wallet';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'FreePlay'>;

export const GROUND_SHORT_NAMES: Record<Terrain, TranslationKey> = {
  obstacle: 'groundShortObstacle',
  station: 'groundShortStation',
  ice: 'groundShortIce',
  bridge: 'groundShortBridge',
};

/** "Trees + Stations", or "Classic" for a board without special ground. */
export function describeGrounds(terrains: readonly Terrain[], language: AppLanguage): string {
  return terrains.length === 0
    ? t(language, 'freePlayPlain')
    : terrains.map((terrain) => t(language, GROUND_SHORT_NAMES[terrain])).join(' + ');
}

const sizeLabel = (size: number) => `${size}×${size}`;

function SizeChoice({
  onPress,
  selected,
  size,
}: {
  onPress: () => void;
  selected: boolean;
  size: number;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={sizeLabel(size)}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={styles.sizeChoice}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={4}
          edge={selected ? c.campaignEdge : c.settingsEdge}
          face={selected ? c.campaignFace : c.surface}
          pressed={pressed}
          radius={12}
          style={styles.sizeFace}
        >
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[styles.sizeText, selected ? styles.sizeTextSelected : undefined]}
          >
            {sizeLabel(size)}
          </Text>
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

function GroundChoice({
  checked,
  disabled,
  language,
  livery,
  onPress,
  terrain,
}: {
  checked: boolean;
  disabled: boolean;
  language: AppLanguage;
  livery: RailLivery;
  onPress: () => void;
  terrain: Terrain;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={t(language, GROUND_SHORT_NAMES[terrain])}
      accessibilityRole="switch"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.groundChoice, disabled ? styles.disabled : undefined]}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={5}
          edge={checked ? c.campaignEdge : c.settingsEdge}
          face={checked ? c.surfaceGold : c.surface}
          pressed={pressed}
          radius={14}
          style={styles.groundFace}
        >
          <View style={[styles.groundPreview, checked ? undefined : styles.groundPreviewOff]}>
            <TerrainPreview livery={livery} size={16} terrain={terrain} />
          </View>
          <Text adjustsFontSizeToFit numberOfLines={1} style={styles.groundLabel}>
            {t(language, GROUND_SHORT_NAMES[terrain])}
          </Text>
          {disabled ? (
            <Text numberOfLines={1} style={styles.groundNote}>
              {t(language, 'freePlayBridgeMinSize')}
            </Text>
          ) : null}
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

export function FreePlayScreen({ navigation }: Props) {
  const c = useColors();
  const styles = useStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const livery = getEquippedLook(progress.progress).rail;
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(430, width - 32);
  const draft = progress.progress.freeDraft;
  const draftPuzzle = draft ? parseFreePuzzleId(draft.puzzleId) : undefined;
  // The board on the table, or the last one solved, sets the starting choices.
  const [settings, setSettings] = useState<FreePlaySettings>(() => {
    const last = draftPuzzle ?? parseFreePuzzleId(progress.progress.freeLastSolvedId ?? '');
    return last ? { size: last.size, terrains: last.terrains } : DEFAULT_FREE_PLAY_SETTINGS;
  });
  const solvedCount = Object.values(progress.progress.freeSolves).reduce(
    (sum, count) => sum + count,
    0,
  );

  const pickSize = (size: number) =>
    setSettings((current) => ({ size, terrains: normalizeTerrains(size, current.terrains) }));
  const toggleGround = (terrain: Terrain) =>
    setSettings((current) => ({
      size: current.size,
      terrains: current.terrains.includes(terrain)
        ? current.terrains.filter((item) => item !== terrain)
        : normalizeTerrains(current.size, [...current.terrains, terrain]),
    }));

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.hud}>
        <View style={styles.hudRow}>
          <BackButton
            accessibilityLabel={t(language, 'backToMenu')}
            onPress={() => navigation.goBack()}
          />
          <Text accessibilityRole="header" numberOfLines={1} style={styles.hudTitle}>
            {t(language, 'freePlayTitle')}
          </Text>
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.content}>
        <SafeAreaView edges={['bottom']} style={[styles.column, { width: cardWidth }]}>
          {draft && draftPuzzle ? (
            <View style={styles.resume}>
              <TicketButton
                accessibilityLabel={t(language, 'freePlayResume')}
                detail={describeGrounds(draftPuzzle.terrains, language)}
                detailColor={c.statusDraft}
                eyebrow={t(language, 'freePlayResumeEyebrow', { size: sizeLabel(draftPuzzle.size) })}
                onPress={() =>
                  navigation.navigate('Game', { mode: 'free', puzzleId: draft.puzzleId })
                }
                stub={
                  <InkStamp color={c.outline} faint style={styles.stampTilt} width={38}>
                    <Text style={styles.stampText}>{sizeLabel(draftPuzzle.size)}</Text>
                  </InkStamp>
                }
                title={t(language, 'freePlayResumeTitle')}
              />
            </View>
          ) : null}

          <ChunkyFrame
            depth={7}
            edge={c.settingsEdge}
            face={c.settingsFace}
            pressed={false}
            radius={22}
            style={styles.card}
          >
            <Text style={styles.sectionTitle}>{t(language, 'freePlaySizeTitle')}</Text>
            <View style={styles.sizes}>
              {FREE_PLAY_SIZES.map((size) => (
                <SizeChoice
                  key={size}
                  onPress={() => pickSize(size)}
                  selected={settings.size === size}
                  size={size}
                />
              ))}
            </View>

            <Text style={styles.sectionTitle}>{t(language, 'freePlayGroundTitle')}</Text>
            <View style={styles.grounds}>
              {TERRAINS.map((terrain) => (
                <GroundChoice
                  checked={settings.terrains.includes(terrain)}
                  disabled={!canHaveTerrain(settings.size, terrain)}
                  key={terrain}
                  language={language}
                  livery={livery}
                  onPress={() => toggleGround(terrain)}
                  terrain={terrain}
                />
              ))}
            </View>
            <Text style={styles.choiceSummary}>
              {settings.terrains.length === 0
                ? t(language, 'freePlayNoGround')
                : `${sizeLabel(settings.size)} · ${describeGrounds(settings.terrains, language)}`}
            </Text>
          </ChunkyFrame>

          <GameButton
            label={t(language, 'freePlayStart')}
            onPress={() =>
              navigation.navigate('Game', { mode: 'free', puzzleId: newFreePuzzleId(settings) })
            }
          />

          <Text style={styles.note}>
            {solvedCount > 0 ? `${t(language, 'freePlaySolved', { count: solvedCount })} · ` : ''}
            {t(language, 'freePlayRewardNote', {
              size: sizeLabel(FREE_PLAY_REWARD_MIN_SIZE),
              tickets: TICKETS_PER_FREE,
            })}
          </Text>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    backgroundColor: c.skyMid,
    flex: 1,
  },
  hud: {
    backgroundColor: c.campaignFace,
    borderBottomColor: c.outline,
    borderBottomWidth: 3,
    paddingBottom: 12,
    paddingHorizontal: 16,
  },
  hudRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingTop: 8,
  },
  hudTitle: {
    color: c.white,
    flex: 1,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 1,
    textShadowColor: c.outline,
    textShadowOffset: { height: 3, width: 0 },
    textShadowRadius: 0,
  },
  content: {
    alignItems: 'center',
    paddingVertical: 18,
  },
  column: {
    gap: 14,
  },
  resume: {
    flexDirection: 'row',
  },
  card: {
    gap: 10,
    padding: 14,
  },
  sectionTitle: {
    color: c.text,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
    opacity: 0.7,
  },
  sizes: {
    flexDirection: 'row',
    gap: 6,
  },
  sizeChoice: {
    flex: 1,
  },
  sizeFace: {
    alignItems: 'center',
    height: 38,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  sizeText: {
    color: c.text,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  sizeTextSelected: {
    color: c.white,
    textShadowColor: c.outline,
    textShadowOffset: { height: 1.5, width: 0 },
    textShadowRadius: 0,
  },
  grounds: {
    flexDirection: 'row',
    gap: 8,
  },
  groundChoice: {
    flex: 1,
  },
  groundFace: {
    alignItems: 'center',
    gap: 4,
    paddingBottom: 6,
    paddingHorizontal: 4,
    paddingTop: 8,
  },
  groundPreview: {
    alignItems: 'center',
    height: 50,
    justifyContent: 'center',
  },
  groundPreviewOff: {
    opacity: 0.45,
  },
  groundLabel: {
    color: c.text,
    fontSize: 13,
    fontWeight: '900',
  },
  groundNote: {
    color: c.text,
    fontSize: 9,
    fontWeight: '800',
    marginTop: -3,
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.45,
  },
  choiceSummary: {
    color: c.text,
    fontSize: 13,
    fontWeight: '800',
    opacity: 0.8,
    textAlign: 'center',
  },
  stampTilt: {
    transform: [{ rotate: '-10deg' }],
  },
  stampText: {
    color: c.outline,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    opacity: 0.45,
  },
  note: {
    backgroundColor: c.surfaceGlass,
    borderRadius: 12,
    color: c.text,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 8,
    textAlign: 'center',
  },
}));
