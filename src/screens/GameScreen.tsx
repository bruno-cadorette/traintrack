import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { RootStackParamList } from '../app/navigation';
import { AppLanguage, t, translateStorageError } from '../app/locale';
import { DailyShare, shareDailyResult } from '../app/shareDaily';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { useScreenActivity } from '../app/useScreenActivity';
import { theme } from '../app/theme';
import { showAlert } from '../components/AppAlert';
import { ZONE_NAME_KEYS, ZONE_THEMES } from '../components/CampaignMap';
import { useDialogStyles } from '../components/dialogStyles';
import { dailySceneryIndex, GameBackdrop } from '../components/GameBackdrop';
import { ChunkyCard, GameButton } from '../components/GameMenu';
import { SettingsDialog } from '../components/SettingsDialog';
import { ShareTicket } from '../components/ShareTicket';
import { CAMPAIGN_PUZZLE_IDS, getNextCampaignPuzzleId } from '../content/campaign';
import { CAMPAIGN_LEVELS, CAMPAIGN_LEVELS_PER_ZONE, ZONE_TERRAINS } from '../content/campaignLevels';
import { getEquippedLook } from '../content/cosmetics';
import {
  FREE_PLAY_REWARD_MIN_SIZE,
  freePlayScenery,
  isFreeBoardSolved,
  newFreePuzzleId,
  parseFreePuzzleId,
} from '../content/freePlay';
import { getHellPuzzleId, parseHellPuzzleId, TICKETS_PER_HELL } from '../content/hell';
import { HELL_ACCENT, HellBackdrop } from '../components/HellTheme';
import { getHintAction, getMostObviousHint } from '../content/hints';
import { getPuzzleById } from '../content/puzzles';
import {
  getUnlockedZones,
  getZoneIndexForPuzzle,
  isCampaignPuzzleUnlocked,
  ZONE_UNLOCK_THRESHOLD,
} from '../game/campaignProgress';
import { GameToolbox, IconButton } from '../game/components/GameControls';
import { HelpDialog, ResultDialog } from '../game/components/GameDialogs';
import { PuzzleBoard } from '../game/components/PuzzleBoard';
import { TerrainIntroDialog } from '../game/components/TerrainIntro';
import { getLocalDateKey } from '../game/daily';
import { formatDailyTime, getDailyProgressSummary } from '../game/dailyProgress';
import { puzzleTerrains } from '../game/rules';
import { playSound } from '../game/sounds';
import { getCampaignTargetMs } from '../game/stars';
import { GameAction, PuzzleDefinition } from '../game/types';
import { useGame } from '../game/useGame';
import { TICKETS_PER_FREE, TICKETS_PER_WEEKLY } from '../game/wallet';
import { getWeekMonday, getWeekNumber } from '../game/weekly';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'Game'>;

type Board3DProps = Parameters<typeof import('../game/three/Board3D').Board3D>[0];

/** Loaded on first use, so three.js stays out of the way while the 3D board is off. */
function LazyBoard3D(props: Board3DProps) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Board3D } = require('../game/three/Board3D') as typeof import('../game/three/Board3D');
  return <Board3D {...props} />;
}

const NIGHT_ZONE = 4;

function UnknownPuzzle({
  navigation,
  puzzleId,
  language,
}: Props & { puzzleId: string; language: AppLanguage }) {
  const styles = useStyles();
  const dialogStyles = useDialogStyles();
  const { height, width } = useWindowDimensions();
  return (
    <View style={styles.root}>
      <GameBackdrop height={height} width={width} zoneIndex={0} />
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.recoverableState}>
          <ChunkyCard>
            <Text style={dialogStyles.eyebrow}>{t(language, 'unknownPuzzleEyebrow')}</Text>
            <Text style={dialogStyles.title}>{t(language, 'unknownPuzzleTitle')}</Text>
            <Text style={dialogStyles.text}>
              {t(language, 'unknownPuzzleMessage', { id: puzzleId })}
            </Text>
            <GameButton
              label={t(language, 'backToMenu')}
              onPress={() => navigation.popToTop()}
            />
          </ChunkyCard>
        </View>
      </SafeAreaView>
    </View>
  );
}

