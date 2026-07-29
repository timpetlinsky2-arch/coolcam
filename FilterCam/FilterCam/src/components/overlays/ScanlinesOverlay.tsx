import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';

interface Props {
  strength: number; // 0..1
}

function ScanlinesOverlayBase({ strength }: Props) {
  if (!strength) return null;
  const lineHeight = 3;
  const opacity = Math.min(0.5, strength * 0.6);
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="scanlines" width={4} height={lineHeight * 2} patternUnits="userSpaceOnUse">
          <Rect x="0" y="0" width="4" height={lineHeight} fill="#000000" opacity={opacity} />
          <Rect x="0" y={lineHeight} width="4" height={lineHeight} fill="#000000" opacity={0} />
        </Pattern>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#scanlines)" />
    </Svg>
  );
}

export const ScanlinesOverlay = memo(ScanlinesOverlayBase);
