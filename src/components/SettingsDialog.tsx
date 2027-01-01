import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { AppLanguage, t, TranslationKey } from '../app/locale';
import { FEATURES } from '../app/features';
import { fonts } from '../app/fonts';
import { remindersSupported, requestReminderPermission } from '../app/reminders';
import { theme } from '../app/theme';
import { makeStyles, THEME_MODES, ThemeMode, useColors } from '../app/ThemeProvider';
import { playSound } from '../game/sounds';
import { useProgress } from '../state/ProgressProvider';
import { PLAYER_NAME_MAX_LENGTH, REMINDER_HOURS } from '../storage/progressStorage';
import { useDialogStyles } from './dialogStyles';
import { SaveTransfer } from './SaveTransfer';
import { Card, GameButton, Medallion } from './ui';

const THEME_LABEL_KEYS: Record<ThemeMode, TranslationKey> = {
  system: 'themeSystem',
  light: 'themeLight',
  dark: 'themeDark',
};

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
  const styles = useStyles();
  const dialogStyles = useDialogStyles();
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
  const styles = useStyles();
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
            style={[styles.option, isSelected ? styles.optionSelected : undefined]}
          >
            <Text style={[styles.optionText, isSelected ? styles.optionTextSelected : undefined]}>
              {label}
            </Text>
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
  const c = useColors();
  const styles = useStyles();
  const dialogStyles = useDialogStyles();
  const progress = useProgress();
  const { language, reminderEnabled, reminderHour, soundEnabled, vibrationEnabled } =
    progress.progress.settings;
  const { height } = useWindowDimensions();
  const [reminderMessage, setReminderMessage] = useState<string | null>(null);
  const savedName = progress.progress.settings.playerName;
  const [nameDraft, setNameDraft] = useState(savedName);
  // The typed name that is not saved yet; null when there is nothing to save.
  const unsavedNameRef = useRef<string | null>(null);
  const { importCount, setPlayerName } = progress;
  const saveName = useCallback(() => {
    const name = unsavedNameRef.current;
    if (name !== null) {
      unsavedNameRef.current = null;
      void setPlayerName(name);
    }
  }, [setPlayerName]);

  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    setReminderMessage(null);
    // Closing removes the field without a blur event on Android, and on the web with Escape.
    return saveName;
  }, [saveName, visible]);

  // Reopening the dialog resets the field, and so does an import, or a name
  // saved from elsewhere; typing alone never changes the saved name.
  useEffect(() => {
    if (visible) {
      unsavedNameRef.current = null;
      setNameDraft(savedName);
    }
  }, [importCount, savedName, visible]);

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
        <Card style={{ maxHeight: height * 0.9 }}>
          <ScrollView
            contentContainerStyle={dialogStyles.scrollContent}
            showsVerticalScrollIndicator={false}
            style={dialogStyles.scroll}
          >
            <View style={dialogStyles.header}>
              <Medallion icon="settings" />
              <Text style={dialogStyles.title}>{t(language, 'settingsTitle')}</Text>
            </View>

            <View style={dialogStyles.section}>
              <Text nativeID="player-name-label" style={styles.label}>
                {t(language, 'playerName')}
              </Text>
              <TextInput
                accessibilityHint={t(language, 'playerNameDescription')}
                accessibilityLabel={t(language, 'playerName')}
                accessibilityLabelledBy="player-name-label"
                autoCapitalize="words"
                autoCorrect={false}
                maxLength={PLAYER_NAME_MAX_LENGTH}
                onBlur={saveName}
                onChangeText={(name) => {
                  unsavedNameRef.current = name;
                  setNameDraft(name);
                }}
                onSubmitEditing={saveName}
                placeholder={t(language, 'playerNamePlaceholder')}
                placeholderTextColor={c.switchOff}
                returnKeyType="done"
                style={styles.nameInput}
                value={nameDraft}
              />
              <Text style={styles.nameHint}>{t(language, 'playerNameDescription')}</Text>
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

            <View style={dialogStyles.section}>
              <Text style={styles.label}>{t(language, 'theme')}</Text>
              <OptionRow
                onSelect={(mode: ThemeMode) => void progress.setThemeMode(mode)}
                options={THEME_MODES.map((mode) => ({
                  value: mode,
                  label: t(language, THEME_LABEL_KEYS[mode]),
                }))}
                selected={progress.progress.settings.themeMode}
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
              description={t(language, 'reverseDragErasesDescription')}
              enabled={progress.progress.settings.reverseDragErases}
              label={t(language, 'reverseDragErases')}
              language={language}
              onToggle={() =>
                void progress.setReverseDragErases(
                  !progress.progress.settings.reverseDragErases,
                )
              }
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

            <View style={dialogStyles.section}>
              <Text style={styles.label}>{t(language, 'saveTitle')}</Text>
              <SaveTransfer language={language} />
            </View>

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
        </Card>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  label: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  nameInput: {
    backgroundColor: c.surface,
    borderColor: c.borderStrong,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    color: c.text,
    fontFamily: fonts.medium,
    fontSize: 17,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  nameHint: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  options: {
    backgroundColor: c.surfaceSunken,
    borderRadius: theme.radius.md,
    flexDirection: 'row',
    padding: 3,
  },
  option: {
    alignItems: 'center',
    borderRadius: 9,
    flex: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 4,
  },
  optionSelected: {
    backgroundColor: c.primary,
  },
  optionText: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 15,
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
    gap: 2,
  },
  switchToggle: {
    alignItems: 'center',
    gap: 4,
    minWidth: 64,
  },
  switchTrack: {
    backgroundColor: c.switchOff,
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    padding: 3,
    width: 48,
  },
  switchTrackEnabled: {
    backgroundColor: c.primary,
  },
  switchThumb: {
    backgroundColor: c.white,
    borderRadius: 11,
    boxShadow: '0px 1px 2px rgba(0, 0, 0, 0.2)',
    height: 22,
    width: 22,
  },
  switchThumbEnabled: {
    alignSelf: 'flex-end',
  },
  switchValue: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  reminderGroup: {
    gap: 8,
  },
  reminderMessage: {
    color: c.statusTodo,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
}));