/** Elapsed time, plus the third star's target time on campaign levels. */
function GameTimer({
  elapsedMs,
  language,
  targetMs,
}: {
  elapsedMs: number;
  language: AppLanguage;
  targetMs: number | null;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View
      accessible
      accessibilityLabel={t(language, 'elapsedTimeAccessibility', {
        time: formatDailyTime(elapsedMs),
      })}
      style={styles.timer}
    >
      <Svg height={18} viewBox="0 0 24 24" width={18}>
        <Circle cx={12} cy={13} fill={c.white} r={9} stroke={c.outline} strokeWidth={2.6} />
        <Path
          d="M12 8.5 V13 L15 15 M9.5 2.5 H14.5"
          fill="none"
          stroke={c.outline}
          strokeLinecap="round"
          strokeWidth={2.6}
        />
      </Svg>
      <Text style={styles.timerLabel}>{t(language, 'time')}</Text>
      <Text style={styles.timerValue}>{formatDailyTime(elapsedMs)}</Text>
      {targetMs !== null ? (
        <Text
          accessibilityLabel={t(language, 'targetTimeAccessibility', {
            time: formatDailyTime(targetMs),
          })}
          style={[styles.timerTarget, elapsedMs > targetMs ? styles.timerTargetMissed : undefined]}
        >
          {`/ ${formatDailyTime(targetMs)}`}
        </Text>
      ) : null}
    </View>
  );
}

