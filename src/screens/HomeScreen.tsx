import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import {
  AppState,
  AppStateStatus,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { AppLanguage, t, translateStorageError } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import { HomeHeroArtwork } from '../components/HomeHeroArtwork';
import { CAMPAIGN_PUZZLE_IDS } from '../content/campaign';
import { getDailySelectionForDate } from '../content/daily';
import { useProgress } from '../state/ProgressProvider';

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

function MenuIcon({
  color,
  kind,
  size = 24,
}: {
  color: string;
  kind: 'campaign' | 'daily' | 'settings';
  size?: number;
}) {
  return (
    <Svg height={size} viewBox="0 0 24 24" width={size}>
      {kind === 'campaign' ? (
        <>
          <Path
            d="M3 19 H21 M4 16 L9 11 L13 14 L20 6"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2.2}
          />
          <Circle cx={4} cy={16} fill={color} r={1.6} />
          <Circle cx={9} cy={11} fill={color} r={1.6} />
          <Circle cx={13} cy={14} fill={color} r={1.6} />
          <Circle cx={20} cy={6} fill={color} r={1.6} />
        </>
      ) : null}
      {kind === 'daily' ? (
        <>
          <Rect
            fill="none"
            height={17}
            rx={3}
            stroke={color}
            strokeWidth={2}
            width={18}
            x={3}
            y={4}
          />
          <Path
            d="M7 2.5 V7 M17 2.5 V7 M3.5 9.5 H20.5 M7.5 13 H9 M12 13 H13.5 M16.5 13 H18 M7.5 16.5 H9 M12 16.5 H13.5"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeWidth={1.8}
          />
        </>
      ) : null}
      {kind === 'settings' ? (
        <>
          <Path
            d="M12 8 A4 4 0 1 0 12 16 A4 4 0 0 0 12 8 M12 2.5 V5 M12 19 V21.5 M4.9 4.9 L6.7 6.7 M17.3 17.3 L19.1 19.1 M2.5 12 H5 M19 12 H21.5 M4.9 19.1 L6.7 17.3 M17.3 6.7 L19.1 4.9"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
          />
        </>
      ) : null}
    </Svg>
  );
}

