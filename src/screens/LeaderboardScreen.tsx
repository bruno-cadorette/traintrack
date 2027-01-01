import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fonts } from '../app/fonts';
import { t, translateStorageError, TranslationKey } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import { makeStyles } from '../app/ThemeProvider';
import { useToday } from '../app/useToday';
import { ScreenHeader, useScreenStyles } from '../components/Screen';
import { SettingsDialog } from '../components/SettingsDialog';
import { GameButton, Surface, Tabs } from '../components/ui';
import {
  fetchLeaderboard,
  fetchRank,
  isLeaderboardConfigured,
  scoreRecordId,
  LEADERBOARD_BOARDS,
  LEADERBOARD_LIMIT,
  LeaderboardBoard,
  LeaderboardEntry,
} from '../leaderboard/api';
import { getLeaderboardStats, LeaderboardStats } from '../leaderboard/stats';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'Leaderboard'>;

const TAB_LABELS: Record<LeaderboardBoard, TranslationKey> = {
  stars: 'leaderboardTabStars',
  levels: 'leaderboardTabLevels',
  tickets: 'leaderboardTabTickets',
  day: 'leaderboardTabDay',
};
const HEADINGS: Record<LeaderboardBoard, TranslationKey> = {
  stars: 'leaderboardHeadingStars',
  levels: 'leaderboardHeadingLevels',
  tickets: 'leaderboardHeadingTickets',
  day: 'leaderboardHeadingDay',
};
const STAT_FOR_BOARD: Record<LeaderboardBoard, keyof LeaderboardStats> = {
  stars: 'stars',
  levels: 'levels',
  tickets: 'tickets',
  day: 'dayTickets',
};
/** Gold, silver and bronze, pale enough for the dark ink of the rank. */
const MEDALS = ['#EBC463', '#CBD2D9', '#DDAE86'] as const;

/**
 * The server's board with the player's own row as this device knows it now:
 * a score just won shows at once, before the server has heard of it.
 */
export function withOwnEntry(
  entries: readonly LeaderboardEntry[],
  own: LeaderboardEntry | null,
): LeaderboardEntry[] {
  const others = own ? entries.filter((entry) => entry.recordId !== own.recordId) : [...entries];
  return (own ? [...others, own] : others).sort((first, second) => second.value - first.value);
}

/** After this long without an answer, say the server is slow (the request keeps going). */
const SLOW_MS = 5000;

type LoadState =
  | { status: 'loading'; slow: boolean }
  | { status: 'error' }
  | { status: 'ready'; entries: LeaderboardEntry[] };

