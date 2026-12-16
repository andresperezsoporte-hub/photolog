import { GeoLocationData } from '../types/photolog';

export function getCurrentWGS84Position(timeoutMs = 8000): Promise<GeoLocationData> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({
        latitude: null,
        longitude: null,
        accuracy: null,
        altitude: null,
        timestamp: Date.now(),
        datum: 'WGS84',
        source: 'unavailable',
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
          altitude: pos.coords.altitude !== null ? Math.round(pos.coords.altitude) : null,
          timestamp: pos.timestamp || Date.now(),
          datum: 'WGS84',
          source: 'gps',
        });
      },
      () => {
        resolve({
          latitude: null,
          longitude: null,
          accuracy: null,
          altitude: null,
          timestamp: Date.now(),
          datum: 'WGS84',
          source: 'unavailable',
        });
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 15000,
      }
    );
  });
}

export function watchWGS84Position(
  onUpdate: (gps: GeoLocationData) => void
): () => void {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return () => {};
  }

  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      onUpdate({
        latitude: Number(pos.coords.latitude.toFixed(6)),
        longitude: Number(pos.coords.longitude.toFixed(6)),
        accuracy: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
        altitude: pos.coords.altitude !== null ? Math.round(pos.coords.altitude) : null,
        timestamp: pos.timestamp || Date.now(),
        datum: 'WGS84',
        source: 'gps',
      });
    },
    () => {
      onUpdate({
        latitude: null,
        longitude: null,
        accuracy: null,
        altitude: null,
        timestamp: Date.now(),
        datum: 'WGS84',
        source: 'unavailable',
      });
    },
    {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 10000,
    }
  );

  return () => navigator.geolocation.clearWatch(watchId);
}

export function formatWGS84Coords(gps: GeoLocationData): string {
  if (gps.latitude === null || gps.longitude === null) {
    return 'Coord.: Sin señal GPS';
  }
  const latStr = gps.latitude.toFixed(6);
  const lonStr = gps.longitude.toFixed(6);
  return `Coord.: ${latStr}, ${lonStr}`;
}

export function formatWGS84Short(gps: GeoLocationData): string {
  if (gps.latitude === null || gps.longitude === null) {
    return 'GPS no disponible';
  }
  return `${gps.latitude.toFixed(6)}, ${gps.longitude.toFixed(6)} (WGS84)`;
}

export function formatDateTimeEs(timestamp: number): string {
  const d = new Date(timestamp);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${mins}`;
}

export function formatExifDateTime(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  const secs = String(d.getSeconds()).padStart(2, '0');
  return `${year}:${month}:${day} ${hours}:${mins}:${secs}`;
}

let lastGeoLookup: { lat: number; lon: number; address: string } | null = null;

function approxDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * 111320;
  const dLon = (lon2 - lon1) * 111320 * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
}

export async function reverseGeocodeAddress(
  latitude: number | null,
  longitude: number | null,
  timeoutMs = 3000
): Promise<string | undefined> {
  if (latitude === null || longitude === null) return undefined;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return undefined;
  }

  if (
    lastGeoLookup &&
    approxDistanceMeters(lastGeoLookup.lat, lastGeoLookup.lon, latitude, longitude) < 35
  ) {
    return lastGeoLookup.address;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      latitude
    )}&lon=${encodeURIComponent(longitude)}&accept-language=es&addressdetails=1`;

    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return undefined;

    const data = (await res.json()) as {
      address?: Record<string, string | undefined>;
    };
    const addr = data.address;
    if (!addr) return undefined;

    const road =
      addr.road ||
      addr.pedestrian ||
      addr.footway ||
      addr.path ||
      addr.cycleway ||
      addr.highway ||
      addr.hamlet ||
      '';
    const roadFull = road
      ? addr.house_number
        ? `${road} ${addr.house_number}`
        : road
      : '';

    const zone =
      addr.suburb ||
      addr.neighbourhood ||
      addr.quarter ||
      addr.city_district ||
      addr.village ||
      addr.town ||
      addr.city ||
      addr.municipality ||
      '';

    const department =
      addr.county || addr.state_district || addr.state || '';

    const uniqueParts: string[] = [];
    for (const part of [roadFull, zone, department]) {
      const cleaned = part.trim();
      if (
        cleaned &&
        !uniqueParts.some((p) => p.toLowerCase() === cleaned.toLowerCase())
      ) {
        uniqueParts.push(cleaned);
      }
    }

    const formatted = uniqueParts.join(' · ');
    if (!formatted) return undefined;

    lastGeoLookup = { lat: latitude, lon: longitude, address: formatted };
    return formatted;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
