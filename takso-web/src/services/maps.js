import { importLibrary, setOptions } from '@googlemaps/js-api-loader';
import { apiRequest, notifyGmpQuotaExceeded } from './api';

let loaderConfigured = false;
let mapsReadyPromise = null;
let cachedConfig = null;

function installQuotaListeners() {
  if (typeof window === 'undefined' || window.__txGmpListenersInstalled) return;
  window.__txGmpListenersInstalled = true;

  window.gm_authFailure = () => {
    notifyGmpQuotaExceeded({ reason: 'gm_authFailure' });
  };

  window.addEventListener('error', (event) => {
    const msg = String((event && event.message) || '');
    if (/OverQuotaMapError|QuotaExceeded|OVER_QUERY_LIMIT/i.test(msg)) {
      notifyGmpQuotaExceeded({ reason: msg });
    }
  });
}

export async function getMapsConfig() {
  if (cachedConfig) return cachedConfig;
  try {
    cachedConfig = await apiRequest('/maps/config');
  } catch {
    cachedConfig = {
      apiKey: process.env.VUE_APP_GOOGLE_MAPS_API_KEY || '',
      configured: Boolean(process.env.VUE_APP_GOOGLE_MAPS_API_KEY),
    };
  }
  return cachedConfig;
}

export async function loadGoogleMaps() {
  installQuotaListeners();
  if (mapsReadyPromise) return mapsReadyPromise;

  mapsReadyPromise = (async () => {
    const cfg = await getMapsConfig();
    if (!cfg.apiKey) {
      throw new Error('Google Maps API key not configured');
    }

    if (!loaderConfigured) {
      setOptions({
        key: cfg.apiKey,
        v: 'weekly',
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      });
      loaderConfigured = true;
    }

    const mapsLib = await importLibrary('maps');
    const markerLib = await importLibrary('marker');
    return { mapsLib, markerLib, google: window.google };
  })().catch((err) => {
    mapsReadyPromise = null;
    if (/OverQuotaMapError|QuotaExceeded/i.test(String(err && err.message))) {
      notifyGmpQuotaExceeded({ reason: err.message });
    }
    throw err;
  });

  return mapsReadyPromise;
}

export function createPinElement(label, variant = 'pickup') {
  const el = document.createElement('div');
  const bg =
    variant === 'pickup'
      ? '#C6FF00'
      : variant === 'driver'
        ? '#20C997'
        : '#191B20';
  const color = variant === 'destination' ? '#F5F5F5' : '#101114';
  const border = variant === 'destination' ? '2px solid #C6FF00' : '2px solid #101114';

  el.style.cssText = [
    `background:${bg}`,
    `color:${color}`,
    `border:${border}`,
    'padding:5px 10px',
    'border-radius:8px',
    'font-family:"Plus Jakarta Sans",sans-serif',
    'font-size:11px',
    'font-weight:800',
    'letter-spacing:0.03em',
    'box-shadow:0 6px 18px rgba(0,0,0,0.45)',
    'white-space:nowrap',
    'cursor:pointer',
  ].join(';');
  el.textContent = label;
  return el;
}

export function decodePolyline(encoded) {
  if (!encoded) return [];
  const points = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

export const DARK_MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#14161B' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#14161B' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8A919E' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#242832' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#303645' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0B0D11' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#17221C' }] },
];
