import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fonts } from '../app/fonts';
import { AppLanguage, t } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { Badge } from '../components/Badge';
import { Icon } from '../components/Icon';
import { ScreenHeader, useScreenStyles } from '../components/Screen';
import { TicketIcon } from '../components/Stars';
import { ProgressBar, Surface } from '../components/ui';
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
      style={styles.card}
    >
      <Badge icon={achievement.icon} size={56} tier={achievement.tier} unlocked={unlocked} />
      <View style={styles.cardCopy}>
        <Text numberOfLines={1} style={styles.cardTitle}>
          {title}
        </Text>
        <Text style={styles.cardBody}>{t(language, achievement.descriptionKey)}</Text>
        <View style={styles.cardFooter}>
          {unlocked ? (
            <View style={styles.done}>
              <Icon color={c.statusDone} name="check" size={17} weight={2.6} />
              <Text style={styles.doneText}>{t(language, 'achievementDone')}</Text>
            </View>
          ) : (
            <View style={styles.pending}>
              <View style={styles.bar}>
                <ProgressBar progress={fill} />
              </View>
              <Text style={styles.barText}>{`${current} / ${achievement.target}`}</Text>
            </View>
          )}
          <View style={[styles.reward, unlocked ? undefined : styles.rewardPending]}>
            <TicketIcon size={16} />
            <Text style={styles.rewardText}>{`+${achievement.reward}`}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

export function AchievementsScreen({ navigation }: Props) {
  const styles = useStyles();
  const screenStyles = useScreenStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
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
    <View style={screenStyles.root}>
      <ScreenHeader
        backLabel={t(language, 'backToMenu')}
        onBack={() => navigation.goBack()}
        right={<StampBookButton language={language} onPress={() => navigation.navigate('StampBook')} />}
        title={t(language, 'achievements')}
      />

      <ScrollView contentContainerStyle={screenStyles.content}>
        <SafeAreaView edges={['bottom']} style={screenStyles.column}>
          <Surface radius={theme.radius.lg} raised style={screenStyles.panel}>
            <View style={styles.summary}>
              <Text style={styles.summaryCount}>
                {t(language, 'achievementsProgress', { count: unlockedCount, total: statuses.length })}
              </Text>
              <View style={styles.summaryReward}>
                <TicketIcon size={20} />
                <Text style={styles.summaryRewardText}>{t(language, 'achievementReward', { count: earned })}</Text>
              </View>
            </View>
            <ProgressBar height={8} progress={unlockedCount / statuses.length} />
          </Surface>

          {ordered.map((status) => (
            <AchievementCard key={status.achievement.id} language={language} status={status} />
          ))}
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  summary: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
  },
  summaryCount: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 18,
  },
  summaryReward: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  summaryRewardText: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  card: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.border,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 14,
    padding: 14,
  },
  cardCopy: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 17,
  },
  cardBody: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 19,
  },
  cardFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  done: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 5,
  },
  doneText: {
    color: c.statusDone,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  pending: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 10,
  },
  bar: {
    flex: 1,
  },
  barText: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  reward: {
    alignItems: 'center',
    backgroundColor: c.surfaceGold,
    borderRadius: theme.radius.sm,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  rewardPending: {
    opacity: 0.7,
  },
  rewardText: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
}));
