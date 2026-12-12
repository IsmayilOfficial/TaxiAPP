import express from 'express';
import { calculateServerFare, estimateAllCategories, haversineMeters } from '../utils/geo.ts';

const router = express.Router();

const TARTU_LANDMARKS = [
  {
    placeId: 'tartu-town-hall',
    mainText: 'Raekoja plats 1 (Town Hall Square)',
    secondaryText: '51003 Tartu, Estonia',
    address: 'Raekoja plats 1, 51003 Tartu, Estonia',
    lat: 58.3801,
    lng: 26.7221,
  },
  {
    placeId: 'tartu-delta-centre',
    mainText: 'University of Tartu Delta Centre',
    secondaryText: 'Narva mnt 18, 51009 Tartu, Estonia',
    address: 'Narva mnt 18, 51009 Tartu, Estonia',
    lat: 58.3854,
    lng: 26.7253,
  },
  {
    placeId: 'tartu-lounakeskus',
    mainText: 'Lõunakeskus Shopping Centre',
    secondaryText: 'Ringtee 75, 50501 Tartu, Estonia',
    address: 'Ringtee 75, 50501 Tartu, Estonia',
    lat: 58.358,
    lng: 26.678,
  },
  {
    placeId: 'tartu-train-station',
    mainText: 'Tartu Railway Station',
    secondaryText: 'Vaksali 6, 50409 Tartu, Estonia',
    address: 'Vaksali 6, 50409 Tartu, Estonia',
    lat: 58.3736,
    lng: 26.7068,
  },
  {
    placeId: 'tartu-bus-station',
    mainText: 'Tartu Bus Station',
    secondaryText: 'Turu 2, 51014 Tartu, Estonia',
    address: 'Turu 2, 51014 Tartu, Estonia',
    lat: 58.3775,
    lng: 26.7322,
  },
  {
    placeId: 'tartu-airport',
    mainText: 'Tartu Airport (TAY)',
    secondaryText: 'Lennujaama tee 4, Ülenurme, Estonia',
    address: 'Lennujaama tee 4, Ülenurme, Estonia',
    lat: 58.3075,
    lng: 26.6904,
  },
  {
    placeId: 'tartu-erm',
    mainText: 'Estonian National Museum (ERM)',
    secondaryText: 'Muuseumi tee 2, 60532 Tartu, Estonia',
    address: 'Muuseumi tee 2, 60532 Tartu, Estonia',
    lat: 58.3956,
    lng: 26.7453,
  },
];

function getMapsKey(): string {
  return process.env['VITE_GOOGLE_MAPS_API_KEY'] || '';
}

function isQuotaStatus(status: number, bodyText = ''): boolean {
  return (
    status === 429 ||
    (status === 403 && /quota|rateLimitExceeded|OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED/i.test(bodyText))
  );
}

router.get('/maps/config', (_req, res) => {
  const apiKey = getMapsKey();
  res.json({
    apiKey,
    configured: Boolean(apiKey),
  });
});

