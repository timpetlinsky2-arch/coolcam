import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Defs, RadialGradient, Stop, Rect } from 'react-native-svg';

interface Props {
  strength: number; // 0..1
}

/**
 * Combines a soft radial white glow with a light blur pass to mimic bloom
 * around highlights — cheap to render live, and captured faithfully by
 * view-shot since it composites real native BlurView output.
 */
function BloomOverlayBase({ strength }: Props) {
  if (!strength) return null;
  const opacity = Math.min(0.55, strength);
  return (
    <>
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <RadialGradient id="bloom" cx="50%" cy="42%" r="70%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={opacity * 0.5} />
            <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#bloom)" />
      </Svg>
      {strength > 0.35 && (
        <BlurView
          style={StyleSheet.absoluteFill}
          intensity={Math.min(18, strength * 22)}
          tint="light"
          pointerEvents="none"
        />
      )}
    </>
  );
}

export const BloomOverlay = memo(BloomOverlayBase);
