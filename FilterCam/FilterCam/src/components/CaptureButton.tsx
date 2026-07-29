import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, gradients } from '@/theme';
import { springBouncy, springSnappy } from '@/animations/springs';
import { haptic } from '@/utils/haptics';

interface Props {
  onCapture: () => void;
  disabled?: boolean;
  size?: number;
}

export function CaptureButton({ onCapture, disabled, size = 82 }: Props) {
  const scale = useSharedValue(1);
  const ringScale = useSharedValue(1);
  const flashOpacity = useSharedValue(0);

  const handlePress = () => {
    if (disabled) return;
    haptic.medium();
    scale.value = withSequence(
      withSpring(0.86, springSnappy),
      withSpring(1, springBouncy)
    );
    ringScale.value = withSequence(
      withTiming(1.18, { duration: 140 }),
      withSpring(1, springSoftLocal)
    );
    flashOpacity.value = withSequence(
      withTiming(0.85, { duration: 40 }),
      withTiming(0, { duration: 220 })
    );
    onCapture();
  };

  const innerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: ringScale.value }],
  }));

  const flashStyle = useAnimatedStyle(() => ({
    opacity: flashOpacity.value,
  }));

  return (
    <View style={{ width: size + 20, height: size + 20 }}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          ringStyle,
          {
            borderRadius: (size + 20) / 2,
            borderWidth: 3,
            borderColor: 'rgba(255,255,255,0.85)',
          },
        ]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Take photo"
        onPress={handlePress}
        hitSlop={12}
        style={{ margin: 10 }}
        disabled={disabled}
      >
        <Animated.View style={innerStyle}>
          <LinearGradient
            colors={disabled ? [colors.bg3, colors.bg2] : gradients.accent}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{
              width: size,
              height: size,
              borderRadius: size / 2,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: size - 14,
                height: size - 14,
                borderRadius: (size - 14) / 2,
                backgroundColor: colors.white,
              }}
            />
          </LinearGradient>
        </Animated.View>
      </Pressable>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          flashStyle,
          { borderRadius: (size + 20) / 2, backgroundColor: colors.white },
        ]}
      />
    </View>
  );
}

const springSoftLocal = { damping: 14, stiffness: 160, mass: 0.6 };
