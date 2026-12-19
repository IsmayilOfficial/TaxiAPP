import { haversineMeters } from '../utils/geo.ts';

export interface ServerRouteResult {
  distanceMeters: number;
  durationSeconds: number;
  distanceText: string;
  durationText: string;
  encodedPolyline: string;
  mode: 'google_routes' | 'haversine_fallback';
  quotaExceeded?: boolean;
}

export function getMapsApiKey(): string {
  return process.env['VITE_GOOGLE_MAPS_API_KEY'] || process.env['GOOGLE_MAPS_API_KEY'] || '';
}

export function isMapsQuotaStatus(status: number, bodyText = ''): boolean {
  return (
    status === 429 ||
    (status === 403 && /quota|rateLimitExceeded|OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED/i.test(bodyText))
  );
}

export function buildHaversineRoute(
  pickupLat: number,
  pickupLng: number,
  destinationLat: number,
  destinationLng: number
): ServerRouteResult {
  const straightMeters = haversineMeters(pickupLat, pickupLng, destinationLat, destinationLng);
  const distanceMeters = Math.max(800, Math.round(straightMeters * 1.28));
  const durationSeconds = Math.max(180, Math.round((distanceMeters / 1000 / 32) * 3600));
  return {
    distanceMeters,
    durationSeconds,
    distanceText:
      distanceMeters >= 1000 ? `${(distanceMeters / 1000).toFixed(1)} km` : `${distanceMeters} m`,
    durationText: `${Math.max(1, Math.round(durationSeconds / 60))} mins`,
    encodedPolyline: '',
    mode: 'haversine_fallback',
  };
}

export async function computeServerRoute(
  pickupLat: number,
  pickupLng: number,
  destinationLat: number,
  destinationLng: number
): Promise<ServerRouteResult> {
  const fallback = buildHaversineRoute(pickupLat, pickupLng, destinationLat, destinationLng);
  const apiKey = getMapsApiKey();
  if (!apiKey) {
    return fallback;
  }

  try {
    const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: pickupLat, longitude: pickupLng } } },
        destination: { location: { latLng: { latitude: destinationLat, longitude: destinationLng } } },
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      if (isMapsQuotaStatus(response.status, errText)) {
        return { ...fallback, quotaExceeded: true };
      }
      return fallback;
    }

    const data = (await response.json()) as {
      routes?: Array<{
        distanceMeters?: number;
        duration?: string;
        polyline?: { encodedPolyline?: string };
      }>;
    };

    const route = data.routes && data.routes[0];
    if (!route) {
      return fallback;
    }

    const distanceMeters = Number(route.distanceMeters) || fallback.distanceMeters;
    const durationSeconds = route.duration
      ? Math.max(60, parseInt(route.duration.replace('s', ''), 10) || fallback.durationSeconds)
      : fallback.durationSeconds;

    return {
      distanceMeters,
      durationSeconds,
      distanceText:
        distanceMeters >= 1000 ? `${(distanceMeters / 1000).toFixed(1)} km` : `${distanceMeters} m`,
      durationText: `${Math.max(1, Math.round(durationSeconds / 60))} mins`,
      encodedPolyline: route.polyline?.encodedPolyline || '',
      mode: 'google_routes',
    };
  } catch (err) {
    console.error('Routes API lookup failed, using Haversine fallback:', err);
    return fallback;
  }
}
