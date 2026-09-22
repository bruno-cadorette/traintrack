import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import { getNextCampaignPuzzleId } from '../content/campaign';
import { getPuzzleById } from '../content/puzzles';
import { PuzzleBoard } from '../game/components/PuzzleBoard';
import { hasPlayerChanges } from '../game/reducer';
import { GameAction, RailShape } from '../game/types';
import { useGame } from '../game/useGame';

type Props = NativeStackScreenProps<RootStackParamList, 'Game'>;

const SHAPES: readonly { shape: RailShape; label: string }[] = [
  { shape: 'horizontal', label: 'Horizontal' },
  { shape: 'vertical', label: 'Vertical' },
  { shape: 'north-east', label: 'Virage N-E' },
  { shape: 'east-south', label: 'Virage E-S' },
  { shape: 'south-west', label: 'Virage S-O' },
  { shape: 'west-north', label: 'Virage O-N' },
];

const SHAPE_PATHS: Record<RailShape, string> = {
  horizontal: 'M 4 18 H 32',
  vertical: 'M 18 4 V 32',
  'north-east': 'M 18 4 Q 18 18 32 18',
  'east-south': 'M 32 18 Q 18 18 18 32',
  'south-west': 'M 18 32 Q 18 18 4 18',
  'west-north': 'M 4 18 Q 18 18 18 4',
};

type HudIconName = 'back' | 'undo' | 'redo' | 'restart';

const HUD_ICON_PATHS: Record<HudIconName, string> = {
  back: 'M15 18 L9 12 L15 6',
  undo: 'M9 7 L4 12 L9 17 M4 12 H13 A6 6 0 1 1 7.7 18',
  redo: 'M15 7 L20 12 L15 17 M20 12 H11 A6 6 0 1 0 16.3 18',
  restart: 'M20 11 A8 8 0 1 1 17.4 6.6 M20 4 V11 H13',
};

function HudIcon({
  name,
  color = theme.gameHud.outline,
  size = 20,
}: {
  name: HudIconName;
  color?: string;
  size?: number;
}) {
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
  const railColor = selected ? theme.gameHud.panel : theme.gameHud.rail;
  const highlightColor = selected ? theme.gameHud.yellow : theme.gameHud.teal;

  return (
    <Svg height={36} viewBox="0 0 36 36" width={36}>
      <Path
        d={SHAPE_PATHS[shape]}
        fill="none"
        stroke={railColor}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={9}
      />
      <Path
        d={SHAPE_PATHS[shape]}
        fill="none"
        stroke={highlightColor}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={3}
      />
    </Svg>
  );
}

function UtilityGlyph({
  kind,
  selected,
}: {
  kind: 'uncertain' | 'empty' | 'erase';
  selected: boolean;
}) {
  const color = selected ? theme.gameHud.panel : theme.gameHud.tealDark;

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
  label,
  selected,
  onPress,
  icon,
  accessibilityLabel,
  caption,
  compact = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: React.ReactNode;
  accessibilityLabel?: string;
  caption?: string;
  compact?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.toolButton,
        compact ? styles.shapeToolButton : styles.utilityToolButton,
        selected ? styles.toolButtonSelected : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      {icon ? (
        <View style={styles.toolIcon}>{icon}</View>
      ) : (
        <Text style={[styles.toolButtonText, selected ? styles.toolButtonTextSelected : undefined]}>
          {label}
        </Text>
      )}
      {caption ? (
        <Text style={[styles.toolCaption, selected ? styles.toolCaptionSelected : undefined]}>
          {caption}
        </Text>
      ) : null}
    </Pressable>
  );
}

