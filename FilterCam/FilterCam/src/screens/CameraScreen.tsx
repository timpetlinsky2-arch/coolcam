import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { captureRef } from 'react-native-view-shot';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { FilteredView } from '@/components/FilteredView';
import { GlassPanel } from '@/components/GlassPanel';
import { IconButton } from '@/components/IconButton';
import { CaptureButton } from '@/components/CaptureButton';
import { FilterStrip } from '@/components/FilterStrip';
import { FilterDrawer } from '@/components/FilterDrawer';
import { FilterNameLabel } from '@/components/FilterNameLabel';
import { TimerCountdown } from '@/components/TimerCountdown';
import { CaptureComposer } from '@/components/CaptureComposer';
import { GridLinesOverlay } from '@/components/overlays/GridLinesOverlay';

import { useFilters } from '@/hooks/useFilters';
import { usePhotos } from '@/hooks/usePhotos';
import { useSettings } from '@/hooks/useSettings';
import { setHapticsEnabled, haptic } from '@/utils/haptics';
import {
  maybeGetLocation,
  newPhotoId,
  persistCapturedPhoto,
  saveToDeviceLibrary,
} from '@/utils/imageProcessing';
import { QUALITY_TO_COMPRESSION } from '@/constants/storage';
import { colors, gradients, radius, spacing, type } from '@/theme';
import { CameraFacing, FlashMode, PhotoMetadata } from '@/types';
import { RootStackParamList } from '@/navigation/RootNavigator';
import { FILTER_MAP } from '@/constants/filters';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Camera'>;

const FLASH_CYCLE: FlashMode[] = ['off', 'auto', 'on', 'torch'];
const FLASH_ICON: Record<FlashMode, keyof typeof Ionicons.glyphMap> = {
  off: 'flash-off',
  auto: 'flash-outline',
  on: 'flash',
  torch: 'flashlight',
};

