import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { FilterDefinition } from '@/types';
import { colors, radius, type } from '@/theme';
import { springSnappy } from '@/animations/springs';
import { haptic } from '@/utils/haptics';

interface Props {
  filter: FilterDefinition;
  selected?: boolean;
  size?: number;
  onPress?: () => void;
  showLabel?: boolean;
  favorite?: boolean;
}

export function FilterThumbnail({
  filter,
  selected,
  size = 64,
  onPress,
  showLabel = true,
  favorite,
}: Props) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      onPressIn={() => {
        scale.value = withSpring(0.92, springSnappy);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, springSnappy);
      }}
      onPress={() => {
        haptic.selection();
        onPress?.();
      }}
      style={{ alignItems: 'center', width: size + 8 }}
      accessibilityRole="button"
      accessibilityLabel={filter.name}
    >
      <Animated.View style={animatedStyle}>
        <View
          style={[
            styles.swatchWrap,
            {
              width: size,
              height: size,
              borderRadius: radius.md,
              borderColor: selected ? colors.white : 'transparent',
            },
          ]}
        >
          <LinearGradient
            colors={filter.swatch}
            start={{ x: 0.1, y: 0.1 }}
            end={{ x: 0.9, y: 0.9 }}
            style={StyleSheet.absoluteFill}
          />
          {favorite && (
            <View style={styles.favDot}>
              <Text style={{ fontSize: 9 }}>★</Text>
            </View>
          )}
        </View>
      </Animated.View>
      {showLabel && (
        <Text
          numberOfLines={1}
          style={[
            type.micro,
            {
              color: selected ? colors.white : colors.textSecondary,
              marginTop: 6,
              maxWidth: size + 16,
              textAlign: 'center',
            },
          ]}
        >
          {filter.name}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  swatchWrap: {
    overflow: 'hidden',
    borderWidth: 2,
  },
  favDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderRadius: 8,
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
