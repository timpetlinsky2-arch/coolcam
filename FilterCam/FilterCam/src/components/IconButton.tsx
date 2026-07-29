import React from 'react';
import { Pressable, StyleSheet, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { colors, radius } from '@/theme';
import { springSnappy } from '@/animations/springs';
import { haptic } from '@/utils/haptics';

interface Props {
  children: React.ReactNode;
  onPress?: () => void;
  size?: number;
  active?: boolean;
  style?: ViewStyle;
  hapticStyle?: 'light' | 'medium' | 'selection';
  accessibilityLabel?: string;
}

const AnimatedBlur = Animated.createAnimatedComponent(BlurView);

export function IconButton({
  children,
  onPress,
  size = 46,
  active = false,
  style,
  hapticStyle = 'light',
  accessibilityLabel,
}: Props) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={[animatedStyle, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPressIn={() => {
          scale.value = withSpring(0.9, springSnappy);
        }}
        onPressOut={() => {
          scale.value = withSpring(1, springSnappy);
        }}
        onPress={() => {
          haptic[hapticStyle]();
          onPress?.();
        }}
        style={[
          styles.base,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: active ? colors.white : colors.glassBorder,
            backgroundColor: active ? 'rgba(255,255,255,0.18)' : colors.glassFill,
          },
        ]}
      >
        <AnimatedBlur
          intensity={30}
          tint="dark"
          style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]}
        />
        {children}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
    overflow: 'hidden',
  },
});
