import React from 'react';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { CameraScreen } from '@/screens/CameraScreen';
import { GalleryScreen } from '@/screens/GalleryScreen';
import { PhotoViewerScreen } from '@/screens/PhotoViewerScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { PhotoMetadata } from '@/types';
import { colors } from '@/theme';

export type RootStackParamList = {
  Camera: undefined;
  Gallery: undefined;
  PhotoViewer: { photoId: string; photos: PhotoMetadata[]; index: number };
  Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bg0,
    card: colors.bg1,
    text: colors.textPrimary,
    border: colors.line,
    primary: colors.accentA,
  },
};

export function RootNavigator() {
  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          animation: 'fade_from_bottom',
          contentStyle: { backgroundColor: colors.bg0 },
        }}
      >
        <Stack.Screen name="Camera" component={CameraScreen} />
        <Stack.Screen name="Gallery" component={GalleryScreen} options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="PhotoViewer" component={PhotoViewerScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ animation: 'slide_from_right' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
