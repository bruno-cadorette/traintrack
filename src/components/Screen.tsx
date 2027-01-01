import { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fonts } from '../app/fonts';
import { theme } from '../app/theme';
import { makeStyles } from '../app/ThemeProvider';
import { IconButton } from './ui';

/** Widest a column of cards gets on a tablet or in a browser. */
export const COLUMN_WIDTH = 440;

/** Bar on top of every screen but the home one: back, title, one thing on the right. */
export function ScreenHeader({
  backLabel,
  children,
  onBack,
  right,
  title,
}: {
  backLabel: string;
  /** Extra rows under the title, such as tabs. */
  children?: ReactNode;
  onBack: () => void;
  right?: ReactNode;
  title: string;
}) {
  const styles = useScreenStyles();
  return (
    <SafeAreaView edges={['top']} style={styles.header}>
      <View style={styles.headerRow}>
        <IconButton accessibilityLabel={backLabel} icon="back" onPress={onBack} />
        <Text accessibilityRole="header" numberOfLines={1} style={styles.headerTitle}>
          {title}
        </Text>
        {right}
      </View>
      {children}
    </SafeAreaView>
  );
}

/** Layout and small print shared by the screens. */
export const useScreenStyles = makeStyles((c) => ({
  root: {
    backgroundColor: c.canvas,
    flex: 1,
  },
  header: {
    alignSelf: 'center',
    gap: 12,
    maxWidth: COLUMN_WIDTH + 32,
    paddingBottom: 12,
    paddingHorizontal: 16,
    width: '100%',
    zIndex: 2,
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    minHeight: 44,
    paddingTop: 10,
  },
  headerTitle: {
    color: c.text,
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 24,
  },
  content: {
    alignItems: 'center',
    paddingBottom: 24,
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  column: {
    gap: 14,
    maxWidth: COLUMN_WIDTH,
    width: '100%',
  },
  panel: {
    gap: 12,
    padding: 16,
  },
  sectionTitle: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 17,
  },
  note: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    paddingHorizontal: 12,
    textAlign: 'center',
  },
  warning: {
    backgroundColor: c.statusTodoSoft,
    borderRadius: theme.radius.sm,
    color: c.statusTodo,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
}));
