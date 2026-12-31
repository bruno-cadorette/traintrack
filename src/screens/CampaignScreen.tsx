import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppLanguage, t, translateStorageError } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { theme } from '../app/theme';
import {
  buildCampaignMapLayout,
  CampaignMapLayout,
  MAP_TILE_HEIGHT,
  MAP_TRAIN_LENGTH,
  MapTile,
  MapTrain,
  MapZone,
  STATION_SIZE,
  StationButton,
  StationState,
  TerminusMarker,
  TrackPose,
  trackPoseBefore,
  ZONE_NAME_KEYS,
  ZONE_THEMES,
  ZoneBanner,
} from '../components/CampaignMap';
import { StarIcon } from '../components/Stars';
import { getUnlockedZones, ZONE_UNLOCK_THRESHOLD } from '../game/campaignProgress';
import { showAlert } from '../components/AppAlert';
import { BackButton, MenuIcon } from '../components/GameMenu';
import { useReduceMotion } from '../components/menuMotion';
import { CAMPAIGN_LEVELS, CAMPAIGN_LEVELS_PER_ZONE } from '../content/campaignLevels';
import { getEquippedLook } from '../content/cosmetics';
import { useProgress } from '../state/ProgressProvider';
import { isUnderWay } from '../storage/progressStorage';

type Props = NativeStackScreenProps<RootStackParamList, 'Campaign'>;

function statusLabel(state: StationState, language: AppLanguage): string {
  if (state === 'completed') {
    return t(language, 'levelStatusCompleted');
  }
  if (state === 'locked') {
    return t(language, 'zoneLockedTitle');
  }
  return t(language, state === 'inProgress' ? 'levelStatusInProgress' : 'levelStatusReady');
}

function localizedDifficulty(difficulty: string, language: AppLanguage): string {
  if (difficulty === 'Facile') {
    return t(language, 'easy');
  }
  if (difficulty === 'Moyen') {
    return t(language, 'medium');
  }
  if (difficulty === 'Difficile') {
    return t(language, 'hard');
  }
  return difficulty;
}

function zoneName(zone: MapZone, language: AppLanguage): string {
  return t(language, ZONE_NAME_KEYS[zone.index % ZONE_NAME_KEYS.length]!);
}

/** Where the train waits on the rails: just before the next station, or at the terminus. */
function trainPose(layout: CampaignMapLayout, nextIndex: number): TrackPose {
  if (nextIndex >= 0) {
    // trackPoints[0] is the off-map start, so station i is trackPoints[i + 1].
    return trackPoseBefore(
      layout,
      nextIndex + 1,
      STATION_SIZE / 2 + 28 + MAP_TRAIN_LENGTH / 2,
    );
  }
  return trackPoseBefore(layout, layout.trackPoints.length - 1, 14 + MAP_TRAIN_LENGTH / 2);
}

// The map only depends on the screen width, so reopening the campaign reuses it.
const layoutCache = new Map<number, CampaignMapLayout>();

function getMapLayout(width: number): CampaignMapLayout {
  let layout = layoutCache.get(width);
  if (!layout) {
    layout = buildCampaignMapLayout(CAMPAIGN_LEVELS.length, width);
    layoutCache.set(width, layout);
  }
  return layout;
}

type TileRange = { first: number; last: number };

/** Slices to keep mounted: the visible one plus about a screen of margin either way. */
function tileRangeAround(offset: number, viewport: number, tileCount: number): TileRange {
  return {
    first: Math.max(0, Math.floor((offset - viewport) / MAP_TILE_HEIGHT)),
    last: Math.min(tileCount - 1, Math.floor((offset + viewport * 2) / MAP_TILE_HEIGHT)),
  };
}

