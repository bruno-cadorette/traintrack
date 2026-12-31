import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { Alert, AlertButton, Platform } from 'react-native';

import { FEATURES } from '../src/app/features';
import { SettingsDialog } from '../src/components/SettingsDialog';
import { ProgressProvider } from '../src/state/ProgressProvider';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';
import { exportSaveCode } from '../src/storage/saveCode';

const alert = jest.spyOn(Alert, 'alert');

function save(playerName: string): ProgressDocument {
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  progress.settings.playerName = playerName;
  return progress;
}

function dialog(visible: boolean) {
  return (
    <ProgressProvider>
      <SettingsDialog onClose={jest.fn()} visible={visible} />
    </ProgressProvider>
  );
}

async function openSettings(document: ProgressDocument) {
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(document));
  const screen = render(dialog(true));
  await act(async () => undefined);
  const show = async (visible: boolean) => {
    screen.rerender(dialog(visible));
    await act(async () => undefined);
  };
  /** Pastes `code`, and answers yes to the question. */
  const importCode = async (code: string) => {
    fireEvent.press(screen.getByRole('button', { name: 'Importer' }));
    fireEvent.changeText(screen.getByLabelText('Code de sauvegarde'), code);
    fireEvent.press(screen.getByRole('button', { name: 'Importer ce code' }));
    const [, question, buttons] = alert.mock.lastCall!;
    await act(async () => {
      (buttons as AlertButton[]).find(({ text }) => text === 'Remplacer')!.onPress!();
    });
    return question;
  };
  return { importCode, screen, show };
}

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

beforeEach(async () => {
  alert.mockReset();
  await AsyncStorage.clear();
});

describe('player name', () => {
  it('is saved when the dialog closes, even if the field never loses the focus', async () => {
    const { screen, show } = await openSettings(save('Ana'));
    fireEvent.changeText(screen.getByLabelText('Ton nom'), 'Bruno');
    await show(false);
    expect((await stored()).settings.playerName).toBe('Bruno');
  });

  it('is saved when the whole screen goes away', async () => {
    const { screen } = await openSettings(save('Ana'));
    fireEvent.changeText(screen.getByLabelText('Ton nom'), 'Bruno');
    screen.unmount();
    await act(async () => undefined);
    expect((await stored()).settings.playerName).toBe('Bruno');
  });

  it('follows an import made while the dialog is open', async () => {
    const { importCode, screen, show } = await openSettings(save('Ana'));
    await importCode(exportSaveCode(save('Zoé')));
    const field = screen.getByLabelText('Ton nom');
    expect(field.props.value).toBe('Zoé');
    fireEvent(field, 'blur');
    await show(false);
    expect((await stored()).settings.playerName).toBe('Zoé');
  });
});

describe('importing a save', () => {
  it('warns before replacing the game with a save it cannot read in full', async () => {
    const { importCode } = await openSettings(save('Ana'));
    expect(await importCode(exportSaveCode(save('Zoé')))).not.toMatch(/sera perdue/);

    const partial = { ...save('Zoé'), weeklyBestTimes: { nonsense: 1 } };
    expect(await importCode(exportSaveCode(partial))).toMatch(/sera perdue/);
  });

  describe('with reminders on', () => {
    const originalOs = Platform.OS;
    const originalFlag = FEATURES.dailyReminders;
    const permissions = jest.mocked(Notifications.requestPermissionsAsync);
    const known = jest.mocked(Notifications.getPermissionsAsync);
    const reminding = save('Zoé');
    reminding.settings.reminderEnabled = true;

    beforeEach(() => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
      FEATURES.dailyReminders = true;
      known.mockResolvedValue({ granted: false, canAskAgain: true } as never);
    });

    afterEach(() => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs });
      FEATURES.dailyReminders = originalFlag;
    });

    it('asks the phone for the permission', async () => {
      permissions.mockResolvedValue({ granted: true, canAskAgain: true } as never);
      const { importCode } = await openSettings(save('Ana'));
      permissions.mockClear();
      await importCode(exportSaveCode(reminding));
      expect(permissions).toHaveBeenCalledTimes(1);
      expect((await stored()).settings.reminderEnabled).toBe(true);
    });

    it('turns them off, and says so, when the permission is refused', async () => {
      permissions.mockResolvedValue({ granted: false, canAskAgain: false } as never);
      const { importCode, screen } = await openSettings(save('Ana'));
      await importCode(exportSaveCode(reminding));
      expect((await stored()).settings.reminderEnabled).toBe(false);
      expect(screen.getByText(/Partie importée ! .+/)).toBeTruthy();
    });
  });
});