function GameContent({
  navigation,
  route,
  puzzle,
}: Props & { puzzle: PuzzleDefinition }) {
  const styles = useStyles();
  const dialogStyles = useDialogStyles();
  const { mode, date } = route.params;
  const game = useGame({ mode, puzzle, ...(date ? { date } : {}) });
  const { getElapsedMs, isReady, sessionId, setActive } = game;
  useScreenActivity(navigation, setActive);
  const preferences = useProgress();
  const { language, reverseDragErases, soundEnabled, vibrationEnabled } =
    preferences.progress.settings;
  const look = getEquippedLook(preferences.progress);
  const [showHelp, setShowHelp] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showResult, setShowResult] = useState(false);
  // The level only counts as finished once the train has run the whole track.
  const [trainArrived, setTrainArrived] = useState(false);
  const terrains = puzzleTerrains(puzzle);
  const unseenTerrain =
    terrains.find((terrain) => !preferences.progress.seenTerrains.includes(terrain)) ?? null;
  const [elapsedMs, setElapsedMs] = useState(0);
  const [solvedElapsedMs, setSolvedElapsedMs] = useState<number | null>(null);
  const dailySummaryNavigationRequestedRef = useRef(false);
  // Zones open when the level loads, to celebrate the one this win unlocks.
  const [initiallyUnlockedZones, setInitiallyUnlockedZones] = useState(() =>
    getUnlockedZones(preferences.progress),
  );
  const isDateMode = mode === 'daily' || mode === 'archive';
  const isWeekly = mode === 'weekly';
  const freePlay = mode === 'free' ? parseFreePuzzleId(puzzle.id) : undefined;
  const hellLevel = mode === 'hell' ? parseHellPuzzleId(puzzle.id) : undefined;
  const showsTime = isDateMode || isWeekly || freePlay !== undefined || hellLevel !== undefined;
  // What was already won before this game: a replay only keeps the better time,
  // and a free board solved again after a restart counts once.
  const readWonBefore = () => ({
    weekly: isWeekly && preferences.progress.weeklyBestTimes[date ?? ''] !== undefined,
    hell: hellLevel !== undefined && hellLevel <= preferences.progress.hellCleared,
    free: isFreeBoardSolved(preferences.progress, puzzle.id),
  });
  const [wonBefore, setWonBefore] = useState(readWonBefore);
  const [freeTripNumber] = useState(
    () =>
      Object.values(preferences.progress.freeSolves).reduce((sum, count) => sum + count, 0) +
      (wonBefore.free ? 0 : 1),
  );
  const targetMs = mode === 'campaign' ? getCampaignTargetMs(puzzle) : null;
  const { height, width } = useWindowDimensions();
  const headerButtonSize = width < 380 ? 42 : 48;
  const headerGap = 6;
  const headerSlotWidth = headerButtonSize * 2 + headerGap;
  const gameContentWidth = Math.min(430, width - 32);

  // The board can be loaded again in place: after an import, or when it was
  // played on another screen meanwhile.
  useEffect(() => {
    setWonBefore(readWonBefore());
    setInitiallyUnlockedZones(getUnlockedZones(preferences.progress));
    setShowResult(false);
    setSolvedElapsedMs(null);
    // Only a new session matters, not each saved move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => {
    if (!isReady || game.analysis.isSolved) {
      return;
    }

    const updateElapsed = () => setElapsedMs(getElapsedMs());
    updateElapsed();
    const interval = setInterval(updateElapsed, 1000);
    return () => clearInterval(interval);
  }, [game.analysis.isSolved, getElapsedMs, isReady, sessionId]);

  useEffect(() => {
    if (!game.analysis.isSolved) {
      dailySummaryNavigationRequestedRef.current = false;
      setTrainArrived(false);
      return;
    }
    if (!trainArrived) {
      return;
    }

    if (mode === 'daily' && date) {
      if (
        game.completionDurationMs === null ||
        dailySummaryNavigationRequestedRef.current
      ) {
        return;
      }
      dailySummaryNavigationRequestedRef.current = true;
      navigation.replace('DailySummary', {
        date,
        puzzleId: puzzle.id,
        durationMs: game.completionDurationMs,
      });
      return;
    }

    const durationMs = game.completionDurationMs ?? getElapsedMs();
    setElapsedMs(durationMs);
    setSolvedElapsedMs(durationMs);
    setShowResult(true);
  }, [
    date,
    game.analysis.isSolved,
    game.completionDurationMs,
    getElapsedMs,
    mode,
    navigation,
    puzzle.id,
    trainArrived,
  ]);

  const send = (action: GameAction) => game.dispatch(action);
  const resultElapsedMs = solvedElapsedMs ?? elapsedMs;
  const nextPuzzleId = mode === 'campaign' ? getNextCampaignPuzzleId(puzzle.id) : undefined;
  const nextUnlocked =
    nextPuzzleId !== undefined && isCampaignPuzzleUnlocked(preferences.progress, nextPuzzleId);
  const levelZone = getZoneIndexForPuzzle(puzzle.id);
  const unlockedZones = getUnlockedZones(preferences.progress);
  const newlyUnlockedZone =
    mode === 'campaign' &&
    levelZone >= 0 &&
    unlockedZones[levelZone + 1] === true &&
    initiallyUnlockedZones[levelZone + 1] !== true
      ? levelZone + 1
      : null;
  const campaignLevel = CAMPAIGN_PUZZLE_IDS.indexOf(puzzle.id) + 1;
  // Campaign levels take the look of their map zone; the daily puzzle's look follows the date.
  // Free boards wear the zone of one of their grounds (the meadow when plain).
  const zoneIndex = isDateMode
    ? dailySceneryIndex(date ?? '')
    : isWeekly
      ? dailySceneryIndex(getWeekMonday(date ?? '') ?? '')
      : freePlay
        ? Math.max(0, ZONE_TERRAINS.indexOf(freePlayScenery(freePlay)))
        : campaignLevel > 0
          ? Math.floor((campaignLevel - 1) / CAMPAIGN_LEVELS_PER_ZONE) % ZONE_THEMES.length
          : 0;
  const zone = ZONE_THEMES[zoneIndex]!;
  const accent = hellLevel !== undefined ? HELL_ACCENT : { face: zone.banner, edge: zone.bannerDark };
  const isFinale = campaignLevel > 0 && CAMPAIGN_LEVELS[campaignLevel - 1]?.finale === true;
  const subtitleLabel =
    mode === 'archive'
      ? t(language, 'archiveTitle')
      : mode === 'daily'
        ? t(language, 'dailyPuzzle')
        : isWeekly
          ? t(language, 'weeklyChallenge')
          : freePlay
            ? t(language, 'freePlayTrip', { count: freeTripNumber })
            : hellLevel !== undefined
              ? t(language, 'hellTitle')
              : isFinale
              ? `${t(language, 'finaleTitle')} · ${t(language, ZONE_NAME_KEYS[zoneIndex]!)}`
              : t(language, ZONE_NAME_KEYS[zoneIndex]!);
  const subtitle = `${puzzle.rows}×${puzzle.columns} · ${subtitleLabel}`;
  const title = isDateMode
    ? date
    : isWeekly
      ? t(language, 'weeklyWeekLabel', { week: getWeekNumber(date ?? '') })
      : freePlay
        ? t(language, 'freePlayTitle')
        : t(language, 'levelTitle', { level: hellLevel ?? campaignLevel });

  const restartPuzzle = () => {
    setShowSettings(false);
    setShowResult(false);
    setSolvedElapsedMs(null);
    setElapsedMs(0);
    // The next win is a replay if this one was already recorded.
    setWonBefore(readWonBefore());
    send({ type: 'restart' });
  };

  // The question about this board goes away with it.
  const dismissQuestionRef = useRef<() => void>(() => undefined);
  useEffect(() => () => dismissQuestionRef.current(), []);
  const confirmRestart = () => {
    dismissQuestionRef.current = showAlert(t(language, 'confirmResetTitle'), t(language, 'confirmResetMessage'), [
      { text: t(language, 'cancel'), style: 'cancel' },
      { text: t(language, 'reset'), style: 'destructive', onPress: restartPuzzle },
    ]);
  };

  const campaignResultMessage = !nextPuzzleId
    ? t(language, 'campaignFinishedResult')
    : nextUnlocked
      ? t(language, 'nextCampaignResult')
      : t(language, 'zoneLockedHint', {
          count: ZONE_UNLOCK_THRESHOLD,
          zone: t(language, ZONE_NAME_KEYS[levelZone]!),
        });
  const freeResultMessage = !freePlay
    ? ''
    : wonBefore.free
      ? t(language, 'freePlayResultRepeat')
      : freePlay.size >= FREE_PLAY_REWARD_MIN_SIZE
        ? t(language, 'freePlayResultTickets', { tickets: TICKETS_PER_FREE })
        : t(language, 'freePlayResultNoTickets', {
            size: `${FREE_PLAY_REWARD_MIN_SIZE}×${FREE_PLAY_REWARD_MIN_SIZE}`,
          });
  const resultMessage =
    mode === 'daily'
      ? t(language, 'dailyResult')
      : mode === 'archive'
        ? t(language, 'archiveResult')
        : isWeekly
          ? wonBefore.weekly
            ? t(language, 'weeklyReplayResult')
            : t(language, 'weeklyResult', { tickets: TICKETS_PER_WEEKLY })
          : freePlay
            ? freeResultMessage
            : hellLevel !== undefined
              ? wonBefore.hell
                ? t(language, 'hellResultRepeat')
                : t(language, 'hellResult', { tickets: TICKETS_PER_HELL })
              : campaignResultMessage;

  // The daily result as shared: the week counts this day as solved even before the save lands.
  const ticketRef = useRef<View>(null);
  const dailyShare: DailyShare | null = (() => {
    if (mode !== 'daily' || !showResult) {
      return null;
    }
    const shareDate = date ?? getLocalDateKey();
    const summary = getDailyProgressSummary(
      { ...preferences.progress.completedDaily, [shareDate]: puzzle.id },
      preferences.progress.dailyBestTimes,
      shareDate,
    );
    return {
      date: shareDate,
      days: summary.days,
      durationMs: resultElapsedMs,
      language,
      streak: summary.currentStreak,
    };
  })();

  const resultPrimaryAction =
    mode === 'campaign' && nextPuzzleId && nextUnlocked
      ? {
          label: t(language, 'nextLevel'),
          onPress: () => {
            setShowResult(false);
            navigation.replace('Game', { mode: 'campaign', puzzleId: nextPuzzleId });
          },
        }
      : mode === 'daily'
        ? {
            label: t(language, 'shareMyTime'),
            onPress: () => {
              if (dailyShare) {
                void shareDailyResult(dailyShare, ticketRef);
              }
            },
          }
        : freePlay
          ? {
              label: t(language, 'freePlayAgain'),
              onPress: () => {
                setShowResult(false);
                navigation.replace('Game', { mode: 'free', puzzleId: newFreePuzzleId(freePlay) });
              },
            }
          : hellLevel !== undefined && hellLevel < 9999
            ? {
                label: t(language, 'hellNextLevel'),
                onPress: () => {
                  setShowResult(false);
                  navigation.replace('Game', {
                    mode: 'hell',
                    puzzleId: getHellPuzzleId(hellLevel + 1),
                  });
                },
              }
            : undefined;

  const backsToMenu = mode === 'daily' || isWeekly || hellLevel !== undefined;
  const resultBackAction = freePlay
    ? {
        label: t(language, 'freePlayChangeSettings'),
        onPress: () => {
          setShowResult(false);
          navigation.popTo('FreePlay');
        },
      }
    : {
        label: t(
          language,
          backsToMenu ? 'backToMenu' : mode === 'archive' ? 'backToArchive' : 'returnToCampaign',
        ),
        onPress: () => {
          setShowResult(false);
          // Going back closes this game: left open under the menu, it would come
          // back later with an old board and save it over a newer one.
          if (backsToMenu) {
            navigation.popToTop();
          } else {
            navigation.popTo(mode === 'archive' ? 'DailyArchive' : 'Campaign');
          }
        },
      };

  const backdrop = (
    <>
      {zoneIndex === NIGHT_ZONE || hellLevel !== undefined ? <StatusBar style="light" /> : null}
      {hellLevel !== undefined ? (
        <HellBackdrop height={height} width={width} />
      ) : (
        <GameBackdrop height={height} width={width} zoneIndex={zoneIndex} />
      )}
    </>
  );

  if (!isReady) {
    return (
      <View style={styles.root}>
        {backdrop}
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.loadingState}>
            <Text style={styles.loadingText}>{t(language, 'loadingGame')}</Text>
          </View>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {backdrop}
      {dailyShare ? <ShareTicket {...dailyShare} grid={puzzle} ref={ticketRef} /> : null}
      <SafeAreaView style={styles.safeArea}>
        <View style={[styles.gameContent, { width: gameContentWidth }]}>
          <View style={styles.gameHeader}>
            <View style={[styles.headerSide, { width: headerSlotWidth }]}>
              <IconButton
                accessibilityLabel={t(language, 'previousScreen')}
                icon="back"
                onPress={() => navigation.goBack()}
                size={headerButtonSize}
              />
            </View>
            <View
              pointerEvents="none"
              style={[styles.headerTitle, { left: headerSlotWidth, right: headerSlotWidth }]}
            >
              <View style={[styles.titleRibbon, { backgroundColor: accent.face }]}>
                <Text numberOfLines={1} adjustsFontSizeToFit style={styles.gameTitle}>
                  {title}
                </Text>
              </View>
              <View style={styles.metadataPill}>
                <Text numberOfLines={1} style={styles.metadataText}>
                  {subtitle}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.headerSide,
                styles.headerActions,
                { gap: headerGap, width: headerSlotWidth },
              ]}
            >
              <IconButton
                accessibilityLabel={t(language, 'help')}
                icon="help"
                onPress={() => setShowHelp(true)}
                size={headerButtonSize}
              />
              <IconButton
                accessibilityLabel={t(language, 'settings')}
                icon="settings"
                onPress={() => setShowSettings(true)}
                size={headerButtonSize}
              />
            </View>
          </View>

          <GameTimer elapsedMs={elapsedMs} language={language} targetMs={targetMs} />

          <View style={styles.boardSection}>
            {preferences.progress.settings.board3d ? (
              <LazyBoard3D
                analysis={game.analysis}
                frame={accent}
                grid={game.state.grid}
                height={Math.max(260, Math.min(gameContentWidth - 16, height - 330))}
                language={language}
                look={look}
                onCellPress={(index) => send({ type: 'paintCell', index })}
                onCluePress={(axis, index) => send({ type: 'fillLine', axis, index })}
                onDragPath={(indices) => send({ type: 'drawPath', indices, reverseErases: reverseDragErases })}
                onFixedRailPress={() => send({ type: 'selectTool', tool: 'rail' })}
                onTrainArrived={() => setTrainArrived(true)}
                puzzle={puzzle}
                selectedTool={game.state.selectedTool}
                reverseDragErases={reverseDragErases}
                soundEnabled={soundEnabled}
                trainRunning={game.analysis.isSolved && !trainArrived}
                vibrationEnabled={vibrationEnabled}
                width={gameContentWidth - 16}
                zoneIndex={zoneIndex}
              />
            ) : (
            <PuzzleBoard
              analysis={game.analysis}
              frame={accent}
              grid={game.state.grid}
              language={language}
              onDragPath={(indices) => send({ type: 'drawPath', indices, reverseErases: reverseDragErases })}
              onCellPress={(index) => send({ type: 'paintCell', index })}
              onCluePress={(axis, index) => send({ type: 'fillLine', axis, index })}
              onFixedRailPress={() => send({ type: 'selectTool', tool: 'rail' })}
              onTrainArrived={() => setTrainArrived(true)}
              puzzle={puzzle}
              look={look}
              trainRunning={game.analysis.isSolved && !trainArrived}
              selectedTool={game.state.selectedTool}
              reverseDragErases={reverseDragErases}
              soundEnabled={soundEnabled}
              vibrationEnabled={vibrationEnabled}
            />
            )}
          </View>

          <GameToolbox
            canRedo={game.canRedo}
            canUndo={game.canUndo}
            language={language}
            onAction={send}
            onHint={() => {
              playSound('hint', soundEnabled);
              game.markHintUsed();
              // No popup: the hint just acts on the board.
              const hint = getMostObviousHint(puzzle, game.state.grid, language);
              const action = getHintAction(puzzle, game.state.grid, hint);
              if (action) {
                send({ type: 'setCell', ...action });
              }
            }}
            selectedTool={game.state.selectedTool}
          />

          {game.hasStorageError ? (
            <Text style={styles.storageWarning}>
              {translateStorageError(game.hasStorageError, language)}
            </Text>
          ) : null}
        </View>

        <TerrainIntroDialog
          accentColor={accent.face}
          language={language}
          livery={look.rail}
          onClose={() => {
            if (unseenTerrain) {
              void preferences.markTerrainSeen(unseenTerrain);
            }
          }}
          terrain={game.analysis.isSolved ? null : unseenTerrain}
        />

        <HelpDialog
          language={language}
          terrains={terrains}
          onClose={() => setShowHelp(false)}
          onReplayTutorial={() => {
            setShowHelp(false);
            navigation.navigate('Tutorial');
          }}
          visible={showHelp}
        />

        <SettingsDialog onClose={() => setShowSettings(false)} visible={showSettings}>
          <View style={dialogStyles.section}>
            <Text style={dialogStyles.sectionText}>{t(language, 'resetLevelDescription')}</Text>
            <GameButton
              label={t(language, 'resetLevel')}
              onPress={confirmRestart}
              variant="danger"
            />
          </View>
        </SettingsDialog>

        <ResultDialog
          accentColor={accent.face}
          campaignResult={game.campaignResult}
          durationMs={resultElapsedMs}
          language={language}
          message={resultMessage}
          onClose={() => setShowResult(false)}
          onReplay={showsTime && !freePlay ? restartPuzzle : undefined}
          primaryAction={resultPrimaryAction}
          secondaryAction={resultBackAction}
          showTime={showsTime}
          unlockedZone={newlyUnlockedZone}
          visible={showResult}
        />
      </SafeAreaView>
    </View>
  );
}

