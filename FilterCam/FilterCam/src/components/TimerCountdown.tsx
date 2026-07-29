import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { colors } from '@/theme';

interface Props {
  seconds: number;
}

export function TimerCountdown({ seconds }: Props) {
  const scale = useSharedValue(1.4);
  const opacity = useSharedValue(0);

  useEffect(() => {
    scale.value = 1.4;
    opacity.value = 0;
    opacity.value = withSequence(withTiming(1, { duration: 120 }), withTiming(1, { duration: 600 }), withTiming(0, { duration: 200 }));
    scale.value = withTiming(1, { duration: 350 });
  }, [seconds, scale, opacity]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[styles.badge, style]}>
        <Text style={styles.number}>{seconds}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: '42%',
    alignSelf: 'center',
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: {
    fontSize: 56,
    fontWeight: '700',
    color: colors.white,
  },
});
