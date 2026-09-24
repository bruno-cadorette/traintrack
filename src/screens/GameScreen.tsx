import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import { CAMPAIGN_PUZZLE_IDS, getNextCampaignPuzzleId } from '../content/campaign';
import { getMostObviousHint } from '../content/hints';
import { getPuzzleById } from '../content/puzzles';
import { PuzzleBoard } from '../game/components/PuzzleBoard';
import { GameAction, RailShape } from '../game/types';
import { useGame } from '../game/useGame';

type Props = NativeStackScreenProps<RootStackParamList, 'Game'>;

const SHAPE_LABELS: Record<RailShape, string> = {
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  'north-east': 'Virage nord-est',
  'east-south': 'Virage est-sud',
  'south-west': 'Virage sud-ouest',
  'west-north': 'Virage ouest-nord',
};

const SHAPE_PATHS: Record<RailShape, string> = {
  horizontal: 'M 4 18 H 32',
  vertical: 'M 18 4 V 32',
  'north-east': 'M 18 4 Q 18 18 32 18',
  'east-south': 'M 32 18 Q 18 18 18 32',
  'south-west': 'M 18 32 Q 18 18 4 18',
  'west-north': 'M 4 18 Q 18 18 18 4',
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

function formatDuration(durationMs: number): string {
  const totalSeconds = Math.floor(Math.max(0, durationMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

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
  color = theme.gameHud.ink,
  size = 20,
}: {
  name: HudIconName;
  color?: string;
  size?: number;
}) {
  if (name === 'help') {
    return <Text style={[styles.helpGlyph, { color }]}>{'?'}</Text>;
  }

  return (
    <Svg height={size} viewBox="0 0 24 24" width={size}>
      <Path
        d={HUD_ICON_PATHS[name]}
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.25}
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
  const railColor = selected ? theme.gameHud.tealDark : theme.gameHud.rail;
  const highlightColor = selected ? theme.gameHud.panel : theme.gameHud.teal;

  return (
    <Svg height={24} viewBox="0 0 36 36" width={24}>
      <Path
        d={SHAPE_PATHS[shape]}
        fill="none"
        stroke={railColor}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={8}
      />
      <Path
        d={SHAPE_PATHS[shape]}
        fill="none"
        stroke={highlightColor}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.5}
      />
    </Svg>
  );
}

function UtilityGlyph({
  kind,
}: {
  kind: 'uncertain' | 'empty' | 'erase';
}) {
  const color = theme.gameHud.tealDark;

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
        strokeWidth={2.2}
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
      style={({ pressed }) => [
        styles.toolButton,
        selected ? styles.toolButtonSelected : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <View style={styles.toolIcon}>{icon}</View>
      <Text style={styles.toolCaption}>{caption}</Text>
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
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        { borderRadius: size / 2, height: size, width: size },
        pressed ? styles.pressed : undefined,
      ]}
    >
      <HudIcon name={icon} />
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
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        pressed ? styles.pressed : undefined,
        disabled ? styles.disabled : undefined,
      ]}
    >
      <HudIcon color={theme.gameHud.tealDark} name={icon} size={17} />
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function UnknownPuzzle({ navigation, puzzleId }: Props & { puzzleId: string }) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.recoverableState}>
        <Text style={styles.eyebrow}>PARTIE INDISPONIBLE</Text>
        <Text style={styles.title}>Ce puzzle n’existe plus.</Text>
        <Text style={styles.subtitle}>
          L’identifiant « {puzzleId} » est inconnu. Votre progression locale n’a pas été modifiée.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('Home')}
          style={styles.primaryButton}
        >
          <Text style={styles.primaryButtonText}>Retour au menu</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function GameContent({
  navigation,
  route,
  puzzle,
}: Props & { puzzle: NonNullable<ReturnType<typeof getPuzzleById>> }) {
  const { mode, date } = route.params;
  const game = useGame({ mode, puzzle, ...(date ? { date } : {}) });
  const [showResult, setShowResult] = useState(false);
  const [activeHint, setActiveHint] = useState<ReturnType<typeof getMostObviousHint> | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [solvedElapsedMs, setSolvedElapsedMs] = useState<number | null>(null);
  const { width } = useWindowDimensions();
  const headerButtonSize = width < 380 ? 40 : 48;
  const headerGap = headerButtonSize === 48 ? 8 : 6;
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
    if (game.analysis.isSolved) {
      if (mode === 'daily') {
        const finishedAtMs = Date.now();
        const startedAtMs = game.dailyStartedAtMs ?? finishedAtMs;
        const durationMs = Math.max(0, finishedAtMs - startedAtMs);
        setElapsedMs(durationMs);
        setSolvedElapsedMs(durationMs);
      }
      setShowResult(true);
    }
  }, [game.analysis.isSolved, game.dailyStartedAtMs, mode]);

  const send = (action: GameAction) => game.dispatch(action);
  const resultElapsedMs = solvedElapsedMs ?? elapsedMs;
  const formattedResultDuration = formatDuration(resultElapsedMs);
  const nextPuzzleId = mode === 'campaign' ? getNextCampaignPuzzleId(puzzle.id) : undefined;
  const campaignLevel = CAMPAIGN_PUZZLE_IDS.indexOf(puzzle.id as (typeof CAMPAIGN_PUZZLE_IDS)[number]) + 1;

  if (!game.isReady) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingState}>
          <Text style={styles.subtitle}>Chargement de la partie…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={[styles.gameContent, { width: gameContentWidth }]}>
        <View style={styles.gameHeader}>
          <View style={[styles.headerSide, { width: headerSlotWidth }]}>
            <IconButton
              accessibilityLabel="Retour à l’écran précédent"
              icon="back"
              onPress={() => navigation.goBack()}
              size={headerButtonSize}
            />
          </View>
          <View
            pointerEvents="none"
            style={[styles.headerTitle, { left: headerSlotWidth, right: headerSlotWidth }]}
          >
            <Text numberOfLines={1} style={styles.gameTitle}>
              {mode === 'daily' ? date : `NIVEAU ${campaignLevel}`}
            </Text>
            <Text style={styles.metadataText}>
              {puzzle.rows}×{puzzle.columns}
            </Text>
          </View>
          <View
            style={[
              styles.headerSide,
              styles.headerActions,
              { gap: headerGap, width: headerSlotWidth },
            ]}
          >
            <IconButton
              accessibilityLabel="Aide"
              icon="help"
              onPress={() => {}}
              size={headerButtonSize}
            />
            <IconButton
              accessibilityLabel="Configuration"
              icon="settings"
              onPress={() => {}}
              size={headerButtonSize}
            />
          </View>
        </View>

        {mode === 'daily' ? (
          <View
            accessible
            accessibilityLabel={`Temps écoulé : ${formatTimer(elapsedMs)}`}
            style={styles.dailyTimer}
          >
            <Text style={styles.dailyTimerLabel}>TEMPS</Text>
            <Text style={styles.dailyTimerValue}>{formatTimer(elapsedMs)}</Text>
          </View>
        ) : null}

        <View style={styles.boardSection}>
          <PuzzleBoard
            analysis={game.analysis}
            grid={game.state.grid}
            onDragPath={(indices) => send({ type: 'drawPath', indices })}
            onCellPress={(index) => send({ type: 'paintCell', index })}
            puzzle={puzzle}
            selectedTool={game.state.selectedTool}
          />
        </View>

        <View style={styles.toolbox}>
          <View style={styles.toolRow}>
            <ToolButton
              accessibilityLabel={`Rail ${SHAPE_LABELS[game.state.railShape]}. Appuyer pour changer de rail`}
              caption="Rail"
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
              accessibilityLabel="Marquer la case à définir"
              caption="À définir"
              icon={<UtilityGlyph kind="uncertain" />}
              onPress={() => send({ type: 'selectTool', tool: 'uncertain' })}
              selected={game.state.selectedTool === 'uncertain'}
            />
            <ToolButton
              accessibilityLabel="Marquer la case comme vide"
              caption="Vide"
              icon={<UtilityGlyph kind="empty" />}
              onPress={() => send({ type: 'selectTool', tool: 'empty' })}
              selected={game.state.selectedTool === 'empty'}
            />
            <ToolButton
              accessibilityLabel="Effacer la case sélectionnée"
              caption="Effacer"
              icon={<UtilityGlyph kind="erase" />}
              onPress={() => send({ type: 'selectTool', tool: 'erase' })}
              selected={game.state.selectedTool === 'erase'}
            />
          </View>
          <View style={styles.toolboxDivider} />
          <View style={styles.historyRow}>
            <ActionButton
              disabled={!game.canUndo}
              icon="undo"
              label="Annuler"
              onPress={() => send({ type: 'undo' })}
            />
            <ActionButton
              disabled={!game.canRedo}
              icon="redo"
              label="Rétablir"
              onPress={() => send({ type: 'redo' })}
            />
            <ActionButton
              icon="hint"
              label="Indice"
              onPress={() => setActiveHint(getMostObviousHint(puzzle, game.state.grid))}
            />
          </View>
        </View>

        {game.hasStorageError ? (
          <Text style={styles.storageWarning}>{game.hasStorageError}</Text>
        ) : null}
      </View>

      <Modal
        accessibilityViewIsModal
        animationType="fade"
        onRequestClose={() => setActiveHint(null)}
        transparent
        visible={activeHint !== null}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.hintCard}>
            <View style={styles.hintBadge}>
              <HudIcon color={theme.gameHud.tealDark} name="hint" size={24} />
            </View>
            <Text style={styles.hintEyebrow}>INDICE DE RAISONNEMENT</Text>
            <Text style={styles.hintTitle}>{activeHint?.title}</Text>
            <Text style={styles.hintText}>{activeHint?.explanation}</Text>
            {activeHint?.position ? (
              <View style={styles.hintTarget}>
                <Text style={styles.hintTargetLabel}>CASE À EXAMINER</Text>
                <Text style={styles.hintTargetValue}>
                  L{activeHint.position.row + 1} · C{activeHint.position.column + 1}
                </Text>
              </View>
            ) : null}
            <Pressable
              accessibilityLabel="Fermer l’indice"
              accessibilityRole="button"
              onPress={() => setActiveHint(null)}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Continuer</Text>
            </Pressable>
          </View>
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
          <View style={styles.resultCard}>
            <View style={styles.resultBadge}>
              <Text style={styles.resultBadgeCheck}>✓</Text>
            </View>
            <Text style={styles.resultEyebrow}>ARRIVÉE EN GARE</Text>
            <Text style={styles.resultTitle}>Chemin terminé</Text>
            <Text style={styles.resultText}>
              {mode === 'daily'
                ? 'Votre réussite est conservée pour cette date.'
                : nextPuzzleId
                  ? 'Le prochain niveau vous attend.'
                  : 'Vous avez terminé la campagne.'}
            </Text>
            {mode === 'daily' ? (
              <Text style={styles.resultTime}>
                Temps : {formattedResultDuration}
              </Text>
            ) : null}
            {mode === 'campaign' && nextPuzzleId ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setShowResult(false);
                  navigation.replace('Game', { mode: 'campaign', puzzleId: nextPuzzleId });
                }}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>Niveau suivant</Text>
              </Pressable>
            ) : null}
            {mode === 'daily' ? (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  void Share.share({
                    title: 'Puzzle du jour TrainTrack',
                    message: [
                      `TrainTrack : puzzle du jour${date ? ` (${date})` : ''}`,
                      `Résolu en ${formattedResultDuration}.`,
                    ].join('\n'),
                  })
                }
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>Partager mon temps</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setShowResult(false);
                if (mode === 'daily') {
                  navigation.navigate('Home');
                } else {
                  navigation.navigate('Campaign');
                }
              }}
              style={styles.secondaryModalButton}
            >
              <Text style={styles.secondaryModalText}>
                {mode === 'daily' ? 'Retour au menu' : 'Retour à la campagne'}
              </Text>
            </Pressable>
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
                <Text style={styles.replayText}>Rejouer</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

