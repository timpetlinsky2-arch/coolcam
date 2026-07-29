import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Location from 'expo-location';
import { v4 as uuidv4 } from 'uuid';
import 'react-native-get-random-values';
import { PHOTOS_DIRECTORY } from '@/constants/storage';

export async function ensurePhotosDirectory(): Promise<string> {
  const dir = `${FileSystem.documentDirectory}${PHOTOS_DIRECTORY}/`;
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

export function generateFilename(filterName: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeFilter = filterName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `filtercam-${safeFilter}-${stamp}.jpg`;
}

/** Copies a temp captured/composited file into permanent app storage. */
export async function persistCapturedPhoto(tmpUri: string, filterName: string): Promise<{
  uri: string;
  filename: string;
}> {
  const dir = await ensurePhotosDirectory();
  const filename = generateFilename(filterName);
  const destination = `${dir}${filename}`;
  await FileSystem.copyAsync({ from: tmpUri, to: destination });
  return { uri: destination, filename };
}

export async function saveToDeviceLibrary(uri: string): Promise<void> {
  const { status } = await MediaLibrary.requestPermissionsAsync();
  if (status !== 'granted') return;
  await MediaLibrary.saveToLibraryAsync(uri);
}

export async function maybeGetLocation(
  enabled: boolean
): Promise<{ latitude: number; longitude: number } | null> {
  if (!enabled) return null;
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return { latitude: position.coords.latitude, longitude: position.coords.longitude };
  } catch (e) {
    console.warn('Failed to fetch location', e);
    return null;
  }
}

export function newPhotoId(): string {
  return uuidv4();
}
