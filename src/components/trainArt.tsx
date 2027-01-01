import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { useColors } from '../app/ThemeProvider';
import { SmokeStyle, TrainLivery, TrainModel } from '../content/cosmetics';

const OUTLINE = '#22303C';
const RAINBOW = ['#FF5A5F', '#FFB400', '#FFE066', '#4CD964', '#3A86FF', '#8B5CF6'];

const SPARKLE = 'M12 1 L14.6 9.4 L23 12 L14.6 14.6 L12 23 L9.4 14.6 L1 12 L9.4 9.4 Z';
const HEART =
  'M12 21 C4.5 15.5 1.5 11.5 1.5 7.8 C1.5 4.4 4 2.2 6.8 2.2 C9.1 2.2 10.9 3.6 12 5.6 C13.1 3.6 14.9 2.2 17.2 2.2 C20 2.2 22.5 4.4 22.5 7.8 C22.5 11.5 19.5 15.5 12 21 Z';

/**
 * One puff of what the train leaves behind, filling a `size` square. The
 * `index` varies colours so a trail of rainbow puffs is not one flat colour.
 */
export function SmokeParticle({
  index,
  size,
  style,
}: {
  index: number;
  size: number;
  style: SmokeStyle;
}) {
  const c = useColors();
  if (style === 'classic') {
    return (
      <View
        style={{
          backgroundColor: c.smoke,
          borderColor: c.border,
          borderRadius: size / 2,
          borderWidth: Math.max(1, size * 0.08),
          height: size,
          width: size,
        }}
      />
    );
  }
  return (
    <Svg height={size} viewBox="0 0 24 24" width={size}>
      {style === 'sparkle' ? (
        <Path
          d={SPARKLE}
          fill={index % 2 ? '#FFFFFF' : '#FFD84D'}
          stroke="#E0A800"
          strokeLinejoin="round"
          strokeWidth={1.4}
        />
      ) : null}
      {style === 'hearts' ? (
        <Path
          d={HEART}
          fill={index % 2 ? '#FF9EC7' : '#FF5C9A'}
          stroke="#B8306B"
          strokeLinejoin="round"
          strokeWidth={1.6}
        />
      ) : null}
      {style === 'bubbles' ? (
        <>
          <Circle cx={12} cy={12} fill="rgba(160, 220, 255, 0.35)" r={10} stroke="#5DB8F5" strokeWidth={1.8} />
          <Path d="M7 9 A6 6 0 0 1 11 5.5" fill="none" stroke="#FFFFFF" strokeLinecap="round" strokeWidth={2} />
        </>
      ) : null}
      {style === 'rainbow' ? (
        <Circle
          cx={12}
          cy={12}
          fill={RAINBOW[index % RAINBOW.length]}
          r={10.5}
          stroke="#FFFFFF"
          strokeWidth={2}
        />
      ) : null}
    </Svg>
  );
}

export type TopViewCarKind = 'engine' | 'tender' | 'wagon' | 'coach';

/** The cars that follow each locomotive on the board, behind the engine. */
export function trailingCars(model: TrainModel): TopViewCarKind[] {
  return model === 'steam' ? ['tender', 'wagon'] : ['coach', 'coach'];
}

function SteamEngineTop({ livery }: { livery: TrainLivery }) {
  return (
    <>
      <Rect fill={livery.iron} height={28} rx={8} width={60} x={2} y={6} />
      <Rect fill={livery.body} height={22} rx={10} width={40} x={21} y={9} />
      <Rect fill={livery.trim} height={22} strokeWidth={1.2} width={4} x={32} y={9} />
      <Rect fill={livery.trim} height={22} strokeWidth={1.2} width={4} x={43} y={9} />
      <Circle cx={53} cy={20} fill={livery.iron} r={5.5} />
      <Rect fill={livery.bodyDark} height={32} rx={6} width={22} x={3} y={4} />
      <Rect fill={livery.window} height={20} rx={3} strokeWidth={1.2} width={8} x={14} y={10} />
    </>
  );
}

