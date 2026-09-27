import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { AppLanguage, t, TranslationKey } from '../../app/locale';
import { makeStyles, useColors } from '../../app/ThemeProvider';
import { ZONE_NAME_KEYS, ZONE_THEMES } from '../../components/CampaignMap';
import { useDialogStyles } from '../../components/dialogStyles';
import { ChunkyCard, GameButton, Medallion } from '../../components/GameMenu';
import { StarRow } from '../../components/Stars';
import { formatDailyTime, formatDuration } from '../dailyProgress';
import { CampaignStarResult } from '../stars';
import { Terrain } from '../types';
import { HudIcon } from './GameControls';
import { TERRAIN_TEXT, TerrainPreview } from './TerrainIntro';

const RULE_SECTIONS: readonly [TranslationKey, TranslationKey][] = [
  ['objectiveTitle', 'objectiveBody'],
  ['readCluesTitle', 'readCluesBody'],
  ['placeRailsTitle', 'placeRailsBody'],
  ['dragTitle', 'dragBody'],
  ['otherToolsTitle', 'otherToolsBody'],
];

export function HelpDialog({
  language,
  onClose,
  onReplayTutorial,
  terrains = [],
  visible,
}: {
  language: AppLanguage;
  onClose: () => void;
  onReplayTutorial: () => void;
  /** Special grounds on the current board, explained after the basic rules. */
  terrains?: readonly Terrain[];
  visible: boolean;
}) {
  const c = useColors();
  const dialogStyles = useDialogStyles();
  const styles = useStyles();
  const { height } = useWindowDimensions();
  return (
    <Modal
      accessibilityViewIsModal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible={visible}
    >
      <View style={dialogStyles.modalBackdrop}>
        <ChunkyCard style={{ maxHeight: height * 0.86 }}>
          <ScrollView
            contentContainerStyle={dialogStyles.scrollContent}
            showsVerticalScrollIndicator={false}
            style={dialogStyles.scroll}
          >
            <View style={dialogStyles.header}>
              <Medallion color={c.dailyFace}>
                <HudIcon color={c.white} name="help" size={28} />
              </Medallion>
              <Text style={dialogStyles.eyebrow}>{t(language, 'guideEyebrow')}</Text>
              <Text style={dialogStyles.title}>{t(language, 'rulesTitle')}</Text>
            </View>
            {terrains.map((terrain) => (
              <View key={terrain} style={[dialogStyles.section, styles.terrainSection]}>
                <TerrainPreview size={30} terrain={terrain} />
                <View style={styles.terrainText}>
                  <Text style={dialogStyles.sectionTitle}>
                    {t(language, TERRAIN_TEXT[terrain].title).toUpperCase()}
                  </Text>
                  <Text style={dialogStyles.sectionText}>
                    {t(language, TERRAIN_TEXT[terrain].body)}
                  </Text>
                </View>
              </View>
            ))}
            {RULE_SECTIONS.map(([title, body]) => (
              <View key={title} style={dialogStyles.section}>
                <Text style={dialogStyles.sectionTitle}>{t(language, title)}</Text>
                <Text style={dialogStyles.sectionText}>{t(language, body)}</Text>
              </View>
            ))}
          </ScrollView>
          <GameButton
            accessibilityLabel={t(language, 'closeHelp')}
            label={t(language, 'continue')}
            onPress={onClose}
          />
          <GameButton
            label={t(language, 'tutorialReplay')}
            onPress={onReplayTutorial}
            variant="secondary"
          />
        </ChunkyCard>
      </View>
    </Modal>
  );
}

type DialogAction = { label: string; onPress: () => void };

function StarCriteria({
  durationMs,
  language,
  result,
}: {
  durationMs: number;
  language: AppLanguage;
  result: CampaignStarResult;
}) {
  const styles = useStyles();
  const criteria = [
    { met: true, label: t(language, 'starFinished') },
    { met: result.noHint, label: t(language, 'starNoHint') },
    {
      met: result.underTarget,
      label: t(language, 'starUnderTarget', { time: formatDailyTime(result.targetMs) }),
    },
  ];
  return (
    <View style={styles.criteria}>
      {criteria.map(({ label, met }) => (
        <View key={label} style={styles.criterion}>
          <Text style={[styles.criterionMark, met ? styles.criterionMet : undefined]}>
            {met ? '✓' : '✗'}
          </Text>
          <Text style={[styles.criterionText, met ? undefined : styles.criterionMissed]}>
            {label}
          </Text>
        </View>
      ))}
      <Text style={styles.criteriaTime}>
        {t(language, 'timePrefix', { duration: formatDuration(durationMs, language) })}
      </Text>
    </View>
  );
}

