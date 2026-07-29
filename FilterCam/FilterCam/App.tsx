import 'react-native-gesture-handler';
import 'react-native-get-random-values';
import React, { useCallback, useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { View } from 'react-native';

import { RootNavigator } from '@/navigation/RootNavigator';
import { colors } from '@/theme';
import { setHapticsEnabled } from '@/utils/haptics';
import { useSettings } from '@/hooks/useSettings';

SplashScreen.preventAutoHideAsync().catch(() => {
  // No-op: if this fails (e.g. already hidden), the app should still boot.
});

export default function App() {
  const { settings, loaded } = useSettings();
  const [appReady, setAppReady] = useState(false);

  useEffect(() => {
    if (loaded) {
      setHapticsEnabled(settings.hapticsEnabled);
      setAppReady(true);
    }
  }, [loaded, settings.hapticsEnabled]);

  const onLayoutRootView = useCallback(async () => {
    if (appReady) {
      await SplashScreen.hideAsync();
    }
  }, [appReady]);

  if (!appReady) {
    return <View style={{ flex: 1, backgroundColor: colors.bg0 }} />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg0 }} onLayout={onLayoutRootView}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <RootNavigator />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
