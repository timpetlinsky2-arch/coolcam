import React, { useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Sharing from 'expo-sharing';
import Animated, { FadeIn, Layout } from 'react-native-reanimated';

import { GlassPanel } from '@/components/GlassPanel';
import { IconButton } from '@/components/IconButton';
import { usePhotos, PhotoSort } from '@/hooks/usePhotos';
import { saveToDeviceLibrary } from '@/utils/imageProcessing';
import { colors, radius, spacing, type } from '@/theme';
import { RootStackParamList } from '@/navigation/RootNavigator';
import { PhotoMetadata } from '@/types';
import { haptic } from '@/utils/haptics';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Gallery'>;

const NUM_COLUMNS = 3;
const GAP = 3;
const { width: SCREEN_WIDTH } = Dimensions.get('window');
const TILE_SIZE = (SCREEN_WIDTH - GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS;

const SORT_LABEL: Record<PhotoSort, string> = {
  newest: 'Newest',
  oldest: 'Oldest',
  filter: 'By Filter',
};

export function GalleryScreen() {
  const navigation = useNavigation<Nav>();
  const {
    visiblePhotos,
    photos,
    loaded,
    deletePhoto,
    toggleFavorite,
    query,
    setQuery,
    sort,
    setSort,
    filterFilter,
    setFilterFilter,
  } = usePhotos();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchVisible, setSearchVisible] = useState(false);

  const usedFilterNames = useMemo(() => {
    const map = new Map<string, string>();
    photos.forEach((p) => map.set(p.filterId, p.filterName));
    return Array.from(map.entries());
  }, [photos]);

  const selected = visiblePhotos.find((p) => p.id === selectedId) ?? null;

  const openPhoto = (photo: PhotoMetadata) => {
    const index = visiblePhotos.findIndex((p) => p.id === photo.id);
    navigation.navigate('PhotoViewer', { photoId: photo.id, photos: visiblePhotos, index });
  };

  const cycleSort = () => {
    haptic.light();
    const order: PhotoSort[] = ['newest', 'oldest', 'filter'];
    setSort(order[(order.indexOf(sort) + 1) % order.length]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <IconButton onPress={() => navigation.goBack()} accessibilityLabel="Back to camera">
          <Ionicons name="chevron-back" size={22} color={colors.white} />
        </IconButton>
        <Text style={[type.title, { color: colors.textPrimary }]}>Gallery</Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <IconButton
            onPress={() => setSearchVisible((v) => !v)}
            active={searchVisible}
            accessibilityLabel="Search photos"
          >
            <Ionicons name="search" size={18} color={colors.white} />
          </IconButton>
          <IconButton onPress={cycleSort} accessibilityLabel="Change sort order">
            <Ionicons name="swap-vertical" size={18} color={colors.white} />
          </IconButton>
        </View>
      </View>

      {searchVisible && (
        <Animated.View entering={FadeIn} style={styles.searchRow}>
          <Ionicons name="search" size={15} color={colors.textTertiary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search by filter or filename"
            placeholderTextColor={colors.textTertiary}
            style={styles.searchInput}
          />
        </Animated.View>
      )}

      {usedFilterNames.length > 0 && (
        <FlatList
          horizontal
          data={[['__all__', 'All'] as [string, string], ...usedFilterNames]}
          keyExtractor={([id]) => id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          renderItem={({ item: [id, name] }) => {
            const active = id === '__all__' ? !filterFilter : filterFilter === id;
            return (
              <Pressable
                onPress={() => {
                  haptic.selection();
                  setFilterFilter(id === '__all__' ? null : id);
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[type.micro, { color: active ? colors.white : colors.textTertiary }]}>
                  {name.toUpperCase()}
                </Text>
              </Pressable>
            );
          }}
        />
      )}

      <View style={styles.sortLabelRow}>
        <Text style={[type.caption, { color: colors.textTertiary }]}>
          {visiblePhotos.length} photo{visiblePhotos.length === 1 ? '' : 's'} · sorted {SORT_LABEL[sort].toLowerCase()}
        </Text>
      </View>

      {loaded && visiblePhotos.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="images-outline" size={40} color={colors.textTertiary} />
          <Text style={[type.body, { color: colors.textSecondary, marginTop: spacing.md, textAlign: 'center' }]}>
            {photos.length === 0
              ? 'No photos yet. Go take something beautiful.'
              : 'No photos match your search or filter.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={visiblePhotos}
          keyExtractor={(item) => item.id}
          numColumns={NUM_COLUMNS}
          contentContainerStyle={{ paddingBottom: 140 }}
          renderItem={({ item }) => (
            <Animated.View layout={Layout.springify()} entering={FadeIn}>
              <Pressable
                onPress={() => openPhoto(item)}
                onLongPress={() => {
                  haptic.medium();
                  setSelectedId(item.id);
                }}
                style={{ width: TILE_SIZE, height: TILE_SIZE, margin: GAP / 2 }}
              >
                <Image source={{ uri: item.uri }} style={styles.tileImage} />
                {item.favorite && (
                  <View style={styles.favBadge}>
                    <Ionicons name="star" size={12} color={colors.white} />
                  </View>
                )}
              </Pressable>
            </Animated.View>
          )}
        />
      )}

      {selected && (
        <Animated.View entering={FadeIn} style={styles.actionBarWrap}>
          <GlassPanel style={styles.actionBar} borderRadius={radius.xl}>
            <View style={styles.actionRow}>
              <ActionButton
                icon={selected.favorite ? 'star' : 'star-outline'}
                label="Favorite"
                onPress={() => {
                  toggleFavorite(selected.id);
                }}
              />
              <ActionButton
                icon="share-outline"
                label="Share"
                onPress={async () => {
                  if (await Sharing.isAvailableAsync()) {
                    await Sharing.shareAsync(selected.uri);
                  }
                }}
              />
              <ActionButton
                icon="download-outline"
                label="Save"
                onPress={() => saveToDeviceLibrary(selected.uri)}
              />
              <ActionButton
                icon="trash-outline"
                label="Delete"
                danger
                onPress={() => {
                  deletePhoto(selected.id);
                  setSelectedId(null);
                }}
              />
              <ActionButton icon="close" label="Close" onPress={() => setSelectedId(null)} />
            </View>
          </GlassPanel>
        </Animated.View>
      )}
    </SafeAreaView>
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
  container: { flex: 1, backgroundColor: colors.bg0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg2,
    borderRadius: radius.md,
    marginHorizontal: spacing.lg,
    paddingHorizontal: spacing.md,
    height: 38,
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  searchInput: { flex: 1, color: colors.textPrimary },
  chipRow: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipActive: { borderColor: colors.white, backgroundColor: 'rgba(255,255,255,0.08)' },
  sortLabelRow: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  tileImage: { width: '100%', height: '100%', backgroundColor: colors.bg2 },
  favBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 10,
    padding: 3,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl },
  actionBarWrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.xl,
  },
  actionBar: { paddingVertical: spacing.md },
  actionRow: { flexDirection: 'row', justifyContent: 'space-around' },
  actionButton: { alignItems: 'center' },
});
