import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fonts } from '../app/fonts';
import { formatDay } from '../app/formatDate';
import { AppLanguage, t, translateStorageError } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { useToday } from '../app/useToday';
import { GameLogo, MenuButton, MenuTile } from '../components/GameMenu';
import { RailStage, SHEET_OVERLAP, SkyBackdrop } from '../components/HomeScene';
import { useReduceMotion } from '../components/menuMotion';
import { useScreenStyles } from '../components/Screen';
import { SettingsDialog } from '../components/SettingsDialog';
import { CAMPAIGN_PUZZLE_IDS } from '../content/campaign';
import { getEquippedLook } from '../content/cosmetics';
import { InkStamp } from '../components/InkStamp';
import { DateStamp, TICKET_INK } from '../components/TicketArt';
import { TicketButton } from '../components/TicketButton';
import { IconButton } from '../components/ui';
import { getDailySelectionForDate } from '../content/daily';
import { parseFreePuzzleId } from '../content/freePlay';
import { getHellPuzzleId, hellLevelSize } from '../content/hell';
import { HellMenuButton } from '../components/HellTheme';
import { getWeeklyProfile, getWeeklySelection } from '../content/weekly';
import { formatDailyTime } from '../game/dailyProgress';
import { daysLeftInWeek, getWeekNumber } from '../game/weekly';
import { useProgress } from '../state/ProgressProvider';
import { isUnderWay } from '../storage/progressStorage';
import { describeGrounds } from './FreePlayScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

function getDailyStatus(
  dailyDone: boolean,
  underWay: boolean,
  language: AppLanguage,
): string {
  if (dailyDone) {
    return t(language, 'completed');
  }
  return underWay ? t(language, 'inProgress') : t(language, 'toPlay');
}

