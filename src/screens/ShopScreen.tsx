import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G } from 'react-native-svg';

import { AppLanguage, t, translateStorageError, TranslationKey } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { CartoonTrain } from '../components/CartoonTrain';
import { showAlert } from '../components/AppAlert';
import { BackButton, ChunkyFrame } from '../components/GameMenu';
import { TicketIcon } from '../components/Stars';
import {
  CATALOG,
  Cosmetic,
  CosmeticKind,
  EquippedLook,
  getEquippedLook,
  isCosmeticOwned,
  RailLivery,
} from '../content/cosmetics';
import { ProgressDocument } from '../storage/progressStorage';
import { RailArtwork } from '../game/components/RailArtwork';
import { RailShape } from '../game/types';
import {
  getTicketBalance,
  TICKETS_PER_ARCHIVE,
  TICKETS_PER_DAILY,
  TICKETS_PER_STAR,
} from '../game/wallet';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'Shop'>;

/** Shop tabs, in order: engines, paint jobs, rails and smoke. */
const TABS: readonly { kind: CosmeticKind; labelKey: TranslationKey }[] = [
  { kind: 'model', labelKey: 'shopTabModels' },
  { kind: 'train', labelKey: 'shopTabTrains' },
  { kind: 'rail', labelKey: 'shopTabRails' },
  { kind: 'smoke', labelKey: 'shopTabSmoke' },
];

function equippedIdFor(kind: CosmeticKind, progress: ProgressDocument): string {
  switch (kind) {
    case 'model':
      return progress.equippedModel;
    case 'train':
      return progress.equippedTrain;
    case 'rail':
      return progress.equippedRail;
    case 'smoke':
      return progress.equippedSmoke;
  }
}

const CARD_GAP = 12;
/** Corners and straights closing into an oval, to show off a set of rails. */
const RAIL_LOOP: readonly (readonly RailShape[])[] = [
  ['east-south', 'horizontal', 'south-west'],
  ['north-east', 'horizontal', 'west-north'],
];

function RailPreview({ livery, width }: { livery: RailLivery; width: number }) {
  return (
    <Svg height={(width * 2) / 3} viewBox="0 0 300 200" width={width}>
      {RAIL_LOOP.map((row, rowIndex) =>
        row.map((shape, columnIndex) => (
          <G key={`${rowIndex}-${columnIndex}`} x={columnIndex * 100} y={rowIndex * 100}>
            <RailArtwork livery={livery} shape={shape} />
          </G>
        )),
      )}
    </Svg>
  );
}

function ItemStatus({
  affordable,
  equipped,
  language,
  missing,
  owned,
  price,
}: {
  affordable: boolean;
  equipped: boolean;
  language: AppLanguage;
  missing: number;
  owned: boolean;
  price: number;
}) {
  const styles = useStyles();
  if (equipped) {
    return (
      <View style={[styles.status, styles.statusEquipped]}>
        <Text style={[styles.statusText, styles.statusTextLight]}>
          {`✓ ${t(language, 'shopEquipped')}`}
        </Text>
      </View>
    );
  }
  if (owned) {
    return (
      <View style={[styles.status, styles.statusOwned]}>
        <Text style={[styles.statusText, styles.statusTextLight]}>{t(language, 'shopEquip')}</Text>
      </View>
    );
  }
  return (
    <View style={[styles.status, affordable ? styles.statusPrice : styles.statusLocked]}>
      <TicketIcon size={18} />
      <Text style={styles.statusText}>
        {affordable ? price : t(language, 'shopMissing', { count: missing })}
      </Text>
    </View>
  );
}

/** The item as it would look on the player's train, with the rest of the current look. */
function ItemPreview({ item, look, width }: { item: Cosmetic; look: EquippedLook; width: number }) {
  if (item.kind === 'rail') {
    return <RailPreview livery={item.livery} width={width * 0.78} />;
  }
  return (
    <CartoonTrain
      animated={false}
      groundSpeed={1}
      livery={item.kind === 'train' ? item.livery : look.train}
      model={item.kind === 'model' ? item.model : look.model}
      smoke={item.kind === 'smoke' ? item.smoke : look.smoke}
      smokeMode="still"
      width={width - 30}
    />
  );
}

function ShopCard({
  balance,
  equipped,
  item,
  language,
  look,
  onPress,
  owned,
  width,
}: {
  balance: number;
  equipped: boolean;
  item: Cosmetic;
  language: AppLanguage;
  look: EquippedLook;
  onPress: () => void;
  owned: boolean;
  width: number;
}) {
  const c = useColors();
  const styles = useStyles();
  const name = t(language, item.nameKey);
  const affordable = balance >= item.price;
  const label = equipped
    ? t(language, 'shopItemEquipped', { name })
    : owned
      ? t(language, 'shopItemOwned', { name })
      : t(language, 'shopItemPrice', { name, price: item.price });

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: !owned && !affordable, selected: equipped }}
      disabled={equipped || (!owned && !affordable)}
      onPress={onPress}
      style={{ width }}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={6}
          edge={equipped ? c.statusDoneEdge : c.settingsEdge}
          face={c.surface}
          pressed={pressed}
          radius={18}
          style={styles.cardFace}
        >
          <View style={[styles.preview, { height: width * 0.66 }]}>
            <ItemPreview item={item} look={look} width={width} />
          </View>
          <Text numberOfLines={1} style={styles.cardName}>
            {name}
          </Text>
          <ItemStatus
            affordable={affordable}
            equipped={equipped}
            language={language}
            missing={item.price - balance}
            owned={owned}
            price={item.price}
          />
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

