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

    const [coreLib, mapsLib, markerLib] = await Promise.all([
      importLibrary('core'),
      importLibrary('maps'),
      importLibrary('marker'),
    ]);
    return { coreLib, mapsLib, markerLib, google: window.google };
  })().catch((err) => {
    mapsReadyPromise = null;
    if (/OverQuotaMapError|QuotaExceeded/i.test(String(err && err.message))) {
      notifyGmpQuotaExceeded({ reason: err.message });
    }
    throw err;
  });

  return mapsReadyPromise;
}

export function computeBearing(from, to) {
  if (!from || !to) return 0;
  const lat1 = (Number(from.lat) * Math.PI) / 180;
  const lat2 = (Number(to.lat) * Math.PI) / 180;
  const dLng = ((Number(to.lng) - Number(from.lng)) * Math.PI) / 180;
  if (Math.abs(lat2 - lat1) < 1e-6 && Math.abs(dLng) < 1e-6) return 0;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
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

export function createDriverMarkerElement({ label = 'DRIVER', heading = 0, live = false } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'tx-live-driver-pin';
  wrap.style.cssText = [
    'position:relative',
    'display:flex',
    'flex-direction:column',
    'align-items:center',
    'cursor:pointer',
    'user-select:none',
  ].join(';');

  const tag = document.createElement('div');
  tag.style.cssText = [
    'background:#101114',
    'color:#C6FF00',
    'border:1px solid rgba(198,255,0,0.55)',
    'padding:2px 8px',
    'border-radius:6px',
    'font-family:"JetBrains Mono","Plus Jakarta Sans",monospace',
    'font-size:10.5px',
    'font-weight:700',
    'letter-spacing:0.04em',
    'margin-bottom:4px',
    'box-shadow:0 4px 12px rgba(0,0,0,0.4)',
    'white-space:nowrap',
  ].join(';');
  tag.textContent = live ? `● ${label}` : label;

  const puck = document.createElement('div');
  puck.className = 'tx-driver-puck';
  puck.style.cssText = [
    'width:34px',
    'height:34px',
    'border-radius:50%',
    'background:#20C997',
    'border:3px solid #101114',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'box-shadow:0 0 0 4px rgba(32,201,151,0.28), 0 8px 18px rgba(0,0,0,0.45)',
    `transform:rotate(${Math.round(Number(heading) || 0)}deg)`,
    'transition:transform 260ms ease',
  ].join(';');

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M12 2L19 20L12 16L5 20L12 2Z');
  path.setAttribute('fill', '#101114');
  svg.appendChild(path);
  puck.appendChild(svg);

  wrap.appendChild(tag);
  wrap.appendChild(puck);
  wrap._puckEl = puck;
  wrap._tagEl = tag;
  return wrap;
}

export function createFleetMarkerElement({ category = 'CAB', plateNumber = '', status = 'Available' } = {}) {
  const el = document.createElement('div');
  const normalized = String(status || 'Available');
  const bg =
    normalized === 'Available'
      ? '#C6FF00'
      : normalized === 'Busy'
        ? '#F59E0B'
        : '#4B5563';
  const fg = normalized === 'Off-duty' || normalized === 'Invisible' ? '#F8FAFC' : '#101114';
  const border = normalized === 'Busy' ? '2px solid #101114' : '2px solid #101114';

  el.style.cssText = [
    `background:${bg}`,
    `color:${fg}`,
    `border:${border}`,
    'padding:4px 9px',
    'border-radius:8px',
    'font-family:"Plus Jakarta Sans",sans-serif',
    'font-size:11px',
    'font-weight:800',
    'letter-spacing:0.02em',
    'box-shadow:0 6px 16px rgba(0,0,0,0.42)',
    'white-space:nowrap',
    'cursor:pointer',
    'display:inline-flex',
    'align-items:center',
    'gap:5px',
  ].join(';');

  const dot = document.createElement('span');
  dot.style.cssText = [
    'width:7px',
    'height:7px',
    'border-radius:50%',
    `background:${normalized === 'Available' ? '#0F766E' : normalized === 'Busy' ? '#7C2D12' : '#CBD5E1'}`,
    'display:inline-block',
  ].join(';');

  const text = document.createElement('span');
  text.textContent = plateNumber ? `${category} · ${plateNumber}` : category;

  el.appendChild(dot);
  el.appendChild(text);
  return el;
}

export function createInfoWindowNode({ title = '', subtitle = '', badge = '', badgeColor = '#20C997', rows = [] } = {}) {
  const card = document.createElement('div');
  card.style.cssText = [
    'font-family:"Plus Jakarta Sans",system-ui,sans-serif',
    'color:#111827',
    'min-width:190px',
    'max-width:260px',
    'padding:4px 2px',
    'line-height:1.4',
  ].join(';');

  const head = document.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;';

  const titleEl = document.createElement('div');
  titleEl.style.cssText = 'font-weight:800;font-size:13.5px;color:#0F172A;';
  titleEl.textContent = title;
  head.appendChild(titleEl);

  if (badge) {
    const badgeEl = document.createElement('span');
    badgeEl.style.cssText = [
      `background:${badgeColor}`,
      'color:#0B0D11',
      'font-size:10px',
      'font-weight:800',
      'padding:2px 6px',
      'border-radius:5px',
      'white-space:nowrap',
      'text-transform:uppercase',
    ].join(';');
    badgeEl.textContent = badge;
    head.appendChild(badgeEl);
  }
  card.appendChild(head);

  if (subtitle) {
    const subEl = document.createElement('div');
    subEl.style.cssText = 'font-size:12px;color:#475569;margin-bottom:6px;';
    subEl.textContent = subtitle;
    card.appendChild(subEl);
  }

  for (const r of rows) {
    if (!r || !r.value) continue;
    const rowEl = document.createElement('div');
    rowEl.style.cssText = 'font-size:11.5px;color:#334155;margin-top:2px;';
    const strong = document.createElement('strong');
    strong.textContent = `${r.label}: `;
    const val = document.createElement('span');
    val.textContent = String(r.value);
    rowEl.appendChild(strong);
    rowEl.appendChild(val);
    card.appendChild(rowEl);
  }

  return card;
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
