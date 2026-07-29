import React, { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { colors, type } from '@/theme';

interface Props {
  name: string;
}

export function FilterNameLabel({ name }: Props) {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(6);

  useEffect(() => {
    opacity.value = 0;
    translateY.value = 6;
    opacity.value = withSequence(withTiming(1, { duration: 180 }), withTiming(1, { duration: 900 }), withTiming(0.85, { duration: 200 }));
    translateY.value = withTiming(0, { duration: 220 });
  }, [name, opacity, translateY]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View style={[styles.container, style]} pointerEvents="none">
      <Text style={[type.headline, { color: colors.white }]}>{name}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 999,
  },
});
