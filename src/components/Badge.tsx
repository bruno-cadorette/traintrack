import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { useColors } from '../app/ThemeProvider';
import { BadgeIcon, BadgeTier } from '../game/achievements';
import { Padlock } from './CampaignMap';
import { MenuIcon } from './GameMenu';
import { StarIcon } from './Stars';

/** Metal of the medal and colour of its ribbon, the same by day and by night. */
const TIERS: Record<BadgeTier, { ring: string; face: string; shine: string; ribbon: string }> = {
  bronze: { ring: '#A8612B', face: '#E09A5E', shine: '#F6C9A0', ribbon: '#3A86FF' },
  silver: { ring: '#7F8C9C', face: '#CBD4DE', shine: '#F2F5F8', ribbon: '#E63946' },
  gold: { ring: '#C98A00', face: '#FFC23C', shine: '#FFE9A8', ribbon: '#8B5CF6' },
};

const OUTLINE = '#1D2B3A';

/** Icons that MenuIcon does not already draw, on a 32×32 canvas. */
function GlyphPath({ icon }: { icon: BadgeIcon }) {
  switch (icon) {
    case 'map':
      return (
        <G stroke={OUTLINE} strokeLinejoin="round" strokeWidth={2.2}>
          <Path d="M4 8 L12 5 L20 8 L28 5 V24 L20 27 L12 24 L4 27 Z" fill="#FFF6DE" />
          <Path d="M12 5 V24 M20 8 V27" fill="none" />
          <Path d="M7 20 Q11 13 15 17 T25 11" fill="none" stroke="#E63946" strokeDasharray="2 2" />
        </G>
      );
    case 'trophy':
      return (
        <G stroke={OUTLINE} strokeLinejoin="round" strokeWidth={2.2}>
          <Path d="M9 7 C3 7 3 15 11 16 M23 7 C29 7 29 15 21 16" fill="none" />
          <Path d="M9 5 H23 V12 C23 18 19 21 16 21 C13 21 9 18 9 12 Z" fill="#FFC23C" />
          <Path d="M14 21 H18 V25 H14 Z" fill="#E09A00" />
          <Path d="M10 25 H22 V28 H10 Z" fill="#FFC23C" />
        </G>
      );
    case 'flame':
      return (
        <G stroke={OUTLINE} strokeLinejoin="round" strokeWidth={2.2}>
          <Path
            d="M16 3 C18 9 25 11 25 19 C25 25 21 29 16 29 C11 29 7 25 7 19 C7 14 10 12 11 8 C13 11 14 12 15 13 C16 10 16 6 16 3 Z"
            fill="#FF7A1C"
          />
          <Path d="M16 16 C17 19 20 20 20 23 C20 26 18 27 16 27 C14 27 12 26 12 23 C12 21 14 20 16 16 Z" fill="#FFC23C" />
        </G>
      );
    case 'bolt':
      return (
        <Path
          d="M18 3 L7 18 H15 L13 29 L25 13 H17 Z"
          fill="#FFD84D"
          stroke={OUTLINE}
          strokeLinejoin="round"
          strokeWidth={2.2}
        />
      );
    default:
      return null;
  }
}

function Glyph({ icon, size }: { icon: BadgeIcon; size: number }) {
  if (icon === 'star') {
    return <StarIcon filled size={size} />;
  }
  if (icon === 'flag' || icon === 'calendar' || icon === 'archive' || icon === 'shop') {
    const kind = icon === 'flag' ? 'campaign' : icon === 'calendar' ? 'daily' : icon;
    return <MenuIcon kind={kind} size={size} />;
  }
  return (
    <Svg height={size} viewBox="0 0 32 32" width={size}>
      <GlyphPath icon={icon} />
    </Svg>
  );
}

/** A medal with ribbon tails; greyed out with a padlock until it is earned. */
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
    : { ring: c.settingsEdge, face: c.switchOff, shine: c.surfaceSunken, ribbon: c.settingsEdge };
  const height = size * 1.12;

  return (
    <View style={{ height, width: size }}>
      <Svg height={height} viewBox="0 0 64 72" width={size}>
        <G stroke={OUTLINE} strokeLinejoin="round" strokeWidth={2.5}>
          <Path d="M20 46 L12 70 L20 65 L25 70 L30 52 Z" fill={colors.ribbon} />
          <Path d="M44 46 L52 70 L44 65 L39 70 L34 52 Z" fill={colors.ribbon} />
          <Circle cx={32} cy={30} fill={colors.ring} r={28} />
          <Circle cx={32} cy={30} fill={colors.face} r={21} />
        </G>
        <Path d="M16 22 A17 17 0 0 1 30 12" fill="none" stroke={colors.shine} strokeLinecap="round" strokeWidth={3} />
      </Svg>
      <View style={[styles.glyph, { height: size * 0.94, opacity: unlocked ? 1 : 0.35 }]}>
        <Glyph icon={icon} size={size * 0.4} />
      </View>
      {unlocked ? null : (
        <View style={[styles.lock, { borderRadius: size * 0.17, height: size * 0.34, width: size * 0.34 }]}>
          <Padlock color={c.white} size={size * 0.2} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  glyph: {
    alignItems: 'center',
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  lock: {
    alignItems: 'center',
    backgroundColor: '#6F7B88',
    borderColor: OUTLINE,
    borderWidth: 2,
    justifyContent: 'center',
    position: 'absolute',
    right: 0,
    top: 0,
  },
});
