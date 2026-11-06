import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  AppStateStatus,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { AppLanguage, t, translateStorageError } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { GameLogo, MenuButton, MenuTile } from '../components/GameMenu';
import { RailStage, SkyBackdrop } from '../components/HomeScene';
import { useReduceMotion } from '../components/menuMotion';
import { SettingsDialog } from '../components/SettingsDialog';
import { CAMPAIGN_PUZZLE_IDS } from '../content/campaign';
import { getEquippedLook } from '../content/cosmetics';
import { InkStamp } from '../components/InkStamp';
import { DateStamp } from '../components/TicketArt';
import { TicketButton } from '../components/TicketButton';
import { getDailySelectionForDate } from '../content/daily';
import { parseFreePuzzleId } from '../content/freePlay';
import { getHellPuzzleId, hellLevelSize } from '../content/hell';
import { HellMenuButton } from '../components/HellTheme';
import { getWeeklyProfile, getWeeklySelection } from '../content/weekly';
import { formatDailyTime } from '../game/dailyProgress';
import { daysLeftInWeek, getWeekNumber } from '../game/weekly';
import { useProgress } from '../state/ProgressProvider';
import { describeGrounds } from './FreePlayScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

function useCurrentDailySelection() {
  const [selection, setSelection] = useState(() => getDailySelectionForDate(new Date()));

  useEffect(() => {
    let midnightTimer: ReturnType<typeof setTimeout> | undefined;

    const refresh = () => {
      setSelection(getDailySelectionForDate(new Date()));
    };
    const scheduleMidnightRefresh = () => {
      if (midnightTimer) {
        clearTimeout(midnightTimer);
      }
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 0, 50);
      midnightTimer = setTimeout(() => {
        refresh();
        scheduleMidnightRefresh();
      }, Math.max(1000, nextMidnight.getTime() - now.getTime()));
    };
    const onAppStateChange = (status: AppStateStatus) => {
      if (status === 'active') {
        refresh();
        scheduleMidnightRefresh();
      }
    };

    const subscription = AppState.addEventListener('change', onAppStateChange);
    refresh();
    scheduleMidnightRefresh();
    return () => {
      subscription.remove();
      if (midnightTimer) {
        clearTimeout(midnightTimer);
      }
    };
  }, []);

  return selection;
}

function getDailyStatus(
  dailyDone: boolean,
  hasDraft: boolean,
  language: AppLanguage,
): string {
  if (dailyDone) {
    return t(language, 'completed');
  }
  return hasDraft ? t(language, 'inProgress') : t(language, 'toPlay');
}

function formatDailyDate(dateKey: string, language: AppLanguage): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  try {
    return new Date(year, month - 1, day).toLocaleDateString(
      language === 'fr' ? 'fr-CA' : 'en-CA',
      { day: 'numeric', month: 'long' },
    );
  } catch {
    return dateKey;
  }
}

