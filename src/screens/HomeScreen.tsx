import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  AppStateStatus,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppLanguage, t, translateStorageError } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import {
  ChunkyFrame,
  GameButton,
  GameLogo,
  MenuButton,
  MenuIcon,
  MenuTile,
} from '../components/GameMenu';
import { remindersSupported, requestReminderPermission } from '../app/reminders';
import { REMINDER_HOURS } from '../storage/progressStorage';
import { RailStage, SkyBackdrop } from '../components/HomeScene';
import { useReduceMotion } from '../components/menuMotion';
import { CAMPAIGN_PUZZLE_IDS } from '../content/campaign';
import { getDailySelectionForDate } from '../content/daily';
import { playSound } from '../game/sounds';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

const c = theme.menu;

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
      <View style={styles.vibrationCopy}>
        <Text style={styles.dialogLabel}>{label}</Text>
        <Text style={styles.dialogDescription}>{description}</Text>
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

function HomeSettingsModal({
  language,
  onClose,
  onReplayTutorial,
  onSelectReminderHour,
  onToggleReminder,
  reminderEnabled,
  reminderHour,
  reminderMessage,
  setLanguage,
  setSoundEnabled,
  setVibrationEnabled,
  soundEnabled,
  vibrationEnabled,
  visible,
}: {
  language: AppLanguage;
  onClose: () => void;
  onReplayTutorial: () => void;
  onSelectReminderHour: (hour: number) => void;
  onToggleReminder: () => void;
  reminderEnabled: boolean;
  reminderHour: number;
  reminderMessage: string | null;
  setLanguage: (language: AppLanguage) => Promise<boolean>;
  setSoundEnabled: (enabled: boolean) => Promise<boolean>;
  setVibrationEnabled: (enabled: boolean) => Promise<boolean>;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  visible: boolean;
}) {
  const { height } = useWindowDimensions();
  return (
    <Modal
      accessibilityViewIsModal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible={visible}
    >
      <View style={styles.modalBackdrop}>
        <Pressable
          accessible={false}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.dialog, { maxHeight: height * 0.9 }]}>
          <ChunkyFrame
            depth={8}
            edge={c.settingsEdge}
            face={c.settingsFace}
            frameStyle={styles.shrink}
            pressed={false}
            radius={26}
            style={[styles.dialogFace, styles.shrink]}
          >
            <ScrollView
              contentContainerStyle={styles.dialogScrollContent}
              showsVerticalScrollIndicator={false}
              style={styles.shrink}
            >
              <View style={styles.dialogHeader}>
                <View style={styles.dialogMedallion}>
                  <MenuIcon kind="settings" size={34} />
                </View>
                <View style={styles.dialogHeaderCopy}>
                  <Text style={styles.dialogTitle}>{t(language, 'settingsTitle')}</Text>
                  <Text style={styles.dialogSubtitle}>
                    {t(language, 'homeSettingsDescription')}
                  </Text>
                </View>
              </View>

              <View style={styles.dialogSection}>
                <Text style={styles.dialogLabel}>{t(language, 'language')}</Text>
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
                        onPress={() => void setLanguage(option)}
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
                  void setSoundEnabled(!soundEnabled);
                  // Enabling plays a click so the player hears what they turned on.
                  playSound('tap', !soundEnabled);
                }}
              />

              <SettingSwitch
                description={t(language, 'vibrationDescription')}
                enabled={vibrationEnabled}
                label={t(language, 'vibration')}
                language={language}
                onToggle={() => void setVibrationEnabled(!vibrationEnabled)}
              />

              <View style={styles.reminderGroup}>
                <SettingSwitch
                  description={t(language, 'reminderDescription')}
                  enabled={reminderEnabled}
                  label={t(language, 'reminder')}
                  language={language}
                  onToggle={onToggleReminder}
                />
                {reminderEnabled ? (
                  <View style={styles.languageOptions}>
                    {REMINDER_HOURS.map((hour) => {
                      const selected = hour === reminderHour;
                      const label = t(language, 'reminderHour', { hour });
                      return (
                        <Pressable
                          accessibilityLabel={label}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          key={hour}
                          onPress={() => onSelectReminderHour(hour)}
                          style={styles.languageOption}
                        >
                          {({ pressed }) => (
                            <ChunkyFrame
                              depth={4}
                              edge={selected ? c.dailyEdge : c.settingsEdge}
                              face={selected ? c.dailyFace : c.white}
                              pressed={pressed || selected}
                              radius={12}
                              style={styles.hourOptionFace}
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
                ) : null}
                {reminderMessage ? (
                  <Text style={styles.reminderMessage}>{reminderMessage}</Text>
                ) : null}
              </View>

              <GameButton
                label={t(language, 'tutorialReplay')}
                onPress={onReplayTutorial}
                variant="secondary"
              />
            </ScrollView>

            <Pressable
              accessibilityLabel={t(language, 'closeSettings')}
              accessibilityRole="button"
              onPress={onClose}
            >
              {({ pressed }) => (
                <ChunkyFrame
                  depth={6}
                  edge={c.campaignEdge}
                  face={c.campaignFace}
                  pressed={pressed}
                  radius={18}
                  style={styles.continueFace}
                >
                  <Text style={styles.continueText}>{t(language, 'continue')}</Text>
                </ChunkyFrame>
              )}
            </Pressable>
          </ChunkyFrame>
        </View>
      </View>
    </Modal>
  );
}

export function HomeScreen({ navigation }: Props) {
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const daily = useCurrentDailySelection();
  const reduceMotion = useReduceMotion();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const [stageHeight, setStageHeight] = useState(220);
  const [showSettings, setShowSettings] = useState(false);
  const [reminderMessage, setReminderMessage] = useState<string | null>(null);
  const toggleReminder = async () => {
    if (progress.progress.settings.reminderEnabled) {
      setReminderMessage(null);
      await progress.setReminder(false);
      return;
    }
    if (!remindersSupported()) {
      setReminderMessage(t(language, 'reminderUnavailable'));
      return;
    }
    if (!(await requestReminderPermission())) {
      setReminderMessage(t(language, 'reminderDenied'));
      return;
    }
    setReminderMessage(null);
    await progress.setReminder(true);
  };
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
  const logoWidth = Math.min(windowWidth - 48, 340, windowHeight * 0.36);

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

      <View
        onLayout={(event) => setStageHeight(event.nativeEvent.layout.height)}
        style={styles.stage}
      >
        <RailStage animated={animated} height={stageHeight} width={windowWidth} />
      </View>

      <SafeAreaView edges={['bottom']} style={styles.ground}>
        <View style={styles.menu}>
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

          <View style={styles.tiles}>
            <MenuTile
              accessibilityHint={t(language, 'archiveSubtitle')}
              edge={c.dailyEdge}
              face={c.white}
              icon="archive"
              label={t(language, 'archiveTitle')}
              onPress={() => navigation.navigate('DailyArchive')}
            />
            <MenuTile
              accessibilityHint={t(language, 'statsSubtitle')}
              edge={c.statusDone}
              face={c.white}
              icon="stats"
              label={t(language, 'statsTitle')}
              onPress={() => navigation.navigate('Stats')}
            />
            <MenuTile
              accessibilityHint={t(language, 'homeSettingsDescription')}
              accessibilityLabel={t(language, 'settings')}
              edge={c.settingsEdge}
              face={c.white}
              icon="settings"
              label={t(language, 'settingsTitle')}
              onPress={() => {
                setReminderMessage(null);
                setShowSettings(true);
              }}
            />
          </View>

          {progress.storageError ? (
            <Text style={styles.storageWarning}>
              {translateStorageError(progress.storageError, language)}
            </Text>
          ) : null}
        </View>
      </SafeAreaView>

      <HomeSettingsModal
        language={language}
        onClose={() => setShowSettings(false)}
        onSelectReminderHour={(hour) => void progress.setReminder(true, hour)}
        onToggleReminder={() => void toggleReminder()}
        reminderEnabled={progress.progress.settings.reminderEnabled}
        reminderHour={progress.progress.settings.reminderHour}
        reminderMessage={reminderMessage}
        onReplayTutorial={() => {
          setShowSettings(false);
          navigation.navigate('Tutorial');
        }}
        setLanguage={progress.setLanguage}
        setSoundEnabled={progress.setSoundEnabled}
        setVibrationEnabled={progress.setVibrationEnabled}
        soundEnabled={progress.progress.settings.soundEnabled}
        vibrationEnabled={progress.progress.settings.vibrationEnabled}
        visible={showSettings}
      />
    </View>
  );
}

const styles = StyleSheet.create({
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
  stage: {
    flex: 1,
    minHeight: 150,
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
  tiles: {
    flexDirection: 'row',
    gap: 10,
  },
  shrink: {
    flexShrink: 1,
    minHeight: 0,
  },
  dialogScrollContent: {
    gap: 14,
  },
  reminderGroup: {
    gap: 8,
  },
  hourOptionFace: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
  },
  reminderMessage: {
    color: c.trainRedDark,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    textAlign: 'center',
  },
  storageWarning: {
    backgroundColor: c.white,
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
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(12, 32, 58, 0.62)',
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  dialog: {
    maxWidth: 420,
    width: '100%',
  },
  dialogFace: {
    gap: 14,
    padding: 18,
  },
  dialogHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  dialogMedallion: {
    alignItems: 'center',
    backgroundColor: c.trainGold,
    borderColor: c.outline,
    borderRadius: 28,
    borderWidth: 3,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  dialogHeaderCopy: {
    flex: 1,
    gap: 2,
  },
  dialogTitle: {
    color: c.outline,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  dialogSubtitle: {
    color: c.outline,
    fontSize: 12,
    fontWeight: '700',
    opacity: 0.7,
  },
  dialogSection: {
    backgroundColor: c.white,
    borderColor: c.settingsEdge,
    borderRadius: 16,
    borderWidth: 2,
    gap: 10,
    padding: 12,
  },
  dialogLabel: {
    color: c.outline,
    fontSize: 15,
    fontWeight: '900',
  },
  dialogDescription: {
    color: c.outline,
    fontSize: 12,
    lineHeight: 16,
    opacity: 0.7,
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
  vibrationCopy: {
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
  continueFace: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
  },
  continueText: {
    color: c.white,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 1,
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
    textTransform: 'uppercase',
  },
});
