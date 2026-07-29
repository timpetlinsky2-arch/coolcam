import React, { memo, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

interface Props {
  strength: number; // 0..1
}

function FlickerOverlayBase({ strength }: Props) {
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (!strength) return;
    opacity.value = withRepeat(
      withSequence(
        withTiming(strength * 0.25, { duration: 60 }),
        withTiming(0, { duration: 90 }),
        withTiming(strength * 0.12, { duration: 40 }),
        withTiming(0, { duration: 700 + Math.random() * 900 })
      ),
      -1,
      false
    );
  }, [opacity, strength]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  if (!strength) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF' }, style]}
    />
  );
}

export const FlickerOverlay = memo(FlickerOverlayBase);
