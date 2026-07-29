import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, Pattern, Rect, Line } from 'react-native-svg';

interface Props {
  strength: number; // 0..1
}

/**
 * A subtle mosaic grid that reads as low-resolution blockiness when
 * layered over a slightly softened preview — paired with `softFocus`
 * in the filters that use it (PS1/PS2/DS-camera style looks).
 */
function PixelateOverlayBase({ strength }: Props) {
  if (!strength) return null;
  const block = 3 + strength * 10;
  const opacity = Math.min(0.3, strength * 0.5);
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="pixelgrid" width={block} height={block} patternUnits="userSpaceOnUse">
          <Rect width={block} height={block} fill="transparent" />
          <Line x1="0" y1="0" x2={block} y2="0" stroke="#000000" strokeWidth={0.5} opacity={opacity} />
          <Line x1="0" y1="0" x2="0" y2={block} stroke="#000000" strokeWidth={0.5} opacity={opacity} />
        </Pattern>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#pixelgrid)" />
    </Svg>
  );
}

export const PixelateOverlay = memo(PixelateOverlayBase);
