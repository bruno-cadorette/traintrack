import { makeStyles } from '../app/ThemeProvider';

/** Layout shared by every modal dialog: dimmed backdrop, centred header, white sections. */
export const useDialogStyles = makeStyles((c) => ({
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: c.scrim,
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
    color: c.text,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.1,
    opacity: 0.7,
    textAlign: 'center',
  },
  title: {
    color: c.text,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
  },
  text: {
    color: c.text,
    fontSize: 15,
    lineHeight: 22,
    opacity: 0.85,
    textAlign: 'center',
  },
  section: {
    backgroundColor: c.surface,
    borderColor: c.settingsEdge,
    borderRadius: 16,
    borderWidth: 2,
    gap: 8,
    padding: 12,
  },
  sectionTitle: {
    color: c.accentText,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  sectionText: {
    color: c.text,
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
}));
