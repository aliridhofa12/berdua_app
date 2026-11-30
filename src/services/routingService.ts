import { calculateDistanceMeters } from '../utils/geo';
import { downsampleWaypoints } from '../utils/trips';

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface RoutedPathResult {
  coordinates: LatLng[];
  distanceMeters: number;
  durationSeconds: number;
  isRoadSnapped: boolean;
}

interface OsrmResponse {
  code?: string;
  routes?: {
    distance?: number;
    duration?: number;
    geometry?: {
      coordinates?: [number, number][];
    };
  }[];
}

function deduplicateAdjacent(points: LatLng[]): LatLng[] {
  if (points.length <= 1) return points;
  const out: LatLng[] = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const prev = out[out.length - 1];
    const curr = points[i];
    if (
      Math.abs(prev.latitude - curr.latitude) > 1e-6 ||
      Math.abs(prev.longitude - curr.longitude) > 1e-6
    ) {
      out.push(curr);
    }
  }
  return out;
}

function buildFallbackResult(points: LatLng[]): RoutedPathResult {
  let distanceMeters = 0;
  for (let i = 1; i < points.length; i += 1) {
    distanceMeters += calculateDistanceMeters(
      points[i - 1].latitude,
      points[i - 1].longitude,
      points[i].latitude,
      points[i].longitude
    );
  }
  return {
    coordinates: points.map((p) => ({
      latitude: p.latitude,
      longitude: p.longitude,
    })),
    distanceMeters: Math.round(distanceMeters),
    durationSeconds: 0,
    isRoadSnapped: false,
  };
}

/**
 * Mengambil jalur jalan raya nyata dari server OSRM gratis (OpenStreetMap).
 * Jika server sibuk atau offline (> 8 detik), otomatis fallback ke garis GPS langsung.
 */
export async function fetchRoadRoute(
  rawWaypoints: LatLng[]
): Promise<RoutedPathResult> {
  const cleanPoints = deduplicateAdjacent(rawWaypoints);
  if (cleanPoints.length < 2) {
    return buildFallbackResult(cleanPoints);
  }

  const sampled = downsampleWaypoints(cleanPoints, 25);
  const coordString = sampled
    .map((p) => `${p.longitude.toFixed(6)},${p.latitude.toFixed(6)}`)
    .join(';');

  const url = `https://router.project-osrm.org/route/v1/driving/${coordString}?overview=full&geometries=geojson`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });

    if (!response.ok) {
      return buildFallbackResult(cleanPoints);
    }

    const data = (await response.json()) as OsrmResponse;
    const route = data.routes?.[0];
    const geoCoords = route?.geometry?.coordinates;

    if (
      data.code !== 'Ok' ||
      !route ||
      !Array.isArray(geoCoords) ||
      geoCoords.length < 2
    ) {
      return buildFallbackResult(cleanPoints);
    }

    const coordinates: LatLng[] = geoCoords.map(([lon, lat]) => ({
      latitude: lat,
      longitude: lon,
    }));

    return {
      coordinates,
      distanceMeters: Math.round(route.distance ?? 0),
      durationSeconds: Math.round(route.duration ?? 0),
      isRoadSnapped: true,
    };
  } catch {
    return buildFallbackResult(cleanPoints);
  } finally {
    clearTimeout(timer);
  }
}
