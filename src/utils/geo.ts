const EARTH_RADIUS_METERS = 6_371_000;

export const HISTORY_MIN_DISTANCE_METERS = 100;

export interface LocationFixSample {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  speed: number | null; // m/s dari sensor GPS
  updatedAt: number;
}

export type LocationEvaluation =
  | {
      action: 'ignore';
      distanceMeters: number;
      speedKmh: number;
    }
  | {
      action: 'heartbeat_only';
      distanceMeters: number;
      speedKmh: number;
    }
  | {
      action: 'accept';
      distanceMeters: number;
      speedKmh: number;
    };

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Menghitung jarak garis lurus antar dua koordinat (meter) dengan rumus Haversine.
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Menyaring noise/drift GPS saat diam dan lonjakan koordinat tidak wajar.
 */
export function evaluateLocationUpdate(
  prev: LocationFixSample | null,
  next: LocationFixSample
): LocationEvaluation {
  const rawSpeedMs =
    next.speed !== null && Number.isFinite(next.speed) && next.speed >= 0
      ? next.speed
      : null;

  if (!prev) {
    const initialSpeedKmh =
      rawSpeedMs !== null ? Math.round(rawSpeedMs * 3.6 * 10) / 10 : 0;
    return {
      action: 'accept',
      distanceMeters: 0,
      speedKmh: initialSpeedKmh,
    };
  }

  const distanceMeters = calculateDistanceMeters(
    prev.latitude,
    prev.longitude,
    next.latitude,
    next.longitude
  );
  const dtSec = Math.max(1, (next.updatedAt - prev.updatedAt) / 1000);

  // Tolak bacaan dengan akurasi sangat buruk bila fix sebelumnya masih segar & lebih akurat
  if (
    next.accuracy !== null &&
    next.accuracy > 55 &&
    next.updatedAt - prev.updatedAt < 180_000 &&
    (prev.accuracy === null || prev.accuracy < next.accuracy)
  ) {
    return { action: 'ignore', distanceMeters, speedKmh: 0 };
  }

  // Tolak lonjakan koordinat mendadak yang tidak masuk akal (> ~270 km/jam tanpa akurasi tinggi)
  if (
    dtSec < 20 &&
    distanceMeters / dtSec > 75 &&
    (next.accuracy === null || next.accuracy > 30)
  ) {
    return { action: 'ignore', distanceMeters, speedKmh: 0 };
  }

  // Tahan posisi agar tidak loncat-loncat saat diam di dalam ruangan
  const jitterRadius = Math.min(
    60,
    Math.max(25, (next.accuracy ?? 20) * 1.15)
  );
  if (distanceMeters < jitterRadius && (rawSpeedMs === null || rawSpeedMs < 0.8)) {
    return { action: 'heartbeat_only', distanceMeters, speedKmh: 0 };
  }

  const speedMs = rawSpeedMs !== null ? rawSpeedMs : distanceMeters / dtSec;
  const speedKmh = Math.round(speedMs * 3.6 * 10) / 10;

  return {
    action: 'accept',
    distanceMeters,
    speedKmh,
  };
}

/**
 * Memformat jarak meter ke teks ramah pengguna dalam Bahasa Indonesia.
 */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) {
    return '-';
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  const km = meters / 1000;
  return `${km.toFixed(1).replace('.', ',')} km`;
}

/**
 * Memformat kecepatan dalam km/jam menjadi teks status gerak.
 */
export function formatSpeedKmh(speedKmh: number | null | undefined): string {
  if (speedKmh === null || speedKmh === undefined || !Number.isFinite(speedKmh)) {
    return 'Sedang diam';
  }
  if (speedKmh < 2) {
    return 'Sedang diam';
  }
  return `${Math.round(speedKmh)} km/jam`;
}

/**
 * Memformat timestamp epoch (ms) ke waktu relatif Bahasa Indonesia.
 */
export function formatRelativeTime(
  timestampMs: number | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) {
    return 'Belum ada data';
  }
  const diffSeconds = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSeconds < 45) {
    return 'Baru saja';
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes} menit lalu`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} jam lalu`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} hari lalu`;
}
