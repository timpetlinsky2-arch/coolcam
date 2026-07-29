import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { FilterDefinition } from '@/types';
import { FILTER_CATEGORIES } from '@/constants/filters';
import { colors, radius, spacing, type } from '@/theme';
import { FilterThumbnail } from './FilterThumbnail';
import { haptic } from '@/utils/haptics';

interface Props {
  visible: boolean;
  onClose: () => void;
  filters: FilterDefinition[];
  activeId: string;
  query: string;
  onQueryChange: (q: string) => void;
  onSelect: (filter: FilterDefinition) => void;
  isFavorite: (id: string) => boolean;
  onToggleFavorite: (id: string) => void;
  favoriteFilters: FilterDefinition[];
}

type Tab = 'all' | 'favorites';

export function FilterDrawer({
  visible,
  onClose,
  filters,
  activeId,
  query,
  onQueryChange,
  onSelect,
  isFavorite,
  onToggleFavorite,
  favoriteFilters,
}: Props) {
  const [tab, setTab] = useState<Tab>('all');
  const [category, setCategory] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const source = tab === 'favorites' ? favoriteFilters : filters;
    const filtered = category ? source.filter((f) => f.category === category) : source;
    const map = new Map<string, FilterDefinition[]>();
    for (const f of filtered) {
      const key = f.category;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(f);
    }
    return Array.from(map.entries());
  }, [tab, category, favoriteFilters, filters]);

  if (!visible) return null;

  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={onClose}>
      <Animated.View entering={FadeIn} exiting={FadeOut} style={StyleSheet.absoluteFill}>
        <Pressable style={styles.backdrop} onPress={onClose} />
      </Animated.View>
      <Animated.View
        entering={SlideInDown.springify().damping(20).stiffness(180)}
        exiting={SlideOutDown}
        style={styles.sheet}
      >
        <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={styles.handle} />

        <View style={styles.header}>
          <Text style={[type.title, { color: colors.textPrimary }]}>Filters</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Ionicons name="close-circle" size={28} color={colors.textSecondary} />
          </Pressable>
        </View>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={16} color={colors.textTertiary} />
          <TextInput
            value={query}
            onChangeText={onQueryChange}
            placeholder="Search filters"
            placeholderTextColor={colors.textTertiary}
            style={styles.searchInput}
            autoCorrect={false}
          />
        </View>

        <View style={styles.tabRow}>
          {(['all', 'favorites'] as Tab[]).map((t) => (
            <Pressable
              key={t}
              onPress={() => {
                haptic.selection();
                setTab(t);
              }}
              style={[styles.tabChip, tab === t && styles.tabChipActive]}
            >
              <Text style={[type.caption, { color: tab === t ? colors.white : colors.textSecondary }]}>
                {t === 'all' ? 'All Filters' : `Favorites (${favoriteFilters.length})`}
              </Text>
            </Pressable>
          ))}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryRow}
        >
          <Pressable
            onPress={() => setCategory(null)}
            style={[styles.categoryChip, !category && styles.categoryChipActive]}
          >
            <Text style={[type.micro, { color: !category ? colors.white : colors.textTertiary }]}>ALL</Text>
          </Pressable>
          {FILTER_CATEGORIES.map((c) => (
            <Pressable
              key={c}
              onPress={() => setCategory(c)}
              style={[styles.categoryChip, category === c && styles.categoryChipActive]}
            >
              <Text
                style={[type.micro, { color: category === c ? colors.white : colors.textTertiary }]}
              >
                {c.toUpperCase()}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <ScrollView contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
          {grouped.length === 0 && (
            <Text style={[type.body, { color: colors.textTertiary, marginTop: spacing.xl }]}>
              No filters found.
            </Text>
          )}
          {grouped.map(([cat, items]) => (
            <View key={cat} style={{ marginBottom: spacing.lg, width: '100%' }}>
              <Text style={[type.caption, { color: colors.textTertiary, marginBottom: spacing.sm }]}>
                {cat}
              </Text>
              <View style={styles.gridRow}>
                {items.map((f) => (
                  <Pressable
                    key={f.id}
                    onLongPress={() => {
                      haptic.medium();
                      onToggleFavorite(f.id);
                    }}
                    style={{ marginRight: spacing.md, marginBottom: spacing.md }}
                  >
                    <FilterThumbnail
                      filter={f}
                      size={72}
                      selected={f.id === activeId}
                      favorite={isFavorite(f.id)}
                      onPress={() => {
                        onSelect(f);
                        onClose();
                      }}
                    />
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlayDim,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '78%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: 'hidden',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.bg1,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.lineStrong,
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg2,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    height: 40,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 15,
  },
  tabRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  tabChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.bg2,
  },
  tabChipActive: {
    backgroundColor: colors.bg3,
  },
  categoryRow: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  categoryChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
  },
  categoryChipActive: {
    borderColor: colors.white,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  grid: {
    paddingBottom: spacing.xxxl,
  },
  gridRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
