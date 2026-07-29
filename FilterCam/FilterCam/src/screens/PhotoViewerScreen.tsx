import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Sharing from 'expo-sharing';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ZoomableImage } from '@/components/ZoomableImage';
import { GlassPanel } from '@/components/GlassPanel';
import { IconButton } from '@/components/IconButton';
import { usePhotos } from '@/hooks/usePhotos';
import { saveToDeviceLibrary } from '@/utils/imageProcessing';
import { colors, radius, spacing, type } from '@/theme';
import { RootStackParamList } from '@/navigation/RootNavigator';
import { haptic } from '@/utils/haptics';

type Nav = NativeStackNavigationProp<RootStackParamList, 'PhotoViewer'>;
type ViewerRoute = RouteProp<RootStackParamList, 'PhotoViewer'>;

export function PhotoViewerScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<ViewerRoute>();
  const { width } = useWindowDimensions();
  const { photos, index: initialIndex } = route.params;
  const { deletePhoto, toggleFavorite } = usePhotos();

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [showInfo, setShowInfo] = useState(false);

  const current = photos[currentIndex];

  if (!current) {
    navigation.goBack();
    return null;
  }

  const formattedDate = new Date(current.createdAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <View style={styles.container}>
      <FlatList
        data={photos}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        initialScrollIndex={initialIndex}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / width);
          setCurrentIndex(i);
        }}
        renderItem={({ item }) => <ZoomableImage uri={item.uri} />}
      />

      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        <View style={styles.topBar}>
          <IconButton onPress={() => navigation.goBack()} accessibilityLabel="Close viewer">
            <Ionicons name="chevron-down" size={22} color={colors.white} />
          </IconButton>
          <Text style={[type.caption, { color: colors.textSecondary }]}>{current.filterName}</Text>
          <IconButton
            onPress={() => setShowInfo((v) => !v)}
            active={showInfo}
            accessibilityLabel="Show photo info"
          >
            <Ionicons name="information-circle-outline" size={22} color={colors.white} />
          </IconButton>
        </View>

        {showInfo && (
          <Animated.View entering={FadeIn} style={styles.infoWrap}>
            <GlassPanel style={styles.infoPanel}>
              <InfoRow label="Filter" value={current.filterName} />
              <InfoRow label="Captured" value={formattedDate} />
              <InfoRow label="Resolution" value={`${current.width} × ${current.height}`} />
              <InfoRow label="Filename" value={current.filename} />
              {current.location && (
                <InfoRow
                  label="Location"
                  value={`${current.location.latitude.toFixed(3)}, ${current.location.longitude.toFixed(3)}`}
                />
              )}
            </GlassPanel>
          </Animated.View>
        )}

        <View style={styles.bottomBar}>
          <GlassPanel style={styles.actionBar} borderRadius={radius.xl}>
            <View style={styles.actionRow}>
              <ActionButton
                icon={current.favorite ? 'star' : 'star-outline'}
                label="Favorite"
                onPress={() => toggleFavorite(current.id)}
              />
              <ActionButton
                icon="share-outline"
                label="Share"
                onPress={async () => {
                  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(current.uri);
                }}
              />
              <ActionButton
                icon="download-outline"
                label="Save"
                onPress={() => saveToDeviceLibrary(current.uri)}
              />
              <ActionButton
                icon="trash-outline"
                label="Delete"
                danger
                onPress={() => {
                  deletePhoto(current.id);
                  navigation.goBack();
                }}
              />
            </View>
          </GlassPanel>
        </View>
      </SafeAreaView>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={[type.micro, { color: colors.textTertiary }]}>{label.toUpperCase()}</Text>
      <Text style={[type.body, { color: colors.textPrimary }]}>{value}</Text>
    </View>
  );
}

function ActionButton({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={() => {
        haptic.light();
        onPress();
      }}
      style={styles.actionButton}
    >
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.white} />
      <Text style={[type.micro, { color: danger ? colors.danger : colors.textSecondary, marginTop: 4 }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.black },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  infoWrap: { position: 'absolute', top: 70, left: spacing.lg, right: spacing.lg },
  infoPanel: { padding: spacing.lg, gap: spacing.sm },
  infoRow: { marginBottom: spacing.sm },
  bottomBar: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  actionBar: { paddingVertical: spacing.md },
  actionRow: { flexDirection: 'row', justifyContent: 'space-around' },
  actionButton: { alignItems: 'center' },
});
