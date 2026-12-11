import * as Location from 'expo-location';

const areaCache = new Map<string, string | null>();
const PLUS_CODE_REGEX = /^[0-9A-Z]{4,}\+[0-9A-Z]{2,}$/i;

function normalizePlacePart(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (PLUS_CODE_REGEX.test(trimmed)) return null;
  if (/^\d+$/.test(trimmed)) return null;
  if (trimmed.toLowerCase() === 'unnamed road') return null;
  return trimmed;
}

/**
 * Mengubah koordinat GPS menjadi label jalan/kelurahan/kota singkat
 * menggunakan layanan geocoder bawaan perangkat dengan cache grid ~110 meter.
 */
export async function reverseGeocodeArea(
  latitude: number,
  longitude: number
): Promise<string | null> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  const cacheKey = `${latitude.toFixed(3)},${longitude.toFixed(3)}`;
  if (areaCache.has(cacheKey)) {
    return areaCache.get(cacheKey) ?? null;
  }

  try {
    const results = await Location.reverseGeocodeAsync({ latitude, longitude });
    const first = results[0];
    if (!first) {
      areaCache.set(cacheKey, null);
      return null;
    }

    const candidates = [
      normalizePlacePart(first.street || first.name),
      normalizePlacePart(first.district || first.subregion),
      normalizePlacePart(first.city || first.region),
    ];

    const uniqueParts: string[] = [];
    for (const part of candidates) {
      if (!part) continue;
      const alreadyIncluded = uniqueParts.some(
        (existing) => existing.toLowerCase() === part.toLowerCase()
      );
      if (!alreadyIncluded) {
        uniqueParts.push(part);
      }
      if (uniqueParts.length >= 2) {
        break;
      }
    }

    const label = uniqueParts.length > 0 ? uniqueParts.join(', ') : null;
    areaCache.set(cacheKey, label);
    return label;
  } catch {
    return null;
  }
}
