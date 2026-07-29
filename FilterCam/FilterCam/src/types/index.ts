export type CameraFacing = 'front' | 'back';
export type FlashMode = 'off' | 'on' | 'auto' | 'torch';
export type PhotoQuality = 'low' | 'medium' | 'high' | 'max';
export type ThemeMode = 'dark' | 'light' | 'system';

/**
 * A recipe describing how a filter alters the image. Every field is
 * optional; omitted fields mean "no change" (identity). The same recipe
 * object drives both the live camera preview overlay and the final
 * captured-photo processing, guaranteeing what-you-see-is-what-you-get.
 */
export interface FilterRecipe {
  /** 0..2, 1 = unchanged. Linear contrast around the midpoint. */
  contrast?: number;
  /** 0..2, 1 = unchanged. 0 = grayscale, >1 = oversaturated. */
  saturation?: number;
  /** -1..1, 0 = unchanged. Additive brightness. */
  brightness?: number;
  /** -1..1, 0 = unchanged. Multiplicative exposure stop-like adjustment. */
  exposure?: number;
  /** 0..360 degrees of hue rotation. */
  hueRotate?: number;
  /** 0..1, blends toward a classic sepia matrix. */
  sepia?: number;
  /** 0..1, blends toward full grayscale (independent of saturation knob). */
  grayscale?: number;
  /** 0..1, inverts colors (used sparingly, e.g. night-vision variants). */
  invert?: number;
  /** Warms (positive) or cools (negative) the white balance, -1..1. */
  temperature?: number;
  /** Shifts toward green/magenta, -1..1. */
  tintShift?: number;

  /** A flat color tint composited over the image. */
  tintColor?: string;
  /** 0..1 opacity for tintColor / tintColor2. */
  tintOpacity?: number;
  blendMode?: 'normal' | 'multiply' | 'screen' | 'overlay' | 'color' | 'soft-light';

  /** Secondary duotone-style tint applied to shadows. */
  shadowTintColor?: string;
  /** Secondary duotone-style tint applied to highlights. */
  highlightTintColor?: string;

  /** 0..1 strength of a soft radial vignette. */
  vignette?: number;
  vignetteColor?: string;

  /** 0..1 strength of animated film grain / noise. */
  grain?: number;
  grainSize?: 'fine' | 'medium' | 'coarse';

  /** 0..1 strength of horizontal CRT/VHS scanlines. */
  scanlines?: number;

  /** 0..1 strength of RGB channel split (chromatic aberration). */
  chromaticAberration?: number;

  /** 0..1 strength of a soft outer/edge blur (lens/dreamy look). */
  softFocus?: number;

  /** 0..1 strength of an overall gaussian blur (heavy dream/fog looks). */
  blur?: number;

  /** 0..1 strength of a warm/colored light leak in a corner. */
  lightLeak?: number;
  lightLeakColor?: string;

  /** 0..1 strength of a bloom / glow around bright areas. */
  bloom?: number;

  /** 0..1 strength of a soft top/bottom or full fog haze. */
  fog?: number;
  fogColor?: string;

  /** 0..1, pulls corners/edges inward for a subtle lens distortion feel. */
  distortion?: number;

  /** 0..1 pixelation amount, used by retro console / low-res looks. */
  pixelate?: number;

  /** 0..1 strength of falling rain/snow overlay particles. */
  rain?: number;
  snow?: number;

  /** 0..1 flicker strength (found-footage / analog-horror looks). */
  flicker?: number;

  /** 0..1 strength of a thin white photo border (Polaroid/disposable). */
  border?: number;
  borderColor?: string;
}

export type FilterCategory =
  | 'Cinematic'
  | 'Dreamy'
  | 'Retro'
  | 'Analog'
  | 'Y2K & Digital'
  | 'Horror & Eerie'
  | 'Nature & Weather'
  | 'Neon & Sci-Fi'
  | 'Classic';

export interface FilterDefinition {
  id: string;
  name: string;
  description: string;
  category: FilterCategory;
  /** Dominant color used for the filter's thumbnail gradient swatch. */
  swatch: [string, string];
  recipe: FilterRecipe;
}

export interface PhotoMetadata {
  id: string;
  uri: string;
  filename: string;
  createdAt: string; // ISO date
  filterId: string;
  filterName: string;
  favorite: boolean;
  width: number;
  height: number;
  location?: { latitude: number; longitude: number } | null;
}

export interface AppSettings {
  theme: ThemeMode;
  defaultCamera: CameraFacing;
  defaultFilterId: string;
  hapticsEnabled: boolean;
  photoQuality: PhotoQuality;
  saveAutomatically: boolean;
  gridLinesEnabled: boolean;
  timerSeconds: 0 | 3 | 5 | 10;
  mirrorSelfie: boolean;
  tagLocation: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  defaultCamera: 'back',
  defaultFilterId: 'original',
  hapticsEnabled: true,
  photoQuality: 'high',
  saveAutomatically: true,
  gridLinesEnabled: false,
  timerSeconds: 0,
  mirrorSelfie: true,
  tagLocation: false,
};