export function LeaderboardScreen({ navigation }: Props) {
  const styles = useStyles();
  const screenStyles = useScreenStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const playerName = progress.progress.settings.playerName;
  const playerId = progress.progress.playerId;
  const [board, setBoard] = useState<LeaderboardBoard>('stars');
  const [state, setState] = useState<LoadState>({ status: 'loading', slow: false });
  const [attempt, setAttempt] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const configured = isLeaderboardConfigured();
  const today = useToday();
  const myStats = getLeaderboardStats(progress.progress, today);
  const myRecordId = playerId ? scoreRecordId(playerId) : null;
  const myValue = myStats[STAT_FOR_BOARD[board]];
  const own =
    myRecordId && playerName ? { recordId: myRecordId, name: playerName, value: myValue } : null;
  // Without a name the player is off the boards, even before the server has heard of it.
  const listed =
    state.status === 'ready'
      ? state.entries.filter((entry) => own !== null || entry.recordId !== myRecordId)
      : [];
  const entries = withOwnEntry(listed, own);
  // The server lists the best players only: further down, it is asked for the player's rank.
  const isOffTheList =
    own !== null && listed.length >= LEADERBOARD_LIMIT && entries.indexOf(own) >= LEADERBOARD_LIMIT;
  const [ownRank, setOwnRank] = useState<number | null>(null);

  useEffect(() => {
    if (!configured) {
      return undefined;
    }
    let active = true;
    const controller = new AbortController();
    setState({ status: 'loading', slow: false });
    const slowTimer = setTimeout(() => {
      if (active) {
        setState((current) => (current.status === 'loading' ? { status: 'loading', slow: true } : current));
      }
    }, SLOW_MS);
    fetchLeaderboard(board, today, { signal: controller.signal })
      .then((received) => {
        if (active) {
          setState({ status: 'ready', entries: received });
        }
      })
      .catch(() => {
        if (active) {
          setState({ status: 'error' });
        }
      })
      .finally(() => clearTimeout(slowTimer));
    return () => {
      active = false;
      controller.abort();
      clearTimeout(slowTimer);
    };
  }, [attempt, board, configured, today]);

  useEffect(() => {
    setOwnRank(null);
    if (!isOffTheList || !myRecordId) {
      return undefined;
    }
    let active = true;
    const controller = new AbortController();
    fetchRank(board, today, { recordId: myRecordId, value: myValue }, { signal: controller.signal })
      .then((rank) => {
        if (active) {
          setOwnRank(rank);
        }
      })
      // The row still says the player is past the end of the list.
      .catch(() => undefined);
    return () => {
      active = false;
      controller.abort();
    };
  }, [board, isOffTheList, myRecordId, myValue, today]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  const renderBody = () => {
    if (!configured) {
      return <Text style={styles.notice}>{t(language, 'leaderboardNotConfigured')}</Text>;
    }
    if (state.status === 'loading') {
      return (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {t(language, state.slow ? 'leaderboardSlow' : 'leaderboardLoading')}
        </Text>
      );
    }
    if (state.status === 'error') {
      return (
        <View style={styles.errorBox}>
          <Text style={styles.notice}>{t(language, 'leaderboardError')}</Text>
          <GameButton label={t(language, 'leaderboardRetry')} onPress={retry} variant="secondary" />
        </View>
      );
    }
    if (entries.length === 0) {
      return <Text style={styles.notice}>{t(language, 'leaderboardEmpty')}</Text>;
    }
    return (
      <View accessibilityRole="list" style={styles.list}>
        {entries.map((entry, index) => {
          const mine = entry.recordId === myRecordId;
          const rank =
            mine && isOffTheList
              ? String(Math.max(ownRank ?? 0, LEADERBOARD_LIMIT + 1)) + (ownRank === null ? '+' : '')
              : String(index + 1);
          return (
            <View
              accessibilityLabel={t(language, 'leaderboardRow', {
                rank,
                name: mine ? `${entry.name} (${t(language, 'leaderboardYou')})` : entry.name,
                value: entry.value,
              })}
              accessible
              key={entry.recordId}
              style={[styles.row, mine ? styles.rowMine : undefined]}
            >
              <View
                style={[
                  styles.rank,
                  index < MEDALS.length ? { backgroundColor: MEDALS[index] } : undefined,
                ]}
              >
                <Text
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  style={[styles.rankText, index < MEDALS.length ? styles.rankTextMedal : undefined]}
                >
                  {rank}
                </Text>
              </View>
              <Text numberOfLines={1} style={styles.name}>
                {entry.name}
                {mine ? <Text style={styles.you}>{`  ${t(language, 'leaderboardYou')}`}</Text> : null}
              </Text>
              <Text style={styles.value}>{entry.value}</Text>
            </View>
          );
        })}
      </View>
    );
  };

  return (
    <View style={screenStyles.root}>
      <ScreenHeader
        backLabel={t(language, 'backToMenu')}
        onBack={() => navigation.goBack()}
        title={t(language, 'leaderboardTitle')}
      >
        <Tabs
          onSelect={setBoard}
          selected={board}
          tabs={LEADERBOARD_BOARDS.map((kind) => ({ label: t(language, TAB_LABELS[kind]), value: kind }))}
        />
      </ScreenHeader>

      <ScrollView contentContainerStyle={screenStyles.content}>
        <SafeAreaView edges={['bottom']} style={screenStyles.column}>
          {configured && !progress.isLoading && !progress.canPersist ? (
            // A name typed now would be lost: say so instead of asking for one.
            <View style={styles.nameBanner}>
              <Text style={styles.bannerText}>
                {translateStorageError(progress.storageError, language) ??
                  t(language, 'storageUnavailable')}
              </Text>
            </View>
          ) : configured && !playerName ? (
            <View style={styles.nameBanner}>
              <Text style={styles.bannerText}>{t(language, 'leaderboardNoName')}</Text>
              <GameButton
                label={t(language, 'leaderboardChooseName')}
                onPress={() => setShowSettings(true)}
              />
            </View>
          ) : null}
          <Surface radius={theme.radius.lg} raised style={screenStyles.panel}>
            <View>
              <Text style={screenStyles.sectionTitle}>{t(language, HEADINGS[board])}</Text>
              <Text style={styles.mine}>
                {t(language, 'leaderboardYourStats', { value: myValue })}
              </Text>
            </View>
            {renderBody()}
          </Surface>
        </SafeAreaView>
      </ScrollView>

      <SettingsDialog onClose={() => setShowSettings(false)} visible={showSettings} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  nameBanner: {
    backgroundColor: c.surfaceGold,
    borderRadius: theme.radius.lg,
    gap: 12,
    padding: 16,
  },
  bannerText: {
    color: c.text,
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  mine: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  notice: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 21,
    paddingVertical: 12,
    textAlign: 'center',
  },
  errorBox: {
    gap: 8,
  },
  list: {
    marginHorizontal: -8,
  },
  row: {
    alignItems: 'center',
    borderRadius: theme.radius.sm,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  rowMine: {
    backgroundColor: c.primarySoft,
  },
  rank: {
    alignItems: 'center',
    borderRadius: 15,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  rankText: {
    color: c.textMuted,
    fontFamily: fonts.semibold,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  rankTextMedal: {
    color: c.outline,
  },
  name: {
    color: c.text,
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  you: {
    color: c.accentText,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  value: {
    color: c.text,
    fontFamily: fonts.bold,
    fontSize: 17,
    fontVariant: ['tabular-nums'],
  },
}));
