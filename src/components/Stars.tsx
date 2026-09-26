import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { theme } from '../app/theme';

const c = theme.menu;
const STAR_PATH =
  'M12 2.6 L14.8 8.6 L21.3 9.3 L16.4 13.7 L17.8 20.2 L12 16.9 L6.2 20.2 L7.6 13.7 L2.7 9.3 L9.2 8.6 Z';
const EMPTY_FILL = '#D5DCE4';

export function StarIcon({ filled, size = 18 }: { filled: boolean; size?: number }) {
  return (
    <Svg height={size} viewBox="0 0 24 24" width={size}>
      <Path
        d={STAR_PATH}
        fill={filled ? c.trainGold : EMPTY_FILL}
        stroke={c.outline}
        strokeLinejoin="round"
        strokeWidth={2.2}
      />
      {filled ? (
        <Path
          d="M9.8 10.4 L11.3 7.4"
          fill="none"
          opacity={0.7}
          stroke={c.white}
          strokeLinecap="round"
          strokeWidth={1.8}
        />
      ) : null}
    </Svg>
  );
}

/** Three stars, the earned ones in gold; `arc` lifts the middle one like a crown. */
export function StarRow({
  arc = false,
  count,
  size = 18,
}: {
  arc?: boolean;
  count: number;
  size?: number;
}) {
  return (
    <View style={styles.row}>
      {[0, 1, 2].map((index) => (
        <View
          key={index}
          style={arc && index !== 1 ? { marginTop: size * 0.35 } : undefined}
        >
          <StarIcon filled={index < count} size={index === 1 && arc ? size * 1.2 : size} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 1,
  },
});
