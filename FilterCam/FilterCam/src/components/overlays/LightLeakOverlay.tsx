import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, RadialGradient, Stop, Rect } from 'react-native-svg';

interface Props {
  strength: number; // 0..1
  color?: string;
}

function LightLeakOverlayBase({ strength, color = '#FFD08A' }: Props) {
  if (!strength) return null;
  const opacity = Math.min(0.65, strength);
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id="leak" cx="88%" cy="6%" r="60%">
          <Stop offset="0%" stopColor={color} stopOpacity={opacity} />
          <Stop offset="60%" stopColor={color} stopOpacity={opacity * 0.35} />
          <Stop offset="100%" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#leak)" />
    </Svg>
  );
}

export const LightLeakOverlay = memo(LightLeakOverlayBase);
