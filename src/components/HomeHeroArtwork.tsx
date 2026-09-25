import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import { theme } from '../app/theme';

const VIEW_WIDTH = 390;
const VIEW_HEIGHT = 370;

const WHEELS = [
  { center: 105, radius: 16 },
  { center: 153, radius: 21 },
  { center: 213, radius: 21 },
  { center: 262, radius: 16 },
];

export function HomeHeroArtwork() {
  const motion = useRef(new Animated.Value(0)).current;
  const wheelMotion = useRef(new Animated.Value(0)).current;
  const [artSize, setArtSize] = useState({ height: 0, width: 0 });

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(motion, {
          toValue: 1,
          duration: 1550,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(motion, {
          toValue: 0,
          duration: 1550,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    const wheelAnimation = Animated.loop(
      Animated.timing(wheelMotion, {
        toValue: 1,
        duration: 1250,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );

    animation.start();
    wheelAnimation.start();
    return () => {
      animation.stop();
      wheelAnimation.stop();
    };
  }, [motion, wheelMotion]);

  const wheelRotation = wheelMotion.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const wheelScale = Math.min(
    artSize.width / VIEW_WIDTH,
    artSize.height / VIEW_HEIGHT,
  );
  const wheelXOffset = (artSize.width - VIEW_WIDTH * wheelScale) / 2;
  const wheelYOffset = (artSize.height - VIEW_HEIGHT * wheelScale) / 2;

  const trainStyle = {
    transform: [
      {
        translateX: motion.interpolate({
          inputRange: [0, 1],
          outputRange: [-2, 5],
        }),
      },
      {
        translateY: motion.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [1, -1, 1],
        }),
      },
    ],
  };

  return (
    <View
      onLayout={({ nativeEvent: { layout } }) =>
        setArtSize({ height: layout.height, width: layout.width })
      }
      pointerEvents="none"
      style={styles.artwork}
    >
      <Svg
        height="100%"
        preserveAspectRatio="xMidYMid slice"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        width="100%"
      >
        <Defs>
          <LinearGradient id="homeSkyGradient" x1="0%" x2="0%" y1="0%" y2="100%">
            <Stop offset="0%" stopColor={theme.home.skyDeep} />
            <Stop offset="56%" stopColor={theme.home.sky} />
            <Stop offset="100%" stopColor={theme.home.skyLight} />
          </LinearGradient>
          <RadialGradient id="homeSunGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FFF3B1" stopOpacity={0.95} />
            <Stop offset="100%" stopColor="#FFF3B1" stopOpacity={0} />
          </RadialGradient>
        </Defs>

        <Rect
          fill="url(#homeSkyGradient)"
          height={VIEW_HEIGHT}
          width={VIEW_WIDTH}
        />
        <Circle cx={330} cy={54} fill="url(#homeSunGlow)" r={70} />
        <Circle cx={330} cy={54} fill="#FFE99A" opacity={0.95} r={25} />
        <Circle cx={322} cy={46} fill="#FFF6C9" opacity={0.85} r={8} />

        <G fill="#F8FDFF" opacity={0.9}>
          <Ellipse cx={270} cy={94} rx={26} ry={10} />
          <Circle cx={257} cy={91} r={11} />
          <Circle cx={273} cy={84} r={15} />
          <Circle cx={288} cy={91} r={10} />
        </G>
        <G fill="#F8FDFF" opacity={0.7}>
          <Ellipse cx={63} cy={139} rx={20} ry={8} />
          <Circle cx={54} cy={136} r={8} />
          <Circle cx={67} cy={131} r={11} />
          <Circle cx={78} cy={138} r={7} />
        </G>

        <Path
          d="M0 219 C39 194 73 194 112 215 C143 231 178 222 211 204 C250 183 278 194 311 214 C343 233 367 221 390 205 V370 H0 Z"
          fill="#72C77E"
        />
        <Path
          d="M0 249 C47 225 94 234 126 250 C168 271 214 244 251 233 C304 217 350 243 390 251 V370 H0 Z"
          fill="#8BD080"
        />
        <Path
          d="M0 285 C79 264 122 275 181 286 C246 299 304 264 390 284 V370 H0 Z"
          fill="#A4D987"
          opacity={0.82}
        />

        <G opacity={0.72}>
          <Rect fill="#F8F5E9" height={23} rx={2} width={27} x={26} y={210} />
          <Path d="M22 211 L39 195 L57 211 Z" fill="#E96D58" />
          <Rect fill="#F8F5E9" height={19} rx={2} width={23} x={60} y={219} />
          <Path d="M57 220 L72 206 L87 220 Z" fill="#F3C457" />
          <Rect fill="#F8F5E9" height={26} rx={2} width={30} x={330} y={210} />
          <Path d="M326 211 L345 192 L364 211 Z" fill="#E96D58" />
        </G>
        <G fill="#FFF4CB" opacity={0.95}>
          <Rect height={7} rx={1} width={5} x={34} y={218} />
          <Rect height={7} rx={1} width={5} x={45} y={218} />
          <Rect height={6} rx={1} width={5} x={67} y={226} />
          <Rect height={8} rx={1} width={5} x={339} y={219} />
          <Rect height={8} rx={1} width={5} x={351} y={219} />
        </G>

        <G fill="#FFF9DE" opacity={0.9}>
          <Path d="M22 159 L28 145 L34 159 Z" />
          <Path d="M347 150 L354 133 L361 150 Z" />
          <Path d="M37 159 L42 148 L47 159 Z" />
          <Path d="M337 151 L342 139 L347 151 Z" />
        </G>
      </Svg>

      <Animated.View style={[styles.trainLayer, trainStyle]}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {WHEELS.map(({ center, radius }) => {
            const outerRadius = radius + 3;
            const diameter = outerRadius * 2 * wheelScale;
            const left = wheelXOffset + (center - outerRadius) * wheelScale;
            const top = wheelYOffset + (266 - outerRadius) * wheelScale;

            return (
              <Animated.View
                key={center}
                style={[
                  styles.wheel,
                  {
                    borderRadius: diameter / 2,
                    borderWidth: 2 * wheelScale,
                    height: diameter,
                    left,
                    top,
                    transform: [{ rotate: wheelRotation }],
                    width: diameter,
                  },
                ]}
              >
                <View
                  style={[
                    styles.wheelFace,
                    {
                      borderRadius: diameter,
                      borderWidth: wheelScale,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.wheelSpoke,
                      { height: 2.5 * wheelScale, width: '72%' },
                    ]}
                  />
                  <View
                    style={[
                      styles.wheelSpoke,
                      { height: '72%', width: 2.5 * wheelScale },
                    ]}
                  />
                  <View
                    style={[
                      styles.wheelHub,
                      {
                        borderRadius: diameter,
                        height: '28%',
                        width: '28%',
                      },
                    ]}
                  />
                  <View style={styles.wheelGlint} />
                </View>
              </Animated.View>
            );
          })}
        </View>
        <Svg
          height="100%"
          preserveAspectRatio="xMidYMid meet"
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          width="100%"
        >
          <Defs>
            <LinearGradient id="trainBodyGradient" x1="0%" x2="100%" y1="0%" y2="25%">
              <Stop offset="0%" stopColor="#F47A50" />
              <Stop offset="36%" stopColor="#E84F42" />
              <Stop offset="100%" stopColor="#A92E37" />
            </LinearGradient>
            <LinearGradient id="trainCabGradient" x1="0%" x2="100%" y1="0%" y2="100%">
              <Stop offset="0%" stopColor="#FFD46A" />
              <Stop offset="30%" stopColor="#F6A940" />
              <Stop offset="100%" stopColor="#C96A3E" />
            </LinearGradient>
            <LinearGradient id="trainBoilerGradient" x1="0%" x2="0%" y1="0%" y2="100%">
              <Stop offset="0%" stopColor="#FF9770" />
              <Stop offset="20%" stopColor="#F26951" />
              <Stop offset="100%" stopColor="#BD3940" />
            </LinearGradient>
            <LinearGradient id="trainWheelGradient" x1="0%" x2="100%" y1="0%" y2="100%">
              <Stop offset="0%" stopColor="#49677C" />
              <Stop offset="100%" stopColor="#172E44" />
            </LinearGradient>
            <LinearGradient id="trainFrontGradient" x1="0%" x2="100%" y1="0%" y2="100%">
              <Stop offset="0%" stopColor="#FF9570" />
              <Stop offset="50%" stopColor="#D74642" />
              <Stop offset="100%" stopColor="#7E2637" />
            </LinearGradient>
          </Defs>

          <G transform="translate(0 14)">
            <Path
              d="M25 187 H46 M31 199 H56 M35 211 H56"
              fill="none"
              stroke="#F9FCF3"
              strokeLinecap="round"
              strokeWidth={4}
              opacity={0.82}
            />
            <Path
              d="M102 248 L153 258 L213 258 L263 248"
              fill="none"
              stroke="#C27E37"
              strokeLinecap="round"
              strokeWidth={5}
            />
            <Circle cx={153} cy={258} fill="#FFE08A" r={4} />
            <Circle cx={213} cy={258} fill="#FFE08A" r={4} />

            <Path
              d="M54 185 L113 185 L121 232 Q121 239 113 239 H62 Q53 239 53 231 Z"
              fill="url(#trainCabGradient)"
              stroke="#773B38"
              strokeLinejoin="round"
              strokeWidth={4}
            />
            <Path
              d="M59 179 H111 L117 195 H57 Z"
              fill="#D98B42"
              stroke="#773B38"
              strokeLinejoin="round"
              strokeWidth={3}
            />
            <Path
              d="M64 181 H108 L110 188 H62 Z"
              fill="#6F472F"
              opacity={0.85}
            />
            <Path
              d="M65 153 H98 V183 H65 Z"
              fill="#8FE2F4"
              stroke="#743D3B"
              strokeWidth={3}
            />
            <Path d="M81 155 V181" stroke="#FFF2C1" strokeWidth={3} opacity={0.95} />
            <Path d="M65 169 H98" stroke="#FFF2C1" strokeWidth={2} opacity={0.65} />
            <Path
              d="M51 148 L58 136 H109 L119 149 Z"
              fill="#FFD36B"
              stroke="#773B38"
              strokeLinejoin="round"
              strokeWidth={4}
            />
            <Path d="M61 140 H104" stroke="#FFF3BA" strokeLinecap="round" strokeWidth={3} />

            <Path
              d="M108 224 H274 Q282 224 283 233 L279 241 H107 Z"
              fill="#314E63"
              stroke="#192F43"
              strokeLinejoin="round"
              strokeWidth={3}
            />
            <Path
              d="M145 177 C150 158 166 145 186 145 H245 C262 145 274 158 280 176 L289 201 C293 215 283 229 268 232 H145 Z"
              fill="url(#trainBoilerGradient)"
              stroke="#762C37"
              strokeLinejoin="round"
              strokeWidth={4}
            />
            <Path
              d="M157 170 C165 155 177 151 195 151 H243"
              fill="none"
              stroke="#FFC2A0"
              strokeLinecap="round"
              strokeWidth={5}
              opacity={0.86}
            />
            <Path
              d="M169 151 C159 171 159 203 169 229"
              fill="none"
              stroke="#F6C75D"
              strokeLinecap="round"
              strokeWidth={6}
            />
            <Path
              d="M176 154 C168 174 168 203 177 226"
              fill="none"
              stroke="#9B333B"
              strokeWidth={2}
            />
            <Path
              d="M183 229 H260"
              fill="none"
              stroke="#8D2C38"
              strokeLinecap="round"
              strokeWidth={3}
            />

            <Path
              d="M187 148 Q188 129 202 128 Q218 128 220 149 Z"
              fill="url(#trainCabGradient)"
              stroke="#773B38"
              strokeWidth={3}
            />
            <Ellipse cx={203} cy={130} fill="#FFE08A" rx={12} ry={4} />
            <Path
              d="M226 151 L232 112 Q233 107 239 107 H253 Q259 108 260 114 L267 159 Z"
              fill="url(#trainBodyGradient)"
              stroke="#762C37"
              strokeLinejoin="round"
              strokeWidth={4}
            />
            <Path
              d="M228 117 H263 L270 108 H230 Z"
              fill="#253E55"
              stroke="#192F43"
              strokeLinejoin="round"
              strokeWidth={3}
            />
            <Path d="M237 113 H255" stroke="#FFB78E" strokeLinecap="round" strokeWidth={3} />
            <Circle cx={239} cy={96} fill="#FFFFFF" opacity={0.72} r={9} />
            <Circle cx={253} cy={87} fill="#FFFFFF" opacity={0.78} r={13} />
            <Circle cx={267} cy={78} fill="#FFFFFF" opacity={0.55} r={9} />

            <Ellipse
              cx={278}
              cy={190}
              fill="url(#trainFrontGradient)"
              rx={24}
              ry={34}
              stroke="#762C37"
              strokeWidth={4}
            />
            <Ellipse
              cx={282}
              cy={190}
              fill="#F7C65D"
              rx={17}
              ry={27}
              stroke="#FFF0A8"
              strokeWidth={2}
            />
            <Ellipse cx={284} cy={190} fill="#24465E" rx={10} ry={18} />
            <Ellipse cx={286} cy={188} fill="#FFF8D5" rx={5.5} ry={10} />
            <Ellipse cx={287} cy={187} fill="#FFFFFF" opacity={0.95} rx={2.5} ry={5} />

            <Path
              d="M276 216 L326 234 L318 248 L269 231 Z"
              fill="#D84642"
              stroke="#762C37"
              strokeLinejoin="round"
              strokeWidth={4}
            />
            <Path d="M283 224 L318 237" stroke="#FF9A70" strokeWidth={3} />
            <Path
              d="M288 206 H314"
              fill="none"
              stroke="#263F56"
              strokeLinecap="round"
              strokeWidth={8}
            />
            <Circle cx={307} cy={207} fill="#F7C65D" r={5} />
            <Path
              d="M183 238 H250"
              fill="none"
              stroke="#F5C35A"
              strokeLinecap="round"
              strokeWidth={3}
            />
            <Path d="M123 232 H141" stroke="#FFF1BF" strokeLinecap="round" strokeWidth={3} />
          </G>
        </Svg>
      </Animated.View>

      <Svg
        height="100%"
        preserveAspectRatio="xMidYMid slice"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        width="100%"
      >
        <G fill="none" strokeLinecap="round" strokeLinejoin="round">
          {Array.from({ length: 17 }, (_, index) => {
            const x = 10 + index * 23;
            const y = 286 - Math.sin((index / 16) * Math.PI) * 17;

            return (
              <Path
                key={index}
                d={`M${x - 5} ${y - 3} L${x + 8} ${y + 13}`}
                stroke="#765137"
                strokeWidth={5}
              />
            );
          })}
          <Path
            d="M-16 286 C92 266 298 266 406 286"
            stroke="#314E63"
            strokeWidth={10}
          />
          <Path
            d="M-16 300 C92 280 298 280 406 300"
            stroke="#314E63"
            strokeWidth={10}
          />
          <Path
            d="M-16 283 C92 263 298 263 406 283"
            stroke="#E5F0E9"
            strokeWidth={3}
          />
          <Path
            d="M-16 297 C92 277 298 277 406 297"
            stroke="#A8CFD7"
            strokeWidth={3}
          />
        </G>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  artwork: {
    ...StyleSheet.absoluteFill,
    backgroundColor: theme.home.sky,
    overflow: 'hidden',
  },
  trainLayer: {
    ...StyleSheet.absoluteFill,
  },
  wheel: {
    alignItems: 'center',
    backgroundColor: '#182E43',
    borderColor: '#F6C55E',
    justifyContent: 'center',
    position: 'absolute',
  },
  wheelFace: {
    alignItems: 'center',
    backgroundColor: '#49677C',
    borderColor: '#A7C2D0',
    height: '72%',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    width: '72%',
  },
  wheelSpoke: {
    backgroundColor: '#F6C55E',
    position: 'absolute',
  },
  wheelHub: {
    backgroundColor: '#F7C75E',
    borderColor: '#25455E',
    borderWidth: 1,
  },
  wheelGlint: {
    backgroundColor: 'rgba(255, 255, 255, 0.42)',
    borderRadius: 3,
    height: 3,
    left: '20%',
    position: 'absolute',
    top: '16%',
    transform: [{ rotate: '-35deg' }],
    width: '30%',
  },
});
