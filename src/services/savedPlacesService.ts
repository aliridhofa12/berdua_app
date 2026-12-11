import AsyncStorage from '@react-native-async-storage/async-storage';
import { createUniqueChannelName, supabase } from '../config/supabase';
import { SavedPlace } from '../types';
import { calculateDistanceMeters } from '../utils/geo';

export const SAVED_PLACES_CACHE_KEY = '@berdua/saved_places_cache';

interface SavedPlaceRow {
  id: string;
  couple_id: string;
  name: string;
  emoji: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  created_by: string;
  created_at: number;
}

interface SavedPlacesCachePayload {
  coupleId: string;
  places: SavedPlace[];
}

function mapSavedPlaceRow(row: SavedPlaceRow): SavedPlace {
  return {
    id: row.id,
    coupleId: row.couple_id,
    name: row.name,
    emoji: row.emoji || '🏠',
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    radiusMeters: Number(row.radius_meters || 150),
    createdBy: row.created_by,
    createdAt: Number(row.created_at),
  };
}

/**
 * Membaca cache lokal daftar tempat tersimpan agar pengecekan geofencing background
 * tetap cepat meski aplikasi sedang offline/background.
 */
export async function readCachedSavedPlaces(
  coupleId: string
): Promise<SavedPlace[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_PLACES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<SavedPlacesCachePayload>;
    if (parsed.coupleId !== coupleId || !Array.isArray(parsed.places)) {
      return [];
    }
    return parsed.places;
  } catch {
    return [];
  }
}

/**
 * Menyimpan daftar tempat tersimpan ke AsyncStorage untuk worker lokasi background.
 */
export async function writeCachedSavedPlaces(
  coupleId: string,
  places: SavedPlace[]
): Promise<void> {
  try {
    const payload: SavedPlacesCachePayload = { coupleId, places };
    await AsyncStorage.setItem(SAVED_PLACES_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Abaikan kegagalan cache lokal
  }
}

/**
 * Berlangganan daftar tempat tersimpan secara realtime per pasangan.
 */
export function subscribeToSavedPlaces(
  coupleId: string,
  onChange: (places: SavedPlace[]) => void
): () => void {
  let active = true;

  const fetchLatest = async () => {
    const { data, error } = await supabase
      .from('saved_places')
      .select('*')
      .eq('couple_id', coupleId)
      .order('created_at', { ascending: false });

    if (!active) return;
    if (error || !data) {
      onChange([]);
      return;
    }

    const mapped = (data as SavedPlaceRow[]).map(mapSavedPlaceRow);
    await writeCachedSavedPlaces(coupleId, mapped);
    onChange(mapped);
  };

  fetchLatest();

  const channel = supabase
    .channel(createUniqueChannelName(`saved-places-${coupleId}`))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'saved_places',
        filter: `couple_id=eq.${coupleId}`,
      },
      () => {
        fetchLatest();
      }
    )
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

/**
 * Menambahkan tempat tersimpan baru (Rumah, Kantor, Kampus, dll) untuk pasangan.
 */
export async function createSavedPlace(
  coupleId: string,
  payload: {
    name: string;
    emoji: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
    createdBy: string;
  }
): Promise<void> {
  const { error } = await supabase.from('saved_places').insert({
    couple_id: coupleId,
    name: payload.name.trim(),
    emoji: payload.emoji || '🏠',
    latitude: payload.latitude,
    longitude: payload.longitude,
    radius_meters: payload.radiusMeters,
    created_by: payload.createdBy,
    created_at: Date.now(),
  });

  if (error) {
    throw error;
  }
}

/**
 * Menghapus tempat tersimpan dari daftar pasangan.
 */
export async function deleteSavedPlace(
  coupleId: string,
  placeId: string
): Promise<void> {
  const { error } = await supabase
    .from('saved_places')
    .delete()
    .eq('id', placeId)
    .eq('couple_id', coupleId);

  if (error) {
    throw error;
  }
}

/**
 * Mencari tempat tersimpan terdekat yang mencakup koordinat saat ini.
 */
export function findMatchingSavedPlace(
  latitude: number,
  longitude: number,
  places: SavedPlace[]
): SavedPlace | null {
  let closestPlace: SavedPlace | null = null;
  let closestDistance = Infinity;

  for (const place of places) {
    const dist = calculateDistanceMeters(
      latitude,
      longitude,
      place.latitude,
      place.longitude
    );
    if (dist <= place.radiusMeters && dist < closestDistance) {
      closestPlace = place;
      closestDistance = dist;
    }
  }

  return closestPlace;
}
