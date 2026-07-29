import React, { memo, useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, Pattern, Rect, Circle } from 'react-native-svg';
import Animated, {
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated';

const AnimatedSvg = Animated.createAnimatedComponent(Svg);

interface Props {
  strength: number; // 0..1
  size?: 'fine' | 'medium' | 'coarse';
}

const TILE_SIZES: Record<NonNullable<Props['size']>, number> = {
  fine: 28,
  medium: 44,
  coarse: 64,
};

/** Deterministic pseudo-random so the pattern doesn't regenerate on every render. */
function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function GrainOverlayBase({ strength, size = 'fine' }: Props) {
  const opacity = useSharedValue(0);

  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(1, { duration: 90, easing: Easing.linear }),
      -1,
      true
    );
  }, [opacity]);

  const animatedProps = useAnimatedProps(() => ({
    opacity: 0.55 + opacity.value * 0.45,
  }));

  const tile = TILE_SIZES[size];

  const dots = useMemo(() => {
    const rand = seededRandom(42);
    const count = 90;
    return new Array(count).fill(0).map((_, i) => {
      const cx = rand() * tile;
      const cy = rand() * tile;
      const r = 0.4 + rand() * 0.9;
      const op = 0.15 + rand() * 0.5;
      return { key: `g-${i}`, cx, cy, r, op };
    });
  }, [tile]);

  if (!strength) return null;

  return (
    <AnimatedSvg
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      animatedProps={animatedProps}
      opacity={Math.min(0.9, strength)}
    >
      <Defs>
        <Pattern id="grain" width={tile} height={tile} patternUnits="userSpaceOnUse">
          <Rect width={tile} height={tile} fill="transparent" />
          {dots.map((d) => (
            <Circle key={d.key} cx={d.cx} cy={d.cy} r={d.r} fill="#FFFFFF" opacity={d.op} />
          ))}
        </Pattern>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#grain)" />
    </AnimatedSvg>
  );
}

export const GrainOverlay = memo(GrainOverlayBase);
