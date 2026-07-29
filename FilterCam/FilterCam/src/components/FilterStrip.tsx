import React, { useRef } from 'react';
import { FlatList, StyleSheet, View, ViewToken } from 'react-native';
import { FilterDefinition } from '@/types';
import { FilterThumbnail } from './FilterThumbnail';

interface Props {
  filters: FilterDefinition[];
  activeId: string;
  onSelect: (filter: FilterDefinition) => void;
  isFavorite: (id: string) => boolean;
}

const ITEM_WIDTH = 72;

export function FilterStrip({ filters, activeId, onSelect, isFavorite }: Props) {
  const listRef = useRef<FlatList<FilterDefinition>>(null);

  const activeIndex = filters.findIndex((f) => f.id === activeId);

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    // Intentionally left as a no-op hook point: selection is driven by
    // explicit taps and the swipe gesture on the camera preview, not by
    // scroll position, to avoid accidental filter changes while browsing.
    void viewableItems;
  }).current;

  return (
    <View style={styles.container}>
      <FlatList
        ref={listRef}
        data={filters}
        horizontal
        keyExtractor={(item) => item.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
        snapToInterval={ITEM_WIDTH}
        decelerationRate="fast"
        initialScrollIndex={Math.max(0, activeIndex)}
        getItemLayout={(_, index) => ({ length: ITEM_WIDTH, offset: ITEM_WIDTH * index, index })}
        onViewableItemsChanged={onViewableItemsChanged}
        renderItem={({ item }) => (
          <View style={{ width: ITEM_WIDTH, alignItems: 'center' }}>
            <FilterThumbnail
              filter={item}
              size={58}
              selected={item.id === activeId}
              favorite={isFavorite(item.id)}
              onPress={() => onSelect(item)}
            />
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 96,
  },
  content: {
    paddingHorizontal: 12,
    alignItems: 'center',
  },
});
