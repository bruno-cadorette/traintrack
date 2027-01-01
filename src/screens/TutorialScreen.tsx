import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RootStackParamList } from '../app/navigation';
import { fonts } from '../app/fonts';
import { t } from '../app/locale';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { theme } from '../app/theme';
import { ZONE_THEMES } from '../components/CampaignMap';
import { GameBackdrop } from '../components/GameBackdrop';
import { useDialogStyles } from '../components/dialogStyles';
import { Card, GameButton, IconButton, Medallion } from '../components/ui';
import { getEquippedLook } from '../content/cosmetics';
import { getHintAction, getMostObviousHint } from '../content/hints';
import { TUTORIAL_STEPS, TutorialStep } from '../content/tutorial';
import { GameToolbox } from '../game/components/GameControls';
import { PuzzleBoard } from '../game/components/PuzzleBoard';
import { playSound } from '../game/sounds';
import { useGame } from '../game/useGame';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'Tutorial'>;

const accent = ZONE_THEMES[0]!.banner;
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
  const { width } = useWindowDimensions();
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
        />
        <View pointerEvents="none" style={styles.headerTitle}>
          <Text numberOfLines={1} style={styles.title}>
            {t(language, 'tutorial')}
          </Text>
          <Text numberOfLines={1} style={styles.stepText}>
            {t(language, 'tutorialStep', {
              step: stepIndex + 1,
              total: TUTORIAL_STEPS.length,
            })}
          </Text>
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
            accent={accent}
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

      <Modal
        accessibilityViewIsModal
        animationType="fade"
        onRequestClose={isLastStep ? () => navigation.goBack() : onNext}
        transparent
        visible={solved && trainArrived}
      >
        <View style={dialogStyles.modalBackdrop}>
          <Card style={dialogStyles.compactDialog}>
            <View style={dialogStyles.header}>
              <Medallion color={c.statusDone} icon="check" tint={c.statusDoneSoft} />
              {isLastStep ? (
                <Text style={dialogStyles.eyebrow}>{t(language, 'tutorialFinished')}</Text>
              ) : null}
              <Text style={dialogStyles.title}>{t(language, 'tutorialStepDone')}</Text>
            </View>
            <Text style={dialogStyles.text}>{t(language, step.successKey)}</Text>
            {isLastStep ? (
              <>
                <GameButton
                  label={t(language, 'tutorialStartCampaign')}
                  onPress={() => navigation.popTo('Campaign')}
                />
                <GameButton
                  label={t(language, 'backToMenu')}
                  onPress={() => navigation.popToTop()}
                  variant="secondary"
                />
              </>
            ) : (
              <GameButton label={t(language, 'tutorialNextStep')} onPress={onNext} />
            )}
          </Card>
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
    backgroundColor: c.canvas,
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
    gap: 12,
  },
  headerTitle: {
    flex: 1,
  },
  title: {
    color: c.text,
    fontFamily: fonts.bold,
    fontSize: 20,
  },
  stepText: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  skipButton: {
    justifyContent: 'center',
    minHeight: 44,
    paddingLeft: 10,
  },
  skipText: {
    color: c.accentText,
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  lesson: {
    backgroundColor: c.surface,
    borderColor: c.border,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    gap: 3,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  lessonTitle: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 18,
  },
  lessonBody: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 20,
  },
  loading: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  loadingText: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
}));
