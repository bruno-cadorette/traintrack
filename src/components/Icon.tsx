import { ReactNode } from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { useColors } from '../app/ThemeProvider';

/** Line icons on a 24 × 24 grid, all drawn with the same stroke. */
const ICONS = {
  back: <Path d="M14.5 5 L7.5 12 L14.5 19" />,
  forward: <Path d="M9.5 5 L16.5 12 L9.5 19" />,
  check: <Path d="M5 12.5 L10 17.5 L19 7" />,
  close: <Path d="M6 6 L18 18 M18 6 L6 18" />,
  help: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M9.5 9.6 A2.6 2.6 0 1 1 13.3 11.9 C12.4 12.5 12 13 12 14 M12 17 V17.1" />
    </>
  ),
  settings: (
    <>
      <Path d="M4 7.5 H12.5 M17.5 7.5 H20 M4 16.5 H6.5 M11.5 16.5 H20" />
      <Circle cx={15} cy={7.5} r={2.5} />
      <Circle cx={9} cy={16.5} r={2.5} />
    </>
  ),
  undo: <Path d="M8.5 6 L4 10.5 L8.5 15 M4 10.5 H14.5 A4.75 4.75 0 0 1 14.5 20 H11" />,
  redo: <Path d="M15.5 6 L20 10.5 L15.5 15 M20 10.5 H9.5 A4.75 4.75 0 0 0 9.5 20 H13" />,
  hint: (
    <Path d="M9.5 18 H14.5 M10.5 21 H13.5 M8.9 14.8 A6.5 6.5 0 1 1 15.1 14.8 C14.6 15.2 14.5 15.5 14.5 16 H9.5 C9.5 15.5 9.4 15.2 8.9 14.8 Z" />
  ),
  erase: <Path d="M8.5 19 L4 14.5 L13 5.5 L20 12.5 L13.5 19 Z M9 9.5 L16 16.5 M8.5 19 H20" />,
  clock: (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M12 7.5 V12 L15 14" />
    </>
  ),
  campaign: (
    <>
      <Circle cx={6} cy={19} r={2.5} />
      <Circle cx={18} cy={5} r={2.5} />
      <Path d="M8.5 19 H16.5 A3.5 3.5 0 0 0 16.5 12 H7.5 A3.5 3.5 0 0 1 7.5 5 H15.5" />
    </>
  ),
  daily: (
    <>
      <Rect height={15.5} rx={2.5} width={17} x={3.5} y={5} />
      <Path d="M3.5 10 H20.5 M8 3 V6.5 M16 3 V6.5 M9 15 L11.2 17.2 L15.2 13.2" />
    </>
  ),
  archive: <Path d="M4 12 A8 8 0 1 0 6.6 6.1 M4 4.5 V8.5 H8 M12 8 V12.5 L15 14.3" />,
  shop: <Path d="M5.5 8 H18.5 L19.5 20 H4.5 Z M8.5 10.5 V7 A3.5 3.5 0 0 1 15.5 7 V10.5" />,
  stats: <Path d="M5 20 V13 M12 20 V4.5 M19 20 V9" />,
  trophy: (
    <Path d="M7.5 4 H16.5 V10 A4.5 4.5 0 0 1 7.5 10 Z M7.5 6 H4 A3.6 3.6 0 0 0 7.8 10.8 M16.5 6 H20 A3.6 3.6 0 0 1 16.2 10.8 M12 14.5 V18 M8 20.5 H16 M9.5 20.5 C9.5 19 10.5 18 12 18 C13.5 18 14.5 19 14.5 20.5" />
  ),
  flame: (
    <Path d="M12.2 3 C13 6.8 18 9 18 14.3 A6 6 0 0 1 6 14.3 C6 11.8 7.3 10.3 8.4 8.8 C8.8 10.4 9.5 11.2 10.5 11.6 C10.1 8.4 10.5 5.5 12.2 3 Z" />
  ),
  star: (
    <Path d="M12 3.8 L14.5 9.1 L20.3 9.8 L16 13.8 L17.2 19.5 L12 16.6 L6.8 19.5 L8 13.8 L3.7 9.8 L9.5 9.1 Z" />
  ),
  map: <Path d="M3.5 6.5 L9 4 L15 6.5 L20.5 4 V17.5 L15 20 L9 17.5 L3.5 20 Z M9 4 V17.5 M15 6.5 V20" />,
  bolt: <Path d="M13 3 L5.5 13.5 H11 L10 21 L18.5 10 H12.5 Z" />,
  stamp: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Circle cx={12} cy={12} r={5.2} strokeDasharray="2.4 2.4" />
    </>
  ),
  padlock: (
    <>
      <Path d="M8 10.5 V7.5 A4 4 0 0 1 16 7.5 V10.5" />
      <Rect height={9.5} rx={2} width={13} x={5.5} y={10.5} />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

export function Icon({
  color,
  name,
  size = 22,
  weight = 1.9,
}: {
  color?: string;
  name: IconName;
  size?: number;
  /** Stroke width on the 24-unit grid. */
  weight?: number;
}) {
  const c = useColors();
  return (
    <Svg height={size} viewBox="0 0 24 24" width={size}>
      <G
        fill="none"
        stroke={color ?? c.text}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={weight}
      >
        {ICONS[name]}
      </G>
    </Svg>
  );
}
