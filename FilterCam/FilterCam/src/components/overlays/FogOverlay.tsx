import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';

interface Props {
  strength: number; // 0..1
  color?: string;
}

function FogOverlayBase({ strength, color = '#DDDDDD' }: Props) {
  if (!strength) return null;
  const opacity = Math.min(0.7, strength);
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="fog" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor={color} stopOpacity={opacity} />
          <Stop offset="55%" stopColor={color} stopOpacity={opacity * 0.55} />
          <Stop offset="100%" stopColor={color} stopOpacity={opacity * 0.25} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#fog)" />
    </Svg>
  );
}

export const FogOverlay = memo(FogOverlayBase);
