import { fonts } from '../app/fonts';
import { theme } from '../app/theme';
import { makeStyles } from '../app/ThemeProvider';

/** Layout shared by every modal dialog: dimmed backdrop, centred header, ruled sections. */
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
    gap: 10,
    paddingBottom: 4,
  },
  header: {
    alignItems: 'center',
    gap: 6,
    paddingBottom: 4,
  },
  eyebrow: {
    color: c.textMuted,
    fontFamily: fonts.semibold,
    fontSize: 14,
    textAlign: 'center',
  },
  title: {
    color: c.text,
    fontFamily: fonts.bold,
    fontSize: 24,
    textAlign: 'center',
  },
  text: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
  },
  section: {
    backgroundColor: c.surfaceSoft,
    borderRadius: theme.radius.md,
    gap: 6,
    padding: 14,
  },
  sectionTitle: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  sectionText: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
  },
}));
