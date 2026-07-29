import { FilterRecipe } from '@/types';

/**
 * All matrices here are the standard 4x5 RGBA color matrix format used by
 * SVG/CSS `feColorMatrix` and by `react-native-color-matrix-image-filters`:
 *
 *   [ r' ]   [ a0 a1 a2 a3 a4 ] [ r ]
 *   [ g' ]   [ a5 a6 a7 a8 a9 ] [ g ]
 *   [ b' ] = [ a10 ... ]       [ b ]
 *   [ a' ]   [ a15 ... ]       [ a ]
 *   [ 1  ]                     [ 1 ]
 *
 * Each row's last column is a flat additive offset (0..1 scale here,
 * matching the library's convention of operating on normalized 0..1
 * channel values rather than 0..255).
 */
export type Matrix = number[]; // length 20

export const IDENTITY: Matrix = [
  1, 0, 0, 0, 0,
  0, 1, 0, 0, 0,
  0, 0, 1, 0, 0,
  0, 0, 0, 1, 0,
];

/** Multiplies two 4x5 color matrices as if they were 5x5 with an implicit [0,0,0,0,1] row. */
export function multiply(a: Matrix, b: Matrix): Matrix {
  const out: number[] = new Array(20).fill(0);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += a[row * 5 + k] * b[k * 5 + col];
      }
      // Handle the implicit affine row (the constant "1" column).
      if (col === 4) {
        sum += a[row * 5 + 4];
      }
      out[row * 5 + col] = sum;
    }
  }
  return out;
}

export function chain(matrices: Matrix[]): Matrix {
  return matrices.reduce((acc, m) => multiply(m, acc), IDENTITY);
}

export function brightnessMatrix(amount: number): Matrix {
  // amount: -1..1 additive offset per channel
  return [
    1, 0, 0, 0, amount,
    0, 1, 0, 0, amount,
    0, 0, 1, 0, amount,
    0, 0, 0, 1, 0,
  ];
}

