import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G } from 'react-native-svg';

import { fonts } from '../app/fonts';
import { AppLanguage, t, translateStorageError, TranslationKey } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { CartoonTrain } from '../components/CartoonTrain';
import { showAlert } from '../components/AppAlert';
import { Icon } from '../components/Icon';
import { COLUMN_WIDTH, ScreenHeader, useScreenStyles } from '../components/Screen';
import { TicketIcon } from '../components/Stars';
import { Surface, Tabs } from '../components/ui';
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
  const c = useColors();
  const styles = useStyles();
  if (equipped) {
    return (
      <View style={[styles.status, styles.statusEquipped]}>
        <Icon color={c.statusDone} name="check" size={17} weight={2.6} />
        <Text style={[styles.statusText, { color: c.statusDone }]}>
          {t(language, 'shopEquipped')}
        </Text>
      </View>
    );
  }
  if (owned) {
    return (
      <View style={[styles.status, styles.statusOwned]}>
        <Text style={[styles.statusText, { color: c.white }]}>{t(language, 'shopEquip')}</Text>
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
        <Surface
          border={equipped ? c.statusDone : c.border}
          pressed={pressed}
          radius={theme.radius.lg}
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
        </Surface>
      )}
    </Pressable>
  );
}

export function ShopScreen({ navigation }: Props) {
  const styles = useStyles();
  const screenStyles = useScreenStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<CosmeticKind>('model');
  const look = getEquippedLook(progress.progress);
  const balance = getTicketBalance(progress.progress);
  const columnWidth = Math.min(COLUMN_WIDTH, width - 32);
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
    <View style={screenStyles.root}>
      <ScreenHeader
        backLabel={t(language, 'backToMenu')}
        onBack={() => navigation.goBack()}
        right={
          <View
            accessibilityLabel={t(language, 'ticketBalance', { count: balance })}
            accessible
            style={styles.wallet}
          >
            <TicketIcon size={22} />
            <Text style={styles.walletText}>{balance}</Text>
          </View>
        }
        title={t(language, 'shop')}
      >
        <Tabs
          onSelect={setTab}
          selected={tab}
          tabs={TABS.map(({ kind, labelKey }) => ({ label: t(language, labelKey), value: kind }))}
        />
        {/* Above the list, so that a purchase that was not saved is never missed. */}
        {progress.storageError ? (
          <Text accessibilityLiveRegion="polite" style={screenStyles.warning}>
            {translateStorageError(progress.storageError, language)}
          </Text>
        ) : null}
      </ScreenHeader>

      <ScrollView contentContainerStyle={screenStyles.content}>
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

          <Surface radius={theme.radius.lg} style={screenStyles.panel}>
            <Text style={screenStyles.sectionTitle}>{t(language, 'shopEarnTitle')}</Text>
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
          </Surface>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wallet: {
    alignItems: 'center',
    backgroundColor: c.surfaceGold,
    borderRadius: theme.radius.sm,
    flexDirection: 'row',
    gap: 7,
    minHeight: 36,
    paddingHorizontal: 12,
  },
  walletText: {
    color: c.text,
    fontFamily: fonts.bold,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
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
    gap: 8,
    padding: 10,
  },
  preview: {
    alignItems: 'center',
    backgroundColor: c.showcase,
    borderRadius: theme.radius.sm,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cardName: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 16,
    paddingHorizontal: 2,
  },
  status: {
    alignItems: 'center',
    borderRadius: theme.radius.sm,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 36,
  },
  statusEquipped: {
    backgroundColor: c.statusDoneSoft,
  },
  statusOwned: {
    backgroundColor: c.primary,
  },
  statusPrice: {
    backgroundColor: c.surfaceGold,
  },
  statusLocked: {
    backgroundColor: c.surfaceSunken,
  },
  statusText: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  earnRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  earnText: {
    color: c.textMuted,
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
}));
