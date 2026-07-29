import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

interface Props {
  strength: number; // 0..1
  color?: string;
}

function BorderFrameBase({ strength, color = '#FFFFFF' }: Props) {
  if (!strength) return null;
  const width = 4 + strength * 22;
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          borderWidth: width,
          borderColor: color,
          borderBottomWidth: width * 2.2,
        },
      ]}
    />
  );
}

export const BorderFrame = memo(BorderFrameBase);