export function HomeScreen({ navigation }: Props) {
  const c = useColors();
  const styles = useStyles();
  const screenStyles = useScreenStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const daily = getDailySelectionForDate(useToday());
  const reduceMotion = useReduceMotion();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const [stageHeight, setStageHeight] = useState(220);
  const [showSettings, setShowSettings] = useState(false);
  const currentDailyBestTime = progress.progress.dailyBestTimes[daily.date];
  const dailyDone =
    progress.isDailyCompleted(daily.date) && currentDailyBestTime !== undefined;
  const dailyUnderWay = isUnderWay(progress.getDailyDraft(daily.date, daily.puzzleId));
  const completedCampaignCount = CAMPAIGN_PUZZLE_IDS.filter((id) =>
    progress.isCampaignCompleted(id),
  ).length;
  const dailyStatus = getDailyStatus(dailyDone, dailyUnderWay, language);
  const campaignProgress = t(language, 'campaignStopsProgress', {
    completed: completedCampaignCount,
    total: CAMPAIGN_PUZZLE_IDS.length,
  });
  // The weekly challenge follows the daily date, so it turns over with it on Monday.
  const weekly = getWeeklySelection(daily.date);
  const weeklyProfile = getWeeklyProfile(weekly.week);
  const weeklyBestTime = progress.progress.weeklyBestTimes[weekly.week];
  const weeklyUnderWay = isUnderWay(progress.getWeeklyDraft(weekly.week, weekly.puzzleId));
  const weeklyStatus = getDailyStatus(weeklyBestTime !== undefined, weeklyUnderWay, language);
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
  const compact = windowHeight < 760;

  return (
    <View style={styles.root}>
      <SkyBackdrop animated={animated} height={windowHeight} width={windowWidth} />

      <SafeAreaView edges={['top']} style={styles.header}>
        <GameLogo subtitle={t(language, 'homeTitle')} />
        <IconButton
          accessibilityLabel={t(language, 'leaderboardOpen')}
          icon="trophy"
          onPress={() => navigation.navigate('Leaderboard')}
        />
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

      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        {/* Short phones tighten the menu so that the rail scene keeps some room. */}
        <View style={[styles.menu, compact ? styles.menuCompact : undefined]}>
          <MenuButton
            accessibilityHint={campaignProgress}
            accessibilityLabel={t(language, 'playCampaign')}
            disabled={progress.isLoading}
            icon="campaign"
            onPress={() => navigation.navigate('Campaign')}
            progress={completedCampaignCount / CAMPAIGN_PUZZLE_IDS.length}
            subtitle={campaignProgress}
            title={t(language, 'campaign')}
            variant="primary"
          />

          <MenuButton
            accessibilityHint={dailyStatus}
            accessibilityLabel={t(language, 'dailyPuzzle')}
            badge={{
              label: dailyStatus,
              ...(dailyDone
                ? { color: c.statusDone, tint: c.statusDoneSoft }
                : dailyUnderWay
                  ? { color: c.statusDraft, tint: c.statusDraftSoft }
                  : { color: c.statusTodo, tint: c.statusTodoSoft }),
            }}
            disabled={progress.isLoading}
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
            subtitle={formatDay(daily.date, language)}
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
                  ? TICKET_INK.done
                  : weeklyUnderWay
                    ? TICKET_INK.draft
                    : TICKET_INK.todo
              }
              disabled={progress.isLoading}
              eyebrow={t(language, 'weeklyTicketEyebrow', {
                size: `${weeklyProfile.size}×${weeklyProfile.size}`,
                status: weeklyStatus,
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
                  <DateStamp color={TICKET_INK.done} size="small" style={styles.stampTilt}>
                    <Text style={[styles.stampText, { color: TICKET_INK.done }]}>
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
              detailColor={freeDraftPuzzle ? TICKET_INK.draft : undefined}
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
                  <DateStamp color={TICKET_INK.accent} size="small" style={styles.stampTilt}>
                    <Text
                      adjustsFontSizeToFit
                      numberOfLines={1}
                      style={[styles.stampText, { color: TICKET_INK.accent }]}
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
              icon="archive"
              label={t(language, 'archiveTitle')}
              onPress={() => navigation.navigate('DailyArchive')}
            />
            <MenuTile
              accessibilityHint={t(language, 'shopSubtitle')}
              accessibilityLabel={t(language, 'shopTitle')}
              icon="shop"
              label={t(language, 'shopTitle')}
              onPress={() => navigation.navigate('Shop')}
            />
            <MenuTile
              accessibilityHint={t(language, 'statsSubtitle')}
              accessibilityLabel={t(language, 'statsTitle')}
              icon="stats"
              label={t(language, 'statsTile')}
              onPress={() => navigation.navigate('Stats')}
            />
            <MenuTile
              accessibilityHint={t(language, 'homeSettingsDescription')}
              accessibilityLabel={t(language, 'settings')}
              icon="settings"
              label={t(language, 'settingsTile')}
              onPress={() => setShowSettings(true)}
            />
          </View>

          {progress.storageError ? (
            <Text style={screenStyles.warning}>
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
    backgroundColor: c.canvas,
    flex: 1,
    overflow: 'hidden',
  },
  header: {
    alignItems: 'flex-start',
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    maxWidth: 460,
    paddingHorizontal: 20,
    paddingTop: 18,
    width: '100%',
    zIndex: 2,
  },
  stage: {
    flex: 1,
    minHeight: 150,
  },
  // Short phones give the rail scene less room so the whole menu still fits.
  stageCompact: {
    minHeight: 120,
  },
  sheet: {
    backgroundColor: c.canvas,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    marginTop: -SHEET_OVERLAP,
  },
  menu: {
    alignSelf: 'center',
    gap: 12,
    maxWidth: 460,
    paddingBottom: 12,
    paddingHorizontal: 16,
    paddingTop: 18,
    width: '100%',
  },
  menuCompact: {
    gap: 9,
    paddingBottom: 6,
    paddingTop: 14,
  },
  tiles: {
    flexDirection: 'row',
    gap: 8,
  },
  tickets: {
    flexDirection: 'row',
    gap: 10,
  },
  stampTilt: {
    transform: [{ rotate: '-10deg' }],
  },
  stampText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  stampFaintText: {
    color: c.outline,
    fontFamily: fonts.semibold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
    opacity: 0.55,
  },
}));