export function CameraScreen() {
  const navigation = useNavigation<Nav>();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const composerRef = useRef<View>(null);

  const { settings, loaded: settingsLoaded } = useSettings();
  const { allFilters, isFavorite, markUsed, toggleFavorite, favoriteFilters, query, setQuery } =
    useFilters();
  const { addPhoto, photos } = usePhotos();

  const [facing, setFacing] = useState<CameraFacing>('back');
  const [flash, setFlash] = useState<FlashMode>('off');
  const [activeFilterId, setActiveFilterId] = useState('original');
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [pendingCapture, setPendingCapture] = useState<{
    uri: string;
    width: number;
    height: number;
  } | null>(null);
  const [showGrid, setShowGrid] = useState(false);

  useEffect(() => {
    if (settingsLoaded) {
      setFacing(settings.defaultCamera);
      setActiveFilterId(settings.defaultFilterId);
      setShowGrid(settings.gridLinesEnabled);
      setHapticsEnabled(settings.hapticsEnabled);
    }
  }, [settingsLoaded, settings.defaultCamera, settings.defaultFilterId, settings.gridLinesEnabled, settings.hapticsEnabled]);

  const activeFilter = FILTER_MAP[activeFilterId] ?? FILTER_MAP.original;
  const activeIndex = allFilters.findIndex((f) => f.id === activeFilterId);

  const selectFilter = useCallback(
    (id: string) => {
      setActiveFilterId(id);
      markUsed(id);
    },
    [markUsed]
  );

  const changeFilterByOffset = useCallback(
    (offset: number) => {
      const nextIndex = (activeIndex + offset + allFilters.length) % allFilters.length;
      const next = allFilters[nextIndex];
      selectFilter(next.id);
    },
    [activeIndex, allFilters, selectFilter]
  );

  const swipeGesture = Gesture.Pan()
    .activeOffsetX([-16, 16])
    .failOffsetY([-24, 24])
    .onEnd((e) => {
      'worklet';
      if (e.translationX < -40) {
        runOnJS(changeFilterByOffset)(1);
      } else if (e.translationX > 40) {
        runOnJS(changeFilterByOffset)(-1);
      }
    });

  const toggleFacing = useCallback(() => {
    haptic.light();
    setFacing((f) => (f === 'back' ? 'front' : 'back'));
  }, []);

  const cycleFlash = useCallback(() => {
    haptic.light();
    setFlash((f) => FLASH_CYCLE[(FLASH_CYCLE.indexOf(f) + 1) % FLASH_CYCLE.length]);
  }, []);

  const performCapture = useCallback(async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: QUALITY_TO_COMPRESSION[settings.photoQuality] ?? 0.85,
        skipProcessing: Platform.OS === 'android',
      });
      if (!photo) throw new Error('No photo returned from camera');

      // Cap the composite resolution for performance while staying sharp.
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(photo.width, photo.height));
      const width = Math.round(photo.width * scale);
      const height = Math.round(photo.height * scale);

      setPendingCapture({ uri: photo.uri, width, height });
    } catch (e) {
      console.warn('Capture failed', e);
      setCapturing(false);
    }
  }, [capturing, settings.photoQuality]);

  // Once `pendingCapture` renders the off-screen CaptureComposer, wait a
  // frame for it to paint, then rasterize it into the final photo file.
  useEffect(() => {
    if (!pendingCapture) return;
    let cancelled = false;

    const run = async () => {
      try {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (!composerRef.current) throw new Error('Composer not mounted');

        const rasterizedUri = await captureRef(composerRef, {
          format: 'jpg',
          quality: QUALITY_TO_COMPRESSION[settings.photoQuality] ?? 0.85,
          result: 'tmpfile',
        });

        const { uri, filename } = await persistCapturedPhoto(rasterizedUri, activeFilter.name);

        if (settings.saveAutomatically) {
          await saveToDeviceLibrary(uri);
        }
        const location = await maybeGetLocation(settings.tagLocation);

        if (cancelled) return;

        const metadata: PhotoMetadata = {
          id: newPhotoId(),
          uri,
          filename,
          createdAt: new Date().toISOString(),
          filterId: activeFilter.id,
          filterName: activeFilter.name,
          favorite: false,
          width: pendingCapture.width,
          height: pendingCapture.height,
          location,
        };
        addPhoto(metadata);
        haptic.success();
      } catch (e) {
        console.warn('Failed to process capture', e);
        haptic.warning();
      } finally {
        if (!cancelled) {
          setPendingCapture(null);
          setCapturing(false);
        }
      }
    };

    run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCapture]);

  const requestCapture = useCallback(() => {
    if (settings.timerSeconds > 0) {
      let remaining = settings.timerSeconds;
      setCountdown(remaining);
      const interval = setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearInterval(interval);
          setCountdown(null);
          performCapture();
        } else {
          setCountdown(remaining);
        }
      }, 1000);
    } else {
      performCapture();
    }
  }, [settings.timerSeconds, performCapture]);

  const lastPhoto = photos[0];

  if (!permission) {
    return <View style={styles.fill} />;
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <Ionicons name="camera-outline" size={56} color={colors.textSecondary} />
        <Text style={[type.title, { color: colors.textPrimary, marginTop: spacing.lg, textAlign: 'center' }]}>
          Camera access needed
        </Text>
        <Text
          style={[
            type.body,
            { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm, marginBottom: spacing.xl },
          ]}
        >
          FilterCam needs camera access to show you a live filtered preview and take photos.
        </Text>
        <Pressable onPress={requestPermission} style={styles.permissionButton}>
          <LinearGradient colors={gradients.accent} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
          <Text style={[type.headline, { color: colors.white }]}>Allow Camera Access</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.fill}>
      <GestureDetector gesture={swipeGesture}>
        <View style={styles.fill}>
          <FilteredView recipe={activeFilter.recipe} style={styles.fill}>
            <CameraView ref={cameraRef} style={styles.fill} facing={facing} flash={flash === 'torch' ? 'off' : flash} enableTorch={flash === 'torch'} />
          </FilteredView>
          {showGrid && <GridLinesOverlay />}
        </View>
      </GestureDetector>

      {/* Off-screen composer used only during capture to rasterize the final photo. */}
      {pendingCapture && (
        <View style={styles.offscreen} pointerEvents="none">
          <CaptureComposer
            ref={composerRef}
            uri={pendingCapture.uri}
            width={pendingCapture.width}
            height={pendingCapture.height}
            recipe={activeFilter.recipe}
          />
        </View>
      )}

      <SafeAreaView style={styles.overlayFill} pointerEvents="box-none">
        {/* Top bar */}
        <View style={styles.topBar} pointerEvents="box-none">
          <IconButton onPress={cycleFlash} accessibilityLabel="Toggle flash">
            <Ionicons name={FLASH_ICON[flash]} size={20} color={colors.white} />
          </IconButton>
          <View pointerEvents="none">
            <FilterNameLabel name={activeFilter.name} key={activeFilter.id} />
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <IconButton
              onPress={() => {
                haptic.light();
                setShowGrid((g) => !g);
              }}
              active={showGrid}
              accessibilityLabel="Toggle grid lines"
            >
              <Ionicons name="grid-outline" size={19} color={colors.white} />
            </IconButton>
            <IconButton onPress={() => navigation.navigate('Settings')} accessibilityLabel="Settings">
              <Ionicons name="settings-outline" size={19} color={colors.white} />
            </IconButton>
          </View>
        </View>

        <View style={{ flex: 1 }} />

        {countdown !== null && <TimerCountdown seconds={countdown} />}

        {/* Filter strip */}
        <GlassPanel style={styles.stripPanel} borderRadius={radius.xl}>
          <FilterStrip
            filters={allFilters}
            activeId={activeFilterId}
            onSelect={(f) => selectFilter(f.id)}
            isFavorite={isFavorite}
          />
        </GlassPanel>

        {/* Bottom controls */}
        <View style={styles.bottomBar}>
          <Pressable
            onPress={() => navigation.navigate('Gallery')}
            style={styles.galleryShortcut}
            accessibilityLabel="Open gallery"
          >
            {lastPhoto ? (
              <Image source={{ uri: lastPhoto.uri }} style={styles.galleryThumb} />
            ) : (
              <View style={[styles.galleryThumb, { alignItems: 'center', justifyContent: 'center' }]}>
                <Ionicons name="images-outline" size={20} color={colors.textSecondary} />
              </View>
            )}
          </Pressable>

          <CaptureButton onCapture={requestCapture} disabled={capturing} />

          <IconButton onPress={toggleFacing} size={52} accessibilityLabel="Flip camera">
            <Ionicons name="camera-reverse-outline" size={24} color={colors.white} />
          </IconButton>
        </View>

        <Pressable
          onPress={() => {
            haptic.light();
            setDrawerVisible(true);
          }}
          style={styles.drawerHandle}
        >
          <View style={styles.drawerHandleBar} />
          <Text style={[type.micro, { color: colors.textTertiary }]}>ALL FILTERS</Text>
        </Pressable>
      </SafeAreaView>

      <FilterDrawer
        visible={drawerVisible}
        onClose={() => setDrawerVisible(false)}
        filters={allFilters}
        activeId={activeFilterId}
        query={query}
        onQueryChange={setQuery}
        onSelect={(f) => selectFilter(f.id)}
        isFavorite={isFavorite}
        onToggleFavorite={toggleFavorite}
        favoriteFilters={favoriteFilters}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.black },
  overlayFill: { ...StyleSheet.absoluteFillObject },
  offscreen: { position: 'absolute', top: -99999, left: -99999, opacity: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  stripPanel: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xxl,
    paddingBottom: spacing.sm,
  },
  galleryShortcut: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: colors.glassBorder,
    backgroundColor: colors.bg2,
  },
  galleryThumb: { width: '100%', height: '100%' },
  drawerHandle: {
    alignItems: 'center',
    paddingBottom: spacing.sm,
    gap: 4,
  },
  drawerHandleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.lineStrong,
  },
  permissionContainer: {
    flex: 1,
    backgroundColor: colors.bg0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  permissionButton: {
    width: '100%',
    height: 52,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
