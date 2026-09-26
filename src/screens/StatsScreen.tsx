import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppLanguage, t } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { Padlock, ZONE_NAME_KEYS, ZONE_THEMES } from '../components/CampaignMap';
import { BackButton, ChunkyFrame, MenuIcon } from '../components/GameMenu';
import { Badge } from '../components/Badge';
import { StarIcon } from '../components/Stars';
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
  const c = useColors();
  const styles = useStyles();
  return (
    <ChunkyFrame
      depth={7}
      edge={c.settingsEdge}
      face={c.settingsFace}
      pressed={false}
      radius={22}
      style={styles.section}
    >
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {children}
    </ChunkyFrame>
  );
}

export function StatsScreen({ navigation }: Props) {
  const styles = useStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const { width } = useWindowDimensions();
  const stats = getPlayerStats(progress.progress, getLocalDateKey(new Date()));
  const none = t(language, 'statsNone');
  const achievementStatuses = getAchievementStatuses(progress.progress);
  const unlockedAchievements = achievementStatuses.filter(({ unlocked }) => unlocked).length;
  // The three most recently earned badges, or the first ones to aim for.
  const achievementPreview = [
    ...achievementStatuses.filter(({ unlocked }) => unlocked).slice(-3),
    ...achievementStatuses.filter(({ unlocked }) => !unlocked),
  ].slice(0, 3);
  const columnWidth = Math.min(430, width - 32);

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.hud}>
        <View style={styles.hudRow}>
          <BackButton
            accessibilityLabel={t(language, 'backToMenu')}
            onPress={() => navigation.goBack()}
          />
          <Text accessibilityRole="header" numberOfLines={1} style={styles.hudTitle}>
            {t(language, 'stats')}
          </Text>
          <MenuIcon kind="stats" size={34} />
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.content}>
        <SafeAreaView edges={['bottom']} style={[styles.column, { width: columnWidth }]}>
          <Pressable
            accessibilityHint={t(language, 'achievementsSubtitle')}
            accessibilityLabel={t(language, 'achievementsSeeAll')}
            accessibilityRole="button"
            onPress={() => navigation.navigate('Achievements')}
          >
            {({ pressed }) => (
              <ChunkyFrame
                depth={7}
                edge="#6D3FD4"
                face="#8B5CF6"
                pressed={pressed}
                radius={22}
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
                <Text style={styles.achievementArrow}>›</Text>
              </ChunkyFrame>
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
                          <Padlock size={12} />
                          <Text style={styles.zoneMeta}>{t(language, 'statsLocked')}</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.bar}>
                      <View
                        style={[
                          styles.barFill,
                          { backgroundColor: zoneTheme.banner, width: `${fill * 100}%` },
                        ]}
                      />
                    </View>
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
  root: {
    backgroundColor: c.skyMid,
    flex: 1,
  },
  hud: {
    backgroundColor: c.statusDone,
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
    gap: 16,
  },
  achievements: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    padding: 12,
  },
  achievementBadges: {
    flexDirection: 'row',
    gap: 2,
  },
  achievementCopy: {
    flex: 1,
  },
  achievementTitle: {
    color: c.white,
    fontSize: 20,
    fontWeight: '900',
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  },
  achievementCount: {
    color: c.white,
    fontSize: 13,
    fontWeight: '800',
  },
  achievementArrow: {
    color: c.white,
    fontSize: 34,
    fontWeight: '900',
  },
  section: {
    gap: 10,
    padding: 14,
  },
  sectionTitle: {
    color: c.accentText,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1,
  },
  tiles: {
    flexDirection: 'row',
    gap: 8,
  },
  tile: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.settingsEdge,
    borderRadius: 14,
    borderWidth: 2,
    flex: 1,
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 10,
  },
  tileValue: {
    color: c.text,
    fontSize: 20,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  tileLabel: {
    color: c.text,
    fontSize: 11,
    fontWeight: '700',
    opacity: 0.7,
    textAlign: 'center',
  },
  zones: {
    gap: 8,
  },
  zoneRow: {
    backgroundColor: c.surface,
    borderColor: c.settingsEdge,
    borderRadius: 12,
    borderWidth: 2,
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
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
    fontSize: 14,
    fontWeight: '900',
  },
  zoneStars: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
  },
  zoneMeta: {
    color: c.text,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  bar: {
    backgroundColor: c.surfaceSunken,
    borderColor: c.outline,
    borderRadius: 6,
    borderWidth: 1.5,
    height: 10,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
  },
}));