export function GameScreen({ navigation, route }: Props) {
  const puzzle = getPuzzleById(route.params.puzzleId);
  if (!puzzle) {
    return <UnknownPuzzle navigation={navigation} route={route} puzzleId={route.params.puzzleId} />;
  }
  return <GameContent navigation={navigation} puzzle={puzzle} route={route} />;
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: theme.gameHud.canvas,
    flex: 1,
  },
  gameContent: {
    alignSelf: 'center',
    flex: 1,
    justifyContent: 'space-between',
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.md,
  },
  gameHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 48,
    justifyContent: 'space-between',
    position: 'relative',
  },
  headerSide: {
    alignItems: 'center',
    height: 48,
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
  iconButton: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.gridLine,
    borderWidth: 1,
    elevation: 1,
    justifyContent: 'center',
    shadowColor: theme.gameHud.gridLine,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.65,
    shadowRadius: 0,
  },
  eyebrow: {
    color: theme.gameHud.tealDark,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  gameTitle: {
    color: theme.gameHud.ink,
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: 0.5,
    lineHeight: 25,
    textAlign: 'center',
  },
  metadataText: {
    color: theme.gameHud.muted,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 17,
  },
  helpGlyph: {
    fontSize: 19,
    fontWeight: '600',
    lineHeight: 22,
  },
  loadingState: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: theme.spacing.lg,
  },
  recoverableState: {
    flex: 1,
    gap: theme.spacing.md,
    justifyContent: 'center',
    padding: theme.spacing.lg,
  },
  title: {
    color: theme.gameHud.outline,
    fontSize: theme.text.heading,
    fontWeight: '900',
  },
  subtitle: {
    color: theme.gameHud.muted,
    fontSize: theme.text.body,
    lineHeight: 24,
  },
  boardSection: {
    marginTop: theme.spacing.sm,
  },
  dailyTimer: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.gridLine,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  dailyTimerLabel: {
    color: theme.gameHud.muted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  dailyTimerValue: {
    color: theme.gameHud.ink,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.1,
    lineHeight: 22,
  },
  toolbox: {
    backgroundColor: theme.gameHud.panelWarm,
    borderColor: theme.gameHud.outline,
    borderRadius: 4,
    borderWidth: 1,
    elevation: 1,
    gap: 5,
    padding: 6,
    shadowColor: theme.gameHud.outline,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 0,
  },
  toolRow: {
    flexDirection: 'row',
    gap: 5,
  },
  toolButton: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.controlLine,
    borderRadius: 3,
    borderWidth: 1,
    flex: 1,
    gap: 2,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  toolButtonSelected: {
    backgroundColor: theme.gameHud.activeSoft,
    borderColor: theme.gameHud.teal,
    borderWidth: 1.5,
  },
  toolIcon: {
    alignItems: 'center',
    height: 22,
    justifyContent: 'center',
    width: '100%',
  },
  toolCaption: {
    color: theme.gameHud.ink,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 14,
    textAlign: 'center',
  },
  utilityMark: {
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 22,
  },
  toolboxDivider: {
    backgroundColor: theme.gameHud.panel,
    height: 1,
  },
  historyRow: {
    flexDirection: 'row',
    gap: 5,
  },
  actionButton: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.controlLine,
    borderRadius: 3,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'column',
    gap: 2,
    justifyContent: 'center',
    minHeight: 46,
    paddingVertical: 4,
  },
  actionText: {
    color: theme.gameHud.ink,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ translateY: 1 }],
  },
  storageWarning: {
    backgroundColor: theme.colors.dangerHighlight,
    borderColor: theme.gameHud.signalRed,
    borderRadius: 10,
    borderWidth: 1.5,
    color: theme.gameHud.signalRed,
    fontSize: theme.text.small,
    fontWeight: '700',
    lineHeight: 19,
    padding: theme.spacing.sm,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.teal,
    borderColor: theme.gameHud.outline,
    borderRadius: 14,
    borderWidth: 2,
    elevation: 2,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: theme.spacing.md,
    shadowColor: theme.gameHud.outline,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 0,
  },
  primaryButtonText: {
    color: theme.gameHud.panel,
    fontSize: theme.text.body,
    fontWeight: '900',
  },
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(45, 59, 68, 0.62)',
    flex: 1,
    justifyContent: 'center',
    padding: theme.spacing.lg,
  },
  hintCard: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.outline,
    borderRadius: 20,
    borderWidth: 2,
    elevation: 6,
    gap: theme.spacing.md,
    maxWidth: 380,
    padding: theme.spacing.lg,
    shadowColor: theme.gameHud.outline,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 0,
    width: '100%',
  },
  hintBadge: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.activeSoft,
    borderColor: theme.gameHud.tealDark,
    borderRadius: 27,
    borderWidth: 1.5,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },
  hintEyebrow: {
    color: theme.gameHud.tealDark,
    fontSize: theme.text.small,
    fontWeight: '900',
    letterSpacing: 1.1,
    textAlign: 'center',
  },
  hintTitle: {
    color: theme.gameHud.outline,
    fontSize: theme.text.heading,
    fontWeight: '900',
    textAlign: 'center',
  },
  hintText: {
    color: theme.gameHud.muted,
    fontSize: theme.text.body,
    lineHeight: 24,
    textAlign: 'center',
  },
  hintTarget: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: theme.gameHud.canvas,
    borderColor: theme.gameHud.gridLine,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  hintTargetLabel: {
    color: theme.gameHud.muted,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  hintTargetValue: {
    color: theme.gameHud.tealDark,
    fontSize: theme.text.body,
    fontWeight: '900',
  },
  resultCard: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.outline,
    borderRadius: 20,
    borderWidth: 2,
    elevation: 6,
    gap: theme.spacing.md,
    maxWidth: 380,
    padding: theme.spacing.lg,
    shadowColor: theme.gameHud.outline,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 0,
    width: '100%',
  },
  resultBadge: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.yellow,
    borderColor: theme.gameHud.outline,
    borderRadius: 27,
    borderWidth: 2,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },
  resultBadgeCheck: {
    color: theme.gameHud.tealDark,
    fontSize: 30,
    fontWeight: '900',
    lineHeight: 34,
  },
  resultEyebrow: {
    color: theme.gameHud.tealDark,
    fontSize: theme.text.small,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  resultTitle: {
    color: theme.gameHud.outline,
    fontSize: theme.text.heading,
    fontWeight: '900',
    textAlign: 'center',
  },
  resultText: {
    color: theme.gameHud.muted,
    fontSize: theme.text.body,
    lineHeight: 23,
    textAlign: 'center',
  },
  resultTime: {
    color: theme.gameHud.tealDark,
    fontSize: theme.text.heading,
    fontWeight: '900',
    textAlign: 'center',
  },
  secondaryModalButton: {
    alignItems: 'center',
    alignSelf: 'stretch',
    borderColor: theme.gameHud.gridLine,
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    justifyContent: 'center',
    minHeight: 52,
  },
  secondaryModalText: {
    color: theme.gameHud.tealDark,
    fontSize: theme.text.body,
    fontWeight: '900',
  },
  replayButton: {
    alignItems: 'center',
    alignSelf: 'stretch',
    minHeight: 48,
    justifyContent: 'center',
  },
  replayText: {
    color: theme.gameHud.muted,
    fontSize: theme.text.small,
    fontWeight: '900',
  },
});
