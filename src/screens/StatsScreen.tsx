import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fonts } from '../app/fonts';
import { AppLanguage, t } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { Badge } from '../components/Badge';
import { ZONE_NAME_KEYS, ZONE_THEMES } from '../components/CampaignMap';
import { Icon } from '../components/Icon';
import { ScreenHeader, useScreenStyles } from '../components/Screen';
import { StarIcon } from '../components/Stars';
import { ProgressBar, Surface } from '../components/ui';
import { CAMPAIGN_LEVELS_PER_ZONE } from '../content/campaignLevels';
import { getLocalDateKey } from '../game/daily';
import { formatDailyTime } from '../game/dailyProgress';
import { getAchievementStatuses } from '../game/achievements';
import { getPlayerStats } from '../game/stats';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'Stats'>;

function daysLabel(count: number, language: AppLanguage): string {
  return `${count} ${t(language, count === 1 ? 'day' : 'days')}`;
}

function Tile({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View accessibilityLabel={`${label} : ${value}`} accessible style={styles.tile}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.tileValue}>
        {value}
      </Text>
      <Text numberOfLines={2} style={styles.tileLabel}>
        {label}
      </Text>
    </View>
  );
}

function Section({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) {
  const screenStyles = useScreenStyles();
  return (
    <Surface radius={theme.radius.lg} raised style={screenStyles.panel}>
      <Text accessibilityRole="header" style={screenStyles.sectionTitle}>
        {title}
      </Text>
      {children}
    </Surface>
  );
}

export function StatsScreen({ navigation }: Props) {
  const c = useColors();
  const styles = useStyles();
  const screenStyles = useScreenStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const stats = getPlayerStats(progress.progress, getLocalDateKey(new Date()));
  const none = t(language, 'statsNone');
  const achievementStatuses = getAchievementStatuses(progress.progress);
  const unlockedAchievements = achievementStatuses.filter(({ unlocked }) => unlocked).length;
  // The three most recently earned badges, or the first ones to aim for.
  const achievementPreview = [
    ...achievementStatuses.filter(({ unlocked }) => unlocked).slice(-3),
    ...achievementStatuses.filter(({ unlocked }) => !unlocked),
  ].slice(0, 3);

  return (
    <View style={screenStyles.root}>
      <ScreenHeader
        backLabel={t(language, 'backToMenu')}
        onBack={() => navigation.goBack()}
        title={t(language, 'stats')}
      />

      <ScrollView contentContainerStyle={screenStyles.content}>
        <SafeAreaView edges={['bottom']} style={screenStyles.column}>
          <Pressable
            accessibilityHint={t(language, 'achievementsSubtitle')}
            accessibilityLabel={t(language, 'achievementsSeeAll')}
            accessibilityRole="button"
            onPress={() => navigation.navigate('Achievements')}
          >
            {({ pressed }) => (
              <Surface
                pressed={pressed}
                radius={theme.radius.lg}
                raised
                style={styles.achievements}
              >
                <View style={styles.achievementBadges}>
                  {achievementPreview.map(({ achievement, unlocked }) => (
                    <Badge
                      icon={achievement.icon}
                      key={achievement.id}
                      size={40}
                      tier={achievement.tier}
                      unlocked={unlocked}
                    />
                  ))}
                </View>
                <View style={styles.achievementCopy}>
                  <Text style={styles.achievementTitle}>{t(language, 'achievementsTitle')}</Text>
                  <Text style={styles.achievementCount}>
                    {t(language, 'achievementsProgress', {
                      count: unlockedAchievements,
                      total: achievementStatuses.length,
                    })}
                  </Text>
                </View>
                <Icon color={c.textMuted} name="forward" size={20} />
              </Surface>
            )}
          </Pressable>

          <Section title={t(language, 'statsCampaign')}>
            <View style={styles.tiles}>
              <Tile
                label={t(language, 'statsLevels')}
                value={`${stats.campaignCompleted} / ${stats.campaignTotal}`}
              />
              <Tile
                label={t(language, 'statsStars')}
                value={`${stats.stars} / ${stats.maxStars}`}
              />
            </View>
            <View style={styles.zones}>
              {stats.zones.map((zone, index) => {
                const zoneTheme = ZONE_THEMES[index % ZONE_THEMES.length]!;
                const fill = zone.completed / CAMPAIGN_LEVELS_PER_ZONE;
                return (
                  <View
                    accessibilityLabel={`${t(language, ZONE_NAME_KEYS[index]!)} : ${
                      zone.unlocked
                        ? t(language, 'campaignSectorProgress', {
                            completed: zone.completed,
                            total: CAMPAIGN_LEVELS_PER_ZONE,
                          })
                        : t(language, 'statsLocked')
                    }`}
                    accessible
                    key={index}
                    style={[styles.zoneRow, zone.unlocked ? undefined : styles.zoneLocked]}
                  >
                    <View style={styles.zoneHeader}>
                      <Text style={styles.zoneName}>{t(language, ZONE_NAME_KEYS[index]!)}</Text>
                      {zone.unlocked ? (
                        <View style={styles.zoneStars}>
                          <StarIcon filled size={13} />
                          <Text style={styles.zoneMeta}>{zone.stars}</Text>
                          <Text style={styles.zoneMeta}>
                            {`· ${zone.completed}/${CAMPAIGN_LEVELS_PER_ZONE}`}
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.zoneStars}>
                          <Icon color={c.textMuted} name="padlock" size={14} weight={2.2} />
                          <Text style={styles.zoneMeta}>{t(language, 'statsLocked')}</Text>
                        </View>
                      )}
                    </View>
                    <ProgressBar color={zoneTheme.banner} progress={fill} />
                  </View>
                );
              })}
            </View>
          </Section>

          <Section title={t(language, 'statsDaily')}>
            <View style={styles.tiles}>
              <Tile label={t(language, 'statsDailySolved')} value={String(stats.dailySolved)} />
              <Tile
                label={t(language, 'statsCurrentStreak')}
                value={daysLabel(stats.currentStreak, language)}
              />
              <Tile
                label={t(language, 'statsBestStreak')}
                value={daysLabel(stats.bestStreak, language)}
              />
            </View>
            <View style={styles.tiles}>
              <Tile
                label={t(language, 'statsBestTime')}
                value={stats.bestDailyTimeMs === null ? none : formatDailyTime(stats.bestDailyTimeMs)}
              />
              <Tile
                label={t(language, 'statsAverageTime')}
                value={
                  stats.averageDailyTimeMs === null ? none : formatDailyTime(stats.averageDailyTimeMs)
                }
              />
              <Tile label={t(language, 'statsArchiveSolved')} value={String(stats.archiveSolved)} />
            </View>
          </Section>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  achievements: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  achievementBadges: {
    flexDirection: 'row',
    gap: 6,
  },
  achievementCopy: {
    flex: 1,
  },
  achievementTitle: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 18,
  },
  achievementCount: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  tiles: {
    flexDirection: 'row',
    gap: 8,
  },
  tile: {
    backgroundColor: c.surfaceSoft,
    borderRadius: theme.radius.md,
    flex: 1,
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  tileValue: {
    color: c.text,
    fontFamily: fonts.bold,
    fontSize: 22,
    fontVariant: ['tabular-nums'],
  },
  tileLabel: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 16,
  },
  zones: {
    gap: 14,
    marginTop: 4,
  },
  zoneRow: {
    gap: 6,
  },
  zoneLocked: {
    opacity: 0.6,
  },
  zoneHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  zoneName: {
    color: c.text,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  zoneStars: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  zoneMeta: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
}));
