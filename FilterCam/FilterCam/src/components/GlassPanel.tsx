import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, radius, gradients } from '@/theme';

interface Props {
  children: React.ReactNode;
  style?: ViewStyle;
  intensity?: number;
  borderRadius?: number;
  tint?: 'dark' | 'light' | 'default';
}

/**
 * The signature "floating glass panel" used across camera controls, the
 * filter drawer, and modals — blurred backdrop, faint gradient sheen, and
 * a soft hairline border.
 */
export function GlassPanel({
  children,
  style,
  intensity = 40,
  borderRadius = radius.lg,
  tint = 'dark',
}: Props) {
  return (
    <View style={[{ borderRadius, overflow: 'hidden' }, style]}>
      <BlurView intensity={intensity} tint={tint} style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={gradients.glass}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          { borderRadius, borderWidth: StyleSheet.hairlineWidth * 1.5, borderColor: colors.glassBorder },
        ]}
      />
      {children}
    </View>
  );
}
