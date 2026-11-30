import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { createUniqueChannelName, supabase } from '../config/supabase';
import { LocationHistoryPoint, PartnerLocation } from '../types';
import {
  HISTORY_MIN_DISTANCE_METERS,
  LocationFixSample,
  calculateDistanceMeters,
  evaluateLocationUpdate,
} from '../utils/geo';

export const BACKGROUND_LOCATION_TASK = 'BERDUA_BACKGROUND_LOCATION_TASK';

const BG_UID_KEY = '@berdua/bg_uid';
const BG_COUPLE_ID_KEY = '@berdua/bg_coupleId';
const BG_SHARING_KEY = '@berdua/bg_sharing';
const LAST_ACCEPTED_LOC_KEY = '@berdua/last_accepted_loc';
const LAST_HISTORY_LOC_KEY = '@berdua/last_history_loc';

interface BackgroundTaskLocationData {
  locations?: Location.LocationObject[];
}

interface LocationRow {
  couple_id: string;
  uid: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  battery_level: number | null;
  is_charging: boolean;
  is_sharing: boolean;
  updated_at: number;
}

interface LocationHistoryRow {
  id: string;
  couple_id: string;
  uid: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  speed_kmh: number;
  distance_meters: number;
  recorded_at: number;
}

function mapLocationRow(row: LocationRow): PartnerLocation {
  return {
    uid: row.uid,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    accuracy: row.accuracy ?? null,
    speed: row.speed !== null && row.speed !== undefined ? Number(row.speed) : null,
    heading: row.heading ?? null,
    batteryLevel: row.battery_level ?? null,
    isCharging: Boolean(row.is_charging),
    isSharing: Boolean(row.is_sharing),
    updatedAt: Number(row.updated_at),
  };
}

function mapHistoryRow(row: LocationHistoryRow): LocationHistoryPoint {
  return {
    id: row.id,
    uid: row.uid,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    accuracy: row.accuracy ?? null,
    speedKmh: Number(row.speed_kmh ?? 0),
    distanceMeters: Number(row.distance_meters ?? 0),
    recordedAt: Number(row.recorded_at),
  };
}

async function readStoredSample(key: string): Promise<LocationFixSample | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocationFixSample>;
    if (
      typeof parsed.latitude !== 'number' ||
      typeof parsed.longitude !== 'number' ||
      typeof parsed.updatedAt !== 'number'
    ) {
      return null;
    }
    return {
      latitude: parsed.latitude,
      longitude: parsed.longitude,
      accuracy: typeof parsed.accuracy === 'number' ? parsed.accuracy : null,
      speed: typeof parsed.speed === 'number' ? parsed.speed : null,
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return null;
  }
}

async function getBatteryInfo(): Promise<{
  batteryLevel: number | null;
  isCharging: boolean;
}> {
  try {
    const [level, state] = await Promise.all([
      Battery.getBatteryLevelAsync(),
      Battery.getBatteryStateAsync(),
    ]);
    const batteryLevel =
      typeof level === 'number' && level >= 0 ? Math.round(level * 100) : null;
    const isCharging =
      state === Battery.BatteryState.CHARGING ||
      state === Battery.BatteryState.FULL;
    return { batteryLevel, isCharging };
  } catch {
    return { batteryLevel: null, isCharging: false };
  }
}