function HomeSettingsModal({
  language,
  onClose,
  setLanguage,
  setVibrationEnabled,
  vibrationEnabled,
  visible,
}: {
  language: AppLanguage;
  onClose: () => void;
  setLanguage: (language: AppLanguage) => Promise<boolean>;
  setVibrationEnabled: (enabled: boolean) => Promise<boolean>;
  vibrationEnabled: boolean;
  visible: boolean;
}) {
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
        <View style={styles.settingsCard}>
          <View style={styles.settingsHeader}>
            <View style={styles.settingsBadge}>
              <MenuIcon color={theme.home.navy} kind="settings" size={25} />
            </View>
            <View style={styles.settingsHeaderCopy}>
              <Text style={styles.settingsEyebrow}>{t(language, 'settingsTitle')}</Text>
              <Text style={styles.settingsHeaderDescription}>
                {t(language, 'homeSettingsDescription')}
              </Text>
            </View>
          </View>

          <View style={styles.settingsSection}>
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
                    onPress={() => void setLanguage(option)}
                    style={({ pressed }) => [
                      styles.languageOption,
                      selected ? styles.languageOptionSelected : undefined,
                      pressed ? styles.optionPressed : undefined,
                    ]}
                  >
                    <Text
                      style={[
                        styles.languageOptionText,
                        selected ? styles.languageOptionTextSelected : undefined,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.settingsSection}>
            <View style={styles.vibrationRow}>
              <View style={styles.settingsCopy}>
                <Text style={styles.settingsLabel}>{t(language, 'vibration')}</Text>
                <Text style={styles.settingsDescription}>
                  {t(language, 'vibrationDescription')}
                </Text>
              </View>
              <Pressable
                accessibilityLabel={t(language, 'vibration')}
                accessibilityRole="switch"
                accessibilityState={{ checked: vibrationEnabled }}
                onPress={() => void setVibrationEnabled(!vibrationEnabled)}
                style={styles.vibrationToggle}
              >
                <View
                  style={[
                    styles.switchTrack,
                    vibrationEnabled ? styles.switchTrackEnabled : undefined,
                  ]}
                >
                  <View
                    style={[
                      styles.switchThumb,
                      vibrationEnabled ? styles.switchThumbEnabled : undefined,
                    ]}
                  />
                </View>
                <Text style={styles.vibrationValue}>
                  {t(language, vibrationEnabled ? 'enabled' : 'disabled')}
                </Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            accessibilityLabel={t(language, 'closeSettings')}
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [
              styles.settingsCloseButton,
              pressed ? styles.settingsCloseButtonPressed : undefined,
            ]}
          >
            <Text style={styles.settingsCloseText}>{t(language, 'continue')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export function HomeScreen({ navigation }: Props) {
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const daily = useCurrentDailySelection();
  const [showSettings, setShowSettings] = useState(false);
  const currentDailyBestTime = progress.progress.dailyBestTimes[daily.date];
  const dailyDone =
    progress.isDailyCompleted(daily.date) && currentDailyBestTime !== undefined;
  const dailyDraft = progress.getDailyDraft(daily.date, daily.puzzleId);
  const completedCampaignCount = CAMPAIGN_PUZZLE_IDS.filter((id) =>
    progress.isCampaignCompleted(id),
  ).length;
  const dailyStatus = getDailyStatus(dailyDone, Boolean(dailyDraft), language);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <HomeHeroArtwork />
          <View pointerEvents="none" style={styles.heroCopy}>
            <View style={styles.heroEyebrowPill}>
              <View style={styles.heroEyebrowDot} />
              <Text style={styles.heroEyebrow}>{t(language, 'homeEyebrow')}</Text>
            </View>
            <View
              accessibilityLabel="Train Track"
              accessibilityRole="header"
              accessible
              style={styles.brandTitle}
            >
              <Text accessible={false} style={styles.brandTrain}>
                TRAIN
              </Text>
              <Text accessible={false} style={styles.brandTrack}>
                TRACK
              </Text>
            </View>
            <Text style={styles.heroTagline}>{t(language, 'homeTitle')}</Text>
          </View>
          <View style={styles.routeStamp}>
            <View style={styles.routeStampDot} />
            <Text style={styles.routeStampText}>{t(language, 'campaignRouteLabel')}</Text>
          </View>
        </View>

        <View style={styles.optionsHeading}>
          <View style={styles.optionsHeadingMark} />
          <Text style={styles.optionsHeadingText}>{t(language, 'arcadeChooseMode')}</Text>
          <View style={styles.optionsHeadingLine} />
        </View>

        <Pressable
          accessibilityLabel={t(language, 'playCampaign')}
          accessibilityHint={t(language, 'campaignStopsProgress', {
            completed: completedCampaignCount,
            total: CAMPAIGN_PUZZLE_IDS.length,
          })}
          accessibilityRole="button"
          accessibilityState={{ disabled: progress.isLoading }}
          disabled={progress.isLoading}
          onPress={() => navigation.navigate('Campaign')}
          style={({ pressed }) => [
            styles.campaignButton,
            pressed ? styles.campaignButtonPressed : undefined,
            progress.isLoading ? styles.disabled : undefined,
          ]}
        >
          <View style={styles.campaignIcon}>
            <MenuIcon color={theme.home.yellow} kind="campaign" size={27} />
          </View>
          <View style={styles.campaignButtonCopy}>
            <Text style={styles.campaignMode}>{t(language, 'campaignModeLabel')}</Text>
            <Text style={styles.campaignTitle}>{t(language, 'campaign')}</Text>
            <Text style={styles.campaignMeta}>
              {t(language, 'campaignStopsProgress', {
                completed: completedCampaignCount,
                total: CAMPAIGN_PUZZLE_IDS.length,
              })}
            </Text>
          </View>
          <Text style={styles.campaignArrow}>›</Text>
        </Pressable>

        <Pressable
          accessibilityLabel={t(language, 'dailyPuzzle')}
          accessibilityHint={dailyStatus}
          accessibilityRole="button"
          accessibilityState={{ disabled: progress.isLoading }}
          disabled={progress.isLoading}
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
          style={({ pressed }) => [
            styles.dailyButton,
            pressed ? styles.dailyButtonPressed : undefined,
            progress.isLoading ? styles.disabled : undefined,
          ]}
        >
          <View style={styles.dateStamp}>
            <Text style={styles.dateMonth}>{daily.date.slice(5, 7)}</Text>
            <Text style={styles.dateDay}>{daily.date.slice(8, 10)}</Text>
          </View>
          <View style={styles.dailyCopy}>
            <View style={styles.dailyTopRow}>
              <Text style={styles.dailyMode}>{t(language, 'dailyModeLabel')}</Text>
              <View style={styles.dailyStatus}>
                <View
                  style={[
                    styles.dailyStatusLight,
                    {
                      backgroundColor: dailyDone
                        ? theme.home.green
                        : dailyDraft
                          ? theme.home.yellow
                          : theme.home.skyDeep,
                    },
                  ]}
                />
                <Text style={styles.dailyStatusText}>{dailyStatus}</Text>
              </View>
            </View>
            <Text style={styles.dailyTitle}>{t(language, 'dailyPuzzle')}</Text>
            <Text style={styles.dailyMeta}>{daily.date}</Text>
          </View>
          <View style={styles.dailyArrow}>
            <Text style={styles.dailyArrowText}>›</Text>
          </View>
        </Pressable>

        <Pressable
          accessibilityLabel={t(language, 'settings')}
          accessibilityHint={t(language, 'homeSettingsDescription')}
          accessibilityRole="button"
          onPress={() => setShowSettings(true)}
          style={({ pressed }) => [
            styles.settingsButton,
            pressed ? styles.settingsButtonPressed : undefined,
          ]}
        >
          <View style={styles.settingsButtonIcon}>
            <MenuIcon color={theme.home.navy} kind="settings" size={23} />
          </View>
          <View style={styles.settingsButtonCopy}>
            <Text style={styles.settingsButtonTitle}>{t(language, 'settings')}</Text>
            <Text style={styles.settingsButtonDescription}>
              {t(language, 'homeSettingsDescription')}
            </Text>
          </View>
          <Text style={styles.settingsButtonArrow}>›</Text>
        </Pressable>

        {progress.storageError ? (
          <Text style={styles.storageWarning}>
            {translateStorageError(progress.storageError, language)}
          </Text>
        ) : null}
        <View style={styles.offlineNoteRow}>
          <View style={styles.offlineLamp} />
          <Text style={styles.offlineNote}>{t(language, 'offlineNote')}</Text>
        </View>
      </ScrollView>

      <HomeSettingsModal
        language={language}
        onClose={() => setShowSettings(false)}
        setLanguage={progress.setLanguage}
        setVibrationEnabled={progress.setVibrationEnabled}
        vibrationEnabled={progress.progress.settings.vibrationEnabled}
        visible={showSettings}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: theme.home.skyLight,
    flex: 1,
  },
  content: {
    alignSelf: 'center',
    gap: 12,
    maxWidth: 540,
    padding: 14,
    paddingBottom: 26,
    width: '100%',
  },
  hero: {
    backgroundColor: theme.home.sky,
    borderColor: theme.home.paper,
    borderRadius: 24,
    borderWidth: 2,
    height: 370,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: theme.home.shadow,
    shadowOffset: { height: 6, width: 0 },
    shadowOpacity: 0.24,
    shadowRadius: 0,
    elevation: 5,
  },
  heroCopy: {
    left: 18,
    position: 'absolute',
    top: 17,
    zIndex: 2,
  },
  heroEyebrowPill: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 253, 248, 0.82)',
    borderColor: 'rgba(25, 58, 87, 0.25)',
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  heroEyebrowDot: {
    backgroundColor: theme.home.coral,
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  heroEyebrow: {
    color: theme.home.navy,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  brandTitle: {
    alignItems: 'flex-start',
    marginLeft: -2,
    marginTop: 2,
    transform: [{ rotate: '-3deg' }],
  },
  brandTrain: {
    color: '#FFFDF6',
    fontSize: 44,
    fontWeight: '900',
    letterSpacing: -2.5,
    lineHeight: 43,
    textShadowColor: theme.home.navy,
    textShadowOffset: { height: 5, width: 3 },
    textShadowRadius: 0,
  },
  brandTrack: {
    color: theme.home.yellow,
    fontSize: 46,
    fontWeight: '900',
    letterSpacing: -2.8,
    lineHeight: 44,
    textShadowColor: theme.home.coral,
    textShadowOffset: { height: 5, width: 3 },
    textShadowRadius: 0,
  },
  heroTagline: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 253, 248, 0.9)',
    borderRadius: 8,
    color: theme.home.navy,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 5,
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  routeStamp: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 253, 248, 0.9)',
    borderColor: theme.home.navy,
    borderRadius: 7,
    borderWidth: 1,
    bottom: 13,
    flexDirection: 'row',
    gap: 6,
    maxWidth: '55%',
    paddingHorizontal: 8,
    paddingVertical: 5,
    position: 'absolute',
    right: 12,
    zIndex: 3,
  },
  routeStampDot: {
    backgroundColor: theme.home.coral,
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  routeStampText: {
    color: theme.home.navy,
    flexShrink: 1,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  optionsHeading: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
    paddingHorizontal: 2,
  },
  optionsHeadingMark: {
    backgroundColor: theme.home.coral,
    borderColor: theme.home.navy,
    borderRadius: 3,
    borderWidth: 1,
    height: 9,
    transform: [{ rotate: '45deg' }],
    width: 9,
  },
  optionsHeadingText: {
    color: theme.home.navy,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  optionsHeadingLine: {
    backgroundColor: theme.home.line,
    flex: 1,
    height: 1,
  },
  campaignButton: {
    alignItems: 'center',
    backgroundColor: theme.home.yellow,
    borderBottomColor: theme.home.coral,
    borderBottomWidth: 6,
    borderColor: theme.home.navy,
    borderRadius: 12,
    borderWidth: 2,
    flexDirection: 'row',
    gap: 11,
    minHeight: 87,
    paddingHorizontal: 12,
    paddingVertical: 9,
    shadowColor: theme.home.shadow,
    shadowOffset: { height: 3, width: 0 },
    shadowOpacity: 0.2,
    shadowRadius: 0,
    elevation: 4,
  },
  campaignButtonPressed: {
    borderBottomWidth: 2,
    transform: [{ translateY: 3 }],
  },
  campaignIcon: {
    alignItems: 'center',
    backgroundColor: theme.home.navy,
    borderColor: theme.home.paper,
    borderRadius: 10,
    borderWidth: 2,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  campaignButtonCopy: {
    flex: 1,
    gap: 1,
  },
  campaignMode: {
    color: theme.home.navy,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
  },
  campaignTitle: {
    color: theme.home.navy,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  campaignMeta: {
    color: '#3F596B',
    fontSize: 9,
    fontWeight: '800',
  },
  campaignArrow: {
    color: theme.home.navy,
    fontSize: 29,
    fontWeight: '900',
    marginRight: 2,
  },
  dailyButton: {
    alignItems: 'center',
    backgroundColor: theme.home.paper,
    borderBottomColor: theme.home.skyDeep,
    borderBottomWidth: 5,
    borderColor: theme.home.navy,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 84,
    padding: 9,
  },
  dailyButtonPressed: {
    borderBottomWidth: 1,
    transform: [{ translateY: 3 }],
  },
  dateStamp: {
    alignItems: 'center',
    backgroundColor: '#DDF4FC',
    borderColor: theme.home.skyDeep,
    borderRadius: 8,
    borderWidth: 1,
    height: 63,
    justifyContent: 'center',
    width: 54,
  },
  dateMonth: {
    color: theme.home.skyDeep,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  dateDay: {
    color: theme.home.navy,
    fontSize: 28,
    fontWeight: '900',
    lineHeight: 30,
  },
  dailyCopy: {
    flex: 1,
    gap: 2,
  },
  dailyTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dailyMode: {
    color: theme.home.skyDeep,
    flexShrink: 1,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  dailyStatus: {
    alignItems: 'center',
    backgroundColor: '#F0F8F8',
    borderColor: theme.home.line,
    borderRadius: 5,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  dailyStatusLight: {
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  dailyStatusText: {
    color: theme.home.navy,
    fontSize: 7,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  dailyTitle: {
    color: theme.home.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  dailyMeta: {
    color: theme.home.muted,
    fontSize: 9,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
  },
  dailyArrow: {
    alignItems: 'center',
    backgroundColor: theme.home.sky,
    borderColor: theme.home.navy,
    borderRadius: 8,
    borderWidth: 1,
    height: 33,
    justifyContent: 'center',
    width: 33,
  },
  dailyArrowText: {
    color: theme.home.navy,
    fontSize: 26,
    fontWeight: '900',
    lineHeight: 30,
    marginTop: -2,
  },
  settingsButton: {
    alignItems: 'center',
    backgroundColor: '#ECF7FA',
    borderBottomColor: '#92BDCE',
    borderBottomWidth: 4,
    borderColor: theme.home.line,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 69,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  settingsButtonPressed: {
    borderBottomWidth: 1,
    transform: [{ translateY: 2 }],
  },
  settingsButtonIcon: {
    alignItems: 'center',
    backgroundColor: theme.home.paper,
    borderColor: theme.home.line,
    borderRadius: 8,
    borderWidth: 1,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  settingsButtonCopy: {
    flex: 1,
    gap: 2,
  },
  settingsButtonTitle: {
    color: theme.home.navy,
    fontSize: 15,
    fontWeight: '900',
  },
  settingsButtonDescription: {
    color: theme.home.muted,
    fontSize: 9,
    fontWeight: '700',
  },
  settingsButtonArrow: {
    color: theme.home.navy,
    fontSize: 26,
    fontWeight: '900',
    marginRight: 3,
  },
  disabled: {
    opacity: 0.5,
  },
  storageWarning: {
    color: theme.home.coral,
    fontSize: theme.text.small,
    lineHeight: 18,
  },
  offlineNoteRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    paddingTop: 1,
  },
  offlineLamp: {
    backgroundColor: theme.home.green,
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  offlineNote: {
    color: theme.home.muted,
    flexShrink: 1,
    fontSize: 9,
  },
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(18, 43, 63, 0.58)',
    flex: 1,
    justifyContent: 'center',
    padding: 18,
  },
  settingsCard: {
    alignSelf: 'center',
    backgroundColor: theme.home.paper,
    borderBottomColor: theme.home.skyDeep,
    borderBottomWidth: 6,
    borderColor: theme.home.navy,
    borderRadius: 18,
    borderWidth: 2,
    gap: 13,
    maxWidth: 440,
    padding: 17,
    width: '100%',
    shadowColor: theme.home.navy,
    shadowOffset: { height: 6, width: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 0,
    elevation: 9,
  },
  settingsHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 11,
  },
  settingsBadge: {
    alignItems: 'center',
    backgroundColor: theme.home.yellow,
    borderColor: theme.home.navy,
    borderRadius: 11,
    borderWidth: 1,
    height: 45,
    justifyContent: 'center',
    width: 45,
  },
  settingsHeaderCopy: {
    flex: 1,
    gap: 2,
  },
  settingsEyebrow: {
    color: theme.home.navy,
    fontSize: 21,
    fontWeight: '900',
  },
  settingsHeaderDescription: {
    color: theme.home.muted,
    fontSize: 10,
    fontWeight: '700',
  },
  settingsSection: {
    backgroundColor: '#EDF7FA',
    borderColor: theme.home.line,
    borderRadius: 11,
    borderWidth: 1,
    gap: 9,
    padding: 12,
  },
  settingsLabel: {
    color: theme.home.navy,
    fontSize: 13,
    fontWeight: '900',
  },
  languageOptions: {
    flexDirection: 'row',
    gap: 8,
  },
  languageOption: {
    alignItems: 'center',
    backgroundColor: theme.home.paper,
    borderColor: theme.home.line,
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 40,
  },
  languageOptionSelected: {
    backgroundColor: theme.home.navy,
    borderColor: theme.home.navy,
  },
  languageOptionText: {
    color: theme.home.navy,
    fontSize: 12,
    fontWeight: '800',
  },
  languageOptionTextSelected: {
    color: theme.home.paper,
  },
  optionPressed: {
    opacity: 0.7,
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
  settingsDescription: {
    color: theme.home.muted,
    fontSize: 10,
    lineHeight: 15,
  },
  vibrationToggle: {
    alignItems: 'center',
    gap: 5,
    minWidth: 58,
  },
  switchTrack: {
    backgroundColor: '#D6E3E8',
    borderColor: theme.home.navy,
    borderRadius: 15,
    borderWidth: 1,
    height: 28,
    justifyContent: 'center',
    padding: 3,
    width: 51,
  },
  switchTrackEnabled: {
    backgroundColor: theme.home.green,
  },
  switchThumb: {
    backgroundColor: theme.home.paper,
    borderColor: theme.home.navy,
    borderRadius: 10,
    borderWidth: 1,
    height: 19,
    width: 19,
  },
  switchThumbEnabled: {
    alignSelf: 'flex-end',
  },
  vibrationValue: {
    color: theme.home.navy,
    fontSize: 9,
    fontWeight: '900',
  },
  settingsCloseButton: {
    alignItems: 'center',
    backgroundColor: theme.home.yellow,
    borderBottomColor: theme.home.coral,
    borderBottomWidth: 4,
    borderColor: theme.home.navy,
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 47,
  },
  settingsCloseButtonPressed: {
    borderBottomWidth: 1,
    transform: [{ translateY: 2 }],
  },
  settingsCloseText: {
    color: theme.home.navy,
    fontSize: 14,
    fontWeight: '900',
  },
});