function DieselEngineTop({ livery }: { livery: TrainLivery }) {
  return (
    <>
      <Rect fill={livery.iron} height={30} rx={6} width={60} x={2} y={5} />
      <Rect fill={livery.body} height={22} rx={5} width={38} x={22} y={9} />
      <Rect fill={livery.trim} height={4} strokeWidth={1} width={38} x={22} y={25} />
      <Circle cx={38} cy={16} fill={livery.iron} r={3.2} strokeWidth={1.2} />
      <Circle cx={48} cy={16} fill={livery.iron} r={2.6} strokeWidth={1.2} />
      <Rect fill={livery.bodyDark} height={26} rx={5} width={20} x={4} y={7} />
      <Rect fill={livery.window} height={18} rx={2} strokeWidth={1.2} width={4} x={20} y={11} />
    </>
  );
}

function ElectricEngineTop({ livery }: { livery: TrainLivery }) {
  return (
    <>
      <Rect fill={livery.body} height={30} rx={9} width={60} x={2} y={5} />
      <Rect fill={livery.bodyDark} height={22} rx={5} strokeWidth={1.2} width={42} x={11} y={9} />
      <Path d="M20 12 L32 20 L20 28 M44 12 L32 20 L44 28" fill="none" strokeWidth={1.2} />
      <Rect fill={livery.trim} height={20} strokeWidth={1} width={4} x={30} y={10} />
      <Rect fill={livery.window} height={22} rx={2} strokeWidth={1.2} width={5} x={56} y={9} />
      <Rect fill={livery.window} height={22} rx={2} strokeWidth={1.2} width={5} x={3} y={9} />
    </>
  );
}

function BulletEngineTop({ livery }: { livery: TrainLivery }) {
  return (
    <>
      <Path
        d="M3 9 Q3 5 8 5 H36 Q60 6 62 20 Q60 34 36 35 H8 Q3 35 3 31 Z"
        fill={livery.body}
      />
      <Path d="M38 9 Q53 11 57 20 Q53 29 38 31 Z" fill={livery.window} strokeWidth={1.2} />
      <Rect fill={livery.trim} height={6} rx={3} strokeWidth={1} width={30} x={6} y={17} />
    </>
  );
}

/** A car seen from above, heading east, on a 64×40 canvas. */
export function TopViewCar({
  kind,
  livery,
  model,
}: {
  kind: TopViewCarKind;
  livery: TrainLivery;
  model: TrainModel;
}) {
  const c = useColors();
  return (
    <Svg height="100%" viewBox="0 0 64 40" width="100%">
      <G stroke={OUTLINE} strokeLinejoin="round" strokeWidth={1.8}>
        {kind === 'engine' ? (
          model === 'diesel' ? (
            <DieselEngineTop livery={livery} />
          ) : model === 'electric' ? (
            <ElectricEngineTop livery={livery} />
          ) : model === 'bullet' ? (
            <BulletEngineTop livery={livery} />
          ) : (
            <SteamEngineTop livery={livery} />
          )
        ) : kind === 'coach' ? (
          <>
            <Rect fill={livery.iron} height={8} rx={3} strokeWidth={1.2} width={10} x={52} y={16} />
            <Rect fill={livery.body} height={30} rx={model === 'bullet' ? 12 : 7} width={54} x={3} y={5} />
            <Rect fill={livery.bodyDark} height={20} rx={4} strokeWidth={1.2} width={42} x={9} y={10} />
            <Rect fill={livery.trim} height={4} rx={2} strokeWidth={1} width={36} x={12} y={18} />
          </>
        ) : (
          <>
            <Rect fill={livery.iron} height={8} rx={3} strokeWidth={1.2} width={10} x={52} y={16} />
            <Rect
              fill={kind === 'tender' ? livery.tender : livery.trim}
              height={30}
              rx={7}
              width={54}
              x={3}
              y={5}
            />
            <Rect
              fill={kind === 'tender' ? c.coal : livery.body}
              height={18}
              rx={4}
              strokeWidth={1.2}
              width={40}
              x={10}
              y={11}
            />
          </>
        )}
      </G>
      {kind === 'engine' ? (
        <>
          <Circle cx={61} cy={20} fill="#FFF6C2" r={2.6} stroke={OUTLINE} strokeWidth={1} />
          <Rect fill={c.white} height={3} opacity={0.25} rx={1.5} width={10} x={model === 'steam' ? 48 : 26} y={11} />
        </>
      ) : (
        <Rect fill={c.white} height={3} opacity={0.25} rx={1.5} width={30} x={10} y={7.5} />
      )}
    </Svg>
  );
}