export function CampaignScreen({ navigation }: Props) {
  const c = useColors();
  const styles = useStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const reduceMotion = useReduceMotion();
  const { height: windowHeight, width } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const hasScrolled = useRef(false);
  const [viewportHeight, setViewportHeight] = useState(0);
  const layout = useMemo(() => getMapLayout(width), [width]);
  const look = getEquippedLook(progress.progress);

  const unlockedZones = getUnlockedZones(progress.progress);
  const states = CAMPAIGN_LEVELS.map(({ id }, index): StationState =>
    progress.isCampaignCompleted(id)
      ? 'completed'
      : !unlockedZones[Math.floor(index / CAMPAIGN_LEVELS_PER_ZONE)]
        ? 'locked'
        : isUnderWay(progress.getCampaignDraft(id))
          ? 'inProgress'
          : 'ready',
  );
  const completedCount = states.filter((state) => state === 'completed').length;
  const nextIndex = states.findIndex((state) => state === 'ready' || state === 'inProgress');
  const starCount = CAMPAIGN_LEVELS.reduce(
    (sum, { id }) => sum + (progress.getCampaignStars(id) ?? 0),
    0,
  );
  const lockedMessage = (zoneIndex: number) =>
    t(language, 'zoneLockedHint', {
      count: ZONE_UNLOCK_THRESHOLD,
      zone: t(language, ZONE_NAME_KEYS[(zoneIndex - 1) % ZONE_NAME_KEYS.length]!),
    });
  const completion = CAMPAIGN_LEVELS.length
    ? (completedCount / CAMPAIGN_LEVELS.length) * 100
    : 0;
  const animated = !reduceMotion;
  const viewport = viewportHeight || windowHeight;
  const focusY = nextIndex >= 0 ? layout.stations[nextIndex]!.y : layout.terminus.y;
  const scrollTarget = Math.max(0, focusY - viewport * 0.55);

  const [initialOffset] = useState(scrollTarget);
  const [tiles, setTiles] = useState(() =>
    tileRangeAround(initialOffset, viewport, layout.tileCount),
  );
  const showTilesAround = (offset: number) => {
    const next = tileRangeAround(offset, viewport, layout.tileCount);
    setTiles((current) =>
      current.first === next.first && current.last === next.last ? current : next,
    );
  };

  useEffect(() => {
    if (!viewportHeight) {
      return;
    }
    scrollRef.current?.scrollTo({ animated: hasScrolled.current, y: scrollTarget });
    hasScrolled.current = true;
    showTilesAround(scrollTarget);
    // Only re-centre when the next level or the map itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, scrollTarget, viewportHeight]);

  const mountedTop = tiles.first * MAP_TILE_HEIGHT - 160;
  const mountedBottom = (tiles.last + 1) * MAP_TILE_HEIGHT + 160;
  const isMounted = (y: number) => y >= mountedTop && y <= mountedBottom;
  const topZone = layout.zones[layout.zones.length - 1];
  const train = trainPose(layout, nextIndex);

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.hud}>
        <View style={styles.hudRow}>
          <BackButton
            accessibilityLabel={t(language, 'backToMenu')}
            onPress={() => navigation.goBack()}
          />
          <Text accessibilityRole="header" numberOfLines={1} style={styles.hudTitle}>
            {t(language, 'campaign')}
          </Text>
          <View
            accessibilityLabel={t(language, 'campaignStopsProgress', {
              completed: completedCount,
              total: CAMPAIGN_LEVELS.length,
            })}
            accessible
            style={styles.counter}
          >
            <MenuIcon kind="campaign" size={22} />
            <Text style={styles.counterText}>
              {completedCount}/{CAMPAIGN_LEVELS.length}
            </Text>
          </View>
        </View>
        <View style={styles.progressRow}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${completion}%` }]}>
              <View style={styles.progressShine} />
            </View>
          </View>
          <View
            accessibilityLabel={t(language, 'campaignStarsProgress', {
              stars: starCount,
              total: CAMPAIGN_LEVELS.length * 3,
            })}
            accessible
            style={styles.starCounter}
          >
            <StarIcon filled size={16} />
            <Text style={styles.starCounterText}>{starCount}</Text>
          </View>
        </View>
        {progress.storageError ? (
          <Text style={styles.storageWarning}>
            {translateStorageError(progress.storageError, language)}
          </Text>
        ) : null}
      </SafeAreaView>

      <ScrollView
        contentOffset={{ x: 0, y: initialOffset }}
        onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
        onMomentumScrollEnd={(event) => showTilesAround(event.nativeEvent.contentOffset.y)}
        onScroll={(event) => showTilesAround(event.nativeEvent.contentOffset.y)}
        ref={scrollRef}
        scrollEventThrottle={48}
        showsVerticalScrollIndicator={false}
        style={[styles.map, { backgroundColor: ZONE_THEMES[0]!.ground }]}
        testID="campaign-map"
      >
        <SafeAreaView edges={['bottom']}>
          <View style={{ height: layout.height, width: layout.width }}>
            <View
              style={[styles.overscrollTop, { backgroundColor: topZone?.theme.ground }]}
            />
            {/* Flat zone colours stand in for slices that are not mounted yet. */}
            {layout.zones.map((zone) => (
              <View
                key={zone.index}
                style={[
                  styles.zoneBand,
                  { backgroundColor: zone.theme.ground, height: zone.height, top: zone.top },
                ]}
              />
            ))}
            {Array.from({ length: tiles.last - tiles.first + 1 }, (_, offset) => (
              <MapTile index={tiles.first + offset} key={tiles.first + offset} layout={layout} />
            ))}
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: c.sceneryShade }]}
            />

            {layout.zones.map((zone) => {
              const bannerTop = zone.top + zone.height - 104;
              if (!isMounted(bannerTop)) {
                return null;
              }
              const zoneCompleted = states
                .slice(zone.firstLevelIndex, zone.firstLevelIndex + zone.levelCount)
                .filter((state) => state === 'completed').length;
              const zoneLocked = !unlockedZones[zone.index];
              return (
                <ZoneBanner
                  done={zoneCompleted === zone.levelCount}
                  key={zone.index}
                  locked={zoneLocked}
                  subtitle={
                    zoneLocked
                      ? t(language, 'zoneLockedBanner', {
                          count: ZONE_UNLOCK_THRESHOLD,
                          zone: t(language, ZONE_NAME_KEYS[(zone.index - 1) % ZONE_NAME_KEYS.length]!),
                        })
                      : `${t(language, 'campaignSectorTitle', {
                          sector: zone.index + 1,
                        })} · ${t(language, 'campaignSectorProgress', {
                          completed: zoneCompleted,
                          total: zone.levelCount,
                        })}`
                  }
                  theme={zone.theme}
                  title={zoneName(zone, language)}
                  top={bannerTop}
                />
              );
            })}

            {isMounted(layout.terminus.y) ? (
              <TerminusMarker
                finished={nextIndex < 0}
                label={t(language, 'campaignTerminus')}
                point={layout.terminus}
              />
            ) : null}

            {isMounted(train.y) ? <MapTrain
                animated={animated}
                livery={look.train}
                model={look.model}
                smoke={look.smoke}
                pose={train}
              /> : null}

            {CAMPAIGN_LEVELS.map(({ columns, difficulty, finale, id, rows }, index) => {
              const point = layout.stations[index]!;
              if (!isMounted(point.y)) {
                return null;
              }
              const state = states[index]!;
              const level = index + 1;
              const isNext = index === nextIndex;
              return (
                <StationButton
                  accessibilityHint={localizedDifficulty(difficulty, language)}
                  accessibilityLabel={
                    state === 'locked'
                      ? t(language, 'levelLockedAccessibility', { level })
                      : t(language, 'levelAccessibility', {
                          level,
                          rows,
                          columns,
                          status: statusLabel(state, language),
                        })
                  }
                  animated={animated}
                  callout={isNext ? statusLabel(state, language) : undefined}
                  difficulty={difficulty}
                  finale={finale}
                  finaleLabel={t(language, 'finaleTag')}
                  gridLabel={`${rows}×${columns}`}
                  isNext={isNext}
                  key={id}
                  level={level}
                  onPress={() => {
                    if (state === 'locked') {
                      const zoneIndex = Math.floor(index / CAMPAIGN_LEVELS_PER_ZONE);
                      showAlert(t(language, 'zoneLockedTitle'), lockedMessage(zoneIndex));
                      return;
                    }
                    navigation.navigate('Game', {
                      mode: 'campaign',
                      puzzleId: id,
                    });
                  }}
                  point={point}
                  stars={progress.getCampaignStars(id) ?? 0}
                  state={state}
                />
              );
            })}
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    backgroundColor: c.skyTop,
    flex: 1,
  },
  hud: {
    backgroundColor: c.skyTop,
    borderBottomColor: c.outline,
    borderBottomWidth: 3,
    gap: 10,
    paddingBottom: 12,
    paddingHorizontal: 16,
    zIndex: 2,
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
  counter: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 16,
    borderWidth: 2.5,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  counterText: {
    color: c.text,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  progressRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  starCounter: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 12,
    borderWidth: 2.5,
    flexDirection: 'row',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  starCounterText: {
    color: c.text,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  progressTrack: {
    flex: 1,
    backgroundColor: '#1F5F9E',
    borderColor: c.outline,
    borderRadius: 9,
    borderWidth: 2.5,
    height: 18,
    overflow: 'hidden',
    padding: 2,
  },
  progressFill: {
    backgroundColor: c.trainGold,
    borderRadius: 5,
    height: '100%',
    minWidth: 10,
    overflow: 'hidden',
  },
  progressShine: {
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    height: 3,
    marginHorizontal: 4,
    marginTop: 2,
    borderRadius: 2,
  },
  storageWarning: {
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2,
    color: c.trainRedDark,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  map: {
    flex: 1,
  },
  zoneBand: {
    left: 0,
    position: 'absolute',
    right: 0,
  },
  overscrollTop: {
    height: 1000,
    left: 0,
    position: 'absolute',
    right: 0,
    top: -1000,
  },
}));
