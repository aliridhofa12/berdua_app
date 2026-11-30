import { LocationHistoryPoint } from '../types';
import { calculateDistanceMeters } from './geo';

export const TRIP_GAP_MS = 15 * 60 * 1000; // 15 menit jeda diam = trip baru

export interface TravelTrip {
  id: string;
  startedAt: number;
  endedAt: number;
  durationMinutes: number;
  distanceMeters: number;
  maxSpeedKmh: number;
  points: LocationHistoryPoint[]; // Urutan kronologis (lama -> baru)
}

/**
 * Mengelompokkan titik riwayat perjalanan menjadi trip terpisah berdasarkan jeda waktu (> 15 menit).
 * Mengembalikan daftar trip terbaru lebih dulu (newest-first), dengan titik di tiap trip urut kronologis.
 */
export function segmentLocationHistoryIntoTrips(
  points: LocationHistoryPoint[],
  gapMs: number = TRIP_GAP_MS
): TravelTrip[] {
  if (!points || points.length === 0) {
    return [];
  }

  const chronological = [...points].sort(
    (a, b) => a.recordedAt - b.recordedAt
  );

  const groups: LocationHistoryPoint[][] = [];
  let currentGroup: LocationHistoryPoint[] = [chronological[0]];

  for (let i = 1; i < chronological.length; i += 1) {
    const prev = chronological[i - 1];
    const curr = chronological[i];
    if (curr.recordedAt - prev.recordedAt > gapMs) {
      groups.push(currentGroup);
      currentGroup = [curr];
    } else {
      currentGroup.push(curr);
    }
  }
  groups.push(currentGroup);

  const trips: TravelTrip[] = groups.map((group) => {
    const first = group[0];
    const last = group[group.length - 1];
    let distanceMeters = 0;
    let maxSpeedKmh = first.speedKmh || 0;

    for (let i = 1; i < group.length; i += 1) {
      const prev = group[i - 1];
      const curr = group[i];
      distanceMeters += calculateDistanceMeters(
        prev.latitude,
        prev.longitude,
        curr.latitude,
        curr.longitude
      );
      if ((curr.speedKmh || 0) > maxSpeedKmh) {
        maxSpeedKmh = curr.speedKmh || 0;
      }
    }

    const durationMinutes = Math.max(
      0,
      Math.round((last.recordedAt - first.recordedAt) / 60_000)
    );

    return {
      id: `${first.id}_${last.recordedAt}`,
      startedAt: first.recordedAt,
      endedAt: last.recordedAt,
      durationMinutes,
      distanceMeters: Math.round(distanceMeters),
      maxSpeedKmh,
      points: group,
    };
  });

  return trips.sort((a, b) => b.startedAt - a.startedAt);
}

/**
 * Menyederhanakan jumlah titik waypoint sambil selalu menjaga titik awal dan akhir.
 */
export function downsampleWaypoints<T>(
  points: T[],
  maxCount: number = 25
): T[] {
  if (points.length <= maxCount || maxCount < 2) {
    return points;
  }

  const sampled: T[] = [points[0]];
  const step = (points.length - 1) / (maxCount - 1);

  for (let i = 1; i < maxCount - 1; i += 1) {
    const index = Math.round(i * step);
    sampled.push(points[index]);
  }

  sampled.push(points[points.length - 1]);
  return sampled;
}

export function formatDurationMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 1) {
    return '< 1 mnt';
  }
  if (minutes < 60) {
    return `${Math.round(minutes)} mnt`;
  }
  const hours = Math.floor(minutes / 60);
  const rem = Math.round(minutes % 60);
  if (rem === 0) {
    return `${hours} jam`;
  }
  return `${hours} jam ${rem} mnt`;
}
