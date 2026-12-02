import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState } from 'react-native';
import {
  createUniqueChannelName,
  ensureFreshSupabaseSession,
  supabase,
} from '../config/supabase';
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
const BG_DESIRED_KEY = '@berdua/bg_desired';
const BG_CONFIG_VERSION_KEY = '@berdua/bg_config_version';
const BG_CONFIG_VERSION = '2';
const LAST_ACCEPTED_LOC_KEY = '@berdua/last_accepted_loc';
const LAST_HISTORY_LOC_KEY = '@berdua/last_history_loc';
const LAST_HEARTBEAT_SENT_KEY = '@berdua/last_heartbeat_sent_at';
const HEARTBEAT_INTERVAL_MS = 120_000;

function isAuthOrJwtError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  const code = String(error.code ?? '').toUpperCase();
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === 'PGRST301' ||
    code === '42501' ||
    code === '401' ||
    msg.includes('jwt') ||
    msg.includes('expired') ||
    msg.includes('invalid claim') ||
    msg.includes('401')
  );
}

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
  options?: { force?: boolean; recordedAt?: number }
): Promise<{ latitude: number; longitude: number; speedKmh: number } | null> {
  const now =
    options?.recordedAt && Number.isFinite(options.recordedAt)
      ? options.recordedAt
      : Date.now();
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

  // Jika hanya heartbeat (user diam / drift GPS), pertahankan koordinat lama agar marker tidak loncat
  const isHeartbeat =
    evaluation.action === 'heartbeat_only' && !options?.force && prev !== null;

  if (isHeartbeat) {
    try {
      const rawLastHeartbeat = await AsyncStorage.getItem(
        LAST_HEARTBEAT_SENT_KEY
      );
      const lastHeartbeat = rawLastHeartbeat ? Number(rawLastHeartbeat) : 0;
      if (
        Number.isFinite(lastHeartbeat) &&
        lastHeartbeat > 0 &&
        now - lastHeartbeat < HEARTBEAT_INTERVAL_MS
      ) {
        return null;
      }
    } catch {
      // Lanjutkan pengiriman heartbeat bila pembacaan cache gagal
    }
  }

  await ensureFreshSupabaseSession();

  const { batteryLevel, isCharging } = await getBatteryInfo();

  const latToSave = isHeartbeat && prev ? prev.latitude : coords.latitude;
  const lonToSave = isHeartbeat && prev ? prev.longitude : coords.longitude;
  const speedKmhToSave = isHeartbeat ? 0 : evaluation.speedKmh;

  const locationPayload = {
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
  };

  let { error } = await supabase
    .from('locations')
    .upsert(locationPayload, { onConflict: 'couple_id,uid' });

  if (error && isAuthOrJwtError(error)) {
    await supabase.auth.refreshSession().catch(() => {});
    const retryRes = await supabase
      .from('locations')
      .upsert(locationPayload, { onConflict: 'couple_id,uid' });
    error = retryRes.error;
  }

  if (error) {
    throw error;
  }

  await AsyncStorage.setItem(LAST_HEARTBEAT_SENT_KEY, String(now)).catch(
    () => {}
  );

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
      const historyPayload = {
        couple_id: coupleId,
        uid,
        latitude: latToSave,
        longitude: lonToSave,
        accuracy: coords.accuracy ?? null,
        speed_kmh: speedKmhToSave,
        distance_meters: Math.round(movedSinceHistory),
        recorded_at: now,
      };

      let { error: historyErr } = await supabase
        .from('location_history')
        .insert(historyPayload);

      if (historyErr && isAuthOrJwtError(historyErr)) {
        await supabase.auth.refreshSession().catch(() => {});
        const retryHistoryRes = await supabase
          .from('location_history')
          .insert(historyPayload);
        historyErr = retryHistoryRes.error;
      }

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

        await ensureFreshSupabaseSession();

        const sortedLocations = [...data.locations].sort(
          (a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0)
        );

        for (const loc of sortedLocations) {
          await publishLocation(
            coupleId,
            uid,
            {
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              accuracy: loc.coords.accuracy,
              speed: loc.coords.speed,
              heading: loc.coords.heading,
            },
            { recordedAt: loc.timestamp || Date.now() }
          );
        }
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
    BG_DESIRED_KEY,
    BG_CONFIG_VERSION_KEY,
    LAST_ACCEPTED_LOC_KEY,
    LAST_HISTORY_LOC_KEY,
    LAST_HEARTBEAT_SENT_KEY,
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

  const appStateSub = AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      fetchLatest();
    }
  });

  const pollTimer = setInterval(() => {
    if (AppState.currentState === 'active') {
      fetchLatest();
    }
  }, 30_000);

  return () => {
    active = false;
    appStateSub.remove();
    clearInterval(pollTimer);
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
  uid: string,
  options?: { forceRestart?: boolean }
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

    const [alreadyStarted, storedVersion] = await Promise.all([
      Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK),
      AsyncStorage.getItem(BG_CONFIG_VERSION_KEY),
    ]);

    if (
      alreadyStarted &&
      (options?.forceRestart || storedVersion !== BG_CONFIG_VERSION)
    ) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }

    const activeNow = await Location.hasStartedLocationUpdatesAsync(
      BACKGROUND_LOCATION_TASK
    );
    if (!activeNow) {
      await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: 20000,
        distanceInterval: 0,
        deferredUpdatesInterval: 0,
        deferredUpdatesDistance: 0,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: 'Berdua aktif berbagi lokasi',
          notificationBody:
            'Lokasi & baterai terus diperbarui secara aman untuk pasanganmu.',
          notificationColor: '#E85D75',
          killServiceOnDestroy: false,
        },
      });
    }

    await AsyncStorage.multiSet([
      [BG_DESIRED_KEY, 'true'],
      [BG_CONFIG_VERSION_KEY, BG_CONFIG_VERSION],
    ]);

    return { ok: true };
  } catch {
    return {
      ok: false,
      reason:
        'Tracking lokasi di background penuh membutuhkan Development Build atau APK Android (tidak didukung di Expo Go).',
    };
  }
}

export async function stopBackgroundTracking(
  markDisabled: boolean = true
): Promise<void> {
  try {
    if (markDisabled) {
      await AsyncStorage.setItem(BG_DESIRED_KEY, 'false').catch(() => {});
    }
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

export async function ensureBackgroundTrackingRunning(
  coupleId: string,
  uid: string
): Promise<boolean> {
  try {
    const [desired, sharing, storedVersion] = await Promise.all([
      AsyncStorage.getItem(BG_DESIRED_KEY),
      AsyncStorage.getItem(BG_SHARING_KEY),
      AsyncStorage.getItem(BG_CONFIG_VERSION_KEY),
    ]);

    if (desired !== 'true' || sharing === 'false') {
      return await isBackgroundTrackingActive();
    }

    const [fg, bg] = await Promise.all([
      Location.getForegroundPermissionsAsync(),
      Location.getBackgroundPermissionsAsync(),
    ]);

    if (fg.status !== 'granted' || bg.status !== 'granted') {
      return false;
    }

    const active = await isBackgroundTrackingActive();
    if (!active || storedVersion !== BG_CONFIG_VERSION) {
      const res = await startBackgroundTracking(coupleId, uid, {
        forceRestart: true,
      });
      return res.ok;
    }

    return true;
  } catch {
    return false;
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
