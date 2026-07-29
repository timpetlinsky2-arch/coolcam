import React, { memo, useMemo } from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { ColorMatrix } from 'react-native-color-matrix-image-filters';
import { FilterRecipe } from '@/types';
import { buildMatrixFromRecipe } from '@/utils/colorMatrix';
import { VignetteOverlay } from './overlays/VignetteOverlay';
import { GrainOverlay } from './overlays/GrainOverlay';
import { ScanlinesOverlay } from './overlays/ScanlinesOverlay';
import { LightLeakOverlay } from './overlays/LightLeakOverlay';
import { FogOverlay } from './overlays/FogOverlay';
import { WeatherParticlesOverlay } from './overlays/WeatherParticlesOverlay';
import { BloomOverlay } from './overlays/BloomOverlay';
import { ChromaticAberrationOverlay } from './overlays/ChromaticAberrationOverlay';
import { FlickerOverlay } from './overlays/FlickerOverlay';
import { PixelateOverlay } from './overlays/PixelateOverlay';
import { BorderFrame } from './overlays/BorderFrame';
import { DuotoneOverlay } from './overlays/DuotoneOverlay';

interface Props {
  recipe: FilterRecipe;
  children: React.ReactNode;
  style?: ViewStyle;
  /** Disables animated overlays (grain shimmer, flicker, weather) — used when
   * rendering a still thumbnail so it doesn't burn battery off-screen. */
  animated?: boolean;
}

/**
 * The single source of truth for "what does this filter look like".
 * Applies the color-matrix transform to `children` (camera preview or a
 * static captured photo) and layers every relevant screen/overlay effect
 * on top, in a fixed, filter-realistic order: color grade → soft focus/blur
 * → duotone wash → light leak → bloom → fog/weather → vignette → grain →
 * scanlines/pixelate/chromatic-aberration → flicker → border.
 */
function FilteredViewBase({ recipe, children, style, animated = true }: Props) {
  const matrix = useMemo(() => buildMatrixFromRecipe(recipe), [recipe]);

  const content = (
    <View style={[styles.fill, style]}>
      <ColorMatrix matrix={matrix} style={styles.fill}>
        {children}
      </ColorMatrix>

      {(recipe.softFocus ?? 0) > 0 && (
        <BlurView
          style={StyleSheet.absoluteFill}
          intensity={Math.min(40, (recipe.softFocus ?? 0) * 45)}
          tint="light"
          pointerEvents="none"
        />
      )}
      {(recipe.blur ?? 0) > 0 && (
        <BlurView
          style={StyleSheet.absoluteFill}
          intensity={Math.min(70, (recipe.blur ?? 0) * 80)}
          tint="default"
          pointerEvents="none"
        />
      )}

      <DuotoneOverlay shadowColor={recipe.shadowTintColor} highlightColor={recipe.highlightTintColor} />

      {(recipe.lightLeak ?? 0) > 0 && (
        <LightLeakOverlay strength={recipe.lightLeak ?? 0} color={recipe.lightLeakColor} />
      )}
      {(recipe.bloom ?? 0) > 0 && <BloomOverlay strength={recipe.bloom ?? 0} />}
      {(recipe.fog ?? 0) > 0 && <FogOverlay strength={recipe.fog ?? 0} color={recipe.fogColor} />}

      {animated && (recipe.rain ?? 0) > 0 && (
        <WeatherParticlesOverlay mode="rain" strength={recipe.rain ?? 0} />
      )}
      {animated && (recipe.snow ?? 0) > 0 && (
        <WeatherParticlesOverlay mode="snow" strength={recipe.snow ?? 0} />
      )}

      {(recipe.vignette ?? 0) > 0 && (
        <VignetteOverlay strength={recipe.vignette ?? 0} color={recipe.vignetteColor} />
      )}

      {animated && (recipe.grain ?? 0) > 0 && (
        <GrainOverlay strength={recipe.grain ?? 0} size={recipe.grainSize} />
      )}
      {(recipe.pixelate ?? 0) > 0 && <PixelateOverlay strength={recipe.pixelate ?? 0} />}
      {(recipe.scanlines ?? 0) > 0 && <ScanlinesOverlay strength={recipe.scanlines ?? 0} />}
      {(recipe.chromaticAberration ?? 0) > 0 && (
        <ChromaticAberrationOverlay strength={recipe.chromaticAberration ?? 0} />
      )}
      {animated && (recipe.flicker ?? 0) > 0 && <FlickerOverlay strength={recipe.flicker ?? 0} />}

      {(recipe.border ?? 0) > 0 && (
        <BorderFrame strength={recipe.border ?? 0} color={recipe.borderColor} />
      )}
    </View>
  );

  return content;
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    overflow: 'hidden',
  },
});

export const FilteredView = memo(FilteredViewBase);
