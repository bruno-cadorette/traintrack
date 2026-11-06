import { fireEvent, render, renderHook } from '@testing-library/react-native';
import { PropsWithChildren } from 'react';
import { Text } from 'react-native';
import * as ReactNative from 'react-native';

import { darkPalette, lightPalette } from '../src/app/theme';
import {
  makeStyles,
  paletteFor,
  ThemeProvider,
  useColors,
} from '../src/app/ThemeProvider';
import { SettingsDialog } from '../src/components/SettingsDialog';
import { createEmptyProgress } from '../src/storage/progressStorage';
import { useProgress } from '../src/state/ProgressProvider';

jest.mock('../src/state/ProgressProvider', () => ({ useProgress: jest.fn() }));

const mockedUseProgress = jest.mocked(useProgress);
const setThemeMode = jest.fn(async () => true);

function mockThemeMode(themeMode: 'system' | 'light' | 'dark') {
  const progress = createEmptyProgress();
  progress.settings.themeMode = themeMode;
  mockedUseProgress.mockReturnValue({
    progress,
    setThemeMode,
    setLanguage: jest.fn(async () => true),
    setSoundEnabled: jest.fn(async () => true),
    setBoard3d: jest.fn(async () => true),
    setReverseDragErases: jest.fn(async () => true),
    setPlayerName: jest.fn(async () => true),
    setTicketDay: jest.fn(async () => true),
    setPlayerId: jest.fn(async () => true),
    replaceProgress: jest.fn(async () => true),
    setVibrationEnabled: jest.fn(async () => true),
    setReminder: jest.fn(async () => true),
  } as unknown as ReturnType<typeof useProgress>);
}

describe('palette choice', () => {
  it('follows the phone unless the player picked a look', () => {
    expect(paletteFor('system', 'dark')).toBe(darkPalette);
    expect(paletteFor('system', 'light')).toBe(lightPalette);
    expect(paletteFor('system', null)).toBe(lightPalette);
    expect(paletteFor('light', 'dark')).toBe(lightPalette);
    expect(paletteFor('dark', 'light')).toBe(darkPalette);
  });

  it('gives every key a night colour', () => {
    expect(Object.keys(darkPalette).sort()).toEqual(Object.keys(lightPalette).sort());
    // Text must stand out from the surfaces it sits on.
    expect(darkPalette.text).not.toBe(darkPalette.surface);
    expect(lightPalette.text).toBe(lightPalette.outline);
  });

  it('provides the palette picked in the settings', () => {
    mockThemeMode('dark');
    const wrapper = ({ children }: PropsWithChildren) => <ThemeProvider>{children}</ThemeProvider>;

    const { result } = renderHook(() => useColors(), { wrapper });

    expect(result.current).toBe(darkPalette);
  });

  it('builds each palette’s styles once and reuses them', () => {
    const useStyles = makeStyles((c) => ({ label: { color: c.text } }));
    mockThemeMode('dark');
    const wrapper = ({ children }: PropsWithChildren) => <ThemeProvider>{children}</ThemeProvider>;

    const first = renderHook(() => useStyles(), { wrapper }).result.current;
    const again = renderHook(() => useStyles(), { wrapper }).result.current;

    expect(first).toBe(again);
    expect(first.label.color).toBe(darkPalette.text);
  });

  it('keeps the day palette when the phone is set to light', () => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    mockThemeMode('system');

    const screen = render(
      <ThemeProvider>
        <ColorProbe />
      </ThemeProvider>,
    );

    expect(screen.getByText(lightPalette.surface)).toBeTruthy();
  });
});

function ColorProbe() {
  return <Text>{useColors().surface}</Text>;
}

it('lets the player pick the theme in the settings', () => {
  mockThemeMode('system');
  const screen = render(<SettingsDialog onClose={jest.fn()} visible />);

  expect(
    screen.getByRole('button', { name: 'Auto' }).props.accessibilityState,
  ).toMatchObject({ selected: true });
  fireEvent.press(screen.getByRole('button', { name: 'Sombre' }));

  expect(setThemeMode).toHaveBeenCalledWith('dark');
});
