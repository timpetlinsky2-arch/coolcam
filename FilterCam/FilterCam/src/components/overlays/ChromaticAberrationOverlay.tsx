import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';

interface Props {
  strength: number; // 0..1
}

/**
 * True per-pixel RGB channel splitting requires a GPU shader pass, which is
 * out of reach for a plain composited preview. This approximates the same
 * *impression* — cyan/red fringes bleeding in from opposite edges — which
 * is how the eye actually registers chromatic aberration at a glance.
 */
function ChromaticAberrationOverlayBase({ strength }: Props) {
  if (!strength) return null;
  const op = Math.min(0.35, strength * 0.4);
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="ca-left" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0%" stopColor="#FF2E4D" stopOpacity={op} />
          <Stop offset="12%" stopColor="#FF2E4D" stopOpacity={0} />
          <Stop offset="88%" stopColor="#2ED9FF" stopOpacity={0} />
          <Stop offset="100%" stopColor="#2ED9FF" stopOpacity={op} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#ca-left)" />
    </Svg>
  );
}

export const ChromaticAberrationOverlay = memo(ChromaticAberrationOverlayBase);
