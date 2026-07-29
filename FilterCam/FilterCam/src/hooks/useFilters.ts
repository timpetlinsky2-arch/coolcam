import { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FILTERS } from '@/constants/filters';
import { STORAGE_KEYS } from '@/constants/storage';
import { FilterDefinition } from '@/types';

export function useFilters() {
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const [favRaw, recentRaw] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.FAVORITE_FILTERS),
          AsyncStorage.getItem(STORAGE_KEYS.RECENT_FILTERS),
        ]);
        if (favRaw) setFavoriteIds(JSON.parse(favRaw));
        if (recentRaw) setRecentIds(JSON.parse(recentRaw));
      } catch (e) {
        console.warn('Failed to load filter prefs', e);
      }
    })();
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    setFavoriteIds((prev) => {
      const next = prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id];
      AsyncStorage.setItem(STORAGE_KEYS.FAVORITE_FILTERS, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const markUsed = useCallback((id: string) => {
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((f) => f !== id)].slice(0, 12);
      AsyncStorage.setItem(STORAGE_KEYS.RECENT_FILTERS, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const isFavorite = useCallback((id: string) => favoriteIds.includes(id), [favoriteIds]);

  const searchResults = useMemo<FilterDefinition[]>(() => {
    if (!query.trim()) return FILTERS;
    const q = query.trim().toLowerCase();
    return FILTERS.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
    );
  }, [query]);

  const favoriteFilters = useMemo(
    () => FILTERS.filter((f) => favoriteIds.includes(f.id)),
    [favoriteIds]
  );

  const recentFilters = useMemo(
    () => recentIds.map((id) => FILTERS.find((f) => f.id === id)).filter(Boolean) as FilterDefinition[],
    [recentIds]
  );

  return {
    allFilters: FILTERS,
    searchResults,
    favoriteFilters,
    recentFilters,
    isFavorite,
    toggleFavorite,
    markUsed,
    query,
    setQuery,
  };
}