export function HomeScreen({ navigation }: Props) {
  const c = useColors();
  const styles = useStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const daily = useCurrentDailySelection();
  const reduceMotion = useReduceMotion();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const [stageHeight, setStageHeight] = useState(220);
  const [showSettings, setShowSettings] = useState(false);
  const currentDailyBestTime = progress.progress.dailyBestTimes[daily.date];
  const dailyDone =
    progress.isDailyCompleted(daily.date) && currentDailyBestTime !== undefined;
  const dailyDraft = progress.getDailyDraft(daily.date, daily.puzzleId);
  const completedCampaignCount = CAMPAIGN_PUZZLE_IDS.filter((id) =>
    progress.isCampaignCompleted(id),
  ).length;
  const dailyStatus = getDailyStatus(dailyDone, Boolean(dailyDraft), language);
  const campaignProgress = t(language, 'campaignStopsProgress', {
    completed: completedCampaignCount,
    total: CAMPAIGN_PUZZLE_IDS.length,
  });
  // The weekly challenge follows the daily date, so it turns over with it on Monday.
  const weekly = getWeeklySelection(daily.date);
  const weeklyProfile = getWeeklyProfile(weekly.week);
  const weeklyBestTime = progress.progress.weeklyBestTimes[weekly.week];
  const weeklyDraft = progress.getWeeklyDraft(weekly.week, weekly.puzzleId);
  const weeklyStatus = getDailyStatus(weeklyBestTime !== undefined, Boolean(weeklyDraft), language);
  const weeklyDaysLeft = daysLeftInWeek(daily.date);
  const weeklyDaysLeftLabel =
    weeklyDaysLeft === 1
      ? t(language, 'weeklyLastDay')
      : t(language, 'weeklyDaysLeft', { count: weeklyDaysLeft });
  const weeklyDetail =
    weeklyBestTime !== undefined
      ? t(language, 'weeklyTime', { time: formatDailyTime(weeklyBestTime) })
      : weeklyDaysLeftLabel;
  const freeDraftPuzzle = progress.progress.freeDraft
    ? parseFreePuzzleId(progress.progress.freeDraft.puzzleId)
    : undefined;
  const freeSolvedCount = Object.values(progress.progress.freeSolves).reduce(
    (sum, count) => sum + count,
    0,
  );
  const hellNextLevel = Math.min(9999, progress.progress.hellCleared + 1);
  const tutorialOpenedRef = useRef(false);
  const animated = !reduceMotion && !showSettings;

  // New players start with the tutorial; it marks itself as seen once opened.
  useEffect(() => {
    if (
      progress.isLoading ||
      progress.progress.tutorialSeen ||
      tutorialOpenedRef.current
    ) {
      return;
    }
    tutorialOpenedRef.current = true;
    navigation.navigate('Tutorial');
  }, [navigation, progress.isLoading, progress.progress.tutorialSeen]);
  // The window can measure 0 wide on the first web render; a negative SVG size is invalid.
  const compact = windowHeight < 900;
  const logoWidth = Math.max(
    0,
    Math.min(windowWidth - 48, 340, windowHeight * (compact ? 0.26 : 0.36)),
  );

  return (
    <View style={styles.root}>
      <SkyBackdrop animated={animated} height={windowHeight} width={windowWidth} />

      <SafeAreaView edges={['top']} style={styles.header}>
        <GameLogo
          animated={!reduceMotion}
          subtitle={t(language, 'homeTitle')}
          width={logoWidth}
        />
      </SafeAreaView>

      <SafeAreaView edges={['top']} pointerEvents="box-none" style={styles.trophyBar}>
        <Pressable
          accessibilityLabel={t(language, 'leaderboardOpen')}
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => navigation.navigate('Leaderboard')}
          style={({ pressed }) => [
            styles.trophy,
            pressed ? styles.trophyPressed : undefined,
          ]}
        >
          <Svg height={26} viewBox="0 0 26 26" width={26}>
            <Path
              d="M7 3 H19 V10 C19 14 16.5 16.5 13 16.5 C9.5 16.5 7 14 7 10 Z M7 5 H3.5 C3.5 9 5 11 7.6 11.6 M19 5 H22.5 C22.5 9 21 11 18.4 11.6 M13 16.5 V20 M8.5 23 H17.5 L16.5 20 H9.5 Z"
              fill="#F4B400"
              stroke={c.outline}
              strokeLinejoin="round"
              strokeWidth={2}
            />
          </Svg>
        </Pressable>
      </SafeAreaView>

      <View
        onLayout={(event) => setStageHeight(event.nativeEvent.layout.height)}
        style={[styles.stage, compact ? styles.stageCompact : undefined]}
      >
        <RailStage
          animated={animated}
          height={stageHeight}
          look={getEquippedLook(progress.progress)}
          width={windowWidth}
        />
      </View>

      <SafeAreaView edges={['bottom']} style={styles.ground}>
        {/* Short phones tighten the menu so the ticket row leaves room for the rail scene. */}
        <View style={[styles.menu, compact ? styles.menuCompact : undefined]}>
          <MenuButton
            accessibilityHint={campaignProgress}
            accessibilityLabel={t(language, 'playCampaign')}
            disabled={progress.isLoading}
            edge={c.campaignEdge}
            face={c.campaignFace}
            icon="campaign"
            onPress={() => navigation.navigate('Campaign')}
            pulse={animated}
            size="large"
            subtitle={campaignProgress}
            title={t(language, 'campaign')}
          />

          <MenuButton
            accessibilityHint={dailyStatus}
            accessibilityLabel={t(language, 'dailyPuzzle')}
            badge={{
              color: dailyDone
                ? c.statusDone
                : dailyDraft
                  ? c.statusDraft
                  : c.statusTodo,
              label: dailyStatus,
            }}
            disabled={progress.isLoading}
            edge={c.dailyEdge}
            face={c.dailyFace}
            icon="daily"
            onPress={() => {
              if (dailyDone) {
                navigation.navigate('DailySummary', {
                  date: daily.date,
                  puzzleId: daily.puzzleId,
                  durationMs: currentDailyBestTime,
                });
                return;
              }

              navigation.navigate('Game', {
                mode: 'daily',
                puzzleId: daily.puzzleId,
                date: daily.date,
              });
            }}
            subtitle={formatDailyDate(daily.date, language)}
            title={t(language, 'dailyPuzzle')}
          />

          <View style={styles.tickets}>
            <TicketButton
              accessibilityHint={`${t(language, 'weeklyWeekLabel', {
                week: getWeekNumber(weekly.week),
              })} · ${weeklyStatus} · ${weeklyDetail}`}
              accessibilityLabel={t(language, 'weeklyChallenge')}
              detail={weeklyDetail}
              detailColor={
                weeklyBestTime !== undefined
                  ? c.statusDone
                  : weeklyDraft
                    ? c.statusDraft
                    : c.statusTodo
              }
              disabled={progress.isLoading}
              eyebrow={t(language, 'weeklyTicketEyebrow', {
                size: `${weeklyProfile.size}×${weeklyProfile.size}`,
                status: weeklyStatus.toUpperCase(),
              })}
              onPress={() =>
                navigation.navigate('Game', {
                  mode: 'weekly',
                  puzzleId: weekly.puzzleId,
                  date: weekly.week,
                })
              }
              stub={
                // The week's stamp, inked once the challenge is beaten.
                weeklyBestTime !== undefined ? (
                  <DateStamp color={c.statusDone} size="small" style={styles.stampTilt}>
                    <Text style={[styles.stampText, { color: c.statusDone }]}>
                      {getWeekNumber(weekly.week)}
                    </Text>
                  </DateStamp>
                ) : (
                  <InkStamp color={c.outline} faint style={styles.stampTilt} width={32}>
                    <Text style={styles.stampFaintText}>{getWeekNumber(weekly.week)}</Text>
                  </InkStamp>
                )
              }
              title={t(language, 'weeklyTicketTitle')}
            />
            <TicketButton
              accessibilityHint={t(language, 'freePlayTagline')}
              accessibilityLabel={t(language, 'freePlayTitle')}
              detail={
                freeDraftPuzzle
                  ? describeGrounds(freeDraftPuzzle.terrains, language)
                  : t(language, 'freePlayTagline')
              }
              detailColor={freeDraftPuzzle ? c.statusDraft : undefined}
              disabled={progress.isLoading}
              eyebrow={
                freeDraftPuzzle
                  ? t(language, 'freePlayResumeEyebrow', {
                      size: `${freeDraftPuzzle.size}×${freeDraftPuzzle.size}`,
                    })
                  : t(language, 'freePlayTicketEyebrow')
              }
              onPress={() => navigation.navigate('FreePlay')}
              stub={
                // One stamp for every trip made, the count inked in it.
                freeSolvedCount > 0 ? (
                  <DateStamp color={c.campaignEdge} size="small" style={styles.stampTilt}>
                    <Text
                      adjustsFontSizeToFit
                      numberOfLines={1}
                      style={[styles.stampText, { color: c.campaignEdge }]}
                    >
                      {freeSolvedCount > 999 ? '999+' : freeSolvedCount}
                    </Text>
                  </DateStamp>
                ) : (
                  <InkStamp color={c.outline} faint style={styles.stampTilt} width={32}>
                    <Text style={styles.stampFaintText}>∞</Text>
                  </InkStamp>
                )
              }
              title={t(language, 'freePlayTicketTitle')}
            />
          </View>

          <HellMenuButton
            accessibilityHint={t(language, 'hellTagline')}
            accessibilityLabel={t(language, 'hellTitle')}
            animated={animated}
            compact={compact}
            disabled={progress.isLoading}
            onPress={() =>
              navigation.navigate('Game', {
                mode: 'hell',
                puzzleId: getHellPuzzleId(hellNextLevel),
              })
            }
            subtitle={t(language, 'hellButtonSubtitle', {
              level: hellNextLevel,
              size: `${hellLevelSize(hellNextLevel)}×${hellLevelSize(hellNextLevel)}`,
            })}
            title={t(language, 'hellTitle')}
          />

          <View style={styles.tiles}>
            <MenuTile
              accessibilityHint={t(language, 'archiveSubtitle')}
              edge={c.dailyEdge}
              face={c.surface}
              icon="archive"
              label={t(language, 'archiveTitle')}
              onPress={() => navigation.navigate('DailyArchive')}
            />
            <MenuTile
              accessibilityHint={t(language, 'shopSubtitle')}
              accessibilityLabel={t(language, 'shopTitle')}
              edge={c.campaignEdge}
              face={c.surface}
              icon="shop"
              label={t(language, 'shopTitle')}
              onPress={() => navigation.navigate('Shop')}
            />
            <MenuTile
              accessibilityHint={t(language, 'statsSubtitle')}
              accessibilityLabel={t(language, 'statsTitle')}
              edge={c.statusDone}
              face={c.surface}
              icon="stats"
              label={t(language, 'statsTile')}
              onPress={() => navigation.navigate('Stats')}
            />
            <MenuTile
              accessibilityHint={t(language, 'homeSettingsDescription')}
              accessibilityLabel={t(language, 'settings')}
              edge={c.settingsEdge}
              face={c.surface}
              icon="settings"
              label={t(language, 'settingsTile')}
              onPress={() => setShowSettings(true)}
            />
          </View>

          {progress.storageError ? (
            <Text style={styles.storageWarning}>
              {translateStorageError(progress.storageError, language)}
            </Text>
          ) : null}
        </View>
      </SafeAreaView>

      <SettingsDialog
        onClose={() => setShowSettings(false)}
        onReplayTutorial={() => {
          setShowSettings(false);
          navigation.navigate('Tutorial');
        }}
        visible={showSettings}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    backgroundColor: c.skyMid,
    flex: 1,
    overflow: 'hidden',
  },
  header: {
    alignItems: 'center',
    paddingTop: 14,
    zIndex: 2,
  },
  trophy: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 24,
    borderWidth: 3,
    height: 46,
    justifyContent: 'center',
    marginLeft: 14,
    marginTop: 10,
    width: 46,
  },
  trophyBar: {
    left: 0,
    position: 'absolute',
    top: 0,
    zIndex: 2,
  },
  trophyPressed: {
    transform: [{ scale: 0.94 }],
  },
  stage: {
    flex: 1,
    minHeight: 150,
  },
  // Short phones give the rail scene less room so the whole menu still fits.
  stageCompact: {
    minHeight: 80,
  },
  ground: {
    backgroundColor: c.grass,
    borderTopColor: c.grassDark,
    borderTopWidth: 4,
  },
  menu: {
    alignSelf: 'center',
    gap: 14,
    maxWidth: 460,
    paddingBottom: 18,
    paddingHorizontal: 20,
    paddingTop: 20,
    width: '100%',
  },
  menuCompact: {
    gap: 10,
    paddingBottom: 12,
    paddingTop: 14,
  },
  tiles: {
    flexDirection: 'row',
    gap: 8,
  },
  tickets: {
    flexDirection: 'row',
    gap: 8,
  },
  stampTilt: {
    transform: [{ rotate: '-10deg' }],
  },
  stampText: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  stampFaintText: {
    color: c.outline,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    opacity: 0.4,
  },
  storageWarning: {
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2,
    color: c.trainRedDark,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
}));
