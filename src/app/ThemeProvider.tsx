import { StatusBar } from 'expo-status-bar';
import { createContext, PropsWithChildren, useContext } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';

import { useProgress } from '../state/ProgressProvider';
import { darkPalette, lightPalette, Palette } from './theme';

export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark'];

const PaletteContext = createContext<Palette>(lightPalette);

export function paletteFor(mode: ThemeMode, systemScheme: string | null | undefined): Palette {
  const dark = mode === 'dark' || (mode === 'system' && systemScheme === 'dark');
  return dark ? darkPalette : lightPalette;
}

/** Picks the day or night palette from the player's choice and the phone's setting. */
export function ThemeProvider({ children }: PropsWithChildren) {
  const { progress } = useProgress();
  const systemScheme = useColorScheme();
  return (
    <PaletteContext.Provider value={paletteFor(progress.settings.themeMode, systemScheme)}>
      {children}
    </PaletteContext.Provider>
  );
}

/** Light icons over the night palette, dark ones by day. */
export function ThemedStatusBar() {
  return <StatusBar style={useIsDark() ? 'light' : 'dark'} />;
}

export function useColors(): Palette {
  return useContext(PaletteContext);
}

export function useIsDark(): boolean {
  return useColors() === darkPalette;
}

/**
 * Styles that depend on the palette. They are built once per palette and
 * cached, so switching themes swaps whole style sheets instead of rebuilding
 * them on every render.
 */
export function makeStyles<T extends StyleSheet.NamedStyles<T>>(
  factory: (c: Palette) => T & StyleSheet.NamedStyles<T>,
): () => T {
  const cache = new Map<Palette, T>();
  return function useStyles() {
    const palette = useColors();
    let styles = cache.get(palette);
    if (!styles) {
      styles = StyleSheet.create(factory(palette));
      cache.set(palette, styles);
    }
    return styles;
  };
}
