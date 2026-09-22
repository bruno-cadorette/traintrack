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

function RailShapeIcon({
  shape,
  selected,
}: {
  shape: RailShape;
  selected: boolean;
}) {
  const railColor = selected ? theme.colors.panel : theme.colors.rail;
  const highlightColor = selected ? theme.colors.railHighlight : theme.colors.primary;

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

function ToolButton({
  label,
  selected,
  onPress,
  icon,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: React.ReactNode;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.toolButton,
        selected ? styles.toolButtonSelected : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      {icon ?? (
        <Text style={[styles.toolButtonText, selected ? styles.toolButtonTextSelected : undefined]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

function ActionButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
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

  useEffect(() => {
    if (game.analysis.isSolved) {
      setShowResult(true);
    }
  }, [game.analysis.isSolved]);

  const send = (action: GameAction) => game.dispatch(action);
  const nextPuzzleId = mode === 'campaign' ? getNextCampaignPuzzleId(puzzle.id) : undefined;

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
          <Pressable
            accessibilityLabel="Retour à l’écran précédent"
            accessibilityRole="button"
            onPress={() => navigation.goBack()}
            style={styles.backButton}
          >
            <Text style={styles.backText}>Retour</Text>
          </Pressable>
          <Text style={styles.eyebrow}>{mode === 'daily' ? 'PUZZLE DU JOUR' : 'CAMPAGNE'}</Text>
          <Text style={styles.gameTitle}>{mode === 'daily' ? date : puzzle.title}</Text>
          <Text style={styles.gameMeta}>
            {puzzle.rows} x {puzzle.columns}
            {puzzle.difficulty ? `  ·  ${puzzle.difficulty}` : ''}
          </Text>
        </View>

        <PuzzleBoard
          analysis={game.analysis}
          grid={game.state.grid}
          onCellPress={(index) => send({ type: 'paintCell', index })}
          puzzle={puzzle}
        />

        <View style={styles.progressPanel}>
          <Text style={styles.progressTitle}>
            {game.analysis.status === 'invalid'
              ? 'Une contrainte est dépassée'
              : game.analysis.status === 'solved'
                ? 'Chemin complet'
                : 'Construction en cours'}
          </Text>
          <Text style={styles.progressText}>
            {game.analysis.railCount} rail{game.analysis.railCount > 1 ? 's' : ''} posé
            {game.analysis.railCount > 1 ? 's' : ''}. Les cases restantes peuvent rester inconnues.
          </Text>
          {game.analysis.violations[0] ? (
            <Text style={styles.violation}>{game.analysis.violations[0].message}</Text>
          ) : null}
        </View>

        <View style={styles.shapeSection}>
          <Text style={styles.sectionLabel}>FORME DU RAIL</Text>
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
                selected={
                  game.state.selectedTool === 'rail' &&
                  game.state.railShape === item.shape
                }
              />
            ))}
            <ToolButton
              accessibilityLabel="Marquer la case comme incertaine"
              label="?"
              onPress={() => send({ type: 'selectTool', tool: 'uncertain' })}
              selected={game.state.selectedTool === 'uncertain'}
            />
            <ToolButton
              label="Vide"
              onPress={() => send({ type: 'selectTool', tool: 'empty' })}
              selected={game.state.selectedTool === 'empty'}
            />
            <ToolButton
              label="Effacer"
              onPress={() => send({ type: 'selectTool', tool: 'erase' })}
              selected={game.state.selectedTool === 'erase'}
            />
          </View>
        </View>

        <View style={styles.historyRow}>
          <ActionButton
            disabled={!game.canUndo}
            label="Annuler"
            onPress={() => send({ type: 'undo' })}
          />
          <ActionButton
            disabled={!game.canRedo}
            label="Rétablir"
            onPress={() => send({ type: 'redo' })}
          />
          <ActionButton label="Recommencer" onPress={restart} />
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
            <Text style={styles.resultEyebrow}>BRAVO</Text>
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
    backgroundColor: theme.colors.paper,
    flex: 1,
  },
  gameContent: {
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
  gameHeader: {
    gap: 4,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
  },
  backButton: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    minHeight: 48,
  },
  backText: {
    color: theme.colors.primary,
    fontSize: theme.text.body,
    fontWeight: '800',
  },
  eyebrow: {
    color: theme.colors.accent,
    fontSize: theme.text.small,
    fontWeight: '900',
    letterSpacing: 2,
  },
  gameTitle: {
    color: theme.colors.ink,
    fontSize: theme.text.heading,
    fontWeight: '900',
  },
  gameMeta: {
    color: theme.colors.muted,
    fontSize: theme.text.small,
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
    color: theme.colors.ink,
    fontSize: theme.text.heading,
    fontWeight: '900',
  },
  subtitle: {
    color: theme.colors.muted,
    fontSize: theme.text.body,
    lineHeight: 24,
  },
  progressPanel: {
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    gap: 4,
    marginHorizontal: theme.spacing.lg,
    padding: theme.spacing.md,
  },
  progressTitle: {
    color: theme.colors.ink,
    fontSize: theme.text.body,
    fontWeight: '800',
  },
  progressText: {
    color: theme.colors.muted,
    fontSize: theme.text.small,
    lineHeight: 18,
  },
  violation: {
    color: theme.colors.danger,
    fontSize: theme.text.small,
    lineHeight: 18,
  },
  shapeSection: {
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.lg,
  },
  sectionLabel: {
    color: theme.colors.muted,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    marginTop: theme.spacing.sm,
  },
  shapeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  toolButton: {
    alignItems: 'center',
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 76,
    paddingHorizontal: theme.spacing.sm,
  },
  toolButtonSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  toolButtonText: {
    color: theme.colors.ink,
    fontSize: theme.text.small,
    fontWeight: '700',
  },
  toolButtonTextSelected: {
    color: theme.colors.panel,
  },
  historyRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.lg,
  },
  actionButton: {
    alignItems: 'center',
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: theme.spacing.sm,
  },
  actionText: {
    color: theme.colors.ink,
    fontSize: theme.text.small,
    fontWeight: '800',
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.75,
  },
  storageWarning: {
    color: theme.colors.danger,
    fontSize: theme.text.small,
    paddingHorizontal: theme.spacing.lg,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: theme.spacing.md,
  },
  primaryButtonText: {
    color: theme.colors.panel,
    fontSize: theme.text.body,
    fontWeight: '800',
  },
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(23, 33, 43, 0.5)',
    flex: 1,
    justifyContent: 'center',
    padding: theme.spacing.lg,
  },
  resultCard: {
    backgroundColor: theme.colors.paper,
    borderRadius: theme.radius.lg,
    gap: theme.spacing.md,
    maxWidth: 380,
    padding: theme.spacing.lg,
    width: '100%',
  },
  resultEyebrow: {
    color: theme.colors.success,
    fontSize: theme.text.small,
    fontWeight: '900',
    letterSpacing: 2,
  },
  resultTitle: {
    color: theme.colors.ink,
    fontSize: theme.text.heading,
    fontWeight: '900',
  },
  resultText: {
    color: theme.colors.muted,
    fontSize: theme.text.body,
    lineHeight: 23,
  },
  secondaryModalButton: {
    alignItems: 'center',
    borderColor: theme.colors.line,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 52,
  },
  secondaryModalText: {
    color: theme.colors.primaryDark,
    fontSize: theme.text.body,
    fontWeight: '800',
  },
  replayButton: {
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  replayText: {
    color: theme.colors.muted,
    fontSize: theme.text.small,
    fontWeight: '800',
  },
});
