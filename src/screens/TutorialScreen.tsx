import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RootStackParamList } from '../app/navigation';
import { t } from '../app/locale';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { theme } from '../app/theme';
import { ZONE_THEMES } from '../components/CampaignMap';
import { GameBackdrop } from '../components/GameBackdrop';
import { useDialogStyles } from '../components/dialogStyles';
import { ChunkyCard, GameButton, Medallion } from '../components/GameMenu';
import { getEquippedLook } from '../content/cosmetics';
import { getHintAction, getMostObviousHint, PuzzleHint } from '../content/hints';
import { TUTORIAL_STEPS, TutorialStep } from '../content/tutorial';
import { GameToolbox, HintDialog, IconButton } from '../game/components/GameControls';
import { PuzzleBoard } from '../game/components/PuzzleBoard';
import { playSound } from '../game/sounds';
import { useGame } from '../game/useGame';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'Tutorial'>;

const zone = ZONE_THEMES[0]!;
const accent = { face: zone.banner, edge: zone.bannerDark };
/** Room left above the board for the lesson card. */
const LESSON_HEIGHT = 130;

function TutorialStepBoard({
  navigation,
  step,
  stepIndex,
  onNext,
}: {
  navigation: Props['navigation'];
  step: TutorialStep;
  stepIndex: number;
  onNext: () => void;
}) {
  const c = useColors();
  const styles = useStyles();
  const dialogStyles = useDialogStyles();
  const game = useGame({ mode: 'tutorial', puzzle: step.puzzle });
  const { progress } = useProgress();
  const { language, soundEnabled, vibrationEnabled } = progress.settings;
  const look = getEquippedLook(progress);
  const [trainArrived, setTrainArrived] = useState(false);
  const [activeHint, setActiveHint] = useState<PuzzleHint | null>(null);
  const { width } = useWindowDimensions();
  const headerButtonSize = width < 380 ? 42 : 48;
  const contentWidth = Math.min(430, width - 32);
  const isLastStep = stepIndex === TUTORIAL_STEPS.length - 1;
  const solved = game.analysis.isSolved;

  useEffect(() => {
    if (!solved) {
      setTrainArrived(false);
    }
  }, [solved]);

  return (
    <View style={[styles.content, { width: contentWidth }]}>
      <View style={styles.header}>
        <IconButton
          accessibilityLabel={t(language, 'previousScreen')}
          icon="back"
          onPress={() => navigation.goBack()}
          size={headerButtonSize}
        />
        <View pointerEvents="none" style={styles.headerTitle}>
          <View style={[styles.titleRibbon, { backgroundColor: accent.face }]}>
            <Text numberOfLines={1} style={styles.title}>
              {t(language, 'tutorial')}
            </Text>
          </View>
          <View style={styles.stepPill}>
            <Text style={styles.stepText}>
              {t(language, 'tutorialStep', {
                step: stepIndex + 1,
                total: TUTORIAL_STEPS.length,
              })}
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityLabel={t(language, 'tutorialSkipAccessibility')}
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => navigation.goBack()}
          style={styles.skipButton}
        >
          <Text style={styles.skipText}>{t(language, 'tutorialSkip')}</Text>
        </Pressable>
      </View>

      <View style={styles.lesson}>
        <Text style={styles.lessonTitle}>{t(language, step.titleKey)}</Text>
        <Text style={styles.lessonBody}>{t(language, step.bodyKey)}</Text>
      </View>

      {game.isReady ? (
        <>
          <PuzzleBoard
            analysis={game.analysis}
            frame={accent}
            grid={game.state.grid}
            language={language}
            onCellPress={(index) => game.dispatch({ type: 'paintCell', index })}
            onDragPath={(indices) => game.dispatch({ type: 'drawPath', indices })}
            onFixedRailPress={() => game.dispatch({ type: 'selectTool', tool: 'rail' })}
            onTrainArrived={() => setTrainArrived(true)}
            puzzle={step.puzzle}
            look={look}
            reservedHeight={LESSON_HEIGHT}
            selectedTool={game.state.selectedTool}
            soundEnabled={soundEnabled}
            trainRunning={solved && !trainArrived}
            vibrationEnabled={vibrationEnabled}
          />
          <GameToolbox
            canRedo={game.canRedo}
            canUndo={game.canUndo}
            language={language}
            onAction={game.dispatch}
            onHint={() => {
              playSound('hint', soundEnabled);
              const hint = getMostObviousHint(step.puzzle, game.state.grid, language);
              setActiveHint(hint);
              const action = getHintAction(step.puzzle, game.state.grid, hint);
              if (action) {
                game.dispatch({ type: 'setCell', ...action });
              }
            }}
            selectedTool={game.state.selectedTool}
          />
        </>
      ) : (
        <View style={styles.loading}>
          <Text style={styles.loadingText}>{t(language, 'loadingGame')}</Text>
        </View>
      )}

      <HintDialog
        hint={activeHint}
        language={language}
        onClose={() => setActiveHint(null)}
      />

      <Modal
        accessibilityViewIsModal
        animationType="fade"
        onRequestClose={isLastStep ? () => navigation.goBack() : onNext}
        transparent
        visible={solved && trainArrived}
      >
        <View style={dialogStyles.modalBackdrop}>
          <ChunkyCard style={styles.dialog}>
            <View style={dialogStyles.header}>
              <Medallion color={c.statusDone}>
                <Text style={dialogStyles.check}>✓</Text>
              </Medallion>
              {isLastStep ? (
                <View style={[dialogStyles.ribbon, { backgroundColor: accent.face }]}>
                  <Text style={dialogStyles.ribbonText}>{t(language, 'tutorialFinished')}</Text>
                </View>
              ) : null}
              <Text style={dialogStyles.title}>{t(language, 'tutorialStepDone')}</Text>
            </View>
            <Text style={dialogStyles.text}>{t(language, step.successKey)}</Text>
            {isLastStep ? (
              <>
                <GameButton
                  label={t(language, 'tutorialStartCampaign')}
                  onPress={() => navigation.replace('Campaign')}
                />
                <GameButton
                  label={t(language, 'backToMenu')}
                  onPress={() => navigation.navigate('Home')}
                  variant="secondary"
                />
              </>
            ) : (
              <GameButton label={t(language, 'tutorialNextStep')} onPress={onNext} />
            )}
          </ChunkyCard>
        </View>
      </Modal>
    </View>
  );
}

