import { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RootStackParamList } from '../app/navigation';
import { AppLanguage, t, translateStorageError } from '../app/locale';
import { theme } from '../app/theme';
import { TrainIllustration } from '../components/TrainIllustration';
import { CAMPAIGN_PUZZLE_IDS } from '../content/campaign';
import { getPuzzleById } from '../content/puzzles';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'Campaign'>;

type CampaignLevelState = 'completed' | 'inProgress' | 'ready';

function statusLabel(
  completed: boolean,
  inProgress: boolean,
  language: AppLanguage,
): { label: string; color: string; state: CampaignLevelState } {
  if (completed) {
    return {
      label: t(language, 'levelStatusCompleted'),
      color: theme.arcade.green,
      state: 'completed',
    };
  }
  if (inProgress) {
    return {
      label: t(language, 'levelStatusInProgress'),
      color: theme.arcade.gold,
      state: 'inProgress',
    };
  }
  return {
    label: t(language, 'levelStatusReady'),
    color: theme.arcade.muted,
    state: 'ready',
  };
}

function localizedDifficulty(difficulty: string, language: AppLanguage): string {
  if (difficulty === 'Facile') {
    return t(language, 'easy');
  }
  if (difficulty === 'Moyen') {
    return t(language, 'medium');
  }
  if (difficulty === 'Difficile') {
    return t(language, 'hard');
  }
  return difficulty;
}

function difficultyColor(difficulty: string): string {
  if (difficulty === 'Facile') {
    return theme.arcade.cyan;
  }
  if (difficulty === 'Moyen') {
    return theme.arcade.gold;
  }
  return theme.arcade.coral;
}