export function ShopScreen({ navigation }: Props) {
  const styles = useStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<CosmeticKind>('model');
  const look = getEquippedLook(progress.progress);
  const balance = getTicketBalance(progress.progress);
  const columnWidth = Math.min(430, width - 32);
  const cardWidth = Math.floor((columnWidth - CARD_GAP) / 2);
  const items = CATALOG[tab];
  const equippedId = equippedIdFor(tab, progress.progress);

  const choose = (item: Cosmetic) => {
    if (isCosmeticOwned(item.id, progress.progress.ownedCosmetics)) {
      void progress.equipCosmetic(item.id);
      return;
    }
    const name = t(language, item.nameKey);
    showAlert(
      t(language, 'shopConfirmTitle', { name }),
      t(language, 'shopConfirmMessage', { price: item.price, rest: balance - item.price }),
      [
        { text: t(language, 'cancel'), style: 'cancel' },
        { text: t(language, 'shopBuy'), onPress: () => void progress.buyCosmetic(item.id) },
      ],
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
            {t(language, 'shop')}
          </Text>
          <View
            accessibilityLabel={t(language, 'ticketBalance', { count: balance })}
            accessible
            style={styles.wallet}
          >
            <TicketIcon size={24} />
            <Text style={styles.walletText}>{balance}</Text>
          </View>
        </View>
        <View style={styles.tabs}>
          {TABS.map(({ kind, labelKey }) => {
            const selected = tab === kind;
            return (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                key={kind}
                onPress={() => setTab(kind)}
                style={[styles.tab, selected ? styles.tabSelected : undefined]}
              >
                <Text
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  style={[styles.tabText, selected ? styles.tabTextSelected : undefined]}
                >
                  {t(language, labelKey)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {/* Above the list, so that a purchase that was not saved is never missed. */}
        {progress.storageError ? (
          <Text accessibilityLiveRegion="polite" style={styles.storageWarning}>
            {translateStorageError(progress.storageError, language)}
          </Text>
        ) : null}
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.content}>
        <SafeAreaView edges={['bottom']} style={[styles.column, { width: columnWidth }]}>
          <View style={styles.grid}>
            {items.map((item) => {
              const owned = isCosmeticOwned(item.id, progress.progress.ownedCosmetics);
              return (
                <ShopCard
                  balance={balance}
                  equipped={equippedId === item.id && owned}
                  item={item}
                  key={item.id}
                  language={language}
                  look={look}
                  onPress={() => choose(item)}
                  owned={owned}
                  width={cardWidth}
                />
              );
            })}
          </View>

          <View style={styles.earn}>
            <Text style={styles.earnTitle}>{t(language, 'shopEarnTitle')}</Text>
            {[
              t(language, 'shopEarnStar', { count: TICKETS_PER_STAR }),
              t(language, 'shopEarnDaily', { count: TICKETS_PER_DAILY }),
              t(language, 'shopEarnArchive', { count: TICKETS_PER_ARCHIVE }),
              t(language, 'shopEarnAchievements'),
            ].map((line) => (
              <View key={line} style={styles.earnRow}>
                <TicketIcon size={16} />
                <Text style={styles.earnText}>{line}</Text>
              </View>
            ))}
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  storageWarning: {
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 12,
    borderWidth: 2,
    color: c.text,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
    overflow: 'hidden',
    padding: 8,
  },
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
  wallet: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 16,
    borderWidth: 2.5,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  walletText: {
    color: c.text,
    fontSize: 17,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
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
    paddingVertical: 18,
  },
  column: {
    gap: 18,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CARD_GAP,
  },
  cardFace: {
    alignItems: 'center',
    gap: 6,
    padding: 10,
  },
  preview: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: c.surfaceSoft,
    borderRadius: 12,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cardName: {
    color: c.text,
    fontSize: 14,
    fontWeight: '900',
  },
  status: {
    alignItems: 'center',
    alignSelf: 'stretch',
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2,
    flexDirection: 'row',
    gap: 5,
    justifyContent: 'center',
    minHeight: 32,
  },
  statusEquipped: {
    backgroundColor: c.statusDone,
  },
  statusOwned: {
    backgroundColor: c.dailyFace,
  },
  statusPrice: {
    backgroundColor: c.surfaceGold,
  },
  statusLocked: {
    backgroundColor: c.surfaceSunken,
    opacity: 0.8,
  },
  statusText: {
    color: c.text,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  statusTextLight: {
    color: c.white,
  },
  earn: {
    backgroundColor: c.surfaceGlass,
    borderColor: c.outline,
    borderRadius: 16,
    borderWidth: 2.5,
    gap: 6,
    padding: 12,
  },
  earnTitle: {
    color: c.accentText,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
  },
  earnRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  earnText: {
    color: c.text,
    fontSize: 13,
    fontWeight: '700',
  },
}));