router.post('/maps/autocomplete', async (req, res) => {
  const input = String((req.body && req.body.input) || '').trim();
  if (input.length < 2) {
    res.json({ predictions: TARTU_LANDMARKS.slice(0, 5), mode: 'landmarks' });
    return;
  }

  const apiKey = getMapsKey();
  if (!apiKey) {
    const filtered = TARTU_LANDMARKS.filter((l) =>
      `${l.mainText} ${l.secondaryText}`.toLowerCase().includes(input.toLowerCase())
    );
    res.json({ predictions: filtered.length ? filtered : TARTU_LANDMARKS, mode: 'landmarks' });
    return;
  }

  try {
    const response = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
      },
      body: JSON.stringify({
        input,
        locationBias: {
          circle: {
            center: { latitude: 58.378, longitude: 26.729 },
            radius: 30000.0,
          },
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      if (isQuotaStatus(response.status, errText)) {
        res.status(429).json({
          error: 'QUOTA_EXCEEDED',
          message: 'Google Maps Places quota exceeded.',
        });
        return;
      }
      const filtered = TARTU_LANDMARKS.filter((l) =>
        `${l.mainText} ${l.secondaryText}`.toLowerCase().includes(input.toLowerCase())
      );
      res.json({ predictions: filtered, mode: 'fallback' });
      return;
    }

    const data = (await response.json()) as {
      suggestions?: Array<{
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
          structuredFormat?: {
            mainText?: { text?: string };
            secondaryText?: { text?: string };
          };
        };
      }>;
    };

    const predictions = (data.suggestions || [])
      .map((s) => s.placePrediction)
      .filter((p): p is NonNullable<typeof p> => Boolean(p && p.placeId))
      .map((p) => ({
        placeId: p.placeId!,
        mainText: p.structuredFormat?.mainText?.text || p.text?.text || '',
        secondaryText: p.structuredFormat?.secondaryText?.text || '',
        address: p.text?.text || '',
      }));

    res.json({ predictions, mode: 'google_places' });
  } catch (err) {
    console.error('Places autocomplete proxy error:', err);
    const filtered = TARTU_LANDMARKS.filter((l) =>
      `${l.mainText} ${l.secondaryText}`.toLowerCase().includes(input.toLowerCase())
    );
    res.json({ predictions: filtered, mode: 'fallback' });
  }
});

router.post('/maps/place-details', async (req, res) => {
  const placeId = String((req.body && req.body.placeId) || '').trim();
  const landmark = TARTU_LANDMARKS.find((l) => l.placeId === placeId);
  if (landmark) {
    res.json({
      placeId: landmark.placeId,
      address: landmark.address,
      lat: landmark.lat,
      lng: landmark.lng,
    });
    return;
  }

  const apiKey = getMapsKey();
  if (!apiKey || !placeId) {
    res.status(400).json({ error: 'Place ID unavailable' });
    return;
  }

  try {
    const response = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
      {
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'id,displayName,formattedAddress,location',
        },
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      if (isQuotaStatus(response.status, errText)) {
        res.status(429).json({ error: 'QUOTA_EXCEEDED' });
        return;
      }
      res.status(response.status).json({ error: 'Unable to resolve place details' });
      return;
    }

    const place = (await response.json()) as {
      id?: string;
      formattedAddress?: string;
      displayName?: { text?: string };
      location?: { latitude?: number; longitude?: number };
    };

    res.json({
      placeId: place.id || placeId,
      address: place.formattedAddress || place.displayName?.text || '',
      lat: place.location?.latitude ?? 58.378,
      lng: place.location?.longitude ?? 26.729,
    });
  } catch (err) {
    console.error('Place details proxy error:', err);
    res.status(500).json({ error: 'Unable to fetch place details' });
  }
});

