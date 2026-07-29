import React, { forwardRef } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { FilterRecipe } from '@/types';
import { FilteredView } from './FilteredView';

interface Props {
  uri: string;
  width: number;
  height: number;
  recipe: FilterRecipe;
}

/**
 * Rendered off-screen at the raw photo's own aspect ratio, then rasterized
 * with `react-native-view-shot` (see `CameraScreen`). Reusing `FilteredView`
 * here — the exact same component used for the live preview — is what
 * guarantees the exported photo matches what the user saw when they
 * pressed the shutter.
 */
export const CaptureComposer = forwardRef<View, Props>(({ uri, width, height, recipe }, ref) => {
  return (
    <View ref={ref} style={{ width, height, backgroundColor: '#000' }} collapsable={false}>
      <FilteredView recipe={recipe} animated={false} style={StyleSheet.absoluteFillObject as any}>
        <Image source={{ uri }} style={{ width, height }} resizeMode="cover" />
      </FilteredView>
    </View>
  );
});

CaptureComposer.displayName = 'CaptureComposer';
