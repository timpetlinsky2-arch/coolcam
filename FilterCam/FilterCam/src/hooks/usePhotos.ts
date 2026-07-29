import { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import { PhotoMetadata } from '@/types';
import { STORAGE_KEYS } from '@/constants/storage';

export type PhotoSort = 'newest' | 'oldest' | 'filter';

export function usePhotos() {
  const [photos, setPhotos] = useState<PhotoMetadata[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [filterFilter, setFilterFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<PhotoSort>('newest');

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEYS.PHOTOS);
        if (raw && mounted) {
          const parsed: PhotoMetadata[] = JSON.parse(raw);
          // Filter out entries whose underlying file no longer exists.
          const existing: PhotoMetadata[] = [];
          for (const p of parsed) {
            const info = await FileSystem.getInfoAsync(p.uri);
            if (info.exists) existing.push(p);
          }
          setPhotos(existing);
        }
      } catch (e) {
        console.warn('Failed to load photos', e);
      } finally {
        if (mounted) setLoaded(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persist = useCallback(async (next: PhotoMetadata[]) => {
    setPhotos(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.PHOTOS, JSON.stringify(next));
    } catch (e) {
      console.warn('Failed to persist photos', e);
    }
  }, []);

  const addPhoto = useCallback(
    (photo: PhotoMetadata) => {
      persist([photo, ...photos]);
    },
    [photos, persist]
  );

  const deletePhoto = useCallback(
    async (id: string) => {
      const target = photos.find((p) => p.id === id);
      if (target) {
        try {
          await FileSystem.deleteAsync(target.uri, { idempotent: true });
        } catch (e) {
          console.warn('Failed to delete file', e);
        }
      }
      persist(photos.filter((p) => p.id !== id));
    },
    [photos, persist]
  );

  const toggleFavorite = useCallback(
    (id: string) => {
      persist(photos.map((p) => (p.id === id ? { ...p, favorite: !p.favorite } : p)));
    },
    [photos, persist]
  );

  const visiblePhotos = useMemo(() => {
    let list = [...photos];
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter(
        (p) => p.filterName.toLowerCase().includes(q) || p.filename.toLowerCase().includes(q)
      );
    }
    if (filterFilter) {
      list = list.filter((p) => p.filterId === filterFilter);
    }
    switch (sort) {
      case 'oldest':
        list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        break;
      case 'filter':
        list.sort((a, b) => a.filterName.localeCompare(b.filterName));
        break;
      case 'newest':
      default:
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        break;
    }
    return list;
  }, [photos, query, filterFilter, sort]);

  return {
    photos,
    visiblePhotos,
    loaded,
    addPhoto,
    deletePhoto,
    toggleFavorite,
    query,
    setQuery,
    filterFilter,
    setFilterFilter,
    sort,
    setSort,
  };
}
