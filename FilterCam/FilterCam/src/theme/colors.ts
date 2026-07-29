/**
 * Core color palette. The app is dark-mode-first with a single vivid
 * accent gradient used throughout controls, selection states, and
 * highlights so the whole product feels cohesive.
 */
export const palette = {
  black: '#000000',
  bg0: '#08080B', // deepest background
  bg1: '#0F0F14', // panel background
  bg2: '#17171F', // raised surface
  bg3: '#212129', // hover / pressed surface
  line: 'rgba(255,255,255,0.08)',
  lineStrong: 'rgba(255,255,255,0.16)',
  white: '#FFFFFF',
  textPrimary: '#F5F5F7',
  textSecondary: 'rgba(245,245,247,0.62)',
  textTertiary: 'rgba(245,245,247,0.38)',
  danger: '#FF5C5C',
  success: '#3DDC97',
  warning: '#FFC24B',

  // Accent gradient — warm coral to violet, used for the record/capture
  // button, active states, and selection rings.
  accentA: '#FF6B6B',
  accentB: '#C24BFF',
  accentC: '#4B7BFF',
};

export const gradients = {
  accent: [palette.accentA, palette.accentB] as const,
  accentWide: [palette.accentA, palette.accentB, palette.accentC] as const,
  scrim: ['rgba(0,0,0,0)', 'rgba(0,0,0,0.75)'] as const,
  scrimTop: ['rgba(0,0,0,0.6)', 'rgba(0,0,0,0)'] as const,
  glass: ['rgba(255,255,255,0.10)', 'rgba(255,255,255,0.02)'] as const,
};

export const colors = {
  ...palette,
  glassFill: 'rgba(255,255,255,0.06)',
  glassBorder: 'rgba(255,255,255,0.14)',
  overlayDim: 'rgba(0,0,0,0.45)',
};

export type ColorKey = keyof typeof colors;
