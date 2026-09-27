import { ComponentProps, ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

export type InkStampShape = 'round' | 'frame' | 'seal';

/** Number of scallops around a seal. */
const SEAL_BUMPS = 20;

/** Scalloped outline of a seal, on a square canvas of the given size. */
function sealPath(size: number, stroke: number): string {
  const center = size / 2;
  const bump = (Math.PI * size) / SEAL_BUMPS / 2;
  // The scallops bulge out by about `bump`, so the ring they sit on is pulled in.
  const radius = center - bump * 0.62 - stroke / 2;
  const point = (index: number) => {
    const angle = (index / SEAL_BUMPS) * Math.PI * 2 - Math.PI / 2;
    return `${(center + radius * Math.cos(angle)).toFixed(2)} ${(center + radius * Math.sin(angle)).toFixed(2)}`;
  };
  const arcRadius = (radius * Math.sin(Math.PI / SEAL_BUMPS) * 1.1).toFixed(2);
  return [
    `M${point(0)}`,
    ...Array.from(
      { length: SEAL_BUMPS },
      (_, index) => `A${arcRadius} ${arcRadius} 0 0 1 ${point(index + 1)}`,
    ),
    'Z',
  ].join(' ');
}

/**
 * Rubber stamp inked on paper: a solid outer ring around a thin dashed one,
 * as punched on the daily arrival ticket. Round, a rounded postmark frame, or
 * a scalloped seal. `faint` leaves only the dashed outline of a stamp still to
 * earn.
 */
export function InkStamp({
  children,
  color,
  faint = false,
  height,
  inset = 7,
  innerWidth = 1.5,
  radius,
  ringWidth = 3,
  shape = 'round',
  style,
  width,
}: {
  children?: ReactNode;
  color: string;
  faint?: boolean;
  /** Height of a frame; round stamps and seals are as tall as they are wide. */
  height?: number;
  /** Gap between the outer ring and the dashed inner one. */
  inset?: number;
  innerWidth?: number;
  /** Corner radius of a frame. */
  radius?: number;
  ringWidth?: number;
  shape?: InkStampShape;
  style?: ComponentProps<typeof Animated.View>['style'];
  width: number;
}) {
  const outerHeight = shape === 'frame' ? (height ?? width) : width;
  const outerRadius = shape === 'frame' ? (radius ?? 12) : width / 2;
  const sealInset = shape === 'seal' ? inset + width * 0.07 : inset;
  const innerHeight = outerHeight - sealInset * 2;
  const innerWidthPx = width - sealInset * 2;
  const innerRadius = shape === 'frame' ? Math.max(2, outerRadius - inset / 2) : innerWidthPx / 2;

  return (
    <Animated.View
      style={[
        styles.stamp,
        { height: outerHeight, width },
        shape === 'seal'
          ? undefined
          : {
              borderColor: color,
              borderRadius: outerRadius,
              borderStyle: faint ? 'dashed' : 'solid',
              borderWidth: faint ? Math.max(1.5, ringWidth - 1) : ringWidth,
            },
        style,
      ]}
    >
      {shape === 'seal' ? (
        <Svg height={width} style={StyleSheet.absoluteFill} width={width}>
          <Path
            d={sealPath(width, ringWidth)}
            fill="none"
            stroke={color}
            strokeDasharray={faint ? '5 4' : undefined}
            strokeLinejoin="round"
            strokeWidth={faint ? Math.max(1.5, ringWidth - 1) : ringWidth}
          />
        </Svg>
      ) : null}
      {faint ? (
        children
      ) : (
        <View
          style={[
            styles.inner,
            {
              borderColor: color,
              borderRadius: innerRadius,
              borderWidth: innerWidth,
              height: innerHeight,
              width: innerWidthPx,
            },
          ]}
        >
          {children}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stamp: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    alignItems: 'center',
    borderStyle: 'dashed',
    justifyContent: 'center',
  },
});
