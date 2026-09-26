import { ReactNode, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { AppLanguage, t } from '../app/locale';
import { FEATURES } from '../app/features';
import { remindersSupported, requestReminderPermission } from '../app/reminders';
import { theme } from '../app/theme';
import { playSound } from '../game/sounds';
import { useProgress } from '../state/ProgressProvider';
import { REMINDER_HOURS } from '../storage/progressStorage';
import { dialogStyles } from './dialogStyles';
import { ChunkyCard, ChunkyFrame, GameButton, Medallion, MenuIcon } from './GameMenu';

const c = theme.menu;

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
    <View style={[dialogStyles.section, styles.switchRow]}>
      <View style={styles.switchCopy}>
        <Text style={styles.label}>{label}</Text>
        <Text style={dialogStyles.sectionText}>{description}</Text>
      </View>
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="switch"
        accessibilityState={{ checked: enabled }}
        onPress={onToggle}
        style={styles.switchToggle}
      >
        <View style={[styles.switchTrack, enabled ? styles.switchTrackEnabled : undefined]}>
          <View style={[styles.switchThumb, enabled ? styles.switchThumbEnabled : undefined]} />
        </View>
        <Text style={styles.switchValue}>{t(language, enabled ? 'enabled' : 'disabled')}</Text>
      </Pressable>
    </View>
  );
}

/** Row of mutually exclusive choices, like the language or the reminder hour. */
function OptionRow<T extends string | number>({
  onSelect,
  options,
  selected,
}: {
  onSelect: (value: T) => void;
  options: readonly { value: T; label: string }[];
  selected: T;
}) {
  return (
    <View style={styles.options}>
      {options.map(({ label, value }) => {
        const isSelected = value === selected;
        return (
          <Pressable
            accessibilityLabel={label}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            key={String(value)}
            onPress={() => onSelect(value)}
            style={styles.option}
          >
            {({ pressed }) => (
              <ChunkyFrame
                depth={5}
                edge={isSelected ? c.dailyEdge : c.settingsEdge}
                face={isSelected ? c.dailyFace : c.white}
                pressed={pressed || isSelected}
                radius={14}
                style={styles.optionFace}
              >
                <Text style={[styles.optionText, isSelected ? styles.optionTextSelected : undefined]}>
                  {label}
                </Text>
              </ChunkyFrame>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Game preferences, opened from the home screen and from a puzzle. `children`
 * adds screen-specific actions at the end, such as resetting the level.
 */
export function SettingsDialog({
  children,
  onClose,
  onReplayTutorial,
  visible,
}: {
  children?: ReactNode;
  onClose: () => void;
  onReplayTutorial?: () => void;
  visible: boolean;
}) {
  const progress = useProgress();
  const { language, reminderEnabled, reminderHour, soundEnabled, vibrationEnabled } =
    progress.progress.settings;
  const { height } = useWindowDimensions();
  const [reminderMessage, setReminderMessage] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setReminderMessage(null);
    }
  }, [visible]);

  const toggleReminder = async () => {
    if (reminderEnabled) {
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

  return (
    <Modal
      accessibilityViewIsModal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible={visible}
    >
      <View style={dialogStyles.modalBackdrop}>
        <Pressable accessible={false} onPress={onClose} style={StyleSheet.absoluteFill} />
        <ChunkyCard style={{ maxHeight: height * 0.9 }}>
          <ScrollView
            contentContainerStyle={dialogStyles.scrollContent}
            showsVerticalScrollIndicator={false}
            style={dialogStyles.scroll}
          >
            <View style={dialogStyles.header}>
              <Medallion>
                <MenuIcon kind="settings" size={32} />
              </Medallion>
              <Text style={dialogStyles.title}>{t(language, 'settingsTitle')}</Text>
            </View>

            <View style={dialogStyles.section}>
              <Text style={styles.label}>{t(language, 'language')}</Text>
              <OptionRow
                onSelect={(option: AppLanguage) => void progress.setLanguage(option)}
                options={[
                  { value: 'fr', label: t(language, 'languageFrench') },
                  { value: 'en', label: t(language, 'languageEnglish') },
                ]}
                selected={language}
              />
            </View>

            <SettingSwitch
              description={t(language, 'soundDescription')}
              enabled={soundEnabled}
              label={t(language, 'sound')}
              language={language}
              onToggle={() => {
                void progress.setSoundEnabled(!soundEnabled);
                // Enabling plays a click so the player hears what they turned on.
                playSound('tap', !soundEnabled);
              }}
            />

            <SettingSwitch
              description={t(language, 'vibrationDescription')}
              enabled={vibrationEnabled}
              label={t(language, 'vibration')}
              language={language}
              onToggle={() => void progress.setVibrationEnabled(!vibrationEnabled)}
            />

            {FEATURES.dailyReminders ? (
              <View style={styles.reminderGroup}>
                <SettingSwitch
                  description={t(language, 'reminderDescription')}
                  enabled={reminderEnabled}
                  label={t(language, 'reminder')}
                  language={language}
                  onToggle={() => void toggleReminder()}
                />
                {reminderEnabled ? (
                  <OptionRow
                    onSelect={(hour: number) => void progress.setReminder(true, hour)}
                    options={REMINDER_HOURS.map((hour) => ({
                      value: hour,
                      label: t(language, 'reminderHour', { hour }),
                    }))}
                    selected={reminderHour}
                  />
                ) : null}
                {reminderMessage ? (
                  <Text style={styles.reminderMessage}>{reminderMessage}</Text>
                ) : null}
              </View>
            ) : null}

            {onReplayTutorial ? (
              <GameButton
                label={t(language, 'tutorialReplay')}
                onPress={onReplayTutorial}
                variant="secondary"
              />
            ) : null}

            {children}
          </ScrollView>
          <GameButton
            accessibilityLabel={t(language, 'closeSettings')}
            label={t(language, 'continue')}
            onPress={onClose}
          />
        </ChunkyCard>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  label: {
    color: c.outline,
    fontSize: 15,
    fontWeight: '900',
  },
  options: {
    flexDirection: 'row',
    gap: 8,
  },
  option: {
    flex: 1,
  },
  optionFace: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
  },
  optionText: {
    color: c.outline,
    fontSize: 14,
    fontWeight: '900',
  },
  optionTextSelected: {
    color: c.white,
  },
  switchRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  switchCopy: {
    flex: 1,
    gap: 3,
  },
  switchToggle: {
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
  switchValue: {
    color: c.outline,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  reminderGroup: {
    gap: 8,
  },
  reminderMessage: {
    color: c.trainRedDark,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    textAlign: 'center',
  },
});