export function exposureMatrix(amount: number): Matrix {
  // amount: -1..1, multiplicative scale, roughly +/- 1 stop at the extremes
  const scale = Math.pow(2, amount);
  return [
    scale, 0, 0, 0, 0,
    0, scale, 0, 0, 0,
    0, 0, scale, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

export function contrastMatrix(amount: number): Matrix {
  // amount: 0..2, 1 = unchanged
  const t = (1 - amount) / 2;
  return [
    amount, 0, 0, 0, t,
    0, amount, 0, 0, t,
    0, 0, amount, 0, t,
    0, 0, 0, 1, 0,
  ];
}

const LUMA_R = 0.2126;
const LUMA_G = 0.7152;
const LUMA_B = 0.0722;

export function saturateMatrix(amount: number): Matrix {
  // amount: 0..2, 0 = grayscale, 1 = unchanged, 2 = oversaturated
  const s = amount;
  return [
    LUMA_R + (1 - LUMA_R) * s, LUMA_G * (1 - s), LUMA_B * (1 - s), 0, 0,
    LUMA_R * (1 - s), LUMA_G + (1 - LUMA_G) * s, LUMA_B * (1 - s), 0, 0,
    LUMA_R * (1 - s), LUMA_G * (1 - s), LUMA_B + (1 - LUMA_B) * s, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

export function grayscaleMatrix(amount: number): Matrix {
  // amount: 0..1 blend toward luminance
  const full = saturateMatrix(0);
  return lerpMatrix(IDENTITY, full, amount);
}

export function sepiaMatrix(amount: number): Matrix {
  const full: Matrix = [
    0.393, 0.769, 0.189, 0, 0,
    0.349, 0.686, 0.168, 0, 0,
    0.272, 0.534, 0.131, 0, 0,
    0, 0, 0, 1, 0,
  ];
  return lerpMatrix(IDENTITY, full, amount);
}

export function invertMatrix(amount: number): Matrix {
  const a = amount;
  return [
    1 - 2 * a, 0, 0, 0, a,
    0, 1 - 2 * a, 0, 0, a,
    0, 0, 1 - 2 * a, 0, a,
    0, 0, 0, 1, 0,
  ];
}

export function hueRotateMatrix(deg: number): Matrix {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // Standard SVG feColorMatrix hueRotate formula.
  return [
    LUMA_R + cos * (1 - LUMA_R) + sin * -LUMA_R,
    LUMA_G + cos * -LUMA_G + sin * -LUMA_G,
    LUMA_B + cos * -LUMA_B + sin * (1 - LUMA_B),
    0, 0,

    LUMA_R + cos * -LUMA_R + sin * 0.143,
    LUMA_G + cos * (1 - LUMA_G) + sin * 0.14,
    LUMA_B + cos * -LUMA_B + sin * -0.283,
    0, 0,

    LUMA_R + cos * -LUMA_R + sin * -(1 - LUMA_R),
    LUMA_G + cos * -LUMA_G + sin * LUMA_G,
    LUMA_B + cos * (1 - LUMA_B) + sin * LUMA_B,
    0, 0,

    0, 0, 0, 1, 0,
  ];
}

export function temperatureMatrix(amount: number): Matrix {
  // amount: -1 (cool/blue) .. 1 (warm/orange)
  const r = amount * 0.18;
  const b = -amount * 0.18;
  return [
    1 + r, 0, 0, 0, amount > 0 ? amount * 0.02 : 0,
    0, 1, 0, 0, 0,
    0, 0, 1 + b, 0, amount < 0 ? -amount * 0.02 : 0,
    0, 0, 0, 1, 0,
  ];
}

export function tintShiftMatrix(amount: number): Matrix {
  // amount: -1 (green) .. 1 (magenta)
  const g = -amount * 0.15;
  return [
    1, 0, 0, 0, amount > 0 ? amount * 0.015 : 0,
    0, 1 + g, 0, 0, 0,
    0, 0, 1, 0, amount > 0 ? amount * 0.015 : 0,
    0, 0, 0, 1, 0,
  ];
}

export function flatTintMatrix(hex: string, opacity: number): Matrix {
  const { r, g, b } = hexToRgb01(hex);
  const inv = 1 - opacity;
  return [
    inv, 0, 0, 0, r * opacity,
    0, inv, 0, 0, g * opacity,
    0, 0, inv, 0, b * opacity,
    0, 0, 0, 1, 0,
  ];
}

function lerpMatrix(a: Matrix, b: Matrix, t: number): Matrix {
  return a.map((v, i) => v + (b[i] - v) * t);
}

export function hexToRgb01(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const bigint = parseInt(
    clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean,
    16
  );
  const r = ((bigint >> 16) & 255) / 255;
  const g = ((bigint >> 8) & 255) / 255;
  const b = (bigint & 255) / 255;
  return { r, g, b };
}

/**
 * Builds a single composed 4x5 color matrix from a filter recipe. This is
 * the core of the filter engine: it is applied identically to the live
 * camera preview and to captured photos so what the user sees is exactly
 * what gets saved.
 */
export function buildMatrixFromRecipe(recipe: FilterRecipe): Matrix {
  const stack: Matrix[] = [];

  if (recipe.exposure) stack.push(exposureMatrix(recipe.exposure));
  if (recipe.brightness) stack.push(brightnessMatrix(recipe.brightness));
  if (recipe.temperature) stack.push(temperatureMatrix(recipe.temperature));
  if (recipe.tintShift) stack.push(tintShiftMatrix(recipe.tintShift));
  if (recipe.contrast !== undefined) stack.push(contrastMatrix(recipe.contrast));
  if (recipe.saturation !== undefined) stack.push(saturateMatrix(recipe.saturation));
  if (recipe.hueRotate) stack.push(hueRotateMatrix(recipe.hueRotate));
  if (recipe.sepia) stack.push(sepiaMatrix(recipe.sepia));
  if (recipe.grayscale) stack.push(grayscaleMatrix(recipe.grayscale));
  if (recipe.invert) stack.push(invertMatrix(recipe.invert));
  if (recipe.tintColor && recipe.tintOpacity) {
    stack.push(flatTintMatrix(recipe.tintColor, recipe.tintOpacity));
  }

  if (stack.length === 0) return IDENTITY;
  return chain(stack);
}
