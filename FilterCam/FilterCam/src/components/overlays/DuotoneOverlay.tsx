import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';

interface Props {
  shadowColor?: string;
  highlightColor?: string;
}

/**
 * A cheap stand-in for true tone-split color grading: washes a gradient
 * from `shadowColor` (bottom) to `highlightColor` (top) at low opacity
 * using a screen-like additive feel via low alpha, which reads well for
 * "shadow tint / highlight tint" style looks (Movie, Fuji, Moonlight...).
 */
function DuotoneOverlayBase({ shadowColor, highlightColor }: Props) {
  if (!shadowColor && !highlightColor) return null;
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="duotone" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor={highlightColor ?? '#FFFFFF'} stopOpacity={highlightColor ? 0.14 : 0} />
          <Stop offset="55%" stopColor="#000000" stopOpacity={0} />
          <Stop offset="100%" stopColor={shadowColor ?? '#000000'} stopOpacity={shadowColor ? 0.18 : 0} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#duotone)" />
    </Svg>
  );
}

export const DuotoneOverlay = memo(DuotoneOverlayBase);