router.post('/maps/geocode', async (req, res) => {
  const { address, lat, lng } = req.body || {};
  const apiKey = getMapsKey();

  if (!apiKey) {
    res.json({
      address: address || `Coordinates (${Number(lat || 58.378).toFixed(4)}, ${Number(lng || 26.729).toFixed(4)})`,
      lat: Number(lat) || 58.378,
      lng: Number(lng) || 26.729,
      mode: 'fallback',
    });
    return;
  }

  try {
    const params = new URLSearchParams({ key: apiKey });
    if (lat !== undefined && lng !== undefined && !address) {
      params.set('latlng', `${Number(lat)},${Number(lng)}`);
    } else {
      params.set('address', String(address || 'Tartu, Estonia'));
    }

    const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`);
    if (isQuotaStatus(response.status)) {
      res.status(429).json({ error: 'QUOTA_EXCEEDED' });
      return;
    }

    const data = (await response.json()) as {
      status?: string;
      results?: Array<{
        formatted_address?: string;
        geometry?: { location?: { lat?: number; lng?: number } };
      }>;
    };

    if (data.status === 'OVER_QUERY_LIMIT' || data.status === 'OVER_DAILY_LIMIT') {
      res.status(429).json({ error: 'QUOTA_EXCEEDED' });
      return;
    }

    const first = data.results && data.results[0];
    if (!first) {
      res.json({
        address: address || `${Number(lat || 58.378).toFixed(4)}, ${Number(lng || 26.729).toFixed(4)}`,
        lat: Number(lat) || 58.378,
        lng: Number(lng) || 26.729,
        mode: 'fallback',
      });
      return;
    }

    res.json({
      address: first.formatted_address || address || '',
      lat: first.geometry?.location?.lat ?? Number(lat) ?? 58.378,
      lng: first.geometry?.location?.lng ?? Number(lng) ?? 26.729,
      mode: 'google_geocoding',
    });
  } catch (err) {
    console.error('Geocode proxy error:', err);
    res.json({
      address: address || `${Number(lat || 58.378).toFixed(4)}, ${Number(lng || 26.729).toFixed(4)}`,
      lat: Number(lat) || 58.378,
      lng: Number(lng) || 26.729,
      mode: 'fallback',
    });
  }
});

router.post('/maps/route', async (req, res) => {
  const { pickupLat, pickupLng, destinationLat, destinationLng } = req.body || {};
  const pLat = Number(pickupLat) || 58.378;
  const pLng = Number(pickupLng) || 26.729;
  const dLat = Number(destinationLat) || 58.3852;
  const dLng = Number(destinationLng) || 26.735;

  const fallbackMeters = Math.max(800, Math.round(haversineMeters(pLat, pLng, dLat, dLng) * 1.28));
  const fallbackSeconds = Math.max(180, Math.round((fallbackMeters / 1000 / 32) * 3600));
  const buildFallback = () => ({
    distanceMeters: fallbackMeters,
    durationSeconds: fallbackSeconds,
    distanceText:
      fallbackMeters >= 1000 ? `${(fallbackMeters / 1000).toFixed(1)} km` : `${fallbackMeters} m`,
    durationText: `${Math.max(1, Math.round(fallbackSeconds / 60))} mins`,
    encodedPolyline: '',
    categories: estimateAllCategories(fallbackMeters, fallbackSeconds),
    economyFare: calculateServerFare('Economy', fallbackMeters, fallbackSeconds),
    mode: 'haversine_fallback',
  });

  const apiKey = getMapsKey();
  if (!apiKey) {
    res.json(buildFallback());
    return;
  }

  try {
    const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: pLat, longitude: pLng } } },
        destination: { location: { latLng: { latitude: dLat, longitude: dLng } } },
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      if (isQuotaStatus(response.status, errText)) {
        res.status(429).json({ error: 'QUOTA_EXCEEDED', fallback: buildFallback() });
        return;
      }
      res.json(buildFallback());
      return;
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
      res.json(buildFallback());
      return;
    }

    const distanceMeters = Number(route.distanceMeters) || fallbackMeters;
    const durationSeconds = route.duration
      ? Math.max(60, parseInt(route.duration.replace('s', ''), 10) || fallbackSeconds)
      : fallbackSeconds;

    res.json({
      distanceMeters,
      durationSeconds,
      distanceText:
        distanceMeters >= 1000 ? `${(distanceMeters / 1000).toFixed(1)} km` : `${distanceMeters} m`,
      durationText: `${Math.max(1, Math.round(durationSeconds / 60))} mins`,
      encodedPolyline: route.polyline?.encodedPolyline || '',
      categories: estimateAllCategories(distanceMeters, durationSeconds),
      economyFare: calculateServerFare('Economy', distanceMeters, durationSeconds),
      mode: 'google_routes',
    });
  } catch (err) {
    console.error('Routes API proxy error:', err);
    res.json(buildFallback());
  }
});

export default router;
