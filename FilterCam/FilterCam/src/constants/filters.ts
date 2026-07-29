import { FilterDefinition } from '@/types';

/**
 * The filter catalog. Every filter is a *data* description built from the
 * same set of composable primitives (color matrix params + overlay layers
 * like grain/vignette/scanlines/light-leak/bloom/fog). This is what makes
 * ~45 visually distinct filters maintainable: each one is a tuned recipe,
 * not a bespoke implementation, and the rendering engine (FilteredView)
 * applies whichever fields are present identically in live preview and in
 * the final exported photo.
 */
export const ORIGINAL_FILTER: FilterDefinition = {
  id: 'original',
  name: 'Original',
  description: 'No filter. Pure, unedited camera feed.',
  category: 'Classic',
  swatch: ['#3A3A42', '#1C1C22'],
  recipe: {},
};

export const FILTERS: FilterDefinition[] = [
  ORIGINAL_FILTER,

  {
    id: 'movie',
    name: 'Movie',
    description: 'Teal-and-orange blockbuster color grade with deep contrast.',
    category: 'Cinematic',
    swatch: ['#1F5C6B', '#D97B3F'],
    recipe: {
      contrast: 1.22, saturation: 1.12, exposure: -0.04,
      shadowTintColor: '#0E3B45', highlightTintColor: '#E08D4B',
      tintColor: '#0E3B45', tintOpacity: 0.08, vignette: 0.35, grain: 0.08,
    },
  },
  {
    id: 'cinematic',
    name: 'Cinematic',
    description: 'Wide dynamic range, muted highlights, letterbox-ready mood.',
    category: 'Cinematic',
    swatch: ['#2B2B33', '#8A7A63'],
    recipe: {
      contrast: 1.15, saturation: 0.88, exposure: -0.06,
      temperature: 0.08, vignette: 0.45, grain: 0.1, bloom: 0.1,
    },
  },
  {
    id: 'noir',
    name: 'Noir',
    description: 'High-contrast black & white with crushed shadows.',
    category: 'Cinematic',
    swatch: ['#111111', '#DDDDDD'],
    recipe: {
      grayscale: 1, contrast: 1.45, exposure: -0.05,
      vignette: 0.55, grain: 0.18,
    },
  },
  {
    id: 'liminal-space',
    name: 'Liminal Space',
    description: 'Washed-out fluorescent haze with an uneasy stillness.',
    category: 'Dreamy',
    swatch: ['#C9B98A', '#E8E2CE'],
    recipe: {
      saturation: 0.55, contrast: 0.92, brightness: 0.06,
      temperature: 0.22, tintColor: '#D8CB9E', tintOpacity: 0.18,
      vignette: 0.3, grain: 0.12, softFocus: 0.15, fog: 0.1, fogColor: '#EDE6CC',
    },
  },
  {
    id: 'dreamy',
    name: 'Dreamy',
    description: 'Soft highlights, pastel glow, gentle diffusion.',
    category: 'Dreamy',
    swatch: ['#F6C9D8', '#C9E3F6'],
    recipe: {
      saturation: 0.9, brightness: 0.08, contrast: 0.9,
      softFocus: 0.35, bloom: 0.3, tintColor: '#F3D6EA', tintOpacity: 0.12,
      lightLeak: 0.15, lightLeakColor: '#FFD9EC',
    },
  },
  {
    id: 'glow',
    name: 'Glow',
    description: 'Radiant bloom with lifted shadows for an ethereal shine.',
    category: 'Dreamy',
    swatch: ['#FFEFC9', '#FFFFFF'],
    recipe: {
      brightness: 0.1, contrast: 0.85, bloom: 0.5, softFocus: 0.2,
      saturation: 1.05, tintColor: '#FFF3D6', tintOpacity: 0.1,
    },
  },
  {
    id: 'ethereal',
    name: 'Ethereal',
    description: 'Airy, overexposed highlights with a whisper of color.',
    category: 'Dreamy',
    swatch: ['#E8F0FF', '#FDEAF7'],
    recipe: {
      brightness: 0.14, contrast: 0.8, saturation: 0.85,
      bloom: 0.45, softFocus: 0.3, fog: 0.15, fogColor: '#F3F3FF',
      tintColor: '#EDE7FF', tintOpacity: 0.1,
    },
  },
  {
    id: 'golden-hour',
    name: 'Golden Hour',
    description: 'Warm low-angle sunlight with amber highlights.',
    category: 'Nature & Weather',
    swatch: ['#FFB25E', '#8A4A1F'],
    recipe: {
      temperature: 0.4, saturation: 1.15, contrast: 1.06,
      highlightTintColor: '#FFC57A', tintColor: '#FF9A3D', tintOpacity: 0.1,
      lightLeak: 0.25, lightLeakColor: '#FFD08A', bloom: 0.2, vignette: 0.2,
    },
  },
  {
    id: 'sunshine-rainbows',
    name: 'Sunshine & Rainbows',
    description: 'Bright, punchy, saturated — pure summer joy.',
    category: 'Nature & Weather',
    swatch: ['#FFD93D', '#6BCB77'],
    recipe: {
      saturation: 1.4, contrast: 1.12, brightness: 0.08,
      temperature: 0.15, bloom: 0.15, vignette: 0.05,
    },
  },
  {
    id: 'found-footage',
    name: 'Found Footage',
    description: 'Handheld camcorder look with flicker and timestamp grain.',
    category: 'Horror & Eerie',
    swatch: ['#8A8A70', '#2B2B24'],
    recipe: {
      saturation: 0.75, contrast: 1.1, exposure: -0.05,
      grain: 0.35, scanlines: 0.15, flicker: 0.3, chromaticAberration: 0.08,
      vignette: 0.4,
    },
  },
  {
    id: 'digicam',
    name: 'Digicam',
    description: 'Early-2000s point-and-shoot with slightly blown highlights.',
    category: 'Y2K & Digital',
    swatch: ['#CFE3E8', '#7A9AA3'],
    recipe: {
      saturation: 1.1, contrast: 1.08, brightness: 0.05,
      sepia: 0.05, grain: 0.12, chromaticAberration: 0.05, vignette: 0.15,
    },
  },
  {
    id: 'disposable-camera',
    name: 'Disposable Camera',
    description: 'Grainy, slightly underexposed, flash-lit party photo.',
    category: 'Analog',
    swatch: ['#EFE3C8', '#9A8258'],
    recipe: {
      saturation: 1.05, contrast: 1.15, exposure: -0.08,
      grain: 0.4, vignette: 0.5, lightLeak: 0.1, lightLeakColor: '#FFF3D0',
      border: 0.4, borderColor: '#F4EFE2',
    },
  },
  {
    id: 'kodak-gold',
    name: 'Kodak Gold',
    description: 'Warm, saturated film stock with rich amber tones.',
    category: 'Analog',
    swatch: ['#E8A23B', '#5B3A1F'],
    recipe: {
      temperature: 0.28, saturation: 1.25, contrast: 1.1,
      grain: 0.22, vignette: 0.2, highlightTintColor: '#F2B85A',
    },
  },
  {
    id: 'fuji',
    name: 'Fuji',
    description: 'Cooler greens, soft cyan shadows, muted classic film feel.',
    category: 'Analog',
    swatch: ['#8FBFA0', '#264D3C'],
    recipe: {
      temperature: -0.1, tintShift: -0.15, saturation: 1.05, contrast: 1.05,
      shadowTintColor: '#1F4A3C', grain: 0.18, vignette: 0.15,
    },
  },
  {
    id: 'vintage',
    name: 'Vintage',
    description: 'Faded blacks, warm cast, worn photo-album charm.',
    category: 'Analog',
    swatch: ['#D8B888', '#4A3C2C'],
    recipe: {
      sepia: 0.25, saturation: 0.85, contrast: 0.92, brightness: 0.04,
      grain: 0.25, vignette: 0.4, border: 0.2, borderColor: '#EFE2C6',
    },
  },
  {
    id: 'polaroid',
    name: 'Polaroid',
    description: 'Instant-film softness with a thick white border.',
    category: 'Analog',
    swatch: ['#F5EFE3', '#C9B79A'],
    recipe: {
      contrast: 0.9, saturation: 0.95, brightness: 0.06,
      softFocus: 0.1, vignette: 0.25, grain: 0.15,
      border: 0.6, borderColor: '#FBF8F1',
    },
  },
  {
    id: 'coffee-shop',
    name: 'Coffee Shop',
    description: 'Cozy warm indoor light with soft brown undertones.',
    category: 'Classic',
    swatch: ['#B98A5C', '#4A3626'],
    recipe: {
      temperature: 0.22, saturation: 0.95, contrast: 1.05,
      sepia: 0.1, shadowTintColor: '#3B2A1E', vignette: 0.3, grain: 0.1,
    },
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk',
    description: 'Magenta and cyan duotone with electric night-city energy.',
    category: 'Neon & Sci-Fi',
    swatch: ['#FF2E8A', '#2EE6FF'],
    recipe: {
      contrast: 1.3, saturation: 1.4, shadowTintColor: '#2E0F5C',
      highlightTintColor: '#2EE6FF', tintColor: '#FF2E8A', tintOpacity: 0.08,
      chromaticAberration: 0.15, bloom: 0.3, vignette: 0.35,
    },
  },
  {
    id: 'matrix',
    name: 'Matrix',
    description: 'Monochrome green digital-rain tint.',
    category: 'Neon & Sci-Fi',
    swatch: ['#0A2E12', '#3CFF6B'],
    recipe: {
      grayscale: 0.9, tintColor: '#1CFF5C', tintOpacity: 0.28,
      contrast: 1.25, scanlines: 0.2, vignette: 0.4, grain: 0.1,
    },
  },
  {
    id: 'hologram',
    name: 'Hologram',
    description: 'Iridescent cyan-violet shimmer with scanline flicker.',
    category: 'Neon & Sci-Fi',
    swatch: ['#7FF7F0', '#B98CFF'],
    recipe: {
      saturation: 1.2, contrast: 1.1, hueRotate: 8,
      tintColor: '#8CE9FF', tintOpacity: 0.14, chromaticAberration: 0.2,
      scanlines: 0.25, bloom: 0.25, flicker: 0.15,
    },
  },
  {
    id: 'neon',
    name: 'Neon',
    description: 'Deep blacks with saturated neon-sign highlights.',
    category: 'Neon & Sci-Fi',
    swatch: ['#FF2ED1', '#2E5BFF'],
    recipe: {
      contrast: 1.35, saturation: 1.45, exposure: -0.08,
      bloom: 0.35, vignette: 0.4, chromaticAberration: 0.1,
    },
  },
  {
    id: 'arcade',
    name: 'Arcade',
    description: 'Punchy CRT-cabinet colors with visible scanlines.',
    category: 'Retro',
    swatch: ['#FF4D4D', '#4D7BFF'],
    recipe: {
      saturation: 1.35, contrast: 1.25, scanlines: 0.35,
      chromaticAberration: 0.12, bloom: 0.15, vignette: 0.3,
    },
  },
  {
    id: 'vhs',
    name: 'VHS',
    description: 'Tape-degraded color bleed, tracking noise, and scanlines.',
    category: 'Retro',
    swatch: ['#FF3E7A', '#3ED6FF'],
    recipe: {
      saturation: 1.15, contrast: 1.05, chromaticAberration: 0.3,
      scanlines: 0.45, grain: 0.3, flicker: 0.2, vignette: 0.3,
    },
  },
  {
    id: 'crt-tv',
    name: 'CRT TV',
    description: 'Curved-glass glow with heavy horizontal scan lines.',
    category: 'Retro',
    swatch: ['#3A5F4A', '#0E1A14'],
    recipe: {
      saturation: 0.9, contrast: 1.2, tintColor: '#2EFFB0', tintOpacity: 0.06,
      scanlines: 0.55, bloom: 0.2, vignette: 0.5, chromaticAberration: 0.1,
    },
  },
  {
    id: 'analog-horror',
    name: 'Analog Horror',
    description: 'Desaturated dread with flicker, grain, and drifting noise.',
    category: 'Horror & Eerie',
    swatch: ['#5A5A52', '#151512'],
    recipe: {
      saturation: 0.4, contrast: 1.3, exposure: -0.12,
      grain: 0.5, scanlines: 0.2, flicker: 0.4, vignette: 0.6,
      chromaticAberration: 0.1,
    },
  },
  {
    id: 'ps2',
    name: 'PS2',
    description: 'Muddy, low-res sixth-generation game render.',
    category: 'Retro',
    swatch: ['#8A9AA0', '#3A4448'],
    recipe: {
      saturation: 0.85, contrast: 1.15, brightness: -0.03,
      pixelate: 0.15, grain: 0.15, vignette: 0.25, chromaticAberration: 0.08,
    },
  },
  {
    id: 'ps1-horror',
    name: 'PS1 Horror',
    description: 'Blocky, murky, dithered survival-horror atmosphere.',
    category: 'Horror & Eerie',
    swatch: ['#4A4438', '#12100C'],
    recipe: {
      saturation: 0.55, contrast: 1.25, exposure: -0.15,
      pixelate: 0.3, grain: 0.35, vignette: 0.65, fog: 0.15, fogColor: '#2A2A22',
    },
  },
  {
    id: 'nintendo-ds',
    name: 'Nintendo DS Camera',
    description: 'Low-res, low-saturation early handheld camera output.',
    category: 'Y2K & Digital',
    swatch: ['#B7C4B0', '#5A6656'],
    recipe: {
      saturation: 0.7, contrast: 1.1, pixelate: 0.35, grain: 0.1,
      vignette: 0.2, brightness: -0.02,
    },
  },
  {
    id: 'facebook-2008',
    name: '2008 Facebook',
    description: 'Flat flash photography with slightly crushed highlights.',
    category: 'Y2K & Digital',
    swatch: ['#DCE3EA', '#8792A0'],
    recipe: {
      saturation: 0.95, contrast: 1.12, brightness: 0.05,
      sepia: 0.04, grain: 0.12, vignette: 0.1,
    },
  },
  {
    id: 'instagram-2012',
    name: 'Instagram 2012',
    description: 'Square-crop-era fade with heavy vignette and warmth.',
    category: 'Y2K & Digital',
    swatch: ['#C9A876', '#3A2E22'],
    recipe: {
      sepia: 0.2, saturation: 1.05, contrast: 1.05, brightness: 0.03,
      vignette: 0.55, grain: 0.15, border: 0.15, borderColor: '#FFFFFF',
    },
  },
  {
    id: 'y2k',
    name: 'Y2K',
    description: 'Glossy chrome brightness with a cool digital-camera flash.',
    category: 'Y2K & Digital',
    swatch: ['#D9F1FF', '#8AB4FF'],
    recipe: {
      saturation: 1.15, contrast: 1.1, brightness: 0.06, temperature: -0.08,
      bloom: 0.2, chromaticAberration: 0.06, grain: 0.08,
    },
  },
  {
    id: 'dreamcore',
    name: 'Dreamcore',
    description: 'Surreal oversaturation with a nostalgic, uncanny wash.',
    category: 'Horror & Eerie',
    swatch: ['#FFB6E6', '#7EC8E3'],
    recipe: {
      saturation: 1.3, contrast: 1.05, brightness: 0.05,
      hueRotate: 6, softFocus: 0.15, grain: 0.2, vignette: 0.35,
      tintColor: '#FFD6F5', tintOpacity: 0.08,
    },
  },
  {
    id: 'weirdcore',
    name: 'Weirdcore',
    description: 'Distorted, high-contrast, deliberately unsettling glow.',
    category: 'Horror & Eerie',
    swatch: ['#F5F5F5', '#FF4D9E'],
    recipe: {
      contrast: 1.4, saturation: 1.2, brightness: 0.1,
      distortion: 0.25, chromaticAberration: 0.15, grain: 0.25,
      bloom: 0.3, vignette: 0.3,
    },
  },
  {
    id: 'backrooms',
    name: 'Backrooms',
    description: 'Sickly fluorescent yellow with flat, empty-liminal dread.',
    category: 'Horror & Eerie',
    swatch: ['#C9B84A', '#4A431A'],
    recipe: {
      saturation: 0.6, contrast: 1.05, temperature: 0.25,
      tintColor: '#C9B84A', tintOpacity: 0.2, grain: 0.22,
      vignette: 0.5, flicker: 0.1,
    },
  },
  {
    id: 'cozy-winter',
    name: 'Cozy Winter',
    description: 'Cool blue shadows with warm highlight pockets.',
    category: 'Nature & Weather',
    swatch: ['#C7DCEF', '#7A93A8'],
    recipe: {
      temperature: -0.15, saturation: 0.95, contrast: 1.08,
      shadowTintColor: '#2E4A63', highlightTintColor: '#FFE3B8',
      vignette: 0.3, snow: 0.25, grain: 0.08,
    },
  },
  {
    id: 'autumn',
    name: 'Autumn',
    description: 'Rich oranges, deep reds, and falling-leaves warmth.',
    category: 'Nature & Weather',
    swatch: ['#D9662B', '#7A3A16'],
    recipe: {
      temperature: 0.3, hueRotate: -6, saturation: 1.2, contrast: 1.1,
      highlightTintColor: '#E08A3C', vignette: 0.3, grain: 0.1,
    },
  },
  {
    id: 'moonlight',
    name: 'Moonlight',
    description: 'Cool blue night tones with soft silver highlights.',
    category: 'Nature & Weather',
    swatch: ['#2E3A5C', '#B9C7E0'],
    recipe: {
      temperature: -0.35, saturation: 0.7, contrast: 1.15, brightness: -0.05,
      tintColor: '#3A4A7A', tintOpacity: 0.14, vignette: 0.45, bloom: 0.15,
      grain: 0.1,
    },
  },
  {
    id: 'alien-planet',
    name: 'Alien Planet',
    description: 'Otherworldly hue-shifted skies and saturated alien flora.',
    category: 'Neon & Sci-Fi',
    swatch: ['#7CFFB2', '#8A3EFF'],
    recipe: {
      hueRotate: 45, saturation: 1.35, contrast: 1.15,
      bloom: 0.2, vignette: 0.3, chromaticAberration: 0.08,
    },
  },
  {
    id: 'underwater',
    name: 'Underwater',
    description: 'Deep aqua cast with soft, filtered light.',
    category: 'Nature & Weather',
    swatch: ['#1B6E8C', '#0A2E3D'],
    recipe: {
      temperature: -0.3, tintShift: -0.1, saturation: 1.1, contrast: 1.05,
      tintColor: '#0E6E8A', tintOpacity: 0.22, softFocus: 0.15,
      vignette: 0.4, fog: 0.1, fogColor: '#1B6E8C',
    },
  },
  {
    id: 'retro-anime',
    name: 'Retro Anime',
    description: 'Warm cel-shaded palette with soft VHS-tape softness.',
    category: 'Retro',
    swatch: ['#FF8FA3', '#7ACBE0'],
    recipe: {
      saturation: 1.3, contrast: 1.12, temperature: 0.06,
      softFocus: 0.12, grain: 0.15, chromaticAberration: 0.08, bloom: 0.1,
    },
  },
  {
    id: 'storm',
    name: 'Storm',
    description: 'Desaturated slate tones with heavy, moody contrast.',
    category: 'Nature & Weather',
    swatch: ['#4A5A66', '#1A2226'],
    recipe: {
      saturation: 0.6, contrast: 1.3, exposure: -0.12,
      temperature: -0.1, vignette: 0.5, grain: 0.12, fog: 0.1, fogColor: '#3A4650',
    },
  },
  {
    id: 'rain',
    name: 'Rain',
    description: 'Cool, glossy tones with streaking rain overlay.',
    category: 'Nature & Weather',
    swatch: ['#6A8AA0', '#22323C'],
    recipe: {
      saturation: 0.8, contrast: 1.1, temperature: -0.12,
      rain: 0.5, vignette: 0.35, grain: 0.05, softFocus: 0.05,
    },
  },
  {
    id: 'snow',
    name: 'Snow',
    description: 'Bright, cool, and soft with gently falling snow.',
    category: 'Nature & Weather',
    swatch: ['#EAF3FB', '#AFC6DE'],
    recipe: {
      brightness: 0.08, saturation: 0.85, contrast: 0.95,
      temperature: -0.1, snow: 0.55, bloom: 0.1, vignette: 0.15,
    },
  },
  {
    id: 'fog',
    name: 'Fog',
    description: 'Low-contrast haze that swallows the background.',
    category: 'Nature & Weather',
    swatch: ['#D6D9DC', '#8A8F94'],
    recipe: {
      contrast: 0.75, saturation: 0.7, brightness: 0.05,
      fog: 0.45, fogColor: '#D6D9DC', softFocus: 0.1, vignette: 0.1,
    },
  },
  {
    id: 'night-vision',
    name: 'Night Vision',
    description: 'Classic green-phosphor low-light optics look.',
    category: 'Neon & Sci-Fi',
    swatch: ['#1A3A1A', '#7BFF6B'],
    recipe: {
      grayscale: 1, tintColor: '#3CFF3C', tintOpacity: 0.4,
      contrast: 1.35, brightness: 0.1, grain: 0.3, vignette: 0.6,
      bloom: 0.25, scanlines: 0.1,
    },
  },
  {
    id: 'infrared',
    name: 'Infrared',
    description: 'False-color thermal-inspired palette with hot highlights.',
    category: 'Neon & Sci-Fi',
    swatch: ['#FF3E1F', '#1F1FFF'],
    recipe: {
      hueRotate: 130, saturation: 1.5, contrast: 1.2,
      invert: 0.15, bloom: 0.15, vignette: 0.3,
    },
  },
];

export const FILTER_MAP: Record<string, FilterDefinition> = FILTERS.reduce(
  (acc, f) => {
    acc[f.id] = f;
    return acc;
  },
  {} as Record<string, FilterDefinition>
);

export const FILTER_CATEGORIES: FilterDefinition['category'][] = [
  'Classic',
  'Cinematic',
  'Dreamy',
  'Analog',
  'Retro',
  'Y2K & Digital',
  'Neon & Sci-Fi',
  'Horror & Eerie',
  'Nature & Weather',
];