export async function publishLocation(
  coupleId: string,
  uid: string,
  coords: {
    latitude: number;
    longitude: number;
    accuracy?: number | null;
    speed?: number | null;
    heading?: number | null;
  },
  options?: { force?: boolean }
): Promise<{ latitude: number; longitude: number; speedKmh: number } | null> {
  const now = Date.now();
  const prev = await readStoredSample(LAST_ACCEPTED_LOC_KEY);
  const nextSample: LocationFixSample = {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: coords.accuracy ?? null,
    speed: coords.speed ?? null,
    updatedAt: now,
  };

  const evaluation = evaluateLocationUpdate(prev, nextSample);
  if (evaluation.action === 'ignore' && !options?.force) {
    return null;
  }

  const { batteryLevel, isCharging } = await getBatteryInfo();

  // Jika hanya heartbeat (user diam / drift GPS), pertahankan koordinat lama agar marker tidak loncat
  const isHeartbeat = evaluation.action === 'heartbeat_only' && !options?.force && prev !== null;
  const latToSave = isHeartbeat && prev ? prev.latitude : coords.latitude;
  const lonToSave = isHeartbeat && prev ? prev.longitude : coords.longitude;
  const speedKmhToSave = isHeartbeat ? 0 : evaluation.speedKmh;

  const { error } = await supabase.from('locations').upsert(
    {
      couple_id: coupleId,
      uid,
      latitude: latToSave,
      longitude: lonToSave,
      accuracy: coords.accuracy ?? null,
      speed: speedKmhToSave,
      heading: coords.heading ?? null,
      battery_level: batteryLevel,
      is_charging: isCharging,
      is_sharing: true,
      updated_at: now,
    },
    { onConflict: 'couple_id,uid' }
  );

  if (error) {
    throw error;
  }

  if (!isHeartbeat) {
    await AsyncStorage.setItem(LAST_ACCEPTED_LOC_KEY, JSON.stringify(nextSample)).catch(
      () => {}
    );

    const lastHistory = await readStoredSample(LAST_HISTORY_LOC_KEY);
    const movedSinceHistory = lastHistory
      ? calculateDistanceMeters(
          lastHistory.latitude,
          lastHistory.longitude,
          latToSave,
          lonToSave
        )
      : 0;

    if (!lastHistory || movedSinceHistory >= HISTORY_MIN_DISTANCE_METERS) {
      const { error: historyErr } = await supabase.from('location_history').insert({
        couple_id: coupleId,
        uid,
        latitude: latToSave,
        longitude: lonToSave,
        accuracy: coords.accuracy ?? null,
        speed_kmh: speedKmhToSave,
        distance_meters: Math.round(movedSinceHistory),
        recorded_at: now,
      });

      if (!historyErr) {
        await AsyncStorage.setItem(
          LAST_HISTORY_LOC_KEY,
          JSON.stringify({
            ...nextSample,
            latitude: latToSave,
            longitude: lonToSave,
          })
        ).catch(() => {});
      }
    }
  }

  return { latitude: latToSave, longitude: lonToSave, speedKmh: speedKmhToSave };
}

// Didaftarkan pada top-level modul agar selalu siap saat app berjalan di background.
try {
  TaskManager.defineTask<BackgroundTaskLocationData>(
    BACKGROUND_LOCATION_TASK,
    async ({ data, error }) => {
      if (error || !data?.locations?.length) {
        return;
      }
      try {
        const [uid, coupleId, sharing] = await Promise.all([
          AsyncStorage.getItem(BG_UID_KEY),
          AsyncStorage.getItem(BG_COUPLE_ID_KEY),
          AsyncStorage.getItem(BG_SHARING_KEY),
        ]);

        if (!uid || !coupleId || sharing === 'false') {
          return;
        }

        const latest = data.locations[data.locations.length - 1];
        await publishLocation(coupleId, uid, {
          latitude: latest.coords.latitude,
          longitude: latest.coords.longitude,
          accuracy: latest.coords.accuracy,
          speed: latest.coords.speed,
          heading: latest.coords.heading,
        });
      } catch {
        // Hindari crash di background worker jika jaringan sementara terputus
      }
    }
  );
} catch {
  // Abaikan jika TaskManager belum siap saat startup
}

export async function saveBackgroundTrackingContext(
  uid: string,
  coupleId: string,
  sharingEnabled: boolean
): Promise<void> {
  await AsyncStorage.multiSet([
    [BG_UID_KEY, uid],
    [BG_COUPLE_ID_KEY, coupleId],
    [BG_SHARING_KEY, sharingEnabled ? 'true' : 'false'],
  ]);
}

export async function clearBackgroundTrackingContext(): Promise<void> {
  await AsyncStorage.multiRemove([
    BG_UID_KEY,
    BG_COUPLE_ID_KEY,
    BG_SHARING_KEY,
    LAST_ACCEPTED_LOC_KEY,
    LAST_HISTORY_LOC_KEY,
  ]);
}

