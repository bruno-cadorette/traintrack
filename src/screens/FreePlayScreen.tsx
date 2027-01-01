import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fonts } from '../app/fonts';
import { AppLanguage, t, TranslationKey } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { InkStamp } from '../components/InkStamp';
import { ScreenHeader, useScreenStyles } from '../components/Screen';
import { TICKET_INK } from '../components/TicketArt';
import { TicketButton } from '../components/TicketButton';
import { GameButton, Surface } from '../components/ui';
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
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={sizeLabel(size)}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        styles.size,
        selected ? styles.sizeSelected : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={[styles.sizeText, selected ? styles.sizeTextSelected : undefined]}
      >
        {sizeLabel(size)}
      </Text>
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
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={t(language, GROUND_SHORT_NAMES[terrain])}
      accessibilityRole="switch"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        styles.ground,
        checked ? styles.groundChecked : undefined,
        disabled ? styles.disabled : undefined,
        pressed ? styles.pressed : undefined,
      ]}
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
    </Pressable>
  );
}

export function FreePlayScreen({ navigation }: Props) {
  const c = useColors();
  const styles = useStyles();
  const screenStyles = useScreenStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const livery = getEquippedLook(progress.progress).rail;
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
    <View style={screenStyles.root}>
      <ScreenHeader
        backLabel={t(language, 'backToMenu')}
        onBack={() => navigation.goBack()}
        title={t(language, 'freePlayTitle')}
      />

      <ScrollView contentContainerStyle={screenStyles.content}>
        <SafeAreaView edges={['bottom']} style={screenStyles.column}>
          {draft && draftPuzzle ? (
            <View style={styles.resume}>
              <TicketButton
                accessibilityLabel={t(language, 'freePlayResume')}
                detail={describeGrounds(draftPuzzle.terrains, language)}
                detailColor={TICKET_INK.draft}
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

          <Surface radius={theme.radius.lg} raised style={screenStyles.panel}>
            <Text style={screenStyles.sectionTitle}>{t(language, 'freePlaySizeTitle')}</Text>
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

            <Text style={[screenStyles.sectionTitle, styles.nextSection]}>{t(language, 'freePlayGroundTitle')}</Text>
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
          </Surface>

          <GameButton
            label={t(language, 'freePlayStart')}
            onPress={() =>
              navigation.navigate('Game', { mode: 'free', puzzleId: newFreePuzzleId(settings) })
            }
          />

          <Text style={screenStyles.note}>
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
  resume: {
    flexDirection: 'row',
  },
  nextSection: {
    marginTop: 8,
  },
  choice: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.borderStrong,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.45,
  },
  sizes: {
    flexDirection: 'row',
    gap: 6,
  },
  size: {
    height: 42,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  sizeSelected: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  sizeText: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
  },
  sizeTextSelected: {
    color: c.white,
  },
  grounds: {
    flexDirection: 'row',
    gap: 8,
  },
  ground: {
    gap: 4,
    paddingBottom: 8,
    paddingHorizontal: 4,
    paddingTop: 10,
  },
  groundChecked: {
    backgroundColor: c.primarySoft,
    borderColor: c.primary,
  },
  groundPreview: {
    alignItems: 'center',
    height: 50,
    justifyContent: 'center',
  },
  groundPreviewOff: {
    opacity: 0.55,
  },
  groundLabel: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  groundNote: {
    color: c.text,
    fontFamily: fonts.medium,
    fontSize: 11,
    marginTop: -3,
  },
  choiceSummary: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 15,
    textAlign: 'center',
  },
  stampTilt: {
    transform: [{ rotate: '-10deg' }],
  },
  stampText: {
    color: c.outline,
    fontFamily: fonts.semibold,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    opacity: 0.55,
  },
}));