function IconButton({
  accessibilityLabel,
  icon,
  onPress,
}: {
  accessibilityLabel: string;
  icon: HudIconName;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, pressed ? styles.pressed : undefined]}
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
  danger = false,
}: {
  label: string;
  icon: HudIconName;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        danger ? styles.actionButtonDanger : undefined,
        pressed ? styles.pressed : undefined,
        disabled ? styles.disabled : undefined,
      ]}
    >
      <HudIcon
        color={danger ? theme.gameHud.coral : theme.gameHud.tealDark}
        name={icon}
        size={17}
      />
      <Text style={[styles.actionText, danger ? styles.actionTextDanger : undefined]}>{label}</Text>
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

  useEffect(() => {
    if (game.analysis.isSolved) {
      setShowResult(true);
    }
  }, [game.analysis.isSolved]);

  const send = (action: GameAction) => game.dispatch(action);
  const nextPuzzleId = mode === 'campaign' ? getNextCampaignPuzzleId(puzzle.id) : undefined;
  const completedRows = game.analysis.rowCounts.filter((count) => count.status === 'match').length;
  const completedColumns = game.analysis.columnCounts.filter(
    (count) => count.status === 'match',
  ).length;
  const selectedShape = SHAPES.find((item) => item.shape === game.state.railShape);
  const selectedToolLabel =
    game.state.selectedTool === 'rail'
      ? selectedShape?.label ?? 'Rail'
      : game.state.selectedTool === 'uncertain'
        ? 'À revoir'
        : game.state.selectedTool === 'empty'
          ? 'Vide'
          : 'Effacer';

  const restart = () => {
    if (hasPlayerChanges(game.state)) {
      Alert.alert(
        'Recommencer la partie ?',
        'Toutes les cases que vous avez posées seront effacées.',
        [
          { text: 'Annuler', style: 'cancel' },
          { text: 'Recommencer', style: 'destructive', onPress: () => send({ type: 'restart' }) },
        ],
      );
    } else {
      send({ type: 'restart' });
    }
  };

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
      <ScrollView contentContainerStyle={styles.gameContent}>
        <View style={styles.gameHeader}>
          <IconButton
            accessibilityLabel="Retour à l’écran précédent"
            icon="back"
            onPress={() => navigation.goBack()}
          />
          <View style={styles.stationSign}>
            <View style={styles.signHeader}>
              <View style={styles.signBolt} />
              <Text style={styles.eyebrow}>
                {mode === 'daily' ? 'PUZZLE DU JOUR' : 'LIGNE DE CAMPAGNE'}
              </Text>
              <View style={styles.signBolt} />
            </View>
            <Text numberOfLines={1} style={styles.gameTitle}>
              {mode === 'daily' ? date : puzzle.title}
            </Text>
            <View style={styles.metadataRow}>
              <View style={styles.metaChip}>
                <Text style={styles.metaChipText}>
                  {puzzle.rows} × {puzzle.columns}
                </Text>
              </View>
              {puzzle.difficulty ? (
                <View style={styles.metaChip}>
                  <Text style={styles.metaChipText}>{puzzle.difficulty}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>

        <View style={styles.statusPanel}>
          <Text style={styles.progressCaption}>PROGRESSION</Text>
          <View style={styles.statusCounts}>
            <View style={styles.statusCount}>
              <Text style={styles.statusCountValue}>
                {completedRows}/{puzzle.rows}
              </Text>
              <Text style={styles.statusCountLabel}>LIGNES</Text>
            </View>
            <View style={styles.statusCount}>
              <Text style={styles.statusCountValue}>
                {completedColumns}/{puzzle.columns}
              </Text>
              <Text style={styles.statusCountLabel}>COLONNES</Text>
            </View>
          </View>
        </View>

        <PuzzleBoard
          analysis={game.analysis}
          grid={game.state.grid}
          onCellPress={(index) => send({ type: 'paintCell', index })}
          puzzle={puzzle}
        />

        <View style={styles.toolbox}>
          <View style={styles.toolboxHeader}>
            <View style={styles.toolboxHeading}>
              <Text style={styles.toolboxEyebrow}>BOÎTE À OUTILS</Text>
              <Text style={styles.toolboxTitle}>Pièces de voie</Text>
            </View>
            <View style={styles.selectedToolBadge}>
              <Text numberOfLines={1} style={styles.selectedToolText}>
                {selectedToolLabel}
              </Text>
            </View>
          </View>
          <View style={styles.shapeGrid}>
            {SHAPES.map((item) => (
              <ToolButton
                icon={
                  <RailShapeIcon
                    selected={
                      game.state.selectedTool === 'rail' &&
                      game.state.railShape === item.shape
                    }
                    shape={item.shape}
                  />
                }
                key={item.shape}
                label={item.label}
                onPress={() => send({ type: 'selectRailShape', shape: item.shape })}
                compact
                selected={
                  game.state.selectedTool === 'rail' &&
                  game.state.railShape === item.shape
                }
              />
            ))}
          </View>
          <View style={styles.toolboxDivider} />
          <View style={styles.utilityRow}>
            <ToolButton
              accessibilityLabel="Marquer la case comme incertaine"
              caption="À revoir"
              icon={
                <UtilityGlyph
                  kind="uncertain"
                  selected={game.state.selectedTool === 'uncertain'}
                />
              }
              label="À revoir"
              onPress={() => send({ type: 'selectTool', tool: 'uncertain' })}
              selected={game.state.selectedTool === 'uncertain'}
            />
            <ToolButton
              accessibilityLabel="Marquer la case comme vide"
              caption="Vide"
              icon={<UtilityGlyph kind="empty" selected={game.state.selectedTool === 'empty'} />}
              label="Vide"
              onPress={() => send({ type: 'selectTool', tool: 'empty' })}
              selected={game.state.selectedTool === 'empty'}
            />
            <ToolButton
              accessibilityLabel="Effacer la case sélectionnée"
              caption="Effacer"
              icon={<UtilityGlyph kind="erase" selected={game.state.selectedTool === 'erase'} />}
              label="Effacer"
              onPress={() => send({ type: 'selectTool', tool: 'erase' })}
              selected={game.state.selectedTool === 'erase'}
            />
          </View>
        </View>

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
          <ActionButton danger icon="restart" label="Repartir" onPress={restart} />
        </View>

        {game.hasStorageError ? (
          <Text style={styles.storageWarning}>{game.hasStorageError}</Text>
        ) : null}
      </ScrollView>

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
    gap: 12,
    paddingHorizontal: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
  gameHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  iconButton: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.outline,
    borderRadius: 18,
    borderWidth: 2,
    elevation: 2,
    height: 48,
    justifyContent: 'center',
    shadowColor: theme.gameHud.outline,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 0,
    width: 48,
  },
  stationSign: {
    backgroundColor: theme.gameHud.panelWarm,
    borderColor: theme.gameHud.outline,
    borderRadius: 16,
    borderWidth: 2,
    elevation: 2,
    flex: 1,
    gap: 3,
    minWidth: 0,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 7,
    shadowColor: theme.gameHud.outline,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 0,
  },
  signHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
  },
  signBolt: {
    backgroundColor: theme.gameHud.coral,
    borderColor: theme.gameHud.outline,
    borderRadius: 3,
    borderWidth: 1,
    height: 6,
    width: 6,
  },
  eyebrow: {
    color: theme.gameHud.tealDark,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  gameTitle: {
    color: theme.gameHud.outline,
    fontSize: 18,
    fontWeight: '900',
    lineHeight: 22,
    textAlign: 'center',
  },
  metadataRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
  },
  metaChip: {
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.gridLine,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  metaChipText: {
    color: theme.gameHud.muted,
    fontSize: 10,
    fontWeight: '800',
  },
  statusPanel: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.outline,
    borderRadius: 14,
    borderWidth: 2,
    elevation: 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    shadowColor: theme.gameHud.outline,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 0,
  },
  progressCaption: {
    color: theme.gameHud.tealDark,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  statusCounts: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  statusCount: {
    alignItems: 'center',
    gap: 1,
    minWidth: 35,
  },
  statusCountValue: {
    color: theme.gameHud.tealDark,
    fontSize: 14,
    fontWeight: '900',
  },
  statusCountLabel: {
    color: theme.gameHud.muted,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.45,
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
  toolbox: {
    backgroundColor: theme.gameHud.panelWarm,
    borderColor: theme.gameHud.outline,
    borderRadius: 18,
    borderWidth: 2,
    elevation: 2,
    gap: theme.spacing.sm,
    padding: theme.spacing.sm,
    shadowColor: theme.gameHud.outline,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 0,
  },
  toolboxHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  toolboxHeading: {
    gap: 2,
  },
  toolboxEyebrow: {
    color: theme.gameHud.tealDark,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  toolboxTitle: {
    color: theme.gameHud.outline,
    fontSize: 15,
    fontWeight: '900',
  },
  selectedToolBadge: {
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.outline,
    borderRadius: 9,
    borderWidth: 1.5,
    maxWidth: 112,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  selectedToolText: {
    color: theme.gameHud.tealDark,
    fontSize: 10,
    fontWeight: '900',
  },
  shapeGrid: {
    flexDirection: 'row',
    gap: 4,
    justifyContent: 'space-between',
  },
  toolButton: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.outline,
    borderRadius: 11,
    borderWidth: 1.5,
    justifyContent: 'center',
  },
  toolButtonSelected: {
    backgroundColor: theme.gameHud.teal,
    borderWidth: 2,
  },
  shapeToolButton: {
    flex: 1,
    minHeight: 50,
    paddingHorizontal: 1,
  },
  utilityToolButton: {
    flex: 1,
    gap: 1,
    minHeight: 56,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  toolIcon: {
    alignItems: 'center',
    height: 36,
    justifyContent: 'center',
    width: '100%',
  },
  toolCaption: {
    color: theme.gameHud.outline,
    fontSize: 9,
    fontWeight: '900',
    textAlign: 'center',
  },
  toolCaptionSelected: {
    color: theme.gameHud.panel,
  },
  utilityMark: {
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 26,
  },
  toolboxDivider: {
    backgroundColor: theme.gameHud.outline,
    height: 1,
    opacity: 0.18,
  },
  utilityRow: {
    flexDirection: 'row',
    gap: 6,
  },
  toolButtonText: {
    color: theme.gameHud.outline,
    fontSize: theme.text.small,
    fontWeight: '900',
  },
  toolButtonTextSelected: {
    color: theme.gameHud.panel,
  },
  historyRow: {
    flexDirection: 'row',
    gap: 6,
  },
  actionButton: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.outline,
    borderRadius: 12,
    borderWidth: 1.5,
    flex: 1,
    flexDirection: 'row',
    gap: 4,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 4,
  },
  actionButtonDanger: {
    backgroundColor: '#FFF2E9',
    borderColor: theme.gameHud.coral,
  },
  actionText: {
    color: theme.gameHud.outline,
    fontSize: 10,
    fontWeight: '900',
    textAlign: 'center',
  },
  actionTextDanger: {
    color: theme.gameHud.coral,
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