export function subscribeToCoupleLocations(
  coupleId: string,
  onChange: (locations: Record<string, PartnerLocation>) => void
): () => void {
  let active = true;

  const fetchLatest = async () => {
    const { data, error } = await supabase
      .from('locations')
      .select('*')
      .eq('couple_id', coupleId);

    if (!active) return;
    if (error || !data) {
      onChange({});
      return;
    }
    const map: Record<string, PartnerLocation> = {};
    (data as LocationRow[]).forEach((row) => {
      map[row.uid] = mapLocationRow(row);
    });
    onChange(map);
  };

  fetchLatest();

  const channel = supabase
    .channel(createUniqueChannelName(`locations-${coupleId}`))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'locations',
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

export async function fetchLocationHistory(
  coupleId: string,
  targetUid: string,
  daysBack: number = 7
): Promise<LocationHistoryPoint[]> {
  const cutoff = Date.now() - daysBack * 24 * 60 * 60 * 1000;
  const { data, error } = await supabase
    .from('location_history')
    .select('*')
    .eq('couple_id', coupleId)
    .eq('uid', targetUid)
    .gte('recorded_at', cutoff)
    .order('recorded_at', { ascending: false })
    .limit(200);

  if (error || !data) {
    throw error ?? new Error('Gagal memuat riwayat perjalanan.');
  }

  return (data as LocationHistoryRow[]).map(mapHistoryRow);
}

export async function refreshCurrentLocationOnce(
  coupleId: string,
  uid: string
): Promise<PartnerLocation | null> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted') {
    throw new Error('Izin lokasi belum diberikan.');
  }

  const current = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.High,
  });

  const saved = await publishLocation(
    coupleId,
    uid,
    {
      latitude: current.coords.latitude,
      longitude: current.coords.longitude,
      accuracy: current.coords.accuracy,
      speed: current.coords.speed,
      heading: current.coords.heading,
    },
    { force: true }
  );

  const { batteryLevel, isCharging } = await getBatteryInfo();
  return {
    uid,
    latitude: saved?.latitude ?? current.coords.latitude,
    longitude: saved?.longitude ?? current.coords.longitude,
    accuracy: current.coords.accuracy ?? null,
    speed: saved?.speedKmh ?? 0,
    heading: current.coords.heading ?? null,
    batteryLevel,
    isCharging,
    isSharing: true,
    updatedAt: Date.now(),
  };
}

export async function startForegroundTracking(
  coupleId: string,
  uid: string
): Promise<Location.LocationSubscription | null> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    return null;
  }

  try {
    const initial = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    await publishLocation(coupleId, uid, {
      latitude: initial.coords.latitude,
      longitude: initial.coords.longitude,
      accuracy: initial.coords.accuracy,
      speed: initial.coords.speed,
      heading: initial.coords.heading,
    });
  } catch {
    // Tetap lanjutkan watchPositionAsync meski initial fix gagal
  }

  return Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.High,
      timeInterval: 10000,
      distanceInterval: 10,
    },
    async (location) => {
      try {
        await publishLocation(coupleId, uid, {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          accuracy: location.coords.accuracy,
          speed: location.coords.speed,
          heading: location.coords.heading,
        });
      } catch {
        // Abaikan error sementara saat offline
      }
    }
  );
}

export async function startBackgroundTracking(
  coupleId: string,
  uid: string
): Promise<{ ok: boolean; reason?: string }> {
  try {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (fg.status !== 'granted') {
      return { ok: false, reason: 'Izin lokasi utama belum diberikan.' };
    }

    const bg = await Location.requestBackgroundPermissionsAsync();
    if (bg.status !== 'granted') {
      return {
        ok: false,
        reason:
          'Izin lokasi "Selalu Izinkan" belum diberikan di pengaturan Android.',
      };
    }

    await saveBackgroundTrackingContext(uid, coupleId, true);

    const alreadyStarted = await Location.hasStartedLocationUpdatesAsync(
      BACKGROUND_LOCATION_TASK
    );
    if (!alreadyStarted) {
      await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: 30000,
        distanceInterval: 25,
        deferredUpdatesInterval: 30000,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: 'Berdua aktif berbagi lokasi',
          notificationBody:
            'Pasanganmu dapat melihat lokasi terkinimu secara aman.',
          notificationColor: '#E85D75',
        },
      });
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      reason:
        'Tracking lokasi di background penuh membutuhkan Development Build atau APK Android (tidak didukung di Expo Go).',
    };
  }
}

export async function stopBackgroundTracking(): Promise<void> {
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(
      BACKGROUND_LOCATION_TASK
    );
    if (started) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }
  } catch {
    // Abaikan jika TaskManager belum aktif di Expo Go
  }
}

export async function isBackgroundTrackingActive(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(
      BACKGROUND_LOCATION_TASK
    );
  } catch {
    return false;
  }
}

export async function setLocationSharingEnabled(
  uid: string,
  coupleId: string,
  enabled: boolean
): Promise<void> {
  await saveBackgroundTrackingContext(uid, coupleId, enabled);

  const now = Date.now();
  await supabase
    .from('profiles')
    .update({
      location_sharing_enabled: enabled,
      updated_at: now,
    })
    .eq('uid', uid);

  const { data: updated } = await supabase
    .from('locations')
    .update({
      is_sharing: enabled,
      updated_at: now,
    })
    .eq('couple_id', coupleId)
    .eq('uid', uid)
    .select('uid');

  if (!updated || updated.length === 0) {
    await supabase.from('locations').upsert(
      {
        couple_id: coupleId,
        uid,
        is_sharing: enabled,
        updated_at: now,
      },
      { onConflict: 'couple_id,uid' }
    );
  }

  if (!enabled) {
    await stopBackgroundTracking();
  }
}
