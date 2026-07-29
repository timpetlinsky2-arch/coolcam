import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, RadialGradient, Stop, Rect } from 'react-native-svg';

interface Props {
  strength: number; // 0..1
  color?: string;
}

/**
 * Radial vignette rendered with an SVG gradient so it scales perfectly to
 * any preview or photo aspect ratio without needing a raster asset.
 */
function VignetteOverlayBase({ strength, color = '#000000' }: Props) {
  if (!strength) return null;
  const maxOpacity = Math.min(0.85, strength);
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id="vignette" cx="50%" cy="50%" r="75%">
          <Stop offset="55%" stopColor={color} stopOpacity={0} />
          <Stop offset="100%" stopColor={color} stopOpacity={maxOpacity} />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#vignette)" />
    </Svg>
  );
}

export const VignetteOverlay = memo(VignetteOverlayBase);
