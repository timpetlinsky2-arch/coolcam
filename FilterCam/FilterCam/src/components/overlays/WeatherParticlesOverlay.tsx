import React, { memo, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated';

interface Props {
  mode: 'rain' | 'snow';
  strength: number; // 0..1
}

function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function Particle({
  mode,
  x,
  delay,
  duration,
  driftWidth,
  size,
  height,
}: {
  mode: 'rain' | 'snow';
  x: number;
  delay: number;
  duration: number;
  driftWidth: number;
  size: number;
  height: number;
}) {
  const progress = useSharedValue(0);

  React.useEffect(() => {
    progress.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false)
    );
  }, [progress, delay, duration]);

  const style = useAnimatedStyle(() => {
    const translateY = progress.value * (height + 60) - 60;
    const translateX = mode === 'snow' ? Math.sin(progress.value * Math.PI * 2) * driftWidth : 0;
    return {
      transform: [{ translateY }, { translateX }],
      opacity: mode === 'rain' ? 0.5 : 0.85,
    };
  });

  if (mode === 'rain') {
    return (
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: x,
            width: 1.5,
            height: size * 9,
            backgroundColor: '#CFE3F5',
            borderRadius: 1,
            transform: [{ rotate: '12deg' }],
          },
          style,
        ]}
      />
    );
  }

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: x,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: '#FFFFFF',
        },
        style,
      ]}
    />
  );
}

function WeatherParticlesOverlayBase({ mode, strength }: Props) {
  const { width, height } = useWindowDimensions();

  const particles = useMemo(() => {
    const rand = seededRandom(mode === 'rain' ? 7 : 13);
    const count = Math.round((mode === 'rain' ? 55 : 40) * Math.max(0.2, strength));
    return new Array(count).fill(0).map((_, i) => ({
      key: `${mode}-${i}`,
      x: rand() * width,
      delay: rand() * 2000,
      duration: mode === 'rain' ? 700 + rand() * 400 : 4000 + rand() * 3000,
      driftWidth: 10 + rand() * 20,
      size: mode === 'rain' ? 1 + rand() : 2 + rand() * 3,
    }));
  }, [mode, strength, width]);

  if (!strength) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {particles.map((p) => (
        <Particle key={p.key} mode={mode} height={height} {...p} />
      ))}
    </View>
  );
}

export const WeatherParticlesOverlay = memo(WeatherParticlesOverlayBase);
