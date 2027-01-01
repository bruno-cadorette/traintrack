import { useState } from 'react';
import { Platform, Share, Text, TextInput, View } from 'react-native';

import { fonts } from '../app/fonts';
import { AppLanguage, t } from '../app/locale';
import { remindersSupported, requestReminderPermission } from '../app/reminders';
import { theme } from '../app/theme';
import { makeStyles } from '../app/ThemeProvider';
import { useProgress } from '../state/ProgressProvider';
import type { ProgressDocument } from '../storage/progressStorage';
import { exportSaveCode, importSaveCode } from '../storage/saveCode';
import { showAlert } from './AppAlert';
import { GameButton } from './ui';

type Panel = 'closed' | 'export' | 'import';

async function copyToClipboard(text: string): Promise<boolean> {
  const clipboard = (globalThis as { navigator?: { clipboard?: { writeText?: (value: string) => Promise<void> } } })
    .navigator?.clipboard;
  if (!clipboard?.writeText) {
    return false;
  }
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    // Framed pages (the Claude artifact) may refuse clipboard access.
    return false;
  }
}

/**
 * Settings section that moves a game between copies of it: export shows the
 * save code to copy, import takes a pasted code and replaces the progress
 * after asking.
 */
export function SaveTransfer({ language }: { language: AppLanguage }) {
  const styles = useStyles();
  const progress = useProgress();
  const [panel, setPanel] = useState<Panel>('closed');
  const [code, setCode] = useState('');
  const [pasted, setPasted] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const openExport = () => {
    setCode(exportSaveCode(progress.progress));
    setMessage(null);
    setPanel(panel === 'export' ? 'closed' : 'export');
  };

  const openImport = () => {
    setPasted('');
    setMessage(null);
    setPanel(panel === 'import' ? 'closed' : 'import');
  };

  const copy = async () => {
    if (Platform.OS !== 'web') {
      await Share.share({ message: code }).catch(() => undefined);
      return;
    }
    setMessage(
      t(language, (await copyToClipboard(code)) ? 'saveCopied' : 'saveCopyManually'),
    );
  };

  const applyImport = async (document: ProgressDocument) => {
    // Same rule as the switch: reminders are on only once the phone allows them.
    // Asked before the import, so the reminder sync that follows can schedule them.
    const refused =
      document.settings.reminderEnabled &&
      remindersSupported() &&
      !(await requestReminderPermission());
    const saved = await progress.replaceProgress(
      refused
        ? { ...document, settings: { ...document.settings, reminderEnabled: false } }
        : document,
    );
    setPasted('');
    setPanel('closed');
    const done = t(language, saved ? 'saveImportDone' : 'saveImportNotSaved');
    setMessage(refused ? `${done} ${t(language, 'reminderDenied')}` : done);
  };

  const runImport = () => {
    const result = importSaveCode(pasted);
    if (!result.ok) {
      setMessage(
        t(
          language,
          result.reason === 'incompatible'
            ? 'saveImportIncompatible'
            : result.reason === 'damaged'
              ? 'saveImportDamaged'
              : 'saveImportNotACode',
        ),
      );
      return;
    }
    const question = t(language, 'saveImportConfirmMessage');
    showAlert(
      t(language, 'saveImportConfirmTitle'),
      result.recovered ? `${t(language, 'saveImportPartial')}\n\n${question}` : question,
      [
        { text: t(language, 'cancel'), style: 'cancel' },
        {
          text: t(language, 'saveImportConfirm'),
          style: 'destructive',
          onPress: () => void applyImport(result.document),
        },
      ],
    );
  };

  return (
    <View style={styles.group}>
      <Text style={styles.description}>{t(language, 'saveDescription')}</Text>
      <View style={styles.buttons}>
        <View style={styles.button}>
          <GameButton
            label={t(language, 'saveExport')}
            onPress={openExport}
            variant={panel === 'export' ? 'primary' : 'secondary'}
          />
        </View>
        <View style={styles.button}>
          <GameButton
            label={t(language, 'saveImport')}
            onPress={openImport}
            variant={panel === 'import' ? 'primary' : 'secondary'}
          />
        </View>
      </View>

      {panel === 'export' ? (
        <View style={styles.group}>
          <Text style={styles.description}>{t(language, 'saveExportHelp')}</Text>
          <TextInput
            accessibilityLabel={t(language, 'saveCodeLabel')}
            editable={false}
            multiline
            selectTextOnFocus
            style={styles.code}
            value={code}
          />
          <GameButton
            label={t(language, Platform.OS === 'web' ? 'saveCopy' : 'saveShare')}
            onPress={() => void copy()}
          />
        </View>
      ) : null}

      {panel === 'import' ? (
        <View style={styles.group}>
          <Text style={styles.description}>{t(language, 'saveImportHelp')}</Text>
          <TextInput
            accessibilityLabel={t(language, 'saveCodeLabel')}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            onChangeText={setPasted}
            placeholder="TRAINTRACK2.…"
            style={styles.code}
            value={pasted}
          />
          <GameButton
            label={t(language, 'saveImportRun')}
            onPress={runImport}
          />
        </View>
      ) : null}

      {message ? (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  group: {
    gap: 8,
  },
  buttons: {
    flexDirection: 'row',
    gap: 8,
  },
  button: {
    flex: 1,
  },
  description: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
  },
  code: {
    backgroundColor: c.surface,
    borderColor: c.borderStrong,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    color: c.text,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontSize: 11,
    height: 96,
    padding: 8,
    textAlignVertical: 'top',
  },
  message: {
    color: c.accentText,
    fontFamily: fonts.semibold,
    fontSize: 14,
    textAlign: 'center',
  },
}));
