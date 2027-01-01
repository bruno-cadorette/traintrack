import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_600SemiBold } from '@expo-google-fonts/barlow/600SemiBold';
import { Barlow_700Bold } from '@expo-google-fonts/barlow/700Bold';
import { useFonts } from 'expo-font';
import { Platform } from 'react-native';

const FONT_FILES = { Barlow_500Medium, Barlow_600SemiBold, Barlow_700Bold };

/** In a browser, the system face stands in until the file is read, and for glyphs Barlow lacks. */
function family(name: keyof typeof FONT_FILES): string {
  return Platform.OS === 'web' ? `${name}, system-ui, -apple-system, "Segoe UI", sans-serif` : name;
}

/**
 * Barlow, drawn after highway and railway signs. Each weight is a family of
 * its own: styles set `fontFamily` and never `fontWeight`, which Android would
 * fake by smearing the letters.
 */
export const fonts = {
  medium: family('Barlow_500Medium'),
  semibold: family('Barlow_600SemiBold'),
  bold: family('Barlow_700Bold'),
} as const;

/**
 * True once text can be drawn. A phone never redraws text whose font arrives
 * late, so it waits; a browser swaps the face in by itself. A font that cannot
 * be read must not keep the game closed.
 */
export function useFontsReady(): boolean {
  const [loaded, error] = useFonts(FONT_FILES);
  return Platform.OS === 'web' || loaded || error !== null;
}
