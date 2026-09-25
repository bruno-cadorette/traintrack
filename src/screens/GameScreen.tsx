import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { RootStackParamList } from '../app/navigation';
import {
  AppLanguage,
  DEFAULT_LANGUAGE,
  TranslationKey,
  t,
  translateStorageError,
} from '../app/locale';
import { theme } from '../app/theme';
import { ZONE_NAME_KEYS, ZONE_THEMES } from '../components/CampaignMap';
import { dailySceneryIndex, GameBackdrop } from '../components/GameBackdrop';
import { ChunkyCard, ChunkyFrame, GameButton, Medallion } from '../components/GameMenu';
import { CAMPAIGN_PUZZLE_IDS, getNextCampaignPuzzleId } from '../content/campaign';
import { CAMPAIGN_LEVELS_PER_ZONE } from '../content/campaignLevels';
import { getMostObviousHint } from '../content/hints';
import { getPuzzleById } from '../content/puzzles';
import { PuzzleBoard } from '../game/components/PuzzleBoard';
import { RailArtwork } from '../game/components/RailArtwork';
import { CELL_COLORS } from '../game/components/TrackCell';
import { playSound } from '../game/sounds';
import { GameAction, RailShape } from '../game/types';
import { useGame } from '../game/useGame';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'Game'>;

const c = theme.menu;
const NIGHT_ZONE = 4;

const SHAPE_LABEL_KEYS: Record<RailShape, TranslationKey> = {
  horizontal: 'horizontal',
  vertical: 'vertical',
  'north-east': 'northEast',
  'east-south': 'eastSouth',
  'south-west': 'southWest',
  'west-north': 'westNorth',
};

