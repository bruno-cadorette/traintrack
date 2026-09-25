import { View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { theme } from '../app/theme';

export function TrainIllustration({
  width = 190,
  height = 110,
  arcade = false,
}: {
  width?: number;
  height?: number;
  arcade?: boolean;
}) {
  const railColor = arcade ? theme.arcade.track : theme.gameHud.rail;
  const sleeperColor = arcade ? theme.arcade.trackGlow : theme.gameHud.tealDark;
  const outlineColor = arcade ? theme.arcade.ink : theme.gameHud.ink;
  const bodyColor = arcade ? theme.arcade.panelRaised : theme.gameHud.tealDark;
  const boilerColor = arcade ? theme.arcade.cyan : theme.gameHud.teal;
  const cabColor = arcade ? theme.arcade.gold : theme.gameHud.yellow;
  const accentColor = arcade ? theme.arcade.coral : theme.gameHud.coral;
  const windowColor = arcade ? theme.arcade.panel : theme.gameHud.panel;

  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <Svg height={height} viewBox="0 0 190 110" width={width}>
        {[20, 44, 68, 92, 116, 140, 164].map((x) => (
          <Line
            key={x}
            stroke={sleeperColor}
            strokeLinecap="round"
            strokeWidth={4}
            x1={x}
            x2={x - 2}
            y1={87}
            y2={105}
          />
        ))}
        <Line stroke={railColor} strokeWidth={4} x1={13} x2={177} y1={92} y2={92} />
        <Line stroke={railColor} strokeWidth={4} x1={13} x2={177} y1={101} y2={101} />

        <Circle cx={52} cy={78} fill={outlineColor} r={10} />
        <Circle cx={52} cy={78} fill={cabColor} r={4} />
        <Circle cx={91} cy={78} fill={outlineColor} r={10} />
        <Circle cx={91} cy={78} fill={cabColor} r={4} />
        <Circle cx={128} cy={78} fill={outlineColor} r={10} />
        <Circle cx={128} cy={78} fill={cabColor} r={4} />

        <Path
          d="M34 70 V50 H43 V35 H80 L88 50 H124 Q140 50 145 64 L158 69 V78 H34 Z"
          fill={bodyColor}
          stroke={outlineColor}
          strokeLinejoin="round"
          strokeWidth={3}
        />
        <Path
          d="M43 49 V36 H79 L85 49 Z"
          fill={cabColor}
          stroke={outlineColor}
          strokeLinejoin="round"
          strokeWidth={2}
        />
        <Rect
          fill={windowColor}
          height={10}
          rx={2}
          stroke={outlineColor}
          strokeWidth={1.5}
          width={11}
          x={49}
          y={38}
        />
        <Rect
          fill={windowColor}
          height={10}
          rx={2}
          stroke={outlineColor}
          strokeWidth={1.5}
          width={11}
          x={65}
          y={38}
        />
        <Path
          d="M88 52 H123 Q137 52 141 64 L145 72 H88 Z"
          fill={boilerColor}
          stroke={outlineColor}
          strokeLinejoin="round"
          strokeWidth={2}
        />
        <Path
          d="M126 48 L130 29 H146 L151 54"
          fill={accentColor}
          stroke={outlineColor}
          strokeLinejoin="round"
          strokeWidth={3}
        />
        <Rect
          fill={outlineColor}
          height={5}
          rx={2}
          width={22}
          x={127}
          y={27}
        />
        <Circle cx={148} cy={62} fill={cabColor} r={4} />
        <Path
          d="M145 73 L161 77 L153 83 H143"
          fill={accentColor}
          stroke={outlineColor}
          strokeLinejoin="round"
          strokeWidth={2}
        />

        <Circle
          cx={109}
          cy={29}
          fill={arcade ? theme.arcade.trackGlow : theme.gameHud.panel}
          opacity={0.85}
          r={8}
        />
        <Circle
          cx={119}
          cy={24}
          fill={arcade ? theme.arcade.trackGlow : theme.gameHud.panel}
          opacity={0.75}
          r={10}
        />
      </Svg>
    </View>
  );
}
