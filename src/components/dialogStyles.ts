import { StyleSheet } from 'react-native';

import { theme } from '../app/theme';

const c = theme.menu;

/** Layout shared by every modal dialog: dimmed backdrop, centred header, white sections. */
export const dialogStyles = StyleSheet.create({
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(12, 32, 58, 0.62)',
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  compactDialog: {
    maxWidth: 380,
  },
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    gap: 12,
    paddingBottom: 4,
  },
  header: {
    alignItems: 'center',
    gap: 6,
  },
  eyebrow: {
    color: c.outline,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.1,
    opacity: 0.7,
    textAlign: 'center',
  },
  title: {
    color: c.outline,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
  },
  text: {
    color: c.outline,
    fontSize: 15,
    lineHeight: 22,
    opacity: 0.85,
    textAlign: 'center',
  },
  section: {
    backgroundColor: c.white,
    borderColor: c.settingsEdge,
    borderRadius: 16,
    borderWidth: 2,
    gap: 8,
    padding: 12,
  },
  sectionTitle: {
    color: c.dailyEdge,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  sectionText: {
    color: c.outline,
    fontSize: 13,
    lineHeight: 19,
    opacity: 0.8,
  },
  ribbon: {
    borderColor: c.outline,
    borderRadius: 8,
    borderWidth: 2.5,
    paddingHorizontal: 12,
    paddingVertical: 3,
  },
  ribbonText: {
    color: c.white,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1.2,
    textShadowColor: c.outline,
    textShadowOffset: { height: 1.5, width: 0 },
    textShadowRadius: 0,
  },
  check: {
    color: c.white,
    fontSize: 32,
    fontWeight: '900',
    lineHeight: 36,
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  },
});
