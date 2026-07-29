export const STORAGE_KEYS = {
  PHOTOS: '@filtercam/photos',
  SETTINGS: '@filtercam/settings',
  FAVORITE_FILTERS: '@filtercam/favorite_filters',
  RECENT_FILTERS: '@filtercam/recent_filters',
};

export const PHOTOS_DIRECTORY = 'filtercam-photos';

export const QUALITY_TO_COMPRESSION: Record<string, number> = {
  low: 0.4,
  medium: 0.65,
  high: 0.85,
  max: 1,
};