export function GameScreen({ navigation, route }: Props) {
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const puzzle = getPuzzleById(route.params.puzzleId);
  if (!puzzle) {
    return (
      <UnknownPuzzle
        navigation={navigation}
        route={route}
        language={language}
        puzzleId={route.params.puzzleId}
      />
    );
  }
  return <GameContent navigation={navigation} puzzle={puzzle} route={route} />;
}

const useStyles = makeStyles((c) => ({
  root: {
    backgroundColor: c.skyMid,
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  gameContent: {
    alignSelf: 'center',
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: theme.spacing.md,
    paddingTop: theme.spacing.sm,
  },
  gameHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 60,
    justifyContent: 'space-between',
    position: 'relative',
  },
  headerSide: {
    alignItems: 'center',
    height: 60,
    justifyContent: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  headerTitle: {
    alignItems: 'center',
    bottom: 0,
    justifyContent: 'center',
    position: 'absolute',
    top: 0,
  },
  titleRibbon: {
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 3,
    maxWidth: '100%',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  gameTitle: {
    color: c.white,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.5,
    textAlign: 'center',
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  },
  metadataPill: {
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2,
    marginTop: -3,
    maxWidth: '100%',
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  metadataText: {
    color: c.text,
    fontSize: 11,
    fontWeight: '900',
  },
  loadingState: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: theme.spacing.lg,
  },
  loadingText: {
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 14,
    borderWidth: 2.5,
    color: c.text,
    fontSize: 16,
    fontWeight: '900',
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  recoverableState: {
    flex: 1,
    justifyContent: 'center',
    padding: theme.spacing.lg,
  },
  boardSection: {
    marginTop: theme.spacing.sm,
  },
  timer: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 16,
    borderWidth: 2.5,
    flexDirection: 'row',
    gap: 6,
    marginTop: theme.spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 3,
  },
  timerLabel: {
    color: c.text,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    opacity: 0.7,
  },
  timerValue: {
    color: c.text,
    fontSize: 19,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    letterSpacing: 1,
  },
  timerTarget: {
    color: c.text,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    opacity: 0.55,
  },
  timerTargetMissed: {
    color: c.trainRed,
    opacity: 1,
    textDecorationLine: 'line-through',
  },
  storageWarning: {
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2,
    color: c.trainRedDark,
    fontSize: theme.text.small,
    fontWeight: '700',
    lineHeight: 19,
    marginTop: theme.spacing.sm,
    overflow: 'hidden',
    padding: theme.spacing.sm,
  },
}));
