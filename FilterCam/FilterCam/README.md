# FilterCam

A premium Expo/React Native camera app built around one idea: creative
filters that feel real, live, and instant — closer to Halide/VSCO/Instagram
than a demo app.

## What's inside

- **Live filtered camera preview** — every filter is a data-driven
  "recipe" (color-matrix values + layered effects) applied identically to
  the live camera feed and to the exported photo, via a shared
  `FilteredView` engine. What you see is what gets saved.
- **46 filters** across Cinematic, Dreamy, Analog, Retro, Y2K & Digital,
  Neon & Sci-Fi, Horror & Eerie, and Nature & Weather categories — Movie,
  Liminal Space, Cyberpunk, VHS, Backrooms, Infrared, and everything else
  from the original brief.
- **Real screen effects**: color grading (contrast/saturation/exposure/
  hue/sepia/tint), film grain, vignette, scanlines, chromatic aberration,
  bloom/glow, light leaks, fog, animated rain/snow, flicker, pixelation,
  duotone shadow/highlight tinting, and photo borders — all composable
  per filter.
- **Capture pipeline**: takes a full-resolution photo, re-renders it
  through the exact same filter engine off-screen, and rasterizes that
  with `react-native-view-shot` into the final JPEG — so filters aren't
  faked with a CSS-only preview that doesn't match the export.
- **Gallery**: grid view, search, sort, filter-by-filter, favorites,
  delete, share, save to device library.
- **Photo viewer**: pinch-to-zoom, double-tap-to-zoom, swipe between
  photos, metadata panel (date, filter, resolution, filename, location).
- **Settings**: theme, default camera, default filter, haptics, photo
  quality, auto-save, grid lines, timer, mirror selfie, location tagging,
  reset.
- **Glassmorphism UI** throughout (blurred floating panels), spring/
  gesture-driven animations, haptics on every interaction, dark mode.

## Project structure

```
App.tsx                     Entry point
src/
  animations/                Shared reanimated spring/timing presets
  components/                 Reusable UI (buttons, panels, filter strip/drawer...)
    overlays/                 Individual screen-effect layers (grain, vignette, etc.)
  constants/                   Filter catalog, storage keys
  hooks/                        useSettings, usePhotos, useFilters
  navigation/                   RootNavigator (React Navigation native-stack)
  screens/                      CameraScreen, GalleryScreen, PhotoViewerScreen, SettingsScreen
  theme/                         Colors, typography, spacing tokens
  types/                         Shared TypeScript types
  utils/                         Color matrix math, haptics, image processing/storage
```

## Setup

1. **Install dependencies**

   ```bash
   npm install
   ```

   (or `yarn` / `pnpm install`, whichever you prefer — a plain `package.json`
   is provided so any of the three works.)

2. **Start the dev server**

   ```bash
   npx expo start
   ```

   Then press `i` for iOS simulator, `a` for Android emulator, or scan the
   QR code with the Expo Go app on a physical device.

   > Camera and media-library features require a physical device or a
   > simulator with camera support configured — the iOS Simulator's virtual
   > camera and Android emulator's simulated camera both work for testing.

3. **App icon / splash image (optional)**

   This handoff doesn't include binary image assets. `app.json` is
   configured to run without a custom icon/splash image (Expo will use its
   default placeholder). To add your own, drop `icon.png` (1024×1024) and
   an `adaptive-icon.png` into `src/assets/` and reference them back in
   `app.json` under `expo.icon` / `expo.android.adaptiveIcon`.

## Notable dependencies and why they're here

| Package | Purpose |
|---|---|
| `expo-camera` | Live camera preview + photo capture |
| `expo-media-library` | Saving photos to the device's photo library |
| `expo-file-system` | Persisting photos to app-private storage |
| `expo-blur` | Glassmorphism panels + soft-focus/bloom effects |
| `expo-linear-gradient` | Accent gradients, scrims |
| `expo-haptics` | Tactile feedback on every interaction |
| `expo-location` | Optional GPS tagging of photos |
| `expo-sharing` | Native share sheet from Gallery/Viewer |
| `react-native-color-matrix-image-filters` | Real 4×5 color-matrix filtering (contrast, saturation, hue, sepia, tint...) applied to both the live camera feed and captured photos |
| `react-native-view-shot` | Rasterizes the fully-composited filtered preview (color matrix + all overlay layers) into the final exported photo |
| `react-native-svg` | Vignette, grain, scanlines, light-leak, fog, chromatic-aberration, and pixelation overlays, all rendered as scalable vector gradients/patterns |
| `react-native-reanimated` + `react-native-gesture-handler` | Swipe-to-change-filter on the live preview, pinch/double-tap zoom in the photo viewer, spring-driven micro-animations |
| `@react-navigation/native` + `native-stack` | Camera → Gallery → Photo Viewer → Settings navigation |
| `@react-native-async-storage/async-storage` | Persisting photo metadata, settings, and filter favorites/recents |

## Architecture notes

- **Filters are data, not code.** Every filter in `src/constants/filters.ts`
  is a `FilterRecipe` object (contrast, saturation, grain amount, vignette
  strength, etc.). `FilteredView` is the single engine that turns any
  recipe into pixels — this is what makes 46 visually distinct filters
  maintainable instead of 46 bespoke implementations, and it's easy to
  extend: add a new object to the `FILTERS` array and it's fully wired up
  in the camera, drawer, strip, gallery filter-chips, and capture pipeline
  automatically.
- **True per-pixel GPU shader effects** (real chromatic-aberration channel
  splitting, true Gaussian blur, true pixelation) aren't achievable in a
  managed Expo app without a custom native module or a full GLSL pipeline
  (e.g. `expo-gl` or `react-native-skia` frame processors). Where the brief
  calls for these, this app uses carefully tuned visual approximations
  (edge color fringing, native `BlurView` blur, and an SVG mosaic grid,
  respectively) that read correctly to the eye and are captured faithfully
  by the view-shot export. If pixel-perfect GPU shaders are a hard
  requirement, the natural next step is migrating the live preview to a
  Skia `Canvas` with real `ColorFilter`/`ImageFilter` shaders — the
  `FilterRecipe` data model here would carry over unchanged.

## Known follow-ups for a production build

- Add real app icon/splash/adaptive-icon assets.
- Wire up `eas.json` + an Expo Application Services project if you plan to
  build/submit via EAS Build.
- Add automated tests (the recipe → matrix math in `utils/colorMatrix.ts`
  is a good first target — it's pure and deterministic).
- Consider a Skia-based rendering path (see above) if you need true GPU
  shader effects for chromatic aberration/blur/pixelation instead of the
  overlay-based approximations.