export function TutorialScreen({ navigation }: Props) {
  const styles = useStyles();
  const { markTutorialSeen } = useProgress();
  const [stepIndex, setStepIndex] = useState(0);
  const { height, width } = useWindowDimensions();
  const step = TUTORIAL_STEPS[stepIndex]!;

  // Opening it once is enough: it never starts by itself again, even if skipped.
  useEffect(() => {
    void markTutorialSeen();
  }, [markTutorialSeen]);

  return (
    <View style={styles.root}>
      <GameBackdrop height={height} width={width} zoneIndex={0} />
      <SafeAreaView style={styles.safeArea}>
        <TutorialStepBoard
          key={step.puzzle.id}
          navigation={navigation}
          onNext={() => setStepIndex((index) => index + 1)}
          step={step}
          stepIndex={stepIndex}
        />
      </SafeAreaView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    backgroundColor: c.skyMid,
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  content: {
    alignSelf: 'center',
    flex: 1,
    gap: theme.spacing.sm,
    justifyContent: 'space-between',
    paddingBottom: theme.spacing.md,
    paddingTop: theme.spacing.sm,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 60,
    justifyContent: 'space-between',
  },
  headerTitle: {
    alignItems: 'center',
    bottom: 0,
    justifyContent: 'center',
    left: 70,
    position: 'absolute',
    right: 70,
    top: 0,
  },
  titleRibbon: {
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 3,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  title: {
    color: c.white,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.5,
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  },
  stepPill: {
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2,
    marginTop: -3,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  stepText: {
    color: c.text,
    fontSize: 11,
    fontWeight: '900',
  },
  skipButton: {
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 14,
    borderWidth: 2.5,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  skipText: {
    color: c.text,
    fontSize: 13,
    fontWeight: '900',
  },
  lesson: {
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 16,
    borderWidth: 2.5,
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  lessonTitle: {
    color: c.accentText,
    fontSize: 16,
    fontWeight: '900',
  },
  lessonBody: {
    color: c.text,
    fontSize: 14,
    lineHeight: 19,
  },
  loading: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  loadingText: {
    color: c.text,
    fontSize: 16,
    fontWeight: '900',
  },
  dialog: {
    maxWidth: 380,
  },
}));
