import { formatPlantLocation, getPlaceLocation } from '../utils/plantLocation.js';

export function normalizeMapPoint([latitude, longitude]) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90) {
    throw new Error('Invalid map coordinates.');
  }
  return [latitude, ((longitude + 180) % 360 + 360) % 360 - 180];
}

export async function reverseGeocode(point, {
  signal,
  endpoint = import.meta.env?.VITE_REVERSE_GEOCODING_URL || 'https://photon.komoot.io/reverse/',
  timeoutMs = 10000,
} = {}) {
  const [latitude, longitude] = normalizeMapPoint(point);
  const url = new URL(endpoint, globalThis.location?.origin || 'http://localhost');
  url.searchParams.set('lat', String(latitude));
  url.searchParams.set('lon', String(longitude));
  url.searchParams.set('limit', '1');
  url.searchParams.set('lang', 'en');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('Location lookup failed.');
    const data = await response.json();
    if (!Array.isArray(data?.features)) throw new Error('Invalid location response.');
    for (const feature of data.features) {
      const properties = feature?.properties;
      if (!properties || typeof properties !== 'object') continue;
      const cleanProperties = Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, typeof value === 'string' ? value : '']));
      const parts = getPlaceLocation(cleanProperties);
      const location = formatPlantLocation(parts);
      if (location) return { location, complete: Boolean(parts.town && parts.district && parts.state) };
    }
    return { location: '', complete: false };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
