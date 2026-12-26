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

export function distanceMeters(a, b) {
  if (!a || !b) return 0;
  const R = 6371000;
  const lat1 = (Number(a.lat) * Math.PI) / 180;
  const lat2 = (Number(b.lat) * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLng = ((Number(b.lng) - Number(a.lng)) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function computePolylineDistanceMeters(path) {
  if (!Array.isArray(path) || path.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += distanceMeters(path[i - 1], path[i]);
  }
  return total;
}

export function projectPointOnPolyline(point, path) {
  if (!point || !Array.isArray(path) || path.length < 2) {
    return null;
  }

  const pLat = Number(point.lat);
  const pLng = Number(point.lng);
  const cosLat = Math.cos((pLat * Math.PI) / 180) || 1;

  // Build cumulative distances along path
  const cumMeters = [0];
  for (let i = 1; i < path.length; i += 1) {
    cumMeters.push(cumMeters[i - 1] + distanceMeters(path[i - 1], path[i]));
  }
  const totalMeters = cumMeters[cumMeters.length - 1] || 1;

  let bestDistSq = Infinity;
  let bestSegIdx = 0;
  let bestT = 0;
  let bestSnapped = { lat: Number(path[0].lat), lng: Number(path[0].lng) };

  for (let i = 0; i < path.length - 1; i += 1) {
    const a = path[i];
    const b = path[i + 1];
    const ax = Number(a.lng) * cosLat;
    const ay = Number(a.lat);
    const bx = Number(b.lng) * cosLat;
    const by = Number(b.lat);
    const px = pLng * cosLat;
    const py = pLat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq > 1e-16 ? ((px - ax) * dx + (py - ay) * dy) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));

    const projX = ax + t * dx;
    const projY = ay + t * dy;
    const distSq = Math.pow(px - projX, 2) + Math.pow(py - projY, 2);

    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestSegIdx = i;
      bestT = t;
      bestSnapped = {
        lat: Number(a.lat) + t * (Number(b.lat) - Number(a.lat)),
        lng: Number(a.lng) + t * (Number(b.lng) - Number(a.lng)),
      };
    }
  }

  const segLen = cumMeters[bestSegIdx + 1] - cumMeters[bestSegIdx];
  const traveledMeters = cumMeters[bestSegIdx] + bestT * segLen;
  const remainingMeters = Math.max(0, totalMeters - traveledMeters);
  const progressRatio = Math.max(0, Math.min(1, traveledMeters / totalMeters));

  const traveledPath = path
    .slice(0, bestSegIdx + 1)
    .map((pt) => ({ lat: Number(pt.lat), lng: Number(pt.lng) }));
  traveledPath.push(bestSnapped);

  const remainingPath = [bestSnapped].concat(
    path.slice(bestSegIdx + 1).map((pt) => ({ lat: Number(pt.lat), lng: Number(pt.lng) }))
  );

  return {
    snappedPoint: bestSnapped,
    segmentIndex: bestSegIdx,
    progressRatio,
    traveledMeters,
    remainingMeters,
    totalMeters,
    traveledPath,
    remainingPath,
  };
}

