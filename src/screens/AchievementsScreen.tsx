import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppLanguage, t } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { Badge } from '../components/Badge';
import { BackButton, ChunkyFrame } from '../components/GameMenu';
import { TicketIcon } from '../components/Stars';
import { AchievementStatus, getAchievementStatuses } from '../game/achievements';
import { useProgress } from '../state/ProgressProvider';
import { StampBookButton } from './StampBookScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'Achievements'>;

function AchievementCard({
  language,
  status,
}: {
  language: AppLanguage;
  status: AchievementStatus;
}) {
  const c = useColors();
  const styles = useStyles();
  const { achievement, current, unlocked } = status;
  const title = t(language, achievement.titleKey);
  const fill = achievement.target > 0 ? current / achievement.target : 0;

  return (
    <View
      accessibilityLabel={t(language, 'achievementStatus', {
        title,
        status: unlocked ? t(language, 'achievementDone') : t(language, 'achievementLockedStatus'),
        current,
        target: achievement.target,
        reward: achievement.reward,
      })}
      accessible
      style={[styles.card, unlocked ? styles.cardUnlocked : undefined]}
    >
      <Badge icon={achievement.icon} size={58} tier={achievement.tier} unlocked={unlocked} />
      <View style={styles.cardCopy}>
        <Text numberOfLines={1} style={styles.cardTitle}>
          {title}
        </Text>
        <Text style={styles.cardBody}>{t(language, achievement.descriptionKey)}</Text>
        <View style={styles.cardFooter}>
          {unlocked ? (
            <Text style={styles.done}>{`✓ ${t(language, 'achievementDone')}`}</Text>
          ) : (
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${fill * 100}%` }]} />
              <Text style={styles.barText}>{`${current} / ${achievement.target}`}</Text>
            </View>
          )}
          <View style={[styles.reward, unlocked ? undefined : styles.rewardPending]}>
            <TicketIcon size={16} />
            <Text style={[styles.rewardText, { color: c.outline }]}>{`+${achievement.reward}`}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

export function AchievementsScreen({ navigation }: Props) {
  const c = useColors();
  const styles = useStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const { width } = useWindowDimensions();
  const statuses = getAchievementStatuses(progress.progress);
  const unlockedCount = statuses.filter(({ unlocked }) => unlocked).length;
  const earned = statuses
    .filter(({ unlocked }) => unlocked)
    .reduce((sum, { achievement }) => sum + achievement.reward, 0);
  // Earned badges first, then the closest ones to earn.
  const ordered = [...statuses].sort((a, b) => {
    if (a.unlocked !== b.unlocked) {
      return a.unlocked ? -1 : 1;
    }
    return b.current / b.achievement.target - a.current / a.achievement.target;
  });

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.hud}>
        <View style={styles.hudRow}>
          <BackButton
            accessibilityLabel={t(language, 'backToMenu')}
            onPress={() => navigation.goBack()}
          />
          <Text accessibilityRole="header" numberOfLines={1} style={styles.hudTitle}>
            {t(language, 'achievements')}
          </Text>
          <StampBookButton language={language} onPress={() => navigation.navigate('StampBook')} />
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.content}>
        <SafeAreaView edges={['bottom']} style={[styles.column, { width: Math.min(430, width - 32) }]}>
          <ChunkyFrame
            depth={7}
            edge={c.settingsEdge}
            face={c.settingsFace}
            pressed={false}
            radius={22}
            style={styles.summary}
          >
            <Text style={styles.summaryCount}>
              {t(language, 'achievementsProgress', { count: unlockedCount, total: statuses.length })}
            </Text>
            <View style={styles.summaryBar}>
              <View style={[styles.summaryFill, { width: `${(unlockedCount / statuses.length) * 100}%` }]} />
            </View>
            <View style={styles.summaryReward}>
              <TicketIcon size={20} />
              <Text style={styles.summaryRewardText}>{t(language, 'achievementReward', { count: earned })}</Text>
            </View>
          </ChunkyFrame>

          {ordered.map((status) => (
            <AchievementCard key={status.achievement.id} language={language} status={status} />
          ))}
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    backgroundColor: c.skyMid,
    flex: 1,
  },
  hud: {
    backgroundColor: '#8B5CF6',
    borderBottomColor: c.outline,
    borderBottomWidth: 3,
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
  content: {
    alignItems: 'center',
    paddingVertical: 18,
  },
  column: {
    gap: 12,
  },
  summary: {
    alignItems: 'center',
    gap: 8,
    padding: 14,
  },
  summaryCount: {
    color: c.text,
    fontSize: 20,
    fontWeight: '900',
  },
  summaryBar: {
    alignSelf: 'stretch',
    backgroundColor: c.surfaceSunken,
    borderColor: c.outline,
    borderRadius: 8,
    borderWidth: 2,
    height: 14,
    overflow: 'hidden',
  },
  summaryFill: {
    backgroundColor: '#8B5CF6',
    height: '100%',
  },
  summaryReward: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  summaryRewardText: {
    color: c.text,
    fontSize: 14,
    fontWeight: '900',
  },
  card: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 18,
    borderWidth: 2.5,
    flexDirection: 'row',
    gap: 12,
    padding: 10,
  },
  cardUnlocked: {
    borderColor: c.statusDoneEdge,
  },
  cardCopy: {
    flex: 1,
    gap: 3,
  },
  cardTitle: {
    color: c.text,
    fontSize: 16,
    fontWeight: '900',
  },
  cardBody: {
    color: c.text,
    fontSize: 12,
    lineHeight: 16,
    opacity: 0.75,
  },
  cardFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  done: {
    color: c.statusDone,
    flex: 1,
    fontSize: 13,
    fontWeight: '900',
  },
  bar: {
    backgroundColor: c.surfaceSunken,
    borderColor: c.outline,
    borderRadius: 7,
    borderWidth: 1.5,
    flex: 1,
    height: 16,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  barFill: {
    backgroundColor: c.statusDone,
    bottom: 0,
    left: 0,
    position: 'absolute',
    top: 0,
  },
  barText: {
    color: c.text,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    textAlign: 'center',
  },
  reward: {
    alignItems: 'center',
    backgroundColor: '#FFF3C4',
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  rewardPending: {
    opacity: 0.6,
  },
  rewardText: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
}));