export function CampaignScreen({ navigation }: Props) {
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const completedCount = CAMPAIGN_PUZZLE_IDS.filter((id) =>
    progress.isCampaignCompleted(id),
  ).length;
  const completion = CAMPAIGN_PUZZLE_IDS.length
    ? (completedCount / CAMPAIGN_PUZZLE_IDS.length) * 100
    : 0;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityLabel={t(language, 'backToMenu')}
          accessibilityRole="button"
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <Text style={styles.backArrow}>‹</Text>
          <Text style={styles.backText}>{t(language, 'back')}</Text>
        </Pressable>

        <View style={styles.headerCard}>
          <View style={styles.headerTitleRow}>
            <View style={styles.headerTitleCopy}>
              <Text style={styles.eyebrow}>{t(language, 'campaign')}</Text>
              <Text style={styles.title}>{t(language, 'chooseLevel')}</Text>
            </View>
            <View style={styles.totalLevelsBadge}>
              <Text style={styles.totalLevelsNumber}>{CAMPAIGN_PUZZLE_IDS.length}</Text>
              <Text style={styles.totalLevelsLabel}>{t(language, 'campaignLevelCount')}</Text>
            </View>
          </View>
          <Text style={styles.subtitle}>{t(language, 'campaignMapIntro')}</Text>
          <View style={styles.headerProgressRow}>
            <View style={styles.headerProgressCopy}>
              <Text style={styles.routeLabel}>{t(language, 'campaignProgressLabel')}</Text>
              <Text style={styles.routeCount}>
                {t(language, 'campaignStopsProgress', {
                  completed: completedCount,
                  total: CAMPAIGN_PUZZLE_IDS.length,
                })}
              </Text>
            </View>
            <TrainIllustration arcade height={76} width={132} />
          </View>
          <View style={styles.globalProgressTrack}>
            <View style={[styles.globalProgressFill, { width: `${completion}%` }]} />
          </View>
        </View>

        <View style={styles.difficultyLegend}>
          <Text style={styles.legendTitle}>{t(language, 'campaignDifficultyLegend')}</Text>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.arcade.cyan }]} />
            <Text style={styles.legendText}>{t(language, 'easy')}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.arcade.gold }]} />
            <Text style={styles.legendText}>{t(language, 'medium')}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.arcade.coral }]} />
            <Text style={styles.legendText}>{t(language, 'hard')}</Text>
          </View>
        </View>

        {Array.from(
          { length: Math.ceil(CAMPAIGN_PUZZLE_IDS.length / 10) },
          (_, chapterIndex) => {
            const chapterLevels = CAMPAIGN_PUZZLE_IDS.slice(
              chapterIndex * 10,
              chapterIndex * 10 + 10,
            ).flatMap((id, offset) => {
              const puzzle = getPuzzleById(id);
              return puzzle
                ? [{ id, level: chapterIndex * 10 + offset + 1, puzzle }]
                : [];
            });
            const chapterCompleted = chapterLevels.filter(({ id }) =>
              progress.isCampaignCompleted(id),
            ).length;
            const chapterCompletion = chapterLevels.length
              ? (chapterCompleted / chapterLevels.length) * 100
              : 0;
            const rows = [chapterLevels.slice(0, 5), chapterLevels.slice(5, 10)];

            return (
              <View key={chapterIndex} style={styles.chapterPanel}>
                <View style={styles.chapterHeader}>
                  <View style={styles.chapterToken}>
                    <Text style={styles.chapterTokenText}>
                      {String(chapterIndex + 1).padStart(2, '0')}
                    </Text>
                  </View>
                  <View style={styles.chapterCopy}>
                    <Text style={styles.chapterTitle}>
                      {t(language, 'campaignSectorTitle', {
                        sector: String(chapterIndex + 1).padStart(2, '0'),
                      })}
                    </Text>
                    <Text style={styles.chapterCaption}>{t(language, 'campaignRouteLabel')}</Text>
                  </View>
                  <Text style={styles.chapterProgress}>
                    {t(language, 'campaignSectorProgress', {
                      completed: chapterCompleted,
                      total: chapterLevels.length,
                    })}
                  </Text>
                </View>
                <View style={styles.chapterProgressTrack}>
                  <View
                    style={[styles.chapterProgressFill, { width: `${chapterCompletion}%` }]}
                  />
                </View>
                <View style={styles.stationMap}>
                  <View pointerEvents="none" style={styles.mapTurnTrack} />
                  {rows.map((row, rowIndex) => {
                    const orderedRow = rowIndex === 0 ? row : [...row].reverse();
                    return (
                      <View key={rowIndex} style={styles.stationMapRow}>
                        <View pointerEvents="none" style={styles.mapTrack}>
                          <View style={styles.mapRailTop} />
                          <View style={styles.mapRailBottom} />
                          <View style={styles.mapSleepers}>
                            {Array.from({ length: 9 }, (_, index) => (
                              <View key={index} style={styles.mapSleeper} />
                            ))}
                          </View>
                        </View>
                        {orderedRow.map(({ id, level, puzzle }) => {
                          const completed = progress.isCampaignCompleted(id);
                          const inProgress = Boolean(progress.getCampaignDraft(id));
                          const status = statusLabel(completed, inProgress, language);
                          const levelDifficulty = puzzle.difficulty ?? 'Difficile';
                          const color = difficultyColor(levelDifficulty);

                          return (
                            <Pressable
                              accessibilityHint={localizedDifficulty(
                                levelDifficulty,
                                language,
                              )}
                              accessibilityLabel={t(language, 'levelAccessibility', {
                                level,
                                rows: puzzle.rows,
                                columns: puzzle.columns,
                                status: status.label,
                              })}
                              accessibilityRole="button"
                              key={id}
                              onPress={() =>
                                navigation.navigate('Game', {
                                  mode: 'campaign',
                                  puzzleId: id,
                                })
                              }
                              style={({ pressed }) => [
                                styles.stationTapArea,
                                pressed ? styles.stationPressed : undefined,
                              ]}
                            >
                              <View
                                style={[
                                  styles.stationCore,
                                  status.state === 'completed'
                                    ? styles.stationCleared
                                    : status.state === 'inProgress'
                                      ? styles.stationCurrent
                                      : undefined,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.stationNumber,
                                    status.state === 'completed'
                                      ? styles.stationNumberLight
                                      : status.state === 'inProgress'
                                        ? styles.stationNumberDark
                                        : undefined,
                                  ]}
                                >
                                  {String(level).padStart(2, '0')}
                                </Text>
                              </View>
                              <View style={styles.stationMeta}>
                                <Text style={styles.stationSize}>
                                  {puzzle.rows}×{puzzle.columns}
                                </Text>
                                <View
                                  style={[
                                    styles.stationDifficultyDot,
                                    { backgroundColor: color },
                                  ]}
                                />
                                <View
                                  style={[
                                    styles.stationStatusDot,
                                    { backgroundColor: status.color },
                                  ]}
                                />
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          },
        )}
        {progress.storageError ? (
          <Text style={styles.storageWarning}>
            {translateStorageError(progress.storageError, language)}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: theme.arcade.canvas,
    flex: 1,
  },
  content: {
    alignSelf: 'center',
    gap: 12,
    maxWidth: 540,
    padding: theme.spacing.md,
    paddingBottom: 28,
    width: '100%',
  },
  backButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: theme.arcade.panel,
    borderColor: theme.arcade.border,
    borderRadius: 7,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 10,
  },
  backArrow: {
    color: theme.arcade.cyan,
    fontSize: 25,
    fontWeight: '900',
    lineHeight: 27,
  },
  backText: {
    color: theme.arcade.ink,
    fontSize: 11,
    fontWeight: '900',
  },
  headerCard: {
    backgroundColor: theme.arcade.panel,
    borderBottomColor: theme.arcade.cyan,
    borderBottomWidth: 4,
    borderColor: theme.arcade.border,
    borderRadius: 12,
    borderWidth: 1,
    gap: 9,
    overflow: 'hidden',
    padding: 14,
  },
  headerTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  headerTitleCopy: {
    flex: 1,
    gap: 4,
  },
  eyebrow: {
    color: theme.arcade.cyan,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  title: {
    color: theme.arcade.ink,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  totalLevelsBadge: {
    alignItems: 'center',
    backgroundColor: theme.arcade.gold,
    borderColor: theme.arcade.ink,
    borderRadius: 8,
    borderWidth: 2,
    height: 58,
    justifyContent: 'center',
    width: 62,
  },
  totalLevelsNumber: {
    color: theme.arcade.ink,
    fontSize: 22,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    lineHeight: 24,
  },
  totalLevelsLabel: {
    color: theme.arcade.ink,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  subtitle: {
    color: theme.arcade.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  headerProgressRow: {
    alignItems: 'center',
    flexDirection: 'row',
    marginTop: 1,
  },
  headerProgressCopy: {
    flex: 1,
    gap: 4,
  },
  routeLabel: {
    color: theme.arcade.cyan,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  routeCount: {
    color: theme.arcade.ink,
    fontSize: 11,
    fontWeight: '800',
  },
  globalProgressTrack: {
    backgroundColor: theme.arcade.canvas,
    borderColor: theme.arcade.border,
    borderRadius: 3,
    borderWidth: 1,
    height: 9,
    justifyContent: 'center',
  },
  globalProgressFill: {
    backgroundColor: theme.arcade.cyan,
    borderRadius: 2,
    height: 5,
    marginLeft: 2,
  },
  difficultyLegend: {
    alignItems: 'center',
    backgroundColor: theme.arcade.panel,
    borderColor: theme.arcade.border,
    borderRadius: 7,
    borderWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    minHeight: 42,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  legendTitle: {
    color: theme.arcade.muted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  legendItem: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  legendDot: {
    borderColor: theme.arcade.ink,
    borderRadius: 3,
    borderWidth: 1,
    height: 7,
    width: 7,
  },
  legendText: {
    color: theme.arcade.ink,
    fontSize: 9,
    fontWeight: '800',
  },
  chapterPanel: {
    backgroundColor: theme.arcade.panel,
    borderBottomColor: theme.arcade.shadow,
    borderBottomWidth: 4,
    borderColor: theme.arcade.border,
    borderRadius: 10,
    borderWidth: 1,
    gap: 10,
    padding: 12,
  },
  chapterHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
  },
  chapterToken: {
    alignItems: 'center',
    backgroundColor: theme.arcade.panelRaised,
    borderColor: theme.arcade.cyan,
    borderRadius: 6,
    borderWidth: 1,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  chapterTokenText: {
    color: theme.arcade.cyan,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  chapterCopy: {
    flex: 1,
    gap: 3,
  },
  chapterTitle: {
    color: theme.arcade.ink,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  chapterCaption: {
    color: theme.arcade.muted,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  chapterProgress: {
    color: theme.arcade.coral,
    fontSize: 8,
    fontWeight: '900',
    textAlign: 'right',
  },
  chapterProgressTrack: {
    backgroundColor: theme.arcade.canvas,
    borderColor: theme.arcade.border,
    borderRadius: 3,
    borderWidth: 1,
    height: 7,
    justifyContent: 'center',
  },
  chapterProgressFill: {
    backgroundColor: theme.arcade.green,
    borderRadius: 2,
    height: 3,
    marginLeft: 1,
  },
  stationMap: {
    gap: 6,
    paddingBottom: 4,
    paddingTop: 4,
    position: 'relative',
  },
  mapTurnTrack: {
    borderColor: theme.arcade.track,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    height: 84,
    position: 'absolute',
    right: '10%',
    top: 25,
    width: 8,
    zIndex: 0,
  },
  stationMapRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    minHeight: 78,
    position: 'relative',
  },
  mapTrack: {
    height: 12,
    left: '10%',
    position: 'absolute',
    right: '10%',
    top: 19,
    zIndex: 0,
  },
  mapRailTop: {
    backgroundColor: theme.arcade.track,
    height: 3,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 1,
  },
  mapRailBottom: {
    backgroundColor: theme.arcade.track,
    height: 3,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 8,
  },
  mapSleepers: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 12,
    justifyContent: 'space-between',
    left: 0,
    position: 'absolute',
    right: 0,
  },
  mapSleeper: {
    backgroundColor: theme.arcade.trackGlow,
    borderRadius: 1,
    height: 11,
    opacity: 0.8,
    width: 3,
  },
  stationTapArea: {
    alignItems: 'center',
    flex: 1,
    minHeight: 78,
    zIndex: 1,
  },
  stationPressed: {
    opacity: 0.75,
    transform: [{ translateY: 2 }],
  },
  stationCore: {
    alignItems: 'center',
    backgroundColor: theme.arcade.panelRaised,
    borderColor: theme.arcade.border,
    borderBottomColor: theme.arcade.shadow,
    borderBottomWidth: 4,
    borderRadius: 12,
    borderWidth: 2,
    height: 43,
    justifyContent: 'center',
    width: 43,
  },
  stationCleared: {
    backgroundColor: theme.arcade.green,
  },
  stationCurrent: {
    backgroundColor: theme.arcade.gold,
  },
  stationNumber: {
    color: theme.arcade.ink,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  stationNumberDark: {
    color: theme.arcade.ink,
  },
  stationNumberLight: {
    color: theme.arcade.panel,
  },
  stationMeta: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    marginTop: 4,
  },
  stationSize: {
    color: theme.arcade.muted,
    fontSize: 8,
    fontVariant: ['tabular-nums'],
    fontWeight: '800',
  },
  stationDifficultyDot: {
    borderColor: theme.arcade.ink,
    borderRadius: 3,
    borderWidth: 1,
    height: 6,
    width: 6,
  },
  stationStatusDot: {
    borderColor: theme.arcade.ink,
    borderRadius: 3,
    borderWidth: 1,
    height: 6,
    width: 6,
  },
  storageWarning: {
    color: theme.arcade.coral,
    fontSize: theme.text.small,
  },
});