function formatTimer(durationMs: number): string {
  const totalSeconds = Math.floor(Math.max(0, durationMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const paddedMinutes = String(minutes).padStart(2, '0');
  const paddedSeconds = String(seconds).padStart(2, '0');

  return hours > 0
    ? `${hours}:${paddedMinutes}:${paddedSeconds}`
    : `${paddedMinutes}:${paddedSeconds}`;
}

function formatDuration(
  durationMs: number,
  language: AppLanguage = DEFAULT_LANGUAGE,
): string {
  const totalSeconds = Math.floor(Math.max(0, durationMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (language === 'en') {
    if (hours > 0) {
      return `${hours} hr ${minutes} min ${seconds} sec`;
    }
    return minutes > 0 ? `${minutes} min ${seconds} sec` : `${seconds} sec`;
  }

  if (hours > 0) {
    return `${hours} h ${minutes} min ${seconds} s`;
  }
  return minutes > 0 ? `${minutes} min ${seconds} s` : `${seconds} s`;
}

type HudIconName = 'back' | 'help' | 'settings' | 'undo' | 'redo' | 'hint';

const HUD_ICON_PATHS: Record<Exclude<HudIconName, 'help'>, string> = {
  back: 'M19 12 H5 M12 19 L5 12 L12 5',
  settings:
    'M12 8.5 A3.5 3.5 0 1 0 12 15.5 A3.5 3.5 0 0 0 12 8.5 M12 2.5 V5 M12 19 V21.5 M4.9 4.9 L6.7 6.7 M17.3 17.3 L19.1 19.1 M2.5 12 H5 M19 12 H21.5 M4.9 19.1 L6.7 17.3 M17.3 6.7 L19.1 4.9',
  undo: 'M9 7 L4 12 L9 17 M4 12 H13 A6 6 0 1 1 7.7 18',
  redo: 'M15 7 L20 12 L15 17 M20 12 H11 A6 6 0 1 0 16.3 18',
  hint: 'M9 18 H15 M10 21 H14 M8.3 14.4 A7 7 0 1 1 15.7 14.4 C14.8 15.2 14.5 16.1 14.5 17 H9.5 C9.5 16.1 9.2 15.2 8.3 14.4',
};

function HudIcon({
  name,
  color = c.outline,
  size = 20,
}: {
  name: HudIconName;
  color?: string;
  size?: number;
}) {
  if (name === 'help') {
    return <Text style={[styles.helpGlyph, { color, fontSize: size }]}>{'?'}</Text>;
  }

  return (
    <Svg height={size} viewBox="0 0 24 24" width={size}>
      <Path
        d={HUD_ICON_PATHS[name]}
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.8}
      />
    </Svg>
  );
}

function RailShapeIcon({
  shape,
  selected,
}: {
  shape: RailShape;
  selected: boolean;
}) {
  return (
    <Svg height={26} viewBox="-8 -8 116 116" width={26}>
      <RailArtwork
        highlightColor={selected ? c.dailyFace : CELL_COLORS.railShine}
        railColor={selected ? c.white : CELL_COLORS.rail}
        shape={shape}
      />
    </Svg>
  );
}

function UtilityGlyph({
  color,
  kind,
}: {
  color: string;
  kind: 'uncertain' | 'empty' | 'erase';
}) {
  if (kind === 'uncertain') {
    return <Text style={[styles.utilityMark, { color }]}>?</Text>;
  }

  const path =
    kind === 'empty'
      ? 'M6 6 L18 18 M18 6 L6 18'
      : 'M4 13 L12 5 H19 L21 7 V14 L17 18 H9 Z M10 18 L17 11';

  return (
    <Svg height={24} viewBox="0 0 24 24" width={24}>
      <Path
        d={path}
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.8}
      />
    </Svg>
  );
}

function ToolButton({
  selected,
  onPress,
  icon,
  accessibilityLabel,
  caption,
}: {
  selected: boolean;
  onPress: () => void;
  icon: React.ReactNode;
  accessibilityLabel?: string;
  caption: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? caption}
      onPress={onPress}
      style={styles.toolSlot}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={5}
          edge={selected ? c.dailyEdge : c.settingsEdge}
          face={selected ? c.dailyFace : c.white}
          pressed={pressed}
          radius={14}
          style={styles.toolFace}
        >
          <View style={styles.toolIcon}>{icon}</View>
          <Text
            numberOfLines={1}
            style={[styles.toolCaption, selected ? styles.toolCaptionSelected : undefined]}
          >
            {caption}
          </Text>
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

function IconButton({
  accessibilityLabel,
  icon,
  onPress,
  size = 48,
}: {
  accessibilityLabel: string;
  icon: HudIconName;
  onPress: () => void;
  size?: number;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      hitSlop={4}
      onPress={onPress}
      style={{ width: size }}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={5}
          edge={c.settingsEdge}
          face={c.white}
          pressed={pressed}
          radius={size / 2}
          style={[styles.iconButtonFace, { height: size - 11 }]}
        >
          <HudIcon name={icon} size={size < 44 ? 18 : 20} />
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

function ActionButton({
  label,
  icon,
  onPress,
  disabled = false,
}: {
  label: string;
  icon: 'undo' | 'redo' | 'hint';
  onPress: () => void;
  disabled?: boolean;
}) {
  const isHint = icon === 'hint';
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.toolSlot, disabled ? styles.disabled : undefined]}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={5}
          edge={isHint ? '#C98A00' : c.settingsEdge}
          face={isHint ? c.trainGold : c.white}
          pressed={pressed}
          radius={14}
          style={styles.actionFace}
        >
          <HudIcon name={icon} size={18} />
          <Text numberOfLines={1} style={styles.actionText}>
            {label}
          </Text>
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

function SettingSwitch({
  description,
  enabled,
  label,
  language,
  onToggle,
}: {
  description: string;
  enabled: boolean;
  label: string;
  language: AppLanguage;
  onToggle: () => void;
}) {
  return (
    <View style={[styles.dialogSection, styles.vibrationRow]}>
      <View style={styles.settingsCopy}>
        <Text style={styles.settingsLabel}>{label}</Text>
        <Text style={styles.sectionText}>{description}</Text>
      </View>
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="switch"
        accessibilityState={{ checked: enabled }}
        onPress={onToggle}
        style={styles.vibrationToggle}
      >
        <View
          style={[
            styles.switchTrack,
            enabled ? styles.switchTrackEnabled : undefined,
          ]}
        >
          <View
            style={[
              styles.switchThumb,
              enabled ? styles.switchThumbEnabled : undefined,
            ]}
          />
        </View>
        <Text style={styles.vibrationValue}>
          {t(language, enabled ? 'enabled' : 'disabled')}
        </Text>
      </Pressable>
    </View>
  );
}

function UnknownPuzzle({
  navigation,
  puzzleId,
  language,
}: Props & { puzzleId: string; language: AppLanguage }) {
  const { height, width } = useWindowDimensions();
  return (
    <View style={styles.root}>
      <GameBackdrop height={height} width={width} zoneIndex={0} />
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.recoverableState}>
          <ChunkyCard>
            <Text style={styles.dialogEyebrow}>{t(language, 'unknownPuzzleEyebrow')}</Text>
            <Text style={styles.dialogTitle}>{t(language, 'unknownPuzzleTitle')}</Text>
            <Text style={styles.dialogText}>
              {t(language, 'unknownPuzzleMessage', { id: puzzleId })}
            </Text>
            <GameButton
              label={t(language, 'backToMenu')}
              onPress={() => navigation.navigate('Home')}
            />
          </ChunkyCard>
        </View>
      </SafeAreaView>
    </View>
  );
}

function GameContent({
  navigation,
  route,
  puzzle,
}: Props & { puzzle: NonNullable<ReturnType<typeof getPuzzleById>> }) {
  const { mode, date } = route.params;
  const game = useGame({ mode, puzzle, ...(date ? { date } : {}) });
  const preferences = useProgress();
  const language = preferences.progress.settings.language;
  const vibrationEnabled = preferences.progress.settings.vibrationEnabled;
  const soundEnabled = preferences.progress.settings.soundEnabled;
  const [showHelp, setShowHelp] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showResult, setShowResult] = useState(false);
  // The level only counts as finished once the train has run the whole track.
  const [trainArrived, setTrainArrived] = useState(false);
  const [activeHint, setActiveHint] = useState<ReturnType<typeof getMostObviousHint> | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [solvedElapsedMs, setSolvedElapsedMs] = useState<number | null>(null);
  const dailySummaryNavigationRequestedRef = useRef(false);
  const { height, width } = useWindowDimensions();
  const headerButtonSize = width < 380 ? 42 : 48;
  const headerGap = 6;
  const headerSlotWidth = headerButtonSize * 2 + headerGap;
  const gameContentWidth = Math.min(430, width - 32);

  useEffect(() => {
    if (mode !== 'daily' || !game.isReady || game.analysis.isSolved) {
      return;
    }

    const startedAtMs = game.dailyStartedAtMs ?? Date.now();
    const updateElapsed = () => {
      setElapsedMs(Math.max(0, Date.now() - startedAtMs));
    };
    updateElapsed();
    const interval = setInterval(updateElapsed, 1000);
    return () => clearInterval(interval);
  }, [game.analysis.isSolved, game.dailyStartedAtMs, game.isReady, mode]);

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
        game.dailyCompletionDurationMs === null ||
        dailySummaryNavigationRequestedRef.current
      ) {
        return;
      }
      dailySummaryNavigationRequestedRef.current = true;
      navigation.replace('DailySummary', {
        date,
        puzzleId: puzzle.id,
        durationMs: game.dailyCompletionDurationMs,
      });
      return;
    }

    if (mode === 'daily') {
      const finishedAtMs = Date.now();
      const startedAtMs = game.dailyStartedAtMs ?? finishedAtMs;
      const durationMs =
        game.dailyCompletionDurationMs ??
        Math.max(0, finishedAtMs - startedAtMs);
      setElapsedMs(durationMs);
      setSolvedElapsedMs(durationMs);
    }
    setShowResult(true);
  }, [
    date,
    game.analysis.isSolved,
    game.dailyCompletionDurationMs,
    game.dailyStartedAtMs,
    mode,
    navigation,
    puzzle.id,
    trainArrived,
  ]);

  const send = (action: GameAction) => game.dispatch(action);
  const resultElapsedMs = solvedElapsedMs ?? elapsedMs;
  const formattedResultDuration = formatDuration(resultElapsedMs, language);
  const nextPuzzleId = mode === 'campaign' ? getNextCampaignPuzzleId(puzzle.id) : undefined;
  const campaignLevel = CAMPAIGN_PUZZLE_IDS.indexOf(puzzle.id as (typeof CAMPAIGN_PUZZLE_IDS)[number]) + 1;
  // Campaign levels take the look of their map zone; the daily puzzle's look follows the date.
  const zoneIndex =
    mode === 'daily'
      ? dailySceneryIndex(date ?? '')
      : campaignLevel > 0
        ? Math.floor((campaignLevel - 1) / CAMPAIGN_LEVELS_PER_ZONE) % ZONE_THEMES.length
        : 0;
  const zone = ZONE_THEMES[zoneIndex]!;
  const accent = { face: zone.banner, edge: zone.bannerDark };
  const subtitle =
    mode === 'daily'
      ? `${puzzle.rows}×${puzzle.columns} · ${t(language, 'dailyPuzzle')}`
      : `${puzzle.rows}×${puzzle.columns} · ${t(language, ZONE_NAME_KEYS[zoneIndex]!)}`;

  const confirmRestart = () => {
    Alert.alert(t(language, 'confirmResetTitle'), t(language, 'confirmResetMessage'), [
      { text: t(language, 'cancel'), style: 'cancel' },
      {
        text: t(language, 'reset'),
        style: 'destructive',
        onPress: () => {
          setShowSettings(false);
          setShowResult(false);
          setSolvedElapsedMs(null);
          setElapsedMs(0);
          send({ type: 'restart' });
        },
      },
    ]);
  };

  const backdrop = (
    <>
      {zoneIndex === NIGHT_ZONE ? <StatusBar style="light" /> : null}
      <GameBackdrop height={height} width={width} zoneIndex={zoneIndex} />
    </>
  );

  if (!game.isReady) {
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
                  {mode === 'daily'
                    ? date
                    : t(language, 'levelTitle', { level: campaignLevel })}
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

          {mode === 'daily' ? (
            <View
              accessible
              accessibilityLabel={t(language, 'elapsedTimeAccessibility', {
                time: formatTimer(elapsedMs),
              })}
              style={styles.dailyTimer}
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
              <Text style={styles.dailyTimerLabel}>{t(language, 'time')}</Text>
              <Text style={styles.dailyTimerValue}>{formatTimer(elapsedMs)}</Text>
            </View>
          ) : null}

          <View style={styles.boardSection}>
            <PuzzleBoard
              analysis={game.analysis}
              frame={accent}
              grid={game.state.grid}
              language={language}
              onDragPath={(indices) => send({ type: 'drawPath', indices })}
              onCellPress={(index) => send({ type: 'paintCell', index })}
              onFixedRailPress={() => send({ type: 'selectTool', tool: 'rail' })}
              onTrainArrived={() => setTrainArrived(true)}
              puzzle={puzzle}
              trainRunning={game.analysis.isSolved && !trainArrived}
              selectedTool={game.state.selectedTool}
              soundEnabled={soundEnabled}
              vibrationEnabled={vibrationEnabled}
            />
          </View>

          <ChunkyFrame
            depth={7}
            edge={c.settingsEdge}
            face={c.settingsFace}
            pressed={false}
            radius={20}
            style={styles.toolbox}
          >
            <View style={styles.toolRow}>
              <ToolButton
                accessibilityLabel={t(language, 'railToolAccessibility', {
                  shape: t(language, SHAPE_LABEL_KEYS[game.state.railShape]),
                })}
                caption={t(language, 'railCaption')}
                icon={
                  <RailShapeIcon
                    selected={game.state.selectedTool === 'rail'}
                    shape={game.state.railShape}
                  />
                }
                onPress={() => send({ type: 'cycleRailShape' })}
                selected={game.state.selectedTool === 'rail'}
              />
              <ToolButton
                accessibilityLabel={t(language, 'uncertainToolAccessibility')}
                caption={t(language, 'uncertainCaption')}
                icon={
                  <UtilityGlyph
                    color={game.state.selectedTool === 'uncertain' ? c.white : c.campaignEdge}
                    kind="uncertain"
                  />
                }
                onPress={() => send({ type: 'selectTool', tool: 'uncertain' })}
                selected={game.state.selectedTool === 'uncertain'}
              />
              <ToolButton
                accessibilityLabel={t(language, 'emptyToolAccessibility')}
                caption={t(language, 'emptyCaption')}
                icon={
                  <UtilityGlyph
                    color={game.state.selectedTool === 'empty' ? c.white : c.outline}
                    kind="empty"
                  />
                }
                onPress={() => send({ type: 'selectTool', tool: 'empty' })}
                selected={game.state.selectedTool === 'empty'}
              />
              <ToolButton
                accessibilityLabel={t(language, 'eraseToolAccessibility')}
                caption={t(language, 'eraseCaption')}
                icon={
                  <UtilityGlyph
                    color={game.state.selectedTool === 'erase' ? c.white : c.outline}
                    kind="erase"
                  />
                }
                onPress={() => send({ type: 'selectTool', tool: 'erase' })}
                selected={game.state.selectedTool === 'erase'}
              />
            </View>
            <View style={styles.historyRow}>
              <ActionButton
                disabled={!game.canUndo}
                icon="undo"
                label={t(language, 'undo')}
                onPress={() => send({ type: 'undo' })}
              />
              <ActionButton
                disabled={!game.canRedo}
                icon="redo"
                label={t(language, 'redo')}
                onPress={() => send({ type: 'redo' })}
              />
              <ActionButton
                icon="hint"
                label={t(language, 'hint')}
                onPress={() => {
                  playSound('hint', soundEnabled);
                  setActiveHint(getMostObviousHint(puzzle, game.state.grid, language));
                }}
              />
            </View>
          </ChunkyFrame>

          {game.hasStorageError ? (
            <Text style={styles.storageWarning}>
              {translateStorageError(game.hasStorageError, language)}
            </Text>
          ) : null}
        </View>

        <Modal
          accessibilityViewIsModal
          animationType="fade"
          onRequestClose={() => setShowHelp(false)}
          transparent
          visible={showHelp}
        >
          <View style={styles.modalBackdrop}>
            <ChunkyCard style={{ maxHeight: height * 0.86 }}>
              <ScrollView
                contentContainerStyle={styles.dialogScrollContent}
                showsVerticalScrollIndicator={false}
                style={styles.dialogScroll}
              >
                <View style={styles.dialogHeader}>
                  <Medallion color={c.dailyFace}>
                    <HudIcon color={c.white} name="help" size={28} />
                  </Medallion>
                  <Text style={styles.dialogEyebrow}>{t(language, 'guideEyebrow')}</Text>
                  <Text style={styles.dialogTitle}>{t(language, 'rulesTitle')}</Text>
                </View>

                <View style={styles.dialogSection}>
                  <Text style={styles.sectionTitle}>{t(language, 'objectiveTitle')}</Text>
                  <Text style={styles.sectionText}>{t(language, 'objectiveBody')}</Text>
                </View>

                <View style={styles.dialogSection}>
                  <Text style={styles.sectionTitle}>{t(language, 'readCluesTitle')}</Text>
                  <Text style={styles.sectionText}>{t(language, 'readCluesBody')}</Text>
                </View>

                <View style={styles.dialogSection}>
                  <Text style={styles.sectionTitle}>{t(language, 'placeRailsTitle')}</Text>
                  <Text style={styles.sectionText}>{t(language, 'placeRailsBody')}</Text>
                </View>

                <View style={styles.dialogSection}>
                  <Text style={styles.sectionTitle}>{t(language, 'dragTitle')}</Text>
                  <Text style={styles.sectionText}>{t(language, 'dragBody')}</Text>
                </View>

                <View style={styles.dialogSection}>
                  <Text style={styles.sectionTitle}>{t(language, 'otherToolsTitle')}</Text>
                  <Text style={styles.sectionText}>{t(language, 'otherToolsBody')}</Text>
                </View>
              </ScrollView>
              <GameButton
                accessibilityLabel={t(language, 'closeHelp')}
                label={t(language, 'continue')}
                onPress={() => setShowHelp(false)}
              />
            </ChunkyCard>
          </View>
        </Modal>

        <Modal
          accessibilityViewIsModal
          animationType="fade"
          onRequestClose={() => setShowSettings(false)}
          transparent
          visible={showSettings}
        >
          <View style={styles.modalBackdrop}>
            <ChunkyCard style={{ maxHeight: height * 0.86 }}>
              <ScrollView
                contentContainerStyle={styles.dialogScrollContent}
                showsVerticalScrollIndicator={false}
                style={styles.dialogScroll}
              >
                <View style={styles.dialogHeader}>
                  <Medallion>
                    <HudIcon name="settings" size={28} />
                  </Medallion>
                  <Text style={styles.dialogTitle}>{t(language, 'settingsTitle')}</Text>
                </View>

                <View style={styles.dialogSection}>
                  <Text style={styles.settingsLabel}>{t(language, 'language')}</Text>
                  <View style={styles.languageOptions}>
                    {(['fr', 'en'] as const).map((option) => {
                      const label = t(
                        language,
                        option === 'fr' ? 'languageFrench' : 'languageEnglish',
                      );
                      const selected = language === option;
                      return (
                        <Pressable
                          accessibilityLabel={label}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          key={option}
                          onPress={() => void preferences.setLanguage(option)}
                          style={styles.languageOption}
                        >
                          {({ pressed }) => (
                            <ChunkyFrame
                              depth={5}
                              edge={selected ? c.dailyEdge : c.settingsEdge}
                              face={selected ? c.dailyFace : c.white}
                              pressed={pressed || selected}
                              radius={14}
                              style={styles.languageOptionFace}
                            >
                              <Text
                                style={[
                                  styles.languageOptionText,
                                  selected ? styles.languageOptionTextSelected : undefined,
                                ]}
                              >
                                {label}
                              </Text>
                            </ChunkyFrame>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <SettingSwitch
                  description={t(language, 'soundDescription')}
                  enabled={soundEnabled}
                  label={t(language, 'sound')}
                  language={language}
                  onToggle={() => {
                    void preferences.setSoundEnabled(!soundEnabled);
                    // Enabling plays a click so the player hears what they turned on.
                    playSound('tap', !soundEnabled);
                  }}
                />

                <SettingSwitch
                  description={t(language, 'vibrationDescription')}
                  enabled={vibrationEnabled}
                  label={t(language, 'vibration')}
                  language={language}
                  onToggle={() =>
                    void preferences.setVibrationEnabled(!vibrationEnabled)
                  }
                />

                <View style={styles.dialogSection}>
                  <Text style={styles.sectionText}>
                    {t(language, 'resetLevelDescription')}
                  </Text>
                  <GameButton
                    label={t(language, 'resetLevel')}
                    onPress={confirmRestart}
                    variant="danger"
                  />
                </View>
              </ScrollView>
              <GameButton
                accessibilityLabel={t(language, 'closeSettings')}
                label={t(language, 'continue')}
                onPress={() => setShowSettings(false)}
              />
            </ChunkyCard>
          </View>
        </Modal>

        <Modal
          accessibilityViewIsModal
          animationType="fade"
          onRequestClose={() => setActiveHint(null)}
          transparent
          visible={activeHint !== null}
        >
          <View style={styles.modalBackdrop}>
            <ChunkyCard style={styles.compactDialog}>
              <View style={styles.dialogHeader}>
                <Medallion>
                  <HudIcon name="hint" size={28} />
                </Medallion>
                <Text style={styles.dialogEyebrow}>{t(language, 'hintHeading')}</Text>
                <Text style={styles.dialogTitle}>{activeHint?.title}</Text>
              </View>
              <Text style={styles.dialogText}>{activeHint?.explanation}</Text>
              {activeHint?.position ? (
                <View style={[styles.dialogSection, styles.hintTarget]}>
                  <Text style={styles.hintTargetLabel}>{t(language, 'hintTarget')}</Text>
                  <Text style={styles.hintTargetValue}>
                    {t(language, 'hintPosition', {
                      row: activeHint.position.row + 1,
                      column: activeHint.position.column + 1,
                    })}
                  </Text>
                </View>
              ) : null}
              <GameButton
                accessibilityLabel={t(language, 'closeHint')}
                label={t(language, 'continue')}
                onPress={() => setActiveHint(null)}
              />
            </ChunkyCard>
          </View>
        </Modal>

        <Modal
          accessibilityViewIsModal
          animationType="fade"
          onRequestClose={() => setShowResult(false)}
          transparent
          visible={showResult}
        >
          <View style={styles.modalBackdrop}>
            <ChunkyCard style={styles.compactDialog}>
              <View style={styles.dialogHeader}>
                <Medallion color={c.statusDone}>
                  <Text style={styles.resultBadgeCheck}>✓</Text>
                </Medallion>
                <View style={[styles.resultRibbon, { backgroundColor: accent.face }]}>
                  <Text style={styles.resultEyebrow}>{t(language, 'resultEyebrow')}</Text>
                </View>
                <Text style={styles.dialogTitle}>{t(language, 'resultTitle')}</Text>
              </View>
              <Text style={styles.dialogText}>
                {mode === 'daily'
                  ? t(language, 'dailyResult')
                  : nextPuzzleId
                    ? t(language, 'nextCampaignResult')
                    : t(language, 'campaignFinishedResult')}
              </Text>
              {mode === 'daily' ? (
                <Text style={styles.resultTime}>
                  {t(language, 'timePrefix', { duration: formattedResultDuration })}
                </Text>
              ) : null}
              {mode === 'campaign' && nextPuzzleId ? (
                <GameButton
                  label={t(language, 'nextLevel')}
                  onPress={() => {
                    setShowResult(false);
                    navigation.replace('Game', { mode: 'campaign', puzzleId: nextPuzzleId });
                  }}
                />
              ) : null}
              {mode === 'daily' ? (
                <GameButton
                  label={t(language, 'shareMyTime')}
                  onPress={() =>
                    void Share.share({
                      title: t(language, 'shareDailyTitle'),
                      message: t(language, 'shareDailyMessage', {
                        dateSuffix: date ? ` (${date})` : '',
                        duration: formattedResultDuration,
                      }),
                    })
                  }
                />
              ) : null}
              <GameButton
                label={
                  mode === 'daily'
                    ? t(language, 'backToMenu')
                    : t(language, 'returnToCampaign')
                }
                onPress={() => {
                  setShowResult(false);
                  if (mode === 'daily') {
                    navigation.navigate('Home');
                  } else {
                    navigation.navigate('Campaign');
                  }
                }}
                variant="secondary"
              />
              {mode === 'daily' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setShowResult(false);
                    setSolvedElapsedMs(null);
                    setElapsedMs(0);
                    send({ type: 'restart' });
                  }}
                  style={styles.replayButton}
                >
                  <Text style={styles.replayText}>{t(language, 'replay')}</Text>
                </Pressable>
              ) : null}
            </ChunkyCard>
          </View>
        </Modal>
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

const styles = StyleSheet.create({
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
    backgroundColor: c.white,
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2,
    marginTop: -3,
    maxWidth: '100%',
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  metadataText: {
    color: c.outline,
    fontSize: 11,
    fontWeight: '900',
  },
  iconButtonFace: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpGlyph: {
    fontWeight: '900',
    textAlign: 'center',
  },
  loadingState: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: theme.spacing.lg,
  },
  loadingText: {
    backgroundColor: c.white,
    borderColor: c.outline,
    borderRadius: 14,
    borderWidth: 2.5,
    color: c.outline,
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
  dailyTimer: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: c.white,
    borderColor: c.outline,
    borderRadius: 16,
    borderWidth: 2.5,
    flexDirection: 'row',
    gap: 6,
    marginTop: theme.spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 3,
  },
  dailyTimerLabel: {
    color: c.outline,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    opacity: 0.7,
  },
  dailyTimerValue: {
    color: c.outline,
    fontSize: 19,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    letterSpacing: 1,
  },
  toolbox: {
    gap: 8,
    padding: 8,
  },
  toolRow: {
    flexDirection: 'row',
    gap: 6,
  },
  historyRow: {
    flexDirection: 'row',
    gap: 6,
  },
  toolSlot: {
    flex: 1,
  },
  toolFace: {
    alignItems: 'center',
    gap: 1,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 2,
    paddingVertical: 3,
  },
  toolIcon: {
    alignItems: 'center',
    height: 24,
    justifyContent: 'center',
    width: '100%',
  },
  toolCaption: {
    color: c.outline,
    fontSize: 11,
    fontWeight: '900',
    textAlign: 'center',
  },
  toolCaptionSelected: {
    color: c.white,
  },
  utilityMark: {
    fontSize: 21,
    fontWeight: '900',
    lineHeight: 24,
  },
  actionFace: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 4,
  },
  actionText: {
    color: c.outline,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '900',
  },
  disabled: {
    opacity: 0.45,
  },
  storageWarning: {
    backgroundColor: c.white,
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
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(12, 32, 58, 0.62)',
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  compactDialog: {
    maxWidth: 380,
  },
  dialogScroll: {
    flexShrink: 1,
  },
  dialogScrollContent: {
    gap: 12,
    paddingBottom: 4,
  },
  dialogHeader: {
    alignItems: 'center',
    gap: 6,
  },
  dialogEyebrow: {
    color: c.outline,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.1,
    opacity: 0.7,
    textAlign: 'center',
  },
  dialogTitle: {
    color: c.outline,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
  },
  dialogText: {
    color: c.outline,
    fontSize: 15,
    lineHeight: 22,
    opacity: 0.85,
    textAlign: 'center',
  },
  dialogSection: {
    backgroundColor: c.white,
    borderColor: c.settingsEdge,
    borderRadius: 16,
    borderWidth: 2,
    gap: 8,
    padding: 12,
  },
  sectionTitle: {
    color: c.dailyEdge,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  sectionText: {
    color: c.outline,
    fontSize: 13,
    lineHeight: 19,
    opacity: 0.8,
  },
  settingsLabel: {
    color: c.outline,
    fontSize: 15,
    fontWeight: '900',
  },
  languageOptions: {
    flexDirection: 'row',
    gap: 10,
  },
  languageOption: {
    flex: 1,
  },
  languageOptionFace: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
  },
  languageOptionText: {
    color: c.outline,
    fontSize: 14,
    fontWeight: '900',
  },
  languageOptionTextSelected: {
    color: c.white,
  },
  vibrationRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  settingsCopy: {
    flex: 1,
    gap: 3,
  },
  vibrationToggle: {
    alignItems: 'center',
    gap: 5,
    minWidth: 66,
  },
  switchTrack: {
    backgroundColor: '#C5CED8',
    borderColor: c.outline,
    borderRadius: 18,
    borderWidth: 3,
    height: 36,
    justifyContent: 'center',
    padding: 3,
    width: 64,
  },
  switchTrackEnabled: {
    backgroundColor: c.statusDone,
  },
  switchThumb: {
    backgroundColor: c.white,
    borderColor: c.outline,
    borderRadius: 12,
    borderWidth: 2.5,
    height: 24,
    width: 24,
  },
  switchThumbEnabled: {
    alignSelf: 'flex-end',
  },
  vibrationValue: {
    color: c.outline,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  hintTarget: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  hintTargetLabel: {
    color: c.outline,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
    opacity: 0.7,
  },
  hintTargetValue: {
    color: c.dailyEdge,
    fontSize: 17,
    fontWeight: '900',
  },
  resultBadgeCheck: {
    color: c.white,
    fontSize: 32,
    fontWeight: '900',
    lineHeight: 36,
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  },
  resultRibbon: {
    borderColor: c.outline,
    borderRadius: 8,
    borderWidth: 2.5,
    paddingHorizontal: 12,
    paddingVertical: 3,
  },
  resultEyebrow: {
    color: c.white,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1.2,
    textShadowColor: c.outline,
    textShadowOffset: { height: 1.5, width: 0 },
    textShadowRadius: 0,
  },
  resultTime: {
    color: c.dailyEdge,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  replayButton: {
    alignItems: 'center',
    alignSelf: 'stretch',
    justifyContent: 'center',
    minHeight: 40,
  },
  replayText: {
    color: c.outline,
    fontSize: 14,
    fontWeight: '900',
    opacity: 0.7,
    textDecorationLine: 'underline',
  },
});