export function formatEtaCountdown(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s <= 0) return 'Arriving';
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const remSec = s % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m`;
  }
  if (mins < 10) {
    return `${mins}m ${String(remSec).padStart(2, '0')}s`;
  }
  return `${mins} min`;
}

export function formatDistance(meters) {
  const m = Math.max(0, Math.round(Number(meters) || 0));
  if (m < 1000) return `${m} m`;
  return `${(m / 1000).toFixed(1)} km`;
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

export function createDriverMarkerElement({ label = 'DRIVER', etaText = '', heading = 0, live = false } = {}) {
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
    'border:1px solid rgba(198,255,0,0.65)',
    'padding:3px 8px',
    'border-radius:7px',
    'font-family:"JetBrains Mono","Plus Jakarta Sans",monospace',
    'font-size:10.5px',
    'font-weight:700',
    'letter-spacing:0.04em',
    'margin-bottom:5px',
    'box-shadow:0 4px 14px rgba(0,0,0,0.5)',
    'white-space:nowrap',
    'display:inline-flex',
    'align-items:center',
    'gap:6px',
  ].join(';');

  const nameSpan = document.createElement('span');
  nameSpan.textContent = live ? `● ${label}` : label;

  const etaSpan = document.createElement('span');
  etaSpan.style.cssText = [
    'background:#20C997',
    'color:#0B0D11',
    'padding:1px 5px',
    'border-radius:4px',
    'font-weight:800',
    'font-size:10px',
    etaText ? 'display:inline-block' : 'display:none',
  ].join(';');
  etaSpan.textContent = etaText;

  tag.appendChild(nameSpan);
  tag.appendChild(etaSpan);

  const puckWrap = document.createElement('div');
  puckWrap.style.cssText = 'position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;';

  const pulseRing = document.createElement('div');
  pulseRing.style.cssText = [
    'position:absolute',
    'inset:-4px',
    'border-radius:50%',
    'background:rgba(32,201,151,0.38)',
    'pointer-events:none',
  ].join(';');
  if (typeof pulseRing.animate === 'function') {
    pulseRing.animate(
      [
        { transform: 'scale(0.85)', opacity: 0.75 },
        { transform: 'scale(1.65)', opacity: 0 },
      ],
      { duration: 1600, iterations: Infinity, easing: 'ease-out' }
    );
  }

  const puck = document.createElement('div');
  puck.className = 'tx-driver-puck';
  puck.style.cssText = [
    'position:relative',
    'z-index:2',
    'width:34px',
    'height:34px',
    'border-radius:50%',
    'background:#20C997',
    'border:3px solid #101114',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'box-shadow:0 8px 18px rgba(0,0,0,0.45)',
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

  puckWrap.appendChild(pulseRing);
  puckWrap.appendChild(puck);

  wrap.appendChild(tag);
  wrap.appendChild(puckWrap);
  wrap._puckEl = puck;
  wrap._tagEl = nameSpan;
  wrap._etaEl = etaSpan;
  return wrap;
}

export function createFleetMarkerElement({ category = 'CAB', plateNumber = '', status = 'Available', etaText = '' } = {}) {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:relative;display:inline-flex;align-items:center;cursor:pointer;';

  const normalized = String(status || 'Available');
  const isBusy = normalized === 'Busy';
  const bg =
    normalized === 'Available'
      ? '#C6FF00'
      : isBusy
        ? '#F59E0B'
        : '#4B5563';
  const fg = normalized === 'Off-duty' || normalized === 'Invisible' ? '#F8FAFC' : '#101114';

  const el = document.createElement('div');
  el.style.cssText = [
    `background:${bg}`,
    `color:${fg}`,
    'border:2px solid #101114',
    'padding:4px 9px',
    'border-radius:8px',
    'font-family:"Plus Jakarta Sans",sans-serif',
    'font-size:11px',
    'font-weight:800',
    'letter-spacing:0.02em',
    'box-shadow:0 6px 16px rgba(0,0,0,0.42)',
    'white-space:nowrap',
    'display:inline-flex',
    'align-items:center',
    'gap:5px',
    'position:relative',
    'z-index:2',
  ].join(';');

  const dot = document.createElement('span');
  dot.style.cssText = [
    'width:7px',
    'height:7px',
    'border-radius:50%',
    `background:${normalized === 'Available' ? '#0F766E' : isBusy ? '#7C2D12' : '#CBD5E1'}`,
    'display:inline-block',
  ].join(';');
  if (isBusy && typeof dot.animate === 'function') {
    dot.animate(
      [{ opacity: 1 }, { opacity: 0.3 }, { opacity: 1 }],
      { duration: 1100, iterations: Infinity }
    );
  }

  const text = document.createElement('span');
  const baseLabel = plateNumber ? `${category} · ${plateNumber}` : category;
  text.textContent = etaText ? `${baseLabel} · ${etaText}` : baseLabel;

  el.appendChild(dot);
  el.appendChild(text);
  wrap.appendChild(el);
  return wrap;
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
