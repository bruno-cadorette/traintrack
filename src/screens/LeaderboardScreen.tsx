import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { t, translateStorageError, TranslationKey } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { makeStyles } from '../app/ThemeProvider';
import { useToday } from '../app/useToday';
import { BackButton, GameButton } from '../components/GameMenu';
import { SettingsDialog } from '../components/SettingsDialog';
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
const MEDALS = ['#F4B400', '#A7B4C2', '#CD7F32'] as const;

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
                <Text adjustsFontSizeToFit numberOfLines={1} style={styles.rankText}>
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
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.hud}>
        <View style={styles.hudRow}>
          <BackButton
            accessibilityLabel={t(language, 'backToMenu')}
            onPress={() => navigation.goBack()}
          />
          <Text accessibilityRole="header" numberOfLines={1} style={styles.hudTitle}>
            {t(language, 'leaderboardTitle')}
          </Text>
        </View>
        <View style={styles.tabs}>
          {LEADERBOARD_BOARDS.map((kind) => {
            const selected = board === kind;
            return (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                key={kind}
                onPress={() => setBoard(kind)}
                style={[styles.tab, selected ? styles.tabSelected : undefined]}
              >
                <Text
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  style={[styles.tabText, selected ? styles.tabTextSelected : undefined]}
                >
                  {t(language, TAB_LABELS[kind])}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.content}>
        <SafeAreaView edges={['bottom']} style={styles.column}>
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
          <View style={styles.card}>
            <Text style={styles.heading}>{t(language, HEADINGS[board])}</Text>
            <Text style={styles.mine}>
              {t(language, 'leaderboardYourStats', { value: myValue })}
            </Text>
            {renderBody()}
          </View>
        </SafeAreaView>
      </ScrollView>

      <SettingsDialog onClose={() => setShowSettings(false)} visible={showSettings} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    backgroundColor: c.skyMid,
    flex: 1,
  },
  hud: {
    backgroundColor: c.campaignFace,
    borderBottomColor: c.outline,
    borderBottomWidth: 3,
    gap: 10,
    paddingBottom: 12,
    paddingHorizontal: 16,
  },
  hudRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingTop: 8,
  },
  hudTitle: {
    color: c.white,
    flex: 1,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 1,
    textShadowColor: c.outline,
    textShadowOffset: { height: 3, width: 0 },
    textShadowRadius: 0,
  },
  tabs: {
    backgroundColor: c.campaignEdge,
    borderColor: c.outline,
    borderRadius: 14,
    borderWidth: 2.5,
    flexDirection: 'row',
    padding: 3,
  },
  tab: {
    alignItems: 'center',
    borderRadius: 10,
    flex: 1,
    paddingVertical: 7,
  },
  tabSelected: {
    backgroundColor: c.surface,
  },
  tabText: {
    color: c.white,
    fontSize: 14,
    fontWeight: '900',
  },
  tabTextSelected: {
    color: c.text,
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  column: {
    gap: 14,
    maxWidth: 430,
    width: '100%',
  },
  nameBanner: {
    backgroundColor: c.surfaceGold,
    borderColor: c.outline,
    borderRadius: 16,
    borderWidth: 2.5,
    gap: 10,
    padding: 12,
  },
  bannerText: {
    color: c.text,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  card: {
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 18,
    borderWidth: 2.5,
    gap: 10,
    padding: 14,
  },
  heading: {
    color: c.accentText,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
  },
  mine: {
    color: c.text,
    fontSize: 15,
    fontWeight: '900',
  },
  notice: {
    color: c.text,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
    opacity: 0.8,
    paddingVertical: 12,
    textAlign: 'center',
  },
  errorBox: {
    gap: 8,
  },
  list: {
    gap: 6,
  },
  row: {
    alignItems: 'center',
    backgroundColor: c.surfaceSoft,
    borderColor: c.settingsEdge,
    borderRadius: 12,
    borderWidth: 2,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  rowMine: {
    backgroundColor: c.surfaceGold,
    borderColor: c.outline,
  },
  rank: {
    alignItems: 'center',
    backgroundColor: c.surfaceSunken,
    borderColor: c.outline,
    borderRadius: 14,
    borderWidth: 2,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  rankText: {
    color: c.text,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  name: {
    color: c.text,
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
  },
  you: {
    color: c.accentText,
    fontSize: 12,
    fontWeight: '900',
  },
  value: {
    color: c.text,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
}));
