import { TextStyle } from 'react-native';

/**
 * Typography scale. Uses the system font (San Francisco / Roboto) with
 * tight letter-spacing on large sizes for a premium, editorial feel,
 * similar to Halide / VSCO.
 */
export const type = {
  display: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.8,
  } as TextStyle,
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  } as TextStyle,
  headline: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
  } as TextStyle,
  body: {
    fontSize: 15,
    fontWeight: '400',
    letterSpacing: -0.1,
  } as TextStyle,
  caption: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0,
  } as TextStyle,
  micro: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
  } as TextStyle,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
};

export const radius = {
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
};
