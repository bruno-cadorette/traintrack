import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useColors } from '../app/ThemeProvider';

const STAR_PATH =
  'M12 2.6 L14.8 8.6 L21.3 9.3 L16.4 13.7 L17.8 20.2 L12 16.9 L6.2 20.2 L7.6 13.7 L2.7 9.3 L9.2 8.6 Z';

export function StarIcon({ filled, size = 18 }: { filled: boolean; size?: number }) {
  const c = useColors();
  return (
    <Svg height={size} viewBox="0 0 24 24" width={size}>
      <Path
        d={STAR_PATH}
        fill={filled ? c.trainGold : c.starEmpty}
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

/** Gold ticket, the shop currency. */
export function TicketIcon({ size = 20 }: { size?: number }) {
  const c = useColors();
  return (
    <Svg height={size * 0.7} viewBox="0 0 24 16" width={size}>
      <Path
        d="M2 2.5 H22 V6.2 A1.9 1.9 0 0 0 22 9.8 V13.5 H2 V9.8 A1.9 1.9 0 0 0 2 6.2 Z"
        fill={c.trainGold}
        stroke={c.outline}
        strokeLinejoin="round"
        strokeWidth={1.8}
      />
      <Path d="M8 3.5 V12.5" stroke={c.outline} strokeDasharray="1.6 1.6" strokeWidth={1.2} />
      <Path
        d="M14.5 5.2 L15.3 7 L17.2 7.2 L15.8 8.4 L16.2 10.3 L14.5 9.3 L12.8 10.3 L13.2 8.4 L11.8 7.2 L13.7 7 Z"
        fill={c.white}
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 1,
  },
});
