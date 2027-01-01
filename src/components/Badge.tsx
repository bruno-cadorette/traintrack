import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useColors } from '../app/ThemeProvider';
import { BadgeIcon, BadgeTier } from '../game/achievements';
import { Icon, IconName } from './Icon';

/** Metal of the medal, the same by day and by night. */
const TIERS: Record<BadgeTier, { face: string; ink: string; ring: string }> = {
  bronze: { face: '#F3DFCE', ink: '#7C4A22', ring: '#B4763F' },
  silver: { face: '#E8ECF0', ink: '#465462', ring: '#8E9BA8' },
  gold: { face: '#F9EBC6', ink: '#7A5510', ring: '#CF9A31' },
};

const ICONS: Record<BadgeIcon, IconName> = {
  archive: 'archive',
  bolt: 'bolt',
  calendar: 'daily',
  flag: 'campaign',
  flame: 'flame',
  map: 'map',
  shop: 'shop',
  star: 'star',
  trophy: 'trophy',
};

/** A round medal in its metal; grey with a padlock until it is earned. */
export function Badge({
  icon,
  size = 64,
  tier,
  unlocked,
}: {
  icon: BadgeIcon;
  size?: number;
  tier: BadgeTier;
  unlocked: boolean;
}) {
  const c = useColors();
  const colors = unlocked
    ? TIERS[tier]
    : { face: c.surfaceSunken, ink: c.textMuted, ring: c.borderStrong };

  return (
    <View style={{ height: size, width: size }}>
      <Svg height={size} viewBox="0 0 64 64" width={size}>
        <Circle cx={32} cy={32} fill={colors.ring} r={31} />
        <Circle cx={32} cy={32} fill={colors.face} r={27.5} />
        <Circle
          cx={32}
          cy={32}
          fill="none"
          opacity={0.55}
          r={23.5}
          stroke={colors.ring}
          strokeWidth={1}
        />
      </Svg>
      <View style={[styles.glyph, unlocked ? undefined : styles.glyphLocked]}>
        <Icon color={colors.ink} name={ICONS[icon]} size={size * 0.44} weight={1.8} />
      </View>
      {unlocked ? null : (
        <View
          style={[
            styles.lock,
            {
              backgroundColor: c.textMuted,
              borderColor: c.surface,
              borderRadius: size * 0.18,
              height: size * 0.36,
              width: size * 0.36,
            },
          ]}
        >
          <Icon color={c.surface} name="padlock" size={size * 0.22} weight={2.6} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  glyph: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyphLocked: {
    opacity: 0.5,
  },
  lock: {
    alignItems: 'center',
    borderWidth: 2,
    bottom: -2,
    justifyContent: 'center',
    position: 'absolute',
    right: -2,
  },
});