/** End-of-puzzle card: stars for the campaign, the time for dated puzzles, then what to do next. */
export function ResultDialog({
  accentColor,
  campaignResult,
  durationMs,
  language,
  message,
  onClose,
  onReplay,
  primaryAction,
  secondaryAction,
  showTime,
  unlockedZone,
  visible,
}: {
  accentColor: string;
  campaignResult: CampaignStarResult | null;
  durationMs: number;
  language: AppLanguage;
  message: string;
  onClose: () => void;
  onReplay?: () => void;
  primaryAction?: DialogAction;
  secondaryAction: DialogAction;
  showTime: boolean;
  /** Zone opened by this win, announced in a banner of its colour. */
  unlockedZone: number | null;
  visible: boolean;
}) {
  const c = useColors();
  const styles = useStyles();
  const dialogStyles = useDialogStyles();
  return (
    <Modal
      accessibilityViewIsModal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible={visible}
    >
      <View style={dialogStyles.modalBackdrop}>
        <ChunkyCard style={dialogStyles.compactDialog}>
          <View style={dialogStyles.header}>
            {campaignResult ? (
              <View
                accessibilityLabel={t(language, 'starsEarned', { stars: campaignResult.stars })}
                accessible
              >
                <StarRow arc count={campaignResult.stars} size={44} />
              </View>
            ) : (
              <Medallion color={c.statusDone}>
                <Text style={dialogStyles.check}>✓</Text>
              </Medallion>
            )}
            <View style={[dialogStyles.ribbon, { backgroundColor: accentColor }]}>
              <Text style={dialogStyles.ribbonText}>{t(language, 'resultEyebrow')}</Text>
            </View>
            <Text style={dialogStyles.title}>{t(language, 'resultTitle')}</Text>
          </View>
          {campaignResult ? (
            <StarCriteria durationMs={durationMs} language={language} result={campaignResult} />
          ) : null}
          {unlockedZone !== null ? (
            <View
              style={[styles.unlockBanner, { backgroundColor: ZONE_THEMES[unlockedZone]!.banner }]}
            >
              <Text style={styles.unlockText}>
                {t(language, 'zoneUnlocked', {
                  zone: t(language, ZONE_NAME_KEYS[unlockedZone]!),
                })}
              </Text>
            </View>
          ) : null}
          <Text style={dialogStyles.text}>{message}</Text>
          {showTime ? (
            <Text style={styles.time}>
              {t(language, 'timePrefix', { duration: formatDuration(durationMs, language) })}
            </Text>
          ) : null}
          {primaryAction ? (
            <GameButton label={primaryAction.label} onPress={primaryAction.onPress} />
          ) : null}
          <GameButton
            label={secondaryAction.label}
            onPress={secondaryAction.onPress}
            variant="secondary"
          />
          {onReplay ? (
            <Pressable accessibilityRole="button" onPress={onReplay} style={styles.replayButton}>
              <Text style={styles.replayText}>{t(language, 'replay')}</Text>
            </Pressable>
          ) : null}
        </ChunkyCard>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  terrainSection: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  terrainText: {
    flex: 1,
    gap: 4,
  },
  criteria: {
    backgroundColor: c.surface,
    borderColor: c.settingsEdge,
    borderRadius: 16,
    borderWidth: 2,
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  criterion: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  criterionMark: {
    color: c.trainRed,
    fontSize: 16,
    fontWeight: '900',
    width: 16,
  },
  criterionMet: {
    color: c.statusDone,
  },
  criterionText: {
    color: c.text,
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  criterionMissed: {
    opacity: 0.55,
  },
  criteriaTime: {
    color: c.accentText,
    fontSize: 13,
    fontWeight: '900',
    marginTop: 2,
    textAlign: 'center',
  },
  unlockBanner: {
    borderColor: c.outline,
    borderRadius: 12,
    borderWidth: 2.5,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  unlockText: {
    color: c.white,
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: c.outline,
    textShadowOffset: { height: 1.5, width: 0 },
    textShadowRadius: 0,
  },
  time: {
    color: c.accentText,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  replayButton: {
    alignItems: 'center',
    alignSelf: 'stretch',
    justifyContent: 'center',
    minHeight: 40,
  },
  replayText: {
    color: c.text,
    fontSize: 14,
    fontWeight: '900',
    opacity: 0.7,
    textDecorationLine: 'underline',
  },
}));
